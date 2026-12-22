// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { TextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfPage } from '../src/components/viewer/PdfPage';
import { FLY_IN_MS, FLY_OUT_MS, PdfViewer } from '../src/components/viewer/PdfViewer';
import { MarginMap, TOUCH_RAIL_LINGER_MS } from '../src/components/viewer/MarginMap';
import {
  clearPaneJumping, isAnyPaneJumping, isPaneJumping, markPaneJumping, markPaneScrolling, resetScrollActivity,
  subscribeScrollActivity,
} from '../src/components/viewer/scrollActivity';
import { documentRatio, layoutMarginMarks, MAX_MARGIN_NODES, pageAtRatio } from '../src/core/pdf/marginMarks';
import type { MarginMark } from '../src/core/pdf/marginMarks';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import type { IndexedMatch } from '../src/core/pdf/search';
import { annotationStorage } from '../src/core/storage/db';
import { createTranslator } from '../src/i18n';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { NavigationState, OpenDocument } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { resetPeeksForTests, showPeek } from '../src/store/usePeekStore';
import { ReaderContext, ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { findLeaf, listLeaves } from '../src/store/windowTree';
import type { OutlineItem, ReaderPreferences } from '../src/types';

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    textDivs = [];
    render() { return Promise.resolve(); }
    update() {}
    cancel() {}
  },
}));

const attachReferences = vi.fn<typeof import('../src/components/viewer/textReferences')['attachTextReferences']>(async () => () => {});
const loadReferences = vi.fn(() => ({ attachTextReferences: attachReferences }));
vi.mock('../src/components/viewer/textReferences', () => loadReferences());

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({ promise: Promise.resolve(mockDocument(12).opened.pdfDoc), destroy: async () => {} }),
}));

class Observer {
  observe() {}
  disconnect() {}
}

let reducedMotion = false;
const animations: Array<{ element: Element; keyframes: Keyframe[] }> = [];

beforeEach(() => {
  vi.useFakeTimers();
  reducedMotion = false;
  animations.length = 0;
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') ? reducedMotion : false, addEventListener() {}, removeEventListener() {},
  }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  HTMLElement.prototype.scrollTo = vi.fn();
  HTMLElement.prototype.animate = vi.fn(function animate(this: Element, keyframes: Keyframe[]) {
    animations.push({ element: this, keyframes });
    return { cancel: vi.fn(), finished: new Promise(() => {}) } as unknown as Animation;
  });
});

