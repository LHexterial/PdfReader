// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { INACTIVE_PANE_DIM_FACTOR, LAMP_PADDING, LAMP_SETTLE_MS, POPOVER_DIM_FACTOR } from '../src/components/viewer/lampTarget';
import { READING_LINE_RATIO } from '../src/components/viewer/geometry';
import { clearParagraphCache } from '../src/core/pdf/paragraphCache';
import { PAGE_GAP, STAGE_INSET } from '../src/core/pdf/zoom';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { resetAmbienceRuntimeForTests } from '../src/store/ambienceRuntime';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { ResolvedAmbience } from '../src/types';
import { getReaderShortcut } from '../src/utils/shortcuts';

const pageRender = vi.hoisted(() => vi.fn(() => ({ promise: Promise.resolve(), cancel() {} })));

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
          convertToViewportPoint: (x: number, y: number) => [x * scale, (800 - y) * scale],
        }),
        render: pageRender,
        streamTextContent: () => new ReadableStream(),
        // Page 2 is a scanned page without a text layer.
        getTextContent: async () => ({ items: pageNumber === 2 ? [] : textItems }),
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
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('lamp and ruler shortcuts', () => {
  const key = (pressed: string, init: KeyboardEventInit = {}, windowPrefix = false) =>
    getReaderShortcut(new KeyboardEvent('keydown', { key: pressed, bubbles: true, cancelable: true, ...init }), windowPrefix);

  it('maps L and Shift+L without colliding with the Alt+W, L window chord', () => {
    expect(key('l')).toEqual({ command: 'toggle-lamp' });
    expect(key('L', { shiftKey: true })).toEqual({ command: 'toggle-ruler' });
    expect(key('l', { repeat: true })).toBeUndefined();
    expect(key('L', { shiftKey: true, repeat: true })).toBeUndefined();
    expect(key('l', { ctrlKey: true })).toBeUndefined();
    expect(key('l', { altKey: true })).toBeUndefined();
    expect(key('l', {}, true)).toEqual({ command: 'window-right' });
    expect(key('L', { shiftKey: true }, true)).toBeUndefined();
  });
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
    const scrollTop = STAGE_INSET + 300 - LINE;
    scrollTo(scrollTop);
    await wait(LAMP_SETTLE_MS / 2);
    scrollTo(scrollTop);
    await wait(LAMP_SETTLE_MS / 2);
    expect(lamp()!.style.top).toBe(`${STAGE_INSET + 90 - LAMP_PADDING}px`);
    await wait(LAMP_SETTLE_MS + 30);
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

  it('shows only in the active window and shades inactive panes at half strength', async () => {
    await storeAmbience({ lamp: { mode: 'follow-scroll', dim: 0.6 } });
    render(<App />);
    await openPdf('Split.pdf', 122);
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
    const shell = document.querySelector<HTMLElement>('.app-shell')!;
    expect(shell.style.getPropertyValue('--lamp-pane-dim')).toBe(String(0.6 * INACTIVE_PANE_DIM_FACTOR));

    fireEvent.click(screen.getByRole('button', { name: 'Split vertically' }));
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
    await waitFor(() => expect(pageRender).toHaveBeenCalled());
    await wait(450);
    const drawn = pageRender.mock.calls.length;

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

    // The panel opens lazily from the reading theme menu.
    fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
    fireEvent.click(screen.getByRole('button', { name: 'More ambience settings…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reading ambience' });
    const lines = within(dialog).getByRole('group', { name: 'Lines' });
    fireEvent.click(within(lines).getByRole('button', { name: '3' }));
    await waitFor(() => expect(ruler()?.style.height).toBe('42px'));
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'Tint' })).getByRole('button', { name: 'Amber' }));
    await waitFor(() => expect(ruler()).toHaveAttribute('data-tint', 'amber'));

    // Warmth and paper texture are CSS-only switches on the shell.
    const shell = document.querySelector<HTMLElement>('.app-shell')!;
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'Evening warmth' })).getByRole('button', { name: 'Always' }));
    await waitFor(() => expect(shell).toHaveAttribute('data-warmth'));
    expect(shell.style.getPropertyValue('--paper-warmth')).toBe('0.500');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paper texture and page depth' }));
    await waitFor(() => expect(shell).toHaveAttribute('data-paper-texture'));
    expect(activeReader().querySelector('[data-reading-page]')).toHaveAttribute('data-page-number', '1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fade glosses as you learn words' }));
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'Reading lamp' })).getByRole('button', { name: 'Follow pointer' }));

    await waitFor(async () => expect((await readerStorage.readPreferences())?.ambience).toMatchObject({
      lamp: { mode: 'follow-pointer', dim: 0.45 },
      ruler: { enabled: true, lines: 3, tint: 'amber' },
      warmth: { schedule: 'always', strength: 0.5 },
      paperTexture: true,
      fadingGloss: true,
    }));
    await wait(450);
    expect(pageRender).toHaveBeenCalledTimes(drawn);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close reading ambience settings' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Reading ambience' })).toBeNull());
  });
});
