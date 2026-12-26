// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import postcss from 'postcss';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { FIT_COLUMN_EVENT } from '../src/components/viewer/columnView';
import { resetAutoScrollForTests } from '../src/components/viewer/autoScrollState';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { resetAmbienceRuntimeForTests } from '../src/store/ambienceRuntime';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { findPaletteAction, menuAction, runMenuAction } from './shellHelpers';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 4,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main className="reader-scroll scroll-area" aria-label="PDF pages" />,
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 800);
  resetAmbienceRuntimeForTests();
  resetAutoScrollForTests();
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('bookmarks')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', fitMode: 'fit-width' });
});

afterEach(() => {
  cleanup();
  resetAutoScrollForTests();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openReader() {
  render(<App />);
  const file = new File(['%PDF'], 'Margin Notes.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(await screen.findByLabelText('Select a PDF'), { target: { files: [file] } });
  return screen.findByRole('main', { name: 'PDF pages' });
}

const more = () => screen.getByRole('button', { name: 'More' });
const menu = () => screen.getByRole('group', { name: 'More' });
const topRows = (panel: HTMLElement) => Array.from(panel.querySelectorAll<HTMLElement>(':scope > .float-scroll > .menu-group > *'));
const css = postcss.parse(readFileSync('src/styles/app.css', 'utf8'));
const tokens = postcss.parse(readFileSync('src/styles/tokens.css', 'utf8'));

function declaration(styles: postcss.Root, selector: string, property: string) {
  let value = '';
  styles.walkRules((rule) => {
    if (rule.parent?.type !== 'root' || !rule.selectors.includes(selector)) return;
    rule.walkDecls(property, (entry) => { value = entry.value; });
  });
  return value;
}

function size(value: string): number {
  const token = /^var\((--[\w-]+)\)$/.exec(value);
  return token ? size(declaration(tokens, ':root', token[1])) : parseFloat(value);
}

it.each([['single', 16], ['double', 17]] as const)('fits all %s-page menu rows in an 800px viewport', async (mode, count) => {
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', viewMode: mode });
  const rowHeight = size(declaration(css, '.popover-panel button', 'min-height'));
  const fitHeight = size(declaration(css, '.menu-fit-row .icon-button', 'height'));
  const panelPadding = size(declaration(css, '.popover-panel > .float-scroll', 'padding'));
  const groupPadding = size(declaration(css, '.menu-group + .menu-group', 'padding-top'));
  const groupMargin = size(declaration(css, '.more-menu-panel .menu-group + .menu-group', 'margin-top'));

  // jsdom has no layout engine. Supply the measured geometry from the CSS row and group dimensions.
  const contentHeight = (panel: HTMLElement) =>
    topRows(panel).reduce((height, row) => height + (row.matches('.menu-fit-row') ? fitHeight : rowHeight), 2 * panelPadding)
    + (panel.querySelectorAll(':scope > .float-scroll > .menu-group').length - 1) * (groupPadding + groupMargin);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.more-menu-panel')) return new DOMRect(982, 48, 286, contentHeight(this));
    if (this.matches('.more-menu > .popover-trigger')) return new DOMRect(1236, 9, 32, 32);
    return new DOMRect();
  });
  await openReader();
  fireEvent.click(more());
  const panel = menu();
  await within(panel).findByRole('button', { name: 'Placeholders' });
  expect(topRows(panel)).toHaveLength(count);
  expect(within(panel).queryByRole('button', { name: 'Separate cover page' }) !== null).toBe(mode === 'double');
  const measured = contentHeight(panel);
  expect(measured).toBeGreaterThan(0);
  expect(measured).toBeLessThanOrEqual(parseFloat(panel.style.maxHeight));
  expect(parseFloat(panel.style.top) + measured).toBeLessThanOrEqual(window.innerHeight);
  expect(declaration(css, '.more-menu-panel', 'max-height')).toBe('');
  expect(panel.querySelector('.float-scroll')).not.toHaveAttribute('data-overflow-bottom');
});

it('uses one row for the three icon fit modes and shows the active mode', async () => {
  const viewer = await openReader();
  viewer.addEventListener(FIT_COLUMN_EVENT, () => { viewer.dataset.columnView = 'on'; });
  fireEvent.click(more());
  const row = () => within(menu()).getByRole('group', { name: 'Page fit' });
  expect(topRows(menu())).toContain(row());
  const fitButtons = () => within(row()).getAllByRole('button');
  expect(fitButtons()).toHaveLength(3);
  for (const [index, [label, shortcut]] of [['Fit width', 'W'], ['Fit page', 'F'], ['Fit column', 'Shift+W']].entries()) {
    const button = fitButtons()[index];
    expect(button).toHaveAccessibleName(label);
    expect(button).toHaveAttribute('aria-keyshortcuts', shortcut);
    expect(button.dataset.tip).toContain(label);
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  }
  expect(fitButtons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  // A setting leaves the menu open.
  fireEvent.click(fitButtons()[1]);
  expect(fitButtons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  fireEvent.click(fitButtons()[2]);
  await waitFor(() => expect(fitButtons().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']));
});

it.each([
  ['Reading aids', 'Reading lamp', 'Reading ruler'],
  ['Windows', 'Split vertically', 'Split horizontally'],
])('opens %s with pointer and keyboard and keeps the parent open until the second Escape', async (label, first, second) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.more-submenu-panel')) return new DOMRect(0, 0, 232, 200);
    if (this.matches('.more-menu-panel')) return new DOMRect(980, 48, 286, 552);
    if (this.matches('.more-menu .popover-trigger')) return new DOMRect(1234, 9, 32, 32);
    if (this.textContent === label) return new DOMRect(984, 410, 278, 32);
    return new DOMRect();
  });

  await openReader();
  fireEvent.click(more());
  const trigger = within(menu()).getByRole('button', { name: label });
  const submenu = () => screen.getByRole('group', { name: label });
  const firstItem = () => within(submenu()).getByRole('button', { name: first });
  const secondItem = () => within(submenu()).getByRole('button', { name: second });

  fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
  expect(submenu()).toHaveClass('popover-panel', 'shell-menu', 'float-rise', 'more-submenu-panel');
  expect(submenu().parentElement).toHaveAttribute('data-presence', 'open');
  expect(submenu().parentElement?.parentElement).toHaveClass('app-shell');
  expect(submenu()).toHaveAttribute('data-side', 'left');
  expect(submenu().style.left).toBe('748px');
  expect(submenu().style.top).toBe('410px');
  expect(submenu().querySelector('.float-scroll')).toHaveClass('scroll-area');
  fireEvent.pointerEnter(within(menu()).getByRole('button', { name: 'Rotate clockwise' }));
  expect(screen.queryByRole('group', { name: label })).toBeNull();

  const rotate = within(menu()).getByRole('button', { name: 'Rotate clockwise' });
  const readingAidsTrigger = within(menu()).getByRole('button', { name: 'Reading aids' });
  rotate.focus();
  fireEvent.keyDown(rotate, { key: 'ArrowDown' });
  expect(readingAidsTrigger).toHaveFocus();
  fireEvent.keyDown(readingAidsTrigger, { key: 'ArrowUp' });
  expect(rotate).toHaveFocus();

  trigger.focus();
  fireEvent.click(trigger);
  fireEvent.pointerDown(firstItem());
  firstItem().focus();
  expect(more()).toHaveAttribute('aria-expanded', 'true');
  expect(firstItem()).toHaveFocus();
  fireEvent.keyDown(firstItem(), { key: 'ArrowRight' });
  expect(screen.queryByRole('group', { name: label })).toBeNull();
  expect(trigger).toHaveFocus();

  fireEvent.keyDown(trigger, { key: 'ArrowLeft' });
  expect(firstItem()).toHaveFocus();
  fireEvent.keyDown(firstItem(), { key: 'ArrowDown' });
  expect(secondItem()).toHaveFocus();
  fireEvent.keyDown(secondItem(), { key: 'ArrowUp' });
  expect(firstItem()).toHaveFocus();
  fireEvent.keyDown(firstItem(), { key: 'ArrowRight' });
  expect(trigger).toHaveFocus();
  for (const key of ['ArrowRight', 'Enter', ' ']) {
    fireEvent.keyDown(trigger, { key });
    expect(firstItem()).toHaveFocus();
    fireEvent.keyDown(firstItem(), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: label })).toBeNull();
    expect(trigger).toHaveFocus();
    expect(more()).toHaveAttribute('aria-expanded', 'true');
  }
  fireEvent.keyDown(trigger, { key: 'Escape' });
  expect(more()).toHaveAttribute('aria-expanded', 'false');
  expect(more()).toHaveFocus();
});

