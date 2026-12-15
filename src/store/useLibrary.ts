import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import * as groups from '../core/library/collections';
import { buildCards, filterCards, sortCards } from '../core/library/libraryModel';
import { annotationStorage, collectionsStorage, readingStatsStorage, vocabStorage } from '../core/storage/db';
import { resolveLocale } from '../i18n';
import type { AnnotationRecord, LibraryCollection, LibraryFilter, LibrarySort, PdfDocumentMeta,
  ReadingSession, VocabEntry } from '../types';
import { createExternalState } from './externalState';
import { useLibraryRoute } from './libraryView';
import { requestRemoval, useHiddenIds } from './pendingRemoval';
import { useOptionalHistoryActions } from './useHistoryStore';
import { useReaderActions, useReaderSelector } from './useReaderStore';

// Keep Undo and collection edits serialized even if the Library closes and reopens.
type CollectionMap = Record<string, LibraryCollection>;
const groupsStore = createExternalState({ map: {} as CollectionMap });

function edit(change: (map: CollectionMap) => ReturnType<typeof groups.create>) {
  return groupsStore.enqueue(async () => {
    const map = await collectionsStorage.get();
    const result = change(map);
    if (result.ok) {
      await collectionsStorage.put(result.map);
      groupsStore.patch({ map: result.map });
    }
    return result;
  }).catch(() => ({ ok: false, error: 'settings.storageUnavailable' } as const));
}

function toggle<T>(items: Set<T>, item: T) {
  const next = new Set(items);
  if (!next.delete(item)) next.add(item);
  return next;
}

function transient(tab = 'all', query = '') {
  return { tab, query, filters: new Set<LibraryFilter>(), selection: new Set<string>(), anchor: undefined as string | undefined };
}

export function useLibrary(contentMatches?: ReadonlyMap<string, unknown>) {
  const route = useLibraryRoute();
  const history = useOptionalHistoryActions();
  const { patchDocumentMeta, setPreferences, removeRecent } = useReaderActions();
  const documents = useReaderSelector(s => s.recents);
  const cachedIds = useReaderSelector(s => s.cachedRecentIds);
  const preferences = useReaderSelector(s => s.state.preferences);
  const { sort = 'recent', view = 'list' } = preferences.library ?? {};
  const locale = resolveLocale(preferences.locale);
  const hidden = useHiddenIds();
  const [state, setState] = useState(() => transient(route.collection, route.query));
  const { tab, query, filters } = state;
  const { map } = useSyncExternalStore(groupsStore.subscribe, groupsStore.getSnapshot);
  const collections = useMemo(() => groups.liveCollections(map), [map]);
  const [data, setData] = useState<{ sessions: ReadingSession[]; annotations: AnnotationRecord[]; vocab: VocabEntry[] }>(
    { sessions: [], annotations: [], vocab: [] });

  useEffect(() => {
    setState(transient(route.collection, route.query));
    if (!route.open) return;
    let active = true;
    const load = groupsStore.enqueue(async () => groupsStore.patch({ map: await collectionsStorage.get() }));
    void Promise.all([readingStatsStorage.readSessions(), annotationStorage.listAll(), vocabStorage.list(), load])
      .then(([sessions, annotations, vocab]) => {
        if (active) setData({ sessions, annotations, vocab });
      }).catch(() => {
        if (active) history?.showToast({ key: 'app.storageUnavailable' });
      });
    return () => { active = false; };
  }, [route, history]);

  const cards = useMemo(() => buildCards({ ...data, documents: documents.filter(doc => !hidden.has(doc.id)),
    cachedIds, collections }), [data, documents, hidden, cachedIds, collections]);
  const visibleCards = useMemo(() => {
    const text = query.trim().toLocaleLowerCase(locale);
    const matches = (name: string) => name.toLocaleLowerCase(locale).includes(text);
    const filtered = filterCards(cards, filters, tab);
    return sortCards(text ? filtered.filter(card => matches(card.meta.name) || contentMatches?.has(card.meta.id)
      || card.collections.some(id => matches(map[id].name))) : filtered, sort, locale);
  }, [cards, filters, tab, query, contentMatches, map, sort, locale]);

  function assign(ids: readonly string[], collectionId: string, on: boolean) {
    const live = new Set(collections.map(c => c.id));
    if (!live.has(collectionId)) return { ok: false, error: 'library.collections.label' } as const;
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
    let previous: LibraryCollection;
    const result = await edit(current => {
      previous = current[id];
      return groups.remove(current, id);
    });
    if (result.ok) {
      setState(s => s.tab === id ? { ...s, tab: 'all' } : s);
      history?.showToast({ key: 'library.collections.deleteBody', action: {
        labelKey: 'history.undo',
        async onAction() {
          history.dismissToast();
          const restored = await edit(current => groups.restore(current, previous));
          if (!restored.ok) history.showToast({ key: restored.error, params: { name: previous.name } });
        },
      } });
    }
    return result;
  }

  return {
    ...state, sort, view, cards, visibleCards, collections, sessions: data.sessions,
    resetTransient: () => setState(transient()),
    setSort: (sort: LibrarySort) => setPreferences({ library: { sort, view } }),
    setView: (view: 'list' | 'grid') => setPreferences({ library: { sort, view } }),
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
    assign, deleteCollection,
    createCollection: (name: string) => edit(map => groups.create(map, name)),
    renameCollection: (id: string, name: string) => edit(map => groups.rename(map, id, name)),
    moveCollection: (id: string, delta: -1 | 1) => edit(map => groups.move(map, id, delta)),
    remove: (metas: readonly PdfDocumentMeta[]) => requestRemoval(metas, { history, commit: removeRecent }),
  };
}