afterEach(() => {
  cleanup();
  resetScrollActivity();
  resetPeeksForTests();
  pageRenderCache.clearAll();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mockDocument(numPages: number, outline: OutlineItem[] = []) {
  const renders = vi.fn((_page: number) => ({ promise: Promise.resolve(), cancel: vi.fn() }));
  const doc = {
    numPages,
    getOutline: async () => null,
    getPage: async (number: number) => ({
      rotate: 0,
      streamTextContent: () => new ReadableStream(),
      getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => ({
        width: 120 * scale, height: 160 * scale, rotation, scale, userUnit: 1,
      }),
      render: () => renders(number),
      getAnnotations: async () => [],
    }),
  };
  const opened: OpenDocument = {
    instance: 1, pdfDoc: doc as unknown as PDFDocumentProxy, rawBytes: new Uint8Array(),
    docMeta: { id: 'spatial', name: 'Spatial.pdf', size: 1, lastPage: 1, numPages, lastOpenedAt: 1 },
    pages: Array.from({ length: numPages }, () => ({ width: 120, height: 160, rotation: 0 })), outline,
  };
  return { opened, renders, rendersOf: (page: number) => renders.mock.calls.filter(([number]) => number === page).length };
}

function openViewer(opened: OpenDocument, preferences: Partial<ReaderPreferences> = {}) {
  const state = {
    preferences: { ...DEFAULT_PREFERENCES, fitMode: 'manual', ...preferences } as ReaderPreferences,
    currentPage: 1, navigation: { sequence: 1, matchId: null } as NavigationState,
    searchMatches: [] as IndexedMatch[], activeMatchIndex: -1, deskOpen: false, activeWindowId: 'pane-a',
  };
  const store = {
    state, setEffectiveScale: vi.fn(), setVisiblePage: vi.fn(), setPreferences: vi.fn(),
    goBack: vi.fn(), goToPage: vi.fn(), selectMatch: vi.fn(), focusWindow: vi.fn(),
  };
  const viewer = () => <div className="app-shell">
    <ReaderContext.Provider value={{ ...store } as unknown as ReaderStoreValue}>
      <PdfViewer opened={opened} windowId="pane-a" />
    </ReaderContext.Provider>
  </div>;
  const view = render(viewer());
  const scroll = () => view.container.querySelector<HTMLElement>('.reader-scroll')!;
  return {
    ...view, store, scroll,
    stack: () => view.container.querySelector<HTMLElement>('.page-stack')!,
    page: (number: number) => scroll().querySelector<HTMLElement>(`[data-page-number="${number}"]`)!,
    jump(page: number, extra: Partial<NavigationState> = {}) {
      state.currentPage = page;
      state.navigation = { sequence: state.navigation.sequence + 1, matchId: null, ...extra };
      view.rerender(viewer());
    },
    refresh: () => view.rerender(viewer()),
  };
}

const settle = async () => {
  for (let index = 0; index < 4; index++) await act(async () => { await vi.advanceTimersByTimeAsync(20); });
};
const scrollCalls = () => vi.mocked(HTMLElement.prototype.scrollTo).mock.calls as unknown as Array<[ScrollToOptions]>;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('Phase 13 spatial (fly-to) jumps', () => {
  it('flies across more than two pages: shrink, instant scroll at 100ms, grow back, warmup paused throughout', async () => {
    const pdf = mockDocument(12);
    const viewer = openViewer(pdf.opened);
    await settle();
    const firstPageRenders = pdf.rendersOf(1);
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
    animations.length = 0;

    viewer.jump(9);
    expect(isPaneJumping('pane-a')).toBe(true);
    expect(isAnyPaneJumping()).toBe(true);
    const leaving = animations.find(({ element }) => element === viewer.stack());
    expect(leaving?.keyframes).toEqual([
      { transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.985)', opacity: 0.6 },
    ]);
    // The departure is still on screen: no scroll has happened yet.
    expect(scrollCalls()).toEqual([]);
    expect(viewer.container.querySelector('.journey-rail')).not.toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(FLY_OUT_MS); });
    expect(scrollCalls()).toHaveLength(1);
    expect(scrollCalls()[0][0]).toMatchObject({ behavior: 'instant' });
    expect(animations.filter(({ element }) => element === viewer.stack()).at(-1)?.keyframes).toEqual([
      { transform: 'scale(0.985)', opacity: 0.6 }, { transform: 'scale(1)', opacity: 1 },
    ]);
    expect(isPaneJumping('pane-a')).toBe(true);

    await act(async () => { await vi.advanceTimersByTimeAsync(FLY_IN_MS); });
    expect(isPaneJumping('pane-a')).toBe(false);
    // Transform and opacity only: the page that was on screen was never drawn again.
    expect(pdf.rendersOf(1)).toBe(firstPageRenders);
    expect(FLY_OUT_MS + FLY_IN_MS).toBeLessThanOrEqual(320);
  });

  it('keeps the return capsule in the visible pane after leaving the departure page', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
      const page = Number(this.dataset.pageNumber);
      const scroll = this.closest('.reader-scroll');
      return page && scroll ? new DOMRect(0, (page - 1) * 820 - scroll.scrollTop, 600, 800)
        : new DOMRect(0, 0, 1000, 800);
    });
    const pdf = mockDocument(12);
    const viewer = openViewer(pdf.opened);
    await settle();
    vi.mocked(HTMLElement.prototype.scrollTo).mockImplementation(function scroll(this: HTMLElement, options: number | ScrollToOptions, y?: number) {
      this.scrollTop = (typeof options === 'number' ? y : options.top) ?? this.scrollTop;
    });
    viewer.jump(9);
    await act(async () => { await vi.advanceTimersByTimeAsync(FLY_OUT_MS + FLY_IN_MS); });
    const marker = viewer.scroll().querySelector<HTMLButtonElement>('.pane-rail-anchor > .jump-origin-marker');
    expect(viewer.page(1).getBoundingClientRect().bottom).toBeLessThan(0);
    expect(viewer.page(1).querySelector('.jump-origin-marker')).toBeNull();
    expect(marker).toBeVisible();
    expect(marker).toHaveTextContent('Back · p. 1');
    expect(marker).toHaveAccessibleName('Return to where you left page 1');
    fireEvent.click(marker!);
    expect(viewer.store.focusWindow).toHaveBeenCalledWith('pane-a');
    expect(viewer.store.goBack).toHaveBeenCalledExactlyOnceWith('pane-a');
    expect(viewer.scroll().querySelector('.jump-origin-marker')).toBeNull();
  });

  it.each([false, true])('renders the return capsule only on desktop (compactTouchUi=%s)', async (compactTouchUi) => {
    reducedMotion = true;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduced-motion') || (compactTouchUi && query === '(max-width: 760px)'),
      addEventListener() {}, removeEventListener() {},
    }));
    if (compactTouchUi) vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
    const viewer = openViewer(mockDocument(12).opened, { ambience: { ...DEFAULT_AMBIENCE, marginMap: false } });
    await settle();
    viewer.jump(9);
    await settle();

    expect(Boolean(viewer.scroll().querySelector('.pane-rail-anchor'))).toBe(!compactTouchUi);
    expect(Boolean(viewer.scroll().querySelector('.jump-origin-marker'))).toBe(!compactTouchUi);
  });

  it('keeps the capsule through a long jump and clears it when scrolling back to the origin page', async () => {
    const arrival = deferred();
    vi.mocked(HTMLElement.prototype.animate).mockReturnValue({ cancel: vi.fn(), finished: arrival.promise } as unknown as Animation);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
      const page = Number(this.dataset.pageNumber);
      const scroll = this.closest('.reader-scroll');
      return page && scroll ? new DOMRect(0, (page - 1) * 180 + 24 - scroll.scrollTop, 120, 160)
        : new DOMRect(0, 0, 1000, 800);
    });
    vi.mocked(HTMLElement.prototype.scrollTo).mockImplementation(function scroll(this: HTMLElement, options: number | ScrollToOptions, y?: number) {
      this.scrollTop = Math.max(0, (typeof options === 'number' ? y : options.top) ?? this.scrollTop);
    });
    const viewer = openViewer(mockDocument(12).opened);
    const marker = () => viewer.scroll().querySelector('.jump-origin-marker');
    await settle();
    viewer.jump(9);
    const navigation = viewer.store.state.navigation;
    expect(marker()).toHaveTextContent('Back · p. 1');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FLY_OUT_MS + FLY_IN_MS);
      arrival.resolve();
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(marker()).toHaveTextContent('Back · p. 1');
    expect(viewer.scroll().scrollTop).toBeGreaterThan(0);
    viewer.store.setVisiblePage.mockImplementation((page: number) => {
      viewer.store.state.currentPage = page;
      viewer.refresh();
    });
    viewer.scroll().scrollTop = 0;
    fireEvent.scroll(viewer.scroll());
    await settle();
    expect(viewer.store.setVisiblePage).toHaveBeenCalledWith(1);
    expect(viewer.store.state.navigation).toBe(navigation);
    expect(marker()).toBeNull();
  });

  it('clears the capsule on returning, leaves none for history steps, and lets it fade after two minutes', async () => {
    const pdf = mockDocument(20);
    const viewer = openViewer(pdf.opened);
    await settle();
    viewer.jump(10);
    await settle();
    expect(viewer.scroll().querySelector('.pane-rail-anchor > .jump-origin-marker')).not.toBeNull();
    viewer.jump(1, { fromHistory: true, anchorY: 0.5 });
    await settle();
    expect(viewer.container.querySelector('.jump-origin-marker')).toBeNull();

    viewer.jump(15);
    await settle();
    expect(viewer.scroll().querySelector('.pane-rail-anchor > .jump-origin-marker')).not.toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(viewer.container.querySelector('.jump-origin-marker')).toBeNull();
  });

  it('keeps the existing smooth scroll for nearby jumps (two pages or fewer)', async () => {
    const pdf = mockDocument(12);
    const viewer = openViewer(pdf.opened);
    await settle();
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
    animations.length = 0;
    viewer.jump(3);
    expect(isPaneJumping('pane-a')).toBe(false);
    expect(animations.some(({ element }) => element === viewer.stack())).toBe(false);
    expect(scrollCalls()).toEqual([[expect.objectContaining({ behavior: 'smooth' })]]);
    expect(viewer.container.querySelector('.jump-origin-marker')).toBeNull();
  });

  it('falls back to an instant jump with reduced motion, still leaving the return capsule', async () => {
    reducedMotion = true;
    const pdf = mockDocument(12);
    const viewer = openViewer(pdf.opened);
    await settle();
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
    animations.length = 0;
    viewer.jump(9);
    expect(isPaneJumping('pane-a')).toBe(false);
    expect(animations.some(({ element }) => element === viewer.stack())).toBe(false);
    expect(scrollCalls()).toEqual([[expect.objectContaining({ behavior: 'instant' })]]);
    expect(viewer.container.querySelector('.journey-rail')).toBeNull();
    await settle();
    expect(viewer.scroll().querySelector('.pane-rail-anchor > .jump-origin-marker')).not.toBeNull();
  });

  it('restores a history anchor as a reading-line position', async () => {
    const box = (top: number, height: number, width: number) => ({
      top, bottom: top + height, left: 0, right: width, width, height, x: 0, y: top, toJSON() {},
    }) as DOMRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
      return this.matches('.pdf-page') ? box(1000, 200, 120) : box(0, 800, 1000);
    });
    const pdf = mockDocument(30);
    const viewer = openViewer(pdf.opened);
    await settle();
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
    viewer.jump(2, { fromHistory: true, anchorY: 0.5 });
    // Page top 1000 + half its 200px height, placed on the 38% reading line of the 800px pane.
    expect(scrollCalls()).toEqual([[expect.objectContaining({ top: 1000 + 100 - 800 * 0.38, behavior: 'smooth' })]]);
  });

  it('a newer jump supersedes a flight that is still leaving', async () => {
    const pdf = mockDocument(30);
    const viewer = openViewer(pdf.opened);
    await settle();
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
    viewer.jump(20);
    viewer.jump(25);
    await act(async () => { await vi.advanceTimersByTimeAsync(FLY_OUT_MS); });
    expect(scrollCalls()).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(FLY_IN_MS); });
    expect(isAnyPaneJumping()).toBe(false);
  });
});

