import { useEffect, useState } from 'react';
import type { DeskLayout } from '../../core/phase29Contracts';

export function useLayoutsMenu(enabled = true) {
  const [layouts, setLayouts] = useState<DeskLayout[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void import('../../core/commands/layouts').then(module => module.liveLayouts())
      .then(items => { if (live) setLayouts(items); })
      .catch(() => { /* Keep other commands available without local storage. */ });
    return () => { live = false; };
  }, [enabled]);
  return layouts;
}
