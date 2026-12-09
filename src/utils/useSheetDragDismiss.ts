import { useEffectEvent, useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { prefersReducedMotion } from './motion';

export function useSheetDragDismiss(
  ref: RefObject<HTMLElement | null>, enabled: boolean, onDismiss: () => void,
) {
  const dismiss = useEffectEvent(onDismiss);

  useLayoutEffect(() => {
    const sheet = ref.current;
    if (!enabled || !sheet) return;
    const scrollArea = sheet.querySelector(':scope > .float-scroll') ?? sheet;

    let dismissed = false;
    sheet.style.removeProperty('transform');
    let drag: { x: number; y: number; startTime: number; distance: number } | undefined;
    const reset = () => {
      drag = undefined;
      delete sheet.dataset.dragging;
      sheet.style.removeProperty('transform');
    };
    const start = (event: TouchEvent) => {
      if (dismissed) return;
      if (drag) reset();
      if (event.touches.length !== 1
        || (event.target instanceof Element && event.target.closest('textarea, input, select'))) return;
      const { clientX: x, clientY: y } = event.touches[0];
      if (scrollArea.scrollTop > 0 && y - sheet.getBoundingClientRect().top >= 44) return;
      drag = { x, y, startTime: event.timeStamp, distance: 0 };
    };
    const move = (event: TouchEvent) => {
      if (!drag) return;
      if (event.touches.length !== 1) {
        reset();
        return;
      }
      const { clientX, clientY } = event.touches[0];
      const deltaX = clientX - drag.x;
      const deltaY = clientY - drag.y;
      if (deltaX === 0 && deltaY === 0 && drag.distance === 0) return;
      if (deltaY <= Math.abs(deltaX)) {
        reset();
        return;
      }
      if (event.cancelable) event.preventDefault();
      drag.distance = deltaY;
      sheet.dataset.dragging = 'true';
      sheet.style.transform = `translateY(${deltaY}px)`;
    };
    const end = (event: TouchEvent) => {
      if (!drag) return;
      const { distance, startTime } = drag;
      const velocity = distance / Math.max(1, event.timeStamp - startTime);
      if (event.touches.length === 0 && (distance >= 72 || (distance >= 36 && velocity >= 0.45))) {
        dismissed = typeof sheet.getAnimations === 'function' && !prefersReducedMotion();
        if (dismissed) {
          drag = undefined;
          delete sheet.dataset.dragging;
        } else reset();
        dismiss();
      } else reset();
    };

    sheet.addEventListener('touchstart', start, { passive: true });
    sheet.addEventListener('touchmove', move, { passive: false });
    sheet.addEventListener('touchend', end, { passive: true });
    sheet.addEventListener('touchcancel', reset, { passive: true });
    return () => {
      sheet.removeEventListener('touchstart', start);
      sheet.removeEventListener('touchmove', move);
      sheet.removeEventListener('touchend', end);
      sheet.removeEventListener('touchcancel', reset);
      if (!dismissed) reset();
    };
  }, [ref, enabled]);
}
