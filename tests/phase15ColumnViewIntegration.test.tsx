// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { COLUMN_PADDING, columnScale } from '../src/components/viewer/columnView';
import { resetScrollActivity } from '../src/components/viewer/scrollActivity';
import type { PageTextLayout } from '../src/core/pdf/extractParagraphs';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { PAGE_GAP, PAGE_GAP_COMPACT, STAGE_INSET, STAGE_INSET_COMPACT } from '../src/core/pdf/zoom';
import { bookmarkStorage, getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { DURATION } from '../src/utils/motionTokens';
import { setMotionPreference } from '../src/utils/motion';
import { sha256 } from '../src/utils/sha256';
import { runPaletteAction } from './shellHelpers';

const layoutReads = vi.hoisted(() => vi.fn<(page: number) => Promise<PageTextLayout>>());
const layoutScan = vi.hoisted(() => vi.fn<(page: number) => Promise<PageTextLayout>>());
const pdf = vi.hoisted(() => ({ pages: 3 }));

vi.mock('../src/core/pdf/paragraphCache', async (original) => ({
  ...await original<typeof import('../src/core/pdf/paragraphCache')>(),
  peekPageLayout: () => undefined,
  loadPageLayout: (_doc: unknown, _instance: number, number: number) => layoutReads(number),
  scanPageLayout: (_doc: unknown, _instance: number, number: number) => layoutScan(number),
  loadPageDrawings: async () => ({ images: [], forms: [], shapes: [] }),
}));

vi.mock('pdfjs-dist', () => ({ TextLayer: class {
  async render() {}
  cancel() {}
} }));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: pdf.pages,
      getOutline: async () => [{ title: 'Embedded bookmark', dest: [0], items: [] }],
      getPage: async () => ({
        rotate: 0,
        getViewport: ({ scale = 1, rotation = 0 }) => ({
          width: (rotation % 180 ? 800 : 600) * scale,
          height: (rotation % 180 ? 600 : 800) * scale,
          rotation, scale, userUnit: 1,
        }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
        render: () => ({ promise: Promise.resolve(), cancel() {} }),
        streamTextContent: () => new ReadableStream(),
      }),
    }),
    destroy: async () => {},
  }),
}));

const WIDTH = 460;
const HEIGHT = 380;
const bytes = Uint8Array.of(103);
const readers = () => document.querySelector<HTMLElement>('.reader-scroll[data-active-window="true"]')!;
const pageInput = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Page number' });
const slot = (number: number) => readers().querySelector<HTMLElement>(`[data-page-number="${number}"]`)!;
const width = (node: HTMLElement) => parseFloat(node.style.width);
const height = (node: HTMLElement) => parseFloat(node.style.height);
const line = (x: number, y: number, lineWidth: number) => ({
  text: 'Paper body', rect: { x, y, width: lineWidth, height: 0.02 },
  baseline: y + 0.02, fontHeight: 0.02, noise: false, mathLike: false,
});
const columns: PageTextLayout = {
  paragraphs: [],
  visualLines: Array.from({ length: 12 }, (_, index) => 0.15 + index * 0.06)
    .flatMap((y) => [line(0.1, y, 0.36), line(0.54, y, 0.36)]),
  columnGutters: [{ left: 0.46, right: 0.54, top: 0.15, bottom: 0.83 }],
};
const single: PageTextLayout = { paragraphs: [], visualLines: [line(0.27, 0.2, 0.58), line(0.27, 0.72, 0.58)] };

let compact = false;
let motionReduced = false;
let smoothDestination: ScrollToOptions | undefined;
const inset = () => compact ? STAGE_INSET_COMPACT : STAGE_INSET;
const gap = () => compact ? PAGE_GAP_COMPACT : PAGE_GAP;
const documentTop = (number: number) => inset() + (number - 1) * (height(slot(number)) + gap());
const setPosition = (node: HTMLElement, options: ScrollToOptions) => {
  if (options.left !== undefined) node.scrollLeft = Math.max(0, Math.min(node.scrollWidth - WIDTH, options.left));
  if (options.top !== undefined) node.scrollTop = Math.max(0, Math.min(node.scrollHeight - HEIGHT, options.top));
};

