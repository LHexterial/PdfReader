import { useLayoutEffect, type RefObject } from 'react';

const places = new Map<string, { id: string; offset: number }>();

/** Comes back to the block that was at the top. Switching the dock's tabs replaces the pane, scroll position included. */
export function usePlace(key: string, root: RefObject<HTMLElement | null>, ready = true) {
  useLayoutEffect(() => {
    if (!ready) return;
    const rows = () => Array.from(root.current?.querySelectorAll<HTMLElement>('[data-block]') ?? []);
    const top = (row: HTMLElement) => row.getBoundingClientRect().top - row.closest('.nb-body')!.getBoundingClientRect().top;
    const place = places.get(key);
    const row = place && rows().find(el => el.dataset.block === place.id);
    let frame = 0;
    // Blocks off screen only have an estimated height until they are drawn, so the place is found again as they are.
    const settle = (left: number) => {
      const off = top(row!) - place!.offset;
      if (Math.abs(off) >= 1) row!.closest('.nb-body')!.scrollTop += off;
      if (left) frame = requestAnimationFrame(() => settle(left - 1));
    };
    if (row) settle(4);
    return () => {
      cancelAnimationFrame(frame);
      // At the very top there is a title above the first block, so there is nothing to come back to.
      const first = root.current?.querySelector('.nb-body')?.scrollTop
        ? rows().find(el => top(el) + el.offsetHeight > 0) : undefined;
      if (first) places.set(key, { id: first.dataset.block!, offset: top(first) });
      else places.delete(key);
    };
  }, [key, root, ready]);
}
