import { useMemo, useSyncExternalStore } from 'react';
import type { ConnectionGraph, UseConnections } from '../phase29Contracts';

let client: typeof import('./linksClient').linksClient | undefined;
const none = [] as const;

/** The client is its own chunk: a component that shows connections costs nothing until it is on screen. */
function subscribe(listener: () => void) {
  let live = true;
  let stop: (() => void) | undefined;
  void import('./linksClient').then(module => {
    client = module.linksClient;
    if (!live) return;
    stop = client.subscribe(listener);
    if (client.graph()) listener();
  }).catch(() => undefined);
  return () => {
    live = false;
    stop?.();
  };
}
const idle = () => () => undefined;
const read = (): ConnectionGraph | undefined => client?.graph();

/** Loads the client and a current graph ahead of the first component that shows it. */
export async function warmConnections() {
  client = (await import('./linksClient')).linksClient;
  return client.current();
}

/** The papers here that a document cites, and those that cite it. */
export const useConnections: UseConnections = documentId => {
  const graph = useSyncExternalStore(documentId === undefined ? idle : subscribe, read, read);
  return useMemo(() => ({
    cites: documentId !== undefined && graph?.cites.get(documentId) || none,
    citedBy: documentId !== undefined && graph?.citedBy.get(documentId) || none,
    ready: graph !== undefined,
  }), [documentId, graph]);
};
