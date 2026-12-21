// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useMemo, useRef } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { INACTIVE_PANE_DIM_FACTOR, LAMP_PADDING, LAMP_SETTLE_MS, POPOVER_DIM_FACTOR } from '../src/components/viewer/lampTarget';
import { READING_LINE_RATIO } from '../src/components/viewer/geometry';
import { ReadingRuler } from '../src/components/viewer/ReadingRuler';
import { clearParagraphCache, peekPageLayout } from '../src/core/pdf/paragraphCache';
import { PAGE_GAP, STAGE_INSET, STAGE_INSET_COMPACT } from '../src/core/pdf/zoom';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { rememberLampMode, resetAmbienceRuntimeForTests } from '../src/store/ambienceRuntime';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { ResolvedAmbience } from '../src/types';
import { openSettings, runMenuAction } from './shellHelpers';

type RenderCall = Parameters<PDFPageProxy['render']>[0];
const pageRender = vi.hoisted(() => vi.fn((_params?: RenderCall) => ({ promise: Promise.resolve(), cancel() {} })));
/** The lamp probe has a filter and a separate scratch surface. */
const pageDraws = () => pageRender.mock.calls.filter(([params]) => !params?.operationsFilter);

/**
 * Page 3 carries a vector chart in PDF user space spanning viewport x 50–550 and y 160–270.
 * It has an axis label inside the chart and a caption just below it.
 */
const figurePage = vi.hoisted(() => ({
  page: 3,
  operatorList: {
    fnArray: [59, 91, 91, 91, 91, 91],
    argsArray: [
      ['#000000'], [20, [], [50, 530, 550, 530]], [20, [], [50, 530, 50, 640]],
      [22, [], [50, 534, 135, 615]], [22, [], [140, 535, 300, 623]], [22, [], [306, 535, 550, 633]],
    ],
  },
  filterResults: [] as boolean[][],
  label: { str: 'Throughput in requests per second', transform: [10, 0, 0, 10, 120, 800 - 200], width: 220, height: 10, hasEOL: true },
  caption: { str: 'Fig. 1. Throughput by configuration', transform: [10, 0, 0, 10, 120, 800 - 282], width: 230, height: 10, hasEOL: true },
}));

const mathAndRuledBlocksPage = vi.hoisted(() => {
  const item = (str: string, left: number, baseline: number, width: number, height = 10) => ({
    str, transform: [height, 0, 0, height, left, 800 - baseline], width, height, hasEOL: true,
  });
  const rules = [356, 390, 462, 486, 516, 576];
  return {
    enabled: false,
    page: 1,
    operatorList: {
      fnArray: Array(rules.length + 1).fill(91),
      argsArray: [
        [20, [], [138, 800 - 264, 208, 800 - 264]],
        ...rules.map((y) => [20, [], [50, 800 - y, 550, 800 - y]]),
      ],
    },
    filterResults: [] as boolean[][],
    items: [
      item('= z', 239, 270, 24), item('(1)', 521, 270, 16),
      item('c', 162, 279, 21, 7), item('a + b', 158, 257, 32, 7),
      item('Table 1: Measured results', 65, 340, 180),
      item('Operations', 65, 386, 70),
      ...[[372, 'Sequential', 'Score', 'Recall'], [416, 'Baseline', '92.4', '-'], [445, 'Extended', '94.1', '93.0']]
        .flatMap(([y, ...values]) => values.map((value, i) => item(String(value), [65, 230, 455][i], Number(y), [70, 36, 52][i]))),
      item('Algorithm 1: Update the running result', 65, 507, 260),
      item('1:', 65, 537, 12), item('set the initial result', 98, 537, 120),
      item('2:', 65, 557, 12), item('update the running result', 98, 557, 165),
    ],
  };
});

/** Two columns, two paragraphs each, 14pt line pitch; baselines measured from the top of an 800pt page. */
const textItems = vi.hoisted(() => {
  const item = (str: string, left: number, top: number) => ({
    str, transform: [10, 0, 0, 10, left, 800 - top], width: 220, height: 10, hasEOL: true,
  });
  return [
    ...[100, 114, 128].map((top) => item('Left column opening paragraph text', 50, top)),
    ...[100, 114, 128].map((top) => item('Right column opening paragraph text', 330, top)),
    ...[300, 314, 328].map((top) => item('Left column second paragraph text', 50, top)),
    ...[300, 314, 328].map((top) => item('Right column second paragraph text', 330, top)),
  ];
});