it('flips the submenu to the right when there is room and clamps it in a narrow viewport', async () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.more-submenu-panel')) return new DOMRect(0, 0, 232, 200);
    if (this.matches('.more-menu-panel')) return new DOMRect(36, 48, 286, 536);
    if (this.matches('.more-menu .popover-trigger')) return new DOMRect(290, 9, 32, 32);
    if (this.textContent === 'Reading aids') return new DOMRect(40, 410, 278, 32);
    return new DOMRect();
  });
  await openReader();
  fireEvent.click(more());
  fireEvent.click(within(menu()).getByRole('button', { name: 'Reading aids' }));
  const submenu = screen.getByRole('group', { name: 'Reading aids' });
  expect(submenu.style.left).toBe('322px');
  vi.stubGlobal('innerWidth', 360);
  vi.stubGlobal('innerHeight', 500);
  fireEvent.resize(window);
  expect(submenu.style.left).toBe('8px');
  expect(submenu.style.top).toBe('292px');
  fireEvent.pointerDown(screen.getByRole('main', { name: 'PDF pages' }));
  expect(more()).toHaveAttribute('aria-expanded', 'false');
  expect(submenu).not.toBeInTheDocument();
});

const readingAids = [
  ['Reading lamp', 'L'], ['Reading ruler', 'Shift+L'], ['Auto-scroll', 'Shift+A'],
  ['Inline word gloss', 'G'], ['Page bookmark', 'B'], ['Focus mode', 'Shift+F'],
] as const;

