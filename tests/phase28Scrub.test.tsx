// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, createEvent, fireEvent, render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarginMap } from '../src/components/viewer/MarginMap';
import { bandTop, nearbyMarks } from '../src/components/viewer/ScrubCard';
import { markPaneScrolling, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { pagePreview } from '../src/core/commands/preview';
import type { MarginMark } from '../src/core/pdf/marginMarks';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import pdfRenderScheduler from '../src/core/pdf/renderScheduler';
import type { IndexedMatch } from '../src/core/pdf/search';
import { createScrubPreview, SCRUB_CACHE, SCRUB_WIDTH } from '../src/core/pdf/scrubPreview';
import { SCRUB_RENDER_PRIORITY } from '../src/core/phase28Contracts';
import { registerPlaceholderPane } from '../src/store/placeholderPanes';
import { placeholdersView } from '../src/store/placeholdersView';
import type { OpenDocument } from '../src/store/readerState';
import { getPeekState, resetPeeksForTests } from '../src/store/usePeekStore';

const PAGES = 20;
const RAIL = 800;
/** Rail px → each page is 40px tall; page n starts at (n - 1) * 40. */
const offsets = {
  tops: Array.from({ length: PAGES }, (_, index) => index * 1000),
  heights: Array.from({ length: PAGES }, () => 1000), total: PAGES * 1000,
};
const outline = [
  { id: 'a', title: 'Intro', pageNumber: 1, items: [] },
  { id: 'b', title: 'Method', pageNumber: 6, items: [{ id: 'c', title: 'Attention as retrieval', pageNumber: 8, items: [] }] },
];

let inFlight = 0;
let mostInFlight = 0;
let pending: Array<{ page: number; finish(): void }> = [];
let auto = true;
const bitmaps: Array<{ width: number; height: number; close: ReturnType<typeof vi.fn> }> = [];

function mockPdf(instance = 7) {
  const render = vi.fn((page: number) => {
    inFlight++;
    mostInFlight = Math.max(mostInFlight, inFlight);
    let settle!: (error?: Error) => void;
    const promise = new Promise<void>((resolve, reject) => {
      settle = (error) => { inFlight--; settle = () => {}; if (error) reject(error); else resolve(); };
    });
    if (auto) queueMicrotask(() => settle());
    else pending.push({ page, finish: () => settle() });
    return { promise, cancel: () => settle(Object.assign(new Error('cancelled'), { name: 'RenderingCancelledException' })) };
  });
  const doc = {
    numPages: PAGES,
    getPageLabels: async () => ['i', 'ii', 'iii', ...Array.from({ length: PAGES - 3 }, (_, index) => String(index + 1))],
    getPage: async (page: number) => ({
      rotate: 0,
      getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => rotation % 180
        ? { width: 800 * scale, height: 600 * scale } : { width: 600 * scale, height: 800 * scale },
      render: () => render(page),
    }),
  } as unknown as PDFDocumentProxy;
  const opened: OpenDocument = {
    instance, pdfDoc: doc, rawBytes: new Uint8Array(),
    docMeta: { id: 'scrub-doc', name: 'Scrub.pdf', size: 1, lastPage: 1, numPages: PAGES, lastOpenedAt: 1 },
    pages: Array.from({ length: PAGES }, () => ({ width: 600, height: 800, rotation: 0 })), outline,
  };
  return { doc, opened, render };
}

beforeEach(() => {
  inFlight = mostInFlight = 0;
  pending = [];
  auto = true;
  bitmaps.length = 0;
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('createImageBitmap', vi.fn(async (_source: unknown, _x: number, _y: number, width: number, height: number) => {
    const bitmap = { width, height, close: vi.fn() };
    bitmaps.push(bitmap);
    return bitmap;
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {}, drawImage() {} } as unknown as null);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(990, 0, 8, RAIL));
});

afterEach(() => {
  cleanup();
  resetScrollActivity();
  resetPeeksForTests();
  pageRenderCache.clearAll();
  placeholdersView.clear('scrub-doc');
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const frame = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });

function openMap(patch: Partial<ComponentProps<typeof MarginMap>> = {}, pdf = mockPdf()) {
  const root = document.createElement('div');
  Object.defineProperty(root, 'clientHeight', { value: 1000 });
  const onNavigate = vi.fn();
  const props: ComponentProps<typeof MarginMap> = {
    opened: pdf.opened, offsets, railHeight: RAIL, topInset: 0, root: { current: root }, matches: [], rotation: 0,
    touch: false, paneScrollKey: 'pane', onNavigate, ...patch,
  };
  const view = render(<MarginMap {...props} />);
  const rail = view.container.querySelector<HTMLElement>('.margin-map')!;
  const block = rail.querySelector<HTMLElement>('.margin-map-viewport')!;
  function point(type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel', y: number, x = 994, on: Element = rail) {
    const event = createEvent[type](on, { button: 0, clientX: x, clientY: y });
    for (const [key, value] of Object.entries({ button: 0, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse' }))
      if ((event as unknown as Record<string, unknown>)[key] !== value) Object.defineProperty(event, key, { value });
    fireEvent(on, event);
  }
  return {
    ...pdf, ...view, props, onNavigate, rail, block, root, point,
    card: () => rail.querySelector<HTMLElement>('.scrub-card'),
    rider: () => rail.querySelector<HTMLElement>('.scrub-rider')!,
    announced: () => [...document.querySelectorAll('[aria-live]')].map(node => node.textContent).join(),
  };
}

describe('scrubbing the margin map', () => {
  it('previews the page, printed label and section under the pointer, and lands there on release', async () => {
    const map = openMap();
    map.point('pointerDown', 100);
    map.point('pointerMove', 300);
    await frame();
    await frame();
    expect(map.rail).toHaveAttribute('data-scrubbing');
    // 300 / 800 of 20 pages is halfway down page 8, printed "5".
    expect(map.card()).toHaveAttribute('data-state', 'entering');
    expect(map.card()!.querySelector('.scrub-meta')).toHaveTextContent('p. 8 / 20printed 5');
    expect(map.card()!.querySelector('.scrub-section')).toHaveTextContent('Attention as retrieval');
    expect(map.card()!.querySelector('canvas')).toBeVisible();
    // The pointer sits on the block's reading line, where the jump will put that spot.
    expect(map.block.style.transform).toBe(`translateY(${(300 - 40 * .38).toFixed(1)}px)`);
    expect(map.onNavigate).not.toHaveBeenCalled();

    map.point('pointerUp', 300);
    fireEvent.click(map.rail, { clientY: 300 });
    expect(map.onNavigate).toHaveBeenCalledExactlyOnceWith({ page: 8, y: .5 });
    expect(map.card()).toHaveAttribute('data-state', 'leaving');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 200)); });
    expect(map.card()).toBeNull();
  });

  it('catches up with a pointer that moved on while the card was loading', async () => {
    const map = openMap();
    map.point('pointerDown', 100);
    map.point('pointerMove', 120);
    // The last move lands between the card's first render and its first frame.
    await act(async () => { map.point('pointerMove', 420); });
    await frame();
    await frame();
    expect(map.card()!.querySelector('.scrub-meta b')).toHaveTextContent('p. 11');
  });

  it('keeps the block where the reader let go until the jump has landed', async () => {
    const map = openMap();
    vi.useFakeTimers();
    map.point('pointerDown', 100);
    map.point('pointerMove', 420);
    map.point('pointerUp', 420);
    const held = `translateY(${(420 - 40 * .38).toFixed(1)}px)`;
    expect(map.block.style.transform).toBe(held);
    act(() => markPaneScrolling('pane', 900));
    act(() => { vi.advanceTimersByTime(600); });
    expect(map.block.style.transform).toBe(held);
    map.root.scrollTop = 5000;
    act(() => { vi.advanceTimersByTime(400); });
    expect(map.block.style.transform).toBe('translateY(200px)');
  });

  it('is a click up to 4px: a mark jumps to its target and the rail to that spot', async () => {
    const map = openMap();
    const section = map.rail.querySelector<HTMLElement>('[data-kind="section"]')!;
    map.point('pointerDown', 200, 994, section);
    map.point('pointerMove', 204);
    map.point('pointerUp', 204);
    // The captured pointer sends the click to the rail, not to the mark.
    fireEvent.click(map.rail, { clientY: 204 });
    expect(map.onNavigate).toHaveBeenLastCalledWith({ page: 6 });
    map.point('pointerDown', 620);
    map.point('pointerUp', 620);
    fireEvent.click(map.rail, { clientY: 620 });
    expect(map.onNavigate).toHaveBeenLastCalledWith({ page: 16, y: .5 });
    expect(map.onNavigate).toHaveBeenCalledTimes(2);
    expect(map.card()).toBeNull();
  });

  it.each(['Escape', 'sideways', 'pointercancel'])('gives up on %s: nothing jumps and the block goes back', async (how) => {
    const map = openMap();
    const seen = vi.fn();
    window.addEventListener('keydown', seen);
    map.point('pointerDown', 100);
    map.point('pointerMove', 300);
    await frame();
    if (how === 'Escape') fireEvent.keyDown(document.body, { key: 'Escape' });
    else if (how === 'sideways') {
      map.point('pointerMove', 300, 994 - 48);
      expect(map.rail).toHaveAttribute('data-scrubbing');
      map.point('pointerMove', 300, 994 - 49);
    } else map.point('pointerCancel', 300);
    window.removeEventListener('keydown', seen);
    await frame();
    // Esc belongs to the scrub alone while it lasts.
    expect(seen).not.toHaveBeenCalled();
    expect(map.rail).not.toHaveAttribute('data-scrubbing');
    expect(map.block.style.transform).toBe('translateY(0px)');
    expect(map.announced()).toContain('Back where you were');
    map.point('pointerMove', 500);
    map.point('pointerUp', 500);
    fireEvent.click(map.rail, { clientY: 500 });
    expect(map.onNavigate).not.toHaveBeenCalled();
  });

  it('leaves touch as it was, and other buttons alone', () => {
    const touch = openMap({ touch: true });
    touch.point('pointerDown', 100);
    touch.point('pointerMove', 300);
    expect(touch.rail).not.toHaveAttribute('data-scrubbing');
    touch.unmount();
    const mouse = openMap();
    const down = createEvent.pointerDown(mouse.rail);
    Object.defineProperties(down, { button: { value: 2 }, clientX: { value: 994 }, clientY: { value: 100 } });
    fireEvent(mouse.rail, down);
    mouse.point('pointerMove', 300);
    expect(mouse.rail).not.toHaveAttribute('data-scrubbing');
  });

  it('opens a mark in a peek card on Shift + click, unless peeks are off', () => {
    const map = openMap();
    const section = map.rail.querySelector<HTMLElement>('[data-kind="section"]')!;
    fireEvent.click(section, { shiftKey: true });
    expect(getPeekState().hover).toMatchObject({ windowId: 'pane', docInstance: 7, subject: { kind: 'internal', target: { pageNumber: 6 } } });
    expect(map.onNavigate).not.toHaveBeenCalled();
    map.rerender(<MarginMap {...map.props} peekEnabled={false} />);
    fireEvent.click(section, { shiftKey: true });
    expect(map.onNavigate).toHaveBeenCalledWith({ page: 6 });
  });

  it('names up to three marks beside the pointer, with placeholders and the current match', async () => {
    placeholdersView.drop('scrub-doc', 8, .6, PAGES);
    const matches = [{ id: 'm', pageNumber: 8, matchIndex: 4, snippet: 'scaled dot product', query: 'dot', snippetStart: 0, snippetEnd: 3, ranges: [] }] as unknown as IndexedMatch[];
    const map = openMap({ matches, currentMatch: 0 });
    map.point('pointerDown', 100);
    map.point('pointerMove', 300);
    await frame();
    await frame();
    expect([...map.card()!.querySelectorAll('.scrub-marks li')].map(row => row.textContent)).toEqual(['Current match 1 of 1', 'Placeholder 1']);
    map.point('pointerMove', 420);
    await frame();
    expect(map.card()!.querySelector('.scrub-marks')).toBeNull();
    expect(map.card()!.querySelector('.scrub-meta b')).toHaveTextContent('p. 11');
  });

  it('keeps the card inside the pane', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200);
    const map = openMap();
    map.point('pointerDown', 100);
    map.point('pointerMove', 2);
    await frame();
    await frame();
    expect(map.rider().style.transform).toBe('translateY(8px)');
    map.point('pointerMove', 400);
    await frame();
    expect(map.rider().style.transform).toBe('translateY(300px)');
    map.point('pointerMove', 799);
    await frame();
    expect(map.rider().style.transform).toBe('translateY(592px)');
  });

  it('chooses the nearest marks in reading order, and a band that stays on the page', () => {
    const mark = (ratio: number) => ({ kind: 'annotation', ratio, label: '', target: { page: 1 } }) as MarginMark;
    expect(nearbyMarks([.1, .9, .4, .5, .45].map(mark), .48).map(({ ratio }) => ratio)).toEqual([.4, .45, .5]);
    const height = 1 / (4 / 3 * 1.25);
    expect(bandTop(.5, 1.25)).toBeCloseTo(.5 - height / 2);
    expect(bandTop(0, 1.25)).toBe(0);
    expect(bandTop(1, 1.25)).toBeCloseTo(1 - height);
    expect(bandTop(.7, .6)).toBe(0);
  });
});

