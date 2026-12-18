import { useSyncExternalStore } from 'react';
import { createExternalState } from './externalState';

type Lit = { page: number; top: number; bottom: number };
const values = new Map<string, Lit>();
const state = createExternalState({});

export function publishLit(paneId: string, lit: Lit | null): void {
  const old = values.get(paneId);
  if (old?.page === lit?.page && old?.top === lit?.top && old?.bottom === lit?.bottom) return;
  if (lit) values.set(paneId, lit);
  else values.delete(paneId);
  state.patch({});
}

export function useLit(paneId: string): Lit | null {
  return useSyncExternalStore(state.subscribe, () => values.get(paneId) ?? null);
}
