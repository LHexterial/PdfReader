// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import LibraryView from '../src/components/library/LibraryView';
import { CacheNotices } from '../src/components/library/CacheNotices';
import { tooltipHost } from '../src/components/layout/tooltipHost';
import { hasSeen, markSeen } from '../src/components/ornaments/ornamentMemory';
import { runCommand } from '../src/core/commands/catalogue';
import { assignCollection } from '../src/core/commands/library';
import { reattachFile } from '../src/core/library/reattach';
import { catalogueEngine } from '../src/core/search/catalogue';
import { collectionsStorage, readerStorage } from '../src/core/storage/db';
import { paperLinksStorage } from '../src/core/storage/paperLinksStorage';
import { closeLibrary, openLibrary } from '../src/store/libraryView';
import { dropPendingRemoval } from '../src/store/pendingRemoval';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { PdfDocumentMeta, ReaderPreferences } from '../src/types';

vi.mock('../src/core/library/reattach', () => ({ reattachFile: vi.fn() }));

const opened = vi.fn(), patched = vi.fn();
const collections = { c_rivers0001: { id: 'c_rivers0001', name: 'Rivers', order: 0, createdAt: 1, updatedAt: 1 } };
const now = Date.now();
// Eight 28px books: four to a shelf at 188px, which leaves 124px between the shelf's sides.
const docs: PdfDocumentMeta[] = Array.from({ length: 8 }, (_, i) => ({ id: 'book-' + i, name: `Paper ${i}.pdf`, size: 9,
  numPages: 10, lastPage: 3, lastOpenedAt: now - i * 1000, collections: [] }));
docs[1].citation = { type: 'article', title: 'On tidal rivers', authors: ['Ana Ribeiro', 'Joan Field', '李明'], year: 2015,
  key: 'k', edited: [], updatedAt: 1 };
let width: number, narrow: boolean, preferences: ReaderPreferences, recents: PdfDocumentMeta[];
let resize: (() => void)[] = [];

function Host({ initial }: { initial: Partial<ReaderPreferences> }) {
  const [documents, setDocuments] = useState(docs);
  const [prefs, set] = useState<ReaderPreferences>({ ...DEFAULT_PREFERENCES, locale: 'en', ...initial });
  preferences = prefs;
  recents = documents;
  const value = {
    recents: documents, cachedRecentIds: new Set(docs.slice(0, -1).map(doc => doc.id)),
    state: { preferences: prefs, deskOpen: true, activeTabId: 'reader' }, splitWindow: vi.fn(), removeRecent: vi.fn(),
    openRecent: vi.fn(), openFiles: vi.fn(), getReaderState: () => ({ deskOpen: true }),
    setPreferences: (patch: Partial<ReaderPreferences>) => set(p => ({ ...p, ...patch })),
    patchDocumentMeta: (id: string, patch: Partial<PdfDocumentMeta>) => {
      patched(id, patch);
      setDocuments(list => list.map(doc => doc.id === id ? { ...doc, ...patch } : doc));
    },
  } as unknown as ReaderStoreValue;
  return <ReaderContext.Provider value={value}><CacheNotices />
    <main className="welcome-scroll"><LibraryView onOpenRecent={opened} /></main></ReaderContext.Provider>;
}
const onShelf = { library: { sort: 'recent', view: 'grid', shelf: true } } as const;
async function mount(initial: Partial<ReaderPreferences> = onShelf) {
  await act(async () => { render(<HistoryProvider><Host initial={initial} /></HistoryProvider>); });
}
const spines = () => [...document.querySelectorAll<HTMLElement>('.spine')];
async function mountShelf() {
  await mount();
  await waitFor(() => expect(spines()).toHaveLength(8));
}
const spine = (i: number) => document.getElementById('lib-book-' + i)!;
const key = (name: string, modifiers = {}) => fireEvent.keyDown(document.activeElement!, { key: name, ...modifiers });
const at = () => document.activeElement!.id;
const selected = () => spines().filter(node => node.getAttribute('aria-selected') === 'true').map(node => node.id);

