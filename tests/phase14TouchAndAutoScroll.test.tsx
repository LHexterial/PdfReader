// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Profiler } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { AutoScrollControl } from '../src/components/reading/AutoScrollControl';
import {
  getAutoScroll, resetAutoScrollForTests, resumeAutoScroll, setAutoScrollSpeed, startAutoScroll, stopAutoScroll,
} from '../src/components/viewer/autoScrollState';
import { PdfViewer } from '../src/components/viewer/PdfViewer';
import { isPaneScrolling, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import {
  DIMMER_MAX_ALPHA, dimmerAlpha, isDimmerStart, readDimmerAlpha, TouchDimmer,
} from '../src/components/viewer/TouchDimmer';
import { AUTO_SCROLL_MAX_FRAME_MS, createAutoScroller } from '../src/components/viewer/useAutoScroll';
import { TAP_ZONE_RATIO, tapZoneAt } from '../src/components/viewer/useTouchGestures';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import type { IndexedMatch } from '../src/core/pdf/search';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { NavigationState, OpenDocument } from '../src/store/readerState';
import { closePeek, showPeek } from '../src/store/usePeekStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { ReaderPreferences, ResolvedAmbience } from '../src/types';
import { haptic, HAPTIC_THROTTLE_MS, resetHapticsForTests, setHapticsEnabled } from '../src/utils/haptics';
import { getReaderShortcut } from '../src/utils/shortcuts';

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    textDivs = [];
    async render() {}
    update() {}
    cancel() {}
  },
}));
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 4,
      getOutline: async () => null,
      getPage: async () => ({
        rotate: 0,
        getViewport: ({ scale = 1, rotation = 0 } = {}) => ({ width: 600 * scale, height: 800 * scale, scale, rotation, userUnit: 1 }),
        render: () => ({ promise: Promise.resolve(), cancel() {} }),
        streamTextContent: () => new ReadableStream(),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => {},
  }),
}));

let coarse = true;
let reducedMotion = false;
const animations: Array<{ element: Element; keyframes: Keyframe[] }> = [];
const scrollBy = vi.fn();
const vibrate = vi.fn();

beforeEach(() => {
  coarse = true;
  reducedMotion = false;
  animations.length = 0;
  localStorage.clear();
  resetAutoScrollForTests();
  resetHapticsForTests();
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)' ? coarse : query.includes('reduced-motion') ? reducedMotion : false,
    addEventListener() {}, removeEventListener() {},
  }));
  vi.stubGlobal('navigator', { ...navigator, vibrate });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(5000);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
    return this.matches('.reader-scroll') ? new DOMRect(0, 0, 1000, 800) : new DOMRect(0, 0, 600, 800);
  });
  HTMLElement.prototype.scrollTo = vi.fn();
  HTMLElement.prototype.scrollBy = scrollBy;
  HTMLElement.prototype.animate = vi.fn(function animate(this: Element, keyframes: Keyframe[]) {
    animations.push({ element: this, keyframes });
    return { cancel: vi.fn(), finished: new Promise(() => {}) } as unknown as Animation;
  });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
});

