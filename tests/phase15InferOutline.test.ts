import 'fake-indexeddb/auto';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { describe, expect, it, vi } from 'vitest';
import { extractPageLayout } from '../src/core/pdf/extractParagraphs';
import { clearDocumentParagraphCache, peekPageLayout, scanPageLayout } from '../src/core/pdf/paragraphCache';
import { isCaptionParagraph } from '../src/core/pdf/pageFigures';
import type { LayoutLine, PageTextLayout } from '../src/core/pdf/extractParagraphs';
import {
  INFER_OUTLINE_ALGORITHM, applyOutlineEdits, inferOutline, parseNumbering, storedInferredOutline,
} from '../src/core/pdf/inferOutline';
import type { InferPage } from '../src/core/pdf/inferOutline';
import type { InferredOutline, OutlineItem, PdfDocumentMeta, WorkspaceBackupV1 } from '../src/types';
import { mergeInferredOutlines, mergeWorkspaceSnapshots } from '../src/core/storage/syncMerge';
import { isInferredOutline, readerStorage, sanitizeDocumentMeta } from '../src/core/storage/db';

const BODY = 0.011;
const PITCH = 0.016;

interface Spec {
  size?: number;
  font?: string;
  noise?: boolean;
  math?: boolean;
  x?: number;
}

/** A line at `y` (top), body-sized and in the body font unless told otherwise. */
function line(text: string, y: number, { size = BODY, font = 'body', noise = false, math = false, x = 0.1 }: Spec = {}): LayoutLine {
  return {
    text, rect: { x, y, width: 0.8, height: size }, baseline: y + size, fontHeight: size, noise, mathLike: math, fontName: font,
  };
}

/** Body text from `from` for `count` lines, one pitch apart. */
function body(from: number, count: number, text = 'Body text that runs across the column and keeps going on.') {
  return Array.from({ length: count }, (_, index) => line(text, from + index * PITCH));
}

function page(pageNumber: number, lines: LayoutLine[]): InferPage {
  const layout: PageTextLayout = { paragraphs: [], lineHeight: PITCH, visualLines: lines.sort((a, b) => a.baseline - b.baseline) };
  return { pageNumber, layout };
}

const titles = (items: OutlineItem[]): unknown[] => items.map((item) => item.items.length ? [item.title, titles(item.items)] : item.title);

/** A LaTeX-style paper: large numbered sections, bold numbered subsections, a running head and page numbers. */
function paper(): InferPage[] {
  const head = (n: number) => [line('Preprint under review', 0.03), line(String(n), 0.96)];
  return [
    page(1, [...head(1), line('A Study of Reading', 0.08, { size: 0.025 }),
      line('Abstract', 0.2, { font: 'bold' }), ...body(0.22, 8),
      line('1 Introduction', 0.4, { size: 0.0135, font: 'bold' }), ...body(0.42, 20)]),
    page(2, [...head(2), ...body(0.1, 10),
      line('2 Method', 0.3, { size: 0.0135, font: 'bold' }), ...body(0.32, 5),
      line('2.1 Data', 0.45, { font: 'bold' }), ...body(0.47, 5),
      line('2.2 Model', 0.6, { font: 'bold' }), ...body(0.62, 5),
      line('Figure 1: An overview of the model', 0.8, { font: 'bold' })]),
    page(3, [...head(3), ...body(0.1, 5),
      // A numbered list in body text: body font and size, no room above.
      line('1. We read the papers', 0.18), line('2. We take notes', 0.18 + PITCH), ...body(0.18 + PITCH * 2, 3),
      line('3 Results', 0.4, { size: 0.0135, font: 'bold' }), ...body(0.42, 5),
      line('7 Stray Number', 0.6, { size: 0.0135, font: 'bold' }), ...body(0.62, 3),
      line('References', 0.8, { size: 0.0135, font: 'bold' }), ...body(0.82, 3)]),
  ];
}

