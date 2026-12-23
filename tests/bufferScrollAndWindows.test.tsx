// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { PAGE_GAP, STAGE_INSET } from '../src/core/pdf/zoom';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { runPaletteAction } from './shellHelpers';

const preferences = { ...DEFAULT_PREFERENCES, locale: 'en', fitMode: 'manual',
  leftSidebarOpen: false, rightInspectorOpen: false } as const;

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 5,
      getOutline: async () => null,
      getPage: async () => ({
        rotate: 0,
        getViewport: ({ scale = 1, rotation = 0 }) => ({
          width: 600 * scale, height: 800 * scale, scale, rotation, userUnit: 1,
        }),
        render: () => ({ promise: Promise.resolve(), cancel() {} }),
        streamTextContent: () => new ReadableStream(),
        getTextContent: async () => ({ items: [] }),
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

let compactTouchUi: boolean;

beforeEach(async () => {
  compactTouchUi = false;
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: compactTouchUi && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {},
  }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const root = this.closest<HTMLElement>('.reader-scroll');
    if (!root || !this.dataset.pageNumber) return new DOMRect();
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
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences(preferences);
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function activeReader() {
  return document.querySelector<HTMLElement>('.reader-scroll[data-active-window="true"]')!;
}

async function openPdf(name: string, seed: number) {
  const bytes = new Uint8Array([seed]);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await waitFor(() => {
    expect(document.title).toContain(name);
    expect(activeReader()?.querySelector('[data-page-number="1"]')).toBeInTheDocument();
  });
}

const press = (key: string, modifiers: KeyboardEventInit = {}, target: Document | Element = document) =>
  fireEvent.keyDown(target, { key, ...modifiers });
const prefix = () => press('w', { altKey: true, code: 'KeyW' });
const chord = (key: string, target?: Element) => {
  prefix();
  press(key, {}, target);
};
const hint = () => document.querySelector('.window-chord-hint');
const panes = () => screen.queryAllByRole('region', { name: /PDF window for/ });
const tab = (name: string) => screen.getByRole('tab', { name });

it('restores both PDFs to their exact pixel offsets on buffer switches', async () => {
  render(<App />);
  await openPdf('Alpha.pdf', 101);
  await openPdf('Beta.pdf', 102);
  fireEvent.click(tab('Alpha.pdf'));
  fireEvent(activeReader(), new Event('scrollend'));
  activeReader().scrollTop = 1093.25;
  activeReader().scrollLeft = 68.5;
  fireEvent.scroll(activeReader());

  fireEvent.click(tab('Beta.pdf'));
  expect(tab('Beta.pdf')).toHaveAttribute('aria-selected', 'true');
  expect(activeReader().scrollTop).toBeLessThan(PAGE_GAP + STAGE_INSET);
  fireEvent(activeReader(), new Event('scrollend'));
  activeReader().scrollTop = 260.75;
  activeReader().scrollLeft = 42.125;
  fireEvent.scroll(activeReader());

  fireEvent.click(tab('Alpha.pdf'));
  expect(tab('Alpha.pdf')).toHaveAttribute('aria-selected', 'true');
  expect(activeReader()).toMatchObject({ scrollTop: 1093.25, scrollLeft: 68.5 });
  expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');
  fireEvent.click(tab('Beta.pdf'));
  expect(activeReader()).toMatchObject({ scrollTop: 260.75, scrollLeft: 42.125 });
});

it('shows the hint for 1800 ms and clears the chord on cancellation, leaving the reader, or unmount', async () => {
  const { unmount } = render(<App />);
  prefix();
  expect(hint()).toBeNull();
  await openPdf('Alpha.pdf', 101);
  await openPdf('Beta.pdf', 102);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  prefix();
  expect(hint()).toHaveAttribute('role', 'status');
  expect(hint()).toHaveAttribute('aria-live', 'polite');
  expect(hint()).toHaveTextContent('Window: v / s / h j k l / w / c / o / =');
  act(() => vi.advanceTimersByTime(1799));
  expect(hint()).toBeVisible();
  act(() => vi.advanceTimersByTime(1));
  expect(hint()).toBeNull();
  press('v');
  expect(panes()).toHaveLength(0);

  chord('x');
  expect(hint()).toBeNull();
  press('v');
  expect(panes()).toHaveLength(0);

  prefix();
  fireEvent(window, new Event('blur'));
  expect(hint()).toBeNull();
  press('v');
  expect(panes()).toHaveLength(0);

  prefix();
  fireEvent.click(screen.getByRole('button', { name: 'Reading desk' }));
  expect(hint()).toBeNull();
  fireEvent.click(tab('Beta.pdf'));
  press('v');
  expect(panes()).toHaveLength(0);

  act(() => {
    compactTouchUi = true;
    window.dispatchEvent(new Event('resize'));
  });
  prefix();
  expect(hint()).toBeNull();

  act(() => {
    compactTouchUi = false;
    window.dispatchEvent(new Event('resize'));
  });
  const timeout = vi.spyOn(window, 'setTimeout');
  const clearTimeout = vi.spyOn(window, 'clearTimeout');
  prefix();
  const timer = timeout.mock.results[timeout.mock.calls.findIndex(([, delay]) => delay === 1800)]?.value;
  expect(timer).toBeDefined();
  unmount();
  expect(clearTimeout).toHaveBeenCalledWith(timer);
});

it('consumes one Escape to cancel the chord before a toolbar popover handles it', async () => {
  render(<App />);
  await openPdf('Alpha.pdf', 101);
  const zoom = screen.getByRole('button', { name: 'Zoom menu' });
  fireEvent.click(zoom);
  expect(zoom).toHaveAttribute('aria-expanded', 'true');
  chord('Escape', zoom);
  expect(hint()).toBeNull();
  expect(zoom).toHaveAttribute('aria-expanded', 'true');
  press('Escape', {}, zoom);
  expect(zoom).toHaveAttribute('aria-expanded', 'false');
});

it('splits, navigates, equalizes, closes, and keeps only the active pane through chords', async () => {
  render(<App />);
  await openPdf('Alpha.pdf', 101);
  chord('v');
  const [left, right] = panes();
  await openPdf('Beta.pdf', 102);
  expect(right).toHaveAccessibleName('PDF window for Beta.pdf');
  expect(right).toHaveAttribute('data-active', 'true');
  chord('s');
  const [, top, bottom] = panes();
  expect(panes()).toHaveLength(3);
  expect(bottom).toHaveAttribute('data-active', 'true');
  const [vertical, horizontal] = screen.getAllByRole('separator', { name: 'Resize split' });
  expect(vertical).toHaveAttribute('aria-orientation', 'vertical');
  expect(horizontal).toHaveAttribute('aria-orientation', 'horizontal');
  expect(horizontal.parentElement?.parentElement?.parentElement).toBe(vertical.parentElement);

  chord('k');
  expect(top).toHaveAttribute('data-active', 'true');
  chord('j');
  expect(bottom).toHaveAttribute('data-active', 'true');
  chord('h');
  expect(left).toHaveAttribute('data-active', 'true');
  chord('l');
  expect(top).toHaveAttribute('data-active', 'true');
  chord('ArrowLeft', vertical);
  expect(left).toHaveAttribute('data-active', 'true');
  expect(vertical).toHaveAttribute('aria-valuenow', '50');

  chord('w');
  expect(top).toHaveAttribute('data-active', 'true');
  prefix();
  for (const [key, modifier] of [['Control', 'ctrlKey'], ['Alt', 'altKey'], ['Meta', 'metaKey'], ['Shift', 'shiftKey']]) {
    press(key, { [modifier]: true });
    expect(hint()).toBeVisible();
  }
  press('W', { shiftKey: true });
  expect(left).toHaveAttribute('data-active', 'true');
  prefix();
  prefix();
  expect(top).toHaveAttribute('data-active', 'true');
  expect(hint()).toBeNull();

  press('ArrowRight', {}, vertical);
  press('ArrowDown', {}, horizontal);
  expect(vertical).toHaveAttribute('aria-valuenow', '55');
  expect(horizontal).toHaveAttribute('aria-valuenow', '55');
  const zoom = screen.getByRole('button', { name: 'Zoom menu' }).textContent;
  chord('=');
  expect(vertical).toHaveAttribute('aria-valuenow', '50');
  expect(horizontal).toHaveAttribute('aria-valuenow', '50');
  expect(screen.getByRole('button', { name: 'Zoom menu' }).textContent).toBe(zoom);

  chord('w');
  expect(bottom).toHaveAttribute('data-active', 'true');
  chord('c');
  expect(bottom).not.toBeInTheDocument();
  expect(panes()).toHaveLength(2);
  expect(tab('Beta.pdf')).toBeVisible();
  const keptWindow = activeReader().dataset.windowId;
  chord('o');
  expect(panes()).toHaveLength(0);
  expect(screen.getAllByRole('main', { name: 'PDF pages' })).toHaveLength(1);
  expect(activeReader()).toHaveAttribute('data-window-id', keptWindow);
  expect(tab('Alpha.pdf')).toBeVisible();
  expect(tab('Beta.pdf')).toBeVisible();
});

it('switches only the focused pane on a tab click and replaces a closed buffer in place', async () => {
  render(<App />);
  await openPdf('Alpha.pdf', 101);
  chord('v');
  await openPdf('Beta.pdf', 102);
  const [left, right] = panes();
  const leftReader = within(left).getByRole('main', { name: 'PDF pages' });
  const divider = screen.getByRole('separator', { name: 'Resize split' });
  press('ArrowRight', {}, divider);

  fireEvent.click(tab('Alpha.pdf'));
  expect(left).toHaveAccessibleName('PDF window for Alpha.pdf');
  expect(right).toHaveAccessibleName('PDF window for Alpha.pdf');
  expect(right).toHaveAttribute('data-active', 'true');
  expect(within(left).getByRole('main', { name: 'PDF pages' })).toBe(leftReader);
  fireEvent.click(tab('Beta.pdf'));
  expect(right).toHaveAccessibleName('PDF window for Beta.pdf');
  expect(within(left).getByRole('main', { name: 'PDF pages' })).toBe(leftReader);

  fireEvent.click(screen.getByRole('button', { name: 'Close Alpha.pdf' }));
  expect(screen.queryByRole('tab', { name: 'Alpha.pdf' })).toBeNull();
  expect(tab('Beta.pdf')).toHaveAttribute('aria-selected', 'true');
  expect(panes()).toEqual([left, right]);
  expect(left).toHaveAccessibleName('PDF window for Beta.pdf');
  expect(right).toHaveAccessibleName('PDF window for Beta.pdf');
  expect(right).toHaveAttribute('data-active', 'true');
  expect(divider).toBeInTheDocument();
  expect(divider).toHaveAttribute('aria-valuenow', '55');
});

it('keeps split panes and their 26px winbars in Focus mode and still handles chords', async () => {
  const { container } = render(<App />);
  await openPdf('Alpha.pdf', 101);
  chord('v');
  const existingPanes = panes();
  press('F', { shiftKey: true });
  expect(container.querySelector('.app-shell')).toHaveAttribute('data-focus-mode', 'true');
  expect(screen.queryByRole('banner')).toBeNull();
  expect(panes()).toEqual(existingPanes);
  for (const pane of panes()) expect(pane.querySelector('.window-winbar')).toBeVisible();
  expect(readFileSync('src/styles/app.css', 'utf8')).toMatch(/\.window-winbar\s*\{[^}]*height:\s*26px\b/);

  press('f', { ctrlKey: true });
  const search = await screen.findByRole('searchbox');
  act(() => activeReader().focus());
  chord('Escape', activeReader());
  expect(hint()).toBeNull();
  expect(search).toBeVisible();
  expect(container.querySelector('.app-shell')).toHaveAttribute('data-focus-mode', 'true');
  press('Escape', {}, activeReader());
  expect(search).not.toBeInTheDocument();

  chord('s');
  expect(panes()).toHaveLength(3);
  for (const pane of panes()) expect(pane.querySelector('.window-winbar')).toBeVisible();
  chord('q');
  expect(panes()).toHaveLength(2);
  expect(container.querySelector('.app-shell')).toHaveAttribute('data-focus-mode', 'true');
});

it.each([
  ['en', 'Keyboard shortcuts', 'Keyboard shortcuts', 'Windows & Splits', ['Split vertically', 'Split horizontally', 'Move window focus',
    'Cycle windows', 'Close window', 'Keep only this window', 'Equalize splits', 'Save desk layout']],
  ['zh-CN', '快捷键', '键盘快捷键', '分屏窗口', ['垂直拆分', '水平拆分', '移动窗口焦点',
    '循环切换窗口', '关闭窗口', '仅保留此窗口', '均分窗口', '保存书桌布局']],
] as const)('shows the window shortcut section in %s', async (locale, trigger, title, section, labels) => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  await readerStorage.writePreferences({ ...preferences, locale });
  render(<App />);
  // Wait for the stored locale before searching the palette.
  await screen.findAllByRole('button', { name: locale === 'zh-CN' ? '更多' : 'More' });
  await runPaletteAction(trigger);
  const dialog = await screen.findByRole('dialog', { name: title });
  const windows = within(dialog).getByRole('heading', { name: section }).closest('section')!;
  expect(within(windows).getAllByRole('term').map((term) => term.textContent)).toEqual(labels);
  expect(within(windows).getAllByRole('definition').map((definition) =>
    Array.from(definition.querySelectorAll('kbd'), (key) => key.textContent))).toEqual([
    ['Alt + W', 'V'], ['Alt + W', 'S'], ['Alt + W', 'H / J / K / L'], ['Alt + W', 'W', 'Shift + W'],
    ['Alt + W', 'C'], ['Alt + W', 'O'], ['Alt + W', '='], ['Ctrl', 'Alt', 'S'],
  ]);
});