beforeEach(async () => {
  compact = false;
  motionReduced = false;
  smoothDestination = undefined;
  localStorage.clear();
  pdf.pages = 3;
  layoutReads.mockReset().mockResolvedValue(columns);
  layoutScan.mockReset().mockResolvedValue(single);
  const db = await getDatabase();
  await Promise.all(['documents', 'documentBlobs', 'settings', 'annotations', 'bookmarks'].map((store) =>
    db.clear(store as 'documents')));
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse') ? compact : query.includes('prefers-reduced-motion') && motionReduced,
    addEventListener() {}, removeEventListener() {},
  }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    const first = this.querySelector<HTMLElement>('[data-page-number]');
    return first ? Math.max(WIDTH, width(first) + inset() * 2) : WIDTH;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    const first = this.querySelector<HTMLElement>('[data-page-number]');
    return first ? height(first) * pdf.pages + gap() * (pdf.pages - 1) + inset() * 2 : HEIGHT;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.pdf-page')) {
      const number = Number(this.dataset.pageNumber);
      const reader = this.closest<HTMLElement>('.reader-scroll')!;
      return new DOMRect((reader.scrollWidth - width(this)) / 2 - reader.scrollLeft,
        documentTop(number) - reader.scrollTop, width(this), height(this));
    }
    return new DOMRect(0, 0, WIDTH, HEIGHT);
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect() {}, drawImage() {},
  } as unknown as CanvasRenderingContext2D);
  HTMLElement.prototype.scrollTo = vi.fn(function (this: HTMLElement, first?: ScrollToOptions | number, top?: number) {
    const options = typeof first === 'number' ? { left: first, top } : first ?? {};
    if (options.behavior === 'smooth' && this.matches('.reader-scroll')) smoothDestination = options;
    else setPosition(this, options);
  });
});

afterEach(() => {
  cleanup();
  resetScrollActivity();
  pageRenderCache.clearAll();
  setMotionPreference('system');
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  Reflect.deleteProperty(document, 'elementFromPoint');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function open() {
  const file = new File([bytes], 'Paper.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  render(<App />);
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await waitFor(() => expect(slot(1)).toBeInTheDocument());
  await waitFor(() => expect(screen.queryByText(/Preparing pages/)).not.toBeInTheDocument());
}

function key(key: string, options?: KeyboardEventInit, target: Document | Element | Window = readers()) {
  return fireEvent.keyDown(target, { key, ...options });
}

function fitFromMenu() {
  fireEvent.click(screen.getByRole('button', { name: 'Zoom menu' }));
  fireEvent.click(screen.getByRole('button', { name: 'Fit column' }));
}

async function activeColumn() {
  await waitFor(() => expect(readers()).toHaveAttribute('data-column-view', 'on'));
  expect(width(slot(1)) / 600).toBeCloseTo(columnScale({ left: 0.1, right: 0.46, top: 0.15, bottom: 0.83 }, 600, WIDTH));
}

function finishScroll() {
  if (smoothDestination) setPosition(readers(), smoothDestination);
  smoothDestination = undefined;
  fireEvent.scroll(readers());
  fireEvent(readers(), new Event('scrollend'));
}

function doubleTap(number: number) {
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => slot(number) });
  const { left, top, width, height } = slot(number).getBoundingClientRect();
  const touch = { identifier: 1, clientX: left + width * 0.22, clientY: top + height * 0.25 };
  for (let index = 0; index < 2; index++) {
    fireEvent.touchStart(slot(number), { touches: [touch] });
    fireEvent.touchEnd(slot(number), { touches: [], changedTouches: [touch] });
  }
}

it.each(['Shift+W', 'Zoom menu'])('enters through %s, stays active after the store zoom update, and exits on external zoom', async (entry) => {
  await open();
  if (entry === 'Zoom menu') fitFromMenu();
  else key('W', { shiftKey: true });
  await activeColumn();
  await act(async () => { await Promise.resolve(); });
  expect(readers()).toHaveAttribute('data-column-view', 'on');
  key('w');
  await waitFor(() => expect(readers()).not.toHaveAttribute('data-column-view'));
});

it('glides into a column and out again, landing where it lands without the glide (Phase 30)', async () => {
  const played: { row: Element; duration: unknown }[] = [];
  const land = async () => {
    await open();
    // Fit width: the column is then about 2.9 times as large, further than any other glide goes.
    key('w');
    await waitFor(() => expect(width(slot(1))).toBeGreaterThan(380));
    const before = { left: readers().scrollLeft, top: readers().scrollTop };
    key('W', { shiftKey: true });
    await activeColumn();
    const inside = { left: readers().scrollLeft, top: readers().scrollTop };
    key('W', { shiftKey: true });
    await waitFor(() => expect(readers()).not.toHaveAttribute('data-column-view'));
    return { before, inside, after: { left: readers().scrollLeft, top: readers().scrollTop } };
  };
  // Without Element.animate the pages change size at once.
  const still = await land();
  cleanup();
  localStorage.clear();
  HTMLElement.prototype.animate = vi.fn(function (this: Element, _frames: Keyframe[], options: KeyframeAnimationOptions) {
    if (this.matches('.page-row')) played.push({ row: this, duration: options.duration });
    return { cancel() {}, finished: Promise.resolve() } as unknown as Animation;
  }) as typeof HTMLElement.prototype.animate;
  try {
    const moving = await land();
    expect(moving).toEqual(still);
    expect(moving.inside.left).toBeGreaterThan(0);
    expect(played.length).toBeGreaterThanOrEqual(2);
    expect(new Set(played.map(({ duration }) => duration))).toEqual(new Set([DURATION[3]]));
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  }
});

it('scrolls directly when manual scale already matches the column target', async () => {
  const scale = columnScale({ left: 0.1, right: 0.46, top: 0.15, bottom: 0.83 }, 600, WIDTH);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, fitMode: 'manual', scale });
  await open();
  vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
  key('W', { shiftKey: true });
  await activeColumn();
  expect(HTMLElement.prototype.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'instant', left: expect.any(Number) }));
  expect(readers().scrollLeft).toBeGreaterThan(0);
  expect(width(slot(1)) / 600).toBeCloseTo(scale);
});

