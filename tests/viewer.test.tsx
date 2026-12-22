// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfViewer } from '../src/components/viewer/PdfViewer';
import { isAnyPaneScrolling, isAnyPaneZooming, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { PAGE_GAP, STAGE_INSET } from '../src/core/pdf/zoom';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { ReaderPreferences } from '../src/types';

const textLayer = vi.hoisted(() => ({
  render: vi.fn<(container: HTMLDivElement, source: ReadableStream) => Promise<void>>(), update: vi.fn(), cancel: vi.fn(),
}));

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    constructor(private readonly options: { container: HTMLDivElement; textContentSource: ReadableStream; viewport: { rotation: number } }) {
      const { container, viewport } = options;
      container.dataset.mainRotation = String(viewport.rotation);
    }
    render() {
      this.options.container.append(document.createElement('span'));
      this.options.container.style.setProperty('--min-font-size', '1.25');
      return textLayer.render(this.options.container, this.options.textContentSource);
    }
    update(options: unknown) { textLayer.update(options); }
    cancel() { textLayer.cancel(); }
  },
}));

class Observer {
  static latest: Observer;
  callbacks: IntersectionObserverCallback;
  options: IntersectionObserverInit;
  observe = vi.fn();
  disconnect = vi.fn();

  constructor(callbacks: IntersectionObserverCallback, options: IntersectionObserverInit) {
    Observer.latest = this;
    this.callbacks = callbacks;
    this.options = options;
  }

  emit(changes: [Element, boolean][]) {
    this.callbacks(changes.map(([target, isIntersecting]) => ({
      target, isIntersecting,
    } as IntersectionObserverEntry)), this as unknown as IntersectionObserver);
  }
}

beforeEach(() => {
  textLayer.render.mockReset().mockResolvedValue(undefined);
  textLayer.update.mockClear();
  textLayer.cancel.mockClear();
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('devicePixelRatio', 2);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  HTMLElement.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  cleanup();
  resetScrollActivity();
  pageRenderCache.clearAll();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function viewerWithStore(opened: OpenDocument, store: object) {
  return <ReaderContext.Provider value={{ ...store } as ReaderStoreValue}>
    <PdfViewer opened={opened} />
  </ReaderContext.Provider>;
}

function openViewer(renderPage = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })), numPages = 1, lang: string | null = null) {
  const store = {
    state: {
      preferences: { ...DEFAULT_PREFERENCES, fitMode: 'manual' } as ReaderPreferences,
      currentPage: 1, navigation: { sequence: 1, matchId: null }, searchMatches: [], activeMatchIndex: -1,
    },
    setEffectiveScale: vi.fn(),
    setVisiblePage: vi.fn(),
    setPreferences: vi.fn((patch: Partial<ReaderPreferences>) => {
      store.state.preferences = { ...store.state.preferences, ...patch };
    }),
  };
  const documentProxy = {
    getPage: async () => ({
      rotate: 0,
      streamTextContent: () => new ReadableStream({
        start(controller) {
          controller.enqueue({ lang, items: ['first'] });
          controller.enqueue({ lang: null, items: ['second'] });
          controller.close();
        },
      }),
      getViewport: ({ scale, rotation }: { scale: number; rotation: number }) => ({
        width: 600 * scale, height: 800 * scale, rotation, scale, userUnit: 1,
      }),
      render: renderPage,
    }),
  };
  const opened: OpenDocument = {
    instance: 1, pdfDoc: documentProxy as unknown as PDFDocumentProxy, rawBytes: new Uint8Array(),
    docMeta: { id: 'test', name: 'test.pdf', size: 10, lastPage: 1, numPages, lastOpenedAt: 100 },
    pages: Array.from({ length: numPages }, () => ({ width: 600, height: 800, rotation: 0 })), outline: [],
  };
  const view = render(viewerWithStore(opened, store));
  return {
    reader: view.container.querySelector<HTMLElement>('.reader-scroll')!,
    page: view.container.querySelector<HTMLElement>('.pdf-page')!,
    unmount: view.unmount,
    refresh: () => view.rerender(viewerWithStore(opened, store)),
    store,
  };
}

