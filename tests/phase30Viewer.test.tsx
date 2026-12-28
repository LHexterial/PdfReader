// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PdfViewer } from '../src/components/viewer/PdfViewer';
import { afterPaneZoom, PageSettle } from '../src/components/viewer/pageSettle';
import { clearPaneZooming, isPaneZooming, markPaneZooming, resetScrollActivity, setSplitResizing } from '../src/components/viewer/scrollActivity';
import { dockMoves } from '../src/core/notebook/layout';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import type { IndexedMatch } from '../src/core/pdf/search';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { NavigationState, OpenDocument } from '../src/store/readerState';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { ReaderPreferences } from '../src/types';
import { DURATION, EASING } from '../src/utils/motionTokens';

vi.mock('pdfjs-dist', () => ({
  TextLayer: class { textDivs = []; render() { return Promise.resolve(); } update() {} cancel() {} },
}));

const PANE = { width: 1000, height: 800 };
const LINE = PANE.height * .38;
const PAGES = 12;
interface Played { element: HTMLElement; keyframes: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void; cancel: ReturnType<typeof vi.fn> }
let played: Played[] = [];
let reducedMotion = false;
let resizePane = () => {};
/** How far a running glide still draws the pages from their layout, as the browser would report it. */
let drawnShift = 0;
/** Browsers settle on whole device pixels. */
let wholePixels = false;
const pane = { ...PANE };
/** Room the shell's grid gives to open side panels; it changes with the shell's attribute, inside React's commit. */
const docked = { left: 0, right: 0, top: 0 };
/** Room the notebook or study sheet takes beside or below the pages. It opens and closes in a commit of its own. */
const dockRoom = { right: 0, bottom: 0 };
const shellPanels = () => (document.querySelector<HTMLElement>('.app-shell')?.dataset.panels ?? '').split(':');
/** Focus mode: no panels, and the pane reaches up into the top bar's room. */
const focusMode = () => shellPanels()[2] === 'true';
const paneLeft = () => shellPanels()[0] === 'true' && !focusMode() ? docked.left : 0;
const paneWidth = () => pane.width - paneLeft() - (shellPanels()[1] === 'true' && !focusMode() ? docked.right : 0) - dockRoom.right;
const paneTop = () => focusMode() ? 0 : docked.top;
const paneHeight = () => pane.height - paneTop() - dockRoom.bottom;

beforeEach(() => {
  vi.useFakeTimers();
  played = [];
  reducedMotion = false;
  drawnShift = 0;
  wholePixels = false;
  Object.assign(pane, PANE);
  Object.assign(docked, { left: 0, right: 0, top: 0 });
  Object.assign(dockRoom, { right: 0, bottom: 0 });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { this.callback = callback; }
    callback: () => void;
    observe(node: Element) { if (node.matches('.reader-scroll')) resizePane = this.callback; }
    disconnect() {}
  });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') ? reducedMotion : false, addEventListener() {}, removeEventListener() {},
  }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(paneWidth);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(paneHeight);
  // One column of pages laid out from their real style sizes, 24px from the top and 20px apart.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
    const scroll = this.closest<HTMLElement>('.reader-scroll');
    if (!scroll || this === scroll) return new DOMRect(paneLeft(), paneTop(), paneWidth(), paneHeight());
    const pages = [...scroll.querySelectorAll<HTMLElement>('.pdf-page')];
    const page = this.matches('.page-row') ? this.querySelector<HTMLElement>('.pdf-page')! : this;
    const index = pages.indexOf(page);
    if (index < 0) return new DOMRect(0, 100_000, 0, 0);
    const width = parseFloat(page.style.width);
    const height = parseFloat(page.style.height);
    const top = paneTop() + 24 + index * (height + 20) - scroll.scrollTop + drawnShift;
    return this === page ? new DOMRect(paneLeft() + (paneWidth() - width) / 2 - scroll.scrollLeft, top, width, height)
      : new DOMRect(paneLeft() - scroll.scrollLeft, top, paneWidth(), height);
  });
  HTMLElement.prototype.scrollTo = vi.fn(function scroll(this: HTMLElement, options: ScrollToOptions) {
    const top = options.top ?? this.scrollTop;
    this.scrollTop = wholePixels ? Math.round(top) : top;
    this.scrollLeft = options.left ?? this.scrollLeft;
  }) as typeof HTMLElement.prototype.scrollTo;
  HTMLElement.prototype.animate = vi.fn(function animate(this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    let finish = () => {};
    const finished = new Promise<void>((resolve) => { finish = resolve; });
    const cancel = vi.fn();
    if (this.matches('.page-row')) played.push({ element: this, keyframes, options, finish, cancel });
    return { cancel, finished } as unknown as Animation;
  }) as typeof HTMLElement.prototype.animate;
});