describe('scrub previews', () => {
  const whole = { top: 0, height: 1 };
  const flush = async () => { for (let index = 0; index < 20; index++) await Promise.resolve(); };

  it('renders one page at a time, below peeks, and only the latest of those asked for', async () => {
    auto = false;
    const schedule = vi.spyOn(pdfRenderScheduler, 'schedule');
    const { doc, render } = mockPdf();
    const preview = createScrubPreview({ doc, docInstance: 7, rotation: 0 });
    const asked = [3, 4, 5, 6].map(page => preview.request(page, whole));
    await flush();
    const more = preview.request(9, whole);
    await flush();
    expect(mostInFlight).toBe(1);
    expect(schedule.mock.calls[0][0].getPriority()).toBe(SCRUB_RENDER_PRIORITY);
    pending.at(-1)!.finish();
    expect(await Promise.all(asked)).toEqual([undefined, undefined, undefined, undefined]);
    expect(await more).toMatchObject({ width: SCRUB_WIDTH });
    expect(render.mock.calls.map(([page]) => page)).toEqual([6, 9]);
    expect(inFlight).toBe(0);
  });

  it('shares the slot between panes', async () => {
    auto = false;
    const left = mockPdf(7), right = mockPdf(8);
    const first = createScrubPreview({ doc: left.doc, docInstance: 7, rotation: 0 }).request(1, whole);
    await flush();
    const second = createScrubPreview({ doc: right.doc, docInstance: 8, rotation: 0 }).request(1, whole);
    await flush();
    expect(mostInFlight).toBe(1);
    pending.at(-1)!.finish();
    expect(await first).toBeUndefined();
    expect(await second).toBeDefined();
  });

  it('keeps 16 pages and draws them again without rendering, in any band', async () => {
    const { doc, render } = mockPdf();
    const preview = createScrubPreview({ doc, docInstance: 7, rotation: 0 });
    for (let page = 1; page <= SCRUB_CACHE.pages + 1; page++) await preview.request(page, whole);
    render.mockClear();
    const band = await preview.request(17, { top: .25, height: .5 });
    expect(band).toMatchObject({ width: 160, height: 107 });
    expect(render).not.toHaveBeenCalled();
    await preview.request(1, whole);
    expect(render).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('stays under 8 MB when pages are tall and sharp', async () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const { doc, render } = mockPdf();
    const preview = createScrubPreview({ doc, docInstance: 7, rotation: 0 });
    // 480 × 640 × 4 bytes: six fit.
    for (let page = 1; page <= 7; page++) await preview.request(page, whole);
    render.mockClear();
    for (let page = 7; page >= 2; page--) await preview.request(page, whole);
    expect(render).not.toHaveBeenCalled();
    await preview.request(1, whole);
    expect(render).toHaveBeenCalledOnce();
  });

  it('draws a page the reader already has on screen instead of rendering it, at the same rotation', async () => {
    const { doc, render } = mockPdf();
    const bitmap = { close() {} } as unknown as ImageBitmap;
    pageRenderCache.setBitmap({ docInstance: 7, pageNumber: 2, scaleKey: '1', rotation: 0, dpr: 1, suppressMarkupAnnotations: false }, bitmap, 900, 1200);
    expect(await createScrubPreview({ doc, docInstance: 7, rotation: 0 }).request(2, whole)).toBeDefined();
    expect(render).not.toHaveBeenCalled();
    const turned = await createScrubPreview({ doc, docInstance: 7, rotation: 90 }).request(2, whole);
    expect(turned).toMatchObject({ width: 160, height: 120 });
    expect(render).toHaveBeenCalledOnce();
  });

  it('forgets a document when it closes and stops its render', async () => {
    const { doc, render } = mockPdf();
    const preview = createScrubPreview({ doc, docInstance: 7, rotation: 0 });
    await preview.request(1, whole);
    pageRenderCache.clearDocument(7);
    await preview.request(1, whole);
    expect(render).toHaveBeenCalledTimes(2);
    preview.clear();
    auto = false;
    const open = preview.request(3, whole);
    await flush();
    pageRenderCache.clearDocument(7);
    expect(await open).toBeUndefined();
    expect(inFlight).toBe(0);
  });

  it('leaves the band empty when a page fails, and frees the slot', async () => {
    const { doc } = mockPdf();
    const broken = { ...doc, getPage: async () => { throw new Error('bad page'); } } as unknown as PDFDocumentProxy;
    expect(await createScrubPreview({ doc: broken, docInstance: 7, rotation: 0 }).request(1, whole)).toBeUndefined();
    expect(await createScrubPreview({ doc, docInstance: 7, rotation: 0 }).request(1, whole)).toBeDefined();
  });

  it('answers page_preview for the open document', async () => {
    const { doc } = mockPdf();
    const pane = { documentId: 'scrub-doc', count: PAGES, read: () => undefined, height: () => 0, jump() {}, back() {} };
    const leave = registerPlaceholderPane(() => ({ ...pane, source: { doc, docInstance: 7, rotation: 0 } }));
    const ctx = { documentId: 'scrub-doc', locale: 'en' };
    expect(await pagePreview.run({ page: 4, band: { top: 0, height: .5 } }, ctx)).toMatchObject({ width: 160, height: 107 });
    await expect(pagePreview.run({ page: 21 }, ctx)).rejects.toMatchObject({ code: 'invalid' });
    await expect(pagePreview.run({ page: 4 }, { ...ctx, documentId: 'other' })).rejects.toMatchObject({ code: 'no-document' });
    leave();
  });
});
