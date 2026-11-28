// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfViewer } from '../src/components/viewer/PdfViewer';
import { isCancelled } from '../src/core/pdf/render';
import { PdfRenderScheduler } from '../src/core/pdf/renderScheduler';
import { PAGE_GAP, STAGE_INSET } from '../src/core/pdf/zoom';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import { findLeaf, listLeaves } from '../src/store/windowTree';

const pdf = vi.hoisted(() => ({
  count: 6,
  mixed: false,
  render: vi.fn<(_page: number) => { promise: Promise<void>; cancel: () => void }>(),
  cancelText: vi.fn(),
}));

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    constructor(private readonly options: { container: HTMLDivElement }) {}
    async render() {
      this.options.container.append(document.createElement('span'));
    }
    cancel() { pdf.cancelText(); }
  },
}));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: pdf.count,
      getOutline: async () => null,
      getPage: async (number: number) => ({
        rotate: 0,
        streamTextContent: () => new ReadableStream(),
        getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => {
          const [width, height] = pdf.mixed && number % 2 === 0 ? [300, 900] : [600, 800];
          const sideways = rotation % 180 !== 0;
          return { rotation, scale, userUnit: 1, width: (sideways ? height : width) * scale,
            height: (sideways ? width : height) * scale };
        },
        getAnnotations: async () => [{ subtype: 'Link', rect: [10, 10, 20, 20], url: 'https://example.org/' }],
        render: () => pdf.render(number),
      }),
    }),
    destroy: async () => {},
  }),
}));

function pendingRender() {
  let finish!: () => void;
  const promise = new Promise<void>((resolve) => { finish = resolve; });
  return { finish, promise, cancel: vi.fn() };
}

describe('PDF render scheduler', () => {
  it('starts two jobs immediately and dequeues by current priority with FIFO ties', async () => {
    const scheduler = new PdfRenderScheduler();
    const started: string[] = [];
    let visible = 'first preload';
    function schedule(name: string) {
      const work = pendingRender();
      const handle = scheduler.schedule({
        getPriority: () => name === visible ? 0 : 1,
        run: () => { started.push(name); return work.promise; },
      });
      return { ...handle, finish: work.finish };
    }
    const first = schedule('first');
    const second = schedule('second');
    const preload = schedule('first preload');
    const nextPreload = schedule('second preload');
    const distant = schedule('distant');
    expect(started).toEqual(['first', 'second']);

    visible = 'distant';
    first.finish();
    await first.promise;
    expect(started).toEqual(['first', 'second', 'distant']);

    second.finish();
    await second.promise;
    expect(started.at(-1)).toBe('first preload');
    distant.finish();
    await distant.promise;
    expect(started.at(-1)).toBe('second preload');
    preload.finish();
    nextPreload.finish();
    await Promise.all([preload.promise, nextPreload.promise]);
  });

  it('removes queued jobs and frees a running slot even if abort never settles the work', async () => {
    const scheduler = new PdfRenderScheduler(1);
    const old = pendingRender();
    const running = scheduler.schedule({
      getPriority: () => 0,
      run: (signal) => {
        signal.addEventListener('abort', old.cancel);
        return old.promise;
      },
    });
    const queuedRun = vi.fn(async () => {});
    const queued = scheduler.schedule({ getPriority: () => 0, run: queuedRun });
    const next = pendingRender();
    const nextRun = vi.fn(() => next.promise);
    const replacement = scheduler.schedule({ getPriority: () => 1, run: nextRun });
    const lastRun = vi.fn(async () => {});
    const last = scheduler.schedule({ getPriority: () => 2, run: lastRun });
    const queuedError = queued.promise.catch((error: unknown) => error);
    const runningError = running.promise.catch((error: unknown) => error);

    queued.cancel();
    expect(isCancelled(await queuedError)).toBe(true);
    expect(queuedRun).not.toHaveBeenCalled();
    expect(nextRun).not.toHaveBeenCalled();
    running.cancel();
    running.cancel();
    expect(old.cancel).toHaveBeenCalledOnce();
    expect(nextRun).toHaveBeenCalledOnce();
    expect(isCancelled(await runningError)).toBe(true);

    old.finish();
    await old.promise;
    expect(lastRun).not.toHaveBeenCalled();
    next.finish();
    await Promise.all([replacement.promise, last.promise]);
    expect(lastRun).toHaveBeenCalledOnce();
  });
});

