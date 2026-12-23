import { useSyncExternalStore } from 'react';

type Options = { collection?: string; query?: string; panel?: 'calendar' | 'layouts'; shelf?: boolean;
  /** A document to scroll to and focus. */
  reveal?: string };
type Route = Options & { open: boolean; nonce: number };
let route: Route = { open: false, nonce: 0 };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(next: Route) {
  route = next;
  for (const listener of listeners) listener();
}

export function openLibrary(options?: Options): void {
  publish({ ...options, open: true, nonce: route.nonce + 1 });
}

export function closeLibrary(): void {
  publish({ open: false, nonce: route.nonce });
}

export const isLibraryOpen = () => route.open;

export function useLibraryRoute(): Route {
  return useSyncExternalStore(subscribe, () => route, () => route);
}