afterEach(() => {
  cleanup();
  resetScrollActivity();
  pageRenderCache.clearAll();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openViewer(preferences: Partial<ReaderPreferences> = {}) {
  const renders = vi.fn((_page: number) => ({ promise: Promise.resolve(), cancel: vi.fn() }));
  const doc = {
    numPages: PAGES, getOutline: async () => null,
    getPage: async (number: number) => ({
      rotate: 0, streamTextContent: () => new ReadableStream(), getAnnotations: async () => [],
      getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => ({
        width: 600 * scale, height: 800 * scale, rotation, scale, userUnit: 1,
      }),
      render: () => renders(number),
    }),
  };
  const opened: OpenDocument = {
    instance: 1, pdfDoc: doc as unknown as PDFDocumentProxy, rawBytes: new Uint8Array(), outline: [],
    docMeta: { id: 'glide', name: 'Glide.pdf', size: 1, lastPage: 1, numPages: PAGES, lastOpenedAt: 1 },
    pages: Array.from({ length: PAGES }, () => ({ width: 600, height: 800, rotation: 0 })),
  };
  const state = {
    preferences: { ...DEFAULT_PREFERENCES, fitMode: 'manual', scale: 1, ...preferences } as ReaderPreferences,
    currentPage: 1, navigation: { sequence: 1, matchId: null } as NavigationState,
    searchMatches: [] as IndexedMatch[], activeMatchIndex: -1, deskOpen: false, activeWindowId: 'pane-a', focused: false,
  };
  const store = {
    state, setEffectiveScale: vi.fn(), setVisiblePage: vi.fn(), setPreferences: vi.fn(),
    goBack: vi.fn(), goToPage: vi.fn(), selectMatch: vi.fn(), focusWindow: vi.fn(),
  };
  const viewer = () => <div className="app-shell" data-panels={`${state.preferences.leftSidebarOpen}:${state.preferences.rightInspectorOpen}:${state.focused}`}>
    <ReaderContext.Provider value={{ ...store } as unknown as ReaderStoreValue}>
      <PdfViewer opened={opened} windowId="pane-a" focused={state.focused} pillShown={!state.focused} />
    </ReaderContext.Provider>
  </div>;
  const view = render(viewer());
  const root = view.container.querySelector<HTMLElement>('.reader-scroll')!;
  await wait(100);
  const page = (number: number) => root.querySelector<HTMLElement>(`[data-page-number="${number}"]`)!;
  return {
    root, page, renders, unmount: view.unmount,
    async scrollTo(top: number) {
      // The opening scroll ends first; until then the viewer holds page tracking where it opened.
      fireEvent(root, new Event('scrollend'));
      root.scrollTop = top;
      fireEvent.scroll(root);
      fireEvent(root, new Event('scrollend'));
      await wait(300);
    },
    set(patch: Partial<ReaderPreferences>) {
      state.preferences = { ...state.preferences, ...patch };
      view.rerender(viewer());
    },
    focus(focused: boolean) {
      state.focused = focused;
      view.rerender(viewer());
    },
    zoom(scale: number) { this.set({ fitMode: 'manual', scale }); },
    jump(number: number) {
      state.currentPage = number;
      state.navigation = { sequence: state.navigation.sequence + 1, matchId: null };
      view.rerender(viewer());
    },
    /** The page point on the reading line: the page and the fraction of its height. */
    line() {
      for (let number = 1; number <= PAGES; number++) {
        const { top, bottom, height } = page(number).getBoundingClientRect();
        if (top <= LINE && bottom >= LINE) return { page: number, y: (LINE - top) / height };
      }
      return undefined;
    },
  };
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const finish = () => act(async () => { for (const { finish: done } of played) done(); });

it('holds the reading line and settles the rows in view for one short step', async () => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  const before = viewer.line()!;
  expect(before.page).toBe(4);
  viewer.zoom(1.2);
  expect(viewer.line()!.page).toBe(before.page);
  expect(viewer.line()!.y).toBeCloseTo(before.y, 6);

  // Only the rows the reader can see move, whichever is larger: before or after.
  expect(played.map(({ element }) => element.querySelector('.pdf-page')!.getAttribute('data-page-number')).sort()).toEqual(['3', '4']);
  for (const { keyframes, options } of played) {
    expect(options).toEqual({ duration: DURATION[2], easing: EASING.standard });
    expect(keyframes).toHaveLength(2);
    expect(Object.keys(keyframes[0])).toEqual(['transform']);
    expect(keyframes[1].transform).toBe('translate(0, 0) scale(1)');
  }
  const [, x, y, scale] = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(played[0].keyframes[0].transform as string)!;
  expect(Math.abs(Number(x))).toBeLessThan(.01);
  expect(Math.abs(Number(y))).toBeLessThan(.01);
  expect(Number(scale)).toBeCloseTo(1 / 1.2, 6);
  expect(isPaneZooming('pane-a')).toBe(true);
  await finish();
  expect(isPaneZooming('pane-a')).toBe(false);
  expect(played[0].element.style.transformOrigin).toBe('');
});

it('ends ten quick steps where ten slow ones end, without walking the line away', async () => {
  wholePixels = true;
  const run = async (between: () => Promise<unknown>) => {
    const viewer = await openViewer();
    await viewer.scrollTo(3111);
    const before = viewer.line()!;
    for (let step = 1; step <= 10; step++) {
      viewer.zoom(1 + step * .02);
      await between();
    }
    const after = { ...viewer.line()!, top: viewer.root.scrollTop };
    viewer.unmount();
    return { before, after };
  };
  const slow = await run(async () => { await finish(); await wait(400); });
  const quick = await run(async () => undefined);
  expect(quick.after.page).toBe(slow.after.page);
  expect(Math.abs(quick.after.top - slow.after.top)).toBeLessThanOrEqual(1);
  for (const { before, after } of [slow, quick]) expect(Math.abs(after.y - before.y) * 960).toBeLessThanOrEqual(1);
});

it('goes on from the pages on screen when a step interrupts a glide', async () => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  viewer.zoom(1.1);
  const first = [...played];
  drawnShift = 30;
  // The browser reports the shift until the first glide is cancelled.
  first[0].cancel.mockImplementation(() => { drawnShift = 0; });
  viewer.zoom(1.2);
  for (const { cancel } of first) expect(cancel).toHaveBeenCalled();
  const next = played.slice(first.length);
  expect(next[0].keyframes[0].transform).toMatch(/^translate\(-?[\d.e-]+px, 30(\.\d+)?px\)|^translate\(-?[\d.e-]+px, 29\.9\d*px\)/);
  expect(isPaneZooming('pane-a')).toBe(true);
});

it('waits with page redraws until the glide ends, then draws each visible page once', async () => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  viewer.renders.mockClear();
  viewer.zoom(1.2);
  await wait(DURATION[2]);
  expect(viewer.renders).not.toHaveBeenCalled();
  await finish();
  await wait(100);
  const drawn = viewer.renders.mock.calls.map(([number]) => number);
  expect(drawn).toContain(4);
  expect(new Set(drawn).size).toBe(drawn.length);
});

