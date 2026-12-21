import { useSyncExternalStore } from 'react';
import { getActiveReader } from '../utils/readerDom';
import { createExternalState } from './externalState';

type Skim = { paneId: string; startedAt: number };
const state = createExternalState<{ skim: Skim | null }>({ skim: null });
// R16 · second pass ends itself here when skim starts, without this entry module importing the pass store.
const startListeners = new Set<() => void>();

export function onSkimStart(listener: () => void): () => void {
  startListeners.add(listener);
  return () => { startListeners.delete(listener); };
}

export function getSkim(): Skim | null {
  return state.getSnapshot().skim;
}

export function startSkim(paneId: string): void {
  startListeners.forEach((listener) => listener());
  state.patch({ skim: { paneId, startedAt: Date.now() } });
}

export function endSkim(): void {
  if (getSkim()) state.patch({ skim: null });
}

export function toggleSkim(paneId: string | undefined): void {
  const id = paneId ?? getActiveReader()?.dataset.windowId;
  if (id) getSkim()?.paneId === id ? endSkim() : startSkim(id);
}

export function useSkimming(paneId?: string): boolean {
  return useSyncExternalStore(state.subscribe, () => paneId ? getSkim()?.paneId === paneId : !!getSkim());
}
