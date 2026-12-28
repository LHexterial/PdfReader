/*
 * Phase 34 reference: how marks are told apart without colour. Position in the plate picks the row, never rank or value.
 * Drawn from the engraver's box the app already uses (hatching on the ghost strips, dashes on the threads).
 * Port to src/core/plates/marks.ts; plates.css sets the inks.
 */
/** Lines: dash and weight. The main line is solid clay whatever its place. */
export const DASHES = [
  { dash: '', width: 1.75 }, { dash: '7 4', width: 1.75 }, { dash: '1.5 4', width: 1.75 },
  { dash: '9 3 1.5 3', width: 1.75 }, { dash: '', width: 1 }, { dash: '14 4', width: 1 },
];
export const MAIN = { dash: '', width: 2.25 };

/** Bars: a 6px tile, stroked 1.25. The first is solid. Each is outlined in the same ink, so its height is exact. */
export const TILE = 6;
export const HATCHES = [null, 'M-1 7L7 -1M-1 1L1 -1M5 7L7 5', 'M0 3H6', 'M3 3v.01', 'M0 3H6M3 0V6', ''];

/** Scatter points: a path around 0,0 about 7px across. Open unless it is the main series. */
export const POINTS = [
  'M-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0Z', 'M-3 -3H3V3H-3Z', 'M0 -4L3.8 3H-3.8Z',
  'M0 -4.2L4.2 0L0 4.2L-4.2 0Z', 'M-3 -3L3 3M3 -3L-3 3', 'M0 -4V4M-4 0H4',
];

/** Accent changes the ink, never the series' hatch. Only the first series is solid. */
export const barFill = (i, pid) => HATCHES[i] ? 'url(#' + pid + 'h' + i + ')' : i ? 'var(--sheet)' : undefined;
