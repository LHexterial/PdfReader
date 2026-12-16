// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TranslationProvider } from '../src/store/useTranslationStore';
import CommandPalette from '../src/components/layout/CommandPalette';
import { list, remember } from '../src/core/search/recentSearches';
import { collectionsStorage, readerStorage, textIndexStorage } from '../src/core/storage/db';
import { openDeskSearch, takeDeskSearchRequest } from '../src/store/deskSearchView';
import { initialState } from '../src/store/readerState';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { DeskResult, IndexProgress } from '../src/types';

const spies = vi.hoisted(() => ({
  loadPdf: vi.fn(), getDocument: vi.fn(), peek: vi.fn(), pageText: vi.fn(), release: vi.fn(),
  toast: vi.fn(), write: vi.fn(), openRecent: vi.fn(), split: vi.fn(), preferences: vi.fn(),
  close: vi.fn(), openFileToGo: vi.fn(), openDesk: vi.fn(),
}));
vi.mock('../src/core/pdf/loadPdf', () => ({ loadPdf: spies.loadPdf }));
vi.mock('pdfjs-dist', () => ({ getDocument: spies.getDocument }));
vi.mock('../src/core/pdf/peekRender', async importOriginal => ({
  ...await importOriginal<typeof import('../src/core/pdf/peekRender')>(), renderPeek: spies.peek,
}));
vi.mock('../src/store/useHistoryStore', async importOriginal => ({
  ...await importOriginal<typeof import('../src/store/useHistoryStore')>(), useOptionalHistoryActions: () => ({ showToast: spies.toast }),
}));
vi.mock('../src/core/search/catalogue', () => ({
  connectCatalogueStores: () => () => {},
  catalogueEngine: {
    ready: async () => {}, release: spies.release,
    search: async (_text: string, kinds: string[]) => rows.filter(row => kinds.includes(row.kind)),
  },
}));
vi.mock('../src/core/search/textIndexClient', () => ({
  fullTextEngine: {
    pageText: spies.pageText, progress: () => progress, subscribe: () => () => {},
    search: async () => ({ hits, total: hits.length, documents: hits.length }),
  },
}));

const docs = ['open', 'cached', 'ghost'].map(id => ({ id, name: id + '.pdf', lastPage: 2, numPages: 12 }));
const pdfDoc = { getMetadata: async () => ({ info: { Author: 'Ada' } }), getPageLabels: async () => ['i', 'ii', 'iii'] };
const note: DeskResult = {
  key: 'n', kind: 'note', documentId: 'cached', documentName: 'cached.pdf', page: 3,
  rect: [0.1, 0.4, 0.6, 0.02], snippet: 'Test <img>', marks: [[0, 4]], secondary: 'My comment', score: 1, cached: true,
};
let rows: DeskResult[];
let hits: DeskResult[];
let progress: IndexProgress;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('navigator', { platform: navigator.platform, clipboard: { writeText: spies.write } });
  rows = [note];
  hits = [];
  progress = { done: 3, total: 3, enabled: true, running: false, partial: [], bytes: 0 };
  spies.peek.mockImplementation(async () => document.createElement('canvas'));
  spies.pageText.mockResolvedValue('Around the test on this page');
  vi.spyOn(readerStorage, 'listDocuments').mockResolvedValue(docs as ReaderStoreValue['recents']);
  vi.spyOn(readerStorage, 'listCachedDocumentIds').mockResolvedValue(['open', 'cached']);
  vi.spyOn(collectionsStorage, 'get').mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  takeDeskSearchRequest();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount({ opened = false, off = false } = {}) {
  const state = initialState();
  state.preferences = { ...state.preferences, locale: 'en', indexFullText: !off };
  if (opened) {
    state.opened = { docMeta: docs[0], instance: 7, pdfDoc, outline: [] } as unknown as typeof state.opened;
    state.tabs = [{ documentId: 'open', docMeta: docs[0], tabId: 'a', currentPage: 1, runtime: state.opened }] as typeof state.tabs;
  }
  const store = { state, recents: docs, openRecent: spies.openRecent, splitWindow: spies.split, openDesk: spies.openDesk,
    setPreferences: spies.preferences, openFiles: vi.fn() } as unknown as ReaderStoreValue;
  render(<ReaderContext.Provider value={store}><TranslationProvider><CommandPalette onClose={spies.close} openFileToGo={spies.openFileToGo} /></TranslationProvider></ReaderContext.Provider>);
  return screen.getByRole('combobox');
}
const key = (key: string, modifiers = {}) => fireEvent.keyDown(screen.getByRole('combobox'), { key, ...modifiers });
const type = (value: string) => fireEvent.change(screen.getByRole('combobox'), { target: { value } });
const request = (query = 'test') => openDeskSearch({ scope: 'everything', query });
const selected = () => screen.findByRole('option', { selected: true });

