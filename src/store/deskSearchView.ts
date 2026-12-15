import type { DeskScope } from '../types';

let request: { scope: DeskScope; query: string } | undefined;
let opener: (() => void) | undefined;

export function openDeskSearch(options: { scope: Exclude<DeskScope, 'commands'>; query?: string }): void {
  request = { scope: options.scope, query: options.query ?? '' };
  opener?.();
}

export function registerPaletteOpener(open: () => void): () => void {
  opener = open;
  return () => { if (opener === open) opener = undefined; };
}

export function takeDeskSearchRequest(): { scope: DeskScope; query: string } | undefined {
  const next = request;
  request = undefined;
  return next;
}