it('activates references after an early desktop pointer move and reuses activation on later pages of that document', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const first = deferred();
  const second = deferred();
  const renderText = vi.spyOn(TextLayer.prototype, 'render')
    .mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const getTextContent = vi.fn();
  const { opened, rendersOf } = mockDocument(3);
  const getPage = opened.pdfDoc.getPage.bind(opened.pdfDoc);
  vi.spyOn(opened.pdfDoc, 'getPage').mockImplementation(async (number) => Object.assign(await getPage(number), { getTextContent }));
  const reader = { state: { preferences: DEFAULT_PREFERENCES }, goToPage: vi.fn() } as unknown as ReaderStoreValue;
  const t = createTranslator('en');
  const getRenderPriority = () => 0;
  const onMatchReady = vi.fn();
  const pages = (visible: number) => <ReaderContext.Provider value={reader}>
    {opened.pages.slice(0, visible).map((geometry, index) => <PdfPage key={index}
      doc={opened.pdfDoc} docInstance={opened.instance} documentId={opened.docMeta.id} geometry={geometry}
      number={index + 1} scale={1} rotation={0} dpr={1} active isVisible
      paneScrollKey="pane-a" t={t} getRenderPriority={getRenderPriority} activeMatch={null} onMatchReady={onMatchReady} textReferences />)}
  </ReaderContext.Provider>;
  const view = render(pages(2));
  const page = (number: number) => view.container.querySelector(`[data-page-number="${number}"]`)!;
  const move = (number: number, pointerType: string) => fireEvent(page(number),
    Object.assign(new Event('pointermove', { bubbles: true }), { pointerType }));
  await act(async () => {});
  expect(renderText).toHaveBeenCalledTimes(2);

  move(1, 'touch');
  await act(async () => { first.resolve(); await vi.dynamicImportSettled(); });
  expect(loadReferences).not.toHaveBeenCalled();
  expect(getTextContent).not.toHaveBeenCalled();
  expect(rendersOf(2)).toBe(1);

  move(2, 'mouse');
  expect(attachReferences).not.toHaveBeenCalled();
  await act(async () => { second.resolve(); });
  await vi.dynamicImportSettled();
  expect(attachReferences).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ pageNumber: 2, page: page(2) }));
  expect(rendersOf(2)).toBe(1);

  view.rerender(pages(3));
  await act(async () => {});
  await vi.dynamicImportSettled();
  expect(attachReferences.mock.calls.map(([options]) => options.pageNumber)).toEqual([2, 3]);
  expect(rendersOf(2)).toBe(1);

  pageRenderCache.clearDocument(opened.instance);
  view.rerender(pages(0));
  view.rerender(pages(1));
  await act(async () => {});
  await vi.dynamicImportSettled();
  expect(attachReferences).toHaveBeenCalledTimes(2);
});

