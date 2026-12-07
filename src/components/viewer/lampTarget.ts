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

function horizontalDistance(rect: NormalizedRect, x: number) {
  if (x < rect.x) return rect.x - x;
  if (x > rect.x + rect.width) return x - (rect.x + rect.width);
  return 0;
}

function sameRect(a: NormalizedRect, b: NormalizedRect) {
  return Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4
    && Math.abs(a.width - b.width) < 1e-4 && Math.abs(a.height - b.height) < 1e-4;
}

/** Small hysteresis slack so grazing whitespace right outside a lit block does not bounce the lamp away. */
const POINTER_HOLD_SLACK = 0.018;
/** Tie-break hysteresis for the currently lit block across wide gaps so midpoint jitter never oscillates. */
const POINTER_CURRENT_BONUS = 0.012;

/**
 * Picks the paragraph or figure the lamp should light. `y` (and `x`, for the pointer) are fractions of the displayed
 * page. In pointer mode, direct hits win (keeping `current` on overlap to prevent flicker); in whitespace, the lamp
 * holds `current` within a small slack and otherwise chooses the nearest block in 2D instead of snapping back to the
 * left column. In scroll mode, blocks at the reading line win, sticking to the active column.
 */
export function pickLampParagraph(
  paragraphs: readonly NormalizedRect[],
  y: number,
  { x, column, current }: { x?: number; column?: NormalizedRect; current?: NormalizedRect } = {},
): NormalizedRect | undefined {
  if (!paragraphs.length) return undefined;
  if (x !== undefined) {
    const hits = paragraphs.filter((rect) => verticalDistance(rect, y) === 0 && horizontalDistance(rect, x) === 0);
    if (hits.length) {
      if (current) {
        const held = hits.find((rect) => sameRect(rect, current));
        if (held) return held;
      }
      return hits.reduce((smallest, rect) => (rect.width * rect.height < smallest.width * smallest.height ? rect : smallest));
    }
    if (current) {
      const held = paragraphs.find((rect) => sameRect(rect, current));
      if (held && verticalDistance(held, y) <= POINTER_HOLD_SLACK && horizontalDistance(held, x) <= POINTER_HOLD_SLACK) {
        return held;
      }
    }
    let best: NormalizedRect | undefined;
    let bestScore = Infinity;
    for (const rect of paragraphs) {
      const vd = verticalDistance(rect, y);
      const hd = horizontalDistance(rect, x);
      // Weight horizontal distance higher so a cursor in a column gutter or right margin stays on its own column.
      const columnBonus = column && sameColumn(rect, column) ? -0.005 : 0;
      const currentBonus = current && sameRect(rect, current) ? -POINTER_CURRENT_BONUS : 0;
      const score = vd + hd * 1.5 + columnBonus + currentBonus;
      if (score < bestScore) {
        best = rect;
        bestScore = score;
      }
    }
    return best;
  }
  const atLine = paragraphs.filter((rect) => verticalDistance(rect, y) === 0);
  if (current && atLine.length > 1) {
    const held = atLine.find((rect) => sameRect(rect, current));
    if (held) return held;
  }
  const pool = atLine.length ? atLine : paragraphs;
  const preferred = column ? pool.filter((rect) => sameColumn(rect, column)) : [];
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
 * Text paragraphs and raster or vector figures share one list for `pickLampParagraph`. Axis labels and legends
 * inside a figure are folded into it. Adjacent captions keep their own blocks.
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
