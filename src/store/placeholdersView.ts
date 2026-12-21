import { useSyncExternalStore } from 'react';
import { MAX_PLACEHOLDERS } from '../core/phase28Contracts';
import type { Placeholder, TabSessionV2 } from '../core/phase28Contracts';
import { createId } from '../utils/id';

/**
 * Phase 28 · placeholders (W7, R22). Up to three numbered slips per document, kept in memory while its tab is open
 * and persisted in the tab session (`placeholders`, by document) so they survive a reload. The reader store writes
 * the rest of the session, keeps this field for the tabs it restores and announces the open tabs, so a closed tab's
 * placeholders are dropped from both places.
 */
/** The same key and event as `useReaderStore.tsx`, which can't import this reader-chunk module. */
export const TAB_SESSION_KEY = 'lexipdf:session-tabs';
export const TABS_CHANGED_EVENT = 'lexipdf:tabs-changed';

export interface DropResult {
  placeholder: Placeholder;
  /** The oldest placeholder, when all three slots were taken and the new one replaced it. */
  replaced?: Placeholder;
}

type Slot = Placeholder['slot'];
const slots: readonly Slot[] = [1, 2, 3];
const none: readonly Placeholder[] = [];
const memory = new Map<string, readonly Placeholder[]>();
const listeners = new Set<() => void>();

/** ≤ 3, slots unique, pages within range when the page count is known, y within the page. Sorted by slot. */
export function sanitizePlaceholders(raw: unknown, documentId: string, numPages?: number): Placeholder[] {
  if (!Array.isArray(raw)) return [];
  const taken = new Set<number>();
  const result: Placeholder[] = [];
  for (const item of raw) {
    if (result.length >= MAX_PLACEHOLDERS) break;
    if (!item || typeof item !== 'object') continue;
    const { id, slot, page, y, createdAt } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !id || id.length > 64) continue;
    if ((slot !== 1 && slot !== 2 && slot !== 3) || taken.has(slot)) continue;
    if (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || (numPages !== undefined && page > numPages)) continue;
    if (typeof y !== 'number' || !(y >= 0 && y <= 1)) continue;
    if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) continue;
    taken.add(slot);
    result.push({ id, documentId, slot, page, y, createdAt });
  }
  return result.sort((a, b) => a.slot - b.slot);
}

/** The session field: every document's list sanitized, empty lists and anything that isn't a record dropped. */
export function sanitizeSessionPlaceholders(raw: unknown): Record<string, Placeholder[]> {
  const result: Record<string, Placeholder[]> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const [documentId, list] of Object.entries(raw)) {
    const clean = sanitizePlaceholders(list, documentId);
    if (clean.length) result[documentId] = clean;
  }
  return result;
}

function readSession(): { raw: string; session: TabSessionV2 } | undefined {
  try {
    const raw = window.localStorage.getItem(TAB_SESSION_KEY);
    const session: TabSessionV2 | null = JSON.parse(raw ?? 'null');
    if (raw && Array.isArray(session?.documentIds)) return { raw, session };
  } catch { /* Unavailable or invalid session storage keeps placeholders in memory only. */ }
}

/** Writes the given documents' lists into the session. Only tabs the session restores are written. */
function persist(documentIds: Iterable<string>) {
  const saved = readSession();
  if (!saved) return;
  const { raw, session } = saved;
  const placeholders = sanitizeSessionPlaceholders(session.placeholders);
  for (const documentId of documentIds) {
    if (!session.documentIds.includes(documentId)) continue;
    const list = memory.get(documentId);
    if (list?.length) placeholders[documentId] = [...list];
    else delete placeholders[documentId];
  }
  const { placeholders: _previous, ...rest } = session;
  const next: TabSessionV2 = Object.keys(placeholders).length ? { ...rest, placeholders } : rest;
  try {
    const json = JSON.stringify(next);
    if (json !== raw) window.localStorage.setItem(TAB_SESSION_KEY, json);
  } catch { /* Session persistence is optional when localStorage is unavailable. */ }
}

function notify() {
  listeners.forEach((listener) => listener());
}

function commit(documentId: string, list: readonly Placeholder[]) {
  memory.set(documentId, list.length ? [...list].sort((a, b) => a.slot - b.slot) : none);
  persist([documentId]);
  notify();
}

function list(documentId: string, numPages?: number): readonly Placeholder[] {
  let entry = memory.get(documentId);
  if (!entry) {
    const session = readSession()?.session;
    const restored = session?.documentIds.includes(documentId)
      ? sanitizePlaceholders(session.placeholders?.[documentId], documentId, numPages) : [];
    entry = restored.length ? restored : none;
    memory.set(documentId, entry);
  }
  return entry;
}

export const placeholdersView = {
  list,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  /** Fills the first free slot, or replaces the oldest placeholder when all three are taken. */
  drop(documentId: string, page: number, y: number, numPages?: number, now = Date.now()): DropResult | undefined {
    if (!Number.isInteger(page) || page < 1 || (numPages !== undefined && page > numPages) || !Number.isFinite(y)) return;
    const current = list(documentId, numPages);
    const free = slots.find((slot) => !current.some((item) => item.slot === slot));
    const replaced = free === undefined
      ? current.reduce((oldest, item) => item.createdAt < oldest.createdAt ? item : oldest) : undefined;
    const placeholder: Placeholder = {
      id: createId(), documentId, slot: free ?? replaced!.slot, page, y: Math.min(1, Math.max(0, y)), createdAt: now,
    };
    commit(documentId, [...current.filter((item) => item !== replaced), placeholder]);
    return { placeholder, replaced };
  },
  lift(documentId: string, slot: Slot): Placeholder | undefined {
    const current = list(documentId);
    const lifted = current.find((item) => item.slot === slot);
    if (lifted) commit(documentId, current.filter((item) => item !== lifted));
    return lifted;
  },
  clear(documentId: string): readonly Placeholder[] {
    const current = list(documentId);
    if (current.length) commit(documentId, none);
    return current;
  },
  /** Puts back what `drop`, `lift` or `clear` reported, for Undo. */
  restore(documentId: string, placeholders: readonly Placeholder[]) {
    const back = sanitizePlaceholders(placeholders, documentId);
    const kept = list(documentId).filter((item) => !back.some(({ slot }) => slot === item.slot));
    commit(documentId, sanitizePlaceholders([...back, ...kept], documentId));
  },
};

export function usePlaceholders(documentId: string, numPages?: number): readonly Placeholder[] {
  return useSyncExternalStore(placeholdersView.subscribe, () => list(documentId, numPages));
}

if (typeof window !== 'undefined') {
  // The reader store announces the open tabs after each session write: forget closed tabs and re-persist the rest
  // (a tab that became restorable after its placeholders were dropped is written now).
  window.addEventListener(TABS_CHANGED_EVENT, (event) => {
    const open = new Set((event as CustomEvent<readonly string[]>).detail);
    let changed = false;
    for (const documentId of [...memory.keys()]) {
      if (open.has(documentId)) continue;
      if (memory.get(documentId)!.length) changed = true;
      memory.delete(documentId);
    }
    persist([...memory.keys()].filter((documentId) => memory.get(documentId)!.length));
    if (changed) notify();
  });
}
