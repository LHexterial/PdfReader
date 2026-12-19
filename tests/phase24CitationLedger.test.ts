import { expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getCitationLedger } from '../src/core/pdf/citationLedger';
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
