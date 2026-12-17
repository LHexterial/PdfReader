import type { DeskScope } from '../types';

let request: { scope: DeskScope; query: string } | undefined;
let opener: (() => void) | undefined;
let stop: (() => void) | undefined;

export function openDeskSearch({ scope, query = '' }: { scope: Exclude<DeskScope, 'commands'>; query?: string }): void {
  stop?.();
  const next = { scope, query };
  request = next;
  function capture(event: KeyboardEvent) {
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
      && !event.isComposing && !event.repeat) {
      event.preventDefault();
      next.query += event.key;
    }
  }
  addEventListener('keydown', capture, true);
  stop = () => removeEventListener('keydown', capture, true);
  setTimeout(stop, 1000);
  opener?.();
}

export function registerPaletteOpener(open: () => void): () => void {
  opener = open;
  return () => { if (opener === open) opener = undefined; };
}

export function takeDeskSearchRequest(): { scope: DeskScope; query: string } | undefined {
  stop?.();
  const next = request;
  request = undefined;
  return next;
}
