import type { MarginGutter, MarginMode, NotesReserve } from '../../core/phase24Contracts';
import type { PageGeometry } from '../../core/pdf/document';
import { pageRowLength, rotateDimensions } from '../../core/pdf/zoom';
import type { ViewMode } from '../../types';
import type { Bounds } from './geometry';

export interface PageMetrics {
  number: number;
  width: number;
  height: number;
  leftOffset: number;
  topOffset: number;
}

export interface RowMetrics {
  top: number;
  bottom: number;
  height: number;
  width: number;
  pages: PageMetrics[];
}

export interface PageRowEntry {
  geometry: PageGeometry;
  number: number;
}

export interface BasePageLayout {
  rowTopBase: number[];
  byPage: Array<{
    rowIndex: number;
    colIndex: number;
    baseWidth: number;
    baseHeight: number;
    baseLeftOffset: number;
    rowBaseWidth: number;
    rowGapCount: number;
  }>;
  maxSingleWidth: number;
  maxDoubleWidth: number;
}

export interface ViewerMetrics {
  rowMetrics: RowMetrics[];
  byPage: Array<{ row: RowMetrics; page: PageMetrics }>;
  minWidth: number;
}

export function pageBounds(row: RowMetrics, page: PageMetrics, width: number, topInset: number): Bounds {
  const left = (width - row.width) / 2 + page.leftOffset;
  const top = topInset + row.top + page.topOffset;
  return { left, right: left + page.width, top, bottom: top + page.height };
}

export function firstIntersectingRow(rows: RowMetrics[], top: number) {
  let start = 0;
  let end = rows.length;
  while (start < end) {
    const middle = (start + end) >>> 1;
    if (rows[middle].bottom <= top) start = middle + 1;
    else end = middle;
  }
  return start;
}

export function buildPageRows(pages: readonly PageGeometry[], viewMode: ViewMode, coverPage: boolean): PageRowEntry[][] {
  const numberedPages = pages.map((geometry, offset) => ({ geometry, number: offset + 1 }));
  const rows: PageRowEntry[][] = [];
  for (let start = 0; start < numberedPages.length;) {
    const end = start + pageRowLength(start, numberedPages.length, viewMode, coverPage);
    rows.push(numberedPages.slice(start, end));
    start = end;
  }
  return rows;
}

export function buildBaseLayout(rows: PageRowEntry[][], rotation: number): BasePageLayout {
  const rowTopBase: number[] = [];
  const byPage: BasePageLayout['byPage'] = [];
  let cumHeight = 0;
  let maxSingleWidth = 0;
  let maxDoubleWidth = 0;
  rows.forEach((row, rowIndex) => {
    rowTopBase[rowIndex] = cumHeight;
    let leftBase = 0;
    let heightBase = 0;
    row.forEach(({ geometry, number }, colIndex) => {
      const rotated = rotateDimensions(geometry, rotation);
      byPage[number - 1] = {
        rowIndex, colIndex,
        baseWidth: rotated.width, baseHeight: rotated.height,
        baseLeftOffset: leftBase,
        rowBaseWidth: 0, rowGapCount: row.length - 1,
      };
      leftBase += rotated.width;
      heightBase = Math.max(heightBase, rotated.height);
    });
    for (const { number } of row) byPage[number - 1].rowBaseWidth = leftBase;
    if (row.length > 1) maxDoubleWidth = Math.max(maxDoubleWidth, leftBase);
    else maxSingleWidth = Math.max(maxSingleWidth, leftBase);
    cumHeight += heightBase;
  });
  return { rowTopBase, byPage, maxSingleWidth, maxDoubleWidth };
}

export function computePageBoxAtScale(
  baseLayout: BasePageLayout,
  pageNumber: number,
  targetScale: number,
  clientWidth: number,
  topInset: number,
  pageGap: number,
  stageInset: number,
) {
  const info = baseLayout.byPage[pageNumber - 1];
  if (!info) return null;
  const maxContentW = Math.max(
    baseLayout.maxSingleWidth * targetScale,
    baseLayout.maxDoubleWidth > 0 ? baseLayout.maxDoubleWidth * targetScale + pageGap : 0,
  ) + stageInset * 2;
  const contentW = Math.max(clientWidth, maxContentW);
  const rowW = info.rowBaseWidth * targetScale + info.rowGapCount * pageGap;
  const width = info.baseWidth * targetScale;
  const height = info.baseHeight * targetScale;
  const left = (contentW - rowW) / 2 + info.baseLeftOffset * targetScale + info.colIndex * pageGap;
  const top = topInset + stageInset + baseLayout.rowTopBase[info.rowIndex] * targetScale + info.rowIndex * pageGap;
  return { left, top, width, height, contentW };
}

export function computeViewerMetrics(
  rows: PageRowEntry[][], scale: number, rotation: number, stageInset: number, pageGap: number,
): ViewerMetrics {
  let top = stageInset;
  let width = 0;
  const byPage: ViewerMetrics['byPage'] = [];
  const rowMetrics = rows.map((row) => {
    let left = 0;
    let height = 0;
    const pages = row.map(({ geometry, number }) => {
      const rotated = rotateDimensions(geometry, rotation);
      // Rows center the spread horizontally and align both pages at the top.
      const page = { number, width: rotated.width * scale, height: rotated.height * scale, leftOffset: left, topOffset: 0 };
      left += page.width + pageGap;
      height = Math.max(height, page.height);
      return page;
    });
    const metric = { top, bottom: top + height, height, width: left - pageGap, pages };
    width = Math.max(width, metric.width);
    top = metric.bottom + pageGap;
    for (const page of pages) byPage[page.number - 1] = { row: metric, page };
    return metric;
  });
  return { rowMetrics, byPage, minWidth: width + stageInset * 2 };
}

// Two 16px gaps plus the map and its clearance. Horizontal panning has no stable desk edge.
const marginInsets = (map: boolean) => 32 + (map ? 12 : 0);

export const marginGutter: MarginGutter = ({ paneWidth, contentWidth, rowWidth, marginMap }) =>
  contentWidth > paneWidth ? 0 : (paneWidth - rowWidth) / 2 - marginInsets(marginMap);

export const marginMode: MarginMode = (gutter, preference) => {
  if (preference === 'off' || gutter < 24) return { mode: 'none', width: 0 };
  if (preference === 'ticks' || gutter < 176) return { mode: 'ticks', width: 24 };
  return { mode: 'notes', width: Math.min(gutter, 280) };
};

export const notesReserve: NotesReserve = map => 240 + marginInsets(map);