describe('Phase 15 inferred outline', () => {
  it('reads section numbering', () => {
    expect(parseNumbering('2.1 Data')).toMatchObject({ numbers: [2, 1], kind: 'arabic', rest: 'Data' });
    expect(parseNumbering('1. Introduction')).toMatchObject({ numbers: [1], kind: 'arabic' });
    expect(parseNumbering('IV. EXPERIMENTS')).toMatchObject({ numbers: [4], kind: 'roman' });
    expect(parseNumbering('A.2 Proofs')).toMatchObject({ numbers: [1001, 2], kind: 'letter' });
    expect(parseNumbering('A Simple Method')).toBeUndefined();
    expect(parseNumbering('第三章 实验')).toMatchObject({ numbers: [3], kind: 'cjk', rest: '实验' });
    expect(parseNumbering('第十二章 结论')).toMatchObject({ numbers: [12] });
    expect(parseNumbering('二、相关工作')).toMatchObject({ numbers: [2], rest: '相关工作' });
    expect(parseNumbering('2024 was a year')).toBeUndefined();
  });

  it('finds numbered sections and subsections, skipping title, heads, captions, lists and stray numbers', () => {
    const items = inferOutline(paper());
    expect(titles(items)).toEqual(['Abstract', '1 Introduction', ['2 Method', ['2.1 Data', '2.2 Model']], '3 Results', 'References']);
    expect(items[1]).toMatchObject({ pageNumber: 1, top: 0.4, source: 'inferred' });
  });

  it('gives up below two headings', () => {
    expect(inferOutline([page(1, [line('1 Introduction', 0.3, { size: 0.0135 }), ...body(0.32, 30)])])).toEqual([]);
    expect(inferOutline([])).toEqual([]);
  });

  it('nests unnumbered headings by size, if each style recurs', () => {
    const pages = [
      page(1, [...body(0.1, 4), line('Getting Started', 0.2, { size: 0.02 }), ...body(0.23, 4),
        line('Installing', 0.35, { size: 0.015 }), ...body(0.37, 4), line('Pull quote, once only', 0.55, { size: 0.03 }), ...body(0.6, 6)]),
      page(2, [...body(0.1, 4), line('Configuring', 0.2, { size: 0.015 }), ...body(0.22, 4),
        line('Going Further', 0.4, { size: 0.02 }), ...body(0.43, 10)]),
    ];
    expect(titles(inferOutline(pages))).toEqual([['Getting Started', ['Installing', 'Configuring']], 'Going Further']);
  });

  it('reads Chinese chapters and IEEE-style Roman sections with lettered subsections', () => {
    const chinese = [page(1, [...body(0.1, 3), line('第一章 绪论', 0.2), ...body(0.22, 4),
      line('第二章 方法', 0.4), ...body(0.42, 4), line('第一节 数据', 0.55), ...body(0.57, 4)])];
    expect(titles(inferOutline(chinese))).toEqual(['第一章 绪论', ['第二章 方法', ['第一节 数据']]]);
    const ieee = [page(1, [...body(0.1, 3), line('I. INTRODUCTION', 0.2, { font: 'caps' }), ...body(0.22, 4),
      line('II. METHOD', 0.4, { font: 'caps' }), ...body(0.42, 4), line('A. Dataset', 0.55, { font: 'italic' }), ...body(0.57, 8)])];
    expect(titles(inferOutline(ieee))).toEqual(['I. INTRODUCTION', ['II. METHOD', ['A. Dataset']]]);
  });

  it('ignores noise and math lines', () => {
    const pages = [page(1, [...body(0.1, 3), line('1 Introduction', 0.2, { size: 0.0135, noise: true }),
      line('2 x = y + z', 0.3, { size: 0.0135, math: true }), line('Discussion', 0.5, { size: 0.0135 }), ...body(0.52, 4),
      line('Conclusion', 0.7, { size: 0.0135 }), ...body(0.72, 4)])];
    expect(titles(inferOutline(pages))).toEqual(['Discussion', 'Conclusion']);
  });

  it('keeps the reader edits and drops stale results', () => {
    const items = inferOutline(paper());
    const edited = applyOutlineEdits(items, { renamed: { [items[1].id]: 'Intro' }, removed: [items[2].items[0].id, items[4].id] });
    expect(titles(edited)).toEqual(['Abstract', 'Intro', ['2 Method', ['2.2 Model']], '3 Results']);
    expect(storedInferredOutline({ algorithm: INFER_OUTLINE_ALGORITHM, items, edits: { removed: [items[0].id] } })).toHaveLength(4);
    expect(storedInferredOutline({ algorithm: INFER_OUTLINE_ALGORITHM - 1, items })).toBeUndefined();
    expect(storedInferredOutline({ algorithm: INFER_OUTLINE_ALGORITHM, items, hidden: true })).toBeUndefined();
  });

  it('stores only well-formed records with a document', () => {
    const items = inferOutline(paper());
    const record = { algorithm: INFER_OUTLINE_ALGORITHM, items, edits: { renamed: { a: 'b' }, removed: ['c'] } };
    expect(isInferredOutline(record)).toBe(true);
    expect(isInferredOutline({ algorithm: 1, items: [{ id: 'x', title: 3, pageNumber: 1, items: [] }] })).toBe(false);
    expect(isInferredOutline({ algorithm: 1, items, edits: { removed: [1] } })).toBe(false);
    const meta: PdfDocumentMeta = { id: 'd', name: 'a.pdf', size: 1, numPages: 3, lastPage: 1, lastOpenedAt: 1 };
    expect(sanitizeDocumentMeta({ ...meta, inferredOutline: record }).inferredOutline).toBe(record);
    expect(sanitizeDocumentMeta({ ...meta, inferredOutline: { algorithm: 'x' } as never })).toEqual(meta);
  });
});

