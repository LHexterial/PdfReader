import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import * as groups from '../core/library/collections';
import { buildCards, filterCards, sortCards } from '../core/library/libraryModel';
import { annotationStorage, collectionsStorage, readingStatsStorage, vocabStorage } from '../core/storage/db';
import { resolveLocale } from '../i18n';
import type { AnnotationRecord, LibraryCollection, LibraryFilter, LibrarySort, PdfDocumentMeta,
  ReadingSession, VocabEntry } from '../types';
import { createExternalState } from './externalState';
import { libraryConnectionFilter } from './libraryConnectionFilter';
import { useLibraryRoute } from './libraryView';
import { requestRemoval, useHiddenIds } from './pendingRemoval';
import { type HistoryActions, useOptionalHistoryActions } from './useHistoryStore';
import { useReaderActions, useReaderSelector } from './useReaderStore';

// Keep Undo and collection edits serialized even if the Library closes and reopens.
type CollectionMap = Record<string, LibraryCollection>;
const groupsStore = createExternalState({ map: {} as CollectionMap, loaded: false });
let loading: Promise<CollectionMap> | undefined;

export function loadCollections(): Promise<CollectionMap> {
  return loading ??= groupsStore.enqueue(async () => {
    const map = await collectionsStorage.get();
    groupsStore.patch({ map, loaded: true });
    return map;
  }).finally(() => { loading = undefined; });
}

function useCollectionSnapshot() {
  const { map } = useSyncExternalStore(groupsStore.subscribe, groupsStore.getSnapshot);
  const collections = useMemo(() => groups.liveCollections(map), [map]);
  return { collections, map };
}

export function useCollections() {
  const snapshot = useCollectionSnapshot();
  const history = useOptionalHistoryActions();
  useEffect(() => {
    if (!groupsStore.getSnapshot().loaded) {
      void loadCollections().catch(() => history?.showToast({ key: 'app.storageUnavailable' }));
    }
  }, [history]);
  return snapshot;
}

function edit(change: (map: CollectionMap) => ReturnType<typeof groups.create>) {
  return groupsStore.enqueue(async () => {
    const map = await collectionsStorage.get();
    const result = change(map);
    if (result.ok) {
      await collectionsStorage.put(result.map);
      groupsStore.patch({ map: result.map, loaded: true });
    }
    return result;
  }).catch(() => ({ ok: false, error: 'settings.storageUnavailable' } as const));
}

export function createCollection(name: string) {
  return edit(map => groups.create(map, name));
}

export function renameCollection(id: string, name: string) {
  return edit(map => groups.rename(map, id, name));
}

export function moveCollection(id: string, delta: -1 | 1) {
  return edit(map => groups.move(map, id, delta));
}

export async function deleteCollectionWithUndo(id: string, history?: HistoryActions) {
  const result = await edit(map => groups.remove(map, id));
  if (result.ok && history) {
    const previous = result.collection;
    history.showToast({ key: 'library.collections.deleted', params: { name: previous.name }, action: {
      labelKey: 'history.undo',
      async onAction() {
        history.dismissToast();
        const restored = await edit(map => groups.restore(map, previous));
        if (!restored.ok) history.showToast({ key: restored.error, params: { name: previous.name } });
      },
    } });
  }
  return result;
}

function toggle<T>(items: Set<T>, item: T) {
  const next = new Set(items);
  if (!next.delete(item)) next.add(item);
  return next;
}

type Data = { loaded: boolean; sessions: ReadingSession[]; annotations: AnnotationRecord[]; vocab: VocabEntry[] };
export interface LibraryState {
  tab: string; query: string; filters: ReadonlySet<LibraryFilter>; data: Data;
  /** When each document was last read, as the Library showed it. A paper just opened keeps its place until the sort is chosen again. */
  readAt?: ReadonlyMap<string, number>;
}

function transient({ collection: tab = 'all', query = '', place }: Partial<ReturnType<typeof useLibraryRoute>> = {}) {
  return { tab: place?.tab ?? tab, query: place?.query ?? query, filters: new Set(place?.filters), readAt: place?.readAt,
    selection: new Set<string>(), anchor: undefined as string | undefined };
}

