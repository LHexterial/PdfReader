import type { NormalizedRect } from '../types';

export interface HistoryEntry {
  page: number;
  rect?: NormalizedRect;
  /** Normalized page offset of the reading line when the reader left this entry, for a precise return. */
  anchor?: { y: number };
}

function validAnchor(anchor: { y: number } | undefined) {
  return anchor && Number.isFinite(anchor.y) ? { y: Math.max(0, Math.min(1, anchor.y)) } : undefined;
}

function withAnchor(entry: HistoryEntry, anchor: { y: number } | undefined): HistoryEntry {
  const valid = validAnchor(anchor);
  return valid ? { ...entry, anchor: valid } : entry;
}

export interface NavigationHistory {
  entries: HistoryEntry[];
  index: number;
}

export const MAX_NAVIGATION_HISTORY = 50;

export function createHistory(initialPage = 1): NavigationHistory {
  return { entries: [{ page: initialPage }], index: 0 };
}

export function canGoBack(history: NavigationHistory): boolean {
  return history.index > 0;
}

export function canGoForward(history: NavigationHistory): boolean {
  return history.index < history.entries.length - 1;
}

/**
 * Record an explicit navigation jump (outline, link, bookmark, search, page input, note/vocab).
 * Ensures the departure page (`fromPage`) is preserved before pushing `toPage`; `fromAnchor` records where on
 * the departure page the reading line was, so stepping back restores the exact position rather than the page top.
 */
export function pushHistory(
  history: NavigationHistory,
  fromPage: number,
  toPage: number,
  rect?: NormalizedRect,
  fromAnchor?: { y: number },
): NavigationHistory {
  if (fromPage === toPage && !rect) return history;
  const base = history.entries.slice(0, history.index + 1);
  if (!base.length) {
    base.push(withAnchor({ page: fromPage }, fromAnchor));
  } else if (base[base.length - 1].page !== fromPage) {
    base.push(withAnchor({ page: fromPage }, fromAnchor));
  } else if (fromAnchor) {
    base[base.length - 1] = withAnchor(base[base.length - 1], fromAnchor);
  }
  const target: HistoryEntry = rect ? { page: toPage, rect } : { page: toPage };
  const last = base[base.length - 1];
  if (last && last.page === target.page && !target.rect) {
    return { entries: base.slice(-MAX_NAVIGATION_HISTORY), index: Math.min(base.length, MAX_NAVIGATION_HISTORY) - 1 };
  }
  base.push(target);
  const trimmed = base.slice(-MAX_NAVIGATION_HISTORY);
  return { entries: trimmed, index: trimmed.length - 1 };
}

/**
 * Move through the history. `currentAnchor`, when given and on the page of the entry being left, is stored on
 * that entry so stepping forward again returns to the same reading position.
 */
export function stepHistory(
  history: NavigationHistory,
  delta: -1 | 1,
  currentAnchor?: { page: number; y: number },
): { history: NavigationHistory; entry: HistoryEntry } | null {
  const nextIndex = history.index + delta;
  if (nextIndex < 0 || nextIndex >= history.entries.length) return null;
  const leaving = history.entries[history.index];
  const entries = leaving && currentAnchor && currentAnchor.page === leaving.page && validAnchor(currentAnchor)
    ? history.entries.map((entry, index) => index === history.index ? withAnchor(entry, currentAnchor) : entry)
    : history.entries;
  return {
    history: { entries, index: nextIndex },
    entry: entries[nextIndex],
  };
}