it.each([false, true])('updates visible page, bookmarks and stored progress across columns (reduced motion %s)', async (reduced) => {
  motionReduced = reduced;
  await open();
  key('W', { shiftKey: true });
  await activeColumn();
  finishScroll();
  const moveToEnd = async () => {
    readers().scrollTop = documentTop(1) + height(slot(1)) * 0.83 + COLUMN_PADDING - HEIGHT;
    fireEvent.scroll(readers());
    await act(async () => { await new Promise((resolve) => window.setTimeout(resolve, 24)); });
  };
  await moveToEnd();
  expect(key('PageDown')).toBe(false);
  await waitFor(() => expect(HTMLElement.prototype.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({
    behavior: reduced ? 'instant' : 'smooth', left: expect.any(Number), top: expect.any(Number),
  })));
  finishScroll();
  expect(readers().scrollLeft).toBeGreaterThan(width(slot(1)) * 0.4);
  expect(pageInput()).toHaveValue('1');
  await moveToEnd();
  expect(key('PageDown')).toBe(false);
  await waitFor(() => expect(pageInput()).toHaveValue('2'));
  finishScroll();
  expect(readers().scrollTop).toBeGreaterThan(documentTop(2));
  expect(readers()).toHaveAttribute('data-column-view', 'on');
  key('b');
  const documentId = await sha256(bytes);
  await waitFor(async () => expect((await bookmarkStorage.list(documentId))[0]?.pageNumber).toBe(2));
  fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
  await waitFor(async () => expect(await readerStorage.getDocument(documentId))
    .toMatchObject({ lastPage: 2, lastAnchor: { page: 2, y: expect.any(Number) } }));
});

it('does not intercept repeat, focused controls or Desk keys, including Fit column while the reader is hidden', async () => {
  await open();
  key('W', { shiftKey: true });
  await activeColumn();
  finishScroll();
  expect(key('PageDown', { repeat: true })).toBe(true);
  pageInput().focus();
  expect(key('PageDown', undefined, document.body)).toBe(true);
  pageInput().blur();
  fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
  expect(key('PageDown', undefined, document.body)).toBe(true);
  expect(key(' ', undefined, document.body)).toBe(true);
  const readsAfterEntry = layoutReads.mock.calls.length;
  readers().dispatchEvent(new Event('lexipdf:fit-column'));
  expect(layoutReads).toHaveBeenCalledTimes(readsAfterEntry);
});

it('loads a bookmarked page on a touch cache miss and keeps column view after zoom', async () => {
  compact = true;
  let resolveLayout!: (layout: PageTextLayout) => void;
  layoutReads.mockImplementationOnce(() => new Promise((resolve) => { resolveLayout = resolve; }));
  await open();
  expect(layoutReads).not.toHaveBeenCalled();
  doubleTap(1);
  expect(layoutReads).toHaveBeenCalledExactlyOnceWith(1);
  expect(readers()).not.toHaveAttribute('data-column-view');
  await act(async () => { resolveLayout(columns); });
  await activeColumn();
});