export function useLibrary(contentMatches?: ReadonlyMap<string, unknown>) {
  const route = useLibraryRoute();
  const history = useOptionalHistoryActions();
  const { patchDocumentMeta, setPreferences, removeRecent } = useReaderActions();
  const documents = useReaderSelector(s => s.recents);
  const cachedIds = useReaderSelector(s => s.cachedRecentIds);
  const preferences = useReaderSelector(s => s.state.preferences);
  const connection = useSyncExternalStore(libraryConnectionFilter.subscribe, libraryConnectionFilter.getSnapshot);
  const { sort = 'recent', view = 'list', shelf = false } = preferences.library ?? {};
  const locale = resolveLocale(preferences.locale);
  const hidden = useHiddenIds();
  const [state, setState] = useState(() => transient(route));
  const { query, filters, readAt } = state;
  const { collections, map } = useCollectionSnapshot();
  const [data, setData] = useState<Data>(() => route.place?.data ?? { loaded: false, sessions: [], annotations: [], vocab: [] });
  // A collection can be deleted, here or by a sync, while its tab is remembered.
  const tab = !data.loaded || ['all', 'pinned'].includes(state.tab) || collections.some(({ id }) => id === state.tab) ? state.tab : 'all';

  useEffect(() => {
    setState(transient(route));
    if (!route.open) return;
    let active = true;
    const load = loadCollections();
    void Promise.all([readingStatsStorage.readSessions(), annotationStorage.listAll(), vocabStorage.list(), load])
      .then(([sessions, annotations, vocab]) => {
        if (active) setData({ loaded: true, sessions, annotations, vocab });
      }).catch(() => {
        if (!active) return;
        setData(data => ({ ...data, loaded: true }));
        history?.showToast({ key: 'app.storageUnavailable' });
      });
    return () => { active = false; };
  }, [route, history]);

  const cards = useMemo(() => buildCards({ ...data, documents: documents.filter(doc => !hidden.has(doc.id)),
    cachedIds, collections }).map(card => ({ ...card, lastReadAt: readAt?.get(card.meta.id) ?? card.lastReadAt })),
  [data, documents, hidden, cachedIds, collections, readAt]);
  const visibleCards = useMemo(() => {
    const text = query.trim().toLocaleLowerCase(locale);
    const matches = (name: string) => name.toLocaleLowerCase(locale).includes(text);
    const filtered = filterCards(connection ? cards.filter(card =>
      card.meta.id === connection.documentId || connection.related.has(card.meta.id)) : cards, filters, tab);
    return sortCards(text ? filtered.filter(card => matches(card.meta.name) || contentMatches?.has(card.meta.id)
      || card.collections.some(id => matches(map[id].name))) : filtered, sort, locale);
  }, [cards, connection, filters, tab, query, contentMatches, map, sort, locale]);

  function assign(ids: readonly string[], collectionId: string, on: boolean) {
    const live = new Set(collections.map(c => c.id));
    if (!live.has(collectionId)) return { ok: false, error: 'library.collections.missing' } as const;
    const targets = new Set(ids);
    const changes = new Map<string, string[]>();
    for (const meta of documents) {
      if (!targets.has(meta.id)) continue;
      const result = groups.assign(meta, collectionId, on, live);
      if (!result.ok) return result;
      changes.set(meta.id, result.collections);
    }
    const collectionsUpdatedAt = Date.now();
    changes.forEach((ids, id) => patchDocumentMeta(id, { collections: ids, collectionsUpdatedAt }));
    return { ok: true } as const;
  }

  async function deleteCollection(id: string) {
    const result = await deleteCollectionWithUndo(id, history);
    if (result.ok) setState(s => s.tab === id ? { ...s, tab: 'all' } : s);
    return result;
  }

  return {
    ...state, tab, data, sort, view, shelf, connection, cards, visibleCards, collections, sessions: data.sessions, loaded: data.loaded, route,
    clearConnection: libraryConnectionFilter.clear,
    resetTransient: () => setState(transient()),
    setSort(sort: LibrarySort) {
      setState(s => ({ ...s, readAt: undefined }));
      setPreferences({ library: { sort, view, ...(shelf && { shelf }) } });
    },
    setView: (mode: 'list' | 'grid' | 'shelf') => setPreferences({
      library: mode === 'shelf' ? { sort, view, shelf: true } : { sort, view: mode },
    }),
    setTab: (tab: string) => setState(s => ({ ...s, tab })),
    setQuery: (query: string) => setState(s => ({ ...s, query })),
    toggleFilter: (filter: LibraryFilter) => setState(s => ({ ...s, filters: toggle(s.filters, filter) })),
    clearFilters: () => setState(s => ({ ...s, filters: new Set() })),
    toggleSelect: (id: string) => setState(s => ({ ...s, selection: toggle(s.selection, id), anchor: id })),
    selectRange: (toId: string, orderedIds: readonly string[]) => setState(s => {
      const end = orderedIds.indexOf(toId);
      if (end < 0) return s;
      const start = s.anchor ? orderedIds.indexOf(s.anchor) : -1;
      if (start < 0) return { ...s, selection: new Set([toId]), anchor: toId };
      return { ...s, selection: new Set(orderedIds.slice(Math.min(start, end), Math.max(start, end) + 1)) };
    }),
    selectAll: (ids: readonly string[]) => setState(s => ({ ...s, selection: new Set(ids), anchor: ids[0] })),
    clearSelection: () => setState(s => ({ ...s, selection: new Set(), anchor: undefined })),
    pin(ids: readonly string[], pinned: boolean) {
      const pinnedAt = Date.now();
      ids.forEach(id => patchDocumentMeta(id, { pinned, pinnedAt }));
    },
    keep: (ids: readonly string[], keepCached: boolean) => ids.forEach(id => patchDocumentMeta(id, { keepCached })),
    assign, createCollection, renameCollection, moveCollection, deleteCollection,
    remove: (metas: readonly PdfDocumentMeta[]) => requestRemoval(metas, { history, commit: removeRecent }),
  };
}
