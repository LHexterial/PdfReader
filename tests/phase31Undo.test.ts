import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { resolveBatch } from '../src/core/assistant/batch';
import { declines } from '../src/core/assistant/tools/policy';
import { readUndo } from '../src/core/assistant/tools/view';
import { block, revise, visible } from '../src/core/notebook/model';
import { prepareBatch } from '../src/core/storage/assistantBatch';
import { getDatabase } from '../src/core/storage/db';
import type { OpenDocument } from '../src/store/readerState';
import { hasEntry, undoEntry } from '../src/store/historyEntry';
import { createHistoryStore } from '../src/store/useHistoryStore';

const meta = { id: 'undo', name: 'test.pdf', numPages: 3, lastOpenedAt: 1, size: 400, lastPage: 1 };
const doc = { instance: 1, docMeta: meta, pdfDoc: { numPages: 3 } } as OpenDocument;
const rect = { x: .1, y: .2, width: .3, height: .04 };
const sources = ['first line', 'second line'].map((text, i) => ({ text, page: i + 1, rect, selection: [rect] }));
const mark = (n: number) => ({ sourceId: 's' + n, quote: sources[n - 1].text, comment: '', color: 'sky' });
const call = (name: string, ...items: object[]) => ({ name, arguments: JSON.stringify({ items }) });

beforeEach(async () => {
  const db = await getDatabase();
  for (const table of ['annotations', 'bookmarks', 'notebookPages', 'settings', 'assistantProposals'] as const) await db.clear(table);
  await db.put('documents', meta);
});

async function applied() {
  const batch = (await resolveBatch(doc, sources, [call('propose_highlights', mark(1), mark(2)), call('propose_bookmarks', { sourceId: 's1', title: 'Start' }),
    call('propose_reading_notes', { sourceId: 's1', kind: 'paragraph', text: 'One' }, { sourceId: 's1', kind: 'paragraph', text: 'Two' })]))!;
  const write = await prepareBatch(batch, new Set(batch.items.map(i => i!.id)), 'Notes', () => doc);
  await write('apply');
  return { batch, write, db: await getDatabase() };
}

it('undoes what is untouched, keeps what the reader edited and redoes only what it removed', async () => {
  const { batch, write, db } = await applied();
  const [first, second] = batch.items.map(i => i!.id);
  const edited = (await db.get('annotations', first))!;
  await db.put('annotations', { ...edited, comment: 'Mine now', updatedAt: edited.updatedAt + 1 }, first);
  const [page] = await db.getAll('notebookPages');
  await db.put('notebookPages', revise(page, [...visible(page).map(b => b.text === 'One' ? { ...b, text: 'One, edited' } : b), block({ kind: 'paragraph', text: 'My own line' })]));
  // The strict undo behind Ctrl+Z still refuses rather than guess.
  await expect(write('undo')).rejects.toThrow();
  expect(await write('undo', true)).toEqual({ undone: 3, kept: 2 });
  expect(await db.getAll('annotations')).toMatchObject([{ id: first, comment: 'Mine now' }]);
  expect(await db.count('bookmarks')).toBe(0);
  expect(visible((await db.getAll('notebookPages'))[0]).map(b => b.text)).toEqual(['One, edited', 'My own line']);
  await write('redo');
  expect((await db.getAll('annotations')).map(a => a.id).sort()).toEqual([first, second].sort());
  expect(await db.get('annotations', first)).toMatchObject({ comment: 'Mine now' });
  expect(await write('undo', true)).toEqual({ undone: 3, kept: 0 });
  expect(await db.getAll('annotations')).toMatchObject([{ id: first }]);
});

it('writes nothing when every item was edited or already removed', async () => {
  const { batch, write, db } = await applied();
  for (const a of await db.getAll('annotations')) await db.put('annotations', { ...a, updatedAt: a.updatedAt + 5 }, a.id);
  for (const b of await db.getAll('bookmarks')) await db.delete('bookmarks', b.id);
  const [page] = await db.getAll('notebookPages');
  await db.put('notebookPages', revise(page, []));
  expect(await write('undo', true)).toEqual({ undone: 0, kept: 2 });
  expect(await db.count('annotations')).toBe(2);
  expect(await db.get('assistantProposals', batch.id)).toMatchObject({ revision: 1 });
});

it('undoes one named change from the middle of the history and leaves the rest in order', async () => {
  const history = createHistoryStore();
  history.setActiveDocument('d');
  const log: string[] = [];
  const add = (name: string) => history.record('d', { subject: name, labelKey: 'history.actionBatch', undo: () => { log.push('undo ' + name); }, redo: () => { log.push('redo ' + name); } });
  ['before', 'assistant', 'after'].forEach(add);
  expect(await undoEntry(history, 'd', 'assistant')).toBe(true);
  expect(hasEntry(history, 'd', 'assistant')).toBe(false);
  expect(await undoEntry(history, 'd', 'assistant')).toBe(false);
  expect(await undoEntry(history, 'elsewhere', 'after')).toBe(false);
  await history.redo();
  await history.undo();
  await history.undo();
  await history.undo();
  expect(log).toEqual(['undo assistant', 'redo assistant', 'undo assistant', 'undo after', 'undo before']);
  history.dispose();
});

it('puts a change back in its place when undoing it fails', async () => {
  const history = createHistoryStore();
  history.setActiveDocument('d');
  const undo = vi.fn();
  for (const subject of ['a', 'b']) history.record('d', { subject, labelKey: 'history.actionBatch', undo, redo: vi.fn() });
  await expect(undoEntry(history, 'd', 'a', async () => { throw new Error('edited since'); })).rejects.toThrow('edited since');
  expect(hasEntry(history, 'd', 'a')).toBe(true);
  expect(history.getSnapshot()).toMatchObject({ canUndo: true, canRedo: false, busy: false });
  history.dispose();
});

it('tells a request to undo from a question, a refusal and a warning about the rest', () => {
  for (const yes of ['撤销你刚刚执行的所有操作，恢复到我原来的阅读状态。', '撤销刚才的高亮，不要动我自己的批注', '撤销高亮，不要动我的', 'Undo that but don\'t touch anything of mine'])
    expect(declines(yes, 'undo_actions'), yes).toBe(false);
  for (const no of ['怎么撤销高亮？', 'How do I undo a highlight?', '先不要撤销', 'Don\'t undo anything yet', '不要改任何东西'])
    expect(declines(no, 'undo_actions'), no).toBe(true);
});

it('accepts only a known scope and a positive task number', () => {
  expect(readUndo('{"scope":"task","task":2}')).toEqual({ scope: 'task', task: 2 });
  for (const bad of ['', '{}', '{"scope":"everything"}', '{"scope":"task","task":0}', '{"scope":"task","id":"x"}', '[]']) expect(readUndo(bad)).toBeUndefined();
});
