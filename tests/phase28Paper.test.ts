import { describe, expect, it } from 'vitest';
import { splitSentences } from '../src/core/text/sentences';
import {
  PAPER28_MODEL_PAGES, PAPER28_PAGE_COUNT, labels, layouts, modelFor, models, outline, sentences,
} from './fixtures/paper28';

// Keeps tests/fixtures/paper28.ts honest: the labels point at real text, the models match the layouts, and the
// fixture still matches what today's sentence splitter makes of it.
describe('paper28 fixture', () => {
  it('has 16 page labels, i–iv then 1–12', () => {
    expect(labels).toEqual(['i', 'ii', 'iii', 'iv', ...Array.from({ length: 12 }, (_, i) => String(i + 1))]);
    expect(labels).toHaveLength(PAPER28_PAGE_COUNT);
  });

  it('holds pages 3, 4 and 9, with models and layouts in step', () => {
    expect(models.map((model) => model.pageNumber)).toEqual([...PAPER28_MODEL_PAGES]);
    layouts.forEach((layout, i) => {
      expect(layout.paragraphs.map((p) => p.text)).toEqual(models[i].paragraphs.map((p) => p.text));
      expect(layout.columnGutters?.length).toBeGreaterThan(0);
      expect(layout.visualLines?.length).toBeGreaterThan(30);
    });
  });

  it('keeps every paragraph inside one column', () => {
    for (const model of models) for (const paragraph of model.paragraphs) expect(paragraph.rect.width).toBeLessThan(0.45);
  });

  it('has a display equation on page 9', () => {
    expect(layouts[2].visualLines?.some((line) => line.text.startsWith('order(m) = c(m)'))).toBe(true);
  });

  it('stores the sentences today’s splitter finds', () => {
    for (const model of models) for (const paragraph of model.paragraphs) {
      expect(paragraph.sentences).toEqual(splitSentences(paragraph.text));
    }
  });

  it('has 60 distinct labelled sentences that point at their text', () => {
    expect(sentences).toHaveLength(60);
    expect(new Set(sentences.map((s) => `${s.page}:${s.paragraph}:${s.start}`)).size).toBe(60);
    for (const sentence of sentences) {
      const paragraph = modelFor(sentence.page).paragraphs.find((p) => p.index === sentence.paragraph);
      expect(paragraph?.text.slice(sentence.start, sentence.end)).toBe(sentence.text);
    }
  });

  it('labels the abbreviation, hyphenation and Chinese cases', () => {
    const tagged = (tag: string) => sentences.filter((s) => s.tags.includes(tag as never)).length;
    expect(tagged('abbreviation')).toBeGreaterThanOrEqual(8);
    expect(tagged('hyphenation')).toBe(1);
    expect(tagged('cjk')).toBe(4);
  });

  it('lists the headings to depth 3', () => {
    expect(outline).toHaveLength(27);
    expect(outline.filter((h) => h.depth === 3).map((h) => h.title)).toEqual(['2.2.1 Spacing effects', '2.2.2 Interleaving', '3.2.1 Reading order']);
    expect(outline.at(-1)).toEqual({ title: 'B Reading sessions', depth: 1, pageNumber: 16 });
  });
});
