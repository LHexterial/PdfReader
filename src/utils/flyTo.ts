import { prefersReducedMotion } from './motion';
import { DURATION, EASING } from './motionTokens';

/** Duration of the flight, matching the --dur-4 token. */
export const FLY_DURATION_MS = DURATION[4];
const BEZIER_STEPS = 12;
const TARGET_SELECTOR = '#inspector-tab-vocab, [data-vocab-target]';

let pendingVocabBump = false;

function isShown(element: Element) {
  const box = element.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return false;
  if (box.bottom < 0 || box.right < 0 || box.top > window.innerHeight || box.left > window.innerWidth) return false;
  return !element.closest('[hidden], [inert], [aria-hidden="true"]');
}

/** The vocabulary entry point the reader can currently see: the inspector tab or the mobile bottom-bar button. */
export function findVocabTarget(root: ParentNode = document): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>(TARGET_SELECTOR)).find(isShown);
}

function findBumpElement(target: Element): Element {
  return target.querySelector('.vocab-count-badge') ?? target;
}

export function isDelightsEnabled(): boolean {
  return typeof document === 'undefined' || document.documentElement.dataset.delights !== 'off';
}

/** Gives the count badge (or target entry point) a small bump so the reader sees where the word went. */
export function bumpTarget(target: Element) {
  if (!isDelightsEnabled() || prefersReducedMotion() || typeof target.animate !== 'function') return;
  target.animate([
    { transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' },
  ], { duration: DURATION[3], easing: EASING.enter });
}

export function clearPendingVocabBump() {
  pendingVocabBump = false;
}

/** Consumes a deferred bump once a previously hidden vocabulary entry point becomes visible again. */
export function consumePendingVocabBump(target?: Element | null): boolean {
  if (!pendingVocabBump) return false;
  if (!isDelightsEnabled() || prefersReducedMotion()) {
    pendingVocabBump = false;
    return false;
  }
  const resolved = target ?? findVocabTarget();
  if (!resolved || !isShown(resolved)) return false;
  pendingVocabBump = false;
  bumpTarget(findBumpElement(resolved));
  return true;
}

export function hasPendingVocabBump(): boolean {
  return pendingVocabBump;
}

export function resetVocabFlyStateForTests() {
  pendingVocabBump = false;
}

function buildQuadraticArcKeyframes(dx: number, dy: number, lift: number): Keyframe[] {
  const cx = dx / 2;
  const cy = Math.min(0, dy) - lift;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= BEZIER_STEPS; i++) {
    const t = i / BEZIER_STEPS;
    const inv = 1 - t;
    const x = 2 * inv * t * cx + t * t * dx;
    const y = 2 * inv * t * cy + t * t * dy;
    const scale = 1 - 0.65 * t * t;
    const opacity = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
    frames.push({
      transform: `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px)) scale(${scale.toFixed(3)})`,
      opacity: Number(opacity.toFixed(3)),
      offset: t,
    });
  }
  return frames;
}

/**
 * Flies a small word chip from `from` to the visible vocabulary entry point along a quadratic Bezier arc,
 * then bumps its count badge. If no entry point is visible, queues a single bump for when it reappears;
 * when delights are off or motion is reduced, skips both flight and bounce.
 */
export async function flyToVocab(from: DOMRect, label: string): Promise<void> {
  if (!isDelightsEnabled() || prefersReducedMotion()) {
    pendingVocabBump = false;
    return;
  }
  const target = findVocabTarget();
  if (!target) {
    pendingVocabBump = true;
    return;
  }
  pendingVocabBump = false;
  const host = target.closest('.app-shell') ?? document.querySelector('.app-shell') ?? document.body;
  if (typeof host.animate !== 'function') {
    bumpTarget(findBumpElement(target));
    return;
  }
  const end = target.getBoundingClientRect();
  const chip = document.createElement('span');
  chip.className = 'vocab-fly-chip';
  chip.textContent = label;
  chip.setAttribute('aria-hidden', 'true');
  host.append(chip);
  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const dx = end.left + end.width / 2 - startX;
  const dy = end.top + end.height / 2 - startY;
  const lift = Math.min(120, Math.max(40, Math.hypot(dx, dy) * 0.25));
  chip.style.left = `${startX}px`;
  chip.style.top = `${startY}px`;
  try {
    const flight = chip.animate(
      buildQuadraticArcKeyframes(dx, dy, lift),
      { duration: FLY_DURATION_MS, easing: EASING.enter },
    );
    await flight.finished;
  } catch { /* An interrupted flight still ends with the bump. */ } finally {
    chip.remove();
  }
  if (isDelightsEnabled() && !prefersReducedMotion()) bumpTarget(findBumpElement(target));
}