beforeEach(() => {
  localStorage.clear();
  width = 188;
  narrow = false;
  resize = [];
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: narrow && query === '(max-width: 760px)',
    addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize.push(callback); }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(collectionsStorage, 'get').mockResolvedValue(collections);
  openLibrary();
});
afterEach(() => {
  cleanup();
  closeLibrary();
  dropPendingRemoval();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('stands every book on a shelf, in the grid pattern, with the list gone', async () => {
  await mountShelf();
  const rows = screen.getAllByRole('row');
  expect(rows.map(row => row.querySelectorAll('[role=gridcell]').length)).toEqual([4, 4]);
  expect(screen.getByRole('grid', { name: 'Bookshelf' })).toHaveAttribute('aria-multiselectable', 'true');
  expect(rows[0]).toHaveAccessibleName('Shelf 1 · Today');
  expect(document.querySelector('.library-list')).toBeNull();
  expect(spines().map(node => node.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1, -1]);
  expect(spine(1)).toHaveAccessibleName('Paper 1 · Ribeiro et al. · 2015 · p. 3 / 10 · 30%');
  expect(spine(1).querySelector('.spine-year')).toHaveTextContent('2015');
  expect(spine(0).querySelector('.spine-year')).toHaveTextContent('10 p');
  expect(spine(7)).toHaveAccessibleName('Paper 7 · Not on this device · open or drop the file to continue');
  expect(spine(7)).toHaveAttribute('data-ghost');
  expect(spine(7).querySelector('.spine-gauge')).toBeNull();
});

it('shows the year the indexer found', async () => {
  vi.spyOn(paperLinksStorage, 'getMany').mockImplementation(async ids => ids.map(id => id === 'book-2'
    ? { documentId: id, algorithm: 2, identity: { source: 'detected', year: 1998 }, refs: [], builtAt: 1 } : undefined));
  await mountShelf();
  expect(spine(2).querySelector('.spine-year')).toHaveTextContent('1998');
});

it('moves along and between shelves, and opens', async () => {
  await mountShelf();
  // The first key reaches the shelf from the Library itself.
  key('ArrowRight');
  expect(at()).toBe('lib-book-1');
  key('ArrowDown');
  expect(at()).toBe('lib-book-5');
  expect(spine(5).tabIndex).toBe(0);
  key('Home'); expect(at()).toBe('lib-book-4');
  key('ArrowLeft'); expect(at()).toBe('lib-book-4');
  key('End'); expect(at()).toBe('lib-book-7');
  key('ArrowUp'); expect(at()).toBe('lib-book-3');
  key('Home', { ctrlKey: true }); expect(at()).toBe('lib-book-0');
  key('End', { ctrlKey: true }); expect(at()).toBe('lib-book-7');
  key('Home', { ctrlKey: true });
  key('Enter');
  expect(opened).toHaveBeenCalledWith(expect.objectContaining({ id: 'book-0' }));
  fireEvent.click(spine(3));
  expect(opened).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'book-3' }));
});

it('selects with Space, Shift and clicks', async () => {
  await mountShelf();
  act(() => spine(0).focus());
  key(' ');
  expect(selected()).toEqual(['lib-book-0']);
  key('ArrowRight', { shiftKey: true });
  key('ArrowDown', { shiftKey: true });
  expect(selected()).toHaveLength(6);
  expect(screen.getAllByRole('status')[0]).toHaveTextContent('6 selected');
  fireEvent.click(spine(1));
  expect(selected()).not.toContain('lib-book-1');
  expect(opened).not.toHaveBeenCalled();
  key('Escape');
  expect(selected()).toEqual([]);
});

it('opens the card menu with a right click and Shift + F10', async () => {
  await mountShelf();
  fireEvent.contextMenu(spine(2));
  expect(await screen.findByRole('menuitem', { name: 'Reading log' })).toBeTruthy();
  expect(spine(2)).toHaveAttribute('aria-expanded', 'true');
  fireEvent.contextMenu(spine(2));
  await waitFor(() => expect(spine(2)).toHaveAttribute('aria-expanded', 'false'));
  act(() => spine(4).focus());
  key('F10', { shiftKey: true });
  expect(spine(4)).toHaveAttribute('aria-expanded', 'true');
});

