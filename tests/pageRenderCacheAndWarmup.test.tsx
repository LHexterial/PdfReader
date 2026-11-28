// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildWarmupOrder, PdfViewer } from '../src/components/viewer/PdfViewer';
import pageRenderCache, { PageRenderCache, renderPageToBitmap } from '../src/core/pdf/pageRenderCache';
import type { PageRenderKey } from '../src/core/pdf/pageRenderCache';
import pdfRenderScheduler from '../src/core/pdf/renderScheduler';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import type { ReaderPreferences } from '../src/types';

const controller = vi.hoisted(() => ({ store: {} as unknown }));
vi.mock(import('../src/store/useReaderStore'), async (importOriginal) => {
  const store = await importOriginal();
  return {
    ...store,
    useReaderStore: () => store.useOptionalReaderStore() ?? (controller.store as ReturnType<typeof useReaderStore>),
  };
});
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
    cache.markWarmedUp(1);
    cache.markWarmedUp(2);
    expect(cache.findFallbackBitmap(1, 1, 0, false)?.bitmap).toBe(zoomed);
    cache.getBitmap(renderKey(1));
    expect(cache.findFallbackBitmap(1, 1, 0, false)?.bitmap).toBe(first);

    for (let number = 1; number <= 200; number++) cache.setLinks(1, number, []);
    expect(cache.getLinks(1, 1)).toEqual([]);
    cache.setLinks(2, 1, []);
    expect(cache.getLinks(1, 2)).toBeUndefined();
    cache.clearDocument(1);
    expect(cache.isWarmedUp(1)).toBe(false);
    expect(cache.isWarmedUp(2)).toBe(true);
    expect(cache.getLinks(1, 1)).toBeUndefined();
    expect(cache.getLinks(2, 1)).toEqual([]);
    expect(cache.findFallbackBitmap(1, 1, 0, false)).toBeUndefined();
    expect(first.close).toHaveBeenCalledOnce();
    expect(zoomed.close).toHaveBeenCalledOnce();
    expect(otherDoc.close).not.toHaveBeenCalled();
    cache.clearAll();
    expect(cache.isWarmedUp(2)).toBe(false);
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

function mockDocument(numPages: number, instance = 1) {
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
        return { width: (sideways ? 160 : 120) * scale, height: (sideways ? 120 : 160) * scale,
          rotation, scale, userUnit: 1 };
      },
      render: ({ canvas }: { canvas: HTMLCanvasElement }) => renderPage(number, canvas),
      getAnnotations: () => annotations(number),
    }),
  };
  const opened: OpenDocument = {
    instance, pdfDoc: doc as unknown as PDFDocumentProxy, rawBytes: new Uint8Array(),
    docMeta: { id: `mock-pdf-${instance}`, name: 'Test.pdf', size: 1, lastPage: 1, numPages, lastOpenedAt: 1 },
    pages: Array.from({ length: numPages }, () => ({ width: 120, height: 160, rotation: 0 })), outline: [],
  };
  return { opened, renderPage, annotations, renderedPages: () => renderPage.mock.calls.map(([number]) => number) };
}

