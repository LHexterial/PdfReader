import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { changedSpan, replacementFor, type RevisionTarget } from '../src/core/assistant/revision';
import { prepareRevision, RevisionConflict } from '../src/core/storage/assistantRevision';
import { getDatabase } from '../src/core/storage/db';
import { sanitizeChats } from '../src/core/storage/chats';
import { newPage, block, revise, visible } from '../src/core/notebook/model';

const meta = { id: 'revision', name: 'private.pdf', numPages: 1, lastOpenedAt: 1, size: 400, lastPage: 1 };
const target: RevisionTarget = { documentId: meta.id, instance: 5, id: 'selected', updatedAt: 10, text: 'Draft' };
const note = { documentId: meta.id, id: target.id, kind: 'highlight' as const, color: 'mint' as const, pageNumber: 1,
  rects: [{ x: .1, y: .1, width: .4, height: .02 }], quote: 'Source', comment: target.text, updatedAt: 10, createdAt: 10 };

beforeEach(async () => {
  const db = await getDatabase();
  for (const key of ['assistantProposals', 'annotations', 'settings', 'notebookPages'] as const) await db.clear(key);
  await db.put('documents', meta);
  await db.put('annotations', note, note.id);
});

it('accepts replacement text only and preserves Unicode around the changed span', () => {
  for (const data of [{ id: 'other', replacement: 'OK' }, { replacement: '  ' }, { replacement: 'Draft' },
    { replacement: 'x'.repeat(16001) }, { replacement: 2 }, { replacement: 'OK', quote: 'other' }])
    expect(replacementFor(target, JSON.stringify(data))).toBeUndefined();
  expect(changedSpan('你好🍎。', '你好🍐。')).toEqual({ prefix: '你好', suffix: '。', removed: '🍎', added: '🍐' });
  expect(changedSpan('abc', 'abc!').added).toBe('!');
  expect(changedSpan('abc', 'ab').removed).toBe('c');
});

it('refuses stale, deleted, synced or superseded targets without leaving receipts', async () => {
  const db = await getDatabase();
  const write = prepareRevision('turn', target, 'Better', () => true);
  await expect(prepareRevision('stale', target, 'Better', () => false)('apply')).rejects.toThrow(RevisionConflict);
  expect(await db.get('annotations', note.id)).toEqual(note);
  for (const change of [{ updatedAt: 11 }, { comment: 'Synced' }, { documentId: 'other' }]) {
    await db.put('annotations', { ...note, ...change }, note.id);
    await expect(write('apply')).rejects.toThrow(RevisionConflict);
  }
  await db.put('annotations', note, note.id);
  await db.put('settings', { annotations: { [note.id]: Date.now() }, bookmarks: {}, vocab: {} }, 'tombstones');
  await expect(write('apply')).rejects.toThrow(RevisionConflict);
  await db.delete('annotations', note.id);
  await expect(write('apply')).rejects.toThrow(RevisionConflict);
  expect(await db.count('assistantProposals')).toBe(0);
});

it('guards undo and redo, including edits from other windows', async () => {
  const db = await getDatabase();
  const write = prepareRevision('turn', target, 'Better', () => true);
  await write('apply');
  await expect(write('apply')).rejects.toThrow();
  await write('undo');
  expect(await db.get('annotations', note.id)).toMatchObject({ comment: 'Draft' });
  await write('redo');
  const saved = (await db.get('annotations', note.id))!;
  expect(saved.comment).toBe('Better');
  await db.put('annotations', { ...saved, comment: 'Newer' }, note.id);
  await expect(write('undo')).rejects.toThrow(RevisionConflict);
  expect((await db.get('annotations', note.id))?.comment).toBe('Newer');
});

it('keeps unrelated block edits and refuses quote snapshots', async () => {
  const db = await getDatabase();
  for (const kind of ['paragraph', 'quote'] as const) {
    const page = revise(newPage('Notes', meta.id), [block({ kind, text: 'Draft' }), block({ kind: 'heading', text: 'Other' })]);
    const [entry, other] = visible(page);
    const write = prepareRevision(kind, { ...target, id: entry.id, updatedAt: entry.updatedAt,
      notebook: { pageId: page.id, documentId: meta.id, kind } }, 'Better', () => true);
    await db.put('notebookPages', revise(page, [entry, { ...other, text: 'Synced' }]));
    if (kind === 'quote') await expect(write('apply')).rejects.toThrow(RevisionConflict);
    else {
      await write('apply');
      expect(visible((await db.get('notebookPages', page.id))!).map(b => b.text)).toEqual(['Better', 'Synced']);
    }
  }
});

it('keeps only static suggestions when restoring chat history', () => {
  const [saved] = sanitizeChats([{ documentId: meta.id, drafts: [''], messages: [[{
    question: 'Improve', answer: '', state: 'complete', revisionTarget: target, suggestion: 'Better',
  }]] }]);
  expect(saved.messages[0][0].suggestion).toBe('Better');
  expect(JSON.stringify(saved)).not.toContain('Draft');
  expect(saved.messages[0][0].revisionTarget).toBeUndefined();
});
