// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { budget } from './budget';
import { WelcomeScreen } from '../src/components/layout/WelcomeScreen';
import LibraryView from '../src/components/library/LibraryView';
import * as tabs from '../src/components/library/CollectionTabs';
import * as popovers from '../src/components/library/CollectionsPopover';
import * as drops from '../src/components/library/LibraryCardDrop';
import { hasSeen } from '../src/components/ornaments/ornamentMemory';
import { catalogueEngine } from '../src/core/search/catalogue';
import { collectionsStorage } from '../src/core/storage/db';
import { closeLibrary, openLibrary } from '../src/store/libraryView';
import { dropPendingRemoval } from '../src/store/pendingRemoval';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { PdfDocumentMeta, ReaderPreferences } from '../src/types';
import { createLibrary200 } from './fixtures/library200';

const opened = vi.fn(), split = vi.fn(), commit = vi.fn();
let history: ReturnType<typeof useHistoryActions>;
let narrow = false;
const fixture = createLibrary200();
const docs = fixture.documents.slice(0, 8).map((doc, i) => ({
  ...doc, pinned: false, name: 'Paper ' + i, size: 1024, lastPage: i ? 3 : doc.numPages, collections: [],
}));
function Host({ documents, direct }: { documents: PdfDocumentMeta[]; direct: boolean }) {
  history = useHistoryActions();
  const [recents, setRecents] = useState(documents);
  const [preferences, set] = useState<ReaderPreferences>({ ...DEFAULT_PREFERENCES, locale: 'en' });
  const value = {
    recents, cachedRecentIds: new Set(documents.slice(0, -1).map(d => d.id)),
    state: { preferences, deskOpen: true, activeTabId: 'reader' },
    splitWindow: split,
    removeRecent(id: string) {
      commit(id);
      setRecents(list => list.filter(doc => doc.id !== id));
    },
    setPreferences: (patch: Partial<ReaderPreferences>) => set(p => ({ ...p, ...patch })),
    patchDocumentMeta: (id: string, patch: Partial<PdfDocumentMeta>) =>
      setRecents(list => list.map(d => d.id === id ? { ...d, ...patch } : d)),
  } as unknown as ReaderStoreValue;
  return <ReaderContext.Provider value={value}>{direct
    ? <main className="welcome-scroll"><LibraryView onOpenRecent={opened} /></main>
    : <WelcomeScreen dragging={false} openPicker={vi.fn()} onOpenRecent={opened} />}</ReaderContext.Provider>;
}
function mount(documents: PdfDocumentMeta[] = docs, direct = false) {
  if (direct) openLibrary();
  return render(<HistoryProvider><Host documents={documents} direct={direct} /></HistoryProvider>);
}
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const key = (key: string, modifiers = {}, target = document.activeElement!) =>
  expect(fireEvent.keyDown(target, { key, ...modifiers }), key).toBe(false);
const search = () => screen.getByRole('searchbox');
const type = (value: string) => fireEvent.change(search(), { target: { value } });
const cards = () => [...document.querySelectorAll<HTMLElement>('.library-card')];
async function enter() {
  fireEvent.click(find('.library-link'));
  await screen.findByRole('listbox');
}

