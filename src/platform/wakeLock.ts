/** Release the screen lock after this long without reading activity, so a dozing reader's screen can sleep. */
export const WAKE_LOCK_IDLE_MS = 10 * 60 * 1000;

interface Sentinel {
  released: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
}

type WakeLockNavigator = Navigator & {
  wakeLock?: { request(type: 'screen'): Promise<Sentinel> };
};

export interface ReadingWakeLock {
  /** Whether the reader wants the screen kept on (reader visible and the preference enabled). */
  setActive(active: boolean): void;
  /** Reports scrolling, pointer or keyboard activity, restarting the idle countdown. */
  noteActivity(): void;
  dispose(): void;
}

export function createReadingWakeLock(options: { idleMs?: number } = {}): ReadingWakeLock {
  const idleMs = options.idleMs ?? WAKE_LOCK_IDLE_MS;
  const activityThrottleMs = Math.min(1000, Math.floor(idleMs / 2));
  const api = typeof navigator === 'undefined' ? undefined : (navigator as WakeLockNavigator).wakeLock;
  let wanted = false;
  let idle = false;
  let disposed = false;
  let sentinel: Sentinel | undefined;
  let requesting: Promise<void> | undefined;
  let requestGeneration = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let lastRestart = 0;
  /** A refused request (battery saver, permissions policy) is not retried until the situation changes. */
  let refused = false;

  const shouldHold = () => wanted && !idle && !disposed && document.visibilityState === 'visible';

  function release() {
    const current = sentinel;
    sentinel = undefined;
    if (current && !current.released) void current.release().catch(() => undefined);
  }

  function resetRequestState() {
    requestGeneration++;
    requesting = undefined;
    refused = false;
  }

  function sync() {
    if (!api) return;
    if (!shouldHold()) {
      release();
      return;
    }
    if ((sentinel && !sentinel.released) || requesting || refused) return;
    const generation = requestGeneration;
    requesting = api.request('screen').then((lock) => {
      if (generation !== requestGeneration || !shouldHold()) {
        void lock.release().catch(() => undefined);
        return;
      }
      sentinel = lock;
      // The system drops the lock when the page hides; forget it so the next sync asks again.
      lock.addEventListener?.('release', () => { if (sentinel === lock) sentinel = undefined; });
    }).catch(() => {
      // Ignore stale rejections from a request started before the latest visibility or active-state change.
      if (generation === requestGeneration) refused = true;
    }).finally(() => {
      if (generation !== requestGeneration) return;
      requesting = undefined;
      // The wanted state may have changed while the request was pending.
      if (shouldHold() && !sentinel && !refused) queueMicrotask(sync);
    });
  }

  function restartIdleTimer() {
    lastRestart = Date.now();
    clearTimeout(idleTimer);
    if (!wanted) return;
    idleTimer = setTimeout(() => {
      idle = true;
      sync();
    }, idleMs);
  }

  const onVisibility = () => {
    resetRequestState();
    if (document.visibilityState === 'visible' && wanted) {
      idle = false;
      restartIdleTimer();
    }
    sync();
  };
  if (api) document.addEventListener('visibilitychange', onVisibility);

  return {
    setActive(active) {
      if (active === wanted) return;
      wanted = active;
      idle = false;
      resetRequestState();
      restartIdleTimer();
      sync();
    },
    noteActivity() {
      if (!wanted) return;
      const needsAcquire = idle || (Boolean(api) && (!sentinel || sentinel.released) && !refused && !requesting);
      // Scrolling reports frequently; restarting the countdown once a second is precise enough.
      if (!needsAcquire && Date.now() - lastRestart < activityThrottleMs) return;
      idle = false;
      restartIdleTimer();
      if (needsAcquire) sync();
    },
    dispose() {
      disposed = true;
      resetRequestState();
      clearTimeout(idleTimer);
      if (api) document.removeEventListener('visibilitychange', onVisibility);
      release();
    },
  };
}
