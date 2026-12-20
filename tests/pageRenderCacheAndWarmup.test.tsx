// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { ScrollDirection } from '../src/components/viewer/forwardPreload';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildWarmupOrder, canvasKeepAliveLimit, PdfViewer, SCROLL_IDLE_MS } from '../src/components/viewer/PdfViewer';
import {
  clearPaneScrolling, clearPaneZooming, markPaneScrolling, markPaneZooming, resetScrollActivity, setSplitResizing,
} from '../src/components/viewer/scrollActivity';
import pageRenderCache, { PageRenderCache, renderPageToBitmap } from '../src/core/pdf/pageRenderCache';
import type { PageRenderKey } from '../src/core/pdf/pageRenderCache';
import pdfRenderScheduler from '../src/core/pdf/renderScheduler';
import { PAGE_GAP, PAGE_GAP_COMPACT, STAGE_INSET } from '../src/core/pdf/zoom';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderContext, ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { ReaderPreferences } from '../src/types';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve(mockDocument(2).opened.pdfDoc),
    destroy: vi.fn(async () => undefined),
  }),
}));
vi.mock('pdfjs-dist', () => ({ TextLayer: class {
  async render() {}
  cancel() {}
} }));

function imageBitmap() {
  return { close: vi.fn() } as ImageBitmap & { close: ReturnType<typeof vi.fn> };
}

function renderKey(pageNumber: number, options: Partial<PageRenderKey> = {}): PageRenderKey {
  return { docInstance: 1, pageNumber, scaleKey: '1.000', rotation: 0, dpr: 2,
    suppressMarkupAnnotations: false, ...options };
}

describe('page render cache', () => {
  it('keys every raster parameter and evicts the least recently used bitmap by page count', () => {
    const cache = new PageRenderCache({ maxPages: 2 });
    const [first, second, third, replacement] = Array.from({ length: 4 }, imageBitmap);
    const key = renderKey(1);
    expect(cache.getBitmap(key)).toBeUndefined();
    cache.setBitmap(key, first, 10, 20);
    cache.setBitmap(renderKey(2), second, 10, 20);
    expect(cache.getBitmap(key)).toMatchObject({ bitmap: first, width: 10, height: 20, byteSize: 800 });
    for (const patch of [{ docInstance: 2 }, { pageNumber: 3 }, { scaleKey: '1.001' }, { rotation: 90 },
      { dpr: 1 }, { suppressMarkupAnnotations: true }]) {
      expect(cache.hasBitmap({ ...key, ...patch })).toBe(false);
    }
    expect(cache.hasBitmap(renderKey(2))).toBe(true);
    cache.setBitmap(renderKey(3), third, 10, 20);
    expect(cache.hasBitmap(renderKey(2))).toBe(false);
    expect(second.close).toHaveBeenCalledOnce();
    cache.setBitmap(key, replacement, 10, 20);
    expect(first.close).toHaveBeenCalledOnce();
    cache.clearAll();
    expect(third.close).toHaveBeenCalledOnce();
    expect(replacement.close).toHaveBeenCalledOnce();
  });

  it('evicts by byte size, rejects oversized entries, and applies budget changes immediately', () => {
    const cache = new PageRenderCache({ maxPages: 10, maxBytes: 600 });
    const first = imageBitmap();
    const otherDoc = imageBitmap();
    const oversized = imageBitmap();
    const otherKey = renderKey(1, { docInstance: 2 });
    cache.setBitmap(renderKey(1), first, 10, 10);
    cache.setBitmap(otherKey, otherDoc, 8, 8);
    expect(first.close).toHaveBeenCalledOnce();
    cache.setBitmap(renderKey(2), oversized, 30, 30);
    expect(oversized.close).toHaveBeenCalledOnce();
    expect(cache.hasBitmap(otherKey)).toBe(true);
    cache.setBudget({ maxPages: 10, maxBytes: 255 });
    expect(cache.hasBitmap(otherKey)).toBe(false);
    expect(otherDoc.close).toHaveBeenCalledOnce();
  });

  it('returns the most recent compatible fallback and clears only the requested document and its links', () => {
    const cache = new PageRenderCache();
    const first = imageBitmap();
    const zoomed = imageBitmap();
    const otherDoc = imageBitmap();
    cache.setBitmap(renderKey(1), first, 10, 20);
    cache.setBitmap(renderKey(1, { scaleKey: '1.500' }), zoomed, 15, 30);
    cache.setBitmap(renderKey(1, { docInstance: 2 }), otherDoc, 10, 20);
    cache.setBitmap(renderKey(1, { rotation: 90 }), imageBitmap(), 20, 10);
    cache.setBitmap(renderKey(1, { suppressMarkupAnnotations: true }), imageBitmap(), 10, 20);
    expect(cache.findFallbackBitmap(1, 1, 0, false)?.bitmap).toBe(zoomed);
    cache.getBitmap(renderKey(1));
    expect(cache.findFallbackBitmap(1, 1, 0, false)?.bitmap).toBe(first);

    for (let number = 1; number <= 200; number++) cache.setLinks(1, number, []);
    expect(cache.getLinks(1, 1)).toEqual([]);
    cache.setLinks(2, 1, []);
    expect(cache.getLinks(1, 2)).toBeUndefined();
    cache.clearDocument(1);
    expect(cache.getLinks(1, 1)).toBeUndefined();
    expect(cache.getLinks(2, 1)).toEqual([]);
    expect(cache.findFallbackBitmap(1, 1, 0, false)).toBeUndefined();
    expect(first.close).toHaveBeenCalledOnce();
    expect(zoomed.close).toHaveBeenCalledOnce();
    expect(otherDoc.close).not.toHaveBeenCalled();
    cache.clearAll();
    expect(otherDoc.close).toHaveBeenCalledOnce();
  });
});

