import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { active, block, cleanPages, markdown, mergePages, newPage, removePage, revise, textBlock, visible } from '../src/core/notebook/model';
import { addEntry, editPage, restoreNotebook } from '../src/core/notebook/storage';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { serializeSyncSnapshot } from '../src/core/sync/types';
import { getDatabase } from '../src/core/storage/db';

it('merges independent edits, keeps deletions and converges regardless of operand order', () => {
  const base = revise(newPage('Paper', 'A'), ['a', 'b', 'c'].map(textBlock));
  const [a, b, c] = visible(base);
  const local = revise(base, [{ ...a, text: 'first' }, b, c]);
  const remote = revise(base, [a, { ...b, text: 'second' }]);
  const merged = mergePages([local], [remote]);
  expect(merged).toEqual(mergePages([remote], [local]));
  expect(visible(merged[0]).map(b => b.text)).toEqual(['first', 'second']);
  expect(mergePages(merged, [base])).toEqual(merged);
  const deleted = removePage(merged[0]);
  expect(active(mergePages([deleted], [base])[0])).toBe(false);
  const revived = revise(deleted, [textBlock('new')], 'Revived');
  expect(visible(mergePages([base], [revived])[0]).map(b => b.text)).toEqual(['new']);
});

it('exports block types and references, retaining wiki links only for Obsidian', () => {
  const page = revise(newPage('Notes'), [textBlock('# Heading'), textBlock('- [[Paper]]'), textBlock('> Quote'),
    block({ kind: 'answer', text: 'Explanation', anchors: [{ documentId: 'id', name: 'trial.pdf', page: 4 }] }),
    block({ kind: 'word', text: 'baseline', detail: '基线' })]);
  expect(markdown(page)).toBe('# Notes\n\n## Heading\n\n- Paper\n\n> Quote\n\n*AI-assisted*\n\nExplanation (trial.pdf, p. 4)\n\n**baseline** — 基线\n');
  expect(markdown(page, 'obsidian')).toContain('[[Paper]]');
  expect(markdown(page, 'outline')).toContain('- Heading\n- Paper');
  expect(() => revise(page, Array(2001).fill(textBlock('')))).toThrow(RangeError);
});

it('flushes edits before backup, allows only text and anchors, and syncs without the chat envelope', async () => {
  const input = { ...block({ kind: 'answer', text: 'Chosen answer', messageId: 'answer-id',
    anchors: [{ documentId: 'id', name: 'trial.pdf', page: 1, rotation: 90, rect: { x: .2, y: .1, width: .2, height: .3 } }] }),
    image: 'private image', apiKey: 'secret', tool_calls: ['write'] };
  const page = revise(newPage('Reference', 'id'), [input]);
  editPage(page);
  const backup = await createWorkspaceBackup();
  const serialized = serializeSyncSnapshot(backup);
  expect(serialized).not.toMatch(/private image|secret|tool_calls/);
  expect(cleanPages(backup.data.notebookPages)[0].blocks[0].anchors).toEqual(input.anchors);
  const db = await getDatabase();
  await restoreNotebook([], true);
  await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify(backup)));
  expect((await db.get('notebookPages', page.id))?.blocks[0].text).toBe('Chosen answer');
  const remote = parseWorkspaceBackup(serialized);
  remote.data.notebookPages = [revise(page, [])];
  await applyWorkspaceSync(remote, Date.now());
  expect(visible((await db.get('notebookPages', page.id))!)).toEqual([]);
  await restoreWorkspaceBackup(backup);
  expect(visible((await db.get('notebookPages', page.id))!)).toEqual([]);
  const result = await addEntry('id', 'Reference', { kind: 'paragraph', text: 'after sync' });
  expect(result.pageId).toBe(page.id);
});

it('exports only live pages, with unique portable UTF-8 names, linked values and no private attachments', async () => {
  const { archive, renderPages } = await import('../src/core/notebook/export');
  const { strFromU8, unzipSync } = await import('fflate');
  const anchor = { documentId: 'trial', name: 'trial.pdf', page: 2 };
  const page = revise(newPage('实验'), [
    block({ kind: 'quote', text: 'snapshot', annotationId: 'highlight', anchors: [anchor] }),
    block({ kind: 'word', text: 'trial', detail: 'old', vocabId: 'v' }),
    block({ kind: 'answer', text: '[[Paper]]', origin: 'private-doc-id', messageId: 'private-message' }),
    block({ kind: 'quote', text: 'surviving quote', annotationId: 'missing' }),
  ]);
  const files = renderPages([page, newPage('实验'), newPage('CON'), newPage('../x/y'), removePage(newPage('deleted'))],
    'obsidian', [{ id: 'highlight', quote: 'current quote', comment: 'new comment', documentId: 'trial',
      pageNumber: 2, kind: 'highlight', color: 'mint', rects: [], createdAt: 1, updatedAt: 1 }],
    [{ id: 'v', word: 'trial', normalized: 'trial', summaryZh: '试验', createdAt: 1, updatedAt: 1 }]);
  const entries = unzipSync(await archive(files));
  expect(Object.keys(entries)).toEqual(['实验.md', '实验 (2).md', '_CON.md', '-x-y.md']);
  const body = strFromU8(entries['实验.md']);
  expect(body).toContain('current quote');
  expect(body).toContain('new comment (trial.pdf, p. 2)');
  expect(body).toContain('**trial** — 试验');
  expect(body).toContain('[[Paper]]');
  expect(body).toContain('surviving quote');
  expect(body).not.toMatch(/private-|snapshot/);
});
