// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync, readdirSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import App from '../src/App';
import { Popover } from '../src/components/layout/controls';
import { resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { PAGE_GAP, PILL_RESERVE, STAGE_INSET, STAGE_INSET_COMPACT, stepScale } from '../src/core/pdf/zoom';
import { resetAmbienceRuntimeForTests } from '../src/store/ambienceRuntime';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { ReaderPreferences } from '../src/types';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { openSettings, runMenuAction } from './shellHelpers';

const widePage = { width: 844, height: 800 };
const portraitPage = { width: 612, height: 792 };
let page = widePage;
let numPages = 2;
const renderPage = vi.fn<(number: number, scale: number, active: boolean) => void>();
const drawPage = vi.fn<(number: number, scale: number) => void>();
const resizeCallbacks = new Set<ResizeObserverCallback>();

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: page.width * scale, height: page.height * scale, rotation: 0,
          viewBox: [0, 0, page.width, page.height],
        }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));

vi.mock('../src/components/viewer/PdfPage', async () => {
  const { memo, useLayoutEffect } = await import('react');
  const { useReaderActions } = await import('../src/store/useReaderStore');
  return { markPointerActivatedDoc: vi.fn(), PdfPage: memo(function PdfPage({ scale, number, active }: {
    scale: number; number: number; active: boolean;
  }) {
    const { setRightTab } = useReaderActions();
    renderPage(number, scale, active);
    useLayoutEffect(() => {
      if (active) drawPage(number, scale);
    }, [active, number, scale]);
    return <div className="pdf-page" data-page-number={number} style={{ width: page.width * scale, height: page.height * scale }}>
      {number === 1 && <button type="button" onClick={() => setRightTab('translate', true, true)}>Pin translation</button>}
    </div>;
  }) };
});

const css = readFileSync('src/styles/app.css', 'utf8');
const annotations = readFileSync('src/styles/annotations.css', 'utf8');
const tokens = readFileSync('src/styles/tokens.css', 'utf8');
const tokenPx = (name: string) => Number(tokens.match(new RegExp(`--${name}: (\\d+)px`))?.[1]);

beforeEach(async () => {
  page = widePage;
  numPages = 2;
  renderPage.mockClear();
  drawPage.mockClear();
  resetAmbienceRuntimeForTests();
  localStorage.clear();
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe() { resizeCallbacks.add(this.callback); }
    disconnect() { resizeCallbacks.delete(this.callback); }
    unobserve() {}
  });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    value(this: HTMLElement, { left, top }: ScrollToOptions) {
      if (left !== undefined) this.scrollLeft = Math.max(0, left);
      if (top !== undefined) this.scrollTop = Math.max(0, top);
    },
  });
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  resetScrollActivity();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resizeCallbacks.clear();
});

async function openPdf(name = 'A long reference about the craft of a reading interface.pdf') {
  const file = new File(['%PDF', name], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(name).buffer });
  fireEvent.change(await screen.findByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('heading', { name, level: 1 });
  return screen.findByRole('main', { name: 'PDF pages' });
}

async function openReader(prefs: Partial<ReaderPreferences> = {}) {
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', trimMargins: false, ...prefs });
  render(<App />);
  return openPdf();
}

function pageWidth(reader: HTMLElement) {
  return parseFloat(reader.querySelector<HTMLElement>('.pdf-page')!.style.width);
}

function pageHeight(reader: HTMLElement) {
  return parseFloat(reader.querySelector<HTMLElement>('.pdf-page')!.style.height);
}

function mockReaderSize(clientWidth: number, clientHeight: number) {
  // jsdom has no layout. Supply the dimensions the real viewer measures.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.reader-scroll') ? clientWidth : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.reader-scroll') ? clientHeight : 0;
  });
}

it('keeps the fit-page pill reserve token and fallback in sync', () => {
  expect(PILL_RESERVE).toBe(64);
  expect(tokenPx('pill-reserve')).toBe(PILL_RESERVE);
});