afterEach(() => {
  cleanup();
  closePeek();
  resetScrollActivity();
  pageRenderCache.clearAll();
  stopAutoScroll();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollBy');
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  scrollBy.mockReset();
  vibrate.mockReset();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mockDocument(numPages: number) {
  const renders = vi.fn((_page: number) => ({ promise: Promise.resolve(), cancel: vi.fn() }));
  const doc = {
    numPages,
    getOutline: async () => null,
    getPage: async (number: number) => ({
      rotate: 0,
      streamTextContent: () => new ReadableStream(),
      getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => ({
        width: 600 * scale, height: 800 * scale, rotation, scale, userUnit: 1,
      }),
      render: () => renders(number),
      getAnnotations: async () => [],
    }),
  };
  const opened: OpenDocument = {
    instance: 1, pdfDoc: doc as unknown as PDFDocumentProxy, rawBytes: new Uint8Array(),
    docMeta: { id: 'touch', name: 'Touch.pdf', size: 1, lastPage: 1, numPages, lastOpenedAt: 1 },
    pages: Array.from({ length: numPages }, () => ({ width: 600, height: 800, rotation: 0 })), outline: [],
  };
  return { opened, rendersOf: (page: number) => renders.mock.calls.filter(([number]) => number === page).length };
}

function openViewer(opened: OpenDocument, ambience: Partial<ResolvedAmbience>, currentPage = 1) {
  const state = {
    preferences: { ...DEFAULT_PREFERENCES, fitMode: 'manual', ambience: { ...DEFAULT_AMBIENCE, ...ambience } } as ReaderPreferences,
    currentPage, navigation: { sequence: 1, matchId: null } as NavigationState,
    searchMatches: [] as IndexedMatch[], activeMatchIndex: -1, deskOpen: false, activeWindowId: 'pane-a',
  };
  const store = {
    state, setEffectiveScale: vi.fn(), setVisiblePage: vi.fn(), setPreferences: vi.fn(),
    goBack: vi.fn(), goToPage: vi.fn(), selectMatch: vi.fn(), focusWindow: vi.fn(),
  };
  const onImmersiveTap = vi.fn();
  const onRender = vi.fn();
  const view = render(<div className="app-shell">
    <ReaderContext.Provider value={{ ...store } as unknown as ReaderStoreValue}>
      <Profiler id="viewer" onRender={onRender}>
        <PdfViewer opened={opened} windowId="pane-a" onImmersiveTap={onImmersiveTap} />
      </Profiler>
    </ReaderContext.Provider>
    <TouchDimmer enabled={Boolean(ambience.edgeDimmer)} />
  </div>);
  const scroll = () => view.container.querySelector<HTMLElement>('.reader-scroll')!;
  return {
    ...view, store, scroll, onImmersiveTap, onRender,
    stack: () => view.container.querySelector<HTMLElement>('.page-stack')!,
    page: (number: number) => scroll().querySelector<HTMLElement>(`[data-page-number="${number}"]`)!,
  };
}

const settle = async () => {
  for (let index = 0; index < 4; index++) await act(async () => { await vi.advanceTimersByTimeAsync(20); });
};

function tap(target: Element, clientX: number, clientY = 400) {
  const touch = { identifier: 1, clientX, clientY };
  fireEvent.touchStart(target, { touches: [touch] });
  fireEvent.touchEnd(target, { touches: [], changedTouches: [touch] });
}

/** A single tap waits out the double-tap window before it acts. */
const afterTap = () => act(async () => { await vi.advanceTimersByTimeAsync(300); });
const bounces = (stack: Element) => animations.filter(({ element }) => element === stack);

describe('Phase 14 tap zones', () => {
  it('maps the outer 22% on each side to previous / next', () => {
    const bounds = { left: 100, width: 1000 };
    expect(TAP_ZONE_RATIO).toBe(0.22);
    expect(tapZoneAt(bounds, 100)).toBe('prev');
    expect(tapZoneAt(bounds, 320)).toBe('prev');
    expect(tapZoneAt(bounds, 321)).toBeUndefined();
    expect(tapZoneAt(bounds, 600)).toBeUndefined();
    expect(tapZoneAt(bounds, 880)).toBe('next');
    expect(tapZoneAt(bounds, 1100)).toBe('next');
    expect(tapZoneAt(bounds, 1101)).toBeUndefined();
    expect(tapZoneAt({ left: 0, width: 0 }, 0)).toBeUndefined();
  });

  it('turns a screen with a 10% overlap, bounces with a light buzz at the start, and never redraws pages', async () => {
    vi.useFakeTimers();
    const pdf = mockDocument(4);
    const viewer = openViewer(pdf.opened, { tapZones: 'screen' });
    await settle();
    const firstPageRenders = pdf.rendersOf(1);

    tap(viewer.page(1), 950);
    await afterTap();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 720, behavior: 'smooth' });

    // Already at the top: the previous zone nudges the pages 6px and back instead.
    tap(viewer.page(1), 40);
    await afterTap();
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(bounces(viewer.stack()).at(-1)?.keyframes).toEqual([
      { transform: 'translateY(0)' }, { transform: 'translateY(6px)' }, { transform: 'translateY(0)' },
    ]);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(8);

    // At the very end the next zone bounces the other way.
    viewer.scroll().scrollTop = 4200;
    tap(viewer.page(1), 950);
    await afterTap();
    expect(bounces(viewer.stack()).at(-1)?.keyframes[1]).toEqual({ transform: 'translateY(-6px)' });

    // Reduced motion: an instant turn and no bounce animation.
    reducedMotion = true;
    viewer.scroll().scrollTop = 1000;
    tap(viewer.page(1), 40);
    await afterTap();
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -720, behavior: 'instant' });
    expect(pdf.rendersOf(1)).toBe(firstPageRenders);
  });

  it('keeps links > annotations > a live selection > edge zones > the centre, and a double tap still zooms', async () => {
    vi.useFakeTimers();
    const pdf = mockDocument(4);
    const viewer = openViewer(pdf.opened, { tapZones: 'screen' });
    await settle();
    const page = viewer.page(1);
    const link = Object.assign(document.createElement('a'), { className: 'pdf-link-hotspot' });
    const marker = Object.assign(document.createElement('button'), { className: 'annotation-marker' });
    page.append(link, marker);

    tap(link, 950);
    tap(marker, 950);
    await afterTap();
    expect(scrollBy).not.toHaveBeenCalled();

    const selection = vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false } as Selection);
    tap(page, 950);
    await afterTap();
    expect(scrollBy).not.toHaveBeenCalled();
    selection.mockRestore();

    tap(page, 500);
    await afterTap();
    expect(viewer.onImmersiveTap).toHaveBeenCalledOnce();
    expect(scrollBy).not.toHaveBeenCalled();

    // Two quick taps in a zone zoom instead of turning twice.
    tap(page, 950);
    tap(page, 952);
    await afterTap();
    expect(scrollBy).not.toHaveBeenCalled();
    expect(viewer.store.setPreferences).toHaveBeenCalled();
  });

  it('turns whole pages in page mode and leaves edge taps alone when tap zones are off', async () => {
    vi.useFakeTimers();
    const pdf = mockDocument(4);
    const paged = openViewer(pdf.opened, { tapZones: 'page' }, 2);
    await settle();
    tap(paged.page(1), 950);
    await afterTap();
    expect(paged.store.goToPage).toHaveBeenLastCalledWith(3, undefined, undefined, true, 'pane-a');
    tap(paged.page(1), 30);
    await afterTap();
    expect(paged.store.goToPage).toHaveBeenLastCalledWith(1, undefined, undefined, true, 'pane-a');
    paged.unmount();

    // The input is a real touch even when the primary pointer on a hybrid device is fine.
    coarse = false;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 760px)', addEventListener() {}, removeEventListener() {},
    }));
    const last = openViewer(mockDocument(4).opened, { tapZones: 'page' }, 4);
    await settle();
    tap(last.page(1), 950);
    await afterTap();
    expect(last.store.goToPage).not.toHaveBeenCalled();
    expect(bounces(last.stack())).toHaveLength(1);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(8);
    last.unmount();

    const off = openViewer(mockDocument(4).opened, { tapZones: 'off' });
    await settle();
    tap(off.page(1), 950);
    await afterTap();
    expect(scrollBy).not.toHaveBeenCalled();
    expect(off.store.goToPage).not.toHaveBeenCalled();
    expect(off.onImmersiveTap).not.toHaveBeenCalled();
  });

  it('uses the first edge tap to dismiss a peek and the next tap to turn the page', async () => {
    vi.useFakeTimers();
    const { opened } = mockDocument(4);
    const viewer = openViewer(opened, { tapZones: 'screen' });
    await settle();
    await act(async () => {
      await import('../src/components/viewer/PeekCard');
      showPeek({
        windowId: 'pane-a', docInstance: opened.instance, subject: { kind: 'external', url: 'https://example.com' },
        anchor: { left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20 }, trigger: 'touch',
      });
    });
    expect(document.querySelector('.peek-card')).toBeInTheDocument();
    const page = viewer.page(1);
    fireEvent.pointerDown(page, { pointerType: 'touch', pointerId: 1 });
    tap(page, 950);
    await afterTap();
    expect(document.querySelector('.peek-card')).toBeNull();
    expect(scrollBy).not.toHaveBeenCalled();
    tap(page, 950);
    await afterTap();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 720, behavior: 'smooth' });
  });
});

