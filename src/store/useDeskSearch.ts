import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createDeskSearch, defaultEngines, type DeskSearchDeps } from '../core/search/deskSearch';
import type { CatalogueEngine, DeskGroup, DeskQuery, DeskScope, FullTextEngine, IndexProgress } from '../types/search';
import { useOptionalReaderSelector } from './useReaderStore';

export interface DeskSearchState {
  scope: DeskScope;
  text: string;
  groups: DeskGroup[];
  status: 'idle' | 'searching' | 'done';
  expanded: Set<DeskGroup['id']>;
  progress: IndexProgress;
}

export interface DeskSearchControllerOptions extends DeskSearchDeps {
  debounceMs?: number;
}

export function createDeskSearchController(options: DeskSearchControllerOptions = {}) {
  const { debounceMs = 120, loadCatalogue = defaultEngines.loadCatalogue, loadFullText = defaultEngines.loadFullText } = options;
  const enabled = () => options.isFullTextEnabled?.() ?? true;
  const listeners = new Set<() => void>();
  let state: DeskSearchState = {
    scope: 'everything', text: '', groups: [], status: 'idle', expanded: new Set(),
    progress: { done: 0, total: 0, running: false, enabled: enabled(), partial: [], bytes: 0 },
  };
  let query: DeskQuery;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: AbortController | undefined;
  let catalogue: CatalogueEngine | undefined;
  let pendingCatalogue: Promise<CatalogueEngine> | undefined;
  let index: Promise<FullTextEngine> | undefined;
  let unsubscribe: (() => void) | undefined;

  function update(patch: Partial<DeskSearchState>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }

  function getCatalogue(load: () => Promise<CatalogueEngine>) {
    if (pendingCatalogue) return pendingCatalogue;
    const request = load();
    pendingCatalogue = request;
    void request.then(engine => {
      if (pendingCatalogue === request) catalogue = engine;
      else if (!pendingCatalogue) engine.release();
    }, () => {
      if (pendingCatalogue === request) pendingCatalogue = undefined;
    });
    return request;
  }

  function getIndex(load: () => Promise<FullTextEngine>) {
    if (index) return index;
    const request = load();
    index = request;
    void request.then(engine => {
      if (index !== request) return;
      const refresh = () => {
        if (index === request) update({ progress: engine.progress() });
      };
      unsubscribe = engine.subscribe(refresh);
      refresh();
    }, () => {
      if (index === request) index = undefined;
    });
    return request;
  }

  const desk = createDeskSearch({
    ...options,
    loadCatalogue: loadCatalogue && (() => getCatalogue(loadCatalogue)),
    loadFullText: loadFullText && (() => getIndex(loadFullText)),
  });

  function stopWatching() {
    index = undefined;
    unsubscribe?.();
    unsubscribe = undefined;
  }

  function cancel() {
    clearTimeout(timer);
    current?.abort();
    current = undefined;
  }

  function setQuery(next: DeskQuery) {
    cancel();
    query = { ...next };
    const { text, scope, activeDocumentId } = query;
    const idle = !text.trim() || scope === 'commands' || (scope === 'document' && !activeDocumentId);
    update({ text, scope, expanded: new Set(), groups: [], status: idle ? 'idle' : 'searching' });
    if (!enabled()) {
      stopWatching();
      update({ progress: { ...state.progress, enabled: false, running: false } });
    } else if (loadFullText && (scope === 'everything' || scope === 'full-text')) {
      void getIndex(loadFullText);
    }
    if (idle) return;
    current = new AbortController();
    const { signal } = current;
    timer = setTimeout(async () => {
      try {
        const groups = await desk.search(query, signal);
        if (!signal.aborted) update({ groups, status: 'done' });
      } catch {
        if (!signal.aborted) update({ groups: [], status: 'done' });
      }
    }, debounceMs);
  }

  async function showAll(id: DeskGroup['id']) {
    const signal = current?.signal;
    if (!signal || state.expanded.has(id) || !state.groups.some(group => group.id === id)) return;
    update({ expanded: new Set(state.expanded).add(id) });
    try {
      const result = await desk.expandGroup(query, id, signal);
      if (signal.aborted) return;
      update({ groups: state.groups.flatMap(group => group.id === id ? result ?? [] : group) });
    } catch {
      if (signal.aborted) return;
      const expanded = new Set(state.expanded);
      expanded.delete(id);
      update({ expanded });
    }
  }

  function close() {
    cancel();
    stopWatching();
    catalogue?.release();
    catalogue = undefined;
    pendingCatalogue = undefined;
    update({ groups: [], text: '', status: 'idle', expanded: new Set() });
  }

  return {
    setQuery, showAll, close,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export interface DeskSearchOptions extends DeskQuery {
  open: boolean;
}

export function useDeskSearch({ open, scope, text, activeDocumentId, limitPerGroup }: DeskSearchOptions) {
  const opened = useOptionalReaderSelector(store => store?.state.opened);
  const enabled = useOptionalReaderSelector(store => store?.state.preferences.indexFullText !== false);
  const pdfDoc = opened?.pdfDoc;
  const name = opened?.docMeta.name;
  const id = pdfDoc && opened && (!activeDocumentId || activeDocumentId === opened.docMeta.id)
    ? opened.docMeta.id : undefined;
  const controller = useMemo(() => createDeskSearchController({
    isFullTextEnabled: () => enabled,
    getActiveDocument: documentId => pdfDoc && name !== undefined && id === documentId
      ? { pdfDoc, name } : undefined,
  }), [pdfDoc, name, id, enabled]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  useEffect(() => controller.close, [controller]);
  useEffect(() => {
    if (open) controller.setQuery({ scope, text, activeDocumentId: id, limitPerGroup });
    else controller.close();
  }, [controller, open, scope, text, id, limitPerGroup]);

  return { ...state, documentAvailable: !!id, showAll: controller.showAll, close: controller.close };
}