it.each([[1280, 800], [1440, 900], [1920, 1080]])('keeps fit-page, fit-width and manual zoom within their expected bounds at %i×%i', async (width, height) => {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
  // Use the desk tracks and a classic 8px scrollbar gutter.
  const clientWidth = width - 260 - 320 - 8;
  const clientHeight = height - 52 - 36 - tokenPx('space-2');
  mockReaderSize(clientWidth, clientHeight);
  const reader = await openReader({ fitMode: 'fit-page' });
  expect(reader).toHaveClass('scroll-area');
  const stack = reader.querySelector<HTMLElement>('.page-stack')!;
  expect(stack.style.getPropertyValue('--stage-inset')).toBe(`${STAGE_INSET}px`);
  expect(css).toMatch(/\.page-stack\s*\{[^}]*width: max-content; min-width: 100%; padding: var\(--stage-inset\)/);
  expect(css).toMatch(/\.page-row\s*\{[^}]*overflow: clip;\s*overflow-clip-margin: var\(--stage-inset\)/);
  expect(css).toMatch(/\.reader-scroll\s*\{\s*overflow: auto;/);

  const fitWidth = clientWidth - 2 * STAGE_INSET;
  const fitPage = Math.min(fitWidth, (clientHeight - STAGE_INSET - PILL_RESERVE) * page.width / page.height);
  const row = stack.querySelector('.page-row')!;
  await waitFor(() => expect(pageWidth(reader)).toBeCloseTo(fitPage, 6));
  expect(pageWidth(reader) + 2 * STAGE_INSET).toBeLessThanOrEqual(clientWidth + 1e-8);
  expect(row.hasAttribute('data-inset-folio')).toBe((clientWidth - fitPage) / 2 < 48);
  fireEvent.keyDown(reader, { key: 'w' });
  await waitFor(() => expect(pageWidth(reader)).toBeCloseTo(fitWidth, 6));
  // Outside placement would put a 21px folio and 8px gap beyond the reader at fit-width.
  expect(STAGE_INSET + fitWidth + tokenPx('space-2') + 21).toBeGreaterThan(clientWidth);
  expect(row).toHaveAttribute('data-inset-folio');
  expect(css).toMatch(/\[data-inset-folio\] \.page-folio\s*\{\s*right: var\(--space-2\); left: auto;/);

  fireEvent.keyDown(reader, { key: '+' });
  await waitFor(() => expect(pageWidth(reader)).toBeCloseTo(page.width * stepScale(fitWidth / page.width, 1), 2));
});

it.each([portraitPage, widePage].flatMap((dimensions) => [
  { dimensions, width: 1280, height: 800, clearance: dimensions === widePage ? 21.573 : 16 },
  { dimensions, width: 1440, height: 900, clearance: 16 },
  { dimensions, width: 900, height: 800, clearance: 8 },
]))('clears the pill by $clearance px at $width×$height for a $dimensions.width×$dimensions.height single page', async ({ dimensions, width, height, clearance }) => {
  page = dimensions;
  numPages = 1;
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
  const deskMargin = width > 950 ? tokenPx('space-2') : 0;
  const clientWidth = width - (width > 950 ? 260 + 320 : 0) - 8;
  const clientHeight = height - 52 - 36 - deskMargin;
  mockReaderSize(clientWidth, clientHeight);
  const reader = await openReader();
  const pill = reader.closest('.workspace')!.querySelector('.annotation-pill');
  expect(pill).toBeInTheDocument();
  expect(pill).not.toHaveAttribute('data-quiet');
  expect(reader.scrollTop).toBe(0);
  expect(reader.querySelectorAll('.pdf-page')).toHaveLength(1);
  expect(reader.querySelector('.end-colophon')).toBeInTheDocument();
  const pillTop = clientHeight - (width > 950 ? 48 : 56);
  const pageBottom = STAGE_INSET + pageHeight(reader);
  expect(pageBottom).toBeLessThan(pillTop);
  expect(pillTop - pageBottom).toBeCloseTo(clearance, 6);
});

it('uses the full fit-page height in focus mode and when switching to compact touch UI', async () => {
  page = portraitPage;
  const clientHeight = 700;
  mockReaderSize(960, clientHeight);
  const reader = await openReader();
  const shell = reader.closest('.app-shell')!;
  const pill = shell.querySelector('.annotation-pill')!;
  const reservedHeight = clientHeight - STAGE_INSET - PILL_RESERVE;
  expect(pageHeight(reader)).toBeCloseTo(reservedHeight);

  fireEvent.keyDown(reader, { key: 'F', shiftKey: true });
  expect(shell).toHaveAttribute('data-focus-mode', 'true');
  expect(pill).toHaveAttribute('data-quiet', 'true');
  expect(pageHeight(reader)).toBeCloseTo(clientHeight - 2 * STAGE_INSET);

  fireEvent.click(screen.getByRole('button', { name: 'Exit focus mode' }));
  expect(pill).not.toHaveAttribute('data-quiet');
  expect(pageHeight(reader)).toBeCloseTo(reservedHeight);

  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: media === '(pointer: coarse)', media, addEventListener() {}, removeEventListener() {},
  }));
  fireEvent.resize(window);
  expect(shell).toHaveAttribute('data-compact-touch-ui', 'true');
  expect(shell.querySelector('.annotation-pill')).toBeNull();
  expect(pageHeight(reader)).toBeCloseTo(clientHeight - 2 * STAGE_INSET_COMPACT);
});

