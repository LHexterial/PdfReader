import { lazy, useState } from 'react';
import type { ComponentProps, ComponentType } from 'react';

/**
 * A component that loads on demand, or earlier when someone reaches for its button. `lazy` alone would still show its
 * fallback for a moment after an early load; `use` gives the loaded component, chosen when `open` turns true.
 */
export function preloadable<M extends { default: ComponentType<any> }>(load: () => Promise<M>) {
  type P = ComponentProps<M['default']>;
  let loaded: ComponentType<P> | undefined;
  const preload = () => load().then((module) => ((loaded = module.default), module));
  const Lazy = lazy(preload) as unknown as ComponentType<P>;
  return {
    preload,
    use(open: boolean) {
      const [state, setState] = useState<[ComponentType<P>, boolean]>(() => [loaded ?? Lazy, open]);
      if (open && !state[1]) {
        const next = loaded ?? state[0];
        setState([next, true]);
        return next;
      }
      return state[0];
    },
  };
}
