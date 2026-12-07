// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { createHash, webcrypto } from 'node:crypto';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { denormalizeRect } from '../src/core/pdf/annotationCoords';
import { cropPdfAreaToDataUrl } from '../src/core/pdf/cropAreaImage';
import { extractPageParagraphs } from '../src/core/pdf/extractParagraphs';
import { loadPageLayout } from '../src/core/pdf/paragraphCache';
import { translationStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { createBilingualActions, initialBilingualState } from '../src/store/bilingualTranslation';
import type { OpenDocument } from '../src/store/readerState';
import { normalizeSelectionRect } from '../src/utils/selection';

const fixture = {
  width: 400, height: 300, userUnit: 1, rotation: 0,
  viewBox: [50, -40, 450, 260], transform: [1, 0, 0, -1, -50, 260],
  convertToViewportPoint: (x: number, y: number) => [x - 50, 260 - y],
};

const run = (str: string, x: number, y: number, width: number, hasEOL = true) => ({
  str, transform: [10, 0, 0, 10, x, y], width, height: 10, hasEOL,
});
const canonical = { x: .125, y: .25, width: .5, height: .25 };
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Phase 7 PDF text extraction', () => {
  it('joins text runs and hyphenated lines, splits paragraph/column jumps, and maps the CropBox bounds', async () => {
    const getViewport = vi.fn(() => fixture);
    const getTextContent = vi.fn(async () => ({ items: [
      { type: 'beginMarkedContent' },
      run('An ', 90, 230, 15, false), run('algo-', 105, 230, 25),
      run('rithm works in context.', 90, 217, 100),
      run('Second paragraph.', 90, 194, 85),
      run('Indented heading.', 115, 182, 80),
      run('Adjacent column.', 260, 181, 90),
      run('42', 230, -20, 12),
      run('·', 75, -5, 3),
    ] }));
    const page = { getViewport, getTextContent } as unknown as PDFPageProxy;
    const result = await extractPageParagraphs(page, 7);
    expect(result.map(({ text }) => text)).toEqual([
      'An algorithm works in context.', 'Second paragraph.', 'Indented heading.', 'Adjacent column.',
    ]);
    expect(getViewport).toHaveBeenCalledWith({ scale: 1, rotation: 0 });
    expect(getTextContent).toHaveBeenCalledOnce();
    expect(result[0]).toMatchObject({ index: 0, pageNumber: 7 });
    expect(result[0].rect.x).toBeCloseTo(.10);
    expect(result[0].rect.y).toBeCloseTo(20 / 300);
    expect(result[0].rect.width).toBeCloseTo(.25);
    expect(result[0].rect.height).toBeCloseTo(23 / 300);
    expect((await extractPageParagraphs(page, 7)).map(({ id }) => id)).toEqual(result.map(({ id }) => id));
    expect((await extractPageParagraphs(page, 8))[0].id).not.toBe(result[0].id);
  });

  it('preserves CJK text, assigns unique IDs to repeated paragraphs, and handles a scanned page', async () => {
    const getViewport = () => fixture;
    const getTextContent = vi.fn()
      .mockResolvedValueOnce({ items: [run('研究段落', 90, 230, 40), run('研究段落', 90, 194, 40)] })
      .mockResolvedValueOnce({ items: [] });
    const page = { getViewport, getTextContent } as unknown as PDFPageProxy;
    const result = await extractPageParagraphs(page, 1);
    expect(result.map(({ text }) => text)).toEqual(['研究段落', '研究段落']);
    expect(new Set(result.map(({ id }) => id)).size).toBe(2);
    await expect(extractPageParagraphs(page, 2)).resolves.toEqual([]);
  });

  it('shares geometry without hashing and hydrates the same IDs once for bilingual translation', async () => {
    const digest = vi.fn(webcrypto.subtle.digest.bind(webcrypto.subtle));
    vi.stubGlobal('crypto', { subtle: { digest } });
    const text = 'Repeated paragraph.';
    const hash = createHash('sha256').update(text).digest('hex');
    const ids = [`7:${hash}:0`, `7:${hash}:1`];
    const page = {
      getViewport: () => fixture,
      getTextContent: vi.fn(async () => ({ items: [run(text, 90, 230, 100), run(text, 90, 194, 100)] })),
    } as unknown as PDFPageProxy;
    const pdfDoc = { getPage: async () => page } as unknown as PDFDocumentProxy;
    const opened: OpenDocument = {
      pdfDoc, instance: 1, rawBytes: new Uint8Array(), pages: [], outline: [],
      docMeta: { id: 'paper', name: 'Paper', size: 0, numPages: 7, lastOpenedAt: 0, lastPage: 7 },
    };
    const layout = await loadPageLayout(pdfDoc, opened.instance, 7);
    expect(layout.lineHeight).toBeCloseTo(12 / fixture.height);
    expect(layout.paragraphs).toEqual([0, 1].map((index) => ({
      text, pageNumber: 7, index, rect: expect.any(Object),
    })));
    expect(digest).not.toHaveBeenCalled();
    const direct = await extractPageParagraphs(page, 7);
    expect(direct.map(({ id }) => id)).toEqual(ids);
    expect(digest).toHaveBeenCalledTimes(2);

    await translationStorage.writeCache(JSON.stringify(['paragraph-v1', 'paper', 7, hash, 'zh-CN', ['mymemory']]), {
      query: text, cleanedText: text, summaryZh: '译文', meanings: [], source: 'online-mt', isWord: false, timestamp: Date.now(),
    });
    let state = { ...initialBilingualState, settings: defaultTranslationSettings };
    const bilingual = createBilingualActions(() => state, (change) => { state = { ...state, ...change }; }, async () => {});
    await bilingual.loadPageParagraphs(opened, 7);
    expect(state.paragraphs).toEqual(direct);
    expect(Object.keys(state.paragraphTranslations)).toEqual(ids);
    expect(page.getTextContent).toHaveBeenCalledTimes(2);
    expect(digest).toHaveBeenCalledTimes(4);

    bilingual.resetPage();
    await bilingual.loadPageParagraphs(opened, 7);
    expect(state.paragraphs).toEqual(direct);
    expect(Object.keys(state.paragraphTranslations)).toEqual(ids);
    expect(page.getTextContent).toHaveBeenCalledTimes(2);
    expect(digest).toHaveBeenCalledTimes(4);
  });

  it('keeps paragraph lines together when the PDF alternates columns', async () => {
    const page = {
      getViewport: () => fixture,
      getTextContent: async () => ({ items: [
        run('Left column begins', 90, 230, 120), run('Right column begins', 270, 230, 120),
        run('and ends here.', 90, 217, 100), run('and ends there.', 270, 217, 110),
      ] }),
    } as unknown as PDFPageProxy;
    const paragraphs = await extractPageParagraphs(page, 1);
    expect(paragraphs.map(({ text }) => text)).toEqual([
      'Left column begins and ends here.', 'Right column begins and ends there.',
    ]);
    expect(paragraphs[0].rect.x + paragraphs[0].rect.width).toBeLessThan(paragraphs[1].rect.x);
  });
});