it('jumps and returns in an inactive split pane using that pane’s history and reading line', async () => {
  vi.useRealTimers();
  reducedMotion = true;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect() {}, drawImage() {},
  } as unknown as CanvasRenderingContext2D);
  let reader!: ReaderStoreValue;
  function SplitView() {
    reader = useReaderStore();
    const { state } = reader;
    const panes = listLeaves(state.windowTree);
    return <div className="app-shell">{panes.map(({ id, tabId }) => {
      const opened = state.tabs.find((tab) => tab.tabId === tabId)?.runtime;
      return opened && <PdfViewer key={id} windowId={id} opened={opened} windowCount={panes.length} />;
    })}</div>;
  }
  const view = render(<ReaderProvider><SplitView /></ReaderProvider>);
  const bytes = Uint8Array.of(13);
  const file = new File([bytes], 'Split.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  await act(async () => { await reader.openFiles([file]); });
  await waitFor(() => expect(reader.state.opened).toBeTruthy());
  act(() => reader.splitWindow('vertical'));
  const [left, right] = listLeaves(reader.state.windowTree);
  const opened = reader.state.opened!;
  const pane = (id: string) => view.container.querySelector<HTMLElement>(`.reader-scroll[data-window-id="${id}"]`)!;
  expect(pane(right.id)).toHaveAttribute('data-active-window', 'true');

  let leftAnchor = { page: 1, y: 0.62 };
  reader.registerProgressReader(left.id, left.tabId, () => ({ page: leftAnchor.page, scale: 1, anchor: leftAnchor }));
  reader.registerProgressReader(right.id, right.tabId, () => ({ page: 1, scale: 1, anchor: { page: 1, y: 0.17 } }));
  act(() => showPeek({
    windowId: left.id, docInstance: opened.instance, trigger: 'pointer',
    subject: { kind: 'internal', sourcePage: 1, target: { pageNumber: 9, top: 0.2 } },
    anchor: { left: 100, top: 100, right: 140, bottom: 112, width: 40, height: 12 },
  }));
  const jump = await screen.findByRole('button', { name: 'Jump' });
  fireEvent.click(jump);
  const leftState = () => findLeaf(reader.state.windowTree, left.id)!;
  const rightState = () => findLeaf(reader.state.windowTree, right.id)!;
  expect(pane(left.id)).toHaveAttribute('data-active-window', 'true');
  expect(leftState().currentPage).toBe(9);
  expect(leftState().history.entries[0]).toEqual({ page: 1, anchor: { y: 0.62 } });
  expect(rightState().history).toEqual(right.history);
  expect(rightState().currentPage).toBe(1);

  leftAnchor = { page: 9, y: 0.4 };
  act(() => reader.focusWindow(right.id));
  expect(pane(right.id)).toHaveAttribute('data-active-window', 'true');
  const marker = pane(left.id).querySelector<HTMLButtonElement>('.pane-rail-anchor > .jump-origin-marker');
  expect(marker).toBeVisible();
  fireEvent.click(marker!);
  expect(pane(left.id)).toHaveAttribute('data-active-window', 'true');
  expect(leftState().currentPage).toBe(1);
  expect(leftState().navigation).toMatchObject({ anchorY: 0.62, fromHistory: true });
  expect(leftState().history.entries[1]).toMatchObject({ page: 9, anchor: { y: 0.4 } });
  expect(rightState().history).toEqual(right.history);
  expect(rightState().currentPage).toBe(1);
  expect(marker).not.toBeInTheDocument();
});