describe('Desktop PDF interactions', () => {
  it('previews Ctrl-wheel and Meta-wheel zoom via CSS --zoom-scale with zero intermediate commits and anchors at the cursor', async () => {
    const { reader, page, refresh, store } = openViewer();
    const stack = reader.querySelector<HTMLElement>('.page-stack')!;
    await act(async () => {});
    Object.defineProperty(reader, 'scrollWidth', { value: 1600 });
    Object.assign(reader, {
      scrollTo: ({ left, top }: ScrollToOptions) => {
        reader.scrollLeft = left ?? reader.scrollLeft;
        reader.scrollTop = top ?? reader.scrollTop;
      },
    });
    reader.scrollLeft = 20;
    reader.scrollTop = 100;
    vi.spyOn(page, 'getBoundingClientRect').mockImplementation(() =>
      new DOMRect(24 - reader.scrollLeft, 24 - reader.scrollTop, parseFloat(page.style.width), parseFloat(page.style.height)));

    const point = { clientX: 200, clientY: 300 };
    const cursorFraction = (position = point) => {
      const { left, top, width, height } = page.getBoundingClientRect();
      return { x: (position.clientX - left) / width, y: (position.clientY - top) / height };
    };
    const before = cursorFraction();
    expect(fireEvent.wheel(page, { ...point, ctrlKey: true, deltaY: 0 })).toBe(false);
    expect(store.setPreferences).not.toHaveBeenCalled();

    expect(fireEvent.wheel(page, { ...point, ctrlKey: true, deltaY: -10 })).toBe(false);
    expect(store.setPreferences).not.toHaveBeenCalled();
    expect(reader.dataset.zooming).toBe('true');
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.083');
    expect(stack.style.transform).toBe('');
    fireEvent.keyUp(window, { key: 'Control' });
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale: 1.083 });
    refresh();
    expect(reader.dataset.zooming).toBeUndefined();
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('');
    expect(parseFloat(page.style.width)).toBeCloseTo(649.8);
    expect(cursorFraction().x).toBeCloseTo(before.x, 6);
    expect(cursorFraction().y).toBeCloseTo(before.y, 6);

    expect(fireEvent.wheel(page, { ...point, metaKey: true, deltaY: -120 })).toBe(false);
    expect(store.setPreferences).toHaveBeenCalledTimes(1);
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.103');
    fireEvent.blur(window);
    expect(store.setPreferences).toHaveBeenCalledTimes(2);
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale: 1.103 });
    refresh();
    expect(cursorFraction().x).toBeCloseTo(before.x, 6);
    expect(cursorFraction().y).toBeCloseTo(before.y, 6);
    expect(stack.style.transform).toBe('');

    const lastPoint = { clientX: point.clientX + 20, clientY: point.clientY + 10 };
    const beforeBatch = cursorFraction(lastPoint);
    act(() => {
      fireEvent.wheel(page, { ...lastPoint, ctrlKey: true, deltaY: -120 });
      fireEvent.wheel(page, { ...lastPoint, ctrlKey: true, deltaY: -120 });
    });
    expect(store.setPreferences).toHaveBeenCalledTimes(2);
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.143');
    fireEvent.keyUp(window, { key: 'Control' });
    refresh();
    expect(store.setPreferences).toHaveBeenCalledTimes(3);
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale: 1.143 });
    expect(stack.style.transform).toBe('');
    expect(cursorFraction(lastPoint).x).toBeCloseTo(beforeBatch.x, 6);
    expect(cursorFraction(lastPoint).y).toBeCloseTo(beforeBatch.y, 6);
  });

  it.each([2, 7])('uses the configured %i%% step for Firefox line-mode wheel zoom on a centered page', async (zoomStepPercent) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Firefox/130.0');
    const { reader, page, refresh, store } = openViewer();
    const stack = reader.querySelector<HTMLElement>('.page-stack')!;
    await act(async () => {});
    store.setPreferences({ zoomStepPercent });
    refresh();
    Object.defineProperty(reader, 'scrollWidth', { get: () => reader.clientWidth });
    const scrollTo = vi.fn(({ left = 0, top = 0 }: ScrollToOptions) => {
      reader.scrollLeft = left;
      reader.scrollTop = top;
    });
    Object.assign(reader, { scrollTo });
    vi.spyOn(page, 'getBoundingClientRect').mockImplementation(() => {
      const width = parseFloat(page.style.width);
      return new DOMRect((reader.clientWidth - width) / 2 - reader.scrollLeft,
        24 - reader.scrollTop, width, parseFloat(page.style.height));
    });

    const event = { clientX: 680, clientY: 300, ctrlKey: true, deltaMode: 1 };
    expect(fireEvent.wheel(page, { ...event, deltaY: -3 })).toBe(false);
    const scale = (100 + zoomStepPercent) / 100;
    expect(reader.dataset.zooming).toBe('true');
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe(String(scale));
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0 }));
    expect(reader.scrollLeft).toBe(0);
    expect(isAnyPaneScrolling()).toBe(false);
    expect(isAnyPaneZooming()).toBe(true);

    fireEvent.keyUp(window, { key: 'Control' });
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale });
    refresh();
    expect(reader.dataset.zooming).toBeUndefined();
    expect(parseFloat(page.style.width)).toBeCloseTo(600 * scale);
    expect(page.querySelector('.textLayer')).toHaveStyle(`--scale-factor: ${scale}`);
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0 }));
    expect(reader.scrollLeft).toBe(0);
    expect(page.getBoundingClientRect().left + parseFloat(page.style.width) / 2).toBe(reader.clientWidth / 2);
    expect(isAnyPaneZooming()).toBe(false);

    expect(fireEvent.wheel(page, { ...event, deltaY: 3 })).toBe(false);
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1');
    fireEvent.keyUp(window, { key: 'Control' });
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale: 1 });
  });

  it('clears wheel zoom activity and its timer when the viewer unmounts', async () => {
    vi.useFakeTimers();
    const { reader, store, unmount } = openViewer();
    const stack = reader.querySelector<HTMLElement>('.page-stack')!;
    await act(async () => {});
    fireEvent.wheel(reader, { ctrlKey: true, deltaY: -120 });
    expect(store.setPreferences).not.toHaveBeenCalled();
    expect(reader.dataset.zooming).toBe('true');
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.02');
    expect(isAnyPaneZooming()).toBe(true);
    unmount();
    expect(isAnyPaneZooming()).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(220));
    expect(store.setPreferences).not.toHaveBeenCalled();
  });

  it.each([null, 'ja-JP'])('uses the PDF measurement language (%s) without dropping stream chunks', async (lang) => {
    const chunks: unknown[] = [];
    textLayer.render.mockImplementationOnce(async (_, source) => {
      const reader = source.getReader();
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) chunks.push(chunk.value);
    });
    const { page, store, refresh } = openViewer(undefined, 1, lang);
    page.lang = 'zh-CN';
    await waitFor(() => expect(page.querySelector('.textLayer')).toHaveAttribute('lang', lang ?? ''));
    expect(chunks).toEqual([{ lang, items: ['first'] }, { lang: null, items: ['second'] }]);
    page.lang = 'en';
    store.setPreferences({ scale: 1.5 });
    refresh();
    expect(page.querySelector('.textLayer')).toHaveAttribute('lang', lang ?? '');
  });

  it('updates the same text layer after a zoom during and after its initial render', async () => {
    let finish!: () => void;
    textLayer.render.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const { page, refresh, store } = openViewer();
    await act(async () => {});
    const text = page.querySelector<HTMLElement>('.textLayer')!;
    const staging = textLayer.render.mock.calls[0][0];
    const span = staging.querySelector('span');
    expect(staging.isConnected).toBe(false);
    expect(text).toBeEmptyDOMElement();
    expect(text.style.getPropertyValue('--scale-factor')).toBe('1');

    store.setPreferences({ scale: 1.25 });
    refresh();
    expect(textLayer.update).not.toHaveBeenCalled();
    expect(text.style.getPropertyValue('--scale-factor')).toBe('1.25');
    expect(text).toHaveStyle({ width: '750px', height: '1000px' });
    await act(async () => finish());
    expect(span).toBeInTheDocument();
    expect(text.querySelector('span')).toBe(span);
    expect(text.style.getPropertyValue('--min-font-size')).toBe('1.25');
    expect(textLayer.update).toHaveBeenCalledExactlyOnceWith({ viewport: expect.objectContaining({ scale: 1.25 }) });
    expect(text.style.getPropertyValue('--scale-factor')).toBe('1.25');
    expect(text).toHaveStyle({ width: '750px', height: '1000px' });
    const end = text.querySelector('.end-of-content');
    expect(end).toBeInTheDocument();

    store.setPreferences({ scale: 1.5 });
    refresh();
    expect(textLayer.update).toHaveBeenCalledTimes(2);
    expect(textLayer.update).toHaveBeenLastCalledWith({ viewport: expect.objectContaining({ scale: 1.5 }) });
    expect(text.style.getPropertyValue('--scale-factor')).toBe('1.5');
    expect(text).toHaveStyle({ width: '900px', height: '1200px' });
    expect(text.querySelector('span')).toBe(span);
    expect(text.querySelector('.end-of-content')).toBe(end);
    expect(textLayer.render).toHaveBeenCalledOnce();
    expect(textLayer.cancel).not.toHaveBeenCalled();
  });

  it('pans with Space and the primary button or with the middle button', async () => {
    const { reader, page } = openViewer();
    await act(async () => {});
    reader.scrollLeft = 100;
    reader.scrollTop = 200;
    const capture = vi.fn();
    Object.assign(reader, { setPointerCapture: capture });

    expect(fireEvent.keyDown(reader, { code: 'Space', ctrlKey: true })).toBe(true);
    const input = document.createElement('input');
    reader.append(input);
    input.focus();
    expect(fireEvent.keyDown(document, { code: 'Space' })).toBe(true);
    expect(reader).not.toHaveAttribute('data-pan');
    input.remove();

    expect(fireEvent.keyDown(reader, { code: 'Space' })).toBe(false);
    expect(reader).toHaveAttribute('data-pan', 'grab');
    expect(fireEvent.pointerDown(page, { button: 0, pointerId: 1, clientX: 300, clientY: 350 })).toBe(false);
    expect(capture).toHaveBeenLastCalledWith(1);
    expect(reader).toHaveAttribute('data-pan', 'grabbing');
    fireEvent.pointerMove(document.body, { pointerId: 1, clientX: 260, clientY: 390 });
    expect([reader.scrollLeft, reader.scrollTop]).toEqual([140, 160]);
    fireEvent.pointerUp(document.body, { pointerId: 1 });
    expect(reader).toHaveAttribute('data-pan', 'grab');
    fireEvent.keyUp(document, { code: 'Space' });
    expect(reader).not.toHaveAttribute('data-pan');

    expect(fireEvent.mouseDown(page, { button: 1 })).toBe(false);
    expect(fireEvent.pointerDown(page, { button: 1, pointerId: 2, clientX: 300, clientY: 350 })).toBe(false);
    expect(reader).toHaveAttribute('data-pan', 'grabbing');
    fireEvent.pointerMove(document.body, { pointerId: 2, clientX: 310, clientY: 300 });
    expect([reader.scrollLeft, reader.scrollTop]).toEqual([130, 210]);
    fireEvent.blur(window);
    expect(reader).not.toHaveAttribute('data-pan');
    fireEvent.pointerMove(document.body, { pointerId: 2, clientX: 340, clientY: 290 });
    expect([reader.scrollLeft, reader.scrollTop]).toEqual([130, 210]);
  });

  it('retains a completed bitmap during rapid zoom and frees both canvases on unmount', async () => {
    vi.useFakeTimers();
    const draws: Array<{ finish: () => void; cancel: ReturnType<typeof vi.fn> }> = [];
    const renderPage = vi.fn(() => {
      let finish!: () => void;
      const promise = new Promise<void>((resolve) => { finish = resolve; });
      const cancel = vi.fn();
      draws.push({ finish, cancel });
      return { promise, cancel };
    });
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    const { page, refresh, store, unmount } = openViewer(renderPage);
    const canvas = page.querySelector('canvas')!;
    const preview = page.querySelector<HTMLCanvasElement>('.pdf-canvas-preview')!;
    await act(async () => {});
    await act(async () => draws[0].finish());
    expect(canvas).toHaveClass('pdf-canvas');
    expect(preview).toHaveAttribute('hidden');

    const zoom = (scale: number) => {
      store.setPreferences({ scale });
      refresh();
    };
    zoom(1.1);
    expect([canvas.width, canvas.height]).toEqual([1200, 1600]);
    expect([preview.width, preview.height]).toEqual([0, 0]);
    expect(preview).toHaveAttribute('hidden');
    await act(async () => vi.advanceTimersByTimeAsync(40));
    zoom(1.25);
    await act(async () => vi.advanceTimersByTimeAsync(40));
    expect(renderPage).toHaveBeenCalledTimes(1);
    expect([canvas.width, canvas.height]).toEqual([1200, 1600]);
    await act(async () => vi.advanceTimersByTimeAsync(20));
    expect(renderPage).toHaveBeenCalledTimes(2);
    expect([canvas.width, canvas.height]).toEqual([1200, 1600]);
    expect([preview.width, preview.height]).toEqual([1500, 2000]);
    expect(preview).toHaveAttribute('hidden');

    zoom(1.5);
    expect(draws[1].cancel).toHaveBeenCalledOnce();
    expect([preview.width, preview.height]).toEqual([0, 0]);
    await act(async () => draws[1].finish());
    expect(page.querySelector('canvas')).toBe(canvas);
    await act(async () => vi.advanceTimersByTimeAsync(60));
    await act(async () => draws[2].finish());
    expect(page.querySelector('canvas')).toBe(preview);
    expect(preview).toHaveClass('pdf-canvas');
    expect(preview).not.toHaveAttribute('hidden');
    expect([preview.width, preview.height]).toEqual([1800, 2400]);
    expect(canvas).toHaveClass('pdf-canvas-preview');
    expect(canvas).toHaveAttribute('hidden');
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
    expect(drawImage).not.toHaveBeenCalled();

    unmount();
    expect([canvas.width, canvas.height, preview.width, preview.height]).toEqual([0, 0, 0, 0]);
  });
});

