// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import * as groups from '../src/core/library/collections';
import { collectionsStorage, readerStorage } from '../src/core/storage/db';
import { closeLibrary, openLibrary } from '../src/store/libraryView';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { useLibrary } from '../src/store/useLibrary';
import type { LibraryCollection } from '../src/types';

const doc = { id: 'book', name: 'Book', lastPage: 1, lastOpenedAt: 3, numPages: 20, size: 1 };
const actions = { setPreferences: vi.fn(), patchDocumentMeta: vi.fn(), removeRecent: vi.fn() };
const reader = { state: { preferences: {} }, recents: [doc], cachedRecentIds: new Set<string>() };
vi.mock('../src/store/useReaderStore', () => ({
  useReaderSelector: (select: (store: typeof reader) => unknown) => select(reader),
  useReaderActions: () => actions,
}));

function success<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  expect(result.ok).toBe(true);
  return result as Extract<T, { ok: true }>;
}

it('trims names, rejects invalid inputs and duplicates, and caps live collections at 32', () => {
  const { map, collection } = success(groups.create({}, '  Paper  ', 10));
  expect(collection).toMatchObject({ id: expect.stringMatching(/^c_[0-9a-z]{10}$/), name: 'Paper', order: 0 });
  for (const name of ['', '  ', 'a'.repeat(41), undefined!]) {
    expect(groups.create(map, name).ok).toBe(false);
    expect(groups.rename(map, collection.id, name).ok).toBe(false);
  }
  expect(groups.create(map, 'a'.repeat(40)).ok).toBe(true);
  expect(groups.rename(map, 'missing', 'Name').ok).toBe(false);
  expect(groups.move(map, 'missing', 1).ok).toBe(false);
  expect(groups.remove(map, 'missing').ok).toBe(false);
  expect(groups.create(map, ' paper ')).toMatchObject({ error: 'library.collections.duplicate' });
  const next = success(groups.create(map, 'Other')).map;
  expect(groups.rename(next, collection.id, 'OTHER')).toMatchObject({ error: 'library.collections.duplicate' });
  expect(success(groups.rename(next, collection.id, ' PAPER ', 1)).collection).toMatchObject({ name: 'PAPER', updatedAt: 11 });
  let full = map;
  for (let i = 1; i < 32; i++) full = success(groups.create(full, String(i))).map;
  expect(groups.create(full, 'extra')).toMatchObject({ error: 'library.collections.limit' });
  const removed = success(groups.remove(full, collection.id, 2));
  expect(removed.collection).toMatchObject({ removedAt: 2, updatedAt: 11 });
  expect(groups.create(removed.map, 'paper').ok).toBe(true);
  expect(groups.rename(removed.map, collection.id, 'x').ok).toBe(false);
  expect(success(groups.restore(removed.map, collection, 2)).collection).toEqual({ ...collection, updatedAt: 12 });
});

it('moves both ways, normalizes order and leaves boundary moves alone', () => {
  const a = success(groups.create({}, 'A', 1));
  const b = success(groups.create(a.map, 'B', 2));
  const id = b.collection.id;
  const map = { ...b.map, [id]: { ...b.collection, order: 7 } };
  expect(success(groups.move(map, id, 1)).map).toBe(map);
  const left = success(groups.move(map, id, -1, 4)).map;
  expect(groups.liveCollections(left).map(c => [c.name, c.order, c.updatedAt])).toEqual([['B', 0, 4], ['A', 1, 4]]);
  expect(success(groups.move(left, id, -1)).map).toBe(left);
  expect(groups.liveCollections(success(groups.move(left, id, 1)).map).map(c => c.name)).toEqual(['A', 'B']);
});

it('deduplicates live assignments, removes memberships and rejects a thirteenth', () => {
  const meta = { ...doc, collections: ['a', 'a', 'gone'] };
  expect(success(groups.assign(meta, ['b', 'a', 'gone'], true, new Set(['a', 'b']))).collections).toEqual(['a', 'b']);
  expect(success(groups.assign(meta, 'a', false)).collections).toEqual(['gone']);
  const ids = Array.from({ length: 12 }, (_, i) => String(i));
  expect(success(groups.assign(doc, ids, true)).collections).toEqual(ids);
  expect(groups.assign({ ...doc, collections: ids }, 'extra', true)).toMatchObject({ error: 'library.collections.docLimit' });
});

it('keeps documents on collection delete, restores tab order and resets transient state on close', async () => {
  let map: Record<string, LibraryCollection> = {};
  for (const name of ['A', 'B', 'C']) map = success(groups.create(map, name)).map;
  const id = groups.liveCollections(map)[1].id;
  Object.assign(doc, { collections: [id] });
  await readerStorage.saveDocument(doc, new Uint8Array([1]));
  await collectionsStorage.put(map);
  openLibrary({ collection: id, query: 'B' });
  const { result, unmount } = renderHook(() => ({ ...useLibrary(), history: useHistoryActions() }), { wrapper: HistoryProvider });
  await waitFor(() => expect(result.current.visibleCards).toHaveLength(1));
  await act(async () => { await result.current.deleteCollection(id); });
  expect(result.current.tab).toBe('all');
  expect(result.current.collections.map(c => c.name)).toEqual(['A', 'C']);
  expect(result.current.cards[0].collections).toEqual([]);
  expect(await readerStorage.getDocument(doc.id)).toMatchObject({ collections: [id] });
  await act(async () => { await result.current.history.getSnapshot().toast!.action!.onAction(); });
  expect(result.current.collections.map(c => c.name)).toEqual(['A', 'B', 'C']);
  expect((await collectionsStorage.get())[id].removedAt).toBeUndefined();
  expect(result.current.cards[0].collections).toEqual([id]);
  act(() => {
    result.current.pin(['book'], true);
    result.current.keep(['book'], true);
    result.current.assign(['book'], id, false);
    result.current.setSort('time');
    result.current.setView('grid');
    result.current.toggleFilter('in-progress');
    result.current.toggleSelect('c');
    result.current.selectRange('a', ['a', 'b', 'c']);
  });
  expect(actions.patchDocumentMeta.mock.calls).toEqual([
    ['book', { pinned: true, pinnedAt: expect.any(Number) }], ['book', { keepCached: true }],
    ['book', { collections: [], collectionsUpdatedAt: expect.any(Number) }],
  ]);
  expect(actions.setPreferences.mock.calls).toEqual([[{ library: { sort: 'time', view: 'list' } }],
    [{ library: { sort: 'recent', view: 'grid' } }]]);
  expect([...result.current.selection]).toEqual(['a', 'b', 'c']);
  act(() => result.current.remove([doc]));
  expect(result.current.cards).toEqual([]);
  act(() => result.current.history.getSnapshot().toast!.action!.onAction());
  expect(result.current.cards).toHaveLength(1);
  act(closeLibrary);
  expect(result.current).toMatchObject({ tab: 'all', query: '', selection: new Set(), filters: new Set(), anchor: undefined });
  unmount();
});
