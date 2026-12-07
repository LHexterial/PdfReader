/** How often a saved word's inline gloss was seen without the reader looking the word up again. */
export interface GlossExposure {
  /** 0 means the word was looked up on `lastCountedDay`, so that day's sightings do not count. */
  count: number;
  /** Local YYYY-MM-DD of the last counted exposure or lookup. */
  lastCountedDay: string;
}

export type GlossExposureMap = Record<string, GlossExposure>;

/** A gloss counts as seen after this long fully inside the viewport. */
export const GLOSS_EXPOSURE_DWELL_MS = 1500;
/** At this many exposures the gloss is hidden. */
export const GLOSS_HIDDEN_AT = 12;
export const GLOSS_MIN_OPACITY = 0.3;
/** Opacity of a hidden gloss while the reader hovers or presses the word. */
export const GLOSS_PEEK_OPACITY = 0.6;

export function localDay(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Counts at most one exposure per word per day, so scrolling back and forth cannot wear a gloss away. A lookup
 * stamps the day too, so the gloss it restored is not faded again by the sightings that follow it that day.
 */
export function recordExposure(map: GlossExposureMap, normalized: string, today: string): GlossExposureMap {
  if (!normalized) return map;
  const current = map[normalized];
  if (current?.lastCountedDay === today) return map;
  return { ...map, [normalized]: { count: (current?.count ?? 0) + 1, lastCountedDay: today } };
}

/** Looking a word up again brings its gloss back at full strength and suppresses counting for the rest of `today`. */
export function resetExposure(map: GlossExposureMap, normalized: string, today: string): GlossExposureMap {
  if (!normalized) return map;
  const current = map[normalized];
  if (current?.count === 0 && current.lastCountedDay === today) return map;
  return { ...map, [normalized]: { count: 0, lastCountedDay: today } };
}

/** Drops lookup stamps from earlier days: they no longer suppress anything and would only grow the map. */
export function pruneExposureMap(map: GlossExposureMap, today: string): GlossExposureMap {
  let pruned: GlossExposureMap | undefined;
  for (const [word, { count, lastCountedDay }] of Object.entries(map)) {
    if (count !== 0 || lastCountedDay === today) continue;
    pruned ??= { ...map };
    delete pruned[word];
  }
  return pruned ?? map;
}

/** 1 for a fresh gloss, fading linearly to 0.3 at 11 exposures; 0 (hidden) from 12. */
export function glossOpacity(exposure: GlossExposure | undefined): number {
  const count = exposure?.count ?? 0;
  if (count <= 0) return 1;
  if (count >= GLOSS_HIDDEN_AT) return 0;
  return 1 - (1 - GLOSS_MIN_OPACITY) * (count / (GLOSS_HIDDEN_AT - 1));
}

export function sanitizeExposureMap(raw: unknown): GlossExposureMap {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const map: GlossExposureMap = {};
  for (const [word, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'object' || value === null) continue;
    const { count, lastCountedDay } = value as Record<string, unknown>;
    if (typeof count === 'number' && Number.isInteger(count) && count >= 0
      && typeof lastCountedDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastCountedDay)) {
      map[word] = { count, lastCountedDay };
    }
  }
  return map;
}
