// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as annotationPanels from '../src/components/annotations/AnnotationsPanel';
import * as annotationTools from '../src/components/annotations/AnnotationTools';
import * as controls from '../src/components/layout/controls';
import { LeftSidebar } from '../src/components/layout/LeftSidebar';
import { RightInspector } from '../src/components/layout/RightInspector';
import { TopBar } from '../src/components/layout/TopBar';
import * as translatePanels from '../src/components/translation/TranslatePanel';
import * as vocabPanels from '../src/components/vocab/VocabPanel';
import { canvasKeepAliveLimit, PdfViewer, SCROLL_IDLE_MS } from '../src/components/viewer/PdfViewer';
import { SplitWorkspace } from '../src/components/viewer/SplitWorkspace';
import {
  isAnyPaneScrolling, isAnyPaneZooming, isSplitResizing, resetScrollActivity, setSplitResizing, subscribeSplitResizing,
} from '../src/components/viewer/scrollActivity';
import * as pageWarmup from '../src/components/viewer/usePageWarmup';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { isCancelled } from '../src/core/pdf/render';
import { PdfRenderScheduler } from '../src/core/pdf/renderScheduler';
import { PAGE_GAP, STAGE_INSET } from '../src/core/pdf/zoom';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { ReaderProvider, useReaderActions, useReaderStore } from '../src/store/useReaderStore';
import { TranslationProvider } from '../src/store/useTranslationStore';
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
    this.emit(targets.map((target) => [target, true]));
  }
  emit(changes: [HTMLElement, boolean][]) {
    const entries = changes.map(([target, isIntersecting]): IntersectionObserverEntry => {
      const bounds = target.getBoundingClientRect();
      return {
        target, boundingClientRect: bounds, intersectionRect: isIntersecting ? bounds : new DOMRect(),
        intersectionRatio: Number(isIntersecting), isIntersecting, rootBounds: null, time: performance.now(),
      };
    });
    this.callback(entries, this);
  }
}

const scrollTo = vi.fn<(options: ScrollToOptions) => void>();

