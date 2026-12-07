import type { NormalizedRect } from '../../types';

/** Follow-scroll waits this long after the last scroll event before choosing a new paragraph. */
export const LAMP_SETTLE_MS = 120;
/** Pages without a text layer get a horizontal band this tall (fraction of the pane height). */
export const LAMP_BAND_RATIO = 0.22;
/** Breathing room around the lit paragraph, in CSS pixels. */
export const LAMP_PADDING = 6;
/** Inactive panes and floating popovers scale the shade by these factors. */
export const INACTIVE_PANE_DIM_FACTOR = 0.5;
export const POPOVER_DIM_FACTOR = 0.4;

export interface LampBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function horizontalOverlap(a: NormalizedRect, b: NormalizedRect) {
  return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
}

/** True when two paragraphs share a column: they overlap across most of the narrower one. */
export function sameColumn(a: NormalizedRect, b: NormalizedRect) {
  return horizontalOverlap(a, b) > 0.5 * Math.min(a.width, b.width);
}

function verticalDistance(rect: NormalizedRect, y: number) {
  if (y < rect.y) return rect.y - y;
  if (y > rect.y + rect.height) return y - (rect.y + rect.height);
  return 0;
}

/**
 * Picks the paragraph the lamp should light. `y` (and `x`, for the pointer) are fractions of the displayed page.
 * Paragraphs at the line win; otherwise the nearest one. In multi-column layouts the pointer's column wins, then
 * the column lit last, then the first paragraph in reading order, so the lamp lights one column at a time.
 */
export function pickLampParagraph(
  paragraphs: readonly NormalizedRect[], y: number, { x, column }: { x?: number; column?: NormalizedRect } = {},
): NormalizedRect | undefined {
  if (!paragraphs.length) return undefined;
  const atLine = paragraphs.filter((rect) => verticalDistance(rect, y) === 0);
  const pool = atLine.length ? atLine : paragraphs;
  const preferred = x !== undefined
    ? pool.filter((rect) => x >= rect.x && x <= rect.x + rect.width)
    : column ? pool.filter((rect) => sameColumn(rect, column)) : [];
  let best: NormalizedRect | undefined;
  let bestDistance = Infinity;
  for (const rect of preferred.length ? preferred : pool) {
    const distance = verticalDistance(rect, y);
    if (distance < bestDistance) {
      best = rect;
      bestDistance = distance;
    }
  }
  return best;
}

/** A text paragraph mostly inside a figure is one of its labels; the figure is lit as a whole instead. */
export const FIGURE_LABEL_OVERLAP = 0.6;

function overlapArea(a: NormalizedRect, b: NormalizedRect) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Everything the lamp can light on a page: text paragraphs plus figures (embedded images), in one list for
 * `pickLampParagraph`. Axis labels, legends and other text sitting inside a figure are folded into the figure.
 */
export function lampBlocks(paragraphs: readonly NormalizedRect[], figures: readonly NormalizedRect[] = []): NormalizedRect[] {
  if (!figures.length) return [...paragraphs];
  const label = (rect: NormalizedRect) => figures.some((figure) =>
    overlapArea(rect, figure) >= FIGURE_LABEL_OVERLAP * rect.width * rect.height);
  return [...paragraphs.filter((rect) => !label(rect)), ...figures];
}

/** The lit box in page-stack pixels for a paragraph on a page box (both relative to the same origin). */
export function paragraphBox(page: LampBox, rect: NormalizedRect, padding = LAMP_PADDING): LampBox {
  return {
    left: page.left + rect.x * page.width - padding,
    top: page.top + rect.y * page.height - padding,
    width: rect.width * page.width + 2 * padding,
    height: rect.height * page.height + 2 * padding,
  };
}

/** The fallback band for scanned pages, centred on `lineY` across the page width. */
export function bandBox(page: LampBox, lineY: number, paneHeight: number): LampBox {
  const height = paneHeight * LAMP_BAND_RATIO;
  return { left: page.left, top: lineY - height / 2, width: page.width, height };
}

/** Ruler height: the page's median line pitch times `lines`, or 1.6em at the page scale when unknown. */
export function rulerHeight(linePitchPx: number | undefined, lines: number, scale: number): number {
  const line = linePitchPx && linePitchPx > 0 ? linePitchPx : 1.6 * 16 * scale;
  return line * lines;
}
