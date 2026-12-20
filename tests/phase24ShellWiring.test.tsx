// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { LibraryCiteItem } from '../src/components/library/LibraryCard';
import { closeCite, useCiteRequest } from '../src/store/citeView';
import type { CitationRecord } from '../src/types/citation';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { enMessages } from '../src/i18n/en';
import { registerSelectionNote, registerMarginNavigator } from '../src/store/marginNotesView';
import { endSkim, getSkim } from '../src/store/skimView';
import { readFileSync } from 'node:fs';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { menuAction, openSettings, findPaletteAction } from './shellHelpers';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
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
  PdfViewer: () => <main className="reader-scroll" data-window-id="pane" aria-label="PDF pages" tabIndex={-1} />,
}));

beforeEach(async () => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('bookmarks')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', trimMargins: false,
    leftSidebarOpen: true, rightInspectorOpen: false });
});

afterEach(() => {
  cleanup();
  endSkim();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function openReader() {
  render(<App />);
  const file = new File(['%PDF'], 'Phase 24.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(await screen.findByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
}

it('routes selection first, consumes successful navigation only and ends skim on lamp', async () => {
  await openReader();
  const selection = vi.fn(() => true);
  const unregister = registerSelectionNote(selection);
  fireEvent.keyDown(document, { key: 'n' });
  expect(selection).toHaveBeenCalledOnce();
  unregister();
  fireEvent.keyDown(document, { key: 'n' });
  const step = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
  const remove = registerMarginNavigator('pane', { step });
  expect(fireEvent.keyDown(document, { key: 'ArrowDown', altKey: true })).toBe(false);
  expect(fireEvent.keyDown(document, { key: 'ArrowUp', altKey: true })).toBe(true);
  expect(step.mock.calls).toEqual([[1], [-1]]);
  remove();
  fireEvent.keyDown(document, { key: 'S', shiftKey: true });
  expect(getSkim()?.paneId).toBe('pane');
  fireEvent.keyDown(document, { key: 'l' });
  expect(getSkim()).toBeNull();
  fireEvent.click(menuAction('Reading aids'));
  expect(screen.getByRole('switch', { name: 'Notes in the margin' })).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByRole('button', { name: 'Reading lamp' })).toHaveAttribute('aria-pressed', 'true');
  // Let this test's queued preference write finish before the next fixture
  // clears IndexedDB and seeds the default margin-note setting.
  fireEvent(window, new Event('pagehide'));
  await waitFor(async () => expect((await readerStorage.readPreferences())?.ambience?.paper?.marginNotes).toBe('off'));
});

it('adds two keyboard switches with descriptions to the six existing reading aids', async () => {
  await openReader();
  fireEvent.click(menuAction('Reading aids'));
  const aids = within(screen.getByRole('group', { name: 'Reading aids' }));
  expect(aids.getAllByRole('button')).toHaveLength(6);
  const notes = aids.getByRole('switch', { name: 'Notes in the margin', checked: true });
  const skim = aids.getByRole('switch', { name: 'Skim', checked: false });
  expect(notes).toHaveAccessibleDescription(enMessages['aids.preview.marginNotes']);
  expect(skim).toHaveAccessibleDescription(enMessages['aids.preview.skim']);
  notes.focus();
  fireEvent.keyDown(notes, { key: 'ArrowDown' });
  expect(skim).toHaveFocus();
  fireEvent.click(skim);
  expect(getSkim()?.paneId).toBe('pane');
});

it('toggles room below trim and switches Pages to the lazy figure panel', async () => {
  await openReader();
  fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
  const figures = screen.getByRole('radio', { name: 'Figures' });
  fireEvent.click(figures);
  expect(figures).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom menu' }));
  const room = screen.getByRole('button', { name: 'Make room for notes' });
  expect(room.previousElementSibling).toHaveTextContent('Trim margins');
  fireEvent.click(room);
  expect(room).toHaveAttribute('aria-pressed', 'true');
});

it('offers all five commands in the palette', async () => {
  await openReader();
  for (const name of ['Notes in the margin', 'Skim', 'Show figures and tables', 'Cite this paper…', 'Make room for notes']) {
    expect(await findPaletteAction(name)).toBeInTheDocument();
  }
});

it('remembers ticks across Off in paper settings', async () => {
  await openReader();
  const dialog = await openSettings();
  fireEvent.click(within(dialog).getByText('Papers'));
  const modes = within(await screen.findByRole('radiogroup', { name: 'Show notes in the margin' }));
  fireEvent.click(modes.getByRole('radio', { name: 'Ticks only' }));
  fireEvent.click(modes.getByRole('radio', { name: 'Off' }));
  expect(localStorage.getItem('lexipdf-last-margin-mode')).toBe('ticks');
  expect(modes.getByRole('radio', { name: 'Off' })).toBeChecked();
});

it('keeps mounts outside the page, gates the lamp and chip, and excludes the dev hook in production', async () => {
  const source = (path: string) => readFileSync('src/' + path + '.tsx', 'utf8');
  const viewer = source('components/viewer/PdfViewer');
  expect(viewer).toMatch(/<PdfPage[\s\S]+page-folio[\s\S]+<MarginNotesLayer[\s\S]+<SkimLayer/);
  expect(viewer).toContain("focusLayers && lampMode !== 'off' && !skimming");
  expect(viewer).toContain('showMargin && marginReady');
  expect(source('components/viewer/PeekCard').match(/<LedgerRow /g)).toHaveLength(2);
  expect(source('components/viewer/PeekCard')).toContain('<FollowTick ');
  expect(source('components/layout/RightInspector')).toContain('<PaperOverview ');
  expect(source('App')).toMatch(/skimming \? .*<SkimChip \/>[\s\S]*?tool-mode-chip/);
  expect(source('App')).toContain('<CiteHost />');
  vi.stubEnv('DEV', false);
  Reflect.deleteProperty(window, '__lexipdf');
  await openReader();
  expect(window).not.toHaveProperty('__lexipdf');
});

const citation: CitationRecord = {
  title: 'Paper', authors: [], type: 'misc', key: 'paper', edited: ['title'], updatedAt: 1,
};

it.each([
  [true, undefined, true],
  [false, citation, true],
  [false, undefined, false],
  [false, { cleared: true, updatedAt: 2 }, false],
] as const)('offers Cite for cached=%s and citation=%j when available', (cached, record, visible) => {
  function Menu() {
    const request = useCiteRequest();
    return <>
      <LibraryCiteItem cached={cached} meta={{ id: 'paper-id', citation: record }} />
      <output>{request?.documentId}</output>
    </>;
  }
  const view = render(<Menu />);
  const item = screen.queryByRole('menuitem', { name: 'Cite this paper…' });
  expect(!!item).toBe(visible);
  if (item) {
    fireEvent.click(item);
    expect(view.getByRole('status')).toHaveTextContent('paper-id');
  }
  view.unmount();
  closeCite();
});