it.each(['pointerDown', 'wheel', 'touchStart'] as const)('ends at once on %s', async (type) => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  viewer.zoom(1.2);
  fireEvent[type](viewer.page(4));
  expect(played[0].cancel).toHaveBeenCalled();
  expect(isPaneZooming('pane-a')).toBe(false);
});

it('ends on a reader key but not on the key of another zoom step', async () => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  viewer.zoom(1.2);
  for (const key of ['Shift', '+', '-', '0']) fireEvent.keyDown(document.body, { key });
  expect(played[0].cancel).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: 'ArrowDown' });
  expect(played[0].cancel).toHaveBeenCalled();
});

it('ends for a jump, and leaves nothing behind when the viewer closes', async () => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  viewer.zoom(1.2);
  viewer.jump(5);
  expect(played[0].cancel).toHaveBeenCalled();
  const glides = played.length;
  viewer.zoom(1.3);
  expect(played.length).toBeGreaterThan(glides);
  viewer.unmount();
  expect(isPaneZooming('pane-a')).toBe(false);
});

it('lands in the same place without a glide under reduced motion', async () => {
  const moving = await openViewer();
  await moving.scrollTo(2300);
  moving.zoom(1.2);
  const top = moving.root.scrollTop;
  expect(played).not.toHaveLength(0);
  moving.unmount();
  played = [];
  reducedMotion = true;
  const still = await openViewer();
  await still.scrollTo(2300);
  still.zoom(1.2);
  expect(still.root.scrollTop).toBeCloseTo(top, 6);
  expect(played).toHaveLength(0);
  expect(isPaneZooming('pane-a')).toBe(false);
});

it('holds the top of the document at the very top', async () => {
  const viewer = await openViewer();
  viewer.zoom(1.2);
  expect(viewer.root.scrollTop).toBe(0);
  expect(played).not.toHaveLength(0);
});

