import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';

interface Geometry { lanes: number; hit: number }

/** Fill outward first. When all lanes are busy pack vertically, backing up from the folio if needed. */
export function placeTicks(items: readonly { anchorY: number }[], height: number, { lanes, hit }: Geometry) {
  const first = hit / 2;
  const last = Math.max(first, height - 48 - first);
  const ends = Array<number>(lanes).fill(first - hit);
  const points = items.map(({ anchorY }) => {
    let lane = ends.findIndex(end => end + hit <= anchorY);
    if (lane < 0) lane = ends.indexOf(Math.min(...ends));
    const y = Math.max(ends[lane] + hit, anchorY);
    ends[lane] = y;
    return { lane, y };
  });
  ends.fill(last + hit);
  for (let i = points.length - 1; i >= 0; i--) {
    const point = points[i];
    point.y = Math.max(first, Math.min(point.y, ends[point.lane] - hit));
    ends[point.lane] = point.y;
  }
  return points.map(({ lane, y }) => ({ offset: lane * hit, y }));
}

export function useTickPositions(region: RefObject<HTMLDivElement | null>, side: 'left' | 'right',
  items: readonly { anchorY: number }[], height: number, enabled: boolean) {
  const [geometry, setGeometry] = useState<Geometry>({ lanes: 1, hit: 32 });
  useLayoutEffect(() => {
    const node = region.current;
    const pane = node?.closest('.reader-scroll');
    if (!enabled || !node || !pane) return;
    const measure = () => {
      const bounds = pane.getBoundingClientRect();
      const column = node.getBoundingClientRect();
      const room = side === 'left' ? column.right - bounds.left : bounds.right - column.left;
      const hit = parseFloat(getComputedStyle(node).getPropertyValue('--hit-min')) || 32;
      // Keep the outer 16px gap and 12px rail clear, even with the map hidden.
      const lanes = Math.max(1, Math.floor((room - 28) / hit));
      setGeometry(old => old.lanes === lanes && old.hit === hit ? old : { lanes, hit });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    observer.observe(node.parentElement!);
    return () => observer.disconnect();
  }, [enabled, region, side]);
  return useMemo(() => enabled ? placeTicks(items, height, geometry) : [], [enabled, items, height, geometry]);
}