it('reserves space in both panes of a horizontal split', async () => {
  page = portraitPage;
  const paneHeight = 360;
  mockReaderSize(852, paneHeight);
  await openReader();
  runMenuAction('Split horizontally');
  await waitFor(() => {
    const panes = screen.getAllByRole('main', { name: 'PDF pages' });
    expect(panes).toHaveLength(2);
    for (const pane of panes) expect(pageHeight(pane)).toBeCloseTo(paneHeight - STAGE_INSET - PILL_RESERVE);
  });
});

it('draws each page once at the measured fit-page scale through lamp toggles and pill hover', async () => {
  page = portraitPage;
  const clientHeight = 700;
  mockReaderSize(1350, clientHeight);
  const style = document.createElement('style');
  // A different token exposes any draw at the fallback scale before measurement settles.
  style.textContent = '.reader-scroll { --pill-reserve: 80px; }';
  document.head.append(style);
  onTestFinished(() => style.remove());

  const reader = await openReader({ viewMode: 'double', doublePageCover: false });
  const scale = (clientHeight - STAGE_INSET - 80) / page.height;
  expect((1350 - 2 * STAGE_INSET - PAGE_GAP) / (2 * page.width)).toBeGreaterThan(scale);
  const expectedDraws = [[1, scale], [2, scale]];
  await waitFor(() => expect(drawPage.mock.calls).toEqual(expectedDraws));
  expect(renderPage.mock.calls.filter(([, , active]) => active).every(([, pageScale]) => pageScale === scale)).toBe(true);
  const renderCount = renderPage.mock.calls.length;

  const shell = reader.closest('.app-shell')!;
  const workspace = reader.closest('.workspace')!;
  const pill = workspace.querySelector('.annotation-pill')!;
  vi.spyOn(workspace, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1440, 800));
  fireEvent.keyDown(reader, { key: 'l' });
  expect(shell).toHaveAttribute('data-lamp', 'follow-scroll');
  expect(pill).toHaveAttribute('data-quiet', 'true');

  fireEvent(window, new MouseEvent('pointermove', { clientY: 780 }));
  await waitFor(() => expect(pill).not.toHaveAttribute('data-quiet'));
  fireEvent(window, new MouseEvent('pointermove', { clientY: 400 }));
  await waitFor(() => expect(pill).toHaveAttribute('data-quiet', 'true'));
  fireEvent.keyDown(reader, { key: 'l' });
  expect(shell).not.toHaveAttribute('data-lamp');
  expect(pill).not.toHaveAttribute('data-quiet');
  expect(renderPage).toHaveBeenCalledTimes(renderCount);
  expect(drawPage.mock.calls).toEqual(expectedDraws);
});

