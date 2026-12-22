import type { ColorMeanings, ColorMeaningsRecord, MergeColorMeanings, SanitizeColorMeanings } from '../phase28Contracts';
import { annotationColorOptions } from '../pdf/annotationStyles';
import { getDatabase } from './db';

/*
 * Colour meanings are their own synced record, not a reader preference (brief R17): preferences sync as one object,
 * and a v0.15 sanitizer drops fields it doesn't know. The record travels as `data.colorMeanings` and merges by its
 * own `updatedAt`, so a v0.15 device that drops it can't erase it: the next v0.16 sync puts it back.
 */

export const COLOR_MEANING_MAX_LENGTH = 24;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Trimmed, 1–24 characters, no line breaks, unique ignoring case (the first colour keeps a repeated name). */
function cleanMeanings(raw: Record<string, unknown>): ColorMeanings {
  const meanings: ColorMeanings = {};
  const taken = new Set<string>();
  for (const color of annotationColorOptions) {
    const value = Object.hasOwn(raw, color) ? raw[color] : undefined;
    if (typeof value !== 'string' || /[\r\n\u2028\u2029]/.test(value)) continue;
    const name = value.trim();
    const length = [...name].length;
    const key = name.toLocaleLowerCase();
    if (!length || length > COLOR_MEANING_MAX_LENGTH || taken.has(key)) continue;
    taken.add(key);
    meanings[color] = name;
  }
  return meanings;
}

/** An empty record with a time is kept: clearing every name is a change that must sync too. */
export const sanitizeColorMeanings: SanitizeColorMeanings = (raw) => {
  if (!isObject(raw) || !isObject(raw.meanings)) return undefined;
  const { updatedAt } = raw;
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt < 0) return undefined;
  return { meanings: cleanMeanings(raw.meanings), updatedAt };
};

/** The newer `updatedAt` wins; equal times keep `a`. */
export const mergeColorMeanings: MergeColorMeanings = (a, b) => {
  if (!a || !b) return a ?? b;
  return b.updatedAt > a.updatedAt ? b : a;
};

type Listener = (record: ColorMeaningsRecord | undefined) => void;
const listeners = new Set<Listener>();

export function subscribeColorMeanings(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Tells subscribers about a record written outside `colorMeaningsStorage.write` (sync, backup restore). */
export function announceColorMeanings(record: ColorMeaningsRecord | undefined) {
  for (const listener of [...listeners]) listener(record);
}

export const colorMeaningsStorage = {
  async read(): Promise<ColorMeaningsRecord | undefined> {
    return sanitizeColorMeanings(await (await getDatabase()).get('settings', 'colorMeanings'));
  },
  /** Saves the names as of `now`. Invalid names are dropped; the result is what was stored. */
  async write(meanings: ColorMeanings, now = Date.now()): Promise<ColorMeaningsRecord> {
    const record = sanitizeColorMeanings({ meanings, updatedAt: now })!;
    await (await getDatabase()).put('settings', record, 'colorMeanings');
    announceColorMeanings(record);
    return record;
  },
};
