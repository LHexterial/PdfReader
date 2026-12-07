// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { NavigationState, OpenDocument } from '../src/store/readerState';
import { resetPeeksForTests } from '../src/store/usePeekStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { OutlineItem, ReaderPreferences } from '../src/types';

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    render() { return Promise.resolve(); }
    update() {}
    cancel() {}
  },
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
    getPage: async (number: number) => ({
      rotate: 0,
      streamTextContent: () => new ReadableStream(),
      getViewport: ({ scale, rotation }: { scale: number; rotation: number }) => ({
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
    searchMatches: [] as IndexedMatch[], activeMatchIndex: -1, deskOpen: false,
  };
  const store = {
    state, setEffectiveScale: vi.fn(), setVisiblePage: vi.fn(), setPreferences: vi.fn(),
    goBack: vi.fn(), goToPage: vi.fn(), selectMatch: vi.fn(),
  };
  const viewer = () => <div className="app-shell">
    <ReaderContext.Provider value={{ ...store } as unknown as ReaderStoreValue}>
      <PdfViewer opened={opened} />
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

describe('Phase 13 spatial (fly-to) jumps', () => {
  it('flies across more than two pages: shrink, instant scroll at 100ms, grow back, warmup paused throughout', async () => {
    const pdf = mockDocument(12);
    const viewer = openViewer(pdf.opened);
    await settle();
    const firstPageRenders = pdf.rendersOf(1);
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
    animations.length = 0;

    viewer.jump(9);
    expect(isPaneJumping('viewer-1')).toBe(true);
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
    expect(isPaneJumping('viewer-1')).toBe(true);

    await act(async () => { await vi.advanceTimersByTimeAsync(FLY_IN_MS); });
    expect(isPaneJumping('viewer-1')).toBe(false);
    // Transform and opacity only: the page that was on screen was never drawn again.
    expect(pdf.rendersOf(1)).toBe(firstPageRenders);
    expect(FLY_OUT_MS + FLY_IN_MS).toBeLessThanOrEqual(320);
  });

  it('leaves a return capsule at the departure page that steps back through history', async () => {
    const pdf = mockDocument(12);
    const viewer = openViewer(pdf.opened);
    await settle();
    viewer.jump(9);
    await settle();
    const marker = viewer.page(1).querySelector<HTMLButtonElement>('.jump-origin-marker');
    expect(marker).not.toBeNull();
    expect(marker).toHaveAccessibleName('Return to where you left page 1');
    fireEvent.click(marker!);
    expect(viewer.store.goBack).toHaveBeenCalledOnce();
    expect(viewer.page(1).querySelector('.jump-origin-marker')).toBeNull();
  });

  it('clears the capsule on returning, leaves none for history steps, and lets it fade after two minutes', async () => {
    const pdf = mockDocument(20);
    const viewer = openViewer(pdf.opened);
    await settle();
    viewer.jump(10);
    await settle();
    expect(viewer.page(1).querySelector('.jump-origin-marker')).not.toBeNull();
    viewer.jump(1, { fromHistory: true, anchorY: 0.5 });
    await settle();
    expect(viewer.container.querySelector('.jump-origin-marker')).toBeNull();

    viewer.jump(15);
    await settle();
    expect(viewer.page(1).querySelector('.jump-origin-marker')).not.toBeNull();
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
    expect(isPaneJumping('viewer-1')).toBe(false);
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
    expect(isPaneJumping('viewer-1')).toBe(false);
    expect(animations.some(({ element }) => element === viewer.stack())).toBe(false);
    expect(scrollCalls()).toEqual([[expect.objectContaining({ behavior: 'instant' })]]);
    expect(viewer.container.querySelector('.journey-rail')).toBeNull();
    await settle();
    expect(viewer.page(1).querySelector('.jump-origin-marker')).not.toBeNull();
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
    expect(hits[1]).toHaveAttribute('title', 'Match on page 11: second hit');
    expect(rail.querySelectorAll('.margin-mark[data-kind="section"]')).toHaveLength(1);
    fireEvent.click(hits[1]);
    expect(viewer.store.selectMatch).toHaveBeenCalledWith(1);
    fireEvent.click(rail.querySelector<HTMLElement>('.margin-mark[data-kind="section"]')!);
    expect(viewer.store.goToPage).toHaveBeenCalledWith(6, undefined);
    expect(rail.querySelector('.margin-map-viewport')).not.toBeNull();
  });

  it('is absent when turned off and shows only around scrolling on touch screens', async () => {
    const pdf = mockDocument(6);
    const off = openViewer(pdf.opened, { ambience: { ...DEFAULT_AMBIENCE, marginMap: false } });
    await settle();
    expect(off.container.querySelector('.margin-map')).toBeNull();
    off.unmount();

    const root = { current: document.createElement('div') };
    const touch = render(<MarginMap opened={pdf.opened} offsets={{ tops: [0, 170], heights: [160, 160], total: 330 }}
      railHeight={600} topInset={0} root={root} matches={matches} touch paneScrollKey="touch-pane" onNavigate={vi.fn()} />);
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
