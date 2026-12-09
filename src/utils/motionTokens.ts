/**
 * Mirror of src/styles/motion.css for element.animate() and timers that must match a CSS animation.
 * tests/phase15MotionTokens.test.ts checks that both files agree.
 */
import { prefersReducedMotion } from './motion';

export const DURATION = {
  1: 100,
  2: 160,
  3: 240,
  4: 360,
  pulse: 650,
  spin: 800,
  /** Page folios stay this long after scrolling stops (Phase 17 U6); a hold, not an animation, so reduced motion keeps it. */
  folioHold: 1200,
} as const;

export const STAGGER_MS = 40;

export const EASING = {
  standard: 'cubic-bezier(.2, 0, 0, 1)',
  enter: 'cubic-bezier(.05, .7, .1, 1)',
  exit: 'cubic-bezier(.3, 0, .8, .15)',
} as const;

/** Exit animations run at this fraction of their entrance duration. */
export const EXIT_FACTOR = 0.7;

export type DurationToken = keyof typeof DURATION;

/** The token's duration in milliseconds, or 0 when movement-based animation is turned off. */
export function motionDuration(token: DurationToken): number {
  return prefersReducedMotion() ? 0 : DURATION[token];
}

/** The exit counterpart of an entrance token. */
export function exitDuration(token: DurationToken): number {
  return Math.round(DURATION[token] * EXIT_FACTOR);
}
