import { useSyncExternalStore } from 'react';
import type { LampMode } from '../types';
import { READING_LINE_RATIO } from '../components/viewer/geometry';

/**
 * Session-only ambience state that must not be written to preferences: the lamp mode focus mode switched on
 * (restored on exit) and where the reader dragged the touch ruler.
 */
interface AmbienceRuntime {
  /** Overrides the stored lamp mode while focus mode is on; null when focus mode did not touch the lamp. */
  lampOverride: LampMode | null;
  /** Touch ruler position as a fraction of the pane height. */
  rulerRatio: number;
}

const lastLampKey = 'lexipdf-last-lamp-mode';
/** Inactive split panes dim by half the active lamp shade. */
export const INACTIVE_PANE_DIM_FACTOR = 0.5;
let state: AmbienceRuntime = { lampOverride: null, rulerRatio: READING_LINE_RATIO };
const listeners = new Set<() => void>();

function patch(change: Partial<AmbienceRuntime>) {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getAmbienceRuntime = () => state;

export function useAmbienceRuntime() {
  return useSyncExternalStore(subscribe, getAmbienceRuntime, getAmbienceRuntime);
}

export function effectiveLampMode(stored: LampMode, runtime = state): LampMode {
  return runtime.lampOverride ?? stored;
}

export function setLampOverride(lampOverride: LampMode | null) {
  if (lampOverride !== state.lampOverride) patch({ lampOverride });
  if (lampOverride && lampOverride !== 'off') rememberLampMode(lampOverride);
}

export function setRulerRatio(rulerRatio: number) {
  const next = Math.min(0.92, Math.max(0.08, rulerRatio));
  if (next !== state.rulerRatio) patch({ rulerRatio: next });
}

/** The mode `L` turns back on: the last one used, or following the scroll position. */
export function lastLampMode(): Exclude<LampMode, 'off'> {
  try {
    const stored = window.localStorage.getItem(lastLampKey);
    if (stored === 'follow-scroll' || stored === 'follow-pointer') return stored;
  } catch { /* Fall back to the default. */ }
  return 'follow-scroll';
}

export function rememberLampMode(mode: LampMode) {
  if (mode === 'off') return;
  try {
    window.localStorage.setItem(lastLampKey, mode);
  } catch { /* The default remains available. */ }
}

export function resetAmbienceRuntimeForTests() {
  state = { lampOverride: null, rulerRatio: READING_LINE_RATIO };
  for (const listener of listeners) listener();
}
