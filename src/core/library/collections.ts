import type { MessageKey } from '../../i18n/en';
import type { LibraryCollection, PdfDocumentMeta } from '../../types';

export const MAX_COLLECTIONS = 32;
export const MAX_COLLECTIONS_PER_DOC = 12;
export const MAX_COLLECTION_NAME_LENGTH = 40;

type Collections = Record<string, LibraryCollection>;
const fail = (error: MessageKey) => ({ ok: false, error } as const);
const save = (map: Collections, collection: LibraryCollection) =>
  ({ ok: true, map: { ...map, [collection.id]: collection }, collection } as const);

export function liveCollections(map: Collections) {
  return Object.values(map).filter(c => c.removedAt === undefined)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

export function generateCollectionId() {
  return 'c_' + Array.from(crypto.getRandomValues(new Uint8Array(10)), n => (n % 36).toString(36)).join('');
}

function validate(live: LibraryCollection[], rawName: string, except?: string) {
  const name = typeof rawName === 'string' && rawName.trim();
  if (!name || name.length > MAX_COLLECTION_NAME_LENGTH) return fail('library.collections.newName');
  if (!except && live.length >= MAX_COLLECTIONS) return fail('library.collections.limit');
  if (live.some(c => c.id !== except && c.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    return fail('library.collections.duplicate');
  }
  return { ok: true, name } as const;
}

export function create(map: Collections, rawName: string, now = Date.now()) {
  const live = liveCollections(map);
  const result = validate(live, rawName);
  if (!result.ok) return result;
  return save(map, { id: generateCollectionId(), name: result.name, order: (live.at(-1)?.order ?? -1) + 1,
    createdAt: now, updatedAt: now });
}

function updated(item: LibraryCollection, now: number) {
  return Math.max(item.updatedAt + 1, now);
}

export function rename(map: Collections, id: string, rawName: string, now = Date.now()) {
  const live = liveCollections(map);
  const item = live.find(c => c.id === id);
  if (!item) return fail('library.collections.label');
  const result = validate(live, rawName, id);
  if (!result.ok) return result;
  return save(map, { ...item, name: result.name, updatedAt: updated(item, now) });
}

export function move(map: Collections, id: string, delta: -1 | 1, now = Date.now()) {
  const live = liveCollections(map);
  const index = live.findIndex(c => c.id === id);
  if (index < 0) return fail('library.collections.label');
  const other = index + delta;
  if (!live[other]) return { ok: true, map, collection: live[index] } as const;
  [live[index], live[other]] = [live[other], live[index]];
  const next = { ...map };
  live.forEach((item, order) => {
    if (item.order !== order || order === index || order === other) {
      next[item.id] = { ...item, order, updatedAt: updated(item, now) };
    }
  });
  return { ok: true, map: next, collection: next[id] } as const;
}

export function remove(map: Collections, id: string, now = Date.now()) {
  const item = liveCollections(map).find(c => c.id === id);
  if (!item) return fail('library.collections.label');
  return save(map, { ...item, removedAt: now, updatedAt: updated(item, now) });
}

export function restore(map: Collections, previous: LibraryCollection, now = Date.now()) {
  const item = map[previous?.id];
  if (item?.removedAt === undefined) return fail('library.collections.label');
  const result = validate(liveCollections(map), previous.name);
  if (!result.ok) return result;
  const collection = { ...previous, updatedAt: updated(item, now) };
  delete collection.removedAt;
  return save(map, collection);
}

export function assign(meta: PdfDocumentMeta, collectionIds: string | readonly string[], on: boolean,
  liveIds?: ReadonlySet<string>) {
  const ids = new Set((meta.collections ?? []).filter(id => !liveIds || liveIds.has(id)));
  for (const id of typeof collectionIds === 'string' ? [collectionIds] : collectionIds ?? []) {
    if (on && id && (!liveIds || liveIds.has(id))) ids.add(id);
    else ids.delete(id);
  }
  if (ids.size > MAX_COLLECTIONS_PER_DOC) return fail('library.collections.docLimit');
  return { ok: true as const, collections: [...ids] };
}
