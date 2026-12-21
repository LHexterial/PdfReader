// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { layouts, models, sentences } from './fixtures/paper28';
import { rangeForUnit, unitAt } from '../src/core/text/selectionUnits';
import { spanRects } from '../src/core/text/spanRects';
import type { NormalizedRect } from '../src/types';

const center = (r: NormalizedRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

it.each(sentences)('finds page $page paragraph $paragraph at $start on every printed line', sample => {
  const index = models.findIndex(m => m.pageNumber === sample.page);
  const model = models[index], layout = layouts[index];
  const p = model.paragraphs.find(p => p.index === sample.paragraph)!;
  const rects = spanRects(p, sample.start, sample.end, layout.visualLines!);
  expect(rects.length).toBeGreaterThan(0);
  for (const r of rects) {
    expect(unitAt(model, layout, center(r), 'sentence')).toEqual({
      paragraph: p.index, start: sample.start, end: sample.end, rects,
    });
    expect(unitAt(model, layout, center(r), 'paragraph')).toMatchObject({
      paragraph: p.index, start: 0, end: p.text.length,
    });
  }
});

it('does not guess across a gutter or without a layout', () => {
  expect(unitAt(models[0], layouts[0], { x: .5, y: .2 }, 'sentence')).toBeUndefined();
  expect(unitAt(models[0], undefined, center(models[0].paragraphs[0].rect), 'sentence')).toBeUndefined();
});

it('keeps contiguous maths together and stops at prose', () => {
  const layout = layouts[2];
  const math = layout.visualLines!.find(l => l.mathLike)!;
  const second = { ...math, rect: { ...math.rect, y: math.rect.y + .016 } };
  const lines = [math, second, layout.visualLines!.find(l => !l.mathLike)!, math];
  const span = unitAt(models[2], { ...layout, visualLines: lines }, center(second.rect), 'sentence');
  expect(span?.rects).toEqual([math.rect, second.rect]);
});

it('maps partial endpoints through nested search markup, line joins and full-width punctuation', () => {
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [new DOMRect(0, 0, 100, 100)] });
  const layer = document.createElement('div');
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  layer.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  for (const text of ['Before. A repre-', 'senta', 'tion！ After.']) {
    const run = document.createElement('span');
    run.appendChild(document.createElement('mark')).textContent = text;
    run.getBoundingClientRect = layer.getBoundingClientRect;
    layer.append(run);
  }
  const text = 'A representation!';
  const model = { pageNumber: 1, paragraphs: [{ index: 4, rect, text, sentences: [], tokens: [] }] };
  const span = { paragraph: 4, start: 0, end: text.length, rects: [rect] };
  expect(rangeForUnit(layer, span, model)?.toString()).toBe('A repre-sentation！');
  Reflect.deleteProperty(Range.prototype, 'getClientRects');
  layer.lastElementChild!.remove();
  expect(rangeForUnit(layer, span, model)).toBeUndefined();
});

it('maps a sentence on a 1,500-run page within the expansion budget', () => {
  const layer = document.createElement('div');
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  const bounds = new DOMRect(0, 0, 300, 16);
  layer.getBoundingClientRect = () => bounds;
  const text = 'Choose this sentence.';
  for (let i = 0; i < 1500; i++) {
    layer.appendChild(document.createElement('span')).textContent = i === 1499 ? text : 'Unrelated text ';
  }
  const model = { pageNumber: 1, paragraphs: [{ index: 0, text, rect, sentences: [{ start: 0, end: text.length }], tokens: [] }] };
  const layout = { ...layouts[0], visualLines: [{ ...layouts[0].visualLines![0], text, rect }] };
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [bounds] });
  try {
    const times = [];
    for (let i = 0; i < 25; i++) {
      const start = performance.now();
      const unit = unitAt(model, layout, center(rect), 'sentence')!;
      const range = rangeForUnit(layer, unit, model);
      if (i >= 5) times.push(performance.now() - start);
      expect(range?.startContainer).toBe(layer.lastChild?.firstChild);
    }
    const median = times.sort((a, b) => a - b)[10];
    if (process.env.LEXIPDF_PERF) console.info('Selection median (ms)', median);
    expect(median).toBeLessThan(process.env.LEXIPDF_PERF === '1' ? 4 : 16);
  } finally {
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
  }
});
