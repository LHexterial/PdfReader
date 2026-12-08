import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { DURATION, EASING } from '../../utils/motionTokens';

/** The dot's slide, matching the arrival half of the fly-to transition. */
export const JOURNEY_TRAVEL_MS = DURATION[3];
/** How long the rail lingers, fading, after the dot arrives. */
export const JOURNEY_FADE_MS = 600;

export interface Journey {
  /** Departure and destination as document ratios (0 = top of the first page, 1 = end of the last). */
  from: number;
  to: number;
  key: number;
}

/**
 * During a long jump, a 3px rail on the pane's right edge shows a dot travelling from where the reader was to where
 * they are going, then fades — so "half the book forward" and "a few pages back" feel different. Decorative only.
 */
export function JourneyRail({ journey, height, onDone }: { journey: Journey; height: number; onDone: () => void }) {
  const dot = useRef<HTMLSpanElement>(null);
  const done = useRef(onDone);
  useLayoutEffect(() => { done.current = onDone; });
  useLayoutEffect(() => {
    const node = dot.current;
    if (!node || typeof node.animate !== 'function') return;
    const from = journey.from * height;
    const to = journey.to * height;
    const travel = node.animate(
      [{ transform: `translateY(${from.toFixed(1)}px)` }, { transform: `translateY(${to.toFixed(1)}px)` }],
      { duration: JOURNEY_TRAVEL_MS, easing: EASING.enter, fill: 'forwards' },
    );
    return () => travel.cancel();
  }, [journey, height]);
  useEffect(() => {
    const timer = window.setTimeout(() => done.current(), JOURNEY_TRAVEL_MS + JOURNEY_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [journey.key]);
  const top = Math.min(journey.from, journey.to) * height;
  const span = Math.abs(journey.to - journey.from) * height;
  return <div className="journey-rail" aria-hidden="true" style={{
    height, '--journey-fade-delay': `${JOURNEY_TRAVEL_MS}ms`, '--journey-fade': `${JOURNEY_FADE_MS}ms`,
  } as CSSProperties}>
    <span className="journey-trail" style={{ transform: `translateY(${top.toFixed(1)}px)`, height: Math.max(2, span) }} />
    <span className="journey-origin" style={{ transform: `translateY(${(journey.from * height).toFixed(1)}px)` }} />
    <span className="journey-dot" ref={dot} style={{ transform: `translateY(${(journey.to * height).toFixed(1)}px)` }} />
  </div>;
}