/** Lets a test hold page text extraction open, and records which pages were extracted. */
const textGate = vi.hoisted(() => ({ wait: undefined as Promise<void> | undefined, calls: [] as number[] }));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 5,
      getOutline: async () => null,
      getPageIndex: async (ref: number) => ref,
      getPage: async (pageNumber: number) => ({
        rotate: 0,
        getViewport: ({ scale = 1, rotation = 0 } = {}) => ({
          width: 600 * scale, height: 800 * scale, scale, rotation, userUnit: 1,
          transform: [scale, 0, 0, -scale, 0, 800 * scale],
          convertToViewportPoint: (x: number, y: number) => [x * scale, (800 - y) * scale],
        }),
        render(params: RenderCall) {
          const probe = mathAndRuledBlocksPage.enabled && pageNumber === mathAndRuledBlocksPage.page ? mathAndRuledBlocksPage
            : pageNumber === figurePage.page ? figurePage : undefined;
          if (params.operationsFilter && probe) {
            const filter = params.operationsFilter;
            probe.filterResults.push(probe.operatorList.fnArray.map((_, i) => filter(i, probe.operatorList)));
          }
          return pageRender(params);
        },
        streamTextContent: () => new ReadableStream(),
        // Page 2 is a scanned page without a text layer.
        getTextContent: async () => {
          textGate.calls.push(pageNumber);
          await textGate.wait;
          if (pageNumber === 2) return { items: [] };
          if (mathAndRuledBlocksPage.enabled && pageNumber === mathAndRuledBlocksPage.page) return { items: mathAndRuledBlocksPage.items };
          return { items: pageNumber === figurePage.page ? [...textItems, figurePage.label, figurePage.caption] : textItems };
        },
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => {},
  }),
}));

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    async render() {}
    cancel() {}
  },
}));

const VIEW_HEIGHT = 600;
const LINE = VIEW_HEIGHT * READING_LINE_RATIO;
const activeReader = () => document.querySelector<HTMLElement>('.reader-scroll[data-active-window="true"]')!;
const lamp = () => document.querySelector<HTMLElement>('.reading-lamp');
const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

async function storeAmbience(patch: Partial<ResolvedAmbience>) {
  await readerStorage.writePreferences({
    ...DEFAULT_PREFERENCES, locale: 'en', fitMode: 'manual', leftSidebarOpen: false, rightInspectorOpen: false,
    ambience: { ...DEFAULT_AMBIENCE, ...patch },
  });
}

async function openPdf(name = 'Lamp.pdf', seed = 121) {
  const bytes = new Uint8Array([seed]);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await waitFor(() => {
    expect(document.title).toContain(name);
    expect(activeReader()?.querySelector('[data-page-number="1"]')).toBeInTheDocument();
  });
}

function scrollTo(top: number) {
  activeReader().scrollTop = top;
  fireEvent.scroll(activeReader());
}