describe('Phase 14 edge dimmer', () => {
  function touch(type: 'touchStart' | 'touchMove' | 'touchEnd', target: Element, x: number, y: number, timeStamp: number) {
    const touches = type === 'touchEnd' ? [] : [{ identifier: 1, clientX: x, clientY: y }];
    const event = createEvent[type](target, { touches, changedTouches: [{ identifier: 1, clientX: x, clientY: y }] });
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    fireEvent(target, event);
    return event;
  }

  function renderDimmer() {
    vi.stubGlobal('innerWidth', 400);
    vi.stubGlobal('innerHeight', 800);
    const view = render(<main className="reader-scroll"><TouchDimmer enabled /></main>);
    return { ...view, reader: view.container.querySelector('main')!, veil: () => view.container.querySelector<HTMLElement>('.touch-dimmer') };
  }

  it('only starts 28–64px inside the right edge and maps a half-screen swipe to the full range', () => {
    expect(isDimmerStart(372, 400)).toBe(true);
    expect(isDimmerStart(336, 400)).toBe(true);
    expect(isDimmerStart(380, 400)).toBe(false);
    expect(isDimmerStart(330, 400)).toBe(false);
    expect(dimmerAlpha(0, 200, 800)).toBe(0.3);
    expect(dimmerAlpha(0.3, -1000, 800)).toBe(0);
    expect(dimmerAlpha(0.5, 1000, 800)).toBe(DIMMER_MAX_ALPHA);
  });

  it('dims on a vertical swipe, shows the level, and remembers it on this device', async () => {
    vi.useFakeTimers();
    const { reader, veil, container, unmount } = renderDimmer();
    expect(veil()).toBeNull();
    touch('touchStart', reader, 360, 300, 0);
    touch('touchMove', reader, 361, 310, 30);
    const move = touch('touchMove', reader, 362, 500, 60);
    expect(move.defaultPrevented).toBe(true);
    expect(veil()!.style.opacity).toBe('0.3');
    expect(screen.getByRole('status')).toHaveTextContent('Brightness 70%');
    touch('touchEnd', reader, 362, 500, 90);
    expect(localStorage.getItem('lexipdf-touch-dim')).toBe('0.3');
    await act(async () => { await vi.advanceTimersByTimeAsync(800); });
    expect(container.querySelector('.touch-dimmer-hud')).not.toHaveAttribute('data-visible');

    // Up brightens again.
    touch('touchStart', reader, 360, 500, 1000);
    touch('touchMove', reader, 360, 300, 1040);
    expect(veil()).toBeNull();
    touch('touchEnd', reader, 360, 300, 1060);
    expect(localStorage.getItem('lexipdf-touch-dim')).toBeNull();

    localStorage.setItem('lexipdf-touch-dim', '0.45');
    unmount();
    expect(readDimmerAlpha()).toBe(0.45);
    const again = renderDimmer();
    expect(again.veil()!.style.opacity).toBe('0.45');
  });

  it('lets horizontal, late-deciding and edge-hugging swipes scroll normally', () => {
    const { reader, veil } = renderDimmer();
    touch('touchStart', reader, 360, 300, 0);
    expect(touch('touchMove', reader, 330, 306, 40).defaultPrevented).toBe(false);
    touch('touchStart', reader, 360, 300, 100);
    touch('touchMove', reader, 360, 302, 150);
    expect(touch('touchMove', reader, 360, 400, 260).defaultPrevented).toBe(false);
    touch('touchStart', reader, 390, 300, 300);
    expect(touch('touchMove', reader, 390, 450, 320).defaultPrevented).toBe(false);
    expect(veil()).toBeNull();
  });

  it('consumes a short dimmer nudge in the next-page zone without also turning the page', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('innerWidth', 1000);
    const viewer = openViewer(mockDocument(4).opened, { tapZones: 'screen', edgeDimmer: true });
    await settle();
    const page = viewer.page(1);
    touch('touchStart', page, 960, 300, 0);
    expect(touch('touchMove', page, 960, 310, 30).defaultPrevented).toBe(true);
    expect(touch('touchEnd', page, 960, 310, 50).defaultPrevented).toBe(true);
    await afterTap();
    expect(readDimmerAlpha()).toBeGreaterThan(0);
    expect(scrollBy).not.toHaveBeenCalled();
    tap(page, 960);
    await afterTap();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 720, behavior: 'smooth' });
  });
});