it('holds the reading line for Fit width, at the pace of a fit', async () => {
  const viewer = await openViewer({ scale: .8 });
  await viewer.scrollTo(2300);
  const before = viewer.line()!;
  viewer.set({ fitMode: 'fit-width' });
  expect(parseFloat(viewer.page(1).style.width)).toBeGreaterThan(900);
  expect(viewer.line()!.page).toBe(before.page);
  expect(viewer.line()!.y).toBeCloseTo(before.y, 6);
  expect(played).not.toHaveLength(0);
  expect(played[0].options).toEqual({ duration: DURATION[3], easing: EASING.standard });
  // The fit commands' own keys carry a running glide on.
  for (const init of [{ key: 'w' }, { key: 'f' }, { key: 'W', shiftKey: true }]) fireEvent.keyDown(document.body, init);
  expect(played[0].cancel).not.toHaveBeenCalled();
  // Back to a zoom: the short pace again, and the same line.
  played = [];
  viewer.zoom(.8);
  expect(played[0].options.duration).toBe(DURATION[2]);
  expect(viewer.root.scrollTop).toBeCloseTo(2300, 6);
});

it('glides to Fit page without moving where it lands', async () => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  // As before Phase 30: the page that fills most of the pane is shown whole, from its top.
  viewer.set({ fitMode: 'fit-page' });
  expect(viewer.page(4).getBoundingClientRect().top).toBeCloseTo(24, 6);
  expect(viewer.page(4).getBoundingClientRect().bottom).toBeLessThan(PANE.height);
  expect(played).not.toHaveLength(0);
  expect(played[0].options.duration).toBe(DURATION[3]);
});

it('does not glide when a fit corrects itself, or for rotation and window resizes', async () => {
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(2300);
  const width = () => viewer.page(1).style.width;
  const wide = width();
  viewer.set({ notesRoom: true });
  expect(width()).not.toBe(wide);
  viewer.set({ notesRoom: false });
  viewer.set({ rotation: 90 });
  viewer.set({ rotation: 0 });
  pane.width = 900;
  await act(async () => resizePane());
  expect(width()).not.toBe(wide);
  expect(played).toHaveLength(0);
  viewer.set({ fitMode: 'fit-page' });
  await finish();
  played = [];
  const tall = width();
  pane.height = 700;
  await act(async () => resizePane());
  expect(width()).not.toBe(tall);
  expect(played).toHaveLength(0);
});

it('goes on when a fit removes the sideways scrollbar and fits once more', async () => {
  const viewer = await openViewer({ scale: 1.8 });
  pane.height = 792;
  await act(async () => resizePane());
  await viewer.scrollTo(2300);
  viewer.set({ fitMode: 'fit-page' });
  const steps = played.length;
  const [first] = played;
  drawnShift = 12;
  first.cancel.mockImplementation(() => { drawnShift = 0; });
  pane.height = 800;
  await act(async () => resizePane());
  expect(first.cancel).toHaveBeenCalled();
  expect(played.length).toBeGreaterThan(steps);
  expect(played.at(-1)!.options.duration).toBe(DURATION[3]);
});

it('keeps the line and the glide when the zoom adds a sideways scrollbar', async () => {
  const viewer = await openViewer();
  await viewer.scrollTo(2300);
  viewer.zoom(1.8);
  const { scrollTop } = viewer.root;
  const steps = played.length;
  // The scrollbar shows up in the first frame, with the glide barely begun.
  drawnShift = 12;
  played[0].cancel.mockImplementation(() => { drawnShift = 0; });
  pane.height = 792;
  await act(async () => resizePane());
  expect(viewer.root.scrollTop).toBeCloseTo(scrollTop, 6);
  expect(played.length).toBeGreaterThan(steps);
});

it('runs what waits for a zoom once, now or when it ends', () => {
  const run = vi.fn();
  afterPaneZoom('pane-z', run);
  expect(run).toHaveBeenCalledOnce();
  markPaneZooming('pane-z');
  afterPaneZoom('pane-z', run);
  const dropped = vi.fn();
  afterPaneZoom('pane-z', dropped)();
  expect(run).toHaveBeenCalledOnce();
  clearPaneZooming('pane-z');
  markPaneZooming('pane-z');
  clearPaneZooming('pane-z');
  expect(run).toHaveBeenCalledTimes(2);
  expect(dropped).not.toHaveBeenCalled();
});

/** Where a glide draws a page at its first frame, from its final box and the row's transform. */
function drawnAtFirst(page: HTMLElement, { element, keyframes }: Played) {
  const [, x, y, scale] = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(String(keyframes[0].transform))!.map(Number);
  const [originX, originY] = element.style.transformOrigin.split(' ').map(parseFloat);
  const row = element.getBoundingClientRect();
  const at = page.getBoundingClientRect();
  return {
    left: row.left + originX + x + (at.left - row.left - originX) * scale,
    top: row.top + originY + y + (at.top - row.top - originY) * scale,
    width: at.width * scale,
  };
}