it('drags a book to a collection tab and leaves its ghost behind', async () => {
  await mountShelf();
  const data = new Map<string, string>();
  const dataTransfer = { setData: (type: string, value: string) => data.set(type, value), getData: (type: string) => data.get(type) ?? '',
    get types() { return [...data.keys()]; }, effectAllowed: '', dropEffect: '' };
  const tab = await screen.findByRole('tab', { name: /Rivers/ });
  fireEvent.dragStart(spine(3), { dataTransfer });
  expect(spine(3)).toHaveAttribute('data-dragging');
  fireEvent.dragOver(tab, { dataTransfer });
  fireEvent.drop(tab, { dataTransfer });
  fireEvent.dragEnd(spine(3), { dataTransfer });
  expect(spine(3)).not.toHaveAttribute('data-dragging');
  expect(patched).toHaveBeenCalledExactlyOnceWith('book-3', expect.objectContaining({ collections: ['c_rivers0001'] }));
  expect(spine(3)).toHaveAccessibleName('Paper 3 · p. 3 / 10 · 30% · Rivers');
});

it('takes the original file on a ghost spine only', async () => {
  vi.mocked(reattachFile).mockResolvedValue('reattached');
  await mountShelf();
  const file = new File(['pdf'], 'Paper 7.pdf', { type: 'application/pdf' });
  const drop = { dataTransfer: { types: ['Files'], files: [file] } };
  // The spine listens for files a moment after it is drawn.
  await waitFor(() => {
    fireEvent.dragEnter(spine(7), drop);
    expect(spine(7).querySelector('.library-card-crops')).toBeTruthy();
  });
  fireEvent.drop(spine(7), drop);
  await waitFor(() => expect(opened).toHaveBeenCalledWith(expect.objectContaining({ id: 'book-7' })));
  expect(reattachFile).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'book-7' }), file);
  fireEvent.dragEnter(spine(0), drop);
  expect(spine(0).querySelector('.library-card-crops')).toBeNull();
});

it('settles at leisure on the first visit, briefly after that, and not for one or two books', async () => {
  await mountShelf();
  expect(screen.getByRole('grid')).toHaveAttribute('data-settle', '');
  await waitFor(() => expect(hasSeen('shelf-view')).toBe(true));
  expect(spine(5).style.getPropertyValue('--i')).toBe('5');
  cleanup();
  await mountShelf();
  expect(screen.getByRole('grid')).toHaveAttribute('data-settle', 'again');
  await waitFor(() => expect(screen.getByRole('grid')).not.toHaveAttribute('data-settle'));
  cleanup();
  localStorage.clear();
  const all = docs.splice(2);
  try {
    await mount();
    await waitFor(() => expect(spines()).toHaveLength(2));
    expect(screen.getByRole('grid')).not.toHaveAttribute('data-settle');
    expect(hasSeen('shelf-view')).toBe(false);
  } finally { docs.push(...all); }
});

it('stops settling at the first press, and stands still for a page on its way back', async () => {
  await mountShelf();
  fireEvent.pointerDown(spine(2));
  expect(screen.getByRole('grid')).not.toHaveAttribute('data-settle');
  cleanup();
  await mountShelf();
  expect(screen.getByRole('grid')).toHaveAttribute('data-settle', 'again');
  act(() => spine(0).focus());
  key('ArrowRight');
  expect(screen.getByRole('grid')).not.toHaveAttribute('data-settle');
  cleanup();
  document.documentElement.dataset.viewTransition = 'desk';
  try {
    await mountShelf();
    expect(screen.getByRole('grid')).not.toHaveAttribute('data-settle');
  } finally { delete document.documentElement.dataset.viewTransition; }
});

