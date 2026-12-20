import { firstIntersectingRow, type RowMetrics } from './viewerLayout';

// One sampler per pane. Require two consistent movements to enter fast mode.
export class ScrollDirection {
  private top = 0;
  private time = -Infinity;
  private previous = 0;
  private fast = 0;

  reset() {
    this.time = -Infinity;
    this.previous = this.fast = 0;
  }

  sample(top: number, time: number) {
    const dt = time - this.time;
    const delta = top - this.top;
    this.top = top;
    this.time = time;
    if (dt <= 0 || dt > 150) return this.previous = this.fast = 0;
    if (Math.abs(delta) < 2) return this.fast;
    const direction = Math.sign(delta);
    const threshold = this.fast === direction ? 3 : 6; // CSS pixels per millisecond
    this.fast = direction === this.previous && Math.abs(delta) >= threshold * dt ? direction : 0;
    this.previous = direction;
    return this.fast;
  }
}

export function forwardPages(rows: RowMetrics[], top: number, height: number, margin: number, direction: number) {
  const pages = new Set<number>();
  if (!direction) return pages;
  // Include the inner margin until IntersectionObserver has caught up.
  const start = direction > 0 ? top + height : top - 2 * margin;
  const end = direction > 0 ? start + 2 * margin : top;
  for (let i = firstIntersectingRow(rows, start); i < rows.length && rows[i].top < end; i++) {
    for (const page of rows[i].pages) {
      const y = rows[i].top + page.topOffset;
      if (y < end && y + page.height > start) pages.add(page.number);
    }
  }
  return pages;
}
