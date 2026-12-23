import { useSyncExternalStore } from 'react';
import type { MotionPreference } from '../types';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

let userPreference: MotionPreference = 'system';
const listeners = new Set<() => void>();

function systemPrefersReduced() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia(REDUCED_QUERY).matches;
}

/** True when movement-based animation should be skipped, combining the OS setting with the reader's choice. */
export function prefersReducedMotion(preference: MotionPreference = userPreference): boolean {
  if (preference === 'reduced') return true;
  if (preference === 'full') return false;
  return systemPrefersReduced();
}

type ViewTransitionHandle = {
  finished: Promise<void>;
  ready?: Promise<void>;
  skipTransition?: () => void;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void | Promise<void>) => ViewTransitionHandle;
};

let activeTransition: ViewTransitionHandle | undefined;
let activeTransitionId = 0;
let activeCleanup: (() => void) | undefined;
let activePendingUpdate: ((inTransition: boolean) => void | Promise<void>) | undefined;

/**
 * Stops an in-flight view transition and invalidates any older queued update callbacks.
 * Pass `commitPending = true` when aborting due to reduced motion or a resize so the user's chosen theme is still applied
 * (outside `flushSync` so calling from an effect never triggers a React lifecycle warning);
 * pass `commitPending = false` when a newer theme selection supersedes or cancels the pending one.
 */
export function abortActiveViewTransition(commitPending = false) {
  activeTransitionId++;
  const pending = activePendingUpdate;
  activePendingUpdate = undefined;
  const current = activeTransition;
  activeTransition = undefined;
  if (current) {
    try {
      current.skipTransition?.();
    } catch { /* Ignore browsers whose transition is already finishing. */ }
  }
  if (typeof document !== 'undefined') delete document.documentElement.dataset.viewTransition;
  const cleanup = activeCleanup;
  activeCleanup = undefined;
  try {
    if (commitPending && pending) void pending(false);
  } finally {
    cleanup?.();
  }
}

/** Called by the app shell whenever the ambience motion preference changes. */
export function setMotionPreference(preference: MotionPreference) {
  if (preference === userPreference) return;
  userPreference = preference;
  if (prefersReducedMotion()) abortActiveViewTransition(true);
  for (const listener of listeners) listener();
}

export function subscribeReducedMotion(listener: () => void): () => void {
  listeners.add(listener);
  const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCED_QUERY) : undefined;
  const onMediaChange = () => {
    if (prefersReducedMotion()) abortActiveViewTransition(true);
    listener();
  };
  media?.addEventListener?.('change', onMediaChange);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener?.('change', onMediaChange);
  };
}

const readReducedMotion = () => prefersReducedMotion();

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, readReducedMotion, readReducedMotion);
}

export function canRunViewTransition() {
  const doc = typeof document === 'undefined' ? undefined : document as ViewTransitionDocument;
  return Boolean(doc?.startViewTransition) && !prefersReducedMotion();
}

/**
 * Runs `update` inside a View Transition when the browser supports one and motion is allowed;
 * otherwise runs it immediately. `inTransition` is true only when called from `startViewTransition`
 * (where synchronous DOM commit such as `flushSync` is needed), and false on fallback/degraded commit.
 * A promise it returns holds the first frame until the new state is ready.
 */
export function runViewTransition(
  update: (inTransition: boolean) => void | Promise<void>,
  options: {
    origin?: { x: number; y: number };
    kind?: 'theme' | 'desk';
    onStart?: () => void;
    onFinished?: () => void;
  } = {},
) {
  const doc = typeof document === 'undefined' ? undefined : document as ViewTransitionDocument;
  abortActiveViewTransition(false);
  if (!doc?.startViewTransition || prefersReducedMotion()) {
    try { void update(false); } finally { options.onFinished?.(); }
    return;
  }
  const root = doc.documentElement;
  if (options.origin) {
    root.style.setProperty('--vt-x', `${Math.round(options.origin.x)}px`);
    root.style.setProperty('--vt-y', `${Math.round(options.origin.y)}px`);
  } else {
    root.style.removeProperty('--vt-x');
    root.style.removeProperty('--vt-y');
  }
  const id = ++activeTransitionId;
  const kind = options.kind ?? 'theme';
  root.dataset.viewTransition = kind;
  let stopWatchingResize: (() => void) | undefined;
  const cleanup = () => {
    stopWatchingResize?.();
    options.onFinished?.();
  };
  const finish = () => {
    if (activeTransitionId !== id) return;
    activeTransition = undefined;
    activeCleanup = undefined;
    if (activePendingUpdate === runOnce) activePendingUpdate = undefined;
    delete root.dataset.viewTransition;
    cleanup();
  };
  activeCleanup = cleanup;
  let ran = false;
  const runOnce = (inTransition: boolean) => {
    if (ran) return;
    ran = true;
    if (activePendingUpdate === runOnce) activePendingUpdate = undefined;
    return update(inTransition);
  };
  activePendingUpdate = runOnce;
  const invoke = () => {
    // Guard against stale async callbacks from an earlier skipped or superseded view transition.
    if (ran || activeTransitionId !== id) return;
    return runOnce(true);
  };
  try {
    options.onStart?.();
    if (activeTransitionId !== id) return;
    const transition = doc.startViewTransition(invoke);
    void transition.ready?.catch(() => undefined);
    void transition.finished.catch(() => undefined).finally(finish);
    if (activeTransitionId !== id) {
      transition.skipTransition?.();
      return;
    }
    activeTransition = transition;
    const view = doc.defaultView;
    if (kind === 'theme' && view) {
      const viewport = view.visualViewport;
      const onResize = () => abortActiveViewTransition(true);
      stopWatchingResize = () => {
        view.removeEventListener('resize', onResize);
        viewport?.removeEventListener('resize', onResize);
      };
      view.addEventListener('resize', onResize);
      viewport?.addEventListener('resize', onResize);
    }
  } catch {
    try {
      if (!ran && activeTransitionId === id) void runOnce(false);
    } finally {
      finish();
    }
  }
}
