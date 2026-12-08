import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { subscribeScrollActivity } from '../components/viewer/scrollActivity';
import { WARMTH_TICK_MS, warmthAt } from '../core/ambience/warmth';
import { createReadingWakeLock } from '../platform/wakeLock';
import type { ReaderPreferences } from '../types';
import { clearPendingVocabBump } from '../utils/flyTo';
import { setHapticsEnabled } from '../utils/haptics';
import { prefersReducedMotion, setMotionPreference, subscribeReducedMotion } from '../utils/motion';
import { effectiveLampMode, useAmbienceRuntime } from './ambienceRuntime';
import { resolveAmbience } from './readerState';

export function useAmbienceEffects({ shell, preferences, readerOpen }: {
  shell: RefObject<HTMLDivElement | null>;
  preferences: ReaderPreferences;
  readerOpen: boolean;
}) {
  const ambience = resolveAmbience(preferences);
  const { motion, delights, keepAwake, warmth, lamp, haptics } = ambience;
  const ambienceRuntime = useAmbienceRuntime();
  const lampMode = effectiveLampMode(lamp.mode, ambienceRuntime);
  const { schedule: warmthSchedule, strength: warmthStrength, startMinutes, endMinutes } = warmth;
  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    if (warmthSchedule === 'off') {
      node.style.removeProperty('--paper-warmth');
      node.style.removeProperty('--warmth-transition');
      return;
    }
    const settings = { schedule: warmthSchedule, strength: warmthStrength, startMinutes, endMinutes };
    const apply = () => node.style.setProperty('--paper-warmth', warmthAt(new Date(), settings).toFixed(3));
    let settle: number | undefined;
    // A settings change, or coming back after sleep, shows at once; minute ticks glide over a full minute.
    const applyNow = () => {
      node.style.setProperty('--warmth-transition', '600ms');
      apply();
      window.clearTimeout(settle);
      settle = window.setTimeout(() => node.style.setProperty('--warmth-transition', `${WARMTH_TICK_MS}ms`), 700);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') applyNow();
    };
    applyNow();
    const tick = window.setInterval(apply, WARMTH_TICK_MS);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(settle);
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [warmthSchedule, warmthStrength, startMinutes, endMinutes]);
  useEffect(() => {
    setMotionPreference(motion);
    const root = document.documentElement;
    const apply = () => { root.dataset.motion = prefersReducedMotion() ? 'reduced' : 'full'; };
    apply();
    return subscribeReducedMotion(apply);
  }, [motion]);
  useEffect(() => {
    setHapticsEnabled(haptics);
  }, [haptics]);
  useEffect(() => {
    document.documentElement.dataset.delights = delights ? 'on' : 'off';
    if (!delights) clearPendingVocabBump();
  }, [delights]);
  const wakeLock = useRef<ReturnType<typeof createReadingWakeLock>>(null);
  useEffect(() => {
    const lock = createReadingWakeLock();
    wakeLock.current = lock;
    const noteActivity = () => lock.noteActivity();
    const unsubscribe = subscribeScrollActivity(noteActivity);
    window.addEventListener('pointerdown', noteActivity, { passive: true });
    window.addEventListener('keydown', noteActivity, { passive: true });
    window.addEventListener('wheel', noteActivity, { passive: true });
    window.addEventListener('scroll', noteActivity, { passive: true, capture: true });
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', noteActivity);
      window.removeEventListener('keydown', noteActivity);
      window.removeEventListener('wheel', noteActivity);
      window.removeEventListener('scroll', noteActivity, true);
      lock.dispose();
      wakeLock.current = null;
    };
  }, []);
  useEffect(() => {
    wakeLock.current?.setActive(readerOpen && keepAwake);
  }, [readerOpen, keepAwake]);

  return { ambience, lampMode };
}
