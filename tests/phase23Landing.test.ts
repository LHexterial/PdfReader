import { expect, it } from 'vitest';
import { landingRect } from '../src/core/search/landing';
import type { PageTextModel } from '../src/types';

function model(...texts: string[]): PageTextModel {
  return { pageNumber: 4, paragraphs: texts.map((text, index) => ({
    index, text, sentences: [], tokens: [],
    rect: { x: 0.1, y: 0.1 * index, width: 0.8, height: 0.07 },
  })) };
}

it('lands on the first paragraph verifying every term, including lemmas and a final prefix', () => {
  const page = model('labels', 'Labels are smoothed', 'label smoothing');
  expect(landingRect(page, 'label smoo')).toBe(page.paragraphs[1].rect);
  expect(landingRect(page, 'label smoo ')).toBeUndefined();
});

it('verifies quoted phrases across line breaks and contiguous Han text', () => {
  const page = model('label and smoothing 两个和个字', 'Ｌabel\n smoothing 两个字');
  for (const query of ['"label smoothing"', '两个字']) {
    expect(landingRect(page, query)).toBe(page.paragraphs[1].rect);
  }
});

it('keeps page-only navigation for missing, empty and cross-paragraph matches', () => {
  for (const query of ['missing', '', '...', 'label smoothing']) {
    expect(landingRect(model('label', 'smoothing'), query)).toBeUndefined();
  }
});
