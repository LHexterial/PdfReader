import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { prefersReducedMotion, useReducedMotion } from './motion';
import { DURATION, EASING } from './motionTokens';

export function animateMotion(node: HTMLElement, frames: Keyframe[], duration: 1 | 2, easing: string = EASING.standard) {
  if (prefersReducedMotion() || !node.animate) return;
  const animation = node.animate(frames, { duration: DURATION[duration], easing });
  void animation.finished.catch(() => undefined);
  return animation;
}

// Layout offsets are independent of both scrolling and in-flight transforms on the options or their ancestors.
function position(node: HTMLElement, root: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let current: HTMLElement | null = node; current && current !== root; current = current.offsetParent as HTMLElement | null) {
    x += current.offsetLeft;
    y += current.offsetTop;
  }
  return { x, y, width: node.offsetWidth, height: node.offsetHeight };
}

const translate = (x: number, y: number) => `translate3d(${x}px, ${y}px, 0)`;

type Place = ReturnType<typeof position>;

/**
 * Positions one overlay at its selected option and FLIPs it from the previous visual position.
 * With `slides`, it fades in at a new option that this turns down, or that it can't come to from another one.
 */
export function useSlidingIndicator(
  root: RefObject<HTMLElement | null>, selector: string, selection: string | number | undefined, duration: 1 | 2 = 2,
  slides?: (from: Place, to: Place) => boolean,
) {
  const indicator = useRef<HTMLElement>(null);
  const previous = useRef<Place & { selection: typeof selection }>(undefined);
  const shown = useRef<typeof selection>(undefined);
  const movement = useRef<Animation>(undefined);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const container = root.current;
    const thumb = indicator.current;
    if (!container || !thumb) return;
    const target = container.querySelector<HTMLElement>(selector);
    const place = () => {
      const last = previous.current;
      const next = target && position(target, container);
      if (!next?.width || !next.height) {
        movement.current?.cancel();
        previous.current = undefined;
        delete thumb.dataset.ready;
        return;
      }
      const { x, y, width, height } = next;
      if (last && last.x === x && last.y === y && last.width === width && last.height === height) {
        previous.current = { ...next, selection };
        if (reduced) movement.current?.cancel();
        return;
      }
      const running = movement.current?.playState === 'running' || movement.current?.pending;
      const transform = running ? getComputedStyle(thumb).transform : 'none';
      const offset = transform && transform !== 'none' ? new DOMMatrixReadOnly(transform) : undefined;
      movement.current?.cancel();
      thumb.style.left = `${x}px`;
      thumb.style.top = `${y}px`;
      thumb.style.width = `${width}px`;
      thumb.style.height = `${height}px`;
      thumb.dataset.ready = 'true';
      previous.current = { ...next, selection };
      const from = shown.current;
      shown.current = selection;
      if (reduced) return;
      if (slides && from !== undefined && from !== selection && !(last && slides(last, next))) {
        movement.current = animateMotion(thumb, [{ opacity: 0 }, { opacity: 1 }], duration, EASING.enter);
      } else if (last && last.selection !== selection) {
        movement.current = animateMotion(thumb, [{
          transform: `${translate(last.x + (offset?.e ?? 0) - x, last.y + (offset?.f ?? 0) - y)} scaleX(${last.width * (offset?.a ?? 1) / width}) scaleY(${last.height * (offset?.d ?? 1) / height})`,
        }, { transform: 'none' }], duration);
      }
    };
    place();
    if (!target || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(place);
    observer.observe(container);
    observer.observe(target);
    return () => observer.disconnect();
  });

  useLayoutEffect(() => () => movement.current?.cancel(), []);
  return indicator;
}

/**
 * FLIPs keyed items that kept their identity across an insertion, removal or reorder. `scrolledFrom` holds how far the
 * container was scrolled sideways before the change, if that may have changed with it; it's used once.
 */
export function useFlipItems(
  root: RefObject<HTMLElement | null>, order: string, duration: 1 | 2, enter = false,
  scrolledFrom?: RefObject<number | undefined>,
) {
  const previous = useRef<Map<string, ReturnType<typeof position>>>(undefined);
  const moving = useRef(new Map<HTMLElement, Animation>());
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const container = root.current;
    const last = previous.current;
    const next = new Map<string, ReturnType<typeof position>>();
    previous.current = next;
    const scrolled = scrolledFrom?.current === undefined ? 0 : (container?.scrollLeft ?? 0) - scrolledFrom.current;
    if (scrolledFrom) scrolledFrom.current = undefined;
    const cancel = (node: HTMLElement) => moving.current.get(node)?.cancel();
    if (reduced) moving.current.forEach((animation) => animation.cancel());
    for (const node of container?.querySelectorAll<HTMLElement>('[data-flip-key]') ?? []) {
      const key = node.dataset.flipKey!;
      const rect = position(node, container!);
      next.set(key, rect);
      if ((!last && !enter) || reduced) continue;
      const before = last?.get(key);
      const x = before ? before.x - rect.x + scrolled : 0;
      const y = before ? before.y - rect.y : 0;
      if (!(x || y || (!before && enter))) continue;
      const running = moving.current.get(node);
      const style = running && (running.playState === 'running' || running.pending) ? getComputedStyle(node) : undefined;
      if (before && style && parseFloat(style.opacity) < 1) continue; // Still arriving.
      const transform = style?.transform;
      const offset = transform && transform !== 'none' ? new DOMMatrixReadOnly(transform) : undefined;
      cancel(node);
      const animation = before
        ? animateMotion(node, [{ transform: translate(x + (offset?.e ?? 0), y + (offset?.f ?? 0)) }, { transform: 'none' }], duration)
        : animateMotion(node, [{ opacity: 0, transform: 'translateY(4px) scale(.98)' }, { opacity: 1, transform: 'none' }], duration, EASING.enter);
      if (!animation) continue;
      const animations = moving.current;
      animations.set(node, animation);
      void animation.finished.catch(() => undefined).finally(() => {
        if (animations.get(node) === animation) animations.delete(node);
      });
    }
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      for (const node of container.querySelectorAll<HTMLElement>('[data-flip-key]')) {
        next.set(node.dataset.flipKey!, position(node, container));
      }
    });
    observer.observe(container);
    for (const node of container.querySelectorAll<HTMLElement>('[data-flip-key]')) observer.observe(node);
    return () => observer.disconnect();
  }, [root, order, duration, enter, scrolledFrom, reduced]);
  useLayoutEffect(() => {
    const animations = moving.current;
    return () => animations.forEach((animation) => animation.cancel());
  }, []);
}
