import { expect, it } from 'vitest';
import { spanRects } from '../src/core/text/spanRects';
import { paperLayout } from './fixtures/paperLayout';

const rect = { x: 0, y: 0, width: 1, height: .3 };
const lines = ['abcd', 'efgh', 'ijkl'].map((text, i) => ({ text, rect: { ...rect, y: i / 10, height: .1 } }));
const paragraph = { text: 'abcd efgh ijkl', rect };

it('cuts both ends across three lines and inside one', () => {
  expect(spanRects(paragraph, 2, 12, lines)).toEqual([
    { ...lines[0].rect, x: .5, width: .5 }, lines[1].rect, { ...lines[2].rect, width: .5 },
  ]);
  expect(spanRects(paragraph, 6, 8, lines)).toEqual([{ ...lines[1].rect, x: .25, width: .5 }]);
});

it('rejects partial matches and invalid spans', () => {
  expect(spanRects(paragraph, 0, 2, lines.slice(0, 2))).toEqual([]);
  expect(spanRects(paragraph, 3, 3, lines)).toEqual([]);
});

it('maps normalized punctuation and ligatures back to printed offsets', () => {
  const text = '"fine" - 结果:yes!';
  const [result] = spanRects({ text, rect }, text.indexOf('结'), text.indexOf('y'), [{ text: '“ﬁne”—结果：yes!', rect }]);
  expect(result.x).toBeCloseTo(6 / 13);
  expect(result.width).toBeCloseTo(3 / 13);
});

it('matches every paragraph against interleaved fixture lines', () => {
  for (const page of paperLayout) for (const p of page.paragraphs) {
    expect(spanRects(p, 0, p.text.length, page.visualLines!), p.text).not.toHaveLength(0);
  }
});
