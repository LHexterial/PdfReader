// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import LibraryView from '../src/components/library/LibraryView';
import { catalogueEngine } from '../src/core/search/catalogue';
import { collectionsStorage } from '../src/core/storage/db';
import { closeLibrary, openLibrary, useLibraryRoute } from '../src/store/libraryView';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { PdfDocumentMeta, ReaderPreferences } from '../src/types';

const DAY = 864e5, now = Date.now();
const docs: PdfDocumentMeta[] = Array.from({ length: 40 }, (_, i) => ({ id: 'd' + i, name: `Paper ${i}.pdf`, size: 1024,
  numPages: 10, lastPage: 3, addedAt: 1, lastOpenedAt: now - i * DAY, collections: i % 2 ? ['c'] : [] }));
const collection = { id: 'c', name: 'Tides', order: 0, createdAt: 1, updatedAt: 1 };
let setDocs: (change: (list: PdfDocumentMeta[]) => PdfDocumentMeta[]) => void;
let deskOpen = true;

/** Opening a paper marks it as read now and takes the Library off the page, as the app does. */
function Host() {
  const route = useLibraryRoute();
  const [recents, set] = useState(docs);
  const [inReader, setInReader] = useState(false);
  const [preferences, setPreferences] = useState<ReaderPreferences>({ ...DEFAULT_PREFERENCES, locale: 'en' });
  setDocs = set;
  const [nonce, setNonce] = useState(route.nonce);
  if (nonce !== route.nonce) { setNonce(route.nonce); setInReader(false); deskOpen = true; }
  const state = { preferences, activeTabId: 'tab', get deskOpen() { return deskOpen; } };
  const store = { recents, cachedRecentIds: new Set(recents.map(({ id }) => id)), state, getReaderState: () => state,
    setPreferences: (patch: Partial<ReaderPreferences>) => setPreferences(p => ({ ...p, ...patch })) } as unknown as ReaderStoreValue;
  return <ReaderContext.Provider value={store}>
    {!inReader && route.open && <main className="welcome-scroll"><LibraryView onOpenRecent={meta => {
      deskOpen = false;
      set(list => list.map(doc => doc.id === meta.id ? { ...doc, lastOpenedAt: now + DAY } : doc));
      setInReader(true);
    }} /></main>}
  </ReaderContext.Provider>;
}
const card = (n: number) => document.getElementById('lib-d' + n)!;
const scroller = () => document.querySelector<HTMLElement>('.welcome-scroll')!;
const search = () => screen.getByRole('searchbox') as HTMLInputElement;
const order = () => [...document.querySelectorAll('.library-card')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
  .map(node => Number(node.id.slice(5)));
const positions = () => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.library-card')]
  .map(node => [node.id.slice(4), Number(node.getAttribute('aria-posinset'))]));
async function show(options?: Parameters<typeof openLibrary>[0]) {
  act(() => openLibrary(options));
  await waitFor(() => expect(document.querySelector('.library-card')).toBeTruthy());
}
async function read(n: number) {
  fireEvent.click(card(n));
  await waitFor(() => expect(document.querySelector('.library-view')).toBeNull());
}

beforeEach(async () => {
  deskOpen = true;
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(collectionsStorage, 'get').mockResolvedValue({ c: collection } as never);
  vi.spyOn(catalogueEngine, 'byDocument').mockResolvedValue(new Map());
  // Rows of 80px, 200px down the page, moved by the scroller.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const place = this.classList.contains('library-card') ? Number(this.getAttribute('aria-posinset')) - 1 : undefined;
    const top = place === undefined ? 0 : 200 + place * 80 - (this.closest('.welcome-scroll')?.scrollTop ?? 0);
    return { top, bottom: top + 76, left: 0, right: 600, width: 600, height: 76, x: 0, y: top, toJSON() {} } as DOMRect;
  });
  render(<HistoryProvider><Host /></HistoryProvider>);
  await show();
});
afterEach(() => { cleanup(); closeLibrary(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('comes back to the same card at the same height, in the order it was left', async () => {
  scroller().scrollTop = 500;
  fireEvent.scroll(scroller());
  const before = positions();
  const top = card(8).getBoundingClientRect().top;
  await read(8);
  await show();
  expect(scroller().scrollTop).toBe(500);
  expect(card(8).getBoundingClientRect().top).toBe(top);
  expect(document.activeElement).toBe(card(8));
  expect(positions()).toMatchObject({ d8: before.d8, d9: before.d9 });
  // Choosing the sort again brings the list up to date.
  fireEvent.click(screen.getByRole('button', { name: /^Sort/ }));
  fireEvent.click(await screen.findByRole('menuitemradio', { name: /^Recently read/, hidden: true }));
  await waitFor(() => expect(positions().d8).toBe(1));
});

it('measures the card where it stands, not while it grows in', async () => {
  scroller().scrollTop = 500;
  await read(8);
  const finish = vi.fn();
  Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value(this: Element) { return this.id === 'lib-d8' ? [{ finish }] : []; } });
  try { await show(); } finally { Reflect.deleteProperty(Element.prototype, 'getAnimations'); }
  expect(finish).toHaveBeenCalled();
  expect(scroller().scrollTop).toBe(500);
});

it('keeps the tab, the search and the filters', async () => {
  fireEvent.click(await screen.findByRole('tab', { name: /Tides/ }));
  fireEvent.change(search(), { target: { value: 'paper 1' } });
  await waitFor(() => expect(order()).toEqual([1, 11, 13, 15, 17, 19]));
  await read(13);
  await show();
  expect(search().value).toBe('paper 1');
  expect(screen.getByRole('tab', { name: /Tides/ })).toHaveAttribute('aria-selected', 'true');
  expect(order()).toEqual([1, 11, 13, 15, 17, 19]);
  expect(document.activeElement).toBe(card(13));
});

it('starts afresh after leaving for the desk, and when something else is asked for', async () => {
  fireEvent.change(search(), { target: { value: 'paper 1' } });
  await read(11);
  await show({ query: 'paper 2' });
  expect(search().value).toBe('paper 2');
  await read(20);
  await show();
  expect(search().value).toBe('paper 2');
  act(() => closeLibrary());
  await show();
  expect(search().value).toBe('');
  // Both papers read meanwhile are at the front now.
  expect(Math.max(positions().d11, positions().d20)).toBe(2);
});

it('hands over to the neighbour of a removed paper, and to All when the collection is gone', async () => {
  await read(5);
  act(() => setDocs(list => list.filter(({ id }) => id !== 'd5')));
  await show();
  await waitFor(() => expect(document.activeElement).toBe(card(6)));
  fireEvent.click(await screen.findByRole('tab', { name: /Tides/ }));
  await read(7);
  vi.spyOn(collectionsStorage, 'get').mockResolvedValue({} as never);
  await show();
  await waitFor(() => expect(screen.getByRole('tab', { name: /^All/ })).toHaveAttribute('aria-selected', 'true'));
  expect(card(6)).toBeTruthy();
});

it('lets go of the place at the first input', async () => {
  scroller().scrollTop = 500;
  await read(8);
  await show();
  fireEvent.wheel(scroller());
  scroller().scrollTop = 900;
  act(() => setDocs(list => [...list]));
  expect(scroller().scrollTop).toBe(900);
});
