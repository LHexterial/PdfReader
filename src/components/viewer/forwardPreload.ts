import { firstIntersectingRow, type RowMetrics } from './viewerLayout';

// One sampler per pane. Require two consistent movements to enter fast mode.
export class ScrollDirection {
  private top = 0;
  private time = -Infinity;
  private previous = 0;
  private fast = 0;
  private slowSince?: number;
  private speed = 0;
  private lastRender = 0;

  constructor(private readonly leadPx = 1600) {}

  recordRender(ms: number) {
    this.lastRender = ms;
  }

  needsPreview() {
    return this.fast !== 0 && this.lastRender * this.speed > this.leadPx;
  }

  reset() {
    this.time = -Infinity;
    this.speed = this.lastRender = 0;
    this.slowSince = undefined;
    this.previous = this.fast = 0;
  }

  sample(top: number, time: number) {
    const dt = time - this.time;
    const delta = top - this.top;
    this.top = top;
    this.time = time;
    if (dt <= 0 || dt > 150) {
      this.speed = this.lastRender = 0;
      this.slowSince = undefined;
      this.previous = this.fast = 0;
      return 0;
    }
    if (Math.abs(delta) < 2) return this.fast;
    const direction = Math.sign(delta);
    this.speed = this.speed * 0.65 + Math.abs(delta / dt) * 0.35;
    const threshold = this.fast === direction ? 3 : 6; // CSS pixels per millisecond
    // A wheel glide decelerates between ticks. Don't discard in-flight pages
    // on a single slow frame, but revoke the range immediately on reversal.
    if (this.fast === direction && Math.abs(delta) < threshold * dt) {
      this.slowSince ??= time;
      if (time - this.slowSince < 80) return this.fast;
    }
    this.slowSince = undefined;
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

// Direct scrollbar moves may each emit scrollend before the next animation
// frame. Detect consecutive large steps independently of wheel-glide sampling.
export class RapidScroll {
  private top = 0;
  private time = -Infinity;
  private velocity = 0;
  private sign = 0;
  private interval = 0;

  reset() {
    this.time = -Infinity;
    this.velocity = this.sign = this.interval = 0;
  }

  move(top: number, now: number) {
    const elapsed = now - this.time;
    const delta = top - this.top;
    const speed = elapsed > 0 && elapsed < 110 && Math.abs(delta) >= 500 ? delta / elapsed : 0;
    const threshold = this.direction(now) ? 7 : 13;
    this.sign = speed * this.velocity > 0 && Math.min(Math.abs(speed), Math.abs(this.velocity)) > threshold
      ? Math.sign(speed) : 0;
    this.top = top;
    this.time = now;
    this.velocity = speed;
    this.interval = speed ? (this.interval ? (this.interval + elapsed) / 2 : elapsed) : 0;
  }

  // Give the next scroll event at least two 60 Hz frames to arrive.
  // Slower gestures use their own smoothed cadence.
  late(now: number) {
    return now - this.time >= Math.max(34, this.interval);
  }

  // Stop favoring speculative work between gestures even if no new scroll
  // event arrives. This does not change the pane's scrollend or idle timing.
  direction(now: number) {
    return now - this.time < 55 ? this.sign : 0;
  }
}

// The fast-path horizon approximates 150 ms of movement at 23 CSS px/ms.
// Near a document boundary, use the known final viewport instead. The last
// page can take much longer to paint than an interior page.
export function projectedPages(
  rows: RowMetrics[], top: number, height: number, maxTop: number, inset: number, sign: number,
) {
  const pages = new Set<number>();
  if (!sign || !height) return pages;
  const edge = sign > 0 ? maxTop : 0;
  const target = Math.abs(edge - top) <= 8500 ? edge : top + sign * 3500;
  const start = target - inset;
  const end = start + height;
  for (let i = firstIntersectingRow(rows, start); i < rows.length && rows[i].top < end; i++) {
    const row = rows[i];
    // Limit extra canvases at small zoom without splitting a spread.
    if (pages.size + row.pages.length > 4) break;
    for (const page of row.pages) {
      const y = row.top + page.topOffset;
      if (y < end && y + page.height > start) pages.add(page.number);
    }
  }
  return pages;
}
