import type { ReadingAnchor } from '../../types';

/** Position changes smaller than this (in page heights) are not worth a storage write. */
export const ANCHOR_EPSILON = 0.002;
/** Normalized reading-line offset below which a page is considered at its top margin. */
export const RESUME_MARKER_MIN_Y = 0.08;

export interface PageBoundsLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function isReadingAnchor(anchor: unknown, numPages?: number): anchor is ReadingAnchor {
  if (typeof anchor !== 'object' || anchor === null) return false;
  const { page, y } = anchor as Record<string, unknown>;
  return typeof page === 'number' && Number.isInteger(page) && page > 0 && (numPages === undefined || page <= numPages)
    && typeof y === 'number' && Number.isFinite(y) && y >= 0 && y <= 1;
}

export function anchorsClose(a: ReadingAnchor | undefined, b: ReadingAnchor | undefined): boolean {
  if (!a || !b) return false;
  return a.page === b.page && Math.abs(a.y - b.y) <= ANCHOR_EPSILON;
}

/**
 * Samples the page and normalized vertical position under the viewport's reading line directly from candidate page bounds.
 * When at the very top of page 1 (scrollTop <= 1), records `{ page: 1, y: 0 }` so a fresh open does not invent a mid-page mark.
 */
export function sampleReadingLineAnchor(
  candidates: readonly (readonly [number, PageBoundsLike])[],
  viewport: { scrollTop: number; scrollLeft: number; clientWidth: number; clientHeight: number },
  readingLineRatio: number,
  preferredPage?: number,
): ReadingAnchor | undefined {
  if (!candidates.length || viewport.clientHeight <= 0) return undefined;
  if (viewport.scrollTop <= 1 && (preferredPage === undefined || preferredPage === 1)) {
    return { page: 1, y: 0 };
  }
  const lineY = viewport.scrollTop + viewport.clientHeight * readingLineRatio;
  const centerX = viewport.scrollLeft + viewport.clientWidth / 2;

  let bestPage = 0;
  let bestBounds: PageBoundsLike | undefined;
  let bestDistY = Number.POSITIVE_INFINITY;
  let bestDistX = Number.POSITIVE_INFINITY;

  for (let i = 0; i < candidates.length; i++) {
    const [pageNumber, page] = candidates[i];
    const height = page.bottom - page.top;
    if (height <= 0) continue;
    const distY = lineY < page.top ? page.top - lineY : lineY > page.bottom ? lineY - page.bottom : 0;
    const distX = centerX < page.left ? page.left - centerX : centerX > page.right ? centerX - page.right : 0;
    if (distY < bestDistY - 0.5) {
      bestPage = pageNumber;
      bestBounds = page;
      bestDistY = distY;
      bestDistX = distX;
    } else if (Math.abs(distY - bestDistY) <= 0.5 && bestBounds) {
      // Same spread row (or equidistant gap): prefer preferredPage if in this band, else horizontally closest, else reading order.
      if (preferredPage !== undefined && pageNumber === preferredPage && bestPage !== preferredPage) {
        bestPage = pageNumber;
        bestBounds = page;
        bestDistY = distY;
        bestDistX = distX;
      } else if (preferredPage !== undefined && bestPage === preferredPage) {
        continue;
      } else if (distX < bestDistX - 0.5) {
        bestPage = pageNumber;
        bestBounds = page;
        bestDistY = distY;
        bestDistX = distX;
      }
    }
  }

  if (!bestBounds) return undefined;
  const height = bestBounds.bottom - bestBounds.top;
  const rawY = Math.max(0, Math.min(1, (lineY - bestBounds.top) / height));
  return { page: bestPage, y: Math.round(rawY * 10_000) / 10_000 };
}
