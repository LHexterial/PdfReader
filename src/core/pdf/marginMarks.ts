/** Phase 13 margin map: where annotations, bookmarks, search hits and sections sit along the whole document. */

export type MarginMarkKind = 'annotation' | 'bookmark' | 'search' | 'section' | 'placeholder' | 'current';

export interface MarginMark {
  kind: MarginMarkKind;
  /** Vertical position in the document, 0 (top of the first page) to 1 (bottom of the last). */
  ratio: number;
  color?: string;
  target: { page: number; y?: number; rect?: { x: number; y: number; width: number; height: number }; matchIndex?: number };
  label: string;
  /** Search ticks: the match's own key (Phase 28 R14), which survives a zoom or resize. */
  key?: string;
  /** The words alone, without the label's "Note on page 4", for the scrub card. */
  text?: string;
  /** Extent of the mark as a ratio (the current viewport); point marks omit it. */
  span?: number;
}

export type LaidOutMark = MarginMark & { y: number; count: number };

/** DOM budget for the rail, whatever the document size. */
export const MAX_MARGIN_NODES = 400;
export const DEFAULT_MARK_GAP_PX = 3;

const KIND_ORDER: Record<MarginMarkKind, number> = { section: 0, search: 1, annotation: 2, bookmark: 3, placeholder: 4, current: 5 };

/**
 * Places marks on a rail `railHeightPx` tall. Marks of the same kind (and colour) closer than `minGapPx` merge into
 * one carrying a count. If the result still has more than MAX_MARGIN_NODES nodes the gap doubles until it fits.
 * Marks come back sorted by kind (drawing order), then position.
 */
export function layoutMarginMarks(marks: readonly MarginMark[], railHeightPx: number, minGapPx = DEFAULT_MARK_GAP_PX): LaidOutMark[] {
  const height = Math.max(0, railHeightPx);
  const groups = new Map<string, MarginMark[]>();
  for (const mark of marks) {
    if (!Number.isFinite(mark.ratio)) continue;
    const key = mark.kind === 'annotation' ? `${mark.kind}:${mark.color ?? ''}` : mark.kind;
    const list = groups.get(key);
    if (list) list.push(mark);
    else groups.set(key, [mark]);
  }
  for (const list of groups.values()) list.sort((a, b) => a.ratio - b.ratio);

  const place = (gap: number) => {
    const placed: LaidOutMark[] = [];
    for (const list of groups.values()) {
      let last: LaidOutMark | undefined;
      for (const mark of list) {
        const ratio = Math.max(0, Math.min(1, mark.ratio));
        const y = ratio * height;
        // The viewport block and the (at most three) placeholders are never merged.
        if (mark.kind !== 'current' && mark.kind !== 'placeholder' && last && y - last.y < gap) {
          last.count++;
          continue;
        }
        last = { ...mark, ratio, y, count: 1 };
        placed.push(last);
      }
    }
    return placed;
  };

  let gap = Math.max(0, minGapPx);
  let placed = place(gap);
  while (placed.length > MAX_MARGIN_NODES && height > 0) {
    gap = gap > 0 ? gap * 2 : 1;
    placed = place(gap);
    if (gap > height) break;
  }
  return placed.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.y - b.y);
}

/** Cumulative vertical offsets of each page in the scrolled document, for converting page positions to ratios. */
export interface DocumentOffsets {
  /** Top of each page (index = page - 1) in layout pixels. */
  tops: readonly number[];
  heights: readonly number[];
  total: number;
}

export function documentRatio(offsets: DocumentOffsets, page: number, y = 0): number {
  const index = page - 1;
  if (!offsets.total || index < 0 || index >= offsets.tops.length) return 0;
  const clampedY = Math.max(0, Math.min(1, y));
  return Math.max(0, Math.min(1, (offsets.tops[index] + offsets.heights[index] * clampedY) / offsets.total));
}

/** Page and in-page position at a document ratio (inverse of documentRatio), by binary search. */
export function pageAtRatio(offsets: DocumentOffsets, ratio: number): { page: number; y: number } {
  const { tops, heights, total } = offsets;
  if (!tops.length) return { page: 1, y: 0 };
  const position = Math.max(0, Math.min(1, ratio)) * total;
  let low = 0;
  let high = tops.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >>> 1;
    if (tops[middle] <= position) low = middle;
    else high = middle - 1;
  }
  const height = heights[low] || 1;
  return { page: low + 1, y: Math.max(0, Math.min(1, (position - tops[low]) / height)) };
}
