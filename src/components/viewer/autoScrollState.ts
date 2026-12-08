import { useSyncExternalStore } from 'react';

export const AUTO_SCROLL_SPEED = { min: 10, max: 240, default: 40 } as const;
const speedKey = 'lexipdf-auto-scroll-speed';

export interface AutoScrollState {
  /** The control capsule is showing (auto-scroll is on, playing or paused). */
  active: boolean;
  playing: boolean;
  /** Pixels per second. Remembered per device. */
  speed: number;
}

export function clampAutoScrollSpeed(speed: number) {
  return Number.isFinite(speed)
    ? Math.min(AUTO_SCROLL_SPEED.max, Math.max(AUTO_SCROLL_SPEED.min, Math.round(speed)))
    : AUTO_SCROLL_SPEED.default;
}

function readSpeed() {
  try {
    const stored = window.localStorage.getItem(speedKey);
    if (stored !== null) return clampAutoScrollSpeed(Number(stored));
  } catch { /* Use the default. */ }
  return AUTO_SCROLL_SPEED.default;
}

let state: AutoScrollState = { active: false, playing: false, speed: AUTO_SCROLL_SPEED.default };
let speedLoaded = false;
const listeners = new Set<() => void>();

function patch(change: Partial<AutoScrollState>) {
  const next = { ...state, ...change };
  if (next.active === state.active && next.playing === state.playing && next.speed === state.speed) return;
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeAutoScroll(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getAutoScroll() {
  if (!speedLoaded && typeof window !== 'undefined') {
    speedLoaded = true;
    state = { ...state, speed: readSpeed() };
  }
  return state;
}

export function useAutoScrollState() {
  return useSyncExternalStore(subscribeAutoScroll, getAutoScroll, getAutoScroll);
}

const getActive = () => getAutoScroll().active;
const getPlaying = () => getAutoScroll().playing;

export function useAutoScrollActive() {
  return useSyncExternalStore(subscribeAutoScroll, getActive, getActive);
}

export function useAutoScrollPlaying() {
  return useSyncExternalStore(subscribeAutoScroll, getPlaying, getPlaying);
}

export function startAutoScroll() {
  getAutoScroll();
  patch({ active: true, playing: true });
}

/** Stops and hides the control capsule. */
export function stopAutoScroll() {
  patch({ active: false, playing: false });
}

export function toggleAutoScroll() {
  if (getAutoScroll().active) stopAutoScroll();
  else startAutoScroll();
}

export function pauseAutoScroll() {
  if (state.playing) patch({ playing: false });
}

export function resumeAutoScroll() {
  if (state.active) patch({ playing: true });
}

export function toggleAutoScrollPlaying() {
  if (!state.active) return;
  patch({ playing: !state.playing });
}

export function setAutoScrollSpeed(speed: number) {
  const next = clampAutoScrollSpeed(speed);
  try {
    window.localStorage.setItem(speedKey, String(next));
  } catch { /* Remembered for this session only. */ }
  patch({ speed: next });
}

export function resetAutoScrollForTests() {
  state = { active: false, playing: false, speed: AUTO_SCROLL_SPEED.default };
  speedLoaded = false;
  for (const listener of listeners) listener();
}
