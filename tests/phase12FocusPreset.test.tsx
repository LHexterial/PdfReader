// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { clearParagraphCache } from '../src/core/pdf/paragraphCache';
import { PAGE_GAP, STAGE_INSET } from '../src/core/pdf/zoom';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { resetAmbienceRuntimeForTests } from '../src/store/ambienceRuntime';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { ResolvedAmbience } from '../src/types';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';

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
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const storedLamp = async () => (await readerStorage.readPreferences())?.ambience?.lamp?.mode;
const focusToggle = () => fireEvent.keyDown(activeReader(), { key: 'F', shiftKey: true });
const inFocus = () => document.querySelector('.app-shell')?.hasAttribute('data-focus-mode');

describe('focus mode lamp preset', () => {
  it('switches the lamp on for focus mode only and restores the stored state on exit', async () => {
    render(<App />);
    await openPdf('Focus.pdf', 131);
    await wait(300);
    expect(lamp()).toBeNull();

    focusToggle();
    await waitFor(() => expect(inFocus()).toBe(true));
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
    expect(document.querySelector('.app-shell')).toHaveAttribute('data-lamp', 'follow-scroll');
    // The preset is session-only: preferences still say off.
    expect(await storedLamp()).toBe('off');

    focusToggle();
    await waitFor(() => expect(inFocus()).toBe(false));
    await waitFor(() => expect(lamp()).toBeNull());
    expect(await storedLamp()).toBe('off');
  });

  it('restores the pre-focus lamp even after L is pressed during focus mode', async () => {
    await storeAmbience({ lamp: { mode: 'follow-pointer', dim: 0.45 } });
    render(<App />);
    await openPdf('Focus2.pdf', 132);
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });

    focusToggle();
    await waitFor(() => expect(inFocus()).toBe(true));
    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(() => expect(lamp()).toBeNull());
    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
    // L brings back the last mode used, not the default.
    expect(document.querySelector('.app-shell')).toHaveAttribute('data-lamp', 'follow-pointer');
    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(() => expect(lamp()).toBeNull());

    focusToggle();
    await waitFor(() => expect(inFocus()).toBe(false));
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
    expect(await storedLamp()).toBe('follow-pointer');
  });

  it('leaves the lamp off when the preset is disabled, and persists L outside focus mode', async () => {
    await storeAmbience({ focusPreset: { lamp: false } });
    render(<App />);
    await openPdf('Focus3.pdf', 133);
    focusToggle();
    await waitFor(() => expect(inFocus()).toBe(true));
    await wait(300);
    expect(lamp()).toBeNull();
    focusToggle();
    await waitFor(() => expect(inFocus()).toBe(false));

    fireEvent.keyDown(activeReader(), { key: 'l' });
    await waitFor(async () => expect(await storedLamp()).toBe('follow-scroll'));
    await waitFor(() => expect(lamp()).toBeInTheDocument(), { timeout: 2000 });
  });
});
