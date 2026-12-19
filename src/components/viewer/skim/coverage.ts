import { useSyncExternalStore } from 'react';

/** R39 · section start pages whose heading passed the reading line during this skim pass. Runtime only. */
let coverage: { paneId: string; pages: ReadonlySet<number> } | null = null;
const listeners = new Set<() => void>();

export function setSkimCoverage(paneId: string, pages: ReadonlySet<number> | null) {
  coverage = pages ? { paneId, pages } : coverage?.paneId === paneId ? null : coverage;
  listeners.forEach(listener => listener());
}

export function useSkimCoverage(paneId: string): ReadonlySet<number> | undefined {
  return useSyncExternalStore(listener => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => coverage?.paneId === paneId ? coverage.pages : undefined);
}