describe('Phase 14 auto-scroll', () => {
  function element(scrollTop = 0, scrollHeight = 100_000) {
    return { scrollTop, clientHeight: 800, scrollHeight, contains: () => false } as unknown as HTMLElement;
  }
  function drive(scroller: ReturnType<typeof createAutoScroller>, frames: number, step = 1000 / 60, start = 0) {
    let now = start;
    for (let index = 0; index < frames && scroller.isRunning(); index++) {
      scroller.frame(now);
      now += step;
    }
    return now;
  }
  const manualFrames = { requestFrame: () => 1, cancelFrame: () => {} };

  it('accumulates sub-pixel steps without drift, skips long frame gaps and reports pane scrolling', () => {
    vi.useFakeTimers();
    const node = element();
    const scroller = createAutoScroller(node, { getSpeed: () => 30, paneId: 'pane-x', ...manualFrames });
    scroller.start();
    // Ten minutes at 30 px/s with 60 fps frames lands on 18 000 px (± one frame's worth).
    drive(scroller, 36_000);
    expect(node.scrollTop).toBeGreaterThanOrEqual(17_999);
    expect(node.scrollTop).toBeLessThanOrEqual(18_000);
    expect(isPaneScrolling('pane-x')).toBe(true);

    const slow = element();
    const crawler = createAutoScroller(slow, { getSpeed: () => 10, paneId: 'pane-y', ...manualFrames });
    crawler.start();
    // 64 frames of 15.625ms (exact in binary) make one second.
    const end = drive(crawler, 65, 1000 / 64);
    expect(slow.scrollTop).toBe(10);
    // A long stall (background tab) is not caught up with a jump.
    crawler.frame(end + AUTO_SCROLL_MAX_FRAME_MS + 400);
    expect(slow.scrollTop).toBe(10);
  });

  it('stops at the end of the document and pauses for overlays', () => {
    const onEnd = vi.fn();
    const near = element(190, 1000);
    const scroller = createAutoScroller(near, { getSpeed: () => 240, paneId: 'p', onEnd, ...manualFrames });
    scroller.start();
    drive(scroller, 10);
    expect(onEnd).toHaveBeenCalledOnce();
    expect(scroller.isRunning()).toBe(false);
    // The browser clamps the last step; the scroller only has to notice it reached the end.
    expect(near.scrollTop).toBeGreaterThanOrEqual(199);

    const onBlocked = vi.fn();
    let blocked = false;
    const held = createAutoScroller(element(), { getSpeed: () => 60, paneId: 'p', isBlocked: () => blocked, onBlocked, ...manualFrames });
    held.start();
    drive(held, 5);
    blocked = true;
    drive(held, 30, 1000 / 60, 100);
    expect(onBlocked).toHaveBeenCalledOnce();
    expect(held.isRunning()).toBe(false);
  });

  it('pauses on touch, wheel, keyboard paging, a text selection or a hidden page, without extra redraws', async () => {
    vi.useFakeTimers();
    coarse = false;
    const pdf = mockDocument(4);
    const viewer = openViewer(pdf.opened, {});
    await settle();
    const firstPageRenders = pdf.rendersOf(1);
    const pauseWith = async (trigger: () => void) => {
      resumeAutoScroll();
      await settle();
      expect(getAutoScroll().playing).toBe(true);
      trigger();
      expect(getAutoScroll().playing).toBe(false);
      expect(getAutoScroll().active).toBe(true);
    };
    act(() => startAutoScroll());
    await settle();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(viewer.scroll().scrollTop).toBeGreaterThan(0);
    await pauseWith(() => fireEvent.touchStart(viewer.scroll(), { touches: [{ identifier: 1, clientX: 5, clientY: 5 }] }));
    await pauseWith(() => fireEvent.wheel(viewer.scroll(), { deltaY: 40 }));
    await pauseWith(() => fireEvent.keyDown(window, { key: 'PageDown' }));
    await pauseWith(() => {
      const cancelFrame = vi.spyOn(window, 'cancelAnimationFrame');
      // Dispatch without Testing Library's act wrapper to inspect the input handler before React commits.
      act(() => {
        viewer.page(1).dispatchEvent(new Event('selectstart', { bubbles: true }));
        expect(cancelFrame).toHaveBeenCalled();
      });
    });
    await pauseWith(() => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(pdf.rendersOf(1)).toBe(firstPageRenders);
  });

  it('cancels the wheel glide when auto-scroll starts or resumes', async () => {
    vi.useFakeTimers();
    const viewer = openViewer(mockDocument(4).opened, {});
    await settle();
    const scroll = viewer.scroll();
    const wheel = () => fireEvent.wheel(scroll, { deltaMode: 1, deltaY: 8 });

    expect(wheel()).toBe(false); // A mouse wheel starts a glide.
    act(() => startAutoScroll());
    await act(async () => { await vi.advanceTimersByTimeAsync(64); });
    expect(scroll.scrollTop).toBeGreaterThan(0);
    expect(scroll.scrollTop).toBeLessThan(4); // Only auto-scroll advances.

    expect(wheel()).toBe(false); // A second wheel event pauses auto-scroll and starts another glide.
    expect(getAutoScroll().playing).toBe(false);
    const beforeResume = scroll.scrollTop;
    act(() => resumeAutoScroll());
    await act(async () => { await vi.advanceTimersByTimeAsync(64); });
    expect(scroll.scrollTop - beforeResume).toBeGreaterThan(0);
    expect(scroll.scrollTop - beforeResume).toBeLessThan(4);
  });

  it('reads slider speed on the next frame without re-rendering the viewer', async () => {
    vi.useFakeTimers();
    const viewer = openViewer(mockDocument(4).opened, {});
    await settle();
    act(() => startAutoScroll());
    await act(async () => { await vi.advanceTimersByTimeAsync(64); });
    const scroll = viewer.scroll();
    const before = scroll.scrollTop;
    viewer.onRender.mockClear();
    act(() => setAutoScrollSpeed(240));
    expect(viewer.onRender).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(64); });
    expect(scroll.scrollTop - before).toBeGreaterThan(10);
  });

  it('repositions the control when the active split changes without resizing either pane', () => {
    vi.stubGlobal('innerWidth', 1000);
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function rect(this: HTMLElement) {
      return this.id === 'left' ? new DOMRect(0, 0, 450, 800) : new DOMRect(460, 0, 500, 800);
    });
    const split = (activeWindowId: string) => <>
      <div id="left" className="reader-scroll" data-active-window={activeWindowId === 'left' || undefined} />
      <div id="right" className="reader-scroll" data-active-window={activeWindowId === 'right' || undefined} />
      <AutoScrollControl scale={1} activeWindowId={activeWindowId} />
    </>;
    const view = render(split('left'));
    const control = screen.getByRole('group', { name: 'Auto-scroll controls' });
    expect(control.style.getPropertyValue('--auto-scroll-pane-right')).toBe('550px');
    view.rerender(split('right'));
    expect(control.style.getPropertyValue('--auto-scroll-pane-right')).toBe('40px');
  });
});

