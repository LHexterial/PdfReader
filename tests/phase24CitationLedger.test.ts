import { expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { citingRect, getCitationLedger } from '../src/core/pdf/citationLedger';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { getReferenceIndex, peekReferenceIndex, referenceAt } from '../src/core/pdf/referenceIndex';
import type { IndexPage } from '../src/core/pdf/referenceIndex';
import { citationsPerReference, indexPages } from './fixtures/paperLayout';

function documentFor(pages: IndexPage[], getAnnotations = vi.fn(async (): Promise<unknown[]> => [])) {
  const view = [0, 0, 1000, 1000];
  return { numPages: pages.length, getPage: async (n: number) => ({
    view, getAnnotations, getViewport: () => ({ viewBox: view }),
    getTextContent: async () => ({ items: pages[n - 1].lines.map(({ text, top, fontSize }) => ({
      str: text, transform: [1, 0, 0, fontSize * 1000, 0, (1 - top - fontSize) * 1000], hasEOL: true,
    })) }),
  }) } as unknown as PDFDocumentProxy;
}

it('counts body citations and ranges exactly without loading annotations on hover', async () => {
  const annotations = vi.fn(async () => []);
  const doc = documentFor(indexPages, annotations);
  expect(peekReferenceIndex(41)).toBeUndefined();
  await getReferenceIndex(doc, 41);
  expect(annotations).not.toHaveBeenCalled();
  const ready = getCitationLedger(doc, 41);
  expect(getCitationLedger(doc, 41)).toBe(ready);
  const { citedBy } = await ready;
  for (const [key, count] of Object.entries(citationsPerReference)) {
    expect(citedBy.get('reference:' + key)?.length ?? 0, key).toBe(count);
  }
  expect(annotations).toHaveBeenCalledTimes(8);
  pageRenderCache.clearDocument(41);
  expect(peekReferenceIndex(41)).toBeUndefined();
});

it('deduplicates linked brackets and includes a linked superscript alone', async () => {
  const lines = ['x'.repeat(250) + '[1]', 'As suggested¹', 'References', '[1] Paper']
    .map((text, i) => ({ text, top: .1 + i * .1, fontSize: .01 }));
  const doc = documentFor([{ pageNumber: 1, lines }], vi.fn(async () => [900, 800].map(y => ({
    subtype: 'Link', rect: [10, y - 10, 30, y], dest: [0, { name: 'XYZ' }, null, 600, null],
  }))));
  const { citedBy } = await getCitationLedger(doc, 42);
  const entries = citedBy.get('reference:1')!;
  expect(entries.map(item => item.viaLink)).toEqual([false, true]);
  expect(entries[0].snippet).toHaveLength(200);
  expect(entries[0].snippet.endsWith('[1]')).toBe(true);
  expect(referenceAt(peekReferenceIndex(42), { pageNumber: 1, top: .42 })).toBeUndefined();
});

it('bounds the nearest citing sentence across lines and falls back on missing geometry', () => {
  const text = 'Intro. See [5–7] here.';
  const rect = { x: 0, y: .5, width: .5, height: .25 };
  const paragraph = { text, rect, tokens: [], index: 0, sentences: [{ start: 0, end: 6 }, { start: 7, end: text.length }] };
  const model = { pageNumber: 1, paragraphs: [{ ...paragraph, rect: { ...rect, y: 0 } }, paragraph] };
  const lines = ['Intro. See', '[5–7] here.'].map((text, i) => ({ text, rect: { ...rect, y: .5 + i / 8, height: .125 } }));
  const occurrence = { pageNumber: 1, top: .51, viaLink: false, snippet: '' };
  expect(citingRect(model, lines, occurrence, '6')).toEqual(rect);
  expect(citingRect(model, [], occurrence, '6')).toBeUndefined();
  expect(citingRect(model, lines, occurrence, '16')).toBeUndefined();
});

it('evicts the least recently used instance and releases cleared documents', async () => {
  const doc = documentFor([]);
  const first = getCitationLedger(doc, 51);
  await first;
  const second = getCitationLedger(doc, 52);
  await second;
  await getCitationLedger(doc, 53);
  expect(getCitationLedger(doc, 51)).toBe(first);
  await getCitationLedger(doc, 54);
  expect(getCitationLedger(doc, 51)).toBe(first);
  const replacement = getCitationLedger(doc, 52);
  expect(replacement).not.toBe(second);
  await replacement;
  pageRenderCache.clearDocument(52);
  const restarted = getCitationLedger(doc, 52);
  expect(restarted).not.toBe(replacement);
  await restarted;
});

it('steps to the matching sentence when a paragraph cites the same paper repeatedly', async () => {
  const text = 'First [5]. Second [5].';
  const rect = { x: 0, y: .1, width: .6, height: .2 };
  const model = { pageNumber: 1, paragraphs: [{ text, rect, index: 0, tokens: [],
    sentences: [{ start: 0, end: 10 }, { start: 11, end: text.length }] }] };
  const lines = ['First [5].', 'Second [5].'].map((text, i) => ({ text, rect: { ...rect, y: .1 + i * .1, height: .1 } }));
  const occurrence = { pageNumber: 1, top: .2, snippet: 'Second [5].', viaLink: false };
  expect(citingRect(model, lines, occurrence, '5')?.y).toBe(.2);
  const doc = documentFor([{ pageNumber: 1, lines: [text, 'References', '[5] Paper']
    .map((text, i) => ({ text, top: .1 + i * .1, fontSize: .01 })) }]);
  const items = (await getCitationLedger(doc, 43)).citedBy.get('reference:5')!;
  expect(items).toHaveLength(2);
  expect(citingRect(model, [{ text, rect }], items[0], '5')?.x).toBe(0);
  expect(citingRect(model, [{ text, rect }], items[1], '5')?.x).toBeCloseTo(.3);
});