describe('Phase 7 area cropping', () => {
  it.each([0, 90, 180, 270])('maps a %d° visual selection to the same unrotated cropped bitmap', async (rotation) => {
    const viewport = new DOMRect(12, 23, 640, 800);
    const shown = denormalizeRect(canonical, rotation);
    const rect = normalizeSelectionRect({
      left: viewport.left + shown.x * viewport.width, right: viewport.left + (shown.x + shown.width) * viewport.width,
      top: viewport.top + shown.y * viewport.height, bottom: viewport.top + (shown.y + shown.height) * viewport.height,
    }, viewport, rotation);
    const getViewport = vi.fn(() => fixture);
    const context = {} as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    const encoded = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,crop');
    const render = vi.fn(({ canvas, viewport: pdfViewport, canvasContext, transform }) => {
      expect(canvas.isConnected).toBe(false);
      expect([canvas.width, canvas.height]).toEqual([120, 45]);
      expect(canvasContext).toBe(context);
      expect(pdfViewport.viewBox).toEqual([50, -40, 450, 260]);
      const [px, py] = pdfViewport.convertToViewportPoint(100, 185);
      expect(transform[0] * px + transform[4]).toBeCloseTo(0);
      expect(transform[3] * py + transform[5]).toBeCloseTo(0);
      expect(transform.slice(0, 4)).toEqual([.6, 0, 0, .6]);
      return { promise: Promise.resolve(), cancel: vi.fn() };
    });
    const page = { getViewport, render, rotate: rotation } as unknown as PDFPageProxy;
    await expect(cropPdfAreaToDataUrl(page, rect, { scale: 4, maxEdge: 120 })).resolves.toBe('data:image/png;base64,crop');
    expect(getViewport).toHaveBeenCalledWith({ scale: 1, rotation: 0 });
    expect(encoded).toHaveBeenCalledWith('image/png');
    expect(render).toHaveBeenCalledOnce();
  });

  it('defaults to 2×, clamps out-of-bounds selections, and rejects a missing Canvas context', async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,crop');
    const render = vi.fn(({ canvas, transform }) => {
      expect([canvas.width, canvas.height]).toEqual([200, 150]);
      expect(transform).toEqual([2, 0, 0, 2, -0, -450]);
      return { promise: Promise.resolve(), cancel: vi.fn() };
    });
    const page = { getViewport: () => fixture, render } as unknown as PDFPageProxy;
    const rect = { x: -.25, y: .75, width: .5, height: .5 };
    await cropPdfAreaToDataUrl(page, rect);
    getContext.mockReturnValue(null);
    await expect(cropPdfAreaToDataUrl(page, rect)).rejects.toThrow(/Canvas 2D context/);
    expect(render).toHaveBeenCalledOnce();
  });

  it('cancels offscreen work and releases the canvas buffer on abort', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    let reject!: (error: Error) => void;
    const promise = new Promise<void>((_, fail) => { reject = fail; });
    const cancel = vi.fn(() => reject(new Error('PDF rendering cancelled')));
    const render = vi.fn((_options: { canvas: HTMLCanvasElement }) => ({ promise, cancel }));
    const page = { getViewport: () => fixture, render } as unknown as PDFPageProxy;
    const request = new AbortController();
    const result = cropPdfAreaToDataUrl(page, canonical, { signal: request.signal });
    request.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancel).toHaveBeenCalledOnce();
    expect(render.mock.calls[0][0].canvas.width).toBe(0);
  });
});