it.each(readingAids)('runs %s: a setting keeps both menus, a way of reading dismisses them', async (label, shortcut) => {
  const setting = label !== 'Auto-scroll' && label !== 'Focus mode';
  await openReader();
  const action = menuAction(label);
  expect(action).toHaveAttribute('aria-keyshortcuts', shortcut);
  expect(action).toHaveAttribute('aria-pressed', 'false');
  fireEvent.pointerDown(action);
  fireEvent.click(action);
  if (label === 'Focus mode') {
    expect(screen.getByRole('button', { name: 'Exit focus mode' })).toBeVisible();
  } else {
    expect(more()).toHaveAttribute('aria-expanded', String(setting));
  }
  expect(document.querySelector('.more-submenu-panel') !== null).toBe(setting);
  if (label !== 'Focus mode') {
    await waitFor(() => expect(menuAction(label)).toHaveAttribute('aria-pressed', 'true'));
  }
});

it.each([['Split vertically', 'vertical'], ['Split horizontally', 'horizontal']])('runs %s and dismisses both menus', async (label, direction) => {
  await openReader();
  runMenuAction(label);
  expect(more()).toHaveAttribute('aria-expanded', 'false');
  expect(document.querySelector('.more-submenu-panel')).toBeNull();
  expect(document.querySelector('.split-node')).toHaveAttribute('data-direction', direction);
});

it('keeps document selection, the palette and Settings on the Welcome desk', async () => {
  render(<App />);
  await screen.findByRole('searchbox', { name: 'Search recent documents' });
  fireEvent.click(more());
  expect(topRows(menu()).map((row) => row.getAttribute('aria-label')))
    .toEqual(['Open local PDF', 'Switch open document…', 'Command palette', 'Settings']);
});

it('keeps every desktop command searchable in the palette, including the actions removed from More', async () => {
  await openReader();
  runMenuAction('Two-page view');
  for (const name of ['Jump back', 'Jump forward', 'Translation settings', 'Backup & sync', 'Keyboard shortcuts', 'Reading desk',
    'Close document', 'Theme: Paper', 'Theme: Sepia', 'Theme: Dark']) {
    expect(within(menu()).queryByRole('button', { name })).toBeNull();
  }
  for (const name of [
    'Open local PDF', 'Find in document', 'Command palette', 'Switch open document…', 'Jump back', 'Jump forward',
    'Navigation panel', 'Inspector', 'Fit width', 'Fit page', 'Fit column', 'Trim margins', 'Two-page view',
    'Separate cover page', 'Rotate clockwise', ...readingAids.map(([label]) => label), 'Split vertically', 'Split horizontally',
    'Export annotated PDF', 'Customize toolbar…', 'Settings', 'Translation settings', 'Backup & sync',
    'Keyboard shortcuts', 'Reading desk', 'Close document', 'Theme: Paper', 'Theme: Sepia', 'Theme: Dark',
  ]) {
    expect(await findPaletteAction(name)).toBeInTheDocument();
  }
  expect(await findPaletteAction(/^Theme: Dark$/)).toBeInTheDocument();
});
