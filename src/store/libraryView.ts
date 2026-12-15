import { useSyncExternalStore } from 'react';

type Route = { open: boolean; collection?: string; query?: string; nonce: number };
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

export function openLibrary(options?: { collection?: string; query?: string }): void {
  publish({ ...options, open: true, nonce: route.nonce + 1 });
}

export function closeLibrary(): void {
  publish({ open: false, nonce: route.nonce });
}

export function useLibraryRoute(): { open: boolean; collection?: string; query?: string; nonce: number } {
  return useSyncExternalStore(subscribe, () => route, () => route);
}
