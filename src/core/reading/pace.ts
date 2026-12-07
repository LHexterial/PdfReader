import type { SectionBoundary } from '../pdf/outlineSections';

export interface ReadingPace {
  secondsPerPage: number;
  samples: number;
  updatedAt: number;
}

/** Page visits outside this window are skimming or time away from the screen, not reading. */
export const MIN_DWELL_SECONDS = 5;
export const MAX_DWELL_SECONDS = 600;
/** Estimates appear once the reader's pace rests on this many page visits. */
export const MIN_PACE_SAMPLES = 5;
const SMOOTHING = 0.2;

export function isReadingPace(value: unknown): value is ReadingPace {
  if (typeof value !== 'object' || value === null) return false;
  const { secondsPerPage, samples, updatedAt } = value as Record<string, unknown>;
  return typeof secondsPerPage === 'number' && Number.isFinite(secondsPerPage)
    && secondsPerPage >= MIN_DWELL_SECONDS && secondsPerPage <= MAX_DWELL_SECONDS
    && typeof samples === 'number' && Number.isInteger(samples) && samples >= 1
    && typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt >= 0;
}

/** Folds one page visit into the reader's pace with an exponentially weighted moving average. */
export function updatePace(pace: ReadingPace | undefined, dwellSeconds: number, now: number): ReadingPace | undefined {
  if (!Number.isFinite(dwellSeconds) || dwellSeconds < MIN_DWELL_SECONDS || dwellSeconds > MAX_DWELL_SECONDS) return pace;
  if (!pace || pace.samples === 0) return { secondsPerPage: dwellSeconds, samples: 1, updatedAt: now };
  return {
    secondsPerPage: pace.secondsPerPage + SMOOTHING * (dwellSeconds - pace.secondsPerPage),
    samples: pace.samples + 1,
    updatedAt: now,
  };
}

/** Seconds left in `section` from the current page onwards, or undefined while the pace is still uncertain. */
export function estimateRemainingSeconds(
  pace: ReadingPace | undefined, currentPage: number, section: Pick<SectionBoundary, 'pageNumber' | 'endPage'>,
): number | undefined {
  if (!pace || pace.samples < MIN_PACE_SAMPLES) return undefined;
  if (currentPage < section.pageNumber || currentPage > section.endPage) return undefined;
  // The current page counts as half read.
  const pagesLeft = section.endPage - currentPage + 0.5;
  return Math.max(0, pagesLeft * pace.secondsPerPage);
}
