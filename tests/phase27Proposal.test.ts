import 'fake-indexeddb/auto';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, it } from 'vitest';
import { commitProposal, preview, resolveCall, wantsMark } from '../src/core/assistant/proposal';
import { getDatabase } from '../src/core/storage/db';
import { exportAnnotatedPdf } from '../src/core/pdf/exportPdf';
import { createSamplePdf } from './fixtures/samplePdf';
import type { OpenDocument } from '../src/store/readerState';

const meta = { id: 'proposal-test', name: 'test.pdf', numPages: 2, lastOpenedAt: 1, size: 400, lastPage: 1 };
const doc = { instance: 10, docMeta: meta, pdfDoc: { numPages: 2 } } as OpenDocument;
const rect = { x: 0.1, y: 0.2, width: 0.3, height: 0.04 };
const selection = { text: 'two lines', page: 1, rect, selection: [rect, { ...rect, y: 0.25 }] };
const args = { sourceId: 's1', quote: selection.text, comment: '', color: 'sky' };

it('requires a single exact quote and rejects invented coordinates, tools and targets', async () => {
  expect(wantsMark('帮我标注重点')).toBe(true);
  expect(wantsMark('请标注本页')).toBe(true);
  expect(wantsMark('如何标注本页')).toBe(false);
  expect(wantsMark('不要高亮这句话')).toBe(false);
  expect(wantsMark('请标黄刚才的原句')).toBe(true);
  expect(wantsMark('explain page 1')).toBe(false);
  const resolve = (data: object) => resolveCall(doc, [selection], 'propose_highlights', JSON.stringify(data));
  for (const patch of [{ sourceId: 's2' }, { quote: 'lines' }, { rect }, { page: 1 }, { color: 'red' }])
    expect(await resolve({ ...args, ...patch })).toBeUndefined();
  expect(await resolveCall(doc, [selection], 'apply', JSON.stringify(args))).toBeUndefined();
  expect(await preview(doc, { page: 1, text: 'same same', paragraph: 0 }, 'same', '', 'amber')).toBeUndefined();
  expect((await resolve(args))?.draft.rects).toEqual(selection.selection);
});

it('anchors image notes only to the supplied region, with no fabricated text geometry', async () => {
  const source = { text: '', rect, page: 2 };
  const note = { ...args, quote: '', comment: 'A diagram' };
  const resolve = (name: string, data: object) => resolveCall(doc, [source], name, JSON.stringify(data));
  expect(await resolve('propose_highlights', note)).toBeUndefined();
  expect(await resolve('propose_notes', { ...note, quote: 'OCR' })).toBeUndefined();
  expect((await resolve('propose_notes', note))?.draft).toMatchObject({ kind: 'area', rects: [rect], pageNumber: 2 });
});

it('rolls back both stores on conflicts, rejects stale tabs and never replays a committed proposal', async () => {
  const db = await getDatabase();
  await db.put('documents', meta);
  const proposal = (await preview(doc, selection, selection.text, 'Explanation', 'mint'))!;
  const item = { ...proposal.draft, id: 'original', createdAt: 1, updatedAt: 1 };
  expect(await commitProposal(proposal, item, () => ({ ...doc, instance: 11 }))).toBeUndefined();
  expect(await db.count('assistantProposals')).toBe(0);
  await db.put('annotations', item, item.id);
  await expect(commitProposal(proposal, item, () => doc)).rejects.toThrow();
  expect(await db.count('assistantProposals')).toBe(0);
  await db.delete('annotations', item.id);
  await commitProposal(proposal, item, () => doc);
  await expect(commitProposal(proposal, { ...item, id: 'again' }, () => doc)).rejects.toThrow();
  expect(await db.count('assistantProposals')).toBe(1);
  expect(await db.count('annotations')).toBe(1);
});

it('exports readable native annotations without changing the original PDF', async () => {
  const bytes = await createSamplePdf();
  const original = bytes.slice();
  const text = await preview(doc, selection, selection.text, 'Explanation', 'amber');
  const area = await preview(doc, { page: 1, rect: { ...rect, y: 0.6 }, text: '' }, '', 'Chart', 'mint');
  const copy = await exportAnnotatedPdf(bytes, [text!, area!].map(({ draft }, i) =>
    ({ ...draft, id: 'note' + i, createdAt: 1, updatedAt: 1 })));
  expect(bytes).toEqual(original);
  const task = getDocument({ data: copy.slice(), verbosity: 0 });
  try {
    const page = await (await task.promise).getPage(1);
    const notes = await page.getAnnotations();
    expect(notes.map(note => note.subtype)).toEqual(expect.arrayContaining(['Highlight', 'Square']));
    expect(notes.map(note => note.contentsObj.str)).toEqual(expect.arrayContaining(['Explanation', 'Chart']));
  } finally { await task.destroy(); }
});
