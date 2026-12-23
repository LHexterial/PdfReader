import { useMemo, useSyncExternalStore } from 'react';
import type { Connection, ConnectionGraph, UseConnections } from '../phase29Contracts';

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

/** The current graph, followed while mounted. */
export const useConnectionGraph = (wanted = true) => useSyncExternalStore(wanted ? subscribe : idle, read, read);

/** One connection for each paper on the other side: a bibliography can name a paper twice. An exact match speaks for it. */
export function onePerPaper(connections: readonly Connection[] = none, side: 'from' | 'to') {
  const papers = new Map<string, Connection>();
  for (const connection of connections) {
    const known = papers.get(connection[side]);
    if (!known || known.confidence === 'title' && connection.confidence === 'exact') papers.set(connection[side], connection);
  }
  return [...papers.values()];
}
/** How many papers here a document cites, and how many cite it. */
export const connectionCounts = (graph: ConnectionGraph | undefined, documentId: string) => ({
  cites: onePerPaper(graph?.cites.get(documentId), 'to').length,
  citedBy: onePerPaper(graph?.citedBy.get(documentId), 'from').length,
});

/** The papers here that a document cites, and those that cite it. */
export const useConnections: UseConnections = documentId => {
  const graph = useConnectionGraph(documentId !== undefined);
  return useMemo(() => ({
    cites: documentId !== undefined && graph?.cites.get(documentId) || none,
    citedBy: documentId !== undefined && graph?.citedBy.get(documentId) || none,
    ready: graph !== undefined,
  }), [documentId, graph]);
};