beforeEach(() => {
  localStorage.clear();
  narrow = false;
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: narrow && q === '(max-width: 760px)', addEventListener() {}, removeEventListener() {},
  }));
  vi.spyOn(collectionsStorage, 'get').mockResolvedValue(fixture.collections);
  vi.spyOn(catalogueEngine, 'byDocument').mockResolvedValue(new Map());
});
afterEach(() => {
  cleanup();
  closeLibrary();
  dropPendingRemoval();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([1, 2, 3, 4, 5, 8])('preserves desk rows and count through three and caps at five for %i documents', n => {
  mount(docs.slice(0, n));
  expect(document.querySelectorAll('.recent-row')).toHaveLength(Math.min(n, 5));
  expect(!!find('.recent-count')).toBe(n <= 3);
  expect(!!find('.library-link')).toBe(n >= 4);
  if (n >= 4) expect(find('.library-link')).toHaveAccessibleName('Open the library, ' + n + ' documents');
  expect(find('.recent-more')).toBeNull();
});

it('passes the trimmed overflow query and steps back through selection, search and Desk', async () => {
  mount();
  type(' Paper ');
  fireEvent.click(button('3 more in the Library'));
  await screen.findByRole('listbox');
  expect(search()).toHaveValue('Paper');
  key(' ');
  expect(screen.getByRole('status')).toHaveTextContent('1 selected');
  key('Escape');
  expect(find('.library-toolbar')).toBeTruthy();
  key('Escape');
  expect(search()).toHaveValue('');
  key('Escape');
  expect(find('.welcome-shell')).toHaveAttribute('data-state', 'entering');
  act(() => openLibrary());
  fireEvent.click(button('Back to the desk'));
  expect(find('.library-link')).toBeTruthy();
});

it('hides both Desk and Library removals until Undo or toast dismissal', async () => {
  mount();
  fireEvent.click(find('.recent-remove'));
  expect(find('[data-document-id="doc-0"]')).toBeNull();
  expect(history.getSnapshot().toast?.action?.labelKey).toBe('history.undo');
  await enter();
  expect(cards()).toHaveLength(7);
  act(() => history.getSnapshot().toast!.action!.onAction());
  expect(cards()).toHaveLength(8);
  fireEvent.click(find('.library-card-menu'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from library' }));
  expect(cards()).toHaveLength(7);
  expect(commit).not.toHaveBeenCalled();
  act(() => history.getSnapshot().toast!.action!.onAction());
  expect(cards()).toHaveLength(8);
  expect(commit).not.toHaveBeenCalled();
  key('Delete', {}, find('.library-view'));
  expect(commit).not.toHaveBeenCalled();
  act(() => history.dismissToast());
  expect(commit).toHaveBeenCalledOnce();
});

it('windows 500 fixture documents in under 100 ms and advances the window on scroll', () => {
  const documents = Array.from({ length: 500 }, (_, i) => ({ ...fixture.documents[i % 200], id: String(i) }));
  const start = performance.now();
  mount(documents, true);
  const elapsed = performance.now() - start;
  console.info('WP6 500 documents', elapsed.toFixed(1), 'ms,', cards().length, 'mounted');
  expect(elapsed).toBeLessThanOrEqual(budget(100));
  expect(cards().length).toBeLessThanOrEqual(Math.ceil(innerHeight / 80) + 12);
  expect(cards()[0]).toHaveAttribute('aria-setsize', '500');
  fireEvent.scroll(find('.welcome-scroll'), { target: { scrollTop: 16000 } });
  expect(find('[aria-posinset="201"]')).toBeTruthy();
  expect(cards().length).toBeLessThanOrEqual(Math.ceil(innerHeight / 80) + 25);
});

it('handles focus, range selection, split, pin, collections, menus and deletion on the root', async () => {
  mount();
  await enter();
  key('ArrowDown');
  expect(cards()[1]).toHaveFocus();
  key('ArrowUp');
  key('Enter');
  expect(opened).toHaveBeenCalledWith(docs[0]);
  key('Enter', { shiftKey: true });
  expect(split).toHaveBeenCalledWith('vertical');
  key('p');
  expect(find('.library-pin')).toHaveAttribute('data-state', 'setting');
  expect(find('.library-hint')).toBeNull();
  key('P');
  key('T');
  key('Escape');
  key('ContextMenu');
  expect(screen.getByRole('menu')).toBeVisible();
  key('Escape');
  key('F10', { shiftKey: true });
  key('Escape');
  key('ArrowDown', { shiftKey: true });
  expect(screen.getByRole('status')).toHaveTextContent('2 selected');
  key('a', { ctrlKey: true });
  expect(screen.getByRole('status')).toHaveTextContent('8 selected');
  key('Escape');
  key('Delete');
  expect(find('#lib-doc-2')).toHaveFocus();
  key('Backspace');
  expect(find('#lib-doc-3')).toHaveFocus();
  key('/');
  expect(search()).toHaveFocus();
  expect(fireEvent.keyDown(search(), { key: 'p' })).toBe(true);
  type('Paper 4');
  expect(search()).toHaveFocus();
  key('Escape');
  key('Escape');
  key(']', {}, find('.library-view'));
  expect(screen.getByText(/Press P on a document/)).toBeVisible();
  key(']');
  expect(find('[data-illustration="collection"]')).toBeTruthy();
  key('[');
  key('[');
  expect(cards().length).toBeGreaterThan(0);
});

it('switches all six sorts, keeps focus through filters and reports cache use and empty states', async () => {
  mount();
  await enter();
  for (const sort of ['Recently read', 'Progress', 'Time read', 'Name', 'Words due', 'Date added']) {
    fireEvent.click(find('.library-sort'));
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(6);
    fireEvent.click(screen.getByRole('menuitemradio', { name: sort }));
    expect(find('.library-sort')).toHaveTextContent(sort);
  }
  act(() => cards()[0].focus());
  fireEvent.click(button('In progress'));
  expect(cards()[0]).toHaveFocus();
  fireEvent.click(button('Finished'));
  expect(find('.library-list')).toHaveFocus();
  fireEvent.click(button('Clear filters'));
  fireEvent.click(button('Not on this device'));
  expect(find('.library-status')).toHaveTextContent('7 KB of 250 MB used on this device');
  expect(cards()).toHaveLength(1);
  fireEvent.click(button('Not on this device'));
  type('absent');
  expect(screen.getByText(/Nothing in the library/)).toBeVisible();
});

it('spends the hint on drag and keeps the same drawing across collection changes', async () => {
  mount();
  await enter();
  expect(find('.library-hint')).toBeTruthy();
  expect(hasSeen('library-shelf')).toBe(true);
  expect(find('[data-ornament="library-shelf"]')).not.toHaveAttribute('data-still');
  key(' ');
  key('ArrowDown', { shiftKey: true });
  const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
  fireEvent.dragStart(cards()[0], { dataTransfer });
  expect(find('.library-hint-slot')).toHaveAttribute('inert');
  expect(dataTransfer.effectAllowed).toBe('copy');
  expect(dataTransfer.setData).toHaveBeenCalledWith('application/x-lexipdf-library-cards', '["doc-0","doc-1"]');
  expect(find('.library-view').dataset.draggingCards).toBe('doc-0,doc-1');
  expect(document.querySelectorAll('[data-dragging]')).toHaveLength(2);
  fireEvent.dragEnd(cards()[0]);
  expect(find('.library-view')).not.toHaveAttribute('data-dragging-cards');
  key('Escape');
  const shelf = find('[data-ornament="library-shelf"]');
  key(']');
  expect(find('.library-hero')).toContainElement(shelf);
  key('[');
  expect(find('[data-ornament="library-shelf"]')).toBe(shelf);
  expect(find('.library-hint')).toBeNull();
});

it('keeps the sort menu in its exit frame and reverses a dismissal in place', async () => {
  mount();
  await enter();
  const trigger = find('.library-sort');
  fireEvent.click(trigger);
  const menu = find('.library-float');
  const frame = menu.closest('.presence');
  expect(frame).toHaveAttribute('data-presence', 'open');
  const finishes: Array<() => void> = [];
  const previous = Object.getOwnPropertyDescriptor(Element.prototype, 'getAnimations');
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value(this: Element) {
      if (this !== frame) return [];
      return [menu, menu.firstElementChild].map(target => ({
        effect: { target, getComputedTiming: () => ({ endTime: 112 }) },
        playState: 'running',
        finished: new Promise<void>(finish => finishes.push(finish)),
      }));
    },
  });
  try {
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(frame).toHaveAttribute('inert');
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(find('.library-float')).toBe(menu);
    expect(frame).not.toHaveAttribute('inert');
    await act(async () => { finishes.splice(0).forEach(finish => finish()); });
    expect(menu).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(frame).toHaveAttribute('data-presence', 'closing');
    // A pending child animation must not extend the surface's lifetime.
    await act(async () => { finishes[0](); });
    expect(menu).not.toBeInTheDocument();
  } finally {
    if (previous) Object.defineProperty(Element.prototype, 'getAnimations', previous);
    else Reflect.deleteProperty(Element.prototype, 'getAnimations');
  }
});

it('replays the shelf and desk rule on return without restarting on search', async () => {
  mount();
  await enter();
  const art = '[data-ornament="library-shelf"]';
  expect(find(art)).not.toHaveAttribute('data-replay');
  fireEvent.click(button('Back to the desk'));
  expect(find('.welcome-scroll')).toHaveAttribute('data-entrance', 'again');
  await waitFor(() => expect(find('[data-ornament="rule-unfurl"]')).toHaveAttribute('data-replay'));
  await enter();
  const shelf = find(art);
  expect(shelf).not.toHaveAttribute('data-still');
  expect(shelf).toHaveAttribute('data-replay');
  type('Paper 2');
  expect(find(art)).toBe(shelf);
  expect(shelf).toHaveAttribute('data-replay');
});

it('keeps the drawing still during a page handoff without using up the first entrance', async () => {
  document.documentElement.dataset.viewTransition = 'desk';
  try {
    mount(docs, true);
    expect(find('[data-ornament="library-shelf"]')).toHaveAttribute('data-still');
    expect(hasSeen('library-shelf')).toBe(false);
  } finally {
    delete document.documentElement.dataset.viewTransition;
  }
});

it('uses two-column grid navigation, bottom sheets and synchronous ghost file dispatch at 760px', async () => {
  narrow = true;
  mount();
  await enter();
  expect(find('.library-hero')).toBeNull();
  fireEvent.click(find('.library-hint button'));
  expect(find('.library-hint')).toBeNull();
  const first = cards()[0];
  fireEvent.click(screen.getByRole('radio', { name: 'Grid' }));
  expect(cards()[0]).toBe(first);
  expect(find('.library-view')).toHaveAttribute('data-view', 'grid');
  act(() => cards()[0].focus());
  key('ArrowRight');
  key('ArrowDown');
  expect(cards()[3]).toHaveFocus();
  key('ArrowLeft');
  key('ArrowUp');
  expect(cards()[0]).toHaveFocus();
  fireEvent.contextMenu(cards()[7]);
  expect(screen.getByRole('menu')).toHaveAttribute('data-sheet');
  const picker = vi.fn();
  window.addEventListener('lexipdf:open-ghost-file', picker, { once: true });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Open file…' }));
  expect(picker.mock.calls[0][0].detail).toEqual({ documentId: 'doc-7' });
  fireEvent.click(find('.library-card-menu'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Reading log' }));
  expect(screen.getByRole('dialog')).toHaveAttribute('data-sheet');
  key('Escape');
  expect(cards()[0]).toHaveFocus();
});

it('marks catalogue ranges as text and clears stale content matches', async () => {
  vi.mocked(catalogueEngine.byDocument).mockResolvedValue(new Map([['doc-2', {
    key: 'note', kind: 'note', snippet: '<img> match', marks: [[6, 11]], cached: true, score: 1,
  }]]));
  mount();
  await enter();
  type('match');
  await waitFor(() => expect(find('mark')).toHaveTextContent('match'));
  expect(find('.library-card-snippet')).toHaveTextContent('<img> match');
  expect(find('.library-card-snippet img')).toBeNull();
  type('');
  expect(find('mark')).toBeNull();
});

it('passes collection counts, assigns a drop, and anchors the editor to the selection', async () => {
  const tab = vi.spyOn(tabs, 'CollectionTabs');
  const editor = vi.spyOn(popovers, 'CollectionsPopover').mockReturnValue(null);
  mount();
  await enter();
  const collection = Object.values(fixture.collections)[0];
  await waitFor(() => expect(tab.mock.lastCall![0].counts[collection.id]).toBe(0));
  expect(tab.mock.lastCall![0].counts).toMatchObject({ all: 8, pinned: 0 });
  act(() => tab.mock.lastCall![0].onDropCards(collection.id, ['doc-0', 'doc-1']));
  expect(history.getSnapshot().toast).toMatchObject({
    key: 'library.collections.addedMany', params: { collection: collection.name, count: 2 },
  });
  expect(tab.mock.lastCall![0].counts[collection.id]).toBe(2);
  key(' ');
  key('t');
  expect(editor.mock.lastCall![0].documentIds).toEqual(['doc-0']);
  expect(editor.mock.lastCall![0].anchor).toBe(find('.library-selection-bar'));
  act(() => editor.mock.lastCall![0].onClose());
  key('Escape');
  type(collection.name);
  expect(cards()).toHaveLength(2);
});

it('keeps files locally and opens a reattached ghost at the supplied position without motion', async () => {
  const drop = vi.spyOn(drops, 'LibraryCardDrop').mockReturnValue(null);
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
  }));
  mount();
  await enter();
  fireEvent.click(find('.library-card-menu'));
  fireEvent.click(screen.getByRole('menuitemcheckbox'));
  expect(cards()[0]).toHaveAttribute('data-kept');
  const { meta, onReattached } = drop.mock.lastCall![0];
  expect(meta.id).toBe('doc-7');
  act(() => onReattached({ ...meta, lastPage: 9 }));
  expect(opened).toHaveBeenCalledWith({ ...meta, lastPage: 9 });
  expect(find('[data-state="reattached"]')).toBeNull();
});

it('keeps a small shelf still and returns focus to the previous card after removing the last', () => {
  mount(docs.slice(0, 2), true);
  expect(find('[data-ornament="library-shelf"]')).toHaveAttribute('data-still');
  expect(hasSeen('library-shelf')).toBe(false);
  key('ArrowDown');
  key('Delete');
  expect(cards()[0]).toHaveFocus();
  key('Delete');
  expect(find('.library-list')).toHaveFocus();
  expect(find('.library-hero')).toBeInTheDocument();
});

it('keeps the card menu interactive through Strict Mode focus restoration', () => {
  openLibrary();
  render(<StrictMode><HistoryProvider><Host documents={docs} direct /></HistoryProvider></StrictMode>);
  const trigger = cards()[0].querySelector<HTMLButtonElement>('.library-card-menu')!;
  act(() => trigger.focus());
  fireEvent.click(trigger);
  expect(screen.getByRole('menuitem', { name: 'Open' })).toHaveFocus();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Pin' }));
  expect(cards()[0]).toHaveAttribute('data-pinned', 'true');
  expect(screen.queryByRole('menu')).toBeNull();

  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Reading log' }));
  const log = screen.getByRole('dialog', { name: 'Reading log' });
  expect(log).toHaveFocus();
  key('Escape');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(cards()[0]).toHaveFocus();

  fireEvent.click(trigger);
  act(() => search().focus());
  expect(screen.queryByRole('menu')).toBeNull();
  expect(search()).toHaveFocus();
});

it('keeps the shelf slot, tab focus and panel relationship through populated and empty tabs', async () => {
  const [group, empty] = Object.values(fixture.collections);
  mount([{ ...docs[0], collections: [group.id], pinned: true }, ...docs.slice(1)], true);
  const hero = find('.library-hero');
  await screen.findByText(group.name);
  for (const id of ['pinned', group.id, empty.id, 'all']) {
    const tab = find('#collections-tab-' + id);
    act(() => tab.focus());
    fireEvent.click(tab);
    expect(tab).toHaveFocus();
    const panel = screen.getByRole('tabpanel');
    expect(tab).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveAttribute('aria-labelledby', tab.id);
    expect(find('.library-hero')).toBe(hero);
    if (id === empty.id) {
      expect(hero.querySelector('.empty-illustration')).toHaveAttribute('aria-hidden', 'true');
      expect(panel.querySelector('.empty-illustration')).toBeNull();
      expect(panel).toHaveTextContent('Drag documents here');
    } else expect(hero.querySelector('.empty-illustration')).toBeNull();
  }
});

it('opens a collection directly with panel art and no shelf for that visit', async () => {
  const collection = Object.values(fixture.collections)[0];
  openLibrary({ collection: collection.id });
  mount();
  await screen.findByText(/Drag documents here/);
  expect(find('.library-panel .empty-illustration')).toBeTruthy();
  fireEvent.click(find('#collections-tab-all'));
  expect(find('.library-hero')).toBeNull();
});

it('updates the same polite region from silence to one, three and cleared', () => {
  mount(docs, true);
  const live = screen.getByRole('status');
  expect(live).toHaveAttribute('aria-live', 'polite');
  expect(live).toHaveClass('visually-hidden');
  expect(live).toBeEmptyDOMElement();
  key(' ');
  expect(live).toHaveTextContent('1 selected');
  expect(find('.library-selection-count')).not.toHaveAttribute('role');
  key('ArrowDown', { shiftKey: true });
  key('ArrowDown', { shiftKey: true });
  expect(live).toHaveTextContent('3 selected');
  key('Escape');
  expect(screen.getByRole('status')).toBe(live);
  expect(live).toHaveTextContent('Selection cleared');
});

it('keeps a separate narrow status line through filter and selection changes', () => {
  narrow = true;
  mount(docs, true);
  const line = find('.library-status');
  expect(find('.library-toolbar').nextElementSibling).toBe(line);
  expect(line).toHaveTextContent('8 documents');
  fireEvent.click(button('Not on this device'));
  expect(line).toHaveTextContent('7 KB of 250 MB used on this device');
  key(' ', {}, find('.library-view'));
  expect(find('.library-selection-bar').nextElementSibling).toBe(line);
  expect(line).toBeVisible();
});

it('only suggests dragging once there is a live collection', async () => {
  const group = Object.values(fixture.collections)[0];
  vi.mocked(collectionsStorage.get).mockResolvedValue({ [group.id]: { ...group, removedAt: Date.now() } });
  const first = mount(docs, true);
  await waitFor(() => expect(find('.library-hint')).toHaveTextContent('Press P to pin a document. Use + to start a collection.'));
  first.unmount();
  vi.mocked(collectionsStorage.get).mockResolvedValue(fixture.collections);
  mount(docs, true);
  await waitFor(() => expect(find('.library-hint')).toHaveTextContent('Drag a document onto a tab to collect it.'));
});

it('brings a deep note match into the visible card line without changing the source ranges', async () => {
  const lead = 'Previous context. '.repeat(5);
  const marks: [number, number][] = [[lead.length, lead.length + 15]];
  vi.mocked(catalogueEngine.byDocument).mockResolvedValue(new Map([['doc-2', {
    key: 'note', kind: 'note', snippet: lead + 'label smoothing', marks, cached: true, score: 1,
  }]]));
  mount();
  await enter();
  type('label smoothing');
  await waitFor(() => expect(find('.library-card-snippet mark')).toHaveTextContent('label smoothing'));
  expect(find('.library-card-snippet').textContent!.indexOf('label smoothing')).toBeLessThanOrEqual(25);
  fireEvent.click(screen.getByRole('radio', { name: 'Grid' }));
  expect(find('.library-card-snippet').textContent).toBe('…label smoothing');
  expect(find('.library-card-snippet mark')).toHaveTextContent('label smoothing');
  expect(marks[0][0]).toBe(lead.length);
});

it('keeps Escape in the collection confirmation and restores tab focus on cancel', async () => {
  mount();
  await enter();
  const group = await screen.findByRole('tab', { name: /^Methods,/ });
  fireEvent.click(group);
  key('Delete', {}, group);
  const dialog = screen.getByRole('dialog');
  expect(fireEvent.keyDown(button('Cancel'), { key: 'Escape' })).toBe(true);
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  await waitFor(() => expect(group).toHaveFocus());
  expect(screen.getByRole('tabpanel')).toBeVisible();
});