class Observer implements IntersectionObserver {
  static latest: Observer;
  readonly root = null;
  readonly rootMargin = '0px';
  readonly scrollMargin = '0px';
  readonly thresholds = [0];
  constructor(private readonly callback: IntersectionObserverCallback) { Observer.latest = this; }
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords(): IntersectionObserverEntry[] { return []; }
  activate(...targets: HTMLElement[]) {
    const entries = targets.map((target): IntersectionObserverEntry => {
      const bounds = target.getBoundingClientRect();
      return {
        target, boundingClientRect: bounds, intersectionRect: bounds, intersectionRatio: 1,
        isIntersecting: true, rootBounds: null, time: performance.now(),
      };
    });
    this.callback(entries, this);
  }
}

const scrollTo = vi.fn<(options: ScrollToOptions) => void>();

function setupReader(showViewer = true) {
  let reader!: ReturnType<typeof useReaderStore>;
  function Harness() {
    reader = useReaderStore();
    const opened = reader.state.opened;
    return showViewer && opened ? <PdfViewer key={opened.instance} opened={opened} /> : null;
  }
  const view = render(<ReaderProvider><Harness /></ReaderProvider>);
  return {
    ...view, store: () => reader,
    scroll: () => view.container.querySelector<HTMLElement>('.reader-scroll')!,
    page: (number: number) => view.container.querySelector<HTMLElement>(`[data-page-number="${number}"]`)!,
    async open(byte = 1) {
      const bytes = new Uint8Array([byte]);
      const file = new File([bytes], `Document ${byte}.pdf`, { type: 'application/pdf' });
      Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
      await act(async () => reader.openFiles([file]));
      expect(reader.state.opened).toBeTruthy();
      return reader.state.opened!.docMeta.id;
    },
  };
}

function advance(ms: number) {
  return act(async () => vi.advanceTimersByTimeAsync(ms));
}

function mockReaderTimers() {
  // Keep setImmediate real so fake IndexedDB can complete its transactions.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
}

