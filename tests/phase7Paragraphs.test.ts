// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { createHash, webcrypto } from 'node:crypto';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { denormalizeRect } from '../src/core/pdf/annotationCoords';
import { cropPdfAreaToDataUrl } from '../src/core/pdf/cropAreaImage';
import { extractPageLayout, extractPageParagraphs } from '../src/core/pdf/extractParagraphs';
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
const smallRun = (str: string, x: number, y: number, width: number) => ({
  ...run(str, x, y, width), transform: [5, 0, 0, 5, x, y], height: 5,
});
const pageWithRuns = (...items: ReturnType<typeof run>[]) => ({
  getViewport: () => fixture, getTextContent: async () => ({ items }),
}) as unknown as PDFPageProxy;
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

  it('uses the transform height to retain and join PDF.js runs with zero reported height', async () => {
    const layout = await extractPageLayout(pageWithRuns(
      run('The value', 90, 230, 45, false),
      { ...run(' x =', 135, 230, 18, false), height: 0 },
      { ...run(' y', 153, 230, 8), height: 0 },
      run(' stays fixed.', 161, 230, 52),
    ), 1);

    expect(layout.visualLines).toHaveLength(1);
    expect(layout.visualLines![0].text).toBe('The value x = y stays fixed.');
    expect(layout.visualLines![0].rect.height).toBeCloseTo(10 / 300);
    expect(layout.paragraphs.map(({ text }) => text)).toEqual(['The value x = y stays fixed.']);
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

  it('attaches inline powers, subscripts, citations and both summation limits without shifting the body baseline', async () => {
    const layout = await extractPageLayout(pageWithRuns(
      smallRun('n', 212, 242, 3), run(' gives the result', 226, 230, 83),
      run('The values ', 90, 230, 55), smallRun('2', 151, 236, 3), run('x', 145, 230, 6),
      run(' and x', 154, 230, 27), smallRun('i', 181, 226, 2), run(' in ∑', 183, 230, 32),
      smallRun('i=1', 216, 224, 9), smallRun('[12]', 309, 237, 10),
    ), 1);
    expect(layout.visualLines).toHaveLength(1);
    const [line] = layout.visualLines!;
    expect(line).toMatchObject({ text: 'The values x2 and xi in ∑n i=1 gives the result[12]', mathLike: true, noise: false });
    expect(line.baseline).toBeCloseTo(30 / 300);
    expect(line.fontHeight).toBeCloseTo(10 / 300);
    expect(line.rect.y).toBeCloseTo(13 / 300);
    expect(line.rect.height).toBeCloseTo(23 / 300);
    expect(layout.paragraphs).toHaveLength(1);
    expect(layout.paragraphs[0].text).toBe(line.text);
  });

  it('uses visual order when stream order and mid-line end markers disagree', async () => {
    const layout = await extractPageLayout(pageWithRuns(
      run('earlier line.', 160, 230, 60), run('A visual line', 90, 230, 64),
      run('with its continuation.', 90, 215, 107), run('fits', 230, 230, 18),
      run('into one', 252, 230, 40), run('paragraph', 295, 230, 55),
    ), 1);
    expect(layout.visualLines?.map(({ text }) => text)).toEqual([
      'A visual line earlier line. fits into one paragraph', 'with its continuation.',
    ]);
    expect(layout.paragraphs.map(({ text }) => text)).toEqual([
      'A visual line earlier line. fits into one paragraph with its continuation.',
    ]);
    expect(layout.lineHeight).toBeCloseTo(15 / 300);
  });

  it.each(['[1]', '•', '1.'])('groups 1.5× leading and follows the hanging body margin for %s', async (marker) => {
    const layout = await extractPageLayout(pageWithRuns(
      run(`${marker} Author and title`, 90, 230, 110),
      run('indented continuation', 110, 215, 100),
      run('ending at the same margin.', 110, 200, 125),
      run('A separate paragraph.', 90, 174, 120),
    ), 1);
    expect(layout.paragraphs.map(({ text }) => text)).toEqual([
      `${marker} Author and title indented continuation ending at the same margin.`, 'A separate paragraph.',
    ]);
    expect(layout.lineHeight).toBeCloseTo(15 / 300);
  });

  it('retains detached small text, page numbers and equation tags in visual geometry without polluting bilingual text', async () => {
    const layout = await extractPageLayout(pageWithRuns(
      run('An opening paragraph', 90, 230, 137), run('continues to this line.', 90, 215, 140),
      run('(1)', 360, 230, 14), run('(A2.3b)', 360, 215, 39), run('[2.3]', 360, 195, 26),
      smallRun('A small note.', 100, 145, 52), run('42', 230, -20, 12), run('·', 75, -5, 3),
    ), 1);
    expect(layout.paragraphs.map(({ text }) => text)).toEqual([
      'An opening paragraph continues to this line.', 'A small note.',
    ]);
    expect(layout.visualLines?.filter(({ noise }) => noise).map(({ text }) => text)).toEqual(['(1)', '(A2.3b)', '[2.3]', '·', '42']);
    expect(layout.visualLines?.find(({ text }) => text === 'A small note.')?.fontHeight).toBeCloseTo(5 / 300);
  });

  it('keeps a detached tag within the visual math gap and preserves an inline equation reference in prose', async () => {
    const layout = await extractPageLayout(pageWithRuns(
      run('a = b', 160, 230, 40), run('(1)', 239, 230, 14),
      run('The proof refers to equation', 90, 195, 137), run('(1).', 230, 195, 18),
    ), 1);
    expect(layout.visualLines?.map(({ text }) => text)).toEqual(['a = b (1)', 'The proof refers to equation (1).']);
    expect(layout.paragraphs.map(({ text }) => text)).toEqual(['a = b', 'The proof refers to equation (1).']);
  });

  it('splits a narrow gutter only within the paired prose span and keeps wide rows intact above and below', async () => {
    const layout = await extractPageLayout(pageWithRuns(
      run('Wide title spanning across the center', 110, 245, 280),
      ...[216, 201, 186].flatMap((y) => [
        run('Right column continues', 251, y, 133), run('Left column continues', 90, y, 150),
      ]),
      run('Full-width content', 90, 167, 155), run('across the center', 254, 167, 147),
    ), 1);
    expect(layout.columnGutters).toHaveLength(1);
    const [gutter] = layout.columnGutters!;
    expect(gutter.top).toBeCloseTo(34 / 300);
    expect(gutter.bottom).toBeCloseTo(74 / 300);
    expect(layout.visualLines?.map(({ text }) => text)).toEqual([
      'Wide title spanning across the center',
      ...Array.from({ length: 3 }, () => ['Left column continues', 'Right column continues']).flat(),
      'Full-width content across the center',
    ]);
    expect(layout.paragraphs).toHaveLength(4);
  });

  it('partitions two narrow prose columns around an intervening full-width equation', async () => {
    const columns = (y: number) => [
      run('Left text', 90, y, 150), run('Right text', 251, y, 133),
    ];
    const layout = await extractPageLayout(pageWithRuns(
      ...[242, 230, 218].flatMap(columns), run('∑ x = ∞', 191, 203, 127), ...[188, 176, 164].flatMap(columns),
    ), 1);
    expect(layout.columnGutters).toHaveLength(2);
    expect(layout.visualLines?.map(({ text }) => text)).toEqual([
      'Left text', 'Right text', 'Left text', 'Right text', 'Left text', 'Right text',
      '∑ x = ∞',
      'Left text', 'Right text', 'Left text', 'Right text', 'Left text', 'Right text',
    ]);
    expect(layout.visualLines?.[6]).toMatchObject({ noise: true, mathLike: true });
    expect(layout.paragraphs.map(({ text }) => text)).toEqual([
      'Left text Left text Left text', 'Right text Right text Right text',
      'Left text Left text Left text', 'Right text Right text Right text',
    ]);
  });

  it('groups a centered heading across lines with different widths', async () => {
    const heading = (text: string, x: number, y: number, width: number) => ({
      ...run(text, x, y, width), height: 15,
    });
    const layout = await extractPageLayout(pageWithRuns(
      heading('A centered heading', 150, 235, 140), heading('Second line', 174, 216, 92),
      run('Several longer lines of regular text preserve the dominant body font.', 90, 180, 310),
      run('This second body line continues the previous line.', 90, 165, 280),
    ), 1);
    expect(layout.paragraphs.map(({ text }) => text)).toEqual([
      'A centered heading Second line',
      'Several longer lines of regular text preserve the dominant body font. This second body line continues the previous line.',
    ]);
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
