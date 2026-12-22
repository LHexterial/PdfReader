import { useEffect, useState } from 'react';
import type { DeskLayout } from '../../core/phase29Contracts';
import { openLibrary } from '../../store/libraryView';

const load = () => import('../../core/layouts/deskLayouts');

/** The saved layouts in the reader's order, followed while mounted. `undefined` until they are read. */
export function useSavedLayouts(enabled = true) {
  const [layouts, setLayouts] = useState<DeskLayout[]>();
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const read = () => void load().then(module => module.liveLayouts())
      .then(items => { if (live) setLayouts(items); })
      .catch(() => { /* Keep other commands available without local storage. */ });
    read();
    window.addEventListener('lexipdf:layouts-changed', read);
    return () => { live = false; window.removeEventListener('lexipdf:layouts-changed', read); };
  }, [enabled]);
  return layouts;
}

const none: DeskLayout[] = [];
export function useLayoutsMenu(enabled = true) {
  return useSavedLayouts(enabled) ?? none;
}

/** *All layouts…* and *Manage layouts…*: the float lives in the Library. */
export function openLayoutsFloat() {
  openLibrary({ panel: 'layouts' });
  window.dispatchEvent(new CustomEvent('lexipdf:open-desk'));
}
