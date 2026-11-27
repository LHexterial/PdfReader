import type { NormalizedRect } from '../types';

export interface HistoryEntry {
  page: number;
  rect?: NormalizedRect;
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
 * Ensures the departure page (`fromPage`) is preserved before pushing `toPage`.
 */
export function pushHistory(
  history: NavigationHistory,
  fromPage: number,
  toPage: number,
  rect?: NormalizedRect,
): NavigationHistory {
  if (fromPage === toPage && !rect) return history;
  const base = history.entries.slice(0, history.index + 1);
  if (!base.length) {
    base.push({ page: fromPage });
  } else if (base[base.length - 1].page !== fromPage) {
    base.push({ page: fromPage });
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

export function stepHistory(
  history: NavigationHistory,
  delta: -1 | 1,
): { history: NavigationHistory; entry: HistoryEntry } | null {
  const nextIndex = history.index + delta;
  if (nextIndex < 0 || nextIndex >= history.entries.length) return null;
  return {
    history: { ...history, index: nextIndex },
    entry: history.entries[nextIndex],
  };
}