it.each([1280, 1440, 1920])('centres the page pill over the desk for every panel combination at %ipx', async (width) => {
  vi.stubGlobal('innerWidth', width);
  const reader = await openReader({ leftSidebarOpen: false, rightInspectorOpen: false });
  const workspace = reader.closest<HTMLElement>('.workspace')!;
  const shell = reader.closest<HTMLElement>('.app-shell')!;
  const style = (name: string) => shell.style.getPropertyValue(name);
  const topBar = within(screen.getByRole('banner'));
  expect(topBar.getByRole('group', { name: 'Page and zoom controls' })).toHaveClass('page-pill');

  expect(style('--desk-left')).toBe('calc(var(--left-track) + var(--desk-margin-left))');
  expect(style('--desk-right')).toBe('calc(var(--right-track) + var(--desk-margin-right) + var(--desk-gutter, 0px))');
  expect(css).toMatch(/grid-template-columns: var\(--left-track\) minmax\(0, 1fr\) var\(--right-track\)/);
  expect(css).toMatch(/margin: 0 var\(--desk-margin-right\) var\(--space-2\) var\(--desk-margin-left\)/);
  expect(css).toMatch(/--desk-delta: calc\(var\(--desk-left, 0px\) - var\(--desk-right, 0px\)\)/);
  expect(css).toMatch(/--start-space: max\(0px, var\(--desk-delta\)\)/);
  expect(css).toMatch(/--end-space: max\(0px, calc\(-1 \* var\(--desk-delta\)\)\)/);
  expect(css).toMatch(/\.top-bar-center\s*\{\s*margin-inline: var\(--start-space\) var\(--end-space\)/);

  function verifyDesk(left: number, right: number) {
    const pixels = (value: string) => value.startsWith('var(') ? tokenPx(value.slice(6, -1)) : parseFloat(value) || 0;
    const leftTrack = pixels(style('--left-width'));
    const rightTrack = style('--right-track') === '0px' ? 0
      : Math.min(pixels(style('--right-width')), Math.max(280, width - leftTrack - 160));
    const leftEdge = leftTrack + pixels(style('--desk-margin-left'));
    const rightEdge = rightTrack + pixels(style('--desk-margin-right'));
    expect([leftEdge, rightEdge]).toEqual([left, right]);

    const delta = leftEdge - rightEdge;
    const marginStart = Math.max(0, delta);
    const marginEnd = Math.max(0, -delta);
    const padding = tokenPx('space-3');
    const gap = padding;
    const pillWidth = 270;
    const sideTrack = (width - 2 * (padding + gap) - pillWidth - marginStart - marginEnd) / 2;
    const pillCenter = padding + sideTrack + gap + marginStart + pillWidth / 2;
    expect(Math.abs(pillCenter - (left + width - right) / 2)).toBeLessThan(1);
  }

  expect(workspace).toHaveAttribute('data-rail', 'true');
  verifyDesk(52, 8);
  fireEvent.click(topBar.getByRole('button', { name: 'Show navigation' }));
  verifyDesk(260, 8);
  fireEvent.click(topBar.getByRole('button', { name: 'Show inspector' }));
  verifyDesk(260, 320);
  fireEvent.click(topBar.getByRole('button', { name: 'Hide navigation' }));
  verifyDesk(52, 320);
  fireEvent.click(topBar.getByRole('button', { name: 'Hide inspector' }));
  fireEvent.click(reader.querySelector('.pdf-page button')!);
  expect(workspace).toHaveAttribute('data-inspector-overlay', 'true');
  verifyDesk(52, 8);

  // A wide touch viewport has no navigation rail.
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: media === '(pointer: coarse)', media, addEventListener() {}, removeEventListener() {},
  }));
  fireEvent.resize(window);
  expect(workspace).not.toHaveAttribute('data-rail');
  verifyDesk(8, 8);
});

