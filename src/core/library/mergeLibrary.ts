import type { LibraryCollection, PdfDocumentMeta } from '../../types';

export function mergeLibraryMeta(winner: PdfDocumentMeta, a: PdfDocumentMeta, b: PdfDocumentMeta): PdfDocumentMeta {
  const result = { ...winner };
  delete result.keepCached;
  for (const [key, clock] of [['pinned', 'pinnedAt'], ['collections', 'collectionsUpdatedAt']] as const) {
    const left = a[clock] ?? -1;
    const right = b[clock] ?? -1;
    const source = left === right ? winner : left > right ? a : b;
    if (source[key] === undefined) delete result[key];
    else Object.assign(result, { [key]: source[key] });
    if (source[clock] !== undefined) result[clock] = source[clock];
  }
  for (const key of ['finishedAt', 'addedAt'] as const) {
    const first = Math.min(a[key] ?? Infinity, b[key] ?? Infinity);
    if (first !== Infinity) result[key] = first;
  }
  return result;
}

const retention = 90 * 24 * 60 * 60 * 1000;
const time = (item: LibraryCollection) => Math.max(item.updatedAt, item.removedAt ?? -1);
const tie = (item: LibraryCollection) =>
  JSON.stringify([item.removedAt !== undefined, item.removedAt, item.name, item.order, item.createdAt, item.updatedAt]);

export function mergeCollections(a: readonly LibraryCollection[], b: readonly LibraryCollection[], now: number): LibraryCollection[] {
  const byId = new Map<string, LibraryCollection>();
  for (const item of [...a, ...b]) {
    const old = byId.get(item.id);
    if (!old || time(item) > time(old) || (time(item) === time(old) && tie(item) > tie(old))) byId.set(item.id, item);
  }
  // Expire only after resolving conflicts so an older live copy cannot revive a deletion.
  return [...byId.values()].filter(item => item.removedAt === undefined || item.removedAt >= now - retention)
    .sort((x, y) => x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
}

type Citation = PdfDocumentMeta['citation'];

export function mergeCitation(a?: Citation, b?: Citation): Citation {
  if (!a || !b) return a ?? b;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  if (('cleared' in a) !== ('cleared' in b)) return 'cleared' in a ? b : a;
  return JSON.stringify(a) > JSON.stringify(b) ? a : b;
}