const pdfLine = (str: string, x: number, baseline: number, width = 237, height = 10, fontName = 'body') =>
  ({ str, transform: [height, 0, 0, height, x, 1000 - baseline], width, height, fontName });
const pdfPage = (items: ReturnType<typeof pdfLine>[]) => ({
  getViewport: () => ({ width: 600, height: 1000, convertToViewportPoint: (x: number, y: number) => [x, 1000 - y] }),
  getTextContent: async () => ({ items }),
}) as unknown as PDFPageProxy;

it('extracts heading metrics per column and infers two-column reading order within full-width bands', async () => {
  const items = [];
  for (let y = 150; y <= 514; y += 14) {
    if (![178, 192, 346, 360, 430, 444, 500].includes(y)) items.push(pdfLine('Left-column narrative with enough body text for weighting.', 47, y));
    if (![206, 220, 500].includes(y)) items.push(pdfLine('Long body text in the right column at the same baseline.', 319, y));
  }
  items.push(pdfLine('1 Introduction', 47, 192, 120, 12));
  items.push(pdfLine('3 Experiments', 319, 220, 122, 12));
  items.push(pdfLine('2 Method', 47, 360, 60, 12));
  items.push(pdfLine('2.1 3D Reconstruction', 47, 444, 178, 12));
  items.push(pdfLine('Discussion', 45, 552, 520, 12));
  for (let y = 580; y <= 636; y += 14) {
    items.push(pdfLine('Text below a full-width heading in the left column.', 47, y));
    items.push(pdfLine('Text below a full-width heading in the right column.', 319, y));
  }
  items.push(pdfLine('4 Conclusions', 47, 670, 110, 12));
  const layout = await extractPageLayout(pdfPage(items), 2);
  expect(layout.columnGutters?.length).toBeGreaterThan(0);
  const heading = layout.visualLines?.find((item) => item.text === '2 Method');
  expect(heading?.fontHeight).toBeCloseTo(0.012, 7);
  expect(heading?.baseline).toBeCloseTo(0.36, 7);
  expect(layout.visualLines?.find((item) => item.baseline === heading?.baseline && item.rect.x > 0.5)?.fontHeight)
    .toBeCloseTo(0.01, 7);
  expect(titles(inferOutline([{ pageNumber: 2, layout }]))).toEqual([
    '1 Introduction', ['2 Method', ['2.1 3D Reconstruction']], '3 Experiments', 'Discussion', '4 Conclusions',
  ]);
});

it.each(['A. Proofs', 'A Proofs', 'Appendix A'])('accepts %s and its numbered subsection after Arabic sections', (appendix) => {
  const appendices = page(4, [...body(0.1, 4),
    line(appendix, 0.35, { size: 0.014 }), ...body(0.38, 5),
    line('A.1 Lemmas', 0.55, { size: 0.014 }), ...body(0.58, 5),
  ]);
  expect(titles(inferOutline([...paper(), appendices])).at(-1)).toEqual([appendix, ['A.1 Lemmas']]);
});

it('starts an IEEE appendix at the root after References and accepts explicit Appendix A.1 without a separate parent', () => {
  const font = { font: 'bold' };
  const pages = [page(1, [...body(0.12, 4),
    line('I. INTRODUCTION', 0.3, font), ...body(0.33, 5), line('II. METHOD', 0.48, font),
    ...body(0.51, 4), line('A. Dataset', 0.65, font), ...body(0.68, 5)]),
  page(2, [line('References', 0.19), ...body(0.23, 5), line('Appendix', 0.37), ...body(0.4, 4),
    line('Appendix A.1', 0.55, font), ...body(0.58, 6), line('B. Proofs', 0.76, font), ...body(0.79, 5)])];
  expect(titles(inferOutline(pages))).toEqual([
    'I. INTRODUCTION', ['II. METHOD', ['A. Dataset']], 'References', 'Appendix', 'Appendix A.1', 'B. Proofs',
  ]);
});

