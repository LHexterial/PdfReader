// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { ShortcutsContent } from '../src/components/layout/ShortcutsModal';
import { translate, type MessageKey } from '../src/i18n';
import { closeLibrary } from '../src/store/libraryView';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { getReaderShortcut } from '../src/utils/shortcuts';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getOutline: async () => [],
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
  PdfViewer: () => <main aria-label="PDF pages" tabIndex={-1} />,
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  closeLibrary();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const chord = { key: 'F', shiftKey: true, ctrlKey: true };
const library = () => document.querySelector<HTMLElement>('.library-view');

async function desk() {
  render(<App />);
  return screen.findByRole('searchbox', { name: 'Search recent documents' });
}

async function reader() {
  await desk();
  const file = new File(['%PDF'], 'sample.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  return screen.findByRole('main', { name: 'PDF pages' });
}

async function expectEverything(query = '') {
  const palette = await screen.findByRole('dialog', { name: 'Command palette' });
  expect(palette).toHaveAttribute('data-scope', 'everything');
  expect(within(palette).getByRole('combobox')).toHaveValue(query);
}

it.each(['ctrlKey', 'metaKey'])('recognizes %s + Shift + F even in an input, respecting guards', modifier => {
  const shortcut = (options: KeyboardEventInit = {}) => getReaderShortcut(new KeyboardEvent('keydown', {
    key: 'F', shiftKey: true, [modifier]: true, ...options,
  }));
  expect(shortcut({ [modifier]: false })).toEqual({ command: 'toggle-focus-mode' });
  expect(shortcut()).toEqual({ command: 'desk-search' });
  expect(shortcut({ repeat: true })).toBeUndefined();
  expect(shortcut({ altKey: true })).toBeUndefined();
  const view = render(<input />);
  screen.getByRole('textbox').focus();
  expect(shortcut()).toEqual({ command: 'desk-search' });
  view.rerender(<dialog open />);
  expect(shortcut()).toBeUndefined();
});

it('opens Everything from the Desk input', async () => {
  const input = await desk();
  input.focus();
  expect(fireEvent.keyDown(input, chord)).toBe(false);
  await expectEverything();
});

it('leaves an open dialog in control of search and L', async () => {
  await desk();
  render(<dialog open />);
  expect(fireEvent.keyDown(document, chord)).toBe(true);
  expect(fireEvent.keyDown(document, { key: 'l' })).toBe(true);
  expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull();
  expect(library()).toBeNull();
});

it('only handles plain L outside Desk editors and opens Everything from the Library', async () => {
  const input = await desk();
  input.focus();
  expect(fireEvent.keyDown(input, { key: 'l' })).toBe(true);
  expect(fireEvent.keyDown(document, { key: 'l' })).toBe(true);
  input.blur();
  expect(fireEvent.keyDown(document, { key: 'l', keyCode: 229 })).toBe(true);
  for (const flag of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey', 'repeat', 'isComposing']) {
    expect(fireEvent.keyDown(document, { key: 'l', [flag]: true })).toBe(true);
  }
  expect(library()).toBeNull();
  expect(fireEvent.keyDown(document, { key: 'l' })).toBe(false);
  await waitFor(() => expect(library()).toBeInTheDocument());
  expect(fireEvent.keyDown(library()!, { key: 'l' })).toBe(true);
  expect(fireEvent.keyDown(library()!, { key: 'F', metaKey: true, shiftKey: true })).toBe(false);
  await expectEverything();
});

it('keeps L for the lamp and opens Everything while reading', async () => {
  const pages = await reader();
  const shell = document.querySelector('.app-shell');
  fireEvent.keyDown(pages, { key: 'l' });
  expect(shell).toHaveAttribute('data-lamp');
  expect(library()).toBeNull();
  fireEvent.keyDown(pages, { key: 'l' });
  expect(shell).not.toHaveAttribute('data-lamp');
  expect(fireEvent.keyDown(pages, chord)).toBe(false);
  await expectEverything();
});

it.each([['reader', 'ctrlKey'], ['focus', 'ctrlKey'], ['focus', 'metaKey']])('%s search escalates with %s + F and preserves the exact query', async (mode, modifier) => {
  const pages = await reader();
  if (mode === 'focus') fireEvent.keyDown(pages, { key: 'F', shiftKey: true });
  const find = { key: 'f', [modifier]: true };
  expect(fireEvent.keyDown(pages, find)).toBe(false);
  await waitFor(() => expect(document.activeElement).toHaveAttribute('id', mode + '-search-query'));
  const input = document.activeElement!;
  const query = '  Mixed  Case  ';
  fireEvent.change(input, { target: { value: query } });
  expect(fireEvent.keyDown(mode === 'focus' ? document : input, find)).toBe(false);
  await expectEverything(query);
});

it.each([['MacIntel', '⌘'], ['Win32', 'Ctrl']])('shows all Library and search shortcuts on %s without warnings', (platform, mod) => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  const error = vi.spyOn(console, 'error');
  const warn = vi.spyOn(console, 'warn');
  render(<ShortcutsContent />);
  const group = (key: MessageKey) => within(screen.getByRole('heading', { name: translate('en', key) }).closest('section')!);
  const libraryRows = group('shortcuts.group.library');
  const nav = group('shortcuts.sectionNav');
  function check(section: typeof nav, label: MessageKey, ...keys: string[]) {
    const row = section.getByText(translate('en', label)).closest('.shortcut-row')!;
    expect(Array.from(row.querySelectorAll('kbd'), cap => cap.textContent)).toEqual(keys);
  }
  expect(libraryRows.getAllByRole('term')).toHaveLength(7);
  check(libraryRows, 'shortcuts.library.open', 'L');
  check(libraryRows, 'shortcuts.library.pin', 'P');
  check(libraryRows, 'shortcuts.library.select', 'Space');
  check(libraryRows, 'shortcuts.library.extend', 'Shift', '↑ / ↓');
  check(libraryRows, 'shortcuts.library.selectAll', mod, 'A');
  check(libraryRows, 'shortcuts.library.tabs', '[', ']');
  check(libraryRows, 'shortcuts.library.menu', 'Shift', 'F10');
  check(nav, 'palette.searchEverything', mod, 'Shift', 'F');
  check(nav, 'shortcuts.search.scopes', 'Tab');
  check(nav, 'shortcuts.search.escalate', mod + ' + F', mod + ' + F');
  expect(error).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
});
