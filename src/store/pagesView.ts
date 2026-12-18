import { useSyncExternalStore } from 'react';
import { createExternalState } from './externalState';

export type PagesViewMode = 'pages' | 'figures';
export type FigureFilter = 'all' | 'figure' | 'table' | 'algorithm';
type View = { mode: PagesViewMode; filter: FigureFilter };
const initial: View = { mode: 'pages', filter: 'all' };
const views = new Map<string, View>();
const state = createExternalState({});

export function usePagesView(documentId: string): View {
  return useSyncExternalStore(state.subscribe, () => views.get(documentId) ?? initial);
}

export function setPagesView(documentId: string, patch: Partial<View>): void {
  views.set(documentId, { ...(views.get(documentId) ?? initial), ...patch });
  state.patch({});
}

let open: ((filter: FigureFilter) => void) | undefined;

export function registerSidebarWriter(documentId: () => string | undefined,
  write: (patch: { leftSidebarOpen: true; leftTab: 'thumbnails' }) => void): () => void {
  const run = (filter: FigureFilter) => {
    const id = documentId();
    if (!id) return;
    setPagesView(id, { mode: 'figures', filter });
    write({ leftSidebarOpen: true, leftTab: 'thumbnails' });
  };
  open = run;
  return () => { if (open === run) open = undefined; };
}

export function openFigures(options?: { filter?: FigureFilter }): void {
  open?.(options?.filter ?? 'all');
}
