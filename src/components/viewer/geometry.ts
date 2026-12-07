export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function intersectionArea(page: Bounds, view: Bounds) {
  const width = Math.max(0, Math.min(page.right, view.right) - Math.max(page.left, view.left));
  const height = Math.max(0, Math.min(page.bottom, view.bottom) - Math.max(page.top, view.top));
  return width * height;
}

export function mostVisiblePage(
  pages: Iterable<[number, Bounds]>,
  view: Bounds,
  preferred: number,
): number | null {
  let winner = null;
  let largest = 0;
  for (const [number, page] of pages) {
    const area = intersectionArea(page, view);
    if (area > largest || (area > 0 && area === largest && number === preferred)) {
      largest = area;
      winner = number;
    }
  }
  return winner;
}

export function viewportBounds(root: HTMLElement) {
  const rect = root.getBoundingClientRect();
  return {
    left: rect.left,
    right: rect.left + root.clientWidth,
    top: rect.top,
    bottom: rect.top + root.clientHeight,
  };
}

/** Fraction of the viewport height where the eye usually rests while reading; shared by resume and focus overlays. */
export const READING_LINE_RATIO = 0.38;

/** The reading line in the scroll element's content coordinates (scrollTop plus 38% of the visible height). */
export function readingLineY(scrollEl: HTMLElement): number {
  return scrollEl.scrollTop + scrollEl.clientHeight * READING_LINE_RATIO;
}
