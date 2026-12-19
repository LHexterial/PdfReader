import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function TickCard({ tick, close, children }: { tick: HTMLElement; close(): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current!;
    const pane = tick.closest<HTMLElement>('.reader-scroll')!;
    const position = () => {
      const box = tick.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();
      card.style.width = Math.min(280, bounds.width) + 'px';
      card.style.maxHeight = bounds.height + 'px';
      const left = box.left - bounds.left > bounds.width / 2 ? box.left - 8 - card.offsetWidth : box.right + 8;
      card.style.left = Math.max(bounds.left, Math.min(left, bounds.right - card.offsetWidth)) + 'px';
      card.style.top = Math.max(bounds.top, Math.min(box.top, bounds.bottom - card.offsetHeight)) + 'px';
    };
    position();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(position) : null;
    observer?.observe(card);
    observer?.observe(pane);
    pane.addEventListener('scroll', position);
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !card.contains(target) && !tick.contains(target) && !target.closest('.margin-menu-panel')) close();
    };
    document.addEventListener('pointerdown', outside);
    if (!card.contains(document.activeElement)) card.querySelector('article')?.focus({ preventScroll: true });
    return () => {
      observer?.disconnect();
      pane.removeEventListener('scroll', position);
      document.removeEventListener('pointerdown', outside);
    };
  }, [tick, close]);
  return createPortal(<div ref={ref} className="margin-card scroll-area" onKeyDown={event => {
    if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); close(); }
  }}>{children}</div>, tick.closest('.app-shell') ?? document.body);
}
