import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { resolveBatch } from '../src/core/assistant/batch';
import { prepareBatch } from '../src/core/storage/assistantBatch';
import { getDatabase } from '../src/core/storage/db';
import { active, block, newPage, revise, visible } from '../src/core/notebook/model';
import type { OpenDocument } from '../src/store/readerState';

const meta = { id: 'batch', name: 'test.pdf', numPages: 2, lastOpenedAt: 1, size: 400, lastPage: 1 };
const doc = { instance: 10, docMeta: meta, pdfDoc: { numPages: 2 } } as OpenDocument;
const rect = { x: 0.1, y: 0.2, width: 0.3, height: 0.04 };
const sources = [{ text: 'two lines', page: 1, rect, selection: [rect] }];
const mark = { sourceId: 's1', quote: 'two lines', comment: '', color: 'sky' };
const bookmark = { sourceId: 's1', title: 'Start here' };
const call = (name: string, ...items: object[]) => ({ name, arguments: JSON.stringify({ items }) });
const calls = [call('propose_highlights', mark), call('propose_notes', { ...mark, comment: 'Explanation' }),
  call('propose_bookmarks', bookmark), call('propose_reading_notes', { sourceId: 's1', text: mark.quote, kind: 'quote' })];

beforeEach(async () => {
  const db = await getDatabase();
  for (const table of ['annotations', 'bookmarks', 'notebookPages', 'settings', 'assistantProposals'] as const) await db.clear(table);
  await db.put('documents', meta);
});

async function prepare() {
  const batch = (await resolveBatch(doc, sources, calls))!;
  expect(batch.items).toMatchObject([{ kind: 'annotation', text: 'Explanation' }, { kind: 'bookmark' }, { kind: 'quote' }]);
  const ids = new Set(batch.items.map(item => item!.id));
  return { batch, ids, write: await prepareBatch(batch, ids, 'Notes', () => doc) };
}

it('rejects overflow across calls, unknown tools, conflicting marks and invented sources', async () => {
  for (const extra of [call('propose_bookmarks', ...Array(10).fill(bookmark)), call('delete', mark),
    call('propose_notes', { ...mark, comment: 'Different' })]) {
    expect(await resolveBatch(doc, sources, [...calls, extra])).toBeUndefined();
  }
  const batch = await resolveBatch(doc, sources, [call('propose_bookmarks', bookmark, bookmark,
    { ...bookmark, page: 2 }, { ...bookmark, sourceId: 's2' })]);
  expect(batch?.items).toMatchObject([{ kind: 'bookmark' }, null, null, null]);
});

it('rolls back marks, bookmarks and notebook when the final live check fails', async () => {
  const db = await getDatabase();
  const { batch, ids } = await prepare();
  let live = true;
  const write = await prepareBatch(batch, ids, 'Notes', () => live ? doc : null);
  live = false;
  await expect(write('apply')).rejects.toThrow();
  for (const table of ['annotations', 'bookmarks', 'notebookPages', 'settings', 'assistantProposals'] as const)
    expect(await db.count(table)).toBe(0);
});

it('aborts on a late notebook conflict and preserves existing data', async () => {
  const db = await getDatabase();
  const { batch, write } = await prepare();
  const page = revise(newPage('Existing', meta.id), [{ ...block({ kind: 'paragraph', text: 'Mine' }), id: batch.items[2]!.id }]);
  await db.put('notebookPages', page);
  await expect(write('apply')).rejects.toThrow();
  expect(await db.getAll('notebookPages')).toEqual([page]);
  expect(await db.count('annotations')).toBe(0);
  expect(await db.count('bookmarks')).toBe(0);
  expect(await db.count('assistantProposals')).toBe(0);
});

it('rejects replay, restores the same IDs on redo and protects later notebook edits on undo', async () => {
  const db = await getDatabase();
  const { batch, ids, write } = await prepare();
  const replay = await prepareBatch(batch, ids, 'Notes', () => doc);
  await write('apply');
  await expect(replay('apply')).rejects.toThrow();
  await write('undo');
  await expect(write('undo')).rejects.toThrow();
  expect(active((await db.getAll('notebookPages'))[0])).toBe(false);
  await write('redo');
  const [page] = await db.getAll('notebookPages');
  expect(active(page)).toBe(true);
  expect(visible(page)).toMatchObject([{ id: batch.items[2]!.id, text: mark.quote }]);
  expect(await db.getAllKeys('annotations')).toEqual([batch.items[0]!.id]);
  expect(await db.getAllKeys('bookmarks')).toEqual([batch.items[1]!.id]);
  const edited = revise(page, [{ ...visible(page)[0], text: 'My edit' }]);
  await db.put('notebookPages', edited);
  await expect(write('undo')).rejects.toThrow();
  expect(await db.count('annotations')).toBe(1);
  expect(await db.count('bookmarks')).toBe(1);
  expect(await db.getAll('notebookPages')).toEqual([edited]);
});

it('rolls back all earlier writes if saving the receipt fails, then permits retry', async () => {
  const db = await getDatabase();
  const { write } = await prepare();
  const add = IDBObjectStore.prototype.add;
  const spy = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, value, key) {
    if (this.name === 'assistantProposals') throw new DOMException('Disk full', 'QuotaExceededError');
    return add.call(this, value, key);
  });
  try {
    await expect(write('apply')).rejects.toMatchObject({ name: 'QuotaExceededError' });
  } finally { spy.mockRestore(); }
  for (const table of ['annotations', 'bookmarks', 'notebookPages', 'settings', 'assistantProposals'] as const)
    expect(await db.count(table)).toBe(0);
  await write('apply');
  expect(await db.count('assistantProposals')).toBe(1);
});