it.each([
  ['closing the sidebar', { leftSidebarOpen: false }], ['closing the inspector', { rightInspectorOpen: false }],
])('takes the new size at once and glides from the old place on screen when %s', async (_name, patch) => {
  Object.assign(docked, { left: 250, right: 300 });
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(1500);
  const held = viewer.line()!;
  const page = viewer.page(held.page);
  const before = page.getBoundingClientRect();
  // No ResizeObserver callback runs here: the pages must not wait for one.
  viewer.set(patch);
  const after = page.getBoundingClientRect();
  expect(after.width).toBeGreaterThan(before.width * 1.3);
  expect(viewer.line()!.page).toBe(held.page);
  expect(viewer.line()!.y).toBeCloseTo(held.y, 6);
  const glide = played.find(({ element }) => element.contains(page))!;
  expect(glide.options).toEqual({ duration: DURATION[3], easing: EASING.standard });
  const drawn = drawnAtFirst(page, glide);
  expect(drawn.left).toBeCloseTo(before.left, 2);
  expect(drawn.top).toBeCloseTo(before.top, 2);
  expect(drawn.width).toBeCloseTo(before.width, 2);
  // The observer reports the same width afterwards and changes nothing.
  const steps = played.length;
  await act(async () => resizePane());
  expect(played).toHaveLength(steps);
  expect(glide.cancel).not.toHaveBeenCalled();
});

it('slides the page over without resizing it at a fixed zoom', async () => {
  Object.assign(docked, { left: 250 });
  const viewer = await openViewer({ scale: .8 });
  await viewer.scrollTo(1500);
  const before = viewer.page(3).getBoundingClientRect();
  const { scrollTop } = viewer.root;
  viewer.set({ leftSidebarOpen: false });
  const after = viewer.page(3).getBoundingClientRect();
  expect(after.width).toBe(before.width);
  expect(after.left).toBeCloseTo(before.left - 125, 6);
  expect(viewer.root.scrollTop).toBeCloseTo(scrollTop, 6);
  expect(drawnAtFirst(viewer.page(3), played.find(({ element }) => element.contains(viewer.page(3)))!).left)
    .toBeCloseTo(before.left, 2);
});

it('goes on from the pages on screen when a panel is toggled again, by key too', async () => {
  Object.assign(docked, { left: 250 });
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(1500);
  viewer.set({ leftSidebarOpen: false });
  const [first] = played;
  fireEvent.keyDown(document.body, { key: '\\', ctrlKey: true });
  fireEvent.keyDown(document.body, { key: '|', ctrlKey: true, shiftKey: true });
  expect(first.cancel).not.toHaveBeenCalled();
  drawnShift = 9;
  first.cancel.mockImplementation(() => { drawnShift = 0; });
  const page = viewer.page(viewer.line()!.page);
  const { top } = page.getBoundingClientRect();
  played = [];
  viewer.set({ leftSidebarOpen: true });
  expect(first.cancel).toHaveBeenCalled();
  expect(drawnAtFirst(page, played.find(({ element }) => element.contains(page))!).top).toBeCloseTo(top, 2);
});

it('does not glide for a panel over a narrow window, nor for the window resize after it', async () => {
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(1500);
  viewer.set({ rightInspectorOpen: false });
  expect(played).toHaveLength(0);
  pane.width = 900;
  await act(async () => resizePane());
  expect(played).toHaveLength(0);
  // Nor while a pane edge is being dragged.
  Object.assign(docked, { left: 250 });
  setSplitResizing(true);
  viewer.set({ leftSidebarOpen: false });
  await act(async () => setSplitResizing(false));
  expect(played).toHaveLength(0);
});

it.each([['fit-width'], ['fit-page']] as const)('lands a panel change under %s in the same place without motion', async (fitMode) => {
  const land = async () => {
    Object.assign(docked, { left: 250, right: 300 });
    const viewer = await openViewer({ fitMode });
    await viewer.scrollTo(1500);
    viewer.set({ leftSidebarOpen: false });
    const place = { top: viewer.root.scrollTop, width: viewer.page(1).style.width };
    viewer.unmount();
    return place;
  };
  const moving = await land();
  expect(played.length).toBeGreaterThan(0);
  played = [];
  reducedMotion = true;
  expect(await land()).toEqual(moving);
  expect(played).toHaveLength(0);
});