describe('PDF page virtualization', () => {
  it('uses a separate cover row only when enabled in two-page view', async () => {
    const { reader, store, refresh } = openViewer(undefined, 5);
    await act(async () => {});
    const rows = () => Array.from(reader.querySelectorAll('.page-row'), (row) =>
      Array.from(row.querySelectorAll<HTMLElement>('[data-page-number]'), (page) => Number(page.dataset.pageNumber)));

    store.setPreferences({ viewMode: 'double' });
    refresh();
    expect(rows()).toEqual([[1, 2], [3, 4], [5]]);

    store.setPreferences({ doublePageCover: true });
    refresh();
    expect(rows()).toEqual([[1], [2, 3], [4, 5]]);

    store.setPreferences({ viewMode: 'single' });
    refresh();
    expect(rows()).toEqual([[1], [2], [3], [4], [5]]);
  });

  it('keeps exact mixed-size placeholders and retains offscreen canvases within the pool limit', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(350);
    const pages = Array.from({ length: 6 }, (_, index) => ({
      width: 600 + index * 10.5,
      height: 800 - index * 22.25,
      rotation: 0,
    }));
    const cancelTasks: Array<ReturnType<typeof vi.fn>> = [];
    const renderPage = vi.fn(() => {
      let reject!: (reason: Error) => void;
      const promise = new Promise<void>((_resolve, onReject) => { reject = onReject; });
      const cancel = vi.fn(() => reject(Object.assign(new Error('cancelled'), { name: 'RenderingCancelledException' })));
      cancelTasks.push(cancel);
      return { promise, cancel };
    });
    const doc = {
      getPage: async (number: number) => ({
        rotate: 0,
        streamTextContent: () => new ReadableStream(),
        getViewport: ({ scale, rotation }: { scale: number; rotation: number }) => {
          const { width, height } = pages[number - 1];
          const sideways = rotation % 180 === 90;
          return { width: (sideways ? height : width) * scale, height: (sideways ? width : height) * scale,
            rotation, scale, userUnit: 1 };
        },
        render: renderPage,
      }),
    };
    const opened: OpenDocument = {
      instance: 1, pdfDoc: doc as unknown as PDFDocumentProxy, rawBytes: new Uint8Array(),
      docMeta: { id: 'test', name: 'test.pdf', size: 10, lastPage: 1, numPages: 6, lastOpenedAt: 100 },
      pages, outline: [],
    };
    const store = {
      state: {
        preferences: { ...DEFAULT_PREFERENCES, fitMode: 'manual' } as ReaderPreferences,
        currentPage: 1, navigation: { sequence: 1, matchId: null }, searchMatches: [], activeMatchIndex: -1,
      },
      setEffectiveScale: vi.fn(),
      setVisiblePage: vi.fn(),
    };
    const { container, rerender, unmount } = render(viewerWithStore(opened, store));
    const slots = Array.from(container.querySelectorAll<HTMLElement>('[data-page-number]'));
    expect(slots).toHaveLength(6);
    expect(Observer.latest.options.rootMargin).toBe('800px 0px');
    expect(Observer.latest.observe).toHaveBeenCalledTimes(6);
    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(1));
    const firstCanvas = slots[0].querySelector('canvas')!;
    expect([firstCanvas.width, firstCanvas.height]).toEqual([1200, 1600]);
    expect(slots[4]).toHaveStyle({ width: '642px', height: '711px' });
    expect(slots[4].querySelector('canvas')).toBeNull();

    const reader = container.querySelector<HTMLElement>('.reader-scroll')!;
    reader.scrollTop = STAGE_INSET + pages.slice(0, 4).reduce((top, page) => top + page.height + PAGE_GAP, 0) + 160;
    fireEvent.wheel(reader);
    act(() => Observer.latest.emit([[slots[0], false], [slots[4], true]]));
    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(store.setVisiblePage).toHaveBeenCalledWith(5));
    expect(cancelTasks[0]).not.toHaveBeenCalled();
    expect(slots[0].querySelector('canvas')).toBe(firstCanvas);
    // A cold canvas can paint before scrolling settles and text visibility catches up.
    fireEvent(reader, new Event('scrollend'));
    expect(slots[0].querySelector('.textLayer')).toBeNull();
    expect(slots[0]).toHaveStyle({ width: '600px', height: '800px' });
    const fifthCanvas = slots[4].querySelector('canvas')!;
    expect([fifthCanvas.width, fifthCanvas.height]).toEqual([1284, 1422]);

    store.state.preferences = { ...store.state.preferences, rotation: 90, scale: 1.25 };
    rerender(viewerWithStore(opened, store));
    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(4));
    expect(cancelTasks[0]).toHaveBeenCalledOnce();
    expect(cancelTasks[1]).toHaveBeenCalledOnce();
    expect(slots[4]).toHaveStyle({ width: '888.75px', height: '802.5px' });
    expect(slots[4].querySelector('.textLayer')).toHaveAttribute('data-main-rotation', '90');
    expect([fifthCanvas.width, fifthCanvas.height]).toEqual([1778, 1605]);
    unmount();
    expect([firstCanvas.width, firstCanvas.height, fifthCanvas.width, fifthCanvas.height]).toEqual([0, 0, 0, 0]);
  });
});