describe('warm-up order', () => {
  it('spirals outward from the requested page and skips positions outside the document', () => {
    expect(buildWarmupOrder(5, 1)).toEqual([1, 2, 3, 4, 5]);
    expect(buildWarmupOrder(7, 4, 5)).toEqual([4, 5, 3, 6, 2]);
    expect(buildWarmupOrder(5, 5)).toEqual([5, 4, 3, 2, 1]);
    expect(buildWarmupOrder(3, 9, 12)).toEqual([3, 2, 1]);
    expect(buildWarmupOrder(0, 1)).toEqual([]);
    expect(buildWarmupOrder(5, 3, 0)).toEqual([]);
  });
});

class Observer {
  static latest: Observer;
  constructor(private readonly callback: IntersectionObserverCallback) { Observer.latest = this; }
  observe() {}
  disconnect() {}
  emit(changes: [Element, boolean][]) {
    const entries = changes.map(([target, isIntersecting]) => ({ target, isIntersecting }) as IntersectionObserverEntry);
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

interface RenderTask {
  promise: Promise<void>;
  cancel: () => void;
}

function pendingRender() {
  let finish!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((resolve, onReject) => { finish = resolve; reject = onReject; });
  const cancel = vi.fn(() => {
    const error = new Error('Rendering cancelled');
    error.name = 'RenderingCancelledException';
    reject(error);
  });
  return { promise, finish, cancel };
}

function mockDocument(numPages: number, instance = 1, { width = 120, height = 160 } = {}) {
  const renderPage = vi.fn<(_number: number, _canvas: HTMLCanvasElement) => RenderTask>(
    () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
  );
  const annotations = vi.fn(async (_number: number) =>
    [{ subtype: 'Link', rect: [1, 1, 10, 10], url: 'https://example.com/' }]);
  const doc = {
    numPages,
    getOutline: async () => null,
    getPage: async (number: number) => ({
      rotate: 0,
      streamTextContent: () => new ReadableStream(),
      getViewport: ({ scale, rotation }: { scale: number; rotation: number }) => {
        const sideways = rotation % 180 !== 0;
        return { width: (sideways ? height : width) * scale, height: (sideways ? width : height) * scale,
          rotation, scale, userUnit: 1 };
      },
      render: ({ canvas }: { canvas: HTMLCanvasElement }) => renderPage(number, canvas),
      getAnnotations: () => annotations(number),
    }),
  };
  const opened: OpenDocument = {
    instance, pdfDoc: doc as unknown as PDFDocumentProxy, rawBytes: new Uint8Array(),
    docMeta: { id: `mock-pdf-${instance}`, name: 'Test.pdf', size: 1, lastPage: 1, numPages, lastOpenedAt: 1 },
    pages: Array.from({ length: numPages }, () => ({ width, height, rotation: 0 })), outline: [],
  };
  return { opened, renderPage, annotations, renderedPages: () => renderPage.mock.calls.map(([number]) => number) };
}

function openViewer(opened: OpenDocument, currentPage = 1, {
  fitMode = 'manual', openTabCount = 1, windowCount = 1, windowId,
}: { fitMode?: ReaderPreferences['fitMode']; openTabCount?: number; windowCount?: number; windowId?: string } = {}) {
  const state = {
    preferences: { ...DEFAULT_PREFERENCES, fitMode },
    currentPage, navigation: { sequence: 1 }, searchMatches: [], activeMatchIndex: -1, deskOpen: false,
  };
  const store = { state, setEffectiveScale: vi.fn(), setVisiblePage: vi.fn(), setPreferences: vi.fn() };
  let activeDocument: OpenDocument | null = opened;
  const viewer = () => <StrictMode>
    <ReaderContext.Provider value={{ ...store } as unknown as ReaderStoreValue}>
      {activeDocument && <PdfViewer key={activeDocument.instance} opened={activeDocument}
        openTabCount={openTabCount} windowCount={windowCount} windowId={windowId} />}
    </ReaderContext.Provider>
  </StrictMode>;
  const view = render(viewer());
  const scroll = () => view.container.querySelector<HTMLElement>('.reader-scroll')!;
  const page = (number: number) => scroll().querySelector<HTMLElement>(`[data-page-number="${number}"]`)!;
  return {
    ...view, state, page, refresh: () => view.rerender(viewer()),
    get scroll() { return scroll(); },
    overlay: () => view.container.querySelector<HTMLElement>('.viewer-warmup-overlay'),
    switchDocument(next: OpenDocument | null) {
      activeDocument = next;
      view.rerender(viewer());
    },
  };
}

const drawImage = vi.fn();
const createBitmap = vi.fn<(_canvas: HTMLCanvasElement) => Promise<ImageBitmap>>();
const settle = () => act(async () => {});
const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

function mockIdleCallbacks() {
  const callbacks = new Map<number, IdleRequestCallback>();
  let lastId = 0;
  vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
    callbacks.set(++lastId, callback);
    return lastId;
  });
  vi.stubGlobal('cancelIdleCallback', (id: number) => callbacks.delete(id));
  return {
    callbacks,
    runIdle() {
      const id = Array.from(callbacks.keys()).at(-1)!;
      const callback = callbacks.get(id)!;
      callbacks.delete(id);
      return act(async () => callback({ didTimeout: false, timeRemaining: () => 50 }));
    },
  };
}