it('leaves a fitted page where it is when a panel does not change its size', async () => {
  Object.assign(docked, { left: 250 });
  const viewer = await openViewer({ fitMode: 'fit-page' });
  // A page that starts a little above the reading line, with the page before it still in view.
  const { height } = viewer.page(1).getBoundingClientRect();
  await viewer.scrollTo(24 + 2 * (height + 20) - 280);
  const { scrollTop } = viewer.root;
  const before = viewer.page(3).getBoundingClientRect();
  viewer.set({ leftSidebarOpen: false });
  expect(viewer.page(3).getBoundingClientRect().width).toBe(before.width);
  expect(viewer.root.scrollTop).toBeCloseTo(scrollTop, 6);
  expect(played.length).toBeGreaterThan(0);
});

it.each([['fit-width'], ['manual'], ['fit-page']] as const)('glides into Focus mode and back in one step under %s', async (fitMode) => {
  Object.assign(docked, { left: 250, right: 300, top: 56 });
  const viewer = await openViewer({ fitMode, scale: .7 });
  await viewer.scrollTo(1500);
  const start = viewer.root.scrollTop;
  const lineAt = () => paneTop() + paneHeight() * .38;
  const page = [2, 3, 4, 5].map((number) => viewer.page(number)).find((at) => {
    const { top, bottom } = at.getBoundingClientRect();
    return top <= lineAt() && bottom >= lineAt();
  })!;
  const before = page.getBoundingClientRect();
  const y = (lineAt() - before.top) / before.height;
  const onScreen = lineAt();
  viewer.focus(true);
  const after = page.getBoundingClientRect();
  if (fitMode !== 'manual') expect(after.width).toBeGreaterThan(before.width);
  // The text being read stays where it is on screen, though the pane has moved up around it.
  if (fitMode !== 'fit-page') expect(after.top + after.height * y).toBeCloseTo(onScreen, 4);
  const glide = played.find(({ element }) => element.contains(page))!;
  expect(glide.options).toEqual({ duration: DURATION[3], easing: EASING.standard });
  const drawn = drawnAtFirst(page, glide);
  expect(drawn.left).toBeCloseTo(before.left, 2);
  expect(drawn.top).toBeCloseTo(before.top, 2);
  await finish();
  played = [];
  viewer.focus(false);
  expect(played.length).toBeGreaterThan(0);
  if (fitMode !== 'fit-page') expect(viewer.root.scrollTop).toBeCloseTo(start, 4);
});

it('goes on when Focus mode is left halfway, by its key or Escape', async () => {
  Object.assign(docked, { left: 250, right: 300, top: 56 });
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(1500);
  viewer.focus(true);
  const [first] = played;
  fireEvent.keyDown(document.body, { key: 'F', shiftKey: true });
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(first.cancel).not.toHaveBeenCalled();
  viewer.focus(false);
  expect(first.cancel).toHaveBeenCalled();
  expect(played.length).toBeGreaterThan(1);
});

it('keeps the text still when Focus mode only makes the pane taller, as in a narrow window', async () => {
  Object.assign(docked, { top: 56 });
  const viewer = await openViewer({ scale: .7 });
  await viewer.scrollTo(1500);
  const { top } = viewer.page(3).getBoundingClientRect();
  viewer.focus(true);
  expect(viewer.page(3).getBoundingClientRect().top).toBeCloseTo(top, 6);
  expect(played).toHaveLength(0);
});

it('ignores a transient horizontal scrollbar when opening a panel narrows a fitted pane', async () => {
  Object.assign(docked, { left: 250 });
  const viewer = await openViewer({ fitMode: 'fit-width', leftSidebarOpen: false });
  await viewer.scrollTo(1500);
  // Real browsers show a transient horizontal scrollbar on the narrower pane before the old wider pages are rescaled.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(paneHeight);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function height(this: HTMLElement) {
    if (this.matches('.reader-scroll')) {
      const first = this.querySelector<HTMLElement>('.pdf-page');
      if (first && parseFloat(first.style.width) > paneWidth()) return paneHeight() - 8;
    }
    return paneHeight();
  });
  viewer.set({ leftSidebarOpen: true });
  const steps = played.length;
  expect(steps).toBeGreaterThan(0);
  const [first] = played;
  // Once rescaled, the transient bar vanishes and ResizeObserver reports the true height: the glide must not restart.
  await act(async () => resizePane());
  expect(played).toHaveLength(steps);
  expect(first.cancel).not.toHaveBeenCalled();
});

