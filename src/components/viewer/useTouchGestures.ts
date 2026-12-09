import { useEffect, useEffectEvent } from 'react';
import type { RefObject } from 'react';
import { clampScale } from '../../core/pdf/zoom';
import type { FitMode } from '../../types';

interface Point { x: number; y: number }
export type GestureZoom = { fitMode: 'manual'; scale: number } | { fitMode: 'fit-width' };

const TAP_INTERVAL = 240;
/** Taps within this share of the reader's width on either side turn the page when tap zones are on. */
export const TAP_ZONE_RATIO = 0.22;
const TAP_DISTANCE = 16;
const INTERACTIVE = 'a, button, input, select, textarea, [role="button"], [contenteditable], .annotation-placement, .annotation-marker, .pdf-link-hotspot';

function point(touch: Touch): Point {
  return { x: touch.clientX, y: touch.clientY };
}

function distance(first: Point, second: Point) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

function midpoint(first: Point, second: Point): Point {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

function findTouch(touches: TouchList, identifier: number): Touch | undefined {
  for (let index = 0; index < touches.length; index++) {
    if (touches[index].identifier === identifier) return touches[index];
  }
}

export function pinchScale(scale: number, initialDistance: number, currentDistance: number): number {
  return clampScale(initialDistance > 0 ? scale * currentDistance / initialDistance : scale);
}

export function zoomScrollOffset(scroll: Point, contentPoint: Point, viewportPoint: Point): Point {
  return { x: scroll.x + contentPoint.x - viewportPoint.x, y: scroll.y + contentPoint.y - viewportPoint.y };
}

interface GestureOptions {
  root: RefObject<HTMLDivElement | null>;
  stack: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  scale: number;
  fitMode: FitMode;
  onZoom: (zoom: GestureZoom, from: Point, to: Point) => void;
  /** Phase 15: handles a double tap first (column view); returns false to fall back to the usual zoom. */
  onDoubleTap?: (where: Point, fallback: () => void, isLatest: () => boolean) => boolean;
  onImmersiveTap?: () => void;
  /** Called for a single tap in the left (`prev`) or right (`next`) tap zone. Omitted when tap zones are off. */
  onZoneTap?: (side: TapZoneSide) => void;
  canTap: () => boolean;
}

export type TapZoneSide = 'prev' | 'next';

/** Which edge zone a tap at `x` falls in, if any. */
export function tapZoneAt(bounds: Pick<DOMRect, 'left' | 'width'>, x: number): TapZoneSide | undefined {
  if (bounds.width <= 0) return undefined;
  const ratio = (x - bounds.left) / bounds.width;
  if (ratio < 0 || ratio > 1) return undefined;
  if (ratio <= TAP_ZONE_RATIO) return 'prev';
  if (ratio >= 1 - TAP_ZONE_RATIO) return 'next';
  return undefined;
}

function isCentralTap(node: HTMLElement, where: Point) {
  const { left, top, width, height } = node.getBoundingClientRect();
  return where.x > left + width * .15 && where.x < left + width * .85
    && where.y > top + height * .15 && where.y < top + height * .85;
}

export function useTouchGestures({
  root, stack, enabled, scale, fitMode, onZoom, onDoubleTap, onImmersiveTap, onZoneTap, canTap,
}: GestureOptions) {
  const readScale = useEffectEvent(() => scale);
  const tapAllowed = useEffectEvent(() => canTap());
  const zoom = useEffectEvent(onZoom);
  const fallbackZoom = useEffectEvent((where: Point) => {
    onZoom(fitMode === 'manual' ? { fitMode: 'fit-width' }
      : { fitMode: 'manual', scale: clampScale(scale * 1.65) }, where, where);
  });
  const doubleTap = useEffectEvent((where: Point, isLatest: () => boolean) => {
    const fallback = () => { if (isLatest() && tapAllowed()) fallbackZoom(where); };
    if (!onDoubleTap?.(where, fallback, isLatest)) fallback();
  });
  // Priority: links and annotations never start a tap; a live selection blocks it (the tap only clears it); then
  // the edge zones; then the centre toggles the immersive chrome.
  const singleTap = useEffectEvent((where: Point) => {
    const node = root.current;
    if (!tapAllowed() || !node) return;
    const side = onZoneTap ? tapZoneAt(node.getBoundingClientRect(), where.x) : undefined;
    if (side) onZoneTap!(side);
    else if (isCentralTap(node, where)) onImmersiveTap?.();
  });
  const zonesOn = useEffectEvent(() => Boolean(onZoneTap));

  useEffect(() => {
    const node = root.current;
    const stackElement = stack.current;
    if (!enabled || !node || !stackElement) return;
    const pages = stackElement;
    const reader = node;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tapStart: { where: Point; time: number } | undefined;
    let lastTap: typeof tapStart;
    let pinch: {
      firstId: number; secondId: number; scale: number; distance: number; origin: Point; center: Point; nextScale: number;
    } | undefined;
    let multitouch = false;
    let gesture = 0;

    function cancelTap() {
      clearTimeout(timer);
      lastTap = undefined;
      tapStart = undefined;
    }

    function clearPreview() {
      cancelAnimationFrame(frame);
      frame = 0;
      pages.style.removeProperty('will-change');
      pages.style.removeProperty('transform');
      pages.style.removeProperty('transform-origin');
    }

    function start(event: TouchEvent) {
      gesture++;
      const target = event.target;
      if (event.touches.length >= 2) {
        cancelTap();
        multitouch = true;
        if (event.cancelable) event.preventDefault();
        if (pinch) return;
        const first = point(event.touches[0]);
        const second = point(event.touches[1]);
        const origin = midpoint(first, second);
        const scale = readScale();
        const bounds = pages.getBoundingClientRect();
        pinch = {
          firstId: event.touches[0].identifier, secondId: event.touches[1].identifier,
          scale, distance: distance(first, second), origin, center: origin, nextScale: scale,
        };
        pages.style.transformOrigin = `${origin.x - bounds.left}px ${origin.y - bounds.top}px`;
        pages.style.willChange = 'transform';
      } else if (!multitouch && event.touches.length === 1 && target instanceof Element
        && (target.closest('.pdf-page') || (zonesOn() && reader.contains(target)))
        && !target.closest(INTERACTIVE) && tapAllowed()) {
        tapStart = { where: point(event.touches[0]), time: event.timeStamp };
      } else {
        cancelTap();
      }
    }

    function move(event: TouchEvent) {
      if (pinch && event.touches.length >= 2) {
        if (event.cancelable) event.preventDefault();
        const firstTouch = findTouch(event.touches, pinch.firstId);
        const secondTouch = findTouch(event.touches, pinch.secondId);
        if (!firstTouch || !secondTouch) return;
        const first = point(firstTouch);
        const second = point(secondTouch);
        pinch.center = midpoint(first, second);
        pinch.nextScale = pinchScale(pinch.scale, pinch.distance, distance(first, second));
        if (!frame) frame = requestAnimationFrame(() => {
          frame = 0;
          if (!pinch) return;
          const { center, origin, nextScale, scale } = pinch;
          pages.style.transform = `translate(${center.x - origin.x}px, ${center.y - origin.y}px) scale(${nextScale / scale})`;
        });
      } else if (tapStart && event.touches.length && distance(tapStart.where, point(event.touches[0])) >= TAP_DISTANCE) {
        cancelTap();
      }
    }

    function end(event: TouchEvent) {
      if (multitouch) {
        if (pinch && (!findTouch(event.touches, pinch.firstId) || !findTouch(event.touches, pinch.secondId))) {
          const { origin, center, nextScale, scale } = pinch;
          pinch = undefined;
          clearPreview();
          if (nextScale !== scale) zoom({ fitMode: 'manual', scale: nextScale }, origin, center);
        }
        if (!event.touches.length) multitouch = false;
        return;
      }
      const initial = tapStart;
      tapStart = undefined;
      if (!initial || !event.changedTouches.length || event.timeStamp - initial.time >= TAP_INTERVAL || !tapAllowed()) return;
      const where = point(event.changedTouches[0]);
      if (distance(where, initial.where) >= TAP_DISTANCE) return;
      if (lastTap && event.timeStamp - lastTap.time < TAP_INTERVAL && distance(lastTap.where, where) < TAP_DISTANCE) {
        cancelTap();
        const latest = gesture;
        doubleTap(where, () => latest === gesture);
        return;
      }
      clearTimeout(timer);
      lastTap = { where, time: event.timeStamp };
      timer = setTimeout(() => {
        lastTap = undefined;
        singleTap(where);
      }, TAP_INTERVAL);
    }

    function cancel() {
      gesture++;
      pinch = undefined;
      multitouch = false;
      clearPreview();
      cancelTap();
    }

    node.addEventListener('touchstart', start, { passive: false });
    node.addEventListener('touchmove', move, { passive: false });
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', cancel);
    return () => {
      cancel();
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', end);
      node.removeEventListener('touchcancel', cancel);
    };
  }, [enabled, root, stack]);
}
