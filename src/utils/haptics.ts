import { isTouchDevice } from '../platform/runtime';

export type HapticKind = 'light' | 'selection' | 'success';

export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  selection: 12,
  success: [10, 60, 18],
};
/** The same kind of feedback fires at most once in this window. */
export const HAPTIC_THROTTLE_MS = 150;

let enabled = true;
const lastFired = new Map<HapticKind, number>();

/** Follows the `haptics` ambience preference. */
export function setHapticsEnabled(value: boolean) {
  enabled = value;
}

/**
 * A light vibration on touch devices that support it. iOS Safari has no Vibration API, so this quietly does nothing
 * there; the Android shell swaps in the system haptic engine. Throttled per kind.
 */
export function haptic(kind: HapticKind, fromTouch = false): void {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  // `fromTouch` vouches for a touch device when the caller already knows the input was a finger.
  if (!fromTouch && !isTouchDevice()) return;
  const at = performance.now();
  const previous = lastFired.get(kind);
  if (previous !== undefined && at - previous < HAPTIC_THROTTLE_MS) return;
  lastFired.set(kind, at);
  try {
    navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch { /* Vibration is a courtesy. */ }
}

export function resetHapticsForTests() {
  enabled = true;
  lastFired.clear();
}
