import { useSyncExternalStore } from 'react';
import { annotationColorLabel, useI18n } from '../i18n';
import type { ColorMeanings } from '../core/phase28Contracts';
import type { AnnotationColor } from '../types';

/** Phase 28 W5 · the reader's names for the five highlight colours, live in every surface that shows a colour. */
const none: ColorMeanings = {};
// The toolbar shows colours from the start; the storage code waits until after the first paint.
const storage = () => import('../core/storage/colorMeanings');
const listeners = new Set<() => void>();
let meanings = none;
let started = false;
let writing = 0;

function set(next: ColorMeanings) {
  meanings = next;
  for (const listener of [...listeners]) listener();
}

async function start() {
  if (started) return;
  started = true;
  let changed = false;
  try {
    const { colorMeaningsStorage, subscribeColorMeanings } = await storage();
    // Saves, sync and restores announce themselves, and are newer than a first read still on its way.
    subscribeColorMeanings((record) => {
      changed = true;
      // An earlier save finishing must not undo a later one that is already on screen.
      if (writing < 2) set(record?.meanings ?? none);
    });
    const record = await colorMeaningsStorage.read();
    if (!changed && !writing && record) set(record.meanings);
  } catch { /* Without storage the colours keep their own names. */ }
}

function subscribe(listener: () => void) {
  void start();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Shows the names at once and stores them behind that. If storing fails, what is stored comes back. */
export async function saveColorMeanings(next: ColorMeanings) {
  writing++;
  set(next);
  const { colorMeaningsStorage } = await storage();
  try {
    await colorMeaningsStorage.write(next);
  } catch {
    set((await colorMeaningsStorage.read().catch(() => undefined))?.meanings ?? none);
  } finally {
    writing--;
  }
}

export function useColorMeanings(): ColorMeanings {
  return useSyncExternalStore(subscribe, () => meanings);
}

/** "Amber · Claim", or "Amber" for a colour without a meaning. */
export function useColorName() {
  const { locale, t } = useI18n();
  const names = useColorMeanings();
  return (color: AnnotationColor) => {
    const label = annotationColorLabel(locale, color);
    const meaning = names[color];
    return meaning ? t('meanings.colorWithMeaning', { color: label, meaning }) : label;
  };
}

// The palette opens Settings on the editor, which loads later and then takes the focus once.
let focusRequested = false;
export function requestMeaningsFocus() { focusRequested = true; }
export function takeMeaningsFocus() {
  const requested = focusRequested;
  focusRequested = false;
  return requested;
}
