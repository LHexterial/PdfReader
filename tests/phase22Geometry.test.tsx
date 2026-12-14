// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { wordGeometry } from '../src/components/viewer/wordGeometry';
import { splitSentences } from '../src/core/text/sentences';
import { tokenize } from '../src/core/text/tokens';
import type { WordMark } from '../src/core/vocab/wordMarks';

const mark: WordMark = { kind: 'saved', key: 'fine', paragraph: 0, token: 0 };
const measure = vi.fn();
function setup(text: string, runs: string[], rotation = 0) {
  const page = document.createElement('div');
  page.getBoundingClientRect = () => new DOMRect(10, 20, 100, 100);
  const spans = runs.map(run => {
    const span = document.createElement('span');
    span.textContent = run;
    page.append(span);
    return span;
  });
  Object.defineProperty(Range.prototype, 'getClientRects', { value: measure, configurable: true });
  const sentences = splitSentences(text);
  return wordGeometry({ pageNumber: 1, paragraphs: [{ index: 0, text, rect: new DOMRect(), sentences,
    tokens: tokenize(text, sentences) }] }, page, spans, rotation);
}
afterEach(() => { Reflect.deleteProperty(Range.prototype, 'getClientRects'); measure.mockReset(); });

it.each([[0, .1, .2], [90, .2, .6], [180, .6, .7], [270, .7, .1]])('merges lines at %i degrees', (rotation, x, y) => {
  const locate = setup('fine', ['ﬁ', 'ne'], rotation);
  measure.mockImplementation(function (this: Range) {
    expect(this.toString()).toBe('ﬁne');
    return rotation % 180 ? [new DOMRect(20, 40, 30, 5), new DOMRect(20, 45, 30, 5)]
      : [new DOMRect(20, 40, 15, 10), new DOMRect(35, 40, 15, 10)];
  });
  const [placed] = locate([mark], 'd');
  expect(placed.rects).toHaveLength(1);
  expect(placed.rects[0].x).toBeCloseTo(x);
  expect(placed.rects[0].y).toBeCloseTo(y);
  expect(placed.rects[0].width).toBeCloseTo(rotation % 180 ? .1 : .3);
  locate([mark], 'd');
  expect(measure).toHaveBeenCalledOnce();
});

it('retains multiple lines across a joined word and skips missing prose', () => {
  measure.mockReturnValue([new DOMRect(60, 20, 20, 8), new DOMRect(10, 40, 20, 8)]);
  expect(setup('algorithm', ['algo-', 'rithm'])([mark], 'd')[0].rects).toHaveLength(2);
  expect(setup('fine', ['refined'])([mark], 'd')).toEqual([]);
  expect(setup('fine', [])([mark], 'd')).toEqual([]);
});

it('measures at most 30 ranges per render across updates', () => {
  measure.mockReturnValue([new DOMRect(60, 20, 20, 8)]);
  const text = 'fine '.repeat(40);
  const locate = setup(text, [text]);
  const marks = Array.from({ length: 40 }, (_, token) => ({ ...mark, token }));
  expect(locate(marks, 'd')).toHaveLength(30);
  locate(marks.reverse(), 'd');
  expect(measure).toHaveBeenCalledTimes(30);
});

it('resolves fresh DOM offsets when search wraps a word between measurements', () => {
  const locate = setup('fine print', ['fine print']);
  measure.mockReturnValue([new DOMRect(10, 20, 10, 10)]);
  const first = locate([mark], 'd')[0];
  first.span!.innerHTML = 'fine <mark>pri</mark>nt';
  measure.mockImplementation(function (this: Range) {
    expect(this.toString()).toBe('print');
    expect(first.span!.contains(this.startContainer)).toBe(true);
    return [new DOMRect(20, 20, 10, 10)];
  });
  expect(locate([{ ...mark, token: 1 }], 'd')[0].span).toBe(first.span);
});
