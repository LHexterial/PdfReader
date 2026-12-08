import { describe, expect, it } from 'vitest';
import type { LayoutLine, PageTextLayout } from '../src/core/pdf/extractParagraphs';
import {
  INFER_OUTLINE_ALGORITHM, applyOutlineEdits, inferOutline, parseNumbering, storedInferredOutline,
} from '../src/core/pdf/inferOutline';
import type { InferPage } from '../src/core/pdf/inferOutline';
import type { OutlineItem, PdfDocumentMeta } from '../src/types';
import { isInferredOutline, sanitizeDocumentMeta } from '../src/core/storage/db';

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