function mockScrollGeometry() {
  let width = 500;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  scrollTo.mockImplementation(function (this: HTMLElement, { left, top }) {
    if (left !== undefined) this.scrollLeft = Math.max(left, 0);
    if (top !== undefined) this.scrollTop = Math.max(top, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const root = this.closest<HTMLElement>('.reader-scroll');
    if (!root || !this.dataset.pageNumber) return new DOMRect();
    const pageWidth = parseFloat(this.style.width);
    const pageHeight = parseFloat(this.style.height);
    const left = Math.max(STAGE_INSET, (root.clientWidth - pageWidth) / 2) - root.scrollLeft;
    const top = STAGE_INSET + (Number(this.dataset.pageNumber) - 1) * (pageHeight + PAGE_GAP) - root.scrollTop;
    return new DOMRect(left, top, pageWidth, pageHeight);
  });
  return (nextWidth: number) => { width = nextWidth; };
}

describe('reader rendering and scrolling', () => {
  beforeEach(async () => {
    pdf.count = 6;
    pdf.mixed = false;
    pdf.cancelText.mockClear();
    pdf.render.mockReset().mockImplementation(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
    scrollTo.mockReset();
    vi.stubGlobal('IntersectionObserver', Observer);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo });
    const db = await getDatabase();
    await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
    vi.spyOn(readerStorage, 'readPreferences').mockResolvedValue({ ...DEFAULT_PREFERENCES, fitMode: 'manual' });
    vi.spyOn(readerStorage, 'updateProgress').mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('turns adjacent pages instantly and scrolls explicit jumps and history smoothly', async () => {
    const reader = setupReader();
    await reader.open();
    scrollTo.mockClear();
    act(() => reader.store().goToPage(2, undefined, undefined, true));
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'instant' }));
    act(() => reader.store().goToPage(5));
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }));
    act(() => reader.store().goBack());
    expect(reader.store().state.currentPage).toBe(2);
    expect(scrollTo.mock.calls.map(([options]) => options.behavior)).toEqual(['instant', 'smooth', 'smooth']);
  });

  it('saves both pixel offsets before the next animation frame and restores each buffer on return', async () => {
    mockReaderTimers();
    mockScrollGeometry();
    const reader = setupReader();
    const first = await reader.open();
    const second = await reader.open(2);
    const firstTab = `tab-${first}`;
    const secondTab = `tab-${second}`;

    await act(async () => reader.store().switchTab(firstTab));
    fireEvent(reader.scroll(), new Event('scrollend'));
    reader.scroll().scrollTop = 1093.25;
    reader.scroll().scrollLeft = 68.5;
    fireEvent.scroll(reader.scroll());
    expect(reader.store().state.currentPage).toBe(1);

    await act(async () => reader.store().switchTab(secondTab));
    expect(reader.store().state.tabs.find(({ tabId }) => tabId === firstTab)?.viewport).toMatchObject({
      page: 2, scrollTop: 1093.25, scrollLeft: 68.5,
    });
    fireEvent(reader.scroll(), new Event('scrollend'));
    reader.scroll().scrollTop = 260.75;
    reader.scroll().scrollLeft = 42.125;
    fireEvent.scroll(reader.scroll());

    scrollTo.mockClear();
    await act(async () => reader.store().switchTab(firstTab));
    expect(scrollTo.mock.calls).toEqual([[{ top: 1093.25, left: 68.5, behavior: 'instant' }]]);
    expect(reader.store().state.currentPage).toBe(2);
    await act(async () => reader.store().switchTab(secondTab));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 260.75, left: 42.125, behavior: 'instant' });
  });

  it('restores both page fractions after resizing and still honors explicit open targets', async () => {
    mockReaderTimers();
    const resize = mockScrollGeometry();
    const reader = setupReader();
    const id = await reader.open();
    const tabId = `tab-${id}`;
    fireEvent(reader.scroll(), new Event('scrollend'));
    reader.scroll().scrollTop = 1093.25;
    reader.scroll().scrollLeft = 68.5;
    fireEvent.scroll(reader.scroll());
    await reader.open(2);
    const saved = reader.store().state.tabs.find((tab) => tab.tabId === tabId)?.viewport;
    expect(saved).toMatchObject({ page: 2, y: (1093.25 - 820) / 800, x: (68.5 + 250 - STAGE_INSET) / 600 });

    resize(550);
    scrollTo.mockClear();
    await act(async () => reader.store().switchTab(tabId));
    expect(scrollTo.mock.calls).toEqual([[{ left: 43.5, top: 1093.25, behavior: 'instant' }]]);
    expect(reader.store().state.currentPage).toBe(2);

    const recent = reader.store().state.opened!.docMeta;
    await act(async () => reader.store().openRecent(recent, { page: 3 }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2 * (800 + PAGE_GAP), left: 49, behavior: 'smooth' });
    expect(reader.store().state.navigation.restoreViewport).toBe(false);
  });

  it('snapshots split views independently and restores page fractions when a pane changes scale', async () => {
    mockReaderTimers();
    mockScrollGeometry();
    const reader = setupReader();
    await reader.open();
    const firstWindow = reader.store().state.activeWindowId!;
    const tabId = reader.store().state.activeTabId!;
    const original = reader.store();
    const anchor = { page: 2, y: 0.4, x: 0.5, scrollTop: 1140, scrollLeft: 74 };
    act(() => original.reportViewport(firstWindow, tabId, anchor));
    expect(reader.store()).toBe(original);

    act(() => reader.store().splitWindow('vertical'));
    const secondWindow = reader.store().state.activeWindowId!;
    expect(secondWindow).not.toBe(firstWindow);
    expect(listLeaves(reader.store().state.windowTree).map(({ viewport }) => viewport)).toEqual([anchor, anchor]);

    await reader.open(2);
    act(() => reader.store().setWindowPreferences(firstWindow, { scale: 1.5 }));
    scrollTo.mockClear();
    act(() => reader.store().focusWindow(firstWindow));
    expect(reader.store().state).toMatchObject({
      activeWindowId: firstWindow, activeTabId: tabId, currentPage: 2, effectiveScale: 1.5,
      preferences: { scale: 1.5, fitMode: 'manual' },
    });
    expect(scrollTo.mock.calls).toEqual([[{ left: 224, top: 1700, behavior: 'instant' }]]);
    expect(findLeaf(reader.store().state.windowTree, secondWindow)?.effectiveScale).toBe(1);
  });

  it('snapshots desk departures and resumes the same viewer at the saved offsets', async () => {
    mockReaderTimers();
    mockScrollGeometry();
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    fireEvent(scroll, new Event('scrollend'));
    scroll.scrollTop = 368.25;
    scroll.scrollLeft = 54.125;
    fireEvent.scroll(scroll);

    act(() => reader.store().openDesk());
    const { activeWindowId, windowTree, tabs } = reader.store().state;
    expect(findLeaf(windowTree, activeWindowId!)?.viewport).toMatchObject({
      page: 1, scrollTop: 368.25, scrollLeft: 54.125,
    });
    expect(tabs[0].viewport).toEqual(findLeaf(windowTree, activeWindowId!)?.viewport);

    scroll.scrollTop = 0;
    scroll.scrollLeft = 0;
    scrollTo.mockClear();
    act(() => reader.store().closeDesk());
    expect(reader.scroll()).toBe(scroll);
    expect(scrollTo.mock.calls).toEqual([[{ top: 368.25, left: 54.125, behavior: 'instant' }]]);
  });

  it('keeps every displayed tab in the runtime budget and hydrates an inactive visible tab without focusing it', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 760px)', addEventListener() {}, removeEventListener() {},
    }));
    const reader = setupReader(false);
    const first = await reader.open();
    const firstWindow = reader.store().state.activeWindowId!;
    act(() => reader.store().splitWindow('vertical'));
    const second = await reader.open(2);
    const runtime = (id: string) => reader.store().state.tabs.find(({ documentId }) => id === documentId)?.runtime;
    expect(runtime(first)).toBeTruthy();
    expect(runtime(second)).toBeTruthy();

    const third = await reader.open(3);
    expect(runtime(first)).toBeTruthy();
    expect(runtime(second)).toBeNull();
    const activeWindow = reader.store().state.activeWindowId;
    act(() => reader.store().closeTab(`tab-${first}`));
    expect(findLeaf(reader.store().state.windowTree, firstWindow)?.tabId).toBe(`tab-${second}`);
    await act(async () => {
      const load = reader.store().hydrateTab(`tab-${second}`);
      expect(reader.store().hydrateTab(`tab-${second}`)).toBe(load);
      expect(await load).toBe(true);
    });
    expect(reader.store().state.activeWindowId).toBe(activeWindow);
    expect(reader.store().state.opened?.docMeta.id).toBe(third);
    expect(runtime(second)).toBeTruthy();
    act(() => reader.store().closeWindow(firstWindow));
    expect(runtime(second)).toBeNull();
  });

  it('defers new text and links until scrolling settles or the reader receives a pointer press', async () => {
    mockReaderTimers();
    const reader = setupReader();
    await reader.open();
    const [first, second, third] = [reader.page(1), reader.page(2), reader.page(3)];
    const firstText = first.querySelector('.textLayer span');
    const firstLink = first.querySelector('.pdf-link-hotspot');
    expect(firstText).toBeTruthy();
    expect(firstLink).toBeTruthy();

    fireEvent(reader.scroll(), new Event('scrollend'));
    reader.scroll().scrollTop = 300;
    fireEvent.scroll(reader.scroll());
    await act(async () => Observer.latest.activate(second));
    expect(second.querySelector('.pdf-canvas')).toBeTruthy();
    expect(second.querySelector('.textLayer')).toBeNull();
    expect(second.querySelector('.pdf-link-hotspot')).toBeNull();
    expect(first.querySelector('.textLayer span')).toBe(firstText);
    expect(first.querySelector('.pdf-link-hotspot')).toBe(firstLink);

    await advance(79);
    expect(second.querySelector('.textLayer')).toBeNull();
    await advance(1);
    const secondText = second.querySelector('.textLayer span');
    const secondLink = second.querySelector('.pdf-link-hotspot');
    expect(secondText).toBeTruthy();
    expect(secondLink).toBeTruthy();

    reader.scroll().scrollTop = 1250;
    fireEvent.scroll(reader.scroll());
    await act(async () => Observer.latest.activate(third));
    expect(third.querySelector('.textLayer')).toBeNull();
    expect(second.querySelector('.textLayer span')).toBe(secondText);
    expect(second.querySelector('.pdf-link-hotspot')).toBe(secondLink);
    expect(pdf.cancelText).not.toHaveBeenCalled();

    await act(async () => { fireEvent.pointerDown(third, { button: 0 }); });
    expect(third.querySelector('.textLayer span')).toBeTruthy();
    expect(third.querySelector('.pdf-link-hotspot')).toBeTruthy();
  });

  it('reprioritizes queued raster jobs for a newly visible page before the tracking frame', async () => {
    mockReaderTimers();
    const first = pendingRender();
    const second = pendingRender();
    pdf.render.mockImplementation((page) => page === 1 ? first
      : page === 2 ? second : { promise: Promise.resolve(), cancel: vi.fn() });
    const reader = setupReader();
    await reader.open();
    await act(async () => Observer.latest.activate(reader.page(2), reader.page(3), reader.page(4), reader.page(5)));
    expect(pdf.render.mock.calls.map(([page]) => page)).toEqual([1, 2]);

    reader.scroll().scrollTop = STAGE_INSET + 4 * (800 + PAGE_GAP);
    fireEvent.scroll(reader.scroll());
    await act(async () => first.finish());
    expect(reader.store().state.currentPage).toBe(1);
    expect(pdf.render.mock.calls.map(([page]) => page)).toEqual([1, 2, 5, 3, 4]);
    await act(async () => second.finish());
  });

  it('tracks a distant mixed-size rotated spread without reading bounding rectangles', async () => {
    mockReaderTimers();
    pdf.count = 160;
    pdf.mixed = true;
    const reader = setupReader();
    await reader.open();
    act(() => reader.store().setPreferences({ viewMode: 'double', doublePageCover: true, rotation: 90 }));
    fireEvent(reader.scroll(), new Event('scrollend'));
    const readBounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');

    reader.scroll().scrollTop = STAGE_INSET + 50 * (600 + PAGE_GAP);
    reader.scroll().scrollLeft = 600;
    fireEvent.scroll(reader.scroll());
    await advance(32);
    expect(reader.store().state.currentPage).toBe(101);

    reader.scroll().scrollLeft = 0;
    fireEvent.scroll(reader.scroll());
    await advance(32);
    expect(reader.store().state.currentPage).toBe(100);
    expect(readBounds).not.toHaveBeenCalled();
  });

  it('drops the blocking wheel listener during a burst and restores it for pinch, modifiers, and idle', async () => {
    mockReaderTimers();
    const add = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const remove = vi.spyOn(EventTarget.prototype, 'removeEventListener');
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    const zoom = add.mock.calls.find(([type, , options], index) => add.mock.contexts[index] === scroll
      && type === 'wheel' && typeof options === 'object' && options.passive === false)?.[1];
    expect(zoom).toBeDefined();
    const attached = () => add.mock.calls.filter(([type, listener]) => type === 'wheel' && listener === zoom).length;
    const detached = () => remove.mock.calls.filter(([type, listener]) => type === 'wheel' && listener === zoom).length;

    fireEvent.wheel(scroll, { deltaY: 80 });
    expect(detached()).toBe(0);
    fireEvent.wheel(scroll, { deltaY: 80 });
    expect(detached()).toBe(1);
    expect(fireEvent.wheel(scroll, { ctrlKey: true, deltaY: -10 })).toBe(false);
    expect(reader.store().state.preferences.scale).toBeCloseTo(1.083);
    expect(attached()).toBe(2);

    fireEvent.wheel(scroll, { deltaY: 80 });
    fireEvent.scroll(scroll);
    expect(detached()).toBe(2);
    fireEvent.keyDown(window, { key: 'Meta' });
    expect(attached()).toBe(3);
    expect(fireEvent.wheel(scroll, { metaKey: true, deltaY: -120 })).toBe(false);
    fireEvent.keyUp(window, { key: 'Meta' });

    fireEvent.wheel(scroll, { deltaY: 80 });
    fireEvent.scroll(scroll);
    await advance(179);
    expect(attached()).toBe(3);
    await advance(1);
    expect(attached()).toBe(4);

    fireEvent.wheel(scroll, { deltaY: 80 });
    fireEvent.scroll(scroll);
    fireEvent(scroll, new Event('scrollend'));
    expect(attached()).toBe(5);
  });

  it('coalesces rapid progress into one write 400ms after the latest page or scale change', async () => {
    mockReaderTimers();
    const reader = setupReader(false);
    const id = await reader.open();
    act(() => reader.store().setVisiblePage(2));
    await advance(200);
    act(() => reader.store().setVisiblePage(3));
    await advance(200);
    act(() => reader.store().setEffectiveScale(1.5));
    await advance(399);
    expect(readerStorage.updateProgress).not.toHaveBeenCalled();
    expect(reader.store().recents[0].lastPage).toBe(1);
    await advance(1);
    expect(readerStorage.updateProgress).toHaveBeenCalledExactlyOnceWith(id, 3, 1.5, Date.now());
    expect(reader.store().recents[0]).toMatchObject({ lastPage: 3, scale: 1.5 });
  });

  it('flushes pending progress on a tab switch, hiding the page, closing, and unmount', async () => {
    mockReaderTimers();
    const reader = setupReader(false);
    const first = await reader.open();
    const second = await reader.open(2);
    await act(async () => reader.store().flushProgress());
    vi.mocked(readerStorage.updateProgress).mockClear();

    act(() => reader.store().setVisiblePage(4));
    await act(async () => reader.store().switchTab(`tab-${first}`));
    expect(readerStorage.updateProgress).toHaveBeenLastCalledWith(second, 4, 1, Date.now());
    expect(reader.store().recents.find(({ id }) => id === second)?.lastPage).toBe(4);

    act(() => reader.store().setVisiblePage(5));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    await act(async () => { fireEvent(document, new Event('visibilitychange')); });
    expect(readerStorage.updateProgress).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue('hidden');
    await act(async () => { fireEvent(document, new Event('visibilitychange')); });
    expect(readerStorage.updateProgress).toHaveBeenLastCalledWith(first, 5, 1, Date.now());

    act(() => reader.store().setVisiblePage(6));
    await act(async () => reader.store().closeDocument());
    expect(readerStorage.updateProgress).toHaveBeenLastCalledWith(first, 6, 1, Date.now());
    expect(reader.store().state.currentPage).toBe(4);

    act(() => reader.store().setVisiblePage(3));
    await act(async () => { fireEvent(window, new Event('pagehide')); });
    expect(readerStorage.updateProgress).toHaveBeenLastCalledWith(second, 3, 1, Date.now());

    act(() => reader.store().setVisiblePage(2));
    await act(async () => reader.unmount());
    expect(readerStorage.updateProgress).toHaveBeenLastCalledWith(second, 2, 1, Date.now());
    await advance(400);
    expect(readerStorage.updateProgress).toHaveBeenCalledTimes(5);
  });
});
