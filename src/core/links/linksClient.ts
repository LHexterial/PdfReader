import type { ConnectionGraph, LinksRequest, LinksResponse, PaperLinksRecord } from '../phase29Contracts';
import { readerStorage } from '../storage/db';
import { paperLinksStorage } from '../storage/paperLinksStorage';

export const REBUILD_DELAY_MS = 2000;
/** Records read and handed to the worker at a time. Copying them all at once would hold a frame in a large Library. */
const BATCH = 50;

/** The most recently opened first: among several files of one paper, the matcher points at the first. */
async function match(factory: () => Worker) {
  const ids = (await readerStorage.listDocuments()).map(({ id }) => id);
  let next = 0;
  async function read(): Promise<PaperLinksRecord[]> {
    const records = await paperLinksStorage.getMany(ids.slice(next, next += BATCH));
    return records.filter(record => !!record);
  }
  let records = await read();
  const worker = factory();
  return new Promise<ConnectionGraph>((resolve, reject) => {
    worker.onerror = worker.onmessageerror = reject;
    worker.onmessage = ({ data }: MessageEvent<LinksResponse>) => {
      if (data.kind !== 'matched') reject(new Error('Unexpected links response'));
      else resolve({ cites: new Map(data.graph.cites), citedBy: new Map(data.graph.citedBy), builtAt: data.graph.builtAt });
    };
    void (async () => {
      while (next < ids.length) {
        worker.postMessage({ kind: 'records', records } satisfies LinksRequest);
        records = await read();
      }
      worker.postMessage({ kind: 'match', records } satisfies LinksRequest);
    })().catch(reject);
  }).finally(() => worker.terminate());
}

/** One connection graph for the app. It is built on first need, and again only while something is showing it. */
export function createLinksClient(
  factory = () => new Worker(new URL('./linksWorker.ts', import.meta.url), { type: 'module' }),
) {
  const listeners = new Set<() => void>();
  let graph: ConnectionGraph | undefined;
  let building: Promise<ConnectionGraph> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stale = true;
  let watching = false;

  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  function build(): Promise<ConnectionGraph> {
    cancel();
    if (building) return building;
    if (!watching) {
      watching = true;
      paperLinksStorage.subscribe(() => {
        stale = true;
        if (listeners.size) schedule();
      });
    }
    stale = false;
    building = match(factory).then(next => {
      graph = next;
      for (const listener of listeners) listener();
      return next;
    }).catch((error: unknown) => {
      stale = true;   // The last graph stays, and the next change or reader tries again.
      throw error;
    }).finally(() => { building = undefined; });
    return building;
  }
  const attempt = () => { void build().catch(() => undefined); };
  function schedule() {
    cancel();
    // A record stored during a build may have been missed by it.
    timer = setTimeout(() => { if (building) schedule(); else attempt(); }, REBUILD_DELAY_MS);
  }

  return {
    /** The last graph, or undefined before the first is built. */
    graph: () => graph,
    /** A graph with every change so far, for a command. */
    async current() {
      if (building) await building;
      return stale || !graph ? build() : graph;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (stale && timer === undefined) attempt();   // A waiting change keeps its delay.
      return () => {
        listeners.delete(listener);
        if (!listeners.size) cancel();
      };
    },
  };
}

export const linksClient = createLinksClient();
