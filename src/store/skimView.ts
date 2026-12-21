import { useSyncExternalStore } from 'react';
import { getActiveReader } from '../utils/readerDom';
import { createExternalState } from './externalState';

type Skim = { paneId: string; startedAt: number };
const state = createExternalState<{ skim: Skim | null }>({ skim: null });
// R16 · the second pass watches this to end itself when skim starts, so this entry module never imports it.
export const subscribeSkim = state.subscribe;

export function getSkim(): Skim | null {
  return state.getSnapshot().skim;
}

export function startSkim(paneId: string): void {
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
