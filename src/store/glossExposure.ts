import { useSyncExternalStore } from 'react';
import { readingStatsStorage } from '../core/storage/db';
import { normalizeVocabWord } from '../core/text/normalizeVocabWord';
import { localDay, recordExposure, resetExposure } from '../core/vocab/glossExposure';
import type { GlossExposureMap } from '../core/vocab/glossExposure';

const WRITE_DELAY_MS = 1500;
const empty: GlossExposureMap = {};
let map: GlossExposureMap = empty;
let loaded = false;
let loading: Promise<void> | undefined;
let pending: Array<(value: GlossExposureMap) => GlossExposureMap> = [];
let writeTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function scheduleWrite() {
  clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = undefined;
    void readingStatsStorage.writeGlossExposure(map).catch(() => undefined);
  }, WRITE_DELAY_MS);
}

function ensureLoaded() {
  loading ??= readingStatsStorage.readGlossExposure().then((stored) => {
    loaded = true;
    const queued = pending;
    pending = [];
    // Changes made while loading are replayed on the stored counts so none of them is lost.
    const next = queued.reduce((value, change) => change(value), stored);
    map = next;
    emit();
    if (queued.length) scheduleWrite();
  }).catch(() => {
    loaded = true;
    pending = [];
  });
  return loading;
}

function apply(change: (value: GlossExposureMap) => GlossExposureMap) {
  if (!loaded) {
    pending.push(change);
    void ensureLoaded();
  }
  const next = change(map);
  if (next === map) return;
  map = next;
  emit();
  if (loaded) scheduleWrite();
}

function subscribe(listener: () => void) {
  void ensureLoaded();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const getSnapshot = () => map;

export function useGlossExposure(enabled: boolean): GlossExposureMap {
  const value = useSyncExternalStore(enabled ? subscribe : noopSubscribe, getSnapshot, getSnapshot);
  return enabled ? value : empty;
}

function noopSubscribe() {
  return () => undefined;
}

/** One exposure: the gloss for `normalized` stayed fully visible for the dwell time. Counted once per day. */
export function noteGlossSeen(normalized: string, now = new Date()) {
  const today = localDay(now);
  apply((value) => recordExposure(value, normalized, today));
}

/** Looking a word up again restores its gloss to full opacity. */
export function noteGlossLookup(text: string) {
  const normalized = normalizeVocabWord(text);
  if (!normalized) return;
  if (loaded && !(normalized in map)) return;
  apply((value) => resetExposure(value, normalized));
}

export function getGlossExposureSnapshot() {
  return map;
}

export function resetGlossExposureForTests(value: GlossExposureMap = {}) {
  clearTimeout(writeTimer);
  writeTimer = undefined;
  map = value;
  loaded = true;
  pending = [];
  loading = Promise.resolve();
  emit();
}
