import type { PageTextLayout } from '../../core/pdf/paragraphCache';
import { clampScale } from '../../core/pdf/zoom';
import type { FitMode } from '../../types';
import { getActiveReader } from '../../utils/readerDom';

/** Asks the active reader to fit (or leave) the column under the pointer or the reading line. */
export const FIT_COLUMN_EVENT = 'lexipdf:fit-column';

/** The menu command and Shift+W: toggles column view in the active pane. */
export function requestFitColumn() {
  getActiveReader()?.dispatchEvent(new Event(FIT_COLUMN_EVENT));
}

/**
 * Phase 15 · reading a two-column paper one column at a time: zoom to a column's width, then page down it, across
 * to the next column and on to the next page. Geometry is in fractions of the unrotated page; column view is
 * offered only on unrotated pages.
 */

export interface PageColumn {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ColumnView {
  pageNumber: number;
  column: number;
  /** The scale column view set; any other zoom ends it. */
  scale: number;
  restore: { fitMode: FitMode; scale: number };
}

/** Room left on each side of a column, as a share of its width. */
export const COLUMN_MARGIN = 0.04;
/** Pixels kept above a column's first line and below its last. */
export const COLUMN_PADDING = 12;
/** A page down moves this share of the screen, so the last lines stay as the next screen's first. */
export const PAGE_STEP = 0.9;

/**
 * The two text columns of a page, from its layout's column gutter. Undefined for single-column pages and for three
 * or more columns (several gutters side by side), which column view does not handle.
 */
export function pageColumns(layout: PageTextLayout | undefined): PageColumn[] | undefined {
  const gutters = layout?.columnGutters;
  if (!gutters?.length) return;
  // Gutter segments at different heights (around a full-width figure) are still one gutter if they line up.
  const left = Math.max(...gutters.map((gutter) => gutter.left));
  const right = Math.min(...gutters.map((gutter) => gutter.right));
  if (right <= left) return;
  const top = Math.min(...gutters.map((gutter) => gutter.top));
  const bottom = Math.max(...gutters.map((gutter) => gutter.bottom));
  const lines = (layout?.visualLines ?? []).filter(({ rect }) => rect.y + rect.height > 0.06 && rect.y < 0.94);
  const crosses = ({ rect }: typeof lines[number]) => rect.x < left && rect.x + rect.width > right;
  const above = Math.max(0.06, ...lines.filter((line) => crosses(line) && line.rect.y < top)
    .map(({ rect }) => rect.y + rect.height));
  const below = Math.min(0.94, ...lines.filter((line) => crosses(line) && line.rect.y >= bottom)
    .map(({ rect }) => rect.y));
  const body = lines.filter(({ noise, rect }) => !noise && rect.y + rect.height > above && rect.y < below);
  const box = (side: typeof lines): PageColumn | undefined => side.length ? {
    left: Math.min(...side.map(({ rect }) => rect.x)),
    right: Math.max(...side.map(({ rect }) => rect.x + rect.width)),
    top: Math.min(...side.map(({ rect }) => rect.y)),
    bottom: Math.max(...side.map(({ rect }) => rect.y + rect.height)),
  } : undefined;
  const first = box(body.filter(({ rect }) => rect.x + rect.width <= left + 0.005));
  const second = box(body.filter(({ rect }) => rect.x >= right - 0.005));
  return first && second ? [first, second] : undefined;
}

/** The column under a horizontal position on the page, if any (the gutter belongs to neither). */
export function columnAt(columns: readonly PageColumn[], x: number) {
  const index = columns.findIndex((column) => x >= column.left - 0.01 && x <= column.right + 0.01);
  return index < 0 ? undefined : index;
}

/** The scale at which a column, with its margins, fills the available width. */
export function columnScale(column: PageColumn, pageWidth: number, availableWidth: number) {
  const width = (column.right - column.left) * (1 + COLUMN_MARGIN * 2) * pageWidth;
  return width > 0 ? clampScale(availableWidth / width) : 1;
}

/** Where a column's left margin starts on the page, as a fraction of the page width. */
export function columnStart(column: PageColumn) {
  return Math.max(0, column.left - (column.right - column.left) * COLUMN_MARGIN);
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Scroll position that shows a column from its first line (`top`) or down to its last (`bottom`). */
export function columnScrollTarget(column: PageColumn, page: Box, viewHeight: number, edge: 'top' | 'bottom') {
  const left = page.left + columnStart(column) * page.width;
  const top = edge === 'top'
    ? page.top + column.top * page.height - COLUMN_PADDING
    : page.top + Math.max(column.top * page.height - COLUMN_PADDING, column.bottom * page.height - viewHeight + COLUMN_PADDING);
  return { left: Math.max(0, left), top: Math.max(0, top) };
}

/**
 * One step through a column: a new scroll top within it, or `null` when the column's end (or start, going back)
 * is already on screen and the reader moves to the next (or previous) column.
 */
export function stepWithinColumn({ scrollTop, viewHeight, columnTop, columnBottom, forward }: {
  scrollTop: number;
  viewHeight: number;
  /** The column's first and last line, in scroll coordinates. */
  columnTop: number;
  columnBottom: number;
  forward: boolean;
}): number | null {
  if (forward) {
    const end = columnBottom + COLUMN_PADDING - viewHeight;
    if (scrollTop >= end - 4) return null;
    return Math.min(scrollTop + viewHeight * PAGE_STEP, end);
  }
  const start = columnTop - COLUMN_PADDING;
  if (scrollTop <= start + 4) return null;
  return Math.max(scrollTop - viewHeight * PAGE_STEP, start);
}

/**
 * The column after (or before) `column` on `pageNumber`: the other column of the page, or the first (last) column
 * of the next (previous) page. `undefined` past the document's ends.
 */
export function neighbourColumn(pageNumber: number, column: number, columnCount: number, pageCount: number, forward: boolean) {
  if (forward) {
    if (column + 1 < columnCount) return { pageNumber, column: column + 1 };
    return pageNumber < pageCount ? { pageNumber: pageNumber + 1, column: 0 } : undefined;
  }
  if (column > 0) return { pageNumber, column: column - 1 };
  return pageNumber > 1 ? { pageNumber: pageNumber - 1, column: -1 } : undefined;
}
