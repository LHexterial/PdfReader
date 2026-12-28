import { dock, readDock, saveDock, setAside } from './layout';
import { getDatabase } from '../storage/db';
import { createExternalState } from '../../store/externalState';
import { active, block, mergePages, newPage, revise, visible, type Content, type NotebookPage } from './model';

export const book = createExternalState<{ pages: NotebookPage[]; pageId?: string; focusId?: string; scrollOnly?: boolean; error?: boolean }>({ pages: [] });
const pending = new Map<string, NotebookPage>();
let timer: ReturnType<typeof setTimeout> | undefined;

function publish(page: NotebookPage) {
  const pages = book.getSnapshot().pages.filter(p => p.id !== page.id);
  book.patch({ pages: [page, ...pages] });
}

export function flushNotebook() {
  clearTimeout(timer);
  return book.enqueue(async () => {
    if (!pending.size) return;
    const batch = [...pending.values()];
    const tx = (await getDatabase()).transaction('notebookPages', 'readwrite');
    const saved: NotebookPage[] = [];
    for (const page of batch) {
      const prior = await tx.store.get(page.id);
      const [next] = mergePages(prior ? [prior] : [], [page]);
      await tx.store.put(next);
      saved.push(next);
    }
    await tx.done;
    for (const [i, next] of saved.entries()) {
      if (pending.get(next.id) !== batch[i]) continue;
      pending.delete(next.id);
      if (JSON.stringify(next) !== JSON.stringify(batch[i])) publish(next);
    }
    book.patch({ error: false });
  }).catch(error => {
    book.patch({ error: true });
    throw error;
  });
}

export function editPage(page: NotebookPage) {
  pending.set(page.id, page);
  publish(page);
  clearTimeout(timer);
  timer = setTimeout(() => void flushNotebook().catch(() => {}), 500);
}

export async function refreshNotebook() {
  const pages = await (await getDatabase()).getAll('notebookPages');
  book.patch({ pages: mergePages(pages, [...pending.values()]).sort((a, b) => b.updatedAt - a.updatedAt) });
}

export async function restoreNotebook(pages: NotebookPage[], replace: boolean) {
  await flushNotebook();
  const tx = (await getDatabase()).transaction('notebookPages', 'readwrite');
  const result = mergePages(replace ? [] : await tx.store.getAll(), pages);
  if (replace) await tx.store.clear();
  await Promise.all([...result.map(p => tx.store.put(p)), tx.done]);
  book.patch({ pages: result });
  const { pageId } = book.getSnapshot();
  if (pageId && !result.some(p => active(p) && p.id === pageId)) showPage();
}

export function showPage(pageId?: string, focusId?: string) {
  if (!pageId) {
    saveDock();
    dock.patch({ host: undefined });
  }
  dock.patch({ sheets: undefined });
  book.patch({ pageId, focusId, scrollOnly: false });
  if (!pageId) void flushNotebook().catch(() => {});
}

/** Shows a paper's study sheet in the dock, in place of a notebook page. Focus goes with it when the reader asked. */
export function showSheet(documentId: string, host = dock.getSnapshot().host, focus = true) {
  const { host: from, sheets = [] } = dock.getSnapshot();
  dock.patch({ host, sheets: host === from ? [...sheets.filter(id => id !== documentId), documentId] : [documentId] });
  setAside(documentId, false);
  book.patch({ pageId: undefined, focusId: focus ? documentId : undefined });
  void flushNotebook().catch(() => {});
}

export const sheetShown = (documentId: string) => !book.getSnapshot().pageId && !!dock.getSnapshot().sheets?.includes(documentId);

/** How often each paper's sheet was taken off the table. A reply under way doesn't put it back. */
export const dismissed = new Map<string, number>();

/** Closes the dock on this paper. Its sheet is kept, and comes back with `showSheet`. */
export function hideSheet(documentId: string) {
  const { host, sheets } = dock.getSnapshot();
  if (!sheets?.includes(documentId)) return;
  dismissed.set(documentId, (dismissed.get(documentId) ?? 0) + 1);
  const rest = sheets.filter(id => id !== documentId);
  if (readDock()?.documentId === documentId) saveDock();
  dock.patch({ sheets: rest, host: rest.length ? host : undefined });
}

export async function notebookFor(documentId: string, title: string) {
  await refreshNotebook();
  const current = book.getSnapshot().pages.find(p => p.documentId === documentId);
  if (current && active(current)) return current;
  const page = newPage(title, documentId);
  if (current?.deletedAt) {
    page.updatedAt = page.titleAt = Math.max(page.updatedAt, current.deletedAt + 1);
    page.deletedAt = current.deletedAt;
  }
  editPage(page);
  return page;
}

export async function addEntry(documentId: string, title: string, content: Content) {
  const target = book.getSnapshot().pageId;
  const current = book.getSnapshot().pages.find(p => p.id === target && active(p) && (!p.documentId || p.documentId === documentId)) ?? await notebookFor(documentId, title);
  const page = book.getSnapshot().pages.find(p => p.id === current.id) ?? current;
  const items = visible(page);
  const existing = items.find(b => (content.messageId && b.messageId === content.messageId)
    || (content.annotationId && b.annotationId === content.annotationId) || (content.vocabId && b.vocabId === content.vocabId));
  const entry = existing ?? block(content);
  if (!existing) editPage(revise(page, [...items, entry]));
  await flushNotebook();
  if (target === page.id && book.getSnapshot().pageId === target) book.patch({ focusId: entry.id, scrollOnly: true });
  return { pageId: page.id, focusId: entry.id };
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushNotebook().catch(() => {}));
}

let opening: Promise<void> | undefined;
export function loadNotebookIndex() {
  opening ??= refreshNotebook().catch(() => { opening = undefined; book.patch({ error: true }); });
  return opening;
}