beforeEach(async () => {
  pageRender.mockClear();
  figurePage.filterResults.length = 0;
  mathAndRuledBlocksPage.enabled = false;
  mathAndRuledBlocksPage.filterResults.length = 0;
  textGate.wait = undefined;
  textGate.calls.length = 0;
  localStorage.clear();
  clearParagraphCache();
  resetAmbienceRuntimeForTests();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const db = await getDatabase();
  await Promise.all(['documents', 'documentBlobs', 'settings', 'annotations', 'bookmarks', 'vocab'].map((store) =>
    db.clear(store as 'documents')));
  await storeAmbience({});
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(VIEW_HEIGHT);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const root = this.closest<HTMLElement>('.reader-scroll');
    if (!root || !this.dataset.pageNumber) {
      if (this.classList.contains('annotation-placement')) return new DOMRect(50, 50, 600, 800);
      return new DOMRect();
    }
    const width = parseFloat(this.style.width);
    const height = parseFloat(this.style.height);
    const left = Math.max(STAGE_INSET, (root.clientWidth - width) / 2) - root.scrollLeft;
    const top = STAGE_INSET + (Number(this.dataset.pageNumber) - 1) * (height + PAGE_GAP) - root.scrollTop;
    return new DOMRect(left, top, width, height);
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    value(this: HTMLElement, { left, top }: ScrollToOptions) {
      if (left !== undefined) this.scrollLeft = Math.max(0, left);
      if (top !== undefined) this.scrollTop = Math.max(0, top);
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reading lamp', () => {
  it('lights the paragraph at the reading line, holds still while scrolling, re-targets 120ms after it stops, and bands scanned pages', async () => {
    render(<App />);
    await openPdf();
    fireEvent(activeReader(), new Event('scrollend'));
    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(async () => expect((await readerStorage.readPreferences())?.ambience?.lamp?.mode).toBe('follow-scroll'));
    expect(document.querySelector('.app-shell')).toHaveAttribute('data-lamp', 'follow-scroll');

    // Reading line 228px down the pane sits between the opening and second paragraphs: the nearest, first-column one wins.
    await waitFor(() => {
      expect(lamp()).toHaveAttribute('data-lamp-page', '1');
      expect(lamp()).not.toHaveAttribute('data-band');
      expect(lamp()!.style.left).toBe(`${STAGE_INSET - activeReader().scrollLeft + 50 - LAMP_PADDING}px`);
      expect(lamp()!.style.top).toBe(`${STAGE_INSET + 90 - LAMP_PADDING}px`);
    }, { timeout: 2000 });
    expect(lamp()!.style.getPropertyValue('--lamp-dim')).toBe('0.45');
    expect(lamp()).toHaveAttribute('aria-hidden', 'true');

    // Scroll so the line lands 300px into page 1: the lamp keeps its box while scroll events continue.
    // Fake timers make the settle delay exact, however late a loaded machine would run a real 60ms wait.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const scrollTop = STAGE_INSET + 300 - LINE;
    scrollTo(scrollTop);
    act(() => vi.advanceTimersByTime(LAMP_SETTLE_MS / 2));
    scrollTo(scrollTop);
    act(() => vi.advanceTimersByTime(LAMP_SETTLE_MS / 2));
    expect(lamp()!.style.top).toBe(`${STAGE_INSET + 90 - LAMP_PADDING}px`);
    act(() => vi.advanceTimersByTime(LAMP_SETTLE_MS / 2 - 1));
    expect(lamp()!.style.top).toBe(`${STAGE_INSET + 90 - LAMP_PADDING}px`);
    act(() => vi.advanceTimersByTime(1));
    vi.useRealTimers();
    // Same (left) column, second paragraph; positions are relative to the page stack.
    expect(lamp()!.style.top).toBe(`${STAGE_INSET - scrollTop + 290 - LAMP_PADDING}px`);
    expect(lamp()!.style.left).toBe(`${STAGE_INSET - activeReader().scrollLeft + 50 - LAMP_PADDING}px`);

    // Page 2 has no text layer: a band 22% of the pane tall centred on the reading line.
    scrollTo(STAGE_INSET + 800 + PAGE_GAP + 100 - LINE);
    await waitFor(() => {
      expect(lamp()).toHaveAttribute('data-lamp-page', '2');
      expect(lamp()).toHaveAttribute('data-band');
    }, { timeout: 2000 });
    expect(parseFloat(lamp()!.style.height)).toBeCloseTo(VIEW_HEIGHT * 0.22);
    expect(parseFloat(lamp()!.style.top)).toBeCloseTo(LINE - VIEW_HEIGHT * 0.11);

    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(() => expect(lamp()).toBeNull());
    expect(document.querySelector('.app-shell')).not.toHaveAttribute('data-lamp');
  });

  it('follows mouse events on hybrid touch devices where only any-pointer is fine', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: coarse)' || query === '(any-pointer: fine)',
      addEventListener() {}, removeEventListener() {},
    }));
    await storeAmbience({ lamp: { mode: 'follow-pointer', dim: 0.45 } });
    render(<App />);
    await openPdf('HybridPointer.pdf', 125);
    fireEvent(activeReader(), new Event('scrollend'));
    await waitFor(() => expect(lamp()).toHaveAttribute('data-lamp-page', '1'), { timeout: 2000 });
    const page = document.querySelector('.pdf-page')!.getBoundingClientRect();
    const stack = document.querySelector('.page-stack')!.getBoundingClientRect();
    const at = (x: number, y: number) => ({
      left: `${page.left - stack.left + x - LAMP_PADDING}px`,
      top: `${STAGE_INSET_COMPACT + y - LAMP_PADDING}px`,
    });
    const box = () => ({ left: lamp()!.style.left, top: lamp()!.style.top });
    fireEvent.pointerMove(activeReader(), { pointerType: 'mouse', clientX: page.left + 400, clientY: page.top + 310 });
    await waitFor(() => expect(box()).toEqual(at(330, 290)));
    fireEvent.pointerMove(activeReader(), { pointerType: 'touch', clientX: page.left + 100, clientY: page.top + 110 });
    await wait(40);
    expect(box()).toEqual(at(330, 290));
  });

  it('follows the mouse paragraph by paragraph, holds over the margins, and is never stranded after a scroll', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: fine)', addEventListener() {}, removeEventListener() {},
    }));
    await storeAmbience({ lamp: { mode: 'follow-pointer', dim: 0.45 } });
    render(<App />);
    await openPdf('Pointer.pdf', 125);
    fireEvent(activeReader(), new Event('scrollend'));
    // Before the mouse moves, the lamp starts at the reading line.
    await waitFor(() => {
      expect(lamp()).toHaveAttribute('data-lamp-page', '1');
      expect(lamp()).not.toHaveAttribute('data-band');
    }, { timeout: 2000 });
    const pageLeft = () => STAGE_INSET - activeReader().scrollLeft;
    const at = (x: number, y: number) => ({ left: `${pageLeft() + x - LAMP_PADDING}px`, top: `${y - LAMP_PADDING}px` });
    const box = () => ({ left: lamp()!.style.left, top: lamp()!.style.top });

    // Right column, second paragraph (x 330, y 290 on the page).
    fireEvent.pointerMove(activeReader(), { pointerType: 'mouse', clientX: pageLeft() + 400, clientY: STAGE_INSET + 310 });
    await waitFor(() => expect(box()).toEqual(at(330, STAGE_INSET + 290)));
    // Left column, opening paragraph.
    fireEvent.pointerMove(activeReader(), { pointerType: 'mouse', clientX: pageLeft() + 100, clientY: STAGE_INSET + 110 });
    await waitFor(() => expect(box()).toEqual(at(50, STAGE_INSET + 90)));
    // Touch moves never steer the lamp.
    fireEvent.pointerMove(activeReader(), { pointerType: 'touch', clientX: pageLeft() + 400, clientY: STAGE_INSET + 310 });
    await wait(40);
    expect(box()).toEqual(at(50, STAGE_INSET + 90));

    // Over the top margin, off every page: the lamp keeps the last paragraph.
    fireEvent.pointerMove(activeReader(), { pointerType: 'mouse', clientX: 200, clientY: 10 });
    await wait(40);
    expect(box()).toEqual(at(50, STAGE_INSET + 90));
    expect(lamp()).toHaveAttribute('data-lamp-page', '1');

    // Scroll page 1 away while the pointer rests in the gap between pages: once scrolling settles, the lamp falls
    // back to the reading line (page 2, which has no text, so a band) instead of staying on a page out of view.
    const scrollTop = STAGE_INSET + 800 - 5;
    scrollTo(scrollTop);
    expect(STAGE_INSET + 800 - scrollTop).toBeLessThan(10);
    expect(STAGE_INSET + 800 + PAGE_GAP - scrollTop).toBeGreaterThan(10);
    await waitFor(() => {
      expect(lamp()).toHaveAttribute('data-lamp-page', '2');
      expect(lamp()).toHaveAttribute('data-band');
    }, { timeout: 2000 });
  });

  it('lights a vector chart through the zero-draw probe, keeping its caption separate with zero page redraws', async () => {
    render(<App />);
    await openPdf('Figure.pdf', 127);

    // The reading line lands 200px into page 3, on the chart's axis label.
    const pageTop = STAGE_INSET + 2 * (800 + PAGE_GAP);
    const scrollTop = pageTop + 200 - LINE;
    scrollTo(scrollTop);
    fireEvent(activeReader(), new Event('scrollend'));
    const pageCanvas = () => activeReader().querySelector('[data-page-number="3"] canvas.pdf-canvas');
    await waitFor(() => expect(pageDraws().some(([params]) => params?.canvas === pageCanvas())).toBe(true));
    const drawsBeforeLamp = pageDraws().filter(([params]) => params?.canvas?.closest('.pdf-page')).length;
    fireEvent.keyDown(activeReader(), { key: 'l' });
    const pageLeft = STAGE_INSET - activeReader().scrollLeft;
    await waitFor(() => {
      expect(lamp()).toHaveAttribute('data-lamp-page', '3');
      expect(parseFloat(lamp()!.style.top)).toBeCloseTo(pageTop - scrollTop + 160 - LAMP_PADDING);
      expect(parseFloat(lamp()!.style.height)).toBeCloseTo(110 + 2 * LAMP_PADDING);
    }, { timeout: 2000 });
    expect(parseFloat(lamp()!.style.left)).toBeCloseTo(pageLeft + 50 - LAMP_PADDING);
    expect(parseFloat(lamp()!.style.width)).toBeCloseTo(500 + 2 * LAMP_PADDING);
    expect(lamp()).not.toHaveAttribute('data-band');

    expect(figurePage.filterResults).toEqual([figurePage.operatorList.fnArray.map(() => false)]);
    const probes = pageRender.mock.calls.filter(([params]) => params?.operationsFilter);
    for (const [params] of probes) {
      expect(params?.canvas).toMatchObject({ isConnected: false, width: 1, height: 1 });
    }
    for (const [params] of pageRender.mock.calls) {
      expect(params).not.toHaveProperty('recordImages');
      expect(params).not.toHaveProperty('recordOperations');
    }

    // The caption below the chart keeps a separate lamp block.
    const caption = pageTop + 277 - LINE;
    scrollTo(caption);
    await waitFor(() => expect(parseFloat(lamp()!.style.top)).toBeCloseTo(pageTop - caption + 272 - LAMP_PADDING));
    expect(parseFloat(lamp()!.style.width)).toBeCloseTo(230 + 2 * LAMP_PADDING);
    const below = pageTop + 310 - LINE;
    scrollTo(below);
    await waitFor(() => expect(parseFloat(lamp()!.style.top)).toBeCloseTo(pageTop - below + 290 - LAMP_PADDING), { timeout: 2000 });
    expect(pageDraws().filter(([params]) => params?.canvas?.closest('.pdf-page'))).toHaveLength(drawsBeforeLamp);
    expect(figurePage.filterResults).toHaveLength(1);
  });

  it('lights a tagged fraction, a whole table and a whole algorithm without extra canvas draws or text passes', async () => {
    mathAndRuledBlocksPage.enabled = true;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: fine)', addEventListener() {}, removeEventListener() {},
    }));
    render(<App />);
    await openPdf('MathAndTable.pdf', 128);
    fireEvent(activeReader(), new Event('scrollend'));
    const page = activeReader().querySelector('[data-page-number="1"]')!;
    const canvas = page.querySelector('canvas.pdf-canvas');
    await waitFor(() => expect(pageDraws().some(([params]) => params?.canvas === canvas)).toBe(true));
    await wait(450);
    const drawsBeforeLamp = pageDraws().length;
    rememberLampMode('follow-pointer');
    fireEvent.keyDown(activeReader(), { key: 'l' });
    const { left, top } = page.getBoundingClientRect();
    const pointAt = (x: number, y: number) => fireEvent.pointerMove(activeReader(), {
      pointerType: 'mouse', clientX: left + x, clientY: top + y,
    });
    const expectLampBox = (x: number, y: number, width: number, height: number) => {
      expect(lamp()).toHaveAttribute('data-lamp-page', '1');
      expect(lamp()).not.toHaveAttribute('data-band');
      expect(parseFloat(lamp()!.style.left)).toBeCloseTo(left + x - LAMP_PADDING);
      expect(parseFloat(lamp()!.style.top)).toBeCloseTo(top + y - LAMP_PADDING);
      expect(parseFloat(lamp()!.style.width)).toBeCloseTo(width + 2 * LAMP_PADDING);
      expect(parseFloat(lamp()!.style.height)).toBeCloseTo(height + 2 * LAMP_PADDING);
    };

    await waitFor(() => expect(mathAndRuledBlocksPage.filterResults).toEqual([[false, false, false, false, false, false, false]]));
    pointAt(151, 264); // The fraction bar extends to the left of the text.
    await waitFor(() => expectLampBox(138, 250, 399, 29));

    pointAt(83, 335);
    await waitFor(() => expectLampBox(65, 330, 180, 10));
    for (const [x, y] of [[53, 356], [88, 380], [247, 412], [476, 441], [547, 462]]) {
      pointAt(x, y);
      await waitFor(() => expectLampBox(50, 356, 500, 106));
    }

    for (const [x, y] of [[53, 486], [80, 502], [545, 516], [70, 533], [130, 553], [547, 576]]) {
      pointAt(x, y);
      await waitFor(() => expectLampBox(50, 486, 500, 90));
    }

    expect(pageDraws()).toHaveLength(drawsBeforeLamp);
    expect(textGate.calls.filter((page) => page === 1)).toHaveLength(1);
    expect(mathAndRuledBlocksPage.filterResults).toHaveLength(1);
  });

  it('ignores an extraction that finishes after the lamp was switched off, then reuses its cached result', async () => {
    let release!: () => void;
    textGate.wait = new Promise((resolve) => { release = resolve; });
    render(<App />);
    await openPdf('Late.pdf', 126);
    fireEvent(activeReader(), new Event('scrollend'));
    fireEvent.keyDown(activeReader(), { key: 'l' });
    // While the page is still being extracted the lamp shows a band at the reading line. (The background outline
    // scan may be the one that started the extraction, so wait for the lamp itself.)
    await waitFor(() => {
      expect(textGate.calls).toContain(1);
      expect(lamp()).toHaveAttribute('data-band');
    }, { timeout: 2000 });

    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(() => expect(lamp()).toBeNull());
    const errors = vi.spyOn(console, 'error');
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(lamp()).toBeNull();
    expect(errors).not.toHaveBeenCalled();

    const extractions = textGate.calls.filter((page) => page === 1).length;
    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(() => {
      expect(lamp()).not.toHaveAttribute('data-band');
      expect(lamp()!.style.top).toBe(`${STAGE_INSET + 90 - LAMP_PADDING}px`);
    }, { timeout: 2000 });
    expect(textGate.calls.filter((page) => page === 1)).toHaveLength(extractions);
  });

  it('shows only in the active window and shades inactive panes at half strength', async () => {
    await storeAmbience({ lamp: { mode: 'follow-scroll', dim: 0.6 } });
    render(<App />);
    await openPdf('Split.pdf', 122);
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
    const shell = document.querySelector<HTMLElement>('.app-shell')!;
    expect(shell.style.getPropertyValue('--lamp-pane-dim')).toBe(String(0.6 * INACTIVE_PANE_DIM_FACTOR));

    runMenuAction('Split vertically');
    await waitFor(() => expect(document.querySelectorAll('.reader-scroll')).toHaveLength(2));
    await waitFor(() => expect(document.querySelectorAll('.reading-lamp')).toHaveLength(1), { timeout: 2000 });
    const panes = Array.from(document.querySelectorAll<HTMLElement>('.reader-scroll'));
    const active = activeReader();
    const inactive = panes.find((pane) => pane !== active)!;
    expect(active.querySelector('.reading-lamp')).toBeInTheDocument();
    expect(inactive.querySelector('.reading-lamp')).toBeNull();
    expect(inactive.closest('.window-pane')).not.toHaveAttribute('data-active');

    fireEvent.pointerDown(inactive);
    await waitFor(() => expect(inactive.querySelector('.reading-lamp')).toBeInTheDocument(), { timeout: 2000 });
    expect(active.querySelector('.reading-lamp')).toBeNull();
  });

  it('steps back while an annotation popover is open', async () => {
    await storeAmbience({ lamp: { mode: 'follow-scroll', dim: 0.5 } });
    render(<App />);
    await openPdf('Popover.pdf', 123);
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
    expect(lamp()!.style.getPropertyValue('--lamp-dim')).toBe('0.5');

    fireEvent.click(screen.getByRole('button', { name: 'Place sticky note' }));
    const placement = activeReader().querySelector<HTMLElement>('[data-page-number="1"] .annotation-placement')!;
    fireEvent.pointerDown(placement, { pointerId: 1, clientX: 200, clientY: 200 });
    fireEvent.pointerUp(placement, { pointerId: 1, clientX: 200, clientY: 200 });
    const marker = await waitFor(() => {
      const found = activeReader().querySelector<HTMLElement>('.annotation-marker');
      expect(found).toBeInTheDocument();
      return found!;
    });
    fireEvent.click(marker);
    await waitFor(() => expect(lamp()!.style.getPropertyValue('--lamp-dim')).toBe(String(0.5 * POPOVER_DIM_FACTOR)));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(lamp()!.style.getPropertyValue('--lamp-dim')).toBe('0.5'));
    // The lamp never takes pointer events away from selection, notes or links.
    expect(lamp()!.className).toBe('reading-lamp');
  });
});