it('glides the page pill, connected tabs and desk edge in step on panel close, and cancels them on interrupt', () => {
  const settle = new PageSettle();
  const chromePlayed: { el: HTMLElement; keyframes: Keyframe[]; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> }[] = [];
  const host = document.createElement('div');
  host.className = 'app-shell';
  host.innerHTML = `
    <div class="top-bar"><div class="top-bar-center"></div></div>
    <div class="document-tabs" data-connected="true"><div class="document-tabs-list"></div></div>
    <div class="split-workspace"><div class="reader-scroll"><div class="page-row"><div class="pdf-page"></div></div></div></div>
  `;
  document.body.appendChild(host);
  const pill = host.querySelector<HTMLElement>('.top-bar-center')!;
  const tabs = host.querySelector<HTMLElement>('.document-tabs-list')!;
  const desk = host.querySelector<HTMLElement>('.split-workspace')!;
  const scroll = host.querySelector<HTMLElement>('.reader-scroll')!;
  const page = host.querySelector<HTMLElement>('.pdf-page')!;
  let closed = false;
  for (const [el, openRect, closedRect] of [
    [pill, new DOMRect(590, 8, 120, 32), new DOMRect(486, 8, 120, 32)],
    [tabs, new DOMRect(260, 52, 600, 32), new DOMRect(52, 52, 808, 32)],
    [desk, new DOMRect(260, 88, 692, 764), new DOMRect(52, 88, 900, 764)],
    [scroll, new DOMRect(260, 88, 692, 764), new DOMRect(52, 88, 900, 764)],
    [page, new DOMRect(284, 112, 644, 800), new DOMRect(76, 112, 852, 800)],
  ] as const) {
    el.getBoundingClientRect = () => (closed ? closedRect : openRect);
    el.animate = vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      const cancel = vi.fn();
      chromePlayed.push({ el, keyframes, options, cancel });
      return { cancel, finished: new Promise<void>(() => {}) } as unknown as Animation;
    }) as typeof el.animate;
  }

  // Close sidebar: desk expands left, so pill, tabs (with right-edge clip) and desk clip-path all glide together.
  settle.capture(scroll, () => [page], true);
  closed = true;
  const beforeClose = settle.takeShell()!;
  settle.startShell(scroll, beforeClose, DURATION[3], false);
  expect(chromePlayed.map((entry) => entry.el)).toEqual([pill, tabs, desk]);
  expect(chromePlayed[0].keyframes).toEqual([{ transform: 'translateX(104px)' }, { transform: 'translateX(0)' }]);
  expect(chromePlayed[1].keyframes).toEqual([
    { transform: 'translateX(208px)', clipPath: 'inset(-8px 208px -8px -16px)' },
    { transform: 'translateX(0)', clipPath: 'inset(-8px 0px -8px -16px)' },
  ]);
  expect(chromePlayed[2].keyframes).toEqual([
    { clipPath: 'inset(0px 0px 0px 208px round var(--radius-lg))' },
    { clipPath: 'inset(0px 0px 0px 0px round var(--radius-lg))' },
  ]);
  for (const entry of chromePlayed) expect(entry.options).toEqual({ duration: DURATION[3], easing: EASING.standard });

  // Cancelling the settle also cancels chrome animations.
  const firstRun = [...chromePlayed];
  settle.cancel();
  for (const entry of firstRun) expect(entry.cancel).toHaveBeenCalledOnce();

  // Open sidebar: desk shrinks, so pill glides back while connected tabs and desk stay seated (no floating tab feet).
  chromePlayed.length = 0;
  settle.capture(scroll, () => [page], true);
  closed = false;
  settle.startShell(scroll, settle.takeShell()!, DURATION[3], false);
  expect(chromePlayed.map((entry) => entry.el)).toEqual([pill]);
  expect(chromePlayed[0].keyframes).toEqual([{ transform: 'translateX(-104px)' }, { transform: 'translateX(0)' }]);

  // Reduced motion (duration = 0) and Focus mode (desk handled by its own keyframes).
  chromePlayed.length = 0;
  settle.capture(scroll, () => [page], true);
  closed = true;
  settle.startShell(scroll, settle.takeShell()!, 0, false);
  expect(chromePlayed).toHaveLength(0);

  closed = false;
  settle.capture(scroll, () => [page], true);
  closed = true;
  settle.startShell(scroll, settle.takeShell()!, DURATION[3], true);
  expect(chromePlayed.map((entry) => entry.el)).toEqual([pill, tabs]);

  // A dock below closes: the desk's lower edge travels down with the page.
  chromePlayed.length = 0;
  let below = true;
  desk.getBoundingClientRect = () => new DOMRect(52, 88, 900, below ? 440 : 764);
  settle.capture(scroll, () => [page], true);
  below = false;
  settle.startShell(scroll, settle.takeShell()!, DURATION[3], false);
  expect(chromePlayed.map((entry) => entry.el)).toEqual([desk]);
  expect(chromePlayed[0].keyframes[0]).toEqual({ clipPath: 'inset(0px 0px 324px 0px round var(--radius-lg))' });

  host.remove();
});

