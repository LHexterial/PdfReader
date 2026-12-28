import { createExternalState } from '../../store/externalState';
import { createId } from '../../utils/id';
import { mergeBlocks } from '../notebook/model';
import { getDatabase } from '../storage/db';
import { expiresAt, SHEET_COUNT, type Sheet } from './model';

/** `failed` while the last write didn't reach the disk. The sheet stays usable, and the next save tries again. */
export const sheetSaves = createExternalState({ failed: false });
const pending = new Map<string, Sheet>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function newSheet(documentId: string, title = ''): Sheet {
  const now = Date.now();
  return { id: createId(), documentId, title, titleAt: now, updatedAt: now, createdAt: now, usedAt: now, state: 'open', blocks: [] };
}

/** What another window saved, with this window's changes on top. The later edit of each block and of the title wins. */
export function mergeSheets(saved: Sheet, own: Sheet): Sheet {
  const { title, titleAt } = saved.titleAt > own.titleAt ? saved : own;
  return { ...own, title, titleAt, blocks: mergeBlocks([...saved.blocks, ...own.blocks]),
    updatedAt: Math.max(saved.updatedAt, own.updatedAt), usedAt: Math.max(saved.usedAt, own.usedAt) };
}

export function flushSheets() {
  clearTimeout(timer);
  timer = undefined;
  return sheetSaves.enqueue(async () => {
    if (!pending.size) return;
    const batch = [...pending.values()];
    const tx = (await getDatabase()).transaction(['studySheets', 'documents'], 'readwrite');
    const store = tx.objectStore('studySheets');
    await Promise.all([...batch.map(async sheet => {
      // A paper deleted meanwhile takes its sheets with it.
      if (!await tx.objectStore('documents').getKey(sheet.documentId)) return;
      const saved = await store.get(sheet.id);
      await store.put(saved ? mergeSheets(saved, sheet) : sheet);
    }), tx.done]);
    for (const sheet of batch) if (pending.get(sheet.id) === sheet) pending.delete(sheet.id);
    sheetSaves.patch({ failed: false });
  }).catch(error => {
    sheetSaves.patch({ failed: true });
    throw error;
  });
}

/** Saves within 500 ms and at most twice a second, also while text keeps arriving. */
export function saveSheet(sheet: Sheet) {
  pending.set(sheet.id, sheet);
  timer ??= setTimeout(() => void flushSheets().catch(() => {}), 500);
}

const latest = (sheets: Sheet[]) => sheets.sort((a, b) => b.usedAt - a.usedAt);

/** One paper's sheets, the last used first. */
export async function loadSheets(documentId: string) {
  await flushSheets().catch(() => {});
  const saved = await (await getDatabase()).getAllFromIndex('studySheets', 'byDocumentId', documentId);
  return latest(saved.filter(sheet => expiresAt(sheet) > Date.now()));
}

/** Every sheet still kept, the last used first. Clears what expired, except the sheets open in this window. */
export async function recentSheets(open: readonly string[] = []) {
  await flushSheets().catch(() => {});
  const tx = (await getDatabase()).transaction('studySheets', 'readwrite');
  const kept: Sheet[] = [];
  const expired: Promise<void>[] = [];
  for (const [i, sheet] of latest(await tx.store.getAll()).entries()) {
    if (open.includes(sheet.id) || (i < SHEET_COUNT && expiresAt(sheet) > Date.now())) kept.push(sheet);
    else expired.push(tx.store.delete(sheet.id));
  }
  await Promise.all([...expired, tx.done]);
  return kept;
}

export function removeSheet(id: string) {
  pending.delete(id);
  // After any write already under way, so it can't bring the sheet back.
  return sheetSaves.enqueue(async () => {
    pending.delete(id);
    await (await getDatabase()).delete('studySheets', id);
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushSheets().catch(() => {}));
}
