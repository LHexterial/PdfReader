// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfViewer } from '../src/components/viewer/PdfViewer';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import type { ReaderPreferences } from '../src/types';

const controller = vi.hoisted(() => ({ store: {} as unknown }));
vi.mock('../src/store/useReaderStore', () => ({ useReaderStore: () => controller.store }));
vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    constructor({ container, viewport }: { container: HTMLDivElement; viewport: { rotation: number } }) {
      container.dataset.mainRotation = String(viewport.rotation);
    }
    render() { return Promise.resolve(); }
    cancel() {}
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
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openViewer(renderPage = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })), numPages = 1) {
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
  controller.store = store;
  const documentProxy = {
    getPage: async () => ({
      rotate: 0,
      streamTextContent: () => new ReadableStream(),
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
  const view = render(<PdfViewer opened={opened} />);
  return {
    reader: view.container.querySelector<HTMLElement>('.reader-scroll')!,
    page: view.container.querySelector<HTMLElement>('.pdf-page')!,
    refresh: () => view.rerender(<PdfViewer opened={opened} />),
    store,
  };
}

describe('Desktop PDF interactions', () => {
  it('anchors fine Ctrl-wheel and discrete Meta-wheel zoom at the cursor', async () => {
    const { reader, page, refresh, store } = openViewer();
    await act(async () => {});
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
    const cursorFraction = () => {
      const { left, top, width, height } = page.getBoundingClientRect();
      return { x: (point.clientX - left) / width, y: (point.clientY - top) / height };
    };
    const before = cursorFraction();
    expect(fireEvent.wheel(page, { ...point, deltaY: 80 })).toBe(true);
    expect(fireEvent.wheel(page, { ...point, ctrlKey: true, deltaY: 0 })).toBe(false);
    expect(store.setPreferences).not.toHaveBeenCalled();

    expect(fireEvent.wheel(page, { ...point, ctrlKey: true, deltaY: -10 })).toBe(false);
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale: 1.083 });
    refresh();
    expect(cursorFraction().x).toBeCloseTo(before.x, 6);
    expect(cursorFraction().y).toBeCloseTo(before.y, 6);

    expect(fireEvent.wheel(page, { ...point, metaKey: true, deltaY: -120 })).toBe(false);
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale: 1.1 });
    refresh();
    expect(cursorFraction().x).toBeCloseTo(before.x, 6);
    expect(cursorFraction().y).toBeCloseTo(before.y, 6);

    fireEvent.wheel(page, { ...point, ctrlKey: true, deltaY: -120 });
    fireEvent.wheel(page, { ...point, ctrlKey: true, deltaY: -120 });
    expect(store.setPreferences).toHaveBeenLastCalledWith({ fitMode: 'manual', scale: 1.5 });
    refresh();
    expect(cursorFraction().x).toBeCloseTo(before.x, 6);
    expect(cursorFraction().y).toBeCloseTo(before.y, 6);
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

  it('retains a completed bitmap during rapid zoom and frees both canvases on deactivation', async () => {
    vi.useFakeTimers();
    const draws: Array<{ finish: () => void; cancel: ReturnType<typeof vi.fn> }> = [];
    const renderPage = vi.fn(() => {
      let finish!: () => void;
      const promise = new Promise<void>((resolve) => { finish = resolve; });
      const cancel = vi.fn();
      draws.push({ finish, cancel });
      return { promise, cancel };
    });
    const drawImage = vi.fn((source: HTMLCanvasElement) => {
      expect([source.width, source.height]).toEqual([1200, 1600]);
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    const { page, refresh, store } = openViewer(renderPage);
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
    expect([preview.width, preview.height]).toEqual([1200, 1600]);
    expect(drawImage).toHaveBeenCalledWith(canvas, 0, 0);
    expect(canvas).toHaveAttribute('data-rendering', 'true');
    expect(preview).not.toHaveAttribute('hidden');
    await act(async () => vi.advanceTimersByTimeAsync(40));
    zoom(1.25);
    await act(async () => vi.advanceTimersByTimeAsync(40));
    expect(renderPage).toHaveBeenCalledTimes(1);
    expect([canvas.width, canvas.height]).toEqual([1200, 1600]);
    await act(async () => vi.advanceTimersByTimeAsync(20));
    expect(renderPage).toHaveBeenCalledTimes(2);
    expect([canvas.width, canvas.height]).toEqual([1500, 2000]);
    expect(preview).not.toHaveAttribute('hidden');

    zoom(1.5);
    expect(draws[1].cancel).toHaveBeenCalledOnce();
    expect([canvas.width, canvas.height]).toEqual([1500, 2000]);
    await act(async () => draws[1].finish());
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(canvas).toHaveAttribute('data-rendering', 'true');
    await act(async () => vi.advanceTimersByTimeAsync(60));
    await act(async () => draws[2].finish());
    expect([canvas.width, canvas.height]).toEqual([1800, 2400]);
    expect(canvas).not.toHaveAttribute('data-rendering');
    expect(preview).toHaveAttribute('hidden');
    expect([preview.width, preview.height]).toEqual([0, 0]);

    act(() => Observer.latest.emit([[page, false]]));
    expect(page.querySelector('canvas')).toBeNull();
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

  it('keeps exact mixed-size placeholders and frees cancelled offscreen Canvas buffers', async () => {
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
    controller.store = store;

    const { container, rerender } = render(<PdfViewer opened={opened} />);
    const slots = Array.from(container.querySelectorAll<HTMLElement>('[data-page-number]'));
    expect(slots).toHaveLength(6);
    expect(Observer.latest.options.rootMargin).toBe('800px 0px');
    expect(Observer.latest.observe).toHaveBeenCalledTimes(6);
    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(1));
    const firstCanvas = slots[0].querySelector('canvas')!;
    expect([firstCanvas.width, firstCanvas.height]).toEqual([1200, 1600]);
    expect(slots[4]).toHaveStyle({ width: '642px', height: '711px' });
    expect(slots[4].querySelector('canvas')).toBeNull();

    vi.spyOn(slots[4], 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 40, 642, 711));
    fireEvent.wheel(container.querySelector('.reader-scroll')!);
    act(() => Observer.latest.emit([[slots[0], false], [slots[4], true]]));
    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(store.setVisiblePage).toHaveBeenCalledWith(5));
    expect(cancelTasks[0]).toHaveBeenCalledOnce();
    expect([firstCanvas.width, firstCanvas.height]).toEqual([0, 0]);
    expect(slots[0]).toHaveStyle({ width: '600px', height: '800px' });
    const fifthCanvas = slots[4].querySelector('canvas')!;
    expect([fifthCanvas.width, fifthCanvas.height]).toEqual([1284, 1422]);

    store.state.preferences = { ...store.state.preferences, rotation: 90, scale: 1.25 };
    rerender(<PdfViewer opened={opened} />);
    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(3));
    expect(cancelTasks[1]).toHaveBeenCalledOnce();
    expect(slots[4]).toHaveStyle({ width: '888.75px', height: '802.5px' });
    expect(slots[4].querySelector('.textLayer')).toHaveAttribute('data-main-rotation', '90');
    expect([fifthCanvas.width, fifthCanvas.height]).toEqual([1778, 1605]);
  });
});