it('keeps the focus on the same book when the shelves are laid out again', async () => {
  await mountShelf();
  act(() => spine(3).focus());
  width = 124;
  act(() => resize.forEach(callback => callback()));
  expect(screen.getAllByRole('row').map(row => row.querySelectorAll('[role=gridcell]').length)).toEqual([2, 2, 2, 2]);
  expect(at()).toBe('lib-book-3');
});

it('hands the focus to the next book after a removal', async () => {
  await mountShelf();
  act(() => spine(3).focus());
  key('Delete');
  expect(spine(3)).toBeNull();
  expect(at()).toBe('lib-book-4');
});

it('shows the list at 760px and keeps the choice', async () => {
  narrow = true;
  await mount();
  expect(await screen.findByRole('listbox')).toBeTruthy();
  expect(spines()).toEqual([]);
  expect(screen.queryByRole('radio', { name: 'Shelf' })).toBeNull();
  expect(preferences.library).toEqual(onShelf.library);
});

it('tells the rest in the tooltip, with the search match', async () => {
  const show = vi.spyOn(tooltipHost, 'show');
  await mountShelf();
  fireEvent.pointerOver(spine(1), { pointerType: 'mouse' });
  expect(show).toHaveBeenCalledWith(spine(1), expect.objectContaining({ title: true, label: 'On tidal rivers',
    detail: 'Ribeiro et al. · 2015\np. 3 / 10 · 30%' }));
  show.mockClear();
  fireEvent.pointerOver(spine(2), { pointerType: 'touch' });
  expect(show).not.toHaveBeenCalled();
  vi.spyOn(catalogueEngine, 'byDocument').mockResolvedValue(new Map([['book-2', { snippet: 'Tidal marshes grow slowly.', marks: [[0, 5]] }]]) as never);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'tidal' } });
  await waitFor(() => expect(spines().map(node => node.id)).toEqual(['lib-book-2']));
  fireEvent.pointerOver(spine(2), { pointerType: 'mouse' });
  expect(show).toHaveBeenCalledWith(spine(2), expect.objectContaining({ label: 'Paper 2', preview: 'Tidal marshes grow slowly.' }));
});

it('runs show_shelf and assign_collection', async () => {
  markSeen('shelf-view');
  await mount({});
  const context = { locale: 'en' };
  const desk = vi.fn();
  window.addEventListener('lexipdf:open-desk', desk);
  await act(async () => { await runCommand('show_shelf', undefined, context); });
  window.removeEventListener('lexipdf:open-desk', desk);
  expect(desk).toHaveBeenCalledOnce();
  await waitFor(() => expect(spines()).toHaveLength(8));
  expect(preferences.library).toEqual({ sort: 'recent', view: 'list', shelf: true });

  vi.spyOn(readerStorage, 'getDocument').mockImplementation(async id => recents.find(doc => doc.id === id));
  const assign = (documents: unknown, collection: unknown) => runCommand('assign_collection', { documents, collection }, context);
  await act(async () => {
    expect(await assign(['book-1', 'book-2', 'book-1'], 'c_rivers0001'))
      .toEqual({ collection: 'c_rivers0001', documents: ['book-1', 'book-2'] });
  });
  expect(patched.mock.calls.map(([id, patch]) => [id, patch.collections]))
    .toEqual([['book-1', ['c_rivers0001']], ['book-2', ['c_rivers0001']]]);
  patched.mockClear();
  // Refused as a whole: one unknown document changes nothing. The registry turns a refusal into undefined.
  const refuse = (documents: unknown, collection: unknown) => assignCollection.run({ documents, collection }, context);
  await expect(refuse(['book-1', 'nobody'], 'c_rivers0001')).rejects.toMatchObject({ code: 'not-found' });
  await expect(refuse(['book-1'], 'c_missing000')).rejects.toMatchObject({ code: 'not-found' });
  await expect(refuse([], 'c_rivers0001')).rejects.toMatchObject({ code: 'invalid' });
  expect(await assign(['nobody'], 'c_rivers0001')).toBeUndefined();
  expect(patched).not.toHaveBeenCalled();
});
