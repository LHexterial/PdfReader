import { useEffect, useEffectEvent } from 'react';
import type { RefObject } from 'react';
import { markPaneScrolling } from './scrollActivity';
import { getAutoScroll, pauseAutoScroll, stopAutoScroll, subscribeAutoScroll } from './autoScrollState';

/** A frame gap longer than this (background tab, a stall) is skipped instead of caught up with a jump. */
export const AUTO_SCROLL_MAX_FRAME_MS = 100;
/** How often the scroller checks for an open overlay that should pause it. */
const BLOCK_CHECK_MS = 250;
const PAUSE_KEYS = new Set(['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

export interface AutoScrollerOptions {
  /** Pixels per second, read every frame so speed changes apply at once. */
  getSpeed: () => number;
  paneId: string;
  /** True while something (a dialog, a popover, a preview) should hold the scroll. */
  isBlocked?: () => boolean;
  onEnd?: () => void;
  onBlocked?: () => void;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (handle: number) => void;
}

/**
 * Scrolls `element` at a steady speed. Sub-pixel distances accumulate until they make a whole pixel, so slow
 * speeds neither stall nor drift, and nothing is caught up after a long frame.
 */
export function createAutoScroller(element: HTMLElement, options: AutoScrollerOptions) {
  const requestFrame = options.requestFrame ?? ((callback: FrameRequestCallback) => requestAnimationFrame(callback));
  const cancelFrame = options.cancelFrame ?? ((handle: number) => cancelAnimationFrame(handle));
  let handle: number | undefined;
  let last: number | undefined;
  let carry = 0;
  let lastBlockCheck = -Infinity;

  function atEnd() {
    return element.scrollTop + element.clientHeight >= element.scrollHeight - 1;
  }

  function frame(now: number) {
    handle = requestFrame(frame);
    const previous = last;
    last = now;
    if (previous === undefined) return;
    const elapsed = now - previous;
    if (elapsed <= 0 || elapsed > AUTO_SCROLL_MAX_FRAME_MS) return;
    if (options.isBlocked && now - lastBlockCheck >= BLOCK_CHECK_MS) {
      lastBlockCheck = now;
      if (options.isBlocked()) {
        stop();
        options.onBlocked?.();
        return;
      }
    }
    carry += options.getSpeed() * elapsed / 1000;
    const step = Math.floor(carry);
    if (step >= 1) {
      carry -= step;
      element.scrollTop += step;
      markPaneScrolling(options.paneId, 160);
    }
    if (atEnd()) {
      stop();
      options.onEnd?.();
    }
  }

  function stop() {
    if (handle !== undefined) cancelFrame(handle);
    handle = undefined;
    last = undefined;
  }

  return {
    start() {
      if (handle !== undefined) return;
      if (atEnd()) {
        options.onEnd?.();
        return;
      }
      carry = 0;
      lastBlockCheck = -Infinity;
      handle = requestFrame(frame);
    },
    stop,
    isRunning: () => handle !== undefined,
    /** Exposed for tests. */
    frame,
  };
}

/**
 * Runs the auto-scroller on the active reading pane while `playing`. Touching, wheeling, paging with the keyboard,
 * starting a text selection, opening any overlay or hiding the page pauses it; reaching the end stops it.
 */
export function useAutoScroll(scrollElement: RefObject<HTMLElement | null>, { speed, playing, paneId, isBlocked }: {
  speed?: number;
  playing: boolean;
  paneId: string;
  isBlocked?: () => boolean;
}) {
  const readSpeed = useEffectEvent(() => speed ?? getAutoScroll().speed);
  const blocked = useEffectEvent(() => isBlocked?.() ?? false);
  useEffect(() => {
    const element = scrollElement.current;
    if (!playing || !element) return;
    const scroller = createAutoScroller(element, {
      getSpeed: readSpeed, paneId, isBlocked: blocked, onEnd: stopAutoScroll, onBlocked: pauseAutoScroll,
    });
    const pause = () => {
      scroller.stop();
      pauseAutoScroll();
    };
    // Store-driven pauses (such as reading reminders) also cancel the pending frame before React commits.
    let wasPlaying = getAutoScroll().playing;
    const unsubscribe = subscribeAutoScroll(() => {
      const playingNow = getAutoScroll().playing;
      if (playingNow === wasPlaying) return;
      wasPlaying = playingNow;
      if (playingNow) scroller.start();
      else scroller.stop();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (PAUSE_KEYS.has(event.key)) pause();
    };
    const onSelectionStart = (event: Event) => {
      if (event.target instanceof Node && element.contains(event.target)) pause();
    };
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') pause();
    };
    element.addEventListener('touchstart', pause, { passive: true });
    element.addEventListener('wheel', pause, { passive: true, capture: true });
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('selectstart', onSelectionStart, true);
    document.addEventListener('visibilitychange', onVisibility);
    scroller.start();
    return () => {
      scroller.stop();
      unsubscribe();
      element.removeEventListener('touchstart', pause);
      element.removeEventListener('wheel', pause, true);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('selectstart', onSelectionStart, true);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [playing, paneId, scrollElement]);
}
