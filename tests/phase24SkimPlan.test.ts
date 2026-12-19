import { expect, it } from 'vitest';
import { planSkim, skimOrder } from '../src/core/pdf/skimPlan';
import { splitSentences } from '../src/core/text/sentences';
import { tokenize } from '../src/core/text/tokens';
import { budget, PERF } from './budget';
import { outline, page3Skim, paperLayout } from './fixtures/paperLayout';

const inputs = paperLayout.map((layout, i) => ({
  layout, figures: [], headingsTop: outline.filter(h => h.pageNumber === i + 1).map(h => h.top),
  model: { pageNumber: i + 1, paragraphs: layout.paragraphs.map(p => {
    const sentences = splitSentences(p.text);
    return { ...p, sentences, tokens: tokenize(p.text, sentences) };
  }) },
}));

it('visits page three in reading order with stable ids and separate same-height headings', () => {
  const blocks = planSkim(inputs[2]);
  expect(blocks.map(({ kind, paragraph, rects }) => kind === 'heading'
    ? { kind, top: rects[0].y } : { kind, paragraph })).toEqual(page3Skim);
  expect(blocks.map(b => b.order)).toEqual(blocks.map((_, i) => i));
  expect(new Set(blocks.map(b => b.id)).size).toBe(blocks.length);
  expect(blocks[6].rects[0].x).toBeGreaterThan(.5);
  expect(blocks[5].rects).toHaveLength(3);
});

it('restarts columns at each full-width interruption and sorts single columns by top', () => {
  const layout = inputs[2].layout;
  const figures = [[.6,.7],[.1,.8],[.1,.5],[.6,.4],[.1,.6],[.1,.3],[.1,.1],[.6,.08]]
    .map(([x,y], i) => ({ x, y, width: i === 4 || i === 5 ? .8 : .2, height: .04 }));
  const blocks = planSkim({ layout, figures, headingsTop: [], model: { pageNumber: 3, paragraphs: [] } });
  expect(blocks.map(b => b.rects[0].y)).toEqual([.1,.08,.3,.5,.4,.6,.8,.7]);
  expect(skimOrder(blocks, { paragraphs: [] }).map(b => b.rects[0].y)).toEqual([.08,.1,.3,.4,.5,.6,.7,.8]);
});

it('lights the entire abstract and never infers missing heading tops', () => {
  const blocks = planSkim({ ...inputs[0], headingsTop: [], abstract: { pageNumber: 1, paragraphs: [1] } });
  expect(blocks.some(b => b.kind === 'heading')).toBe(false);
  expect(blocks.find(b => b.kind === 'abstract')?.rects).toHaveLength(4);
});

it('plans each page including span geometry within budget', () => {
  for (const input of inputs) {
    const times = Array.from({ length: 9 }, () => {
      const start = performance.now();
      planSkim(input);
      return performance.now() - start;
    }).sort((a, b) => a - b);
    if (PERF) console.log(input.model.pageNumber, times[4], times[8]);
    expect(times[4]).toBeLessThanOrEqual(budget(4));
  }
});

it('adds a second sentence only below eight words and skips noise', () => {
  for (const n of [7, 8]) {
    const first = 'Word '.repeat(n).trim() + '.';
    const text = first + ' Another sentence. Third sentence.';
    const line = { ...paperLayout[2].visualLines![0], text };
    const p = { ...inputs[2].model.paragraphs[0], text, rect: line.rect, sentences: splitSentences(text) };
    const noise = { ...p, index: 2, noise: true };
    const blocks = planSkim({ layout: { paragraphs: [], visualLines: [line] },
      model: { pageNumber: 3, paragraphs: [p, noise] },
      figures: [], headingsTop: [] });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].rects[0].width / line.rect.width)
      .toBeCloseTo((n === 7 ? text.indexOf(' Third') : first.length) / text.length);
  }
});
