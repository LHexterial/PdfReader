import { lazy, useState } from 'react';
import type { ComponentProps, ComponentType } from 'react';

/**
 * A component that loads on demand, or earlier when someone reaches for its button. `lazy` alone would still show its
 * fallback for a moment after an early load; `use` gives the loaded component, chosen when `open` turns true.
 */
export function preloadable<M extends { default: ComponentType<any> }>(load: () => Promise<M>) {
  type P = ComponentProps<M['default']>;
  let loaded: ComponentType<P> | undefined;
  const preload = () => load().then((module) => {
    loaded = module.default;
    return module;
  });
  const Lazy = lazy(preload) as unknown as ComponentType<P>;
  return {
    preload,
    use(open: boolean) {
      const [shown, setShown] = useState<{ open: boolean; Component: ComponentType<P> }>(() => ({ open, Component: loaded ?? Lazy }));
      if (shown.open === open) return shown.Component;
      const Component = open && loaded ? loaded : shown.Component;
      setShown({ open, Component });
      return Component;
    },
  };
}
