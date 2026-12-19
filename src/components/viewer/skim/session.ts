import { useSyncExternalStore } from 'react';

/** Per-pass state shared by the skim layer and the chip. Runtime only. */
let noText = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** A page had no text to skim. The chip says so once per pass. */
export function markNoText() {
  if (noText) return;
  noText = true;
  notify();
}

export function resetSkimPass() {
  if (!noText) return;
  noText = false;
  notify();
}

export function useSkimNoText() {
  return useSyncExternalStore(subscribe, () => noText);
}

let region: HTMLElement | undefined;
let clear: ReturnType<typeof setTimeout> | undefined;

/**
 * Announces through a polite region that outlives the chip, so "Skim off" is heard after the chip leaves. The
 * region has no status role, so it never competes with the app's own, and it leaves the page once it has spoken.
 */
export function announce(text: string) {
  if (!region?.isConnected) {
    region = document.createElement('div');
    region.className = 'visually-hidden';
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }
  region.textContent = text;
  clearTimeout(clear);
  clear = setTimeout(() => {
    region?.remove();
    region = undefined;
  }, 5000);
}