afterEach(() => {
  cleanup();
  resetScrollActivity();
  pageRenderCache.clearAll();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('viewer bitmap warm-up', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    drawImage.mockClear();
    createBitmap.mockReset().mockImplementation(async () => imageBitmap());
    vi.stubGlobal('createImageBitmap', createBitmap);
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.stubGlobal('IntersectionObserver', Observer);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('devicePixelRatio', 2);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    HTMLElement.prototype.scrollTo = vi.fn();
  });

  it('shows the first page without waiting for 19 other pages and warms them only when idle', async () => {
    const pdf = mockDocument(20);
    const first = pendingRender();
    pdf.renderPage.mockReturnValueOnce(first);
    const viewer = openViewer(pdf.opened);
    await settle();
    expect(viewer.overlay()).toBeNull();
    expect(viewer.page(1).closest('.page-stack')).toBeVisible();
    expect(pdf.renderedPages()).toEqual([1]);
    await act(async () => first.finish());
    expect(viewer.page(1).querySelector('.pdf-canvas-stage')).toHaveAttribute('data-painted');
    expect(pdf.renderedPages()).toEqual([1]);
    await advance(150 * 20);
    expect(pdf.renderedPages()).toEqual(buildWarmupOrder(20, 1));
    expect(pdf.renderPage.mock.calls.slice(1).every(([, canvas]) =>
      !canvas.isConnected && canvas.width === 0 && canvas.height === 0)).toBe(true);
    expect(viewer.page(1).querySelector('canvas')?.width).toBe(240);
  });

  it('shows placeholder lines on a page until its first paint, then marks the stage painted (Phase 15)', async () => {
    const pdf = mockDocument(20);
    const renders = Array.from({ length: 40 }, pendingRender);
    for (const task of renders) pdf.renderPage.mockReturnValueOnce(task);
    const viewer = openViewer(pdf.opened);
    expect(viewer.overlay()).toBeNull();
    await settle();
    expect(viewer.page(1).querySelector('.page-skeleton i')).not.toBeNull();
    expect(viewer.page(1).querySelector('.pdf-canvas-stage')).not.toHaveAttribute('data-painted');
    for (const task of renders) await act(async () => task.finish());
    await settle();
    expect(viewer.page(1).querySelector('.pdf-canvas-stage')).toHaveAttribute('data-painted');
    expect(viewer.page(1).querySelector('.page-skeleton')).toBeNull();
  });

  it.each([{ compact: false, total: 12 }, { compact: true, total: 6 }])(
    'warms $total pages around the starting page for larger documents (compact=$compact)',
    async ({ compact, total }) => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: compact && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {},
      }));
      vi.mocked(HTMLElement.prototype.scrollTo).mockImplementation(function (this: HTMLElement) {
        this.scrollTop = 18 * (160 + (compact ? PAGE_GAP_COMPACT : PAGE_GAP));
      });
      const pdf = mockDocument(40);
      const viewer = openViewer(pdf.opened, 19);
      expect(viewer.overlay()).toBeNull();
      await settle();
      expect(viewer.overlay()).toBeNull();
      expect(pdf.renderedPages()).toEqual([19, 18]);
      await advance(150 * (total - 2));
      expect(pdf.renderedPages()).toEqual([19, 18, 20, ...buildWarmupOrder(40, 19, total).slice(3)]);
    },
  );

  it('captures the first page before idle preloading and cancels background work while scrolling', async () => {
    const { callbacks, runIdle } = mockIdleCallbacks();
    const scheduler = vi.spyOn(pdfRenderScheduler, 'schedule');
    const pdf = mockDocument(30);
    const viewer = openViewer(pdf.opened);
    await settle();
    expect(viewer.overlay()).toBeNull();
    expect(pdf.renderedPages()).toEqual([1]);
    expect(callbacks.size).toBe(2);
    await runIdle();
    expect(pageRenderCache.hasBitmap(renderKey(1))).toBe(true);
    expect(callbacks.size).toBe(1);

    const idleRender = pendingRender();
    pdf.renderPage.mockReturnValueOnce(idleRender);
    await runIdle();
    expect(pdf.renderedPages().at(-1)).toBe(2);
    expect(scheduler.mock.calls.at(-1)?.[0].getPriority()).toBe(101);
    fireEvent(viewer.scroll, new Event('scrollend'));
    fireEvent.scroll(viewer.scroll);
    expect(idleRender.cancel).toHaveBeenCalledOnce();
    await advance(SCROLL_IDLE_MS - 1);
    expect(callbacks.size).toBe(0);
    await advance(1);
    expect(callbacks.size).toBe(1);
    await runIdle();
    expect(pageRenderCache.hasBitmap(renderKey(2))).toBe(true);
  });

  it('cancels pending and running warm-up in another pane until scrolling, zooming, and resizing have cleared', async () => {
    const { callbacks, runIdle } = mockIdleCallbacks();
    const pdf = mockDocument(30);
    openViewer(pdf.opened, 1, { windowCount: 2, windowId: 'pane-b' });
    await settle();
    expect(pdf.renderedPages()).toEqual([1]);
    expect(callbacks.size).toBe(2);
    await runIdle();
    expect(pageRenderCache.hasBitmap(renderKey(1))).toBe(true);
    expect(callbacks.size).toBe(1);

    act(() => markPaneZooming('pane-a'));
    expect(callbacks.size).toBe(0);
    act(() => clearPaneZooming('pane-a'));
    expect(callbacks.size).toBe(1);

    const idleRender = pendingRender();
    pdf.renderPage.mockReturnValueOnce(idleRender);
    await runIdle();
    expect(pdf.renderedPages()).toEqual([1, 2]);
    act(() => markPaneScrolling('pane-a'));
    expect(idleRender.cancel).toHaveBeenCalledOnce();
    act(() => setSplitResizing(true));
    act(() => markPaneZooming('pane-a'));
    act(() => clearPaneScrolling('pane-a'));
    expect(callbacks.size).toBe(0);
    act(() => setSplitResizing(false));
    expect(callbacks.size).toBe(0);
    act(() => clearPaneZooming('pane-a'));
    expect(callbacks.size).toBe(1);
    await runIdle();
    expect(pageRenderCache.hasBitmap(renderKey(2))).toBe(true);

    const nextIdleRender = pendingRender();
    pdf.renderPage.mockReturnValueOnce(nextIdleRender);
    await runIdle();
    act(() => setSplitResizing(true));
    expect(nextIdleRender.cancel).toHaveBeenCalledOnce();
    expect(callbacks.size).toBe(0);
    act(() => markPaneScrolling('pane-a'));
    act(() => setSplitResizing(false));
    expect(callbacks.size).toBe(0);
    act(() => clearPaneScrolling('pane-a'));
    expect(callbacks.size).toBe(1);
  });

  it('defers measuring and warming a new pane while its split is resizing', async () => {
    const pdf = mockDocument(3);
    act(() => setSplitResizing(true));
    const viewer = openViewer(pdf.opened, 1, { windowId: 'pane-b' });
    await settle();
    await advance(300);
    expect(viewer.overlay()).toBeNull();
    expect(pdf.renderedPages()).toEqual([]);
    act(() => setSplitResizing(false));
    await settle();
    expect(pdf.renderedPages()).toEqual([1]);
    await advance(300);
    expect(pdf.renderedPages()).toEqual([1, 2, 3]);
  });

  it('cancels idle work on zoom, rotation, and jumps, then warms around the new page', async () => {
    const pdf = mockDocument(60);
    const viewer = openViewer(pdf.opened);
    await settle();

    const idleTasks = new Map<number, RenderTask>();
    pdf.renderPage.mockImplementation((number) => idleTasks.get(number)
      ?? { promise: Promise.resolve(), cancel: vi.fn() });
    const first = pendingRender();
    idleTasks.set(2, first);
    await advance(150);
    expect(pdf.renderedPages().at(-1)).toBe(2);
    viewer.state.preferences.scale = 1.5;
    viewer.refresh();
    expect(first.cancel).toHaveBeenCalledOnce();

    const zoomed = pendingRender();
    idleTasks.set(2, zoomed);
    await advance(150);
    expect(pdf.renderedPages().at(-1)).toBe(2);
    viewer.state.preferences.rotation = 90;
    viewer.refresh();
    expect(zoomed.cancel).toHaveBeenCalledOnce();

    const rotated = pendingRender();
    idleTasks.set(2, rotated);
    await advance(150);
    expect(pdf.renderedPages().at(-1)).toBe(2);
    viewer.state.currentPage = 55;
    viewer.state.navigation = { sequence: 2 };
    viewer.refresh();
    expect(rotated.cancel).toHaveBeenCalledOnce();
    const priorCalls = pdf.renderPage.mock.calls.length;
    await advance(SCROLL_IDLE_MS);
    await advance(149);
    expect(pdf.renderPage).toHaveBeenCalledTimes(priorCalls);
    await advance(1);
    expect(pdf.renderedPages().at(-1)).toBe(55);
    expect(pageRenderCache.hasBitmap(renderKey(55, { scaleKey: '1.500', rotation: 90 }))).toBe(true);
  });

  it('keeps the canvas mounted while releasing and deferring offscreen text and links', async () => {
    const pdf = mockDocument(3);
    const viewer = openViewer(pdf.opened);
    await settle();
    expect(pdf.annotations.mock.calls).toEqual([[1]]);
    const first = viewer.page(1);
    const canvas = first.querySelector('canvas');
    const layer = first.querySelector('.textLayer');
    expect(canvas).toBeInTheDocument();
    expect(layer).not.toBeNull();
    fireEvent(viewer.scroll, new Event('scrollend'));
    viewer.scroll.scrollTop = STAGE_INSET + 160 + 119;
    fireEvent.scroll(viewer.scroll);
    await advance(16);
    expect(first.querySelector('.textLayer')).toBe(layer);
    viewer.scroll.scrollTop += 2;
    fireEvent.scroll(viewer.scroll);
    act(() => Observer.latest.emit([[first, false], [viewer.page(3), true]]));
    expect(first.querySelector('canvas')).toBe(canvas);
    expect(first.querySelector('.textLayer')).toBe(layer);
    expect(first.querySelector('.pdf-link-hotspot')).toBeInTheDocument();

    await act(async () => fireEvent(viewer.scroll, new Event('scrollend')));
    expect(layer).not.toBeInTheDocument();
    expect(first.querySelector('.pdf-link-hotspot')).toBeNull();

    const scheduler = vi.spyOn(pdfRenderScheduler, 'schedule');
    drawImage.mockClear();
    viewer.scroll.scrollTop = 0;
    fireEvent.scroll(viewer.scroll);
    act(() => Observer.latest.emit([[first, true], [viewer.page(3), false]]));
    expect(first.querySelector('canvas')).toBe(canvas);
    expect(drawImage).not.toHaveBeenCalled();
    expect(scheduler).not.toHaveBeenCalled();
    expect(first.querySelector('.textLayer')).toBeNull();
    await act(async () => fireEvent.pointerDown(first));
    expect(first.querySelector('.pdf-link-hotspot')).toBeTruthy();
    expect(pdf.renderedPages()).toEqual([1, 3, 2]);
    expect(pdf.annotations.mock.calls.filter(([number]) => number === 1)).toHaveLength(1);
  });

  it('bounds live canvases during continuous scrolling and trims them again at rest', async () => {
    const viewer = openViewer(mockDocument(60).opened);
    await settle();
    fireEvent(viewer.scroll, new Event('scrollend'));
    const limit = canvasKeepAliveLimit(1, false);
    fireEvent.scroll(viewer.scroll);
    for (let n = 2; n <= 2 * limit + 3; n++) {
      act(() => Observer.latest.emit([[viewer.page(n - 1), false], [viewer.page(n), true]]));
      await settle();
      expect(viewer.scroll.querySelectorAll('.pdf-canvas').length).toBeLessThanOrEqual(2 * limit);
    }
    expect(viewer.page(2 * limit + 3).querySelector('.pdf-canvas')).toBeInTheDocument();
    fireEvent(viewer.scroll, new Event('scrollend'));
    expect(viewer.scroll.querySelectorAll('.pdf-canvas').length).toBeLessThanOrEqual(limit);
  });

  it('evicts the least recently used offscreen canvas and blits its cached bitmap on return', async () => {
    const pdf = mockDocument(14);
    const viewer = openViewer(pdf.opened);
    await settle();
    const first = viewer.page(1).querySelector('canvas');
    const preloaded = Array.from({ length: 9 }, (_, index) => viewer.page(index + 2));
    act(() => Observer.latest.emit(preloaded.map((page) => [page, true])));
    const second = viewer.page(2).querySelector('canvas');
    await settle();
    await advance(50);
    const third = viewer.page(3).querySelector('canvas')!;
    const cached = pageRenderCache.getBitmap(renderKey(3))!;
    expect(viewer.scroll.querySelectorAll('.pdf-canvas')).toHaveLength(canvasKeepAliveLimit(1, false));
    act(() => Observer.latest.emit(preloaded.map((page) => [page, false])));
    act(() => Observer.latest.emit([[viewer.page(2), true]]));

    act(() => Observer.latest.emit([[viewer.page(2), false], [viewer.page(11), true]]));
    expect(viewer.page(1).querySelector('canvas')).toBe(first);
    expect(viewer.page(2).querySelector('canvas')).toBe(second);
    expect(third).not.toBeInTheDocument();
    expect(viewer.page(11).querySelector('canvas')).toBeInTheDocument();
    expect(viewer.scroll.querySelectorAll('.pdf-canvas')).toHaveLength(canvasKeepAliveLimit(1, false));
    expect([third.width, third.height]).toEqual([0, 0]);
    expect(viewer.page(11).querySelector('.textLayer')).toBeNull();

    fireEvent(viewer.scroll, new Event('scrollend'));
    fireEvent.scroll(viewer.scroll);
    const schedule = vi.spyOn(pdfRenderScheduler, 'schedule');
    drawImage.mockClear();
    act(() => Observer.latest.emit([[viewer.page(11), false], [viewer.page(3), true]]));
    expect(drawImage).toHaveBeenCalledWith(cached.bitmap, 0, 0);
    expect(drawImage.mock.calls.every(([source]) => source === cached.bitmap)).toBe(true);
    expect(viewer.page(3).querySelector('canvas')?.width).toBe(cached.width);
    expect(viewer.page(4).querySelector('canvas')).toBeInTheDocument();
    expect(schedule).not.toHaveBeenCalled();
    fireEvent(viewer.scroll, new Event('scrollend'));
    expect(viewer.page(4).querySelector('canvas')).toBeNull();
  });

  it('previews another scale during scrolling and renders an uncached distant page after settling', async () => {
    const pdf = mockDocument(70);
    const viewer = openViewer(pdf.opened);
    await settle();
    const fallback = imageBitmap();
    pageRenderCache.setBitmap(renderKey(64, { scaleKey: '1.500' }), fallback, 360, 480);
    fireEvent(viewer.scroll, new Event('scrollend'));
    fireEvent.scroll(viewer.scroll);
    const distant = viewer.page(64);
    act(() => Observer.latest.emit([[viewer.page(1), false], [distant, true]]));
    expect(drawImage).toHaveBeenLastCalledWith(fallback, 0, 0);
    const front = distant.querySelector('canvas')!;
    expect(front).toHaveClass('pdf-canvas');
    expect([front.width, front.height]).toEqual([360, 480]);
    expect(front).not.toHaveAttribute('hidden');
    await advance(SCROLL_IDLE_MS - 1);
    expect(pdf.renderedPages()).not.toContain(64);
    await advance(1);
    expect(pdf.renderedPages().at(-1)).toBe(64);
    expect(front).toHaveClass('pdf-canvas-preview');
    expect(front).toHaveAttribute('hidden');
    expect([front.width, front.height]).toEqual([0, 0]);
    expect(pageRenderCache.hasBitmap(renderKey(64))).toBe(false);
    await advance(50);
    expect(pageRenderCache.hasBitmap(renderKey(64))).toBe(true);
    const canvas = distant.querySelector('.pdf-canvas');
    act(() => Observer.latest.emit([[distant, false], [viewer.page(1), true]]));
    drawImage.mockClear();
    fireEvent.scroll(viewer.scroll);
    act(() => Observer.latest.emit([[distant, true]]));
    expect(distant.querySelector('.pdf-canvas')).toBe(canvas);
    expect(drawImage).not.toHaveBeenCalled();
    expect(pdf.renderedPages().filter((number) => number === 64)).toHaveLength(1);
  });

  it('keeps offscreen canvases at their old resolution until visible and checks the cache again on return', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    const pdf = mockDocument(3);
    const viewer = openViewer(pdf.opened);
    await settle();
    const second = viewer.page(2);
    const third = viewer.page(3);
    act(() => Observer.latest.emit([[second, true], [third, true]]));
    await settle();
    expect(pdf.renderedPages()).toEqual([1, 2, 3]);
    const oldSecond = second.querySelector('canvas')!;
    const oldThird = third.querySelector('canvas')!;

    viewer.state.preferences = { ...viewer.state.preferences, scale: 1.5 };
    viewer.refresh();
    await advance(60);
    expect(pdf.renderedPages()).toEqual([1, 2, 3, 1]);
    expect(second.querySelector('canvas')).toBe(oldSecond);
    expect(third.querySelector('canvas')).toBe(oldThird);
    expect([oldSecond.width, oldThird.width]).toEqual([240, 240]);
    expect(drawImage).not.toHaveBeenCalled();

    const cached = imageBitmap();
    pageRenderCache.setBitmap(renderKey(3, { scaleKey: '1.500' }), cached, 360, 480);
    viewer.scroll.scrollTop = STAGE_INSET + 2 * (240 + PAGE_GAP) + 120;
    fireEvent(viewer.scroll, new Event('scrollend'));
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(cached, 0, 0);
    expect(third.querySelector('canvas')).not.toBe(oldThird);
    expect([oldThird.width, oldThird.height]).toEqual([0, 0]);
    expect(pdf.renderedPages()).toEqual([1, 2, 3, 1]);

    viewer.scroll.scrollTop = STAGE_INSET + 240 + PAGE_GAP;
    fireEvent(viewer.scroll, new Event('scrollend'));
    await advance(60);
    expect(pdf.renderedPages()).toEqual([1, 2, 3, 1, 2]);
    expect(second.querySelector('canvas')).not.toBe(oldSecond);
    expect([oldSecond.width, oldSecond.height]).toEqual([0, 0]);
  });

  it('reuses cached bitmaps and links after switching to another tab and back through the desk', async () => {
    // Leave room for the fit-page reserve and keep page 2 within the nearby text and link layers.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const pdf = mockDocument(2);
    const other = mockDocument(2, 2);
    const viewer = openViewer(pdf.opened, 1, { fitMode: 'fit-page', openTabCount: 2 });
    await settle();
    await advance(300);
    const firstViewer = viewer.scroll;
    const cached = pageRenderCache.findFallbackBitmap(1, 1, 0, false)!;
    const secondPage = pageRenderCache.findFallbackBitmap(1, 2, 0, false)!;
    expect(pageRenderCache.getLinks(1, 1)).toHaveLength(1);

    const clearDocument = vi.spyOn(pageRenderCache, 'clearDocument');
    viewer.switchDocument(other.opened);
    expect(firstViewer).not.toBeInTheDocument();
    expect(viewer.overlay()).toBeNull();
    await settle();
    await advance(300);
    expect(other.renderedPages()).toEqual([1, 2]);
    viewer.switchDocument(null);

    drawImage.mockClear();
    viewer.switchDocument(pdf.opened);
    expect(viewer.overlay()).toBeNull();
    expect(drawImage).toHaveBeenCalledWith(cached.bitmap, 0, 0);
    await settle();
    expect(pdf.renderedPages()).toEqual([1, 2]);
    expect(pdf.annotations.mock.calls).toEqual([[1], [2]]);
    expect(clearDocument).not.toHaveBeenCalled();
    expect(pageRenderCache.findFallbackBitmap(1, 1, 0, false)).toBe(cached);
    expect(pageRenderCache.findFallbackBitmap(1, 2, 0, false)).toBe(secondPage);
    expect(cached.bitmap.close).not.toHaveBeenCalled();
    expect(secondPage.bitmap.close).not.toHaveBeenCalled();
  });

  it('limits idle warm-up to a share of the bitmap cache for each open tab', async () => {
    const existing = Array.from({ length: 32 }, (_, index) => {
      const key = renderKey(index + 1);
      pageRenderCache.setBitmap(key, imageBitmap(), 240, 320);
      return key;
    });
    const pdf = mockDocument(70, 2);
    openViewer(pdf.opened, 1, { openTabCount: 2 });
    await settle();
    await advance(150 * 70);
    expect(pdf.renderedPages()).toEqual(buildWarmupOrder(70, 1, 32));
    expect(existing.every((key) => pageRenderCache.hasBitmap(key))).toBe(true);
  });

  it.each([
    { openTabCount: 1, windowCount: 1, expected: 64 },
    { openTabCount: 1, windowCount: 2, expected: 32 },
    { openTabCount: 1, windowCount: 3, expected: 21 },
    { openTabCount: 1, windowCount: 4, expected: 16 },
    { openTabCount: 4, windowCount: 2, expected: 16 },
  ])('warms $expected pages with $openTabCount open tabs and $windowCount panes', async ({ openTabCount, windowCount, expected }) => {
    const pdf = mockDocument(70);
    openViewer(pdf.opened, 1, { openTabCount, windowCount });
    await settle();
    await advance(150 * 70);
    expect(pdf.renderedPages()).toEqual(buildWarmupOrder(70, 1, expected));
  });

  it('limits a split pane to its share of bytes at a capped DPR of 2', async () => {
    vi.stubGlobal('devicePixelRatio', 3);
    // A 1024 px square page at DPR 2 is 16 MiB, so four pages fit within the 75 MiB share.
    const pdf = mockDocument(30, 1, { width: 1024, height: 1024 });
    const viewer = openViewer(pdf.opened, 1, { windowCount: 4 });
    await settle();
    await advance(150 * 30);
    expect(pdf.renderedPages()).toEqual([1, 2, 3, 4]);
    expect(viewer.page(1).querySelector('canvas')?.width).toBe(2048);
    expect(pageRenderCache.getBitmap(renderKey(4))?.byteSize).toBe(16 * 1024 * 1024);
  });

  it('closes a bitmap delivered after an offscreen conversion was aborted', async () => {
    const pdf = mockDocument(1);
    const signal = new AbortController();
    let deliver!: (bitmap: ImageBitmap) => void;
    createBitmap.mockReturnValueOnce(new Promise((resolve) => { deliver = resolve; }));
    const rendering = renderPageToBitmap(pdf.opened.pdfDoc, 1, 1, 0, 2, false, signal.signal);
    await settle();
    const canvas = createBitmap.mock.calls[0][0];
    expect(canvas.width).toBe(240);
    signal.abort();
    const bitmap = imageBitmap();
    deliver(bitmap);
    await expect(rendering).rejects.toMatchObject({ name: 'AbortError' });
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it('closes a foreground snapshot delivered after the viewer unmounts', async () => {
    const { callbacks, runIdle } = mockIdleCallbacks();
    const pdf = mockDocument(1);
    let deliver!: (bitmap: ImageBitmap) => void;
    createBitmap.mockReturnValueOnce(new Promise((resolve) => { deliver = resolve; }));
    const viewer = openViewer(pdf.opened);
    await settle();
    expect(createBitmap).not.toHaveBeenCalled();
    expect(callbacks.size).toBe(1);
    await runIdle();
    expect(createBitmap).toHaveBeenCalledOnce();
    viewer.unmount();
    const bitmap = imageBitmap();
    await act(async () => deliver(bitmap));
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(pageRenderCache.hasBitmap(renderKey(1))).toBe(false);
  });

  it('cancels queued foreground captures when zoom replaces a canvas or the viewer unmounts', async () => {
    const { callbacks } = mockIdleCallbacks();
    const pdf = mockDocument(1);
    const viewer = openViewer(pdf.opened);
    await settle();
    const [oldCapture] = callbacks.keys();
    expect(callbacks.size).toBe(1);

    viewer.state.preferences = { ...viewer.state.preferences, scale: 1.5 };
    viewer.refresh();
    await advance(60);
    expect(pdf.renderedPages()).toEqual([1, 1]);
    expect(callbacks.has(oldCapture)).toBe(false);
    expect(callbacks.size).toBe(1);
    expect(createBitmap).not.toHaveBeenCalled();

    viewer.unmount();
    expect(callbacks.size).toBe(0);
    expect(createBitmap).not.toHaveBeenCalled();
  });

  it('stops speculative rendering in a hidden tab and restarts on return', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const pdf = mockDocument(12);
    openViewer(pdf.opened);
    await settle();
    await advance(500);
    expect(pdf.renderedPages()).toEqual([1]);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    await advance(150);
    expect(pdf.renderedPages()).toEqual([1, 2]);
    hidden.mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    await advance(500);
    expect(pdf.renderedPages()).toEqual([1, 2]);
  });

  it.each(['success', 'failure'])('preserves a transient preview through full-resolution upgrade (%s)', async outcome => {
    vi.spyOn(ScrollDirection.prototype, 'needsPreview').mockReturnValue(true);
    const pdf = mockDocument(20);
    const viewer = openViewer(pdf.opened);
    await settle();
    fireEvent(viewer.scroll, new Event('scrollend'));
    viewer.scroll.scrollTop = 180;
    fireEvent.scroll(viewer.scroll);
    await act(async () => Observer.latest.emit([[viewer.page(2), true]]));
    const page = viewer.page(2);
    const preview = page.querySelector<HTMLCanvasElement>('[data-preview] .pdf-canvas')!;
    expect(preview.width).toBe(120);
    expect(pageRenderCache.hasBitmap(renderKey(2))).toBe(false);
    const upgrade = pendingRender();
    pdf.renderPage.mockReturnValueOnce(outcome === 'success' ? upgrade : {
      ...upgrade, promise: upgrade.promise.then(() => { throw new Error('failed upgrade'); }),
    });
    fireEvent(viewer.scroll, new Event('scrollend'));
    await settle();
    expect(page.querySelector('.pdf-canvas')).toBe(preview);
    await act(async () => upgrade.finish());
    if (outcome === 'failure') {
      expect(page.querySelector('[data-painted][data-preview] .pdf-canvas')).toBe(preview);
      expect(preview.width).toBe(120);
      return;
    }
    expect(page.querySelector('[data-preview]')).toBeNull();
    expect(page.querySelector<HTMLCanvasElement>('.pdf-canvas')?.width).toBe(240);
    expect(preview.width).toBe(0);
  });

  it('waits for scrolling to settle before running a foreground capture', async () => {
    const { callbacks, runIdle } = mockIdleCallbacks();
    const pdf = mockDocument(1);
    const viewer = openViewer(pdf.opened);
    await settle();
    expect(callbacks.size).toBe(1);

    fireEvent(viewer.scroll, new Event('scrollend'));
    fireEvent.scroll(viewer.scroll);
    await runIdle();
    expect(createBitmap).not.toHaveBeenCalled();
    expect(callbacks.size).toBe(0);

    await advance(SCROLL_IDLE_MS);
    expect(callbacks.size).toBe(1);
    await runIdle();
    expect(createBitmap).toHaveBeenCalledExactlyOnceWith(viewer.page(1).querySelector('canvas'));
  });
});

