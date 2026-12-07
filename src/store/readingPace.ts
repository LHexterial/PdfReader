import { useEffect, useSyncExternalStore } from 'react';
import { readingStatsStorage } from '../core/storage/db';
import { updatePace } from '../core/reading/pace';
import type { ReadingPace } from '../core/reading/pace';

let pace: ReadingPace | undefined;
let loaded = false;
let loading: Promise<void> | undefined;
let pendingDwells: Array<{ seconds: number; now: number }> = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function ensureLoaded() {
  loading ??= readingStatsStorage.readPace().then((stored) => {
    loaded = true;
    let merged = stored;
    const queued = pendingDwells;
    pendingDwells = [];
    for (const sample of queued) {
      merged = updatePace(merged, sample.seconds, sample.now);
    }
    if (merged && (merged !== pace)) {
      pace = merged;
      emit();
      if (queued.length) void readingStatsStorage.writePace(merged).catch(() => undefined);
    }
  }).catch(() => {
    loaded = true;
    pendingDwells = [];
  });
  return loading;
}

function subscribe(listener: () => void) {
  void ensureLoaded();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const getSnapshot = () => pace;

export function useReadingPace(): ReadingPace | undefined {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Records how long one page stayed on screen. Exported for tests and for future session tracking. */
export function recordPageDwell(seconds: number, now = Date.now()) {
  if (!loaded && loading) {
    // Wait for stored pace to load before persisting so an early sample never clobbers prior history.
    pendingDwells.push({ seconds, now });
    const preview = updatePace(pace, seconds, now);
    if (preview && preview !== pace) {
      pace = preview;
      emit();
    }
    return;
  }
  const next = updatePace(pace, seconds, now);
  if (next === pace || !next) return;
  pace = next;
  emit();
  void readingStatsStorage.writePace(next).catch(() => undefined);
}

export function resetReadingPaceForTests(value?: ReadingPace) {
  pace = value;
  loaded = value !== undefined;
  pendingDwells = [];
  loading = value ? Promise.resolve() : undefined;
  emit();
}

/**
 * Measures page dwell time for the active reader pane. Time only accrues while the page is visible,
 * so switching apps or tabs does not inflate the reader's pace.
 */
export function useReadingPaceTracker(
  documentId: string | undefined, page: number, active: boolean, paneId?: string | null,
) {
  useEffect(() => {
    if (!active || !documentId) return;
    void ensureLoaded();
    let visibleSince = document.visibilityState === 'visible' ? performance.now() : undefined;
    let accrued = 0;
    const pause = () => {
      if (visibleSince !== undefined) accrued += performance.now() - visibleSince;
      visibleSince = undefined;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') visibleSince ??= performance.now();
      else pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      pause();
      recordPageDwell(accrued / 1000);
    };
  }, [documentId, page, paneId, active]);
}