it('keeps Commands narrow and cycles only available scopes with focus and a live announcement', async () => {
  const input = mount();
  const dialog = screen.getByRole('dialog');
  expect(dialog).not.toHaveAttribute('data-wide');
  expect((await selected()).textContent).toMatch(/^Open local PDF/);
  expect(screen.queryByRole('radio', { name: 'This document' })).toBeNull();
  expect(screen.getAllByRole('radio').every(chip => chip.tabIndex === -1)).toBe(true);
  key('Tab');
  expect(dialog).toHaveAttribute('data-wide', '');
  expect(input).toHaveFocus();
  expect(screen.getByText('Searching Everything')).toHaveAttribute('aria-live', 'polite');
  expect(screen.getByText(/Press Tab/)).toBeVisible();
  key('Tab');
  expect(screen.getByRole('radio', { checked: true })).toHaveTextContent('Notes');
  expect(screen.queryByText(/Press Tab/)).toBeNull();
  key('Tab', { shiftKey: true });
  expect(input).toHaveAttribute('placeholder', 'Search notes, words, terms and full text…');
  key('Tab', { shiftKey: true });
  expect(dialog).not.toHaveAttribute('data-wide');
  key('Tab', { shiftKey: true });
  expect(dialog).toHaveAttribute('data-scope', 'full-text');
  expect(screen.queryByText(/Press Tab/)).toBeNull();
});

it('falls back from a document request and remembers a dismissed hint', async () => {
  openDeskSearch({ scope: 'document', query: 'test' });
  expect(mount()).toHaveValue('test');
  expect(screen.getByRole('radio', { checked: true })).toHaveTextContent('Everything');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
  cleanup();
  request();
  mount({ opened: true });
  expect(screen.queryByText(/Press Tab/)).toBeNull();
  expect(screen.getByRole('radio', { name: 'This document' })).toBeVisible();
  await selected();
});

it('offers live collections and keeps Commands out of desk history', async () => {
  const c = { name: 'Geology', id: 'rocks', updatedAt: 1, createdAt: 1, order: 0 };
  vi.mocked(collectionsStorage.get).mockResolvedValue({ rocks: c, old: { ...c, id: 'old', name: 'Gone', removedAt: 2 } });
  mount({ opened: true });
  type('Library');
  fireEvent.click(await screen.findByRole('option', { name: /Geology/ }));
  expect(screen.queryByRole('option', { name: /Gone/ })).toBeNull();
  await waitFor(() => expect(spies.openDesk).toHaveBeenCalledOnce());
  expect(list()).toEqual([]);
});

it('marks plain text, expands groups in place, caps staggers and releases the catalogue', async () => {
  rows = Array.from({ length: 11 }, (_, i) => ({ ...note, key: String(i) }));
  rows.push({ ...note, key: 'w', kind: 'word', secondary: 'Meaning' });
  request();
  const input = mount();
  const first = await selected();
  expect(first.querySelector('mark')).toHaveTextContent('Test');
  expect(first.querySelector('img')).toBeNull();
  expect(first).toHaveTextContent('your note: My comment');
  expect(first).toHaveTextContent('cached · p. 3');
  expect(screen.getByRole('group', { name: 'Words' })).toHaveTextContent('Meaning');
  expect(input).toHaveAttribute('aria-activedescendant', first.id);
  fireEvent.click(screen.getByRole('option', { name: 'Show all 11' }));
  const notes = within(screen.getByRole('group', { name: 'Notes' }));
  await waitFor(() => expect(notes.getAllByRole('option')).toHaveLength(11));
  expect(notes.getAllByRole('option')[0]).toBe(first);
  expect(notes.getAllByRole('option')[10]).toHaveAttribute('data-state', 'entering');
  expect(notes.getAllByRole('option')[10].style.getPropertyValue('--row-index')).toBe('5');
  cleanup();
  expect(spies.release).toHaveBeenCalledOnce();
});

it('shows a running index, a document count and exact partial coverage', async () => {
  hits = [{ ...note, kind: 'text', secondary: undefined }];
  progress = { ...progress, running: true, done: 1, partial: ['cached'] };
  vi.spyOn(textIndexStorage, 'get').mockResolvedValue({ partial: { indexedPages: 8 } } as Awaited<ReturnType<typeof textIndexStorage.get>>);
  request();
  mount();
  const group = await screen.findByRole('group', { name: 'Full text' });
  expect(group).toHaveTextContent('1 in 1 document');
  expect(group).toHaveTextContent('Indexing 1 of 3 documents');
  expect(group.querySelector('[data-ornament="loop-writing"]')).toBeTruthy();
  await screen.findByText('Only the first 8 pages of cached.pdf are indexed');
});

