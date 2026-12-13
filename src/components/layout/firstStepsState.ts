import { resetOnceHints } from '../../store/onceHints';

/**
 * First steps (the welcome-desk onboarding): shown once to a new reader, then never again unless asked for from the
 * command palette. The flag lives in localStorage beside the other UI flags; the backup format does not carry it.
 */
export const FIRST_STEPS_KEY = 'lexipdf:first-steps';

const listeners = new Set<() => void>();
let replay = false;
/** Fallback when storage is unavailable: the steps then show once per session instead of on every desk visit. */
let finishedThisSession = false;

function finished() {
  try {
    return window.localStorage.getItem(FIRST_STEPS_KEY) === 'done';
  } catch {
    return finishedThisSession;
  }
}

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeFirstSteps(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** `auto`: a first visit that hasn't finished the steps. `replay`: asked for again from the palette. */
export function getFirstSteps(): 'auto' | 'replay' | 'done' {
  return replay ? 'replay' : finished() ? 'done' : 'auto';
}

export function finishFirstSteps() {
  replay = false;
  finishedThisSession = true;
  try {
    window.localStorage.setItem(FIRST_STEPS_KEY, 'done');
  } catch {
    // The session flag still hides the steps until the next start.
  }
  emit();
}

export function replayFirstSteps() {
  resetOnceHints();
  replay = true;
  try {
    window.localStorage.removeItem(SELECTION_HINT_KEY);
  } catch {
    // Nothing stored, nothing to reset.
  }
  selectionHintSeen = false;
  emit();
}

/**
 * Phase 20 · O4: the one contextual hint. The first selection popover says that 1–5 highlight; once that popover
 * closes the hint is spent. Replaying First steps brings it back too.
 */
export const SELECTION_HINT_KEY = 'lexipdf:selection-hint';
let selectionHintSeen = false;

export function selectionHintPending() {
  if (selectionHintSeen) return false;
  try {
    return window.localStorage.getItem(SELECTION_HINT_KEY) !== 'done';
  } catch {
    return true;
  }
}

export function spendSelectionHint() {
  selectionHintSeen = true;
  try {
    window.localStorage.setItem(SELECTION_HINT_KEY, 'done');
  } catch {
    // The session flag still keeps it from coming back until the next start.
  }
}
