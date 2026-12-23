import { useEffect, useMemo, useReducer } from 'react';
import type { Connection, PaperIdentity, ReferenceEntry29 } from '../phase29Contracts';
import { paperLinksStorage } from '../storage/paperLinksStorage';
import { useConnections, warmConnections } from './useConnections';

/** What a preview points at. A link gives a place, "[12]" in the text gives a key, and a desk mark gives both. */
export interface ReferencePlace {
  target: { pageNumber: number; top?: number };
  label?: string;
  referenceKey?: string;
}
type Entry = Pick<ReferenceEntry29, 'page' | 'top'>;

/** A link lands within this much of its entry's first line, as a fraction of the page. A line is about .013. */
const NEAR = .01;
/** Another entry this close to the landing point makes it a guess: a second column, or very tight lines. */
const CLEAR = .003;

/** The Library paper a reference names, or undefined when the entry has none or the place could be two entries. */
export function connectionAt(cites: readonly Connection[], entries: readonly Entry[] | undefined,
  { target: { pageNumber, top }, label, referenceKey }: ReferencePlace): Connection | undefined {
  const here = cites.filter(({ page }) => page === pageNumber);
  if (!here.length) return;
  if (label) {
    // Without a key this is a desk mark's own label, or "Figure 3", which names no paper.
    const name = referenceKey?.slice(referenceKey.indexOf(':') + 1) ?? label;
    const named = here.filter(item => item.label === name);
    return named.find(item => item.top === top) ?? (referenceKey && named.length === 1 ? named[0] : undefined);
  }
  if (top === undefined || !entries) return;
  // Every entry of the page counts, not only the matched ones: the nearest match may belong to a neighbour.
  const [nearest, next] = entries.flatMap(({ page, top: at }, index) => page === pageNumber
    ? [{ index, gap: Math.abs(at - top) }] : []).sort((a, b) => a.gap - b.gap);
  if (!nearest || nearest.gap > NEAR || (next && next.gap - nearest.gap < CLEAR)) return;
  return here.find(({ refIndex, top: at }) => refIndex === nearest.index && at === entries[refIndex].top);
}

// Kept so that a preview shows its row, with the title, from its first frame.
const entries = new Map<string, readonly Entry[]>();
const identities = new Map<string, PaperIdentity | undefined>();

async function loadEntries(documentId: string) {
  const record = await paperLinksStorage.get(documentId);
  entries.set(documentId, record?.refs.map(({ page, top }) => ({ page, top })) ?? []);
}
async function loadIdentities(ids: readonly string[]) {
  const records = await paperLinksStorage.getMany(ids);
  ids.forEach((id, i) => identities.set(id, records[i]?.identity));
}

/** Reads what the document's previews and marks will need. Call it when the page has settled. */
export async function warmDeskReferences(documentId: string) {
  const [graph] = await Promise.all([warmConnections(), loadEntries(documentId)]);
  await loadIdentities([...new Set(graph.cites.get(documentId)?.map(({ to }) => to))]);
}

/** What the indexer read on the papers' first pages. One that is still loading, or has no record, is undefined. */
export function usePaperIdentities(ids: readonly string[]): (id: string) => PaperIdentity | undefined {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const key = [...new Set(ids)].join();
  useEffect(() => {
    if (!key) return;
    let live = true;
    void loadIdentities(key.split(',')).then(() => { if (live) refresh(); }).catch(() => undefined);
    return () => { live = false; };
  }, [key]);
  return id => identities.get(id);
}
export function usePaperTitles(ids: readonly string[]): (id: string) => string | undefined {
  const identityOf = usePaperIdentities(ids);
  return id => identityOf(id)?.title;
}

export function useDeskReference(documentId: string, place: ReferencePlace): Connection | undefined {
  const { cites } = useConnections(documentId);
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let live = true;
    void loadEntries(documentId).then(() => { if (live) refresh(); }).catch(() => undefined);
    return () => { live = false; };
  }, [documentId, cites]);
  return useMemo(() => connectionAt(cites, entries.get(documentId), place), [cites, documentId, place, version]);
}