it('offers Turn on alongside catalogue results and explains empty searches', async () => {
  request();
  mount({ off: true });
  await screen.findByText('Full text is off');
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
  expect(spies.preferences).toHaveBeenCalledWith({ indexFullText: true });
  rows = [];
  type('absent');
  await screen.findByText('Nothing found for “absent”');
  expect(screen.getByText(/Full text is off, so/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Turn on' })).toBeVisible();
  cleanup();
  progress.done = 2;
  request();
  mount();
  await screen.findByText('1 document isn’t indexed yet');
});

it('previews the settled tab, indexed page and ghost without loading any PDF', async () => {
  rows = [{ ...note, key: 'a', documentId: 'open', documentName: 'open.pdf' }, note,
    { ...note, key: 'b', documentId: 'ghost', cached: false }];
  request();
  mount({ opened: true });
  await selected();
  const preview = screen.getByTitle('Preview');
  expect(preview).toHaveAttribute('aria-hidden', 'true');
  expect(spies.peek).not.toHaveBeenCalled();
  await waitFor(() => expect(preview.querySelector('canvas')).toBeTruthy());
  expect(spies.peek).toHaveBeenCalledWith(pdfDoc, expect.objectContaining({ pageNumber: 3, top: 0.32 }),
    expect.any(Number), expect.any(AbortSignal), { docInstance: 7 });
  expect(preview.querySelector('mark')).toBeTruthy();
  key('ArrowDown');
  await within(preview).findByText(/Around the/);
  expect(spies.pageText).toHaveBeenCalledWith('cached', 3);
  expect(preview.querySelector('.desk-preview-text mark')).toHaveTextContent('test');
  key('ArrowDown');
  await within(preview).findByText('Not on this device');
  expect(preview.querySelector('.desk-preview-ghost i')).toBeTruthy();
  expect(preview).toHaveTextContent('Open the file to go there');
  expect(spies.pageText).toHaveBeenCalledOnce();
  expect(spies.loadPdf).not.toHaveBeenCalled();
  expect(spies.getDocument).not.toHaveBeenCalled();
});

it('cancels previews on selection changes and unmount', async () => {
  rows = [note, { ...note, documentId: 'open', key: 'a' }];
  request();
  mount({ opened: true });
  await selected();
  key('ArrowDown');
  cleanup();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)); });
  expect(spies.peek).not.toHaveBeenCalled();
  expect(spies.pageText).not.toHaveBeenCalled();
});

it.each([false, true])('opens at the marked rectangle with split=%s', async shiftKey => {
  request();
  mount({ opened: true });
  await selected();
  key('Enter', { shiftKey });
  expect(spies.split).toHaveBeenCalledTimes(Number(shiftKey));
  if (shiftKey) expect(spies.split).toHaveBeenCalledWith('vertical');
  expect(spies.openRecent).toHaveBeenCalledWith(docs[1], { page: 3, rect: { x: 0.1, y: 0.4, width: 0.6, height: 0.02 } });
  expect(spies.close).toHaveBeenCalledOnce();
  expect(list()).toEqual(['test']);
});

it('copies a quote with the printed page and confirms it', async () => {
  rows = [{ ...note, documentId: 'open' }];
  request();
  mount({ opened: true });
  await selected();
  key('Enter', { altKey: true });
  await waitFor(() => expect(spies.toast).toHaveBeenCalledWith({ key: 'search.quoteCopied' }));
  expect(spies.write).toHaveBeenCalledWith('"Test <img>" (Ada, p. iii)');
  expect(list()).toEqual(['test']);
});

it('hands an uncached target to WP8 with reader actions', async () => {
  rows = [{ ...note, documentId: 'ghost' }];
  request();
  mount();
  await selected();
  key('Enter');
  expect(spies.openFileToGo).toHaveBeenCalledWith(docs[2], { page: 3, rect: note.rect },
    expect.objectContaining({ openAt: spies.openRecent, openFiles: expect.any(Function) }));
  expect(spies.openRecent).not.toHaveBeenCalled();
  expect(list()).toEqual(['test']);
});

it('reuses eight recent queries by click or keyboard and clears them', async () => {
  for (let i = 0; i < 10; i++) remember('query ' + i, 'notes');
  request('');
  const input = mount();
  const recent = await screen.findByRole('group', { name: 'Recent searches' });
  expect(within(recent).getAllByRole('option')).toHaveLength(8);
  fireEvent.click(within(recent).getByText('query 4'));
  expect(input).toHaveValue('query 4');
  type('');
  key('ArrowDown');
  key('Enter');
  expect(input).toHaveValue('query 8');
  type('');
  fireEvent.click(screen.getByRole('button', { name: 'Clear recent searches' }));
  expect(list()).toEqual([]);
  expect(screen.queryByRole('option')).toBeNull();
});
