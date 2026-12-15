import type { DeskScope } from '../../types/search';

export const STORAGE_KEY = 'lexipdf-desk-searches';
export const MAX_RECENT_SEARCHES = 8;

export function list(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(stored)) return [];
    const entries: string[] = [];
    for (const value of stored) {
      if (typeof value === 'string' && value.trim()) entries.push(value.trim());
      if (entries.length === MAX_RECENT_SEARCHES) break;
    }
    return entries;
  } catch {
    return [];
  }
}

/** Call only when a desk result is opened or copied. */
export function remember(text: string, scope?: DeskScope): string[] {
  const query = text.trim();
  const previous = list();
  if (!query || scope === 'commands') return previous;
  const folded = query.toLowerCase();
  const entries = [query, ...previous.filter(entry => entry.toLowerCase() !== folded)].slice(0, MAX_RECENT_SEARCHES);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Storage may be blocked or full. The current palette can still use the list.
  }
  return entries;
}

export function clear(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Local storage may be disabled.
  }
}