it('does not enter Roman numbering after a rejected Roman candidate', () => {
  const pages = [page(2, [...body(0.1, 4), line('1 Introduction', 0.25),
    ...body(0.28, 4), line('VII. Stray', 0.4, { font: 'bold' }),
    ...body(0.43, 4), line('A. Proofs', 0.6, { font: 'bold' }), ...body(0.65, 4)])];
  expect(titles(inferOutline(pages))).toEqual(['1 Introduction', 'A. Proofs']);
});

it('rejects body prose and caption forms while retaining real heading names', () => {
  const pages = [page(1, [...body(0.1, 5), line('A Simple Method', 0.25, { size: 0.026 }),
    line('Results on ImageNet show considerable gains', 0.35), ...body(0.366, 4),
    line('方法在多个数据集上', 0.5), ...body(0.516, 4),
    { ...line('Results', 0.64), rect: { x: 0.1, y: 0.64, width: 0.1, height: BODY } }, ...body(0.656, 4),
    line('1 Introduction', 0.8)]),
  page(2, [...body(0.1, 4), line('Algorithms', 0.25), line('Tables', 0.35), line('Figures', 0.45),
    line('Tabular Data', 0.5), line('Schemes', 0.55), line('Listings', 0.6),
    line('Table A.1: Data', 0.7, { size: 0.014 }), line('Figure II: Data', 0.8, { size: 0.014 })])];
  expect(titles(inferOutline(pages))).toEqual(['1 Introduction', 'Algorithms', 'Tables', 'Figures', 'Tabular Data', 'Schemes', 'Listings']);
  for (const caption of ['Fig.3 Caption', 'Figure S1', 'Table A.1: Data', 'Figure IV', 'Listing 2a', 'Scheme 3', '图一', '算法十二']) {
    expect(isCaptionParagraph(caption), caption).toBe(true);
  }
  for (const heading of ['Algorithms', 'Tables', 'Figures', 'Tabular Data', 'Schemes', 'Listings', 'Table a.1', 'Scheme Design']) {
    expect(isCaptionParagraph(heading), heading).toBe(false);
  }
});

it('handles Chinese part numbering, numeric/lowercase titles, and unique stable IDs for same-Y columns', () => {
  expect(parseNumbering('第一部分 方法')).toMatchObject({ numbers: [1], rest: '方法' });
  expect(parseNumbering('第一百零二章 方法')).toMatchObject({ numbers: [102], rest: '方法' });
  expect(parseNumbering('第0章 方法')).toBeUndefined();
  expect(parseNumbering('3.1 t-SNE')).toMatchObject({ numbers: [3, 1], rest: 't-SNE' });
  const half = (text: string, x: number, y: number) => {
    const item = line(text, y, { x });
    return { ...item, rect: { ...item.rect, width: 0.36 } };
  };
  const spread = page(2, [half('1 Introduction', 0.08, 0.35), half('2 Method', 0.55, 0.35)]);
  spread.layout.columnGutters = [{ left: 0.45, right: 0.55, top: 0.3, bottom: 0.8 }];
  const items = inferOutline([spread]);
  expect(titles(items)).toEqual(['1 Introduction', '2 Method']);
  expect(new Set(items.map(({ id }) => id)).size).toBe(2);
  expect(inferOutline([spread])).toEqual(items);
});

it('validates inferred outline records, including nested fields and document bounds', async () => {
  const item = inferOutline(paper())[0];
  const record = { algorithm: INFER_OUTLINE_ALGORITHM, items: [item] };
  expect(isInferredOutline(Object.assign([], record))).toBe(false);
  expect(isInferredOutline({ ...record, edits: [] })).toBe(false);
  expect(isInferredOutline({ ...record, edits: { renamed: ['wrong'] } })).toBe(false);
  for (const patch of [{ pageNumber: null }, { pageNumber: 0 }, { pageNumber: 4 }, { top: 1.01 }, { top: -0.01 }, { source: 'pdf' }, { source: undefined }]) {
    expect(isInferredOutline({ ...record, items: [{ ...item, ...patch }] }, 3)).toBe(false);
  }
  const meta = { id: 'validate-outline', name: 'Paper.pdf', size: 10, numPages: 3, lastPage: 1, lastOpenedAt: 1 };
  await readerStorage.mergeDocuments([meta]);
  const invalid = { ...record, items: [{ ...item, source: 'pdf' as const }] };
  expect(await readerStorage.updateDocumentMeta(meta.id, { inferredOutline: invalid })).not.toHaveProperty('inferredOutline');
});

