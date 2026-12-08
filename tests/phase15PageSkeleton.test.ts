import { describe, expect, it } from 'vitest';
import { genericSkeleton, layoutSkeleton } from '../src/components/viewer/PageSkeleton';

const line = (y: number, height: number, noise = false) => ({ rect: { x: 0.1, y, width: 0.8, height }, noise });

describe('Phase 15 page skeleton', () => {
  it('draws thin centred bars over real text lines and skips noise', () => {
    const bars = layoutSkeleton([line(0.1, 0.03), line(0.2, 0.012), line(0.22, 0.012), line(0.95, 0.01, true)]);
    expect(bars).toHaveLength(3);
    expect(bars[0].heading).toBe(true);
    expect(bars[1].heading).toBe(false);
    expect(bars[1].x).toBe(0.1);
    expect(bars[1].width).toBe(0.8);
    expect(bars[1].height).toBeCloseTo(0.012 * 0.36);
    // Centred on the line.
    expect(bars[1].y + bars[1].height / 2).toBeCloseTo(0.2 + 0.006);
  });

  it('caps very dense pages', () => {
    const lines = Array.from({ length: 200 }, (_, index) => line(index / 200, 0.004));
    expect(layoutSkeleton(lines)).toHaveLength(90);
  });

  it('lays out one or two generic columns inside the page margins', () => {
    const single = genericSkeleton(1);
    const double = genericSkeleton(2);
    expect(single[0].heading).toBe(true);
    expect(new Set(single.slice(1).map(({ x }) => x)).size).toBe(1);
    expect(new Set(double.slice(1).map(({ x }) => x)).size).toBe(2);
    for (const bar of [...single, ...double]) {
      expect(bar.x).toBeGreaterThanOrEqual(0.1);
      expect(bar.x + bar.width).toBeLessThanOrEqual(0.9);
      expect(bar.y + bar.height).toBeLessThan(0.92);
    }
  });
});