describe('reading ruler and atmosphere settings', () => {
  it('sizes the ruler from the line pitch, follows the panel settings, and never redraws a page canvas', async () => {
    render(<App />);
    await openPdf('Ruler.pdf', 124);
    fireEvent(activeReader(), new Event('scrollend'));
    await waitFor(() => expect(pageDraws().length).toBeGreaterThan(0));
    await wait(450);
    const drawn = pageDraws().length;

    fireEvent.keyDown(activeReader(), { key: 'L', shiftKey: true });
    const ruler = () => document.querySelector<HTMLElement>('.reading-ruler');
    // Median 14pt line pitch on the 800px page at 100%.
    await waitFor(() => expect(ruler()?.style.height).toBe('14px'), { timeout: 2000 });
    expect(ruler()).toHaveAttribute('data-tint', 'neutral');
    expect(ruler()!.style.transform).toBe(`translateY(${Math.round(LINE - 7)}px)`);
    expect(ruler()!.closest('.reading-ruler-anchor')).toBeInTheDocument();
    // Mouse movement only rewrites the transform.
    fireEvent.pointerMove(activeReader(), { pointerType: 'mouse', clientX: 200, clientY: 400 });
    await waitFor(() => expect(ruler()!.style.transform).toBe('translateY(393px)'));

    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
    expect(ruler()).toHaveAttribute('data-with-lamp');

    // Lamp and ruler settings live in Settings › Reading, which loads lazily.
    await openSettings();
    fireEvent.click(screen.getByRole('tab', { name: 'Reading' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reading' });
    const lines = within(dialog).getByRole('group', { name: 'Lines' });
    fireEvent.click(within(lines).getByRole('button', { name: '3' }));
    await waitFor(() => expect(ruler()?.style.height).toBe('42px'));
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'Tint' })).getByRole('button', { name: 'Amber' }));
    await waitFor(() => expect(ruler()).toHaveAttribute('data-tint', 'amber'));

    fireEvent.click(within(within(dialog).getByRole('group', { name: 'Reading lamp' })).getByRole('button', { name: 'Follow pointer' }));

    // Warmth and paper texture are CSS-only switches on the shell, set from Settings › Ambience.
    fireEvent.click(screen.getByRole('tab', { name: 'Ambience' }));
    await within(dialog).findByRole('group', { name: 'Evening warmth' });
    const shell = document.querySelector<HTMLElement>('.app-shell')!;
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'Evening warmth' })).getByRole('button', { name: 'Always' }));
    await waitFor(() => expect(shell).toHaveAttribute('data-warmth'));
    expect(shell.style.getPropertyValue('--paper-warmth')).toBe('0.500');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paper texture and page depth' }));
    await waitFor(() => expect(shell).toHaveAttribute('data-paper-texture'));
    expect(activeReader().querySelector('[data-reading-page]')).toHaveAttribute('data-page-number', '1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fade glosses as you learn words' }));

    await waitFor(async () => expect((await readerStorage.readPreferences())?.ambience).toMatchObject({
      lamp: { mode: 'follow-pointer', dim: 0.45 },
      ruler: { enabled: true, lines: 3, tint: 'amber' },
      warmth: { schedule: 'always', strength: 0.5 },
      paperTexture: true,
      fadingGloss: true,
    }));
    await wait(450);
    expect(pageDraws()).toHaveLength(drawn);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close settings' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});