it('merges stored outlines, user edits and hidden state in both sync and backup import paths', async () => {
  const meta: PdfDocumentMeta = { id: 'merge-outline', name: 'Paper.pdf', size: 10, numPages: 3, lastPage: 1, lastOpenedAt: 1 };
  const items = inferOutline(paper());
  const outline: InferredOutline = {
    algorithm: INFER_OUTLINE_ALGORITHM, items, hidden: true, edits: { renamed: { [items[0].id]: 'Overview' } },
  };
  const edited = { ...meta, inferredOutline: outline };
  const openedLater = { ...meta, lastOpenedAt: 5, lastPage: 2 };
  const otherEdit = { ...openedLater, inferredOutline: {
    algorithm: INFER_OUTLINE_ALGORITHM - 1, items: [], edits: { removed: [items[1].id], renamed: { [items[2].id]: 'Model' } },
  } };
  const snapshot = (doc: PdfDocumentMeta): WorkspaceBackupV1 => ({
    format: 'lexipdf-workspace-backup', version: 1, exportedAt: 5, appVersion: '0.6.0', includesApiKey: false,
    data: { documents: [doc], annotations: [], vocab: [] },
  });
  expect(mergeWorkspaceSnapshots(snapshot(edited), snapshot(openedLater)).data.documents[0])
    .toMatchObject({ lastPage: 2, inferredOutline: outline });
  const merged = mergeWorkspaceSnapshots(snapshot(edited), snapshot(otherEdit));
  expect(mergeWorkspaceSnapshots(snapshot(otherEdit), snapshot(edited))).toEqual(merged);
  const expected = {
    algorithm: INFER_OUTLINE_ALGORITHM, items, hidden: true,
    edits: { removed: [items[1].id], renamed: { [items[0].id]: 'Overview', [items[2].id]: 'Model' } },
  };
  expect(merged.data.documents[0].inferredOutline).toEqual(expected);
  await readerStorage.mergeDocuments([edited]);
  await readerStorage.mergeDocuments([openedLater, otherEdit]);
  expect((await readerStorage.getDocument(meta.id))?.inferredOutline).toEqual(expected);
  await readerStorage.saveDocument(edited, Uint8Array.of(7));
  expect((await readerStorage.getDocument(meta.id))?.inferredOutline).toEqual(expected);
  await readerStorage.mergeDocuments([{ ...otherEdit, lastOpenedAt: 6, inferredOutline: { ...otherEdit.inferredOutline, hidden: false } }]);
  expect((await readerStorage.getDocument(meta.id))?.inferredOutline).toMatchObject({ hidden: false, edits: expected.edits });
});

it('shares simultaneous page scans and does not revive results or clear a newer scan on document close', async () => {
  const releases: Array<(page: PDFPageProxy) => void> = [];
  const load = vi.fn(() => new Promise<PDFPageProxy>((resolve) => { releases.push(resolve); }));
  const doc = { getPage: load } as unknown as PDFDocumentProxy;
  const first = scanPageLayout(doc, 415, 1);
  const second = scanPageLayout(doc, 415, 1);
  expect(load).toHaveBeenCalledOnce();
  clearDocumentParagraphCache(415);
  const third = scanPageLayout(doc, 415, 1);
  releases[0](pdfPage([pdfLine('Text', 60, 200)]));
  expect(await first).toBe(await second);
  expect(peekPageLayout(doc, 415, 1)).toBeUndefined();
  const fourth = scanPageLayout(doc, 415, 1);
  expect(load).toHaveBeenCalledTimes(2);
  releases[1](pdfPage([pdfLine('Fresh text', 60, 200)]));
  expect(await third).toBe(await fourth);
  expect(peekPageLayout(doc, 415, 1)).toBe(await third);
});

it('resolves competing title and visibility edits by the actual edit time instead of a later open', () => {
  const items = inferOutline(paper());
  const id = items[0].id;
  const changed = {
    algorithm: INFER_OUTLINE_ALGORITHM, items, hidden: true, hiddenAt: 40,
    edits: { renamed: { [id]: 'Edited title' }, renamedAt: { [id]: 40 } },
  };
  const openedLater = {
    ...changed, hidden: false, hiddenAt: 10,
    edits: { renamed: { [id]: 'Old title' }, renamedAt: { [id]: 10 } },
  };
  const expected = { ...changed, edits: { ...changed.edits, removed: [] } };
  expect(mergeInferredOutlines(changed, openedLater, 50, 100)).toEqual(expected);
  expect(mergeInferredOutlines(openedLater, changed, 100, 50)).toEqual(expected);
  expect(isInferredOutline({ ...changed, hiddenAt: -1 })).toBe(false);
  expect(isInferredOutline({ ...changed, edits: { ...changed.edits, renamedAt: { other: 42 } } })).toBe(false);
});
