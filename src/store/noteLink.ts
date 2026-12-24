import { useEffect, useSyncExternalStore } from 'react';
import { createExternalState } from './externalState';
import { getPass, subscribePass } from './passView';

/** Lighting waits this long, so crossing a page or a list doesn't flicker. Going dark never waits. */
export const NOTE_LINK_DELAY_MS = 80;

type Source = 'panel' | 'page' | 'margin';
interface NoteLink { id: string; from: Source }

/** Phase 30 Wave B · the note being pointed at. One for the whole app: its passage, card, margin note and tick all read it. */
const state = createExternalState<{ link?: NoteLink; readers: number }>({ readers: 0 });
let next: NoteLink | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

export const subscribeNoteLink = state.subscribe;
export const getNoteLink = () => state.getSnapshot().link;

/** Without an id nothing is pointed at from there any more. That leaves what is pointed at from elsewhere alone. */
export function pointAtNote(from: Source, id?: string, delay = NOTE_LINK_DELAY_MS): void {
  const link = getNoteLink();
  const now = next ?? link;
  if (id === undefined ? now?.from !== from : now?.id === id && now.from === from) return;
  clearTimeout(timer);
  const light = () => {
    state.patch({ link: next });
    next = undefined;
  };
  next = id === undefined ? undefined : { id, from };
  if (!next || !delay) return light();
  if (link) state.patch({ link: undefined });
  timer = setTimeout(light, delay);
}

// The second pass puts it out, wherever the pointer rests.
subscribePass(() => {
  const now = next ?? getNoteLink();
  if (now && getPass()) pointAtNote(now.from);
});

/** A deleted note goes dark, even if the pointer or the focus never left it, so Undo doesn't light it again. `notes` are all there are. */
export function useDeletedNoteDark(from: Source, notes: readonly { id: string }[]): void {
  useEffect(() => {
    const now = next ?? getNoteLink();
    if (now?.from === from && !notes.some(({ id }) => id === now.id)) pointAtNote(from);
  }, [from, notes]);
}

/** The one of these notes that is lit, if any. A change elsewhere renders nothing. */
export function useLinkedNote(notes: readonly { id: string }[]): string | undefined {
  return useSyncExternalStore(state.subscribe, () => {
    const id = getNoteLink()?.id;
    return id !== undefined && notes.some((note) => note.id === id) ? id : undefined;
  });
}

/** Shows notes beside the page, so pointing at a passage has something to light. */
export function useNoteLinkReader(showing: boolean): void {
  useEffect(() => {
    if (!showing) return;
    state.patch({ readers: state.getSnapshot().readers + 1 });
    return () => state.patch({ readers: state.getSnapshot().readers - 1 });
  }, [showing]);
}

export function useNoteLinkWanted(): boolean {
  return useSyncExternalStore(state.subscribe, () => state.getSnapshot().readers > 0);
}
