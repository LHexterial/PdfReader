import type { SyncTombstones } from '../../types/sync';

export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function pruneGroup(value: unknown, cutoff: number): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, deletedAt]) =>
    typeof deletedAt === 'number' && Number.isFinite(deletedAt) && deletedAt >= cutoff));
}

export function pruneTombstones(value?: unknown, now = Date.now()): SyncTombstones {
  const raw = value && typeof value === 'object' ? value as Partial<SyncTombstones> : {};
  const cutoff = now - TOMBSTONE_TTL_MS;
  return {
    annotations: pruneGroup(raw.annotations, cutoff),
    vocab: pruneGroup(raw.vocab, cutoff),
    bookmarks: pruneGroup(raw.bookmarks, cutoff),
  };
}

export function mergeTombstones(a?: SyncTombstones, b?: SyncTombstones, now = Date.now()): SyncTombstones {
  const first = pruneTombstones(a, now);
  const second = pruneTombstones(b, now);
  for (const kind of ['annotations', 'vocab', 'bookmarks'] as const) {
    const latest = new Map(Object.entries(first[kind]));
    for (const [key, deletedAt] of Object.entries(second[kind])) {
      latest.set(key, Math.max(deletedAt, latest.get(key) ?? -Infinity));
    }
    first[kind] = Object.fromEntries(latest);
  }
  return first;
}