it('falls back to the normal double-tap zoom after a single-column cache miss', async () => {
  compact = true;
  layoutReads.mockResolvedValue(single);
  await open();
  const initialWidth = width(slot(1));
  doubleTap(1);
  await waitFor(() => expect(width(slot(1))).toBeCloseTo(initialWidth * 1.65));
  expect(readers()).not.toHaveAttribute('data-column-view');
});

it('ignores a touch layout result that arrives after the reader switches to the Desk', async () => {
  compact = true;
  let resolveLayout!: (layout: PageTextLayout) => void;
  layoutReads.mockImplementationOnce(() => new Promise((resolve) => { resolveLayout = resolve; }));
  await open();
  doubleTap(1);
  expect(layoutReads).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
  await act(async () => { resolveLayout(columns); });
  expect(readers()).not.toHaveAttribute('data-column-view');
});

it('centers asymmetric trimmed text after page, outline, and history navigation', async () => {
  motionReduced = true;
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, fitMode: 'fit-width', trimMargins: true });
  await open();
  const center = () => {
    const stage = readers().getBoundingClientRect();
    const box = slot(Number(pageInput().value)).getBoundingClientRect();
    return box.left + box.width * 0.56 - stage.width / 2;
  };
  await waitFor(() => expect(center()).toBeCloseTo(0, 6));
  readers().scrollLeft = 0;
  key(']');
  await waitFor(() => expect(pageInput()).toHaveValue('2'));
  expect(center()).toBeCloseTo(0, 6);
  readers().scrollLeft = 0;
  fireEvent.click(await screen.findByText('Embedded bookmark'));
  expect(pageInput()).toHaveValue('1');
  expect(center()).toBeCloseTo(0, 6);
  await runPaletteAction('Jump back');
  expect(pageInput()).toHaveValue('2');
  expect(center()).toBeCloseTo(0, 6);
});

it('resyncs to a manually reached right column and admits only one asynchronous page step', async () => {
  motionReduced = true;
  await open();
  key('W', { shiftKey: true });
  await activeColumn();
  finishScroll();
  readers().scrollTop = documentTop(2) + height(slot(2)) * 0.83 + COLUMN_PADDING - HEIGHT;
  readers().scrollLeft = width(slot(2)) * 0.52;
  fireEvent.scroll(readers());
  await waitFor(() => expect(pageInput()).toHaveValue('2'));
  let release!: (layout: PageTextLayout) => void;
  layoutReads.mockClear().mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
  expect(key('PageDown')).toBe(false);
  expect(key('PageDown')).toBe(false);
  expect(layoutReads).toHaveBeenCalledExactlyOnceWith(2);
  await act(async () => { release(columns); });
  expect(layoutReads.mock.calls).toEqual([[2], [3]]);
  expect(pageInput()).toHaveValue('3');
  expect(readers().scrollLeft).toBeLessThan(width(slot(3)) * 0.2);
});

it('enters a column via double-tap beyond the layout cache capacity', async () => {
  compact = true;
  pdf.pages = 26;
  await readerStorage.saveDocument({
    id: await sha256(bytes), name: 'Paper.pdf', size: 1, numPages: 26, lastPage: 25, lastOpenedAt: 1,
  }, bytes);
  await open();
  expect(layoutReads).not.toHaveBeenCalled();
  doubleTap(25);
  await activeColumn();
  expect(layoutReads).toHaveBeenCalledExactlyOnceWith(25);
});

it('keeps trimmed text centered on the arrival frame of a longer fly-to jump', async () => {
  pdf.pages = 8;
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, fitMode: 'fit-width', trimMargins: true });
  await open();
  const center = (number: number) => {
    const box = slot(number).getBoundingClientRect();
    return box.left + box.width * 0.56 - WIDTH / 2;
  };
  await waitFor(() => expect(center(1)).toBeCloseTo(0, 6));
  const stack = readers().querySelector<HTMLElement>('.page-stack')!;
  const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel() {} }));
  Object.defineProperty(stack, 'animate', { value: animate, configurable: true });
  readers().scrollLeft = 0;
  const input = pageInput();
  fireEvent.change(input, { target: { value: '6' } });
  fireEvent.submit(input.closest('form')!);
  await waitFor(() => expect(animate).toHaveBeenCalledTimes(2));
  expect(pageInput()).toHaveValue('6');
  expect(center(6)).toBeCloseTo(0, 6);
});