describe('Phase 13 pane jumping flag', () => {
  it('notifies scroll-activity listeners and expires on its own', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeScrollActivity(listener);
    markPaneJumping('p', 260);
    expect(isPaneJumping('p')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    markPaneJumping('p', 260);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(260);
    expect(isPaneJumping('p')).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    markPaneJumping('q', 1000);
    clearPaneJumping('q');
    expect(isAnyPaneJumping()).toBe(false);
    unsubscribe();
  });
});

describe('Phase 13 margin map layout', () => {
  const mark = (kind: MarginMark['kind'], ratio: number, color?: string): MarginMark => ({
    kind, ratio, color, target: { page: 1 }, label: `${kind} ${ratio}`,
  });

  it('merges same-kind marks closer than the gap, keeping colours and kinds apart', () => {
    const laidOut = layoutMarginMarks([
      mark('annotation', 0.1, 'amber'), mark('annotation', 0.101, 'amber'), mark('annotation', 0.1005, 'sky'),
      mark('bookmark', 0.1), mark('search', 0.5), mark('search', 0.9), mark('section', 0.3),
    ], 1000);
    expect(laidOut.map(({ kind, color, count, y }) => [kind, color, count, Math.round(y)])).toEqual([
      ['section', undefined, 1, 300],
      ['search', undefined, 1, 500],
      ['search', undefined, 1, 900],
      ['annotation', 'amber', 2, 100],
      ['annotation', 'sky', 1, 101],
      ['bookmark', undefined, 1, 100],
    ]);
  });

  it('never produces more than 400 nodes, and lays out a 1000+ page document in under 8ms', () => {
    const marks: MarginMark[] = [];
    for (let page = 0; page < 1200; page++) {
      for (let note = 0; note < 4; note++) marks.push(mark('annotation', (page + note / 4) / 1200, note % 2 ? 'amber' : 'mint'));
      if (page % 3 === 0) marks.push(mark('search', (page + 0.5) / 1200));
      if (page % 25 === 0) marks.push(mark('section', page / 1200));
    }
    let fastest = Number.POSITIVE_INFINITY;
    let laidOut = layoutMarginMarks(marks, 760);
    for (let run = 0; run < 5; run++) {
      const start = performance.now();
      laidOut = layoutMarginMarks(marks, 760);
      fastest = Math.min(fastest, performance.now() - start);
    }
    expect(laidOut.length).toBeLessThanOrEqual(MAX_MARGIN_NODES);
    expect(laidOut.reduce((total, item) => total + item.count, 0)).toBe(marks.length);
    expect(fastest).toBeLessThan(8);
  });

  it('converts between pages and document ratios', () => {
    const offsets = { tops: [0, 110, 220], heights: [100, 100, 100], total: 320 };
    expect(documentRatio(offsets, 2, 0.5)).toBeCloseTo(160 / 320, 6);
    expect(documentRatio(offsets, 9)).toBe(0);
    expect(pageAtRatio(offsets, 160 / 320)).toEqual({ page: 2, y: 0.5 });
    expect(pageAtRatio(offsets, 1)).toEqual({ page: 3, y: 1 });
  });
});