describe('Phase 14 keys, haptics and the Android contract', () => {
  function key(pressed: string, init: KeyboardEventInit = {}, target: EventTarget = document) {
    const event = new KeyboardEvent('keydown', { key: pressed, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return getReaderShortcut(event);
  }

  it('maps Shift+A and Space, leaving Space alone on buttons and while repeating', () => {
    expect(key('A', { shiftKey: true })).toEqual({ command: 'toggle-auto-scroll' });
    expect(key('A', { shiftKey: true, repeat: true })).toBeUndefined();
    expect(key('a', { shiftKey: true, ctrlKey: true })).toBeUndefined();
    expect(key(' ')).toEqual({ command: 'auto-scroll-space' });
    expect(key(' ', { repeat: true })).toBeUndefined();
    const button = document.body.appendChild(document.createElement('button'));
    expect(key(' ', {}, button)).toBeUndefined();
    button.remove();
  });

  it('vibrates only on touch devices with the API, throttled per kind, and honours the setting', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    haptic('light');
    haptic('light');
    haptic('selection');
    expect(vibrate.mock.calls).toEqual([[8], [12]]);
    vi.mocked(performance.now).mockReturnValue(1000 + HAPTIC_THROTTLE_MS);
    haptic('light');
    expect(vibrate).toHaveBeenCalledTimes(3);
    setHapticsEnabled(false);
    vi.mocked(performance.now).mockReturnValue(5000);
    haptic('success');
    expect(vibrate).toHaveBeenCalledTimes(3);
    setHapticsEnabled(true);
    coarse = false;
    haptic('success');
    expect(vibrate).toHaveBeenCalledTimes(3);
    // iOS Safari has no Vibration API: silently nothing.
    coarse = true;
    vi.stubGlobal('navigator', { ...navigator, vibrate: undefined });
    expect(() => haptic('success')).not.toThrow();
  });

  async function openAppReader() {
    coarse = false;
    const db = await getDatabase();
    await Promise.all(['documents', 'documentBlobs', 'settings', 'annotations', 'bookmarks', 'vocab'].map((store) =>
      db.clear(store as 'documents')));
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
    render(<App />);
    const input = await screen.findByLabelText('Select a PDF');
    const shell = document.querySelector('.app-shell')!;
    expect(shell).toHaveAttribute('data-reader-open', 'false');
    expect(shell).toHaveAttribute('data-volume-keys', 'off');
    expect(shell).toHaveAttribute('data-auto-scroll', 'off');

    const bytes = new Uint8Array([214]);
    const file = new File([bytes], 'Scroll.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(shell).toHaveAttribute('data-reader-open', 'true'));
    await waitFor(() => expect(document.querySelector('.reader-scroll [data-page-number="1"]')).toBeInTheDocument());
    return { shell, reader: shell.querySelector<HTMLElement>('.reader-scroll')! };
  }

  it('drives auto-scroll from the keyboard and exposes the read-only data-* contract', async () => {
    const { shell } = await openAppReader();
    fireEvent.keyDown(document.body, { key: 'A', shiftKey: true });
    expect(shell).toHaveAttribute('data-auto-scroll', 'on');
    expect(await screen.findByRole('button', { name: 'Pause auto-scroll' })).toBeInTheDocument();
    expect(document.querySelector('.auto-scroll-control')).toHaveTextContent('≈');
    // Escape (also what the Android back key sends) stops it before anything else.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(shell).toHaveAttribute('data-auto-scroll', 'off');
    await waitFor(() => expect(document.querySelector('.auto-scroll-control')).toBeNull());
  });

  it('uses Space to pause and resume active auto-scroll, then restores hand-pan after Escape', async () => {
    const { reader } = await openAppReader();
    const space = { key: ' ', code: 'Space' };
    fireEvent.keyDown(reader, { key: 'A', shiftKey: true });
    expect(await screen.findByRole('button', { name: 'Pause auto-scroll' })).toBeInTheDocument();

    expect(fireEvent.keyDown(reader, space)).toBe(false);
    expect(screen.getByRole('button', { name: 'Resume auto-scroll' })).toBeInTheDocument();
    expect(reader).not.toHaveAttribute('data-pan');
    fireEvent.keyUp(reader, space);

    expect(fireEvent.keyDown(reader, space)).toBe(false);
    expect(screen.getByRole('button', { name: 'Pause auto-scroll' })).toBeInTheDocument();
    expect(reader).not.toHaveAttribute('data-pan');
    fireEvent.keyUp(reader, space);

    fireEvent.keyDown(reader, { key: 'Escape' });
    expect(getAutoScroll().active).toBe(false);
    expect(fireEvent.keyDown(reader, space)).toBe(false);
    expect(reader).toHaveAttribute('data-pan', 'grab');
    fireEvent.keyUp(reader, space);
    expect(reader).not.toHaveAttribute('data-pan');
  });
});
