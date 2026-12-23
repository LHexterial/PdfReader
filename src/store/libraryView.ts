import { useSyncExternalStore } from 'react';
import type { LibraryState } from './useLibrary';
import type { DeskResult } from '../types';
import { libraryConnectionFilter } from './libraryConnectionFilter';

type Options = { collection?: string; query?: string; panel?: 'calendar' | 'layouts'; shelf?: boolean;
  /** A document to scroll to and focus. */
  reveal?: string };
/** The Library as it was when the reader left it for a document. */
export interface LibraryPlace extends LibraryState {
  matches: ReadonlyMap<string, DeskResult>;
  ids: readonly string[];
  active?: string;
  /** How far below the top of the scroll area the active card's row began. */
  top?: number;
}
type Route = Options & { open: boolean; nonce: number; place?: LibraryPlace };
let route: Route = { open: false, nonce: 0 };
let left: LibraryPlace | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(next: Route) {
  route = next;
  for (const listener of listeners) listener();
}

/** Without options, the Library comes back as the reader left it for a document. */
export function openLibrary(options?: Options): void {
  const place = options ? undefined : left;
  // The filter belongs to the place: going anywhere else in the Library starts without it.
  if (!place) libraryConnectionFilter.clear();
  left = undefined;
  publish({ ...options, ...(place && { place }), open: true, nonce: route.nonce + 1 });
}

/** Leaving for a document passes the place to come back to. Leaving for the desk forgets it. */
export function closeLibrary(place?: LibraryPlace): void {
  left = place;
  publish({ open: false, nonce: route.nonce });
}

export const isLibraryOpen = () => route.open;

export function useLibraryRoute(): Route {
  return useSyncExternalStore(subscribe, () => route, () => route);
}
