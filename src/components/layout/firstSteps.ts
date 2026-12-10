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
  replay = true;
  emit();
}