function setupReader(viewer: 'single' | 'split' | 'none' = 'single', chrome = false) {
  let reader!: ReturnType<typeof useReaderStore>;
  let actions!: ReturnType<typeof useReaderActions>;
  function Harness() {
    reader = useReaderStore();
    actions = useReaderActions();
    const opened = reader.state.opened;
    if (viewer === 'split') return <SplitWorkspace />;
    return viewer === 'single' && opened ? <>
      {chrome && <TopBar />}
      {chrome && <LeftSidebar opened={opened} />}
      <PdfViewer key={opened.instance} opened={opened} />
      {chrome && <RightInspector opened={opened} />}
    </> : null;
  }
  const view = render(<ReaderProvider>{chrome ? <TranslationProvider><Harness /></TranslationProvider> : <Harness />}</ReaderProvider>);
  return {
    ...view, store: () => reader, actions: () => actions,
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
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date', 'performance'] });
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
    resetScrollActivity();
    pageRenderCache.clearAll();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([true, false])('isolates viewer renders from other panes and recents (same document: %s)', async (sameDocument) => {
    // PdfViewer calls this hook on every render, including renders from its own subscriptions.
    const renderViewer = vi.spyOn(pageWarmup, 'usePageWarmup');
    const reader = setupReader('split');
    const firstDocument = await reader.open();
    act(() => reader.store().splitWindow('vertical'));
    const activeDocument = sameDocument ? firstDocument : await reader.open(2);
    const panes = await within(reader.container).findAllByRole('main', { name: 'PDF pages' });
    expect(panes).toHaveLength(2);
    const { activeWindowId, windowTree } = reader.store().state;
    const otherWindow = panes.find((pane) => pane.dataset.windowId !== activeWindowId)!.dataset.windowId!;
    const activeLeaf = findLeaf(windowTree, activeWindowId!)!;
    const otherLeaf = findLeaf(windowTree, otherWindow)!;
    expect(activeLeaf.tabId === otherLeaf.tabId).toBe(sameDocument);

    renderViewer.mockClear();
    act(() => reader.store().setWindowVisiblePage(activeWindowId!, 2));
    expect(findLeaf(reader.store().state.windowTree, otherWindow)?.currentPage).toBe(1);
    expect(renderViewer.mock.calls.map(([options]) => options.currentPage)).toEqual([2]);

    const recentPage = () => reader.store().recents.find(({ id }) => id === activeDocument)?.lastPage;
    expect(recentPage()).toBe(1);
    renderViewer.mockClear();
    await act(async () => reader.store().flushProgress());
    expect(recentPage()).toBe(2);
    expect(renderViewer).not.toHaveBeenCalled();
  });

  it('keeps the active window on wheel and focuses an inactive pane on pointerdown or click', async () => {
    const reader = setupReader('split');
    await reader.open();
    act(() => reader.store().splitWindow('vertical'));
    const [first, second] = await within(reader.container).findAllByRole('main', { name: 'PDF pages' });
    const activeWindow = () => reader.store().state.activeWindowId;
    expect(activeWindow()).toBe(second.dataset.windowId);

    expect(fireEvent.wheel(first, { deltaY: 80 })).toBe(true);
    expect(activeWindow()).toBe(second.dataset.windowId);
    fireEvent.pointerDown(first, { button: 0, pointerId: 1 });
    expect(activeWindow()).toBe(first.dataset.windowId);
    fireEvent.click(second);
    expect(activeWindow()).toBe(second.dataset.windowId);
  });

  it('updates divider geometry live and commits the split ratio only on pointerup', async () => {
    const reader = setupReader('split');
    const resizeSplit = vi.spyOn(reader.actions(), 'resizeSplit');
    await reader.open();
    act(() => reader.store().splitWindow('vertical'));
    const divider = within(reader.container).getByRole('separator', { name: 'Resize split' });
    const split = divider.parentElement!;
    const children = Array.from(split.querySelectorAll<HTMLElement>(':scope > .split-child'));
    const flexShares = () => children.map(({ style }) => Number(style.flexGrow));
    const splitId = reader.store().state.windowTree!.id;
    vi.spyOn(split, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 400, 400));
    const activity = vi.fn(() => isSplitResizing());
    const unsubscribe = subscribeSplitResizing(activity);
    try {
      expect(isSplitResizing()).toBe(false);
      fireEvent.pointerDown(divider, { button: 0, pointerId: 1, clientX: 300 });
      expect(isSplitResizing()).toBe(true);
      fireEvent.pointerMove(document, { pointerId: 2, clientX: 450 });
      expect(flexShares()).toEqual([0.5, 0.5]);
      fireEvent.pointerMove(document, { pointerId: 1, clientX: 350 });
      expect(flexShares()).toEqual([0.625, 0.375]);
      expect(divider).toHaveAttribute('aria-valuenow', '63');
      fireEvent.pointerMove(document, { pointerId: 1, clientX: 400 });
      expect(flexShares()).toEqual([0.75, 0.25]);
      expect(divider).toHaveAttribute('aria-valuenow', '75');
      expect(reader.store().state.windowTree).toMatchObject({ ratio: 0.5 });
      expect(resizeSplit).not.toHaveBeenCalled();

      fireEvent.pointerUp(document, { pointerId: 1 });
      expect(isSplitResizing()).toBe(false);
      expect(activity.mock.results.map(({ value }) => value)).toEqual([true, false]);
      expect(resizeSplit).toHaveBeenCalledExactlyOnceWith(splitId, 0.75);
      expect(reader.store().state.windowTree).toMatchObject({ ratio: 0.75 });
      expect(flexShares()).toEqual([0.75, 0.25]);
    } finally {
      unsubscribe();
    }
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
    const reader = setupReader('none');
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

  it.each(['idle timer', 'scrollend'])('keeps text and canvases mounted while scrolling until %s', async (settleBy) => {
    mockReaderTimers();
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    const limit = canvasKeepAliveLimit(1, false);
    pdf.count = limit + 2;
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    const first = reader.page(1);
    const firstText = first.querySelector('.textLayer');
    const firstSpan = firstText?.querySelector('span');
    const firstLink = first.querySelector('.pdf-link-hotspot');
    expect(firstSpan).toBeInTheDocument();
    expect(firstLink).toBeInTheDocument();

    const preload = Array.from({ length: limit - 1 }, (_, index) => reader.page(index + 2));
    await act(async () => Observer.latest.activate(...preload));
    const originalCanvases = [...scroll.querySelectorAll('.pdf-canvas')];
    expect(originalCanvases).toHaveLength(limit);
    const renderCount = pdf.render.mock.calls.length;
    const intermediate = reader.page(limit + 1);
    const destination = reader.page(limit + 2);
    fireEvent(scroll, new Event('scrollend'));

    fireEvent.wheel(scroll, { deltaY: 80 });
    scroll.scrollTop = STAGE_INSET + limit * (800 + PAGE_GAP) + 100;
    fireEvent.scroll(scroll);
    act(() => Observer.latest.emit([...preload.map((page): [HTMLElement, boolean] => [page, false]), [intermediate, true]]));
    await advance(150);
    expect(reader.store().state.currentPage).toBe(limit + 1);
    expect(intermediate.querySelector('.pdf-canvas')).toBeInTheDocument();
    expect(intermediate.querySelector('.textLayer')).toBeNull();
    expect(pdf.render).toHaveBeenCalledTimes(renderCount + 1);

    fireEvent.wheel(scroll, { deltaY: 80 });
    scroll.scrollTop += 800 + PAGE_GAP;
    fireEvent.scroll(scroll);
    act(() => Observer.latest.emit([[intermediate, false], [destination, true]]));
    await advance(settleBy === 'idle timer' ? 219 : 32);
    expect(reader.store().state.currentPage).toBe(limit + 2);
    expect(first.querySelector('.textLayer')).toBe(firstText);
    expect(firstText?.querySelector('span')).toBe(firstSpan);
    expect(first.querySelector('.pdf-link-hotspot')).toBe(firstLink);
    expect(pdf.cancelText).not.toHaveBeenCalled();
    expect(destination.querySelector('.textLayer')).toBeNull();
    expect(destination.querySelector('.pdf-canvas')).toBeInTheDocument();
    expect(scroll.querySelectorAll('.pdf-canvas')).toHaveLength(limit + 2);
    for (const canvas of originalCanvases) expect(canvas).toBeInTheDocument();
    expect(pdf.render).toHaveBeenCalledTimes(renderCount + 2);

    if (settleBy === 'idle timer') await advance(1);
    else await act(async () => fireEvent(scroll, new Event('scrollend')));
    expect(firstText).not.toBeInTheDocument();
    expect(firstLink).not.toBeInTheDocument();
    expect(pdf.cancelText).toHaveBeenCalledOnce();
    expect(originalCanvases[1]).not.toBeInTheDocument();
    expect(originalCanvases[2]).not.toBeInTheDocument();
    expect(originalCanvases[3]).toBeInTheDocument();
    expect(originalCanvases[0]).toBeInTheDocument();
    expect(intermediate.querySelector('.pdf-canvas')).toBeInTheDocument();
    expect(scroll.querySelectorAll('.pdf-canvas')).toHaveLength(limit);
    expect(destination.querySelector('.textLayer span')).toBeInTheDocument();
    expect(destination.querySelector('.pdf-link-hotspot')).toBeInTheDocument();
    expect(pdf.render).toHaveBeenCalledWith(limit + 2);
  });

  it('mounts text and links and resumes rendering immediately on page pointer-down', async () => {
    mockReaderTimers();
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    const firstText = reader.page(1).querySelector('.textLayer');
    const third = reader.page(3);
    expect(firstText).toBeInTheDocument();

    fireEvent(scroll, new Event('scrollend'));
    scroll.scrollTop = STAGE_INSET + 2 * (800 + PAGE_GAP) + 100;
    fireEvent.scroll(scroll);
    await act(async () => Observer.latest.activate(third));
    await advance(SCROLL_IDLE_MS / 2);
    expect(firstText).toBeInTheDocument();
    expect(third.querySelector('.textLayer')).toBeNull();
    expect(pdf.render).toHaveBeenCalledWith(3);

    await act(async () => fireEvent.pointerDown(third, { button: 0 }));
    expect(firstText).not.toBeInTheDocument();
    expect(third.querySelector('.textLayer span')).toBeInTheDocument();
    expect(third.querySelector('.pdf-link-hotspot')).toBeInTheDocument();
    expect(pdf.render).toHaveBeenCalledWith(3);
  });

  it('prepares predicted canvases without delaying scrollend or moving reading layers ahead', async () => {
    mockReaderTimers();
    pdf.count = 40;
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    Object.defineProperty(scroll, 'scrollHeight', { value: 40000 });
    fireEvent(scroll, new Event('scrollend'));
    for (let step = 1; step <= 4; step++) {
      scroll.scrollTop = STAGE_INSET + step * (800 + PAGE_GAP);
      fireEvent.scroll(scroll);
      fireEvent(scroll, new Event('scrollend'));
      await advance(32);
    }
    expect(isAnyPaneScrolling()).toBe(false);
    expect(reader.page(9).querySelector('.pdf-canvas')).toBeInTheDocument();
    expect(reader.page(10).querySelector('.pdf-canvas')).toBeNull();
    expect(reader.page(9).querySelector('.textLayer')).toBeNull();
    await advance(80);
    expect(isAnyPaneScrolling()).toBe(false);
    expect(reader.store().state.currentPage).toBe(5);
    expect(reader.page(5).querySelector('.textLayer')).toBeInTheDocument();
    expect(reader.page(9).querySelector('.pdf-link-hotspot')).toBeNull();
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

  it('keeps fit-width sizing stable during split resizing and measures on release', async () => {
    const resize = mockScrollGeometry();
    let notify!: () => void;
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { notify = callback; }
      observe() {}
      disconnect() {}
    });
    const reader = setupReader();
    await reader.open();
    act(() => reader.store().setPreferences({ fitMode: 'fit-width' }));
    const page = reader.page(1);
    expect(parseFloat(page.style.width)).toBeCloseTo(452);

    act(() => setSplitResizing(true));
    try {
      resize(660);
      act(() => notify());
      expect(parseFloat(page.style.width)).toBeCloseTo(452);
    } finally {
      act(() => setSplitResizing(false));
    }
    expect(parseFloat(page.style.width)).toBeCloseTo(612);
  });

  it('keeps one non-passive wheel listener through scrolling, modifier changes, and blur', async () => {
    mockReaderTimers();
    const add = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const remove = vi.spyOn(EventTarget.prototype, 'removeEventListener');
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    const wheelListeners = () => add.mock.calls.filter(([type], index) =>
      type === 'wheel' && add.mock.contexts[index] === scroll);
    const removedWheelListeners = () => remove.mock.calls.filter(([type], index) =>
      type === 'wheel' && remove.mock.contexts[index] === scroll);
    expect(wheelListeners()).toEqual([['wheel', expect.any(Function), { passive: false }]]);
    const [registration] = wheelListeners();
    const [, onWheel] = registration;

    expect(fireEvent.wheel(scroll, { deltaY: 80 })).toBe(true);
    expect(fireEvent.wheel(scroll, { deltaY: 80 })).toBe(true);
    expect(fireEvent.wheel(scroll, { ctrlKey: true, deltaY: -10 })).toBe(false);
    const stack = scroll.querySelector<HTMLElement>('.page-stack')!;
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.083');
    expect(reader.store().state.preferences.scale).toBe(1);
    fireEvent.keyDown(window, { key: 'Meta', ctrlKey: true, metaKey: true });
    fireEvent.keyUp(window, { key: 'Control', metaKey: true });
    expect(fireEvent.wheel(scroll, { metaKey: true, deltaY: -120 })).toBe(false);
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.103');
    fireEvent.keyUp(window, { key: 'Meta' });
    expect(reader.store().state.preferences.scale).toBe(1.103);

    expect(fireEvent.wheel(scroll, { deltaY: 80 })).toBe(true);
    fireEvent.scroll(scroll);
    await advance(180);
    fireEvent(scroll, new Event('scrollend'));

    expect(fireEvent.wheel(scroll, { metaKey: true, deltaY: -120 })).toBe(false);
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.123');
    fireEvent.blur(window);
    expect(reader.store().state.preferences.scale).toBe(1.123);
    await act(async () => reader.store().flushProgress());

    expect(wheelListeners()).toEqual([registration]);
    expect(removedWheelListeners()).toHaveLength(0);
    reader.unmount();
    expect(removedWheelListeners()).toEqual([['wheel', onWheel]]);
  });

  it('updates CSS --zoom-scale and live zoom percentage with zero intermediate store commits until 140 ms of wheel inactivity', async () => {
    mockReaderTimers();
    const writePrefs = vi.spyOn(readerStorage, 'writePreferences');
    const reader = setupReader('single', true);
    await reader.open();
    await advance(200);
    writePrefs.mockClear();
    const scroll = reader.scroll();
    const stack = scroll.querySelector<HTMLElement>('.page-stack')!;
    const zoomMenu = within(reader.container).getByRole('button', { name: 'Zoom menu' });
    expect(pdf.render.mock.calls.map(([page]) => page)).toEqual([1, 2]);
    const tick = () => fireEvent.wheel(scroll, { ctrlKey: true, deltaMode: 1, deltaY: -3 });

    expect(tick()).toBe(false);
    expect(scroll.dataset.zooming).toBe('true');
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.02');
    expect(zoomMenu).toHaveTextContent('102%');
    expect(reader.store().state.preferences.scale).toBe(1);
    expect(stack.style.transform).toBe('');
    expect(isAnyPaneScrolling()).toBe(false);
    await advance(100);
    expect(tick()).toBe(false);
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.04');
    expect(zoomMenu).toHaveTextContent('104%');
    expect(reader.store().state.preferences.scale).toBe(1);
    expect(writePrefs).not.toHaveBeenCalled();
    expect(stack.style.transform).toBe('');
    await advance(139);
    expect(pdf.render).toHaveBeenCalledTimes(2);
    expect(isAnyPaneZooming()).toBe(true);

    await advance(1);
    expect(reader.store().state.preferences.scale).toBe(1.04);
    expect(scroll.dataset.zooming).toBeUndefined();
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('');
    expect(pdf.render.mock.calls.map(([page]) => page)).toEqual([1, 2, 1, 2]);
    expect(isAnyPaneZooming()).toBe(false);
    expect(reader.page(1)).toHaveStyle({ width: '624px', height: '832px' });
    expect(zoomMenu).toHaveTextContent('104%');

    // Coalesces preference writes into a single debounced IndexedDB transaction.
    expect(writePrefs).not.toHaveBeenCalled();
    await advance(150);
    expect(writePrefs).toHaveBeenCalledOnce();
  });

  it.each(['Control', 'Meta', 'blur'])('commits zoom and starts the visible raster render immediately on %s release', async (release) => {
    mockReaderTimers();
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    const stack = scroll.querySelector<HTMLElement>('.page-stack')!;
    fireEvent.wheel(scroll, { ctrlKey: release !== 'Meta', metaKey: release === 'Meta', deltaY: -120 });
    fireEvent.scroll(scroll);
    expect(scroll.dataset.zooming).toBe('true');
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('1.02');
    expect(reader.store().state.effectiveScale).toBe(1);
    expect(pdf.render).toHaveBeenCalledTimes(2);
    expect(isAnyPaneScrolling()).toBe(false);
    fireEvent.keyUp(window, { key: 'Shift', ctrlKey: release !== 'Meta', metaKey: release === 'Meta' });
    expect(isAnyPaneZooming()).toBe(true);

    const before = Date.now();
    await act(async () => {
      if (release === 'blur') fireEvent.blur(window);
      else fireEvent.keyUp(window, { key: release });
    });
    expect(Date.now()).toBe(before);
    expect(reader.store().state.effectiveScale).toBe(1.02);
    expect(scroll.dataset.zooming).toBeUndefined();
    expect(stack.style.getPropertyValue('--zoom-scale')).toBe('');
    expect(pdf.render.mock.calls.map(([page]) => page)).toEqual([1, 2, 1, 2]);
    expect(isAnyPaneZooming()).toBe(false);
  });

  it('redraws promptly after toolbar zoom without waiting for wheel activity', async () => {
    mockReaderTimers();
    const reader = setupReader('single', true);
    await reader.open();
    fireEvent.click(within(reader.container).getByRole('button', { name: 'Zoom in' }));
    expect(reader.page(1)).toHaveStyle({ width: '612px', height: '816px' });
    expect(isAnyPaneZooming()).toBe(false);
    await advance(60);
    expect(pdf.render.mock.calls.map(([page]) => page)).toEqual([1, 2, 1, 2]);
  });

  it('keeps scrolling active through scrollend events during a glide', async () => {
    mockReaderTimers();
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    Object.defineProperty(scroll, 'scrollHeight', { value: 5000 });
    expect(fireEvent.wheel(scroll, { deltaY: 120 })).toBe(false);
    await advance(32);
    fireEvent(scroll, new Event('scrollend'));
    expect(isAnyPaneScrolling()).toBe(true);
    await advance(300);
    expect(scroll.scrollTop).toBe(120);
    fireEvent(scroll, new Event('scrollend'));
    expect(isAnyPaneScrolling()).toBe(false);
  });

  it.each(['pointerdown', 'keydown', 'page jump', 'blur', 'unmount'])('cancels an active wheel glide on %s', async (interrupt) => {
    mockReaderTimers();
    const reader = setupReader();
    await reader.open();
    const scroll = reader.scroll();
    Object.defineProperty(scroll, 'scrollHeight', { value: 5000 });
    expect(fireEvent.wheel(scroll, { deltaY: 120 })).toBe(false);
    await advance(32);
    expect(scroll.scrollTop).toBeGreaterThan(0);
    expect(scroll.scrollTop).toBeLessThan(120);
    expect(isAnyPaneScrolling()).toBe(true);

    if (interrupt === 'pointerdown') fireEvent.pointerDown(scroll);
    else if (interrupt === 'keydown') fireEvent.keyDown(window, { key: 'PageDown' });
    else if (interrupt === 'page jump') act(() => reader.actions().goToPage(2));
    else if (interrupt === 'blur') fireEvent.blur(window);
    else reader.unmount();
    const stopped = scroll.scrollTop;
    await advance(400);
    expect(scroll.scrollTop).toBe(stopped);
  });

  it('only updates the page navigation and progress controls when scrolling crosses a page boundary', async () => {
    mockReaderTimers();
    const buttons = vi.spyOn(controls, 'IconButton');
    const popovers = vi.spyOn(controls, 'Popover');
    const tools = vi.spyOn(annotationTools, 'AnnotationTools');
    const translate = vi.spyOn(translatePanels, 'TranslatePanel');
    const annotations = vi.spyOn(annotationPanels, 'AnnotationsPanel');
    const vocab = vi.spyOn(vocabPanels, 'VocabPanel');
    const reader = setupReader('single', true);
    await reader.open();
    const pageField = within(reader.container).getByRole('textbox', { name: 'Page number' });
    const progress = within(reader.container).getByText('Page 1 of 6 · 17%');
    const scroll = reader.scroll();
    let current = 1;
    for (const [tab, panel] of [['translate', translate], ['annotations', annotations], ['vocab', vocab]] as const) {
      await act(async () => reader.actions().setRightTab(tab));
      expect(panel).toHaveBeenCalled();
      panel.mockClear();
      buttons.mockClear();
      popovers.mockClear();
      tools.mockClear();
      fireEvent(scroll, new Event('scrollend'));
      current += 1;
      scroll.scrollTop = STAGE_INSET + (current - 1) * (800 + PAGE_GAP);
      fireEvent.scroll(scroll);
      await advance(20);

      expect(pageField).toHaveValue(String(current));
      expect(progress).toHaveTextContent(`Page ${current} of 6 · ${Math.round(current / 6 * 100)}%`);
      expect(buttons.mock.calls.map(([props]) => props.label)).toEqual(['Previous page', 'Next page', 'Bookmark this page']);
      expect(popovers).not.toHaveBeenCalled();
      expect(tools).not.toHaveBeenCalled();
      expect(panel).not.toHaveBeenCalled();
    }
  });

  it('coalesces rapid progress into one write 400ms after the latest page or scale change', async () => {
    mockReaderTimers();
    const reader = setupReader('none');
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
    const reader = setupReader('none');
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

  it('skips viewer, toolbar, and text-layer churn during continuous wheel zoom and coalesces rapid preference writes', async () => {
    mockReaderTimers();
    const writePrefs = vi.spyOn(readerStorage, 'writePreferences');
    const reader = setupReader('single', true);
    await reader.open();
    await advance(200);
    writePrefs.mockClear();

    const scroll = reader.scroll();
    const firstText = reader.page(1).querySelector('.textLayer');
    expect(firstText).toBeInTheDocument();
    const zoomMenu = within(reader.container).getByRole('button', { name: 'Zoom menu' });
    const buttons = vi.spyOn(controls, 'IconButton');
    const tools = vi.spyOn(annotationTools, 'AnnotationTools');

    for (let i = 0; i < 5; i++) {
      expect(fireEvent.wheel(scroll, { ctrlKey: true, deltaY: -120 })).toBe(false);
    }
    expect(scroll.dataset.zooming).toBe('true');
    expect(zoomMenu).toHaveTextContent('110%');
    expect(firstText).toBeInTheDocument();
    expect(buttons).not.toHaveBeenCalled();
    expect(tools).not.toHaveBeenCalled();
    expect(writePrefs).not.toHaveBeenCalled();

    fireEvent.keyUp(window, { key: 'Control' });
    expect(scroll.dataset.zooming).toBeUndefined();
    expect(reader.store().state.preferences.scale).toBe(1.1);
    expect(writePrefs).not.toHaveBeenCalled();
    await advance(150);
    expect(writePrefs).toHaveBeenCalledOnce();

    // Rapid toolbar zoom clicks also coalesce into one debounced preference write.
    writePrefs.mockClear();
    const zoomIn = within(reader.container).getByRole('button', { name: 'Zoom in' });
    fireEvent.click(zoomIn);
    await advance(50);
    fireEvent.click(zoomIn);
    await advance(50);
    fireEvent.click(zoomIn);
    expect(writePrefs).not.toHaveBeenCalled();
    await advance(150);
    expect(writePrefs).toHaveBeenCalledOnce();
    expect(writePrefs).toHaveBeenLastCalledWith(expect.objectContaining({ scale: 1.16 }));
  });
});
