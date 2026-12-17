// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { replayFirstSteps } from '../src/components/layout/firstStepsState';
import { useOnceHint } from '../src/store/onceHints';
import { openDeskSearch, registerPaletteOpener, takeDeskSearchRequest } from '../src/store/deskSearchView';
import { closeLibrary, openLibrary, useLibraryRoute } from '../src/store/libraryView';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ReaderProvider, useReaderActions } from '../src/store/useReaderStore';
import { recordFinishedSession } from '../src/store/useReadingSessionStore';
import { expect, it, vi } from 'vitest';
import { collectionsStorage, readerStorage, sanitizeDocumentMeta } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';

const ids = Array.from({ length: 38 }, (_, i) => 'c_' + String(i).padStart(10, '0'));
const doc = { id: 'd', name: 'Doc', size: 1, numPages: 1, lastPage: 1, lastOpenedAt: 1 };

it('rejects invalid library fields and limits unique memberships', () => {
  expect(sanitizeDocumentMeta({ ...doc, pinned: 1 as never, keepCached: 'yes' as never, finishedAt: -1,
    addedAt: NaN, pinnedAt: Infinity, collectionsUpdatedAt: -1, collections: ['bad', ids[0], ...ids] }))
    .toStrictEqual({ ...doc, collections: ids.slice(0, 12) });
});

it('accepts valid library preferences and drops invalid values', async () => {
  const prefs = { ...DEFAULT_PREFERENCES, library: { sort: 'due', view: 'grid' } as const, indexFullText: false };
  await readerStorage.writePreferences(prefs);
  expect(await readerStorage.readPreferences()).toMatchObject({ library: prefs.library, indexFullText: false });
  await readerStorage.writePreferences({ ...prefs, library: { ...prefs.library, view: 'bad' as never }, indexFullText: 1 as never });
  const stored = await readerStorage.readPreferences();
  expect(stored).not.toHaveProperty('library');
  expect(stored).not.toHaveProperty('indexFullText');
});

it('trims names, rejects malformed collections and limits only live records', async () => {
  const map = Object.fromEntries(ids.map((id, order) => [id, { id, order, name: '  Book ' + order, createdAt: 0, updatedAt: 1 }]));
  map[ids[0]].updatedAt = Infinity;
  map[ids[1]].name = ' ';
  map[ids[2]].name = 'a'.repeat(41);
  await collectionsStorage.put({ ...map, bad: { ...map[ids[4]], id: 'bad' }, [ids[37]]: { ...map[ids[37]], removedAt: 2 } });
  const clean = await collectionsStorage.get();
  expect(Object.keys(clean)).toEqual([...ids.slice(3, 35), ids[37]]);
  expect(clean[ids[3]].name).toBe('Book 3');
});

it('queues the first saved finish, preserves it on rereading and removes nullable fields', async () => {
  await readerStorage.saveDocument(doc, new Uint8Array(1));
  const { result, unmount } = renderHook(useReaderActions, { wrapper: ReaderProvider });
  const current = () => result.current.getSnapshot().recents.find(entry => entry.id === doc.id);
  await waitFor(() => expect(current()).toBeDefined());
  const session = { id: 'one', documentId: doc.id, documentName: doc.name, startedAt: 1, endedAt: 70000,
    activeSeconds: 65, pagesVisited: 1, annotationsCreated: 0, wordsSaved: [], finishedDocument: true };
  act(() => recordFinishedSession({ ...session, activeSeconds: 1 }, 'closed', false, result.current));
  expect(current()?.finishedAt).toBeUndefined();
  act(() => recordFinishedSession(session, 'closed', false, result.current));
  expect(current()?.finishedAt).toBe(session.endedAt);
  act(() => {
    recordFinishedSession({ ...session, id: 'two', endedAt: 90000 }, 'closed', false, result.current);
    result.current.patchDocumentMeta(doc.id, { pinned: false, pinnedAt: 0, keepCached: true, collections: [ids[0]], collectionsUpdatedAt: 1 });
  });
  await waitFor(async () => expect(await readerStorage.getDocument(doc.id)).toMatchObject({
    finishedAt: session.endedAt, pinned: false, pinnedAt: 0, keepCached: true, collections: [ids[0]], collectionsUpdatedAt: 1,
  }));
  act(() => result.current.patchDocumentMeta(doc.id, {
    pinned: null, pinnedAt: null, keepCached: null, collections: null, collectionsUpdatedAt: null, finishedAt: null,
  }));
  expect(current()).not.toHaveProperty('finishedAt');
  await waitFor(async () => expect(await readerStorage.getDocument(doc.id)).not.toHaveProperty('keepCached'));
  unmount();
});

it('refreshes the library route on repeated opens and clears stale options', () => {
  const { result, unmount } = renderHook(useLibraryRoute);
  const options = { collection: ids[0], query: 'models' };
  act(() => openLibrary(options));
  expect(result.current).toMatchObject({ open: true, ...options });
  const nonce = result.current.nonce;
  act(() => openLibrary(options));
  expect(result.current.nonce).toBeGreaterThan(nonce);
  act(closeLibrary);
  expect(result.current).toEqual({ open: false, nonce: nonce + 1 });
  unmount();
});

it('delivers a desk request once and unregisters the correct opener', () => {
  const old = registerPaletteOpener(() => { throw Error(); });
  const calls: unknown[] = [];
  const off = registerPaletteOpener(() => calls.push(takeDeskSearchRequest()));
  old();
  openDeskSearch({ scope: 'everything' });
  expect(takeDeskSearchRequest()).toBeUndefined();
  off();
  openDeskSearch({ scope: 'notes', query: 'read' });
  expect(calls).toEqual([{ scope: 'everything', query: '' }]);
  expect(takeDeskSearchRequest()).toEqual({ scope: 'notes', query: 'read' });
});

it.each(['library', 'desk-search'] as const)('resets the %s hint through first steps', id => {
  const { result, unmount } = renderHook(() => useOnceHint(id));
  act(result.current.spend);
  expect(result.current.show).toBe(false);
  act(replayFirstSteps);
  expect(result.current.show).toBe(true);
  unmount();
});

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 1, getOutline: async () => [], getPage: async () => ({
        getViewport: () => ({ width: 500, height: 700, rotation: 0 }),
      }),
    }),
    destroy: vi.fn(async () => undefined),
  }),
}));

it('retains library metadata when reopening a PDF and patches the live tab', async () => {
  const bytes = new Uint8Array([3]);
  const { sha256 } = await import('../src/utils/sha256');
  const id = await sha256(bytes);
  const fields = { pinned: true, pinnedAt: 4, collections: [ids[0]], collectionsUpdatedAt: 6, keepCached: true, addedAt: 1, finishedAt: 2 };
  const saved = { ...doc, id, ...fields };
  await readerStorage.saveDocument(saved, bytes);
  const { result, unmount } = renderHook(useReaderActions, { wrapper: ReaderProvider });
  await act(async () => { await result.current.openRecent(saved); });
  expect(result.current.getSnapshot().state.opened?.docMeta).toMatchObject(fields);
  act(() => result.current.patchDocumentMeta(id, { pinned: null, collections: [] }));
  expect(result.current.getSnapshot().state.opened?.docMeta).not.toHaveProperty('pinned');
  expect(result.current.getSnapshot().state.tabs.find(tab => tab.documentId === id)?.docMeta.collections).toEqual([]);
  unmount();
});