function openViewer(opened: OpenDocument, currentPage = 1, {
  fitMode = 'manual', openTabCount = 1,
}: { fitMode?: ReaderPreferences['fitMode']; openTabCount?: number } = {}) {
  const state = {
    preferences: { ...DEFAULT_PREFERENCES, fitMode },
    currentPage, navigation: { sequence: 1 }, searchMatches: [], activeMatchIndex: -1, deskOpen: false,
  };
  controller.store = { state, setEffectiveScale: vi.fn(), setVisiblePage: vi.fn(), setPreferences: vi.fn() };
  let activeDocument: OpenDocument | null = opened;
  const viewer = () => <StrictMode>{activeDocument && (
    <PdfViewer key={activeDocument.instance} opened={activeDocument} openTabCount={openTabCount} />
  )}</StrictMode>;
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
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(750);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    HTMLElement.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    pageRenderCache.clearAll();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('warms all 20 pages, reports progress, and releases the offscreen canvas buffers', async () => {
    const pdf = mockDocument(20);
    const first = pendingRender();
    const second = pendingRender();
    pdf.renderPage.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const viewer = openViewer(pdf.opened);
    expect(screen.getByRole('status')).toHaveTextContent('Preparing pages 0 / 20…');
    expect(viewer.page(1).querySelector('canvas')).toBeNull();
    await settle();
    expect(pdf.renderedPages()).toEqual([1, 2]);
    await act(async () => first.finish());
    expect(screen.getByRole('status')).toHaveTextContent('Preparing pages 19 / 20…');
    expect(screen.getByRole('progressbar')).toHaveValue(19);
    await act(async () => second.finish());
    expect(viewer.overlay()).toBeNull();
    expect(pdf.renderedPages()).toEqual(buildWarmupOrder(20, 1));
    expect(pdf.renderPage.mock.calls.every(([, canvas]) => !canvas.isConnected && canvas.width === 0 && canvas.height === 0))
      .toBe(true);
    expect(viewer.page(1).querySelector('canvas')?.width).toBe(240);
  });

  it.each([{ compact: false, total: 12 }, { compact: true, total: 6 }])(
    'warms $total pages around the starting page for larger documents (compact=$compact)',
    async ({ compact, total }) => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: compact && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {},
      }));
      const pdf = mockDocument(40);
      const viewer = openViewer(pdf.opened, 19);
      expect(screen.getByRole('status')).toHaveTextContent(`Preparing pages 0 / ${total}…`);
      await settle();
      expect(viewer.overlay()).toBeNull();
      expect(pdf.renderedPages()).toEqual(buildWarmupOrder(40, 19, total));
    },
  );

  it('skips immediately, cancels in-flight warm-up and resumes low-priority work via the idle callback', async () => {
    const callbacks = new Map<number, IdleRequestCallback>();
    let lastId = 0;
    vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
      callbacks.set(++lastId, callback);
      return lastId;
    });
    vi.stubGlobal('cancelIdleCallback', (id: number) => callbacks.delete(id));
    function runIdle() {
      const id = lastId;
      const callback = callbacks.get(id)!;
      callbacks.delete(id);
      return act(async () => callback({ didTimeout: false, timeRemaining: () => 50 }));
    }
    const scheduler = vi.spyOn(pdfRenderScheduler, 'schedule');
    const pdf = mockDocument(30);
    const initial = [pendingRender(), pendingRender()];
    pdf.renderPage.mockReturnValueOnce(initial[0]).mockReturnValueOnce(initial[1]);
    const viewer = openViewer(pdf.opened);
    await settle();
    const skip = within(screen.getByRole('status')).getByRole('button', { name: 'Skip' });
    fireEvent.click(skip);
    expect(viewer.overlay()).toBeNull();
    expect(pageRenderCache.isWarmedUp(pdf.opened.instance)).toBe(true);
    expect(viewer.page(1).querySelector('canvas')).toBeTruthy();
    await settle();
    expect(initial.every((task) => task.cancel.mock.calls.length === 1)).toBe(true);
    expect(pdf.renderedPages()).toEqual([1, 2, 1]);
    expect(callbacks.size).toBe(1);

    const idleRender = pendingRender();
    pdf.renderPage.mockReturnValueOnce(idleRender);
    await runIdle();
    expect(pdf.renderedPages().at(-1)).toBe(2);
    expect(scheduler.mock.calls.at(-1)?.[0].getPriority()).toBe(101);
    fireEvent(viewer.scroll, new Event('scrollend'));
    fireEvent.scroll(viewer.scroll);
    expect(idleRender.cancel).toHaveBeenCalledOnce();
    await advance(79);
    expect(callbacks.size).toBe(0);
    await advance(1);
    expect(callbacks.size).toBe(1);
    await runIdle();
    expect(pageRenderCache.hasBitmap(renderKey(2))).toBe(true);
  });

  it('cancels idle work on zoom, rotation, and jumps, then warms around the new page', async () => {
    const pdf = mockDocument(60);
    const viewer = openViewer(pdf.opened);
    await settle();

    const idleTasks = new Map<number, RenderTask>();
    pdf.renderPage.mockImplementation((number) => idleTasks.get(number)
      ?? { promise: Promise.resolve(), cancel: vi.fn() });
    const first = pendingRender();
    idleTasks.set(13, first);
    await advance(150);
    expect(pdf.renderedPages().at(-1)).toBe(13);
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
    await advance(80);
    await advance(149);
    expect(pdf.renderPage).toHaveBeenCalledTimes(priorCalls);
    await advance(1);
    expect(pdf.renderedPages().at(-1)).toBe(55);
    expect(pageRenderCache.hasBitmap(renderKey(55, { scaleKey: '1.500', rotation: 90 }))).toBe(true);
  });

  it('blits reactivated pages synchronously during scrolling and reuses their links', async () => {
    const pdf = mockDocument(3);
    const viewer = openViewer(pdf.opened);
    await settle();
    expect(pdf.annotations.mock.calls).toEqual([[1]]);
    const cached = pageRenderCache.getBitmap(renderKey(1))!;
    const first = viewer.page(1);
    act(() => Observer.latest.emit([[first, false], [viewer.page(2), true]]));
    expect(first.querySelector('canvas')).toBeNull();
    fireEvent(viewer.scroll, new Event('scrollend'));
    fireEvent.scroll(viewer.scroll);
    const scheduler = vi.spyOn(pdfRenderScheduler, 'schedule');
    drawImage.mockClear();
    act(() => Observer.latest.emit([[first, true]]));
    expect(drawImage).toHaveBeenCalledWith(cached.bitmap, 0, 0);
    expect(drawImage.mock.calls.every(([source]) => source === cached.bitmap)).toBe(true);
    expect(first.querySelector('canvas')?.width).toBe(cached.width);
    expect(scheduler).not.toHaveBeenCalled();
    expect(first.querySelector('.textLayer')).toBeNull();
    await advance(80);
    expect(first.querySelector('.pdf-link-hotspot')).toBeTruthy();
    expect(pdf.renderedPages()).toEqual([1, 2, 3]);
    expect(pdf.annotations.mock.calls.filter(([number]) => number === 1)).toHaveLength(1);
  });

  it('previews another scale during scrolling and renders an uncached distant page after 80 ms', async () => {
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
    expect(distant.querySelector('.pdf-canvas-preview')).not.toHaveAttribute('hidden');
    await advance(79);
    expect(pdf.renderedPages()).not.toContain(64);
    await advance(1);
    expect(pdf.renderedPages().at(-1)).toBe(64);
    expect(distant.querySelector('.pdf-canvas-preview')).toHaveAttribute('hidden');
    expect(pageRenderCache.hasBitmap(renderKey(64))).toBe(true);
    act(() => Observer.latest.emit([[distant, false], [viewer.page(1), true]]));
    fireEvent.scroll(viewer.scroll);
    act(() => Observer.latest.emit([[distant, true]]));
    expect(drawImage).toHaveBeenLastCalledWith(pageRenderCache.getBitmap(renderKey(64))?.bitmap, 0, 0);
    expect(pdf.renderedPages().filter((number) => number === 64)).toHaveLength(1);
  });

  it('reuses cached bitmaps and links after switching to another tab and back through the desk', async () => {
    const pdf = mockDocument(2);
    const other = mockDocument(2, 2);
    const viewer = openViewer(pdf.opened, 1, { fitMode: 'fit-page', openTabCount: 2 });
    await settle();
    const firstViewer = viewer.scroll;
    const cached = pageRenderCache.findFallbackBitmap(1, 1, 0, false)!;
    const secondPage = pageRenderCache.findFallbackBitmap(1, 2, 0, false)!;
    expect(pageRenderCache.getLinks(1, 1)).toHaveLength(1);

    const clearDocument = vi.spyOn(pageRenderCache, 'clearDocument');
    viewer.switchDocument(other.opened);
    expect(firstViewer).not.toBeInTheDocument();
    expect(viewer.overlay()).toBeInTheDocument();
    await settle();
    expect(other.renderedPages()).toEqual([1, 2]);
    viewer.switchDocument(null);

    drawImage.mockClear();
    viewer.switchDocument(pdf.opened);
    expect(viewer.overlay()).toBeNull();
    expect(drawImage).toHaveBeenCalledWith(cached.bitmap, 0, 0);
    await settle();
    expect(pdf.renderedPages()).toEqual([1, 2]);
    expect(pdf.annotations.mock.calls).toEqual([[1]]);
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
    const pdf = mockDocument(1);
    let deliver!: (bitmap: ImageBitmap) => void;
    createBitmap.mockReturnValueOnce(new Promise((resolve) => { deliver = resolve; }));
    const viewer = openViewer(pdf.opened);
    await settle();
    expect(createBitmap).toHaveBeenCalledOnce();
    viewer.unmount();
    const bitmap = imageBitmap();
    await act(async () => deliver(bitmap));
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(pageRenderCache.hasBitmap(renderKey(1))).toBe(false);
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
      pageRenderCache.markWarmedUp(docInstance);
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
    for (const { docInstance, bitmaps } of [first, ...others]) {
      expect(pageRenderCache.isWarmedUp(docInstance)).toBe(false);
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
