import { useSyncExternalStore } from 'react';
import { readingStatsStorage } from '../core/storage/db';
import { normalizeVocabWord } from '../core/text/normalizeVocabWord';
import { localDay, pruneExposureMap, recordExposure, resetExposure } from '../core/vocab/glossExposure';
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
    const base = pruneExposureMap(stored, localDay());
    // Changes made while loading are replayed on the stored counts so none of them is lost.
    const next = queued.reduce((value, change) => change(value), base);
    map = next;
    emit();
    // Nothing to persist when the queued changes were no-ops (e.g. a lookup with fading glosses off).
    if (next !== base) scheduleWrite();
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

/**
 * Looking a word up again restores its gloss to full opacity and keeps that day's sightings from fading it again.
 * While no gloss layer is tracking (fading glosses off), only words that already have counts are touched, so a
 * lookup never writes to storage for nothing.
 */
export function noteGlossLookup(text: string, now = new Date()) {
  const normalized = normalizeVocabWord(text);
  if (!normalized) return;
  const today = localDay(now);
  const tracking = listeners.size > 0;
  if (loaded && !tracking && !(normalized in map)) return;
  apply((value) => tracking || normalized in value ? resetExposure(value, normalized, today) : value);
}

export function getGlossExposureSnapshot() {
  return map;
}

/** `fresh` simulates a new session whose stored counts have not been read yet. */
export function resetGlossExposureForTests(value: GlossExposureMap = {}, { fresh = false } = {}) {
  clearTimeout(writeTimer);
  writeTimer = undefined;
  map = value;
  loaded = !fresh;
  pending = [];
  loading = fresh ? undefined : Promise.resolve();
  emit();
}
