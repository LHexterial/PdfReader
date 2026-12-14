// @vitest-environment jsdom
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { expect, it, vi } from 'vitest';
import { longPaper } from './fixtures/longPaper';
import { computeWordMarks } from '../src/core/vocab/wordMarks';
import * as cache from '../src/core/pdf/paragraphCache';
import { loadPageText } from '../src/core/pdf/pageText';

it('builds 300 pages in idle slices and matches against 5000 saved and 5000 known words', async () => {
  const pages = longPaper();
  const doc = { numPages: pages.length } as PDFDocumentProxy;
  const saved = new Map(Array.from({ length: 5000 }, (_, i) => {
    const word = i ? 'entry' + i : 'entropy';
    return [word, { word, normalized: word, id: word, createdAt: i, updatedAt: i, summaryZh: '熵' }];
  }));
  const known = new Set(Array.from({ length: 5000 }, (_, i) => 'known' + i));
  const inputs = {
    known, saved, spots: [], documentId: 'paper',
    tier: { level: 'cet4' as const, above: (word: string) => word === 'narrow', meaning: () => '窄' },
    terms: [{ id: 'fft', term: 'FFT', tokens: ['FFT'], caseSensitive: true }],
  };
  const samples: number[] = [];
  const slices: number[] = [];
  vi.spyOn(cache, 'loadPageLayout').mockImplementation(async (_, __, page) => pages[page - 1]);
  const idle = vi.spyOn(cache, 'readerIdle').mockResolvedValue();
  try {
    for (let i = 1; i <= 300; i++) {
      idle.mockClear();
      const model = await loadPageText(doc, 1, i);
      slices.push(idle.mock.calls.length);
      const start = performance.now();
      const marks = computeWordMarks(model, inputs);
      samples.push(performance.now() - start);
      expect(marks.map(m => m.key)).toEqual(['entropy', 'fft', 'narrow']);
    }
    samples.sort((a, b) => a - b);
    slices.sort((a, b) => a - b);
    const mean = samples.reduce((a, b) => a + b) / samples.length;
    console.info({ mean, p95: samples[284], max: samples[299], slices95: slices[284] });
    expect(mean).toBeLessThan(2);
    expect(samples[284]).toBeLessThan(4);
    expect(slices[284]).toBeLessThanOrEqual(3);
  } finally {
    cache.clearParagraphCache();
    vi.restoreAllMocks();
  }
});