it('applies shared scrollbars to the reader, desk, sidebars, floating menu and Settings panes', async () => {
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  const { container } = render(<App />);
  expect(container.querySelector('.welcome-scroll')).toHaveClass('scroll-area');
  await openPdf();
  await screen.findByRole('complementary', { name: 'Document navigation' });
  await screen.findByRole('complementary', { name: 'Reader inspector' });
  expect(container.querySelector('.sidebar-content')).toHaveClass('scroll-area');
  expect(container.querySelector('.inspector-body')).toHaveClass('scroll-area');
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  expect(container.querySelector('.more-menu-panel .float-scroll')).toHaveClass('scroll-area');
  const settings = await openSettings();
  expect(settings).toHaveClass('scroll-area');
  expect(settings.querySelector('.settings-nav')).toHaveClass('scroll-area');
  expect(settings.querySelector('.settings-content')).toHaveClass('scroll-area');
  expect(css).toMatch(/\.scroll-area\s*\{\s*scrollbar-width: thin;\s*scrollbar-color: var\(--scrollbar-thumb\) var\(--well-on-desk\)/);
  expect(css).toMatch(/\.scroll-area::-webkit-scrollbar-corner\s*\{\s*background: transparent;/);
  // Every float scroller and native dialog opts into the shared scrollbar styling.
  for (const dir of ['src/components', 'src']) {
    const files = readdirSync(dir, { encoding: 'utf8', recursive: dir === 'src/components' })
      .filter((name) => name.endsWith('.tsx'));
    for (const name of files) {
      const source = readFileSync(`${dir}/${name}`, 'utf8');
      for (const [tag] of source.matchAll(/<dialog\b[\s\S]*?className="[^"]*"|className="[^"]*\bfloat-scroll\b[^"]*"/g)) {
        expect(tag, name).toContain('scroll-area');
      }
    }
  }
});

it('shows the bottom shade only while more float content lies below the fold', () => {
  let height = 320;
  let client = 160;
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.float-scroll') ? height : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.float-scroll') ? client : 0;
  });
  render(<Popover label="Float" trigger="Open">{() => <button type="button">Action</button>}</Popover>);
  fireEvent.click(screen.getByRole('button', { name: 'Float' }));
  const panel = screen.getByRole('group', { name: 'Float' });
  const content = panel.querySelector<HTMLElement>('.float-scroll')!;
  expect(content).toHaveAttribute('data-overflow-bottom');
  expect(content.nextElementSibling).toHaveClass('popover-bottom-shade');
  expect(content.nextElementSibling).toHaveAttribute('aria-hidden', 'true');
  expect(css).toMatch(/\[data-overflow-bottom\] \+ \.popover-bottom-shade\s*\{\s*opacity: 1/);
  expect(css).toMatch(/\.popover-panel::after\s*\{\s*inset-block-start: 0/);

  content.scrollTop = 159.8;
  fireEvent.scroll(content);
  expect(content).not.toHaveAttribute('data-overflow-bottom');

  content.scrollTop = 20;
  fireEvent.scroll(content);
  expect(content).toHaveAttribute('data-overflow-bottom');
  height = client;
  content.scrollTop = 0;
  act(() => { for (const resize of resizeCallbacks) resize([], {} as ResizeObserver); });
  expect(content).not.toHaveAttribute('data-overflow-bottom');

  client = 120;
  fireEvent.resize(window);
  expect(content).toHaveAttribute('data-overflow-bottom');
});

it('lets long tab labels use the space available and exposes the buffer list when the tabs overflow', async () => {
  const first = 'A long reference about the craft of a reading interface.pdf';
  await openReader();
  await openPdf('Another exceptionally long title about web document layout.pdf');
  await openPdf('Third reference for an additional reading session.pdf');
  await openPdf('Fourth reference for later.pdf');
  const list = screen.getByRole('tablist', { name: 'Open documents' });
  expect(list).toHaveClass('scroll-area');
  const tab = within(list).getByRole('tab', { name: first });
  expect(tab.querySelector('.middle-ellipsis-head')).not.toBeEmptyDOMElement();
  expect(tab.querySelector('.middle-ellipsis-tail')).toHaveTextContent(/\.pdf$/);
  expect(annotations).toMatch(/\.document-tab\s*\{[^}]*flex: 0 1 auto;[^}]*max-width: min\(320px, 40%\);[^}]*min-width: 96px/);

  let width = 350;
  Object.defineProperties(list, {
    clientWidth: { get: () => width },
    scrollWidth: { get: () => Math.max(width, 4 * 96 + 3 * 4) },
  });
  fireEvent.scroll(list);
  expect(screen.getByRole('button', { name: 'All 4' })).toBeVisible();
  width = 500;
  fireEvent.resize(window);
  expect(screen.queryByRole('button', { name: 'All 4' })).toBeNull();
});
