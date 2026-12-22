import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const failed = new Set<string>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify() {
  for (const listener of listeners) listener();
}

export function resetOnceHints(): void {
  for (const key of ['lexipdf:hint:cloze', 'lexipdf:hint:term-peek', 'lexipdf:hint:library', 'lexipdf:hint:desk-search', 'lexipdf:hint:marginalia', 'lexipdf:hint:skim', 'lexipdf:hint:pass']) {
    try {
      localStorage.removeItem(key);
      failed.delete(key);
    } catch { failed.add(key); }
  }
  notify();
}

export function useOnceHint(id: 'cloze' | 'term-peek' | 'library' | 'desk-search' | 'marginalia' | 'skim' | 'pass'): { show: boolean; spend(): void } {
  const key = `lexipdf:hint:${id}`;
  const show = useSyncExternalStore(subscribe, () => {
    try { return !failed.has(key) && localStorage.getItem(key) === null; }
    catch { return false; }
  }, () => false);
  return {
    show,
    spend() {
      try { localStorage.setItem(key, 'done'); }
      catch { failed.add(key); }
      notify();
    },
  };
}