describe('Phase 13 margin map rail', () => {
  const matches = [
    { id: 'm1', pageNumber: 4, matchIndex: 0, snippet: 'first hit', query: 'hit', snippetStart: 0, snippetEnd: 3, ranges: [] },
    { id: 'm2', pageNumber: 11, matchIndex: 0, snippet: 'second hit', query: 'hit', snippetStart: 0, snippetEnd: 3, ranges: [] },
  ] as IndexedMatch[];

  it('marks search hits and chapters, and a click goes through the spatial jump actions', async () => {
    const outline = [
      { id: 'a', title: 'Intro', pageNumber: 1, items: [] }, { id: 'b', title: 'Method', pageNumber: 6, items: [] },
    ];
    const pdf = mockDocument(12, outline);
    const viewer = openViewer(pdf.opened);
    viewer.store.state.searchMatches = matches;
    viewer.store.state.activeMatchIndex = 0;
    viewer.refresh();
    await settle();
    const rail = viewer.container.querySelector<HTMLElement>('.margin-map')!;
    expect(rail).toHaveAttribute('aria-hidden', 'true');
    const hits = rail.querySelectorAll<HTMLElement>('.margin-mark[data-kind="search"]');
    expect(hits).toHaveLength(2);
    expect(hits[1]).toHaveAttribute('data-tip', 'Match on page 11: second hit');
    expect(rail.querySelectorAll('.margin-mark[data-kind="section"]')).toHaveLength(1);
    fireEvent.click(hits[1]);
    expect(viewer.store.selectMatch).toHaveBeenCalledWith(1, 'pane-a');
    fireEvent.click(rail.querySelector<HTMLElement>('.margin-mark[data-kind="section"]')!);
    expect(viewer.store.goToPage).toHaveBeenCalledWith(6, undefined, undefined, undefined, 'pane-a');
    expect(rail.querySelector('.margin-map-viewport')).not.toBeNull();
  });

  it('shifts annotation marks with both PDF page rotation and pane rotation', async () => {
    vi.useRealTimers();
    const { opened } = mockDocument(1);
    const rect = { x: 0.2, y: 0.3, width: 0.1, height: 0.2 };
    await annotationStorage.save({
      id: 'rotated-mark', documentId: opened.docMeta.id, pageNumber: 1, kind: 'highlight', color: 'amber',
      rects: [rect], quote: 'This highlight rotates', comment: '', createdAt: 1, updatedAt: 1,
    });
    let actions!: ReturnType<typeof useAnnotationActions>;
    function Probe() {
      actions = useAnnotationActions();
      return null;
    }
    const onNavigate = vi.fn();
    const props: ComponentProps<typeof MarginMap> = {
      opened, offsets: { tops: [0], heights: [160], total: 160 }, railHeight: 600, topInset: 0,
      root: { current: document.createElement('div') }, matches: [], rotation: 0, touch: false, paneScrollKey: 'rotated', onNavigate,
    };
    const rail = (patch: Partial<ComponentProps<typeof MarginMap>> = {}) => <AnnotationProvider>
      <Probe /><MarginMap {...props} {...patch} />
    </AnnotationProvider>;
    const view = render(rail());
    await act(async () => { await actions.openDocument(opened.docMeta.id); });
    const mark = () => view.container.querySelector<HTMLElement>('.margin-mark[data-kind="annotation"]')!;
    expect(mark()).toHaveStyle({ transform: 'translateY(240.0px)' });
    view.rerender(rail({ rotation: 90 }));
    expect(mark()).toHaveStyle({ transform: 'translateY(150.0px)' });
    view.rerender(rail({ rotation: 180 }));
    expect(mark()).toHaveStyle({ transform: 'translateY(360.0px)' });
    const rotatedPage = { ...opened, pages: [{ ...opened.pages[0], rotation: 90 }] };
    view.rerender(rail({ opened: rotatedPage, rotation: 90 }));
    expect(mark()).toHaveStyle({ transform: 'translateY(360.0px)' });
    fireEvent.click(mark());
    expect(onNavigate).toHaveBeenCalledWith({ page: 1, rect });
  });

  it('is absent when turned off and shows only around scrolling on touch screens', async () => {
    const pdf = mockDocument(6);
    const off = openViewer(pdf.opened, { ambience: { ...DEFAULT_AMBIENCE, marginMap: false } });
    await settle();
    expect(off.container.querySelector('.margin-map')).toBeNull();
    off.unmount();

    const root = { current: document.createElement('div') };
    const touch = render(<MarginMap opened={pdf.opened} offsets={{ tops: [0, 170], heights: [160, 160], total: 330 }}
      railHeight={600} topInset={0} root={root} matches={matches} rotation={0} touch paneScrollKey="touch-pane" onNavigate={vi.fn()} />);
    const rail = touch.container.querySelector<HTMLElement>('.margin-map')!;
    expect(rail).not.toHaveAttribute('data-visible');
    act(() => markPaneScrolling('touch-pane', 100));
    expect(rail).toHaveAttribute('data-visible', 'true');
    act(() => { vi.advanceTimersByTime(100 + TOUCH_RAIL_LINGER_MS - 1); });
    expect(rail).toHaveAttribute('data-visible', 'true');
    act(() => { vi.advanceTimersByTime(1); });
    expect(rail).not.toHaveAttribute('data-visible');
  });
});