it('clears every bitmap for discarded ReaderProvider runtimes when closing one tab or all tabs', async () => {
  const { result, unmount } = renderHook(() => useReaderStore(), { wrapper: ReaderProvider });
  const clearDocument = vi.spyOn(pageRenderCache, 'clearDocument');
  try {
    const files = [1, 2, 3].map((number) => {
      const bytes = new Uint8Array([number]);
      const file = new File([bytes], `Document ${number}.pdf`, { type: 'application/pdf' });
      Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
      return file;
    });
    await act(async () => result.current.openFiles(files));
    expect(result.current.state.tabs).toHaveLength(3);
    const [first, ...others] = result.current.state.tabs.map(({ tabId, runtime }) => {
      const docInstance = runtime!.instance;
      const bitmaps = [1, 2].map((page) => {
        const key = renderKey(page, { docInstance });
        const bitmap = imageBitmap();
        pageRenderCache.setBitmap(key, bitmap, 10, 10);
        return { key, bitmap };
      });
      return { tabId, docInstance, bitmaps };
    });

    act(() => result.current.closeTab(first.tabId));
    expect(clearDocument.mock.calls).toEqual([[first.docInstance]]);
    for (const { key, bitmap } of first.bitmaps) {
      expect(pageRenderCache.hasBitmap(key)).toBe(false);
      expect(bitmap.close).toHaveBeenCalledOnce();
    }
    for (const { bitmaps } of others) {
      for (const { key, bitmap } of bitmaps) {
        expect(pageRenderCache.hasBitmap(key)).toBe(true);
        expect(bitmap.close).not.toHaveBeenCalled();
      }
    }

    await act(async () => {
      result.current.closeAllDocuments();
      await result.current.flushProgress();
    });
    expect(result.current.state.tabs).toHaveLength(0);
    expect(clearDocument.mock.calls).toEqual([first, ...others].map(({ docInstance }) => [docInstance]));
    for (const { bitmaps } of [first, ...others]) {
      for (const { key, bitmap } of bitmaps) {
        expect(pageRenderCache.hasBitmap(key)).toBe(false);
        expect(bitmap.close).toHaveBeenCalledOnce();
      }
    }
  } finally {
    unmount();
    clearDocument.mockRestore();
    pageRenderCache.clearAll();
  }
});
