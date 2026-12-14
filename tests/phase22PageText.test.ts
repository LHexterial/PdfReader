// @vitest-environment jsdom
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, expect, it, vi } from 'vitest';
import * as cache from '../src/core/pdf/paragraphCache';
import { createPageTextSource, loadPageText, peekPageText } from '../src/core/pdf/pageText';
import { longPaper } from './fixtures/longPaper';

const doc = { numPages: 300 } as PDFDocumentProxy;
const layouts = longPaper();
afterEach(() => { cache.clearParagraphCache(); vi.restoreAllMocks(); });

it('shares extraction, respects proxy identity, skips noise and clears both cache scopes', async () => {
  vi.spyOn(cache, 'readerIdle').mockResolvedValue();
  const p = layouts[0].paragraphs[0];
  const noise = { ...p, index: 1, noise: true };
  const load = vi.spyOn(cache, 'loadPageLayout').mockResolvedValue({ paragraphs: [p, noise] });
  const source = createPageTextSource(doc, 1);
  expect(source.numPages).toBe(300);
  const controller = new AbortController();
  const first = source.load(1, controller.signal);
  const second = loadPageText(doc, 1, 1);
  controller.abort();
  await expect(first).rejects.toMatchObject({ name: 'AbortError' });
  const model = await second;
  expect(load).toHaveBeenCalledOnce();
  expect(model.paragraphs).toHaveLength(1);
  expect(model.paragraphs[0]).toMatchObject({ index: 0, text: p.text, rect: p.rect });
  expect(model.paragraphs[0].tokens[0].surface).toBe('Run');
  expect(peekPageText(doc, 1, 1)).toBe(model);
  expect(peekPageText({} as PDFDocumentProxy, 1, 1)).toBeUndefined();
  await loadPageText(doc, 2, 1);
  cache.clearDocumentParagraphCache(1);
  expect(peekPageText(doc, 1, 1)).toBeUndefined();
  expect(peekPageText(doc, 2, 1)).toBeDefined();
  cache.clearParagraphCache();
  expect(peekPageText(doc, 2, 1)).toBeUndefined();
});

it('touches on load and evicts the least recently used of 24 pages', async () => {
  vi.spyOn(cache, 'readerIdle').mockResolvedValue();
  vi.spyOn(cache, 'loadPageLayout').mockResolvedValue({ paragraphs: [] });
  for (let i = 1; i <= 24; i++) await loadPageText(doc, 1, i);
  await loadPageText(doc, 1, 1);
  await loadPageText(doc, 1, 25);
  expect(peekPageText(doc, 1, 1)).toBeDefined();
  expect(peekPageText(doc, 1, 2)).toBeUndefined();
});

it('yields inside a paragraph before the 8 ms deadline and cancels pending slices', async () => {
  vi.spyOn(cache, 'loadPageLayout').mockResolvedValue(layouts[0]);
  let clock = 0;
  const slices: number[] = [];
  vi.spyOn(performance, 'now').mockImplementation(() => clock++);
  vi.spyOn(cache, 'readerIdle').mockImplementation(async () => { slices.push(clock); clock = 0; });
  await loadPageText(doc, 1, 1);
  expect(slices.length).toBeGreaterThan(10);
  expect(Math.max(...slices, clock)).toBeLessThanOrEqual(8);
  const controller = new AbortController();
  const pending = loadPageText(doc, 1, 2, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(peekPageText(doc, 1, 2)).toBeUndefined();
});

it('defers tokenization until all panes stop scrolling and zooming', async () => {
  const activity = await import('../src/components/viewer/scrollActivity');
  vi.useFakeTimers();
  try {
    vi.spyOn(cache, 'loadPageLayout').mockResolvedValue(layouts[0]);
    activity.markPaneScrolling('one', 1000);
    activity.markPaneZooming('two', 2000);
    const pending = loadPageText(doc, 1, 1);
    await vi.advanceTimersByTimeAsync(1100);
    expect(peekPageText(doc, 1, 1)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1200);
    expect(await pending).toBe(peekPageText(doc, 1, 1));
  } finally {
    activity.resetScrollActivity();
    vi.useRealTimers();
  }
});