/** The dock as it really behaves: it says it will move, then changes the room in the same commit. */
const moveDock = (root: HTMLElement, room: Partial<typeof dockRoom>) => act(async () => {
  dockMoves(root.closest<HTMLElement>('.app-shell')!);
  Object.assign(dockRoom, room);
});
const onScreen = (element: HTMLElement, y: number) => {
  const { top, height } = element.getBoundingClientRect();
  return top + height * y;
};

it.each([
  ['beside', 'fit-width', { right: 420 }], ['beside', 'manual', { right: 420 }],
  ['below', 'fit-width', { bottom: 336 }], ['below', 'manual', { bottom: 336 }],
] as const)('glides once for a dock opening and closing %s the page under %s, and holds the line', async (_side, fitMode, room) => {
  const viewer = await openViewer({ fitMode, scale: .8 });
  await viewer.scrollTo(1500);
  const held = viewer.line()!;
  const page = viewer.page(held.page);
  for (const next of [room, { right: 0, bottom: 0 }]) {
    played = [];
    viewer.renders.mockClear();
    const before = page.getBoundingClientRect();
    await moveDock(viewer.root, next);
    expect(Math.abs(onScreen(page, held.y) - LINE)).toBeLessThan(2);
    const glides = played.filter(({ element }) => element.contains(page));
    // A pane that only gets shorter leaves the page where it is, and there is nothing to glide.
    if ('right' in room) {
      expect(glides).toHaveLength(1);
      expect(glides[0].options).toEqual({ duration: DURATION[3], easing: EASING.standard });
      const drawn = drawnAtFirst(page, glides[0]);
      expect(drawn.left).toBeCloseTo(before.left, 2);
      expect(drawn.top).toBeCloseTo(before.top, 2);
      expect(drawn.width).toBeCloseTo(before.width, 2);
    } else expect(glides).toHaveLength(0);
    // The observer's report of the same size changes nothing, and no page is drawn on the way.
    const steps = played.length;
    await act(async () => resizePane());
    await wait(DURATION[2]);
    expect(played).toHaveLength(steps);
    if ('right' in room) expect(viewer.renders).not.toHaveBeenCalled();
    await finish();
    await wait(400);
    const drawnPages = viewer.renders.mock.calls.map(([number]) => number);
    expect(new Set(drawnPages).size).toBe(drawnPages.length);
  }
});

it('brings the line back into view when a tall dock below covers it', async () => {
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(1500);
  const held = viewer.line()!;
  await moveDock(viewer.root, { bottom: 560 });
  expect(onScreen(viewer.page(held.page), held.y)).toBeCloseTo((PANE.height - 560) * .38, 4);
});

it('jumps to the same place for the dock without motion, and not at all when it covers the page', async () => {
  reducedMotion = true;
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(1500);
  const held = viewer.line()!;
  await moveDock(viewer.root, { right: 420 });
  expect(viewer.page(1).getBoundingClientRect().width).toBeLessThan(PANE.width - 420);
  expect(onScreen(viewer.page(held.page), held.y)).toBeCloseTo(LINE, 4);
  expect(played).toHaveLength(0);
  reducedMotion = false;
  const { scrollTop } = viewer.root;
  await moveDock(viewer.root, {});
  expect(viewer.root.scrollTop).toBe(scrollTop);
  expect(played).toHaveLength(0);
  // Nor does the window resize that comes after it.
  pane.width = 900;
  await act(async () => resizePane());
  expect(played).toHaveLength(0);
});

it('leaves the page where it is when the dock changes tabs, though the pane is wide for a moment between them', async () => {
  dockRoom.right = 420;
  const viewer = await openViewer({ scale: 1.2 });
  await viewer.scrollTo(1500);
  viewer.root.scrollLeft = 70;
  await act(async () => {
    dockMoves(viewer.root.closest<HTMLElement>('.app-shell')!);
    // The browser takes back a sideways scroll that the wider pane has no use for.
    viewer.root.scrollLeft = 0;
  });
  expect([viewer.root.scrollLeft, viewer.root.scrollTop]).toEqual([70, 1500]);
  expect(played).toHaveLength(0);
});

it('goes on from the pages on screen when the dock closes halfway through opening', async () => {
  const viewer = await openViewer({ fitMode: 'fit-width' });
  await viewer.scrollTo(1500);
  await moveDock(viewer.root, { right: 420 });
  const [first] = played;
  drawnShift = 9;
  first.cancel.mockImplementation(() => { drawnShift = 0; });
  const page = viewer.page(viewer.line()!.page);
  const { top } = page.getBoundingClientRect();
  played = [];
  await moveDock(viewer.root, { right: 0 });
  expect(first.cancel).toHaveBeenCalled();
  expect(drawnAtFirst(page, played.find(({ element }) => element.contains(page))!).top).toBeCloseTo(top, 2);
});