function rulerDoc() {
  return {
    getPage: async () => ({
      rotate: 0,
      getViewport: () => ({ width: 600, height: 800, userUnit: 1, convertToViewportPoint: (x: number, y: number) => [x, 800 - y] }),
      getTextContent: async () => ({ items: textItems }),
    }),
  } as unknown as PDFDocumentProxy;
}

function RulerHarness({ doc, pageRotation = 0, touch = false }: { doc: PDFDocumentProxy; pageRotation?: number; touch?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const locator = useMemo(() => ({ rowPagesAt: () => [1], getPageElement: () => page.current ?? undefined }), []);
  return <div className="reader-scroll" ref={root}>
    <ReadingRuler root={root} locator={locator} doc={doc} docInstance={1} pages={[{ width: 600, height: 800, rotation: pageRotation }]}
      scale={1} rotation={0} ruler={{ enabled: true, lines: 1, tint: 'neutral' }} touch={touch} withLamp={false} layoutKey="k" />
    <div data-page-number="1" ref={page} style={{ width: '600px', height: '800px' }} />
  </div>;
}

describe('reading ruler on its own', () => {
  const ruler = () => document.querySelector<HTMLElement>('.reading-ruler')!;

  it('falls back to the 1.6em estimate on a page whose intrinsic /Rotate turns its lines sideways', async () => {
    const upright = rulerDoc();
    const { unmount } = render(<RulerHarness doc={upright} />);
    await waitFor(() => expect(ruler().style.height).toBe('14px'));
    unmount();

    const turned = rulerDoc();
    render(<RulerHarness doc={turned} pageRotation={90} />);
    await waitFor(() => expect(peekPageLayout(turned, 1, 1)?.lineHeight).toBeCloseTo(14 / 800));
    await wait(20);
    expect(ruler().style.height).toBe('25.6px');
  });

  it('moves with its touch handle by dragging and with the arrow keys, reporting its position', async () => {
    render(<RulerHarness doc={rulerDoc()} touch />);
    await waitFor(() => expect(ruler().style.height).toBe('14px'));
    const handle = screen.getByRole('slider', { name: 'Drag reading ruler' });
    expect(ruler()).not.toHaveAttribute('aria-hidden');
    expect(handle).toHaveAttribute('aria-valuenow', String(Math.round(READING_LINE_RATIO * 100)));
    expect(ruler().style.transform).toBe(`translateY(${Math.round(VIEW_HEIGHT * READING_LINE_RATIO - 7)}px)`);

    fireEvent.pointerDown(handle, { pointerId: 3, pointerType: 'touch', clientY: 250 });
    fireEvent.pointerMove(handle, { pointerId: 3, pointerType: 'touch', clientY: 300 });
    expect(handle).toHaveAttribute('aria-valuenow', '50');
    expect(ruler().style.transform).toBe('translateY(293px)');
    // Another finger does not move it, and the drag is clamped to 8–92% of the pane.
    fireEvent.pointerMove(handle, { pointerId: 4, pointerType: 'touch', clientY: 100 });
    expect(handle).toHaveAttribute('aria-valuenow', '50');
    fireEvent.pointerMove(handle, { pointerId: 3, pointerType: 'touch', clientY: 2000 });
    expect(handle).toHaveAttribute('aria-valuenow', '92');
    fireEvent.pointerMove(handle, { pointerId: 3, pointerType: 'touch', clientY: 300 });
    fireEvent.pointerUp(handle, { pointerId: 3, pointerType: 'touch', clientY: 300 });
    fireEvent.pointerMove(handle, { pointerId: 3, pointerType: 'touch', clientY: 500 });
    expect(handle).toHaveAttribute('aria-valuenow', '50');

    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(handle).toHaveAttribute('aria-valuenow', '48');
    expect(ruler().style.transform).toBe(`translateY(${Math.round(VIEW_HEIGHT * 0.48 - 7)}px)`);
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(handle).toHaveAttribute('aria-valuenow', '52');
    expect(ruler().style.transform).toBe(`translateY(${Math.round(VIEW_HEIGHT * 0.52 - 7)}px)`);
  });
});

describe('phase 12 overlay CSS', () => {
  const css = ['app.css', 'ambience.css']
    .map((file) => readFileSync(resolve(process.cwd(), 'src/styles', file), 'utf8'))
    .join('');
  const rule = (selector: string) => {
    const blocks: string[] = [];
    for (let at = css.indexOf(`${selector} {`); at >= 0; at = css.indexOf(`${selector} {`, at + 1)) {
      blocks.push(css.slice(at, css.indexOf('}', at)));
    }
    expect(blocks, selector).not.toHaveLength(0);
    return blocks.join('\n');
  };
  const tokens = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
  const zIndex = (selector: string) => {
    const match = /z-index:\s*(?:calc\()?var\((--z-[\w-]+)\)(?:\s*\+\s*(\d+))?/.exec(rule(selector));
    expect(match, selector).not.toBeNull();
    const base = tokens.match(new RegExp(`${match![1]}:\\s*(\\d+);`));
    return Number(base?.[1]) + Number(match![2] ?? 0);
  };

  it('paints paper grain with a static 64px RGBA PNG tile', () => {
    const paper = rule('.app-shell[data-paper-texture] .reader-scroll:is([data-paper="light"], [data-paper="sepia"]) .pdf-page::after');
    const base64 = /background-image:\s*url\("data:image\/png;base64,([A-Za-z0-9+/=]+)"\)/.exec(paper)?.[1];
    expect(base64).toBeDefined();
    const png = Buffer.from(base64!, 'base64');
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]]).toEqual([64, 64, 8, 6]);
    expect(paper).toMatch(/background-size:\s*96px 96px/);
    expect(paper).toMatch(/mix-blend-mode:\s*multiply/);
    expect(paper).toMatch(/opacity:\s*\.035/);
    expect(rule('.app-shell[data-paper-texture] .reader-scroll[data-paper="sepia"] .pdf-page::after')).toMatch(/opacity:\s*\.05/);
    expect(css).not.toContain('feTurbulence');
  });

  it('contains the lamp inside the page stack and puts the inactive-pane veil above every in-pane overlay', () => {
    expect(rule('.page-stack')).toMatch(/position:\s*relative/);
    const clip = rule('.reading-lamp-clip');
    for (const declaration of [/position:\s*absolute/, /inset:\s*0/, /overflow:\s*clip/, /pointer-events:\s*none/]) {
      expect(clip).toMatch(declaration);
    }
    // Phase 20: the shade is flat, transform-moved pieces; no blurred or spread shadow repaints on a move.
    expect(css).not.toMatch(/reading-lamp[^{]*\{[^}]*box-shadow/);
    expect(css).not.toMatch(/200vmax/);
    expect(rule('.reading-lamp-shade')).toMatch(/fill:\s*rgb\(var\(--lamp-shade\)\)/);
    expect(rule('.reading-lamp-glass')).toMatch(/opacity:\s*var\(--lamp-dim\)/);
    expect(rule('.reading-lamp')).toMatch(/contain:\s*layout style/);
    const veil = zIndex('.app-shell[data-lamp] .window-pane:not([data-active])::before');
    expect(veil).toBeGreaterThan(zIndex('.reading-lamp-clip'));
    expect(veil).toBeGreaterThan(zIndex('.reading-ruler-anchor'));
    expect(rule('.app-shell[data-lamp] .window-pane:not([data-active])::before')).toMatch(/pointer-events:\s*none/);
  });

  it('keys night-paper warmth on the pane paper, not the app theme', () => {
    expect(rule('.app-shell[data-warmth] .reader-scroll[data-paper="night"] .pdf-canvas-stage::after')).toMatch(/soft-light/);
    expect(css).not.toMatch(/data-theme="dark"\][^{]*pdf-canvas-stage::after/);
  });
});
