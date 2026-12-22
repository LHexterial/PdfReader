import { describe, expect, it } from 'vitest';
import { pageColumns } from '../src/components/viewer/columnView';
import { planAnnotationPass } from '../src/core/pdf/passPlan';
import type { AnnotationColor, AnnotationRecord, NormalizedRect } from '../src/types';
import { layoutFor, modelFor, PAPER28_MODEL_PAGES } from './fixtures/paper28';

let made = 0;
const mark = (id: string, pageNumber: number, rects: NormalizedRect[], extra: Partial<AnnotationRecord> = {}): AnnotationRecord => ({
  id, documentId: 'paper', pageNumber, kind: 'highlight', color: 'amber', rects, quote: id, comment: '',
  createdAt: ++made, updatedAt: made, ...extra,
});
const at = (x: number, y: number, width = .3, height = .02): NormalizedRect => ({ x, y, width, height });
const columnsOf = (page: number) => pageColumns(layoutFor(page as Page));
/** Newest and lowest first, so nothing passes by keeping the order given. */
const plan = (annotations: AnnotationRecord[], colors?: AnnotationColor[], columns: Parameters<typeof planAnnotationPass>[0]['columnsOf'] = columnsOf) =>
  planAnnotationPass({ annotations: [...annotations].reverse(), colors, columnsOf: columns });
const ids = (stops: ReturnType<typeof plan>) => stops.map(({ id }) => id);

type Page = (typeof PAPER28_MODEL_PAGES)[number];
/** How the paragraphs begin, as printed: down the left column, then the right. The fixture stores them by height. */
const PRINTED: Record<Page, string[]> = {
  3: ['This report', 'Readers differ', 'Earlier studies', 'What does', 'We use three', 'Numbers are', 'Readers who'],
  4: ['Long words', 'Sentences in', 'Decimal numbers', 'Each figure', 'Cross-references', 'Footnotes are', 'Quotations from'],
  9: ['A second pass', 'Column order', 'Here c(m)', 'Readers can', 'The same rules', 'A mark that', 'Several readers', 'Selection treats', 'Lines that mix'],
};
/** A mark on the first line of each of these paragraphs. */
const paragraphs = (page: Page) => PRINTED[page].map((start) => {
  const { rect } = modelFor(page).paragraphs.find(({ text }) => text.startsWith(start))!;
  return mark(start, page, [{ ...rect, height: .015 }]);
});

describe('reading order', () => {
  it.each(PAPER28_MODEL_PAGES)('follows the text of page %i down the left column, then the right', (page) => {
    const marks = paragraphs(page);
    const [left, right] = columnsOf(page)!;
    const stops = plan(marks);
    expect(ids(stops)).toEqual(marks.map(({ id }) => id));
    const sides = stops.map(({ rects }) => rects[0].x >= right.left - .01);
    expect(sides).toContain(true);
    expect(sides).toEqual([...sides].sort());
    expect(left.right).toBeLessThan(right.left);
    // By height alone the two columns would be mixed.
    expect(ids(plan(marks, undefined, () => undefined))).not.toEqual(ids(stops));
  });

  it('goes page by page, and numbers the stops through the document', () => {
    const marks = PAPER28_MODEL_PAGES.flatMap(paragraphs);
    const stops = plan(marks);
    expect(ids(stops)).toEqual(marks.map(({ id }) => id));
    expect(stops.map(({ order }) => order)).toEqual(stops.map((_, i) => i));
  });

  const two = () => [{ left: .1, right: .48, top: .2, bottom: .9 }, { left: .52, right: .9, top: .2, bottom: .9 }];
  it('reads a mark across both columns, a title and a footer in their place', () => {
    const marks = [
      mark('title', 1, [at(.6, .05)]), mark('left', 1, [at(.1, .3)]), mark('right', 1, [at(.55, .25)]),
      mark('across', 1, [at(.2, .5, .6)]), mark('left below', 1, [at(.1, .7)]), mark('right below', 1, [at(.55, .6)]),
      mark('footer', 1, [at(.1, .95)]),
    ];
    expect(ids(plan(marks, undefined, two))).toEqual(marks.map(({ id }) => id));
  });

  it('reads marks on one line from left to right, though their tops differ by a hair', () => {
    expect(ids(plan([mark('a', 1, [at(.1, .301, .1)]), mark('b', 1, [at(.25, .3, .1)]), mark('c', 1, [at(.1, .33, .1)])], undefined, () => undefined)))
      .toEqual(['a', 'b', 'c']);
  });

  it('follows three columns', () => {
    const three = () => [0, 1, 2].map((i) => ({ left: .05 + i * .31, right: .33 + i * .31 }));
    const marks = [.05, .36, .67].flatMap((x, i) => [mark(`${i}a`, 1, [at(x, .4 - i * .1, .2)]), mark(`${i}b`, 1, [at(x, .6, .2)])]);
    expect(ids(plan(marks, undefined, three))).toEqual(['0a', '0b', '1a', '1b', '2a', '2b']);
  });
});

describe('stops', () => {
  it('keeps the chosen colours, numbered from the first', () => {
    const marks = [mark('a', 3, [at(.1, .2)]), mark('b', 3, [at(.1, .3)], { color: 'sky' }), mark('c', 4, [at(.1, .2)], { color: 'rose' })];
    expect(plan(marks, ['sky', 'rose']).map(({ id, order, color }) => [id, order, color])).toEqual([['b', 0, 'sky'], ['c', 1, 'rose']]);
    expect(plan(marks, ['mint'])).toEqual([]);
    expect(plan(marks)).toHaveLength(3);
  });

  it('carries comments, and leaves out marks without a place', () => {
    const stops = plan([mark('a', 3, [at(.1, .2)], { comment: 'Why?' }), mark('b', 3, [at(.1, .3)], { comment: '  ' }), mark('c', 3, [])]);
    expect(stops.map(({ id, comment }) => [id, comment])).toEqual([['a', 'Why?'], ['b', undefined]]);
    expect(stops[1]).not.toHaveProperty('comment');
  });
});
