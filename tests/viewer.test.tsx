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
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('PDF page virtualization', () => {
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
