import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { getNoteLink, pointAtNote, subscribeNoteLink, useDeletedNoteDark, useNoteLinkReader } from '../../store/noteLink';
import { getPass } from '../../store/passView';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';

const cardOf = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>('.note-card') : null;
const noteOf = (target: EventTarget | null) => cardOf(target)?.dataset.row?.slice('note:'.length);

/**
 * Pointing at a card in Notes, or moving the keyboard to it, lights its passage; pointing at the passage lights the card.
 * Nothing scrolls either way. Works on the cards from outside: a list of hundreds never renders for it.
 */
export function CardLink({ root }: { root: RefObject<HTMLElement | null> }) {
  const annotations = useAnnotationActions();
  useNoteLinkReader(true);
  useDeletedNoteDark('panel', useAnnotationStore().annotations);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let focused: string | undefined;
    // A deleted card may take the focus with it without a word.
    const held = () => focused !== undefined && noteOf(document.activeElement) === focused ? focused : undefined;
    const over = (event: PointerEvent) => {
      const still = event.pointerType === 'touch' || event.buttons || getPass()
        || annotations.getSnapshot().activeTool !== 'select' || window.getSelection()?.isCollapsed === false;
      pointAtNote('panel', still ? undefined : noteOf(event.target) ?? held());
    };
    const leave = () => pointAtNote('panel', held());
    const down = () => pointAtNote('panel');
    const focus = ({ target }: FocusEvent) => {
      if (getPass() || !(target as Element).matches(':focus-visible')) return;
      focused = noteOf(target);
      pointAtNote('panel', focused);
    };
    const blur = ({ target, relatedTarget }: FocusEvent) => {
      if (focused === undefined || cardOf(target)?.contains(relatedTarget as Node | null)) return;
      focused = undefined;
      pointAtNote('panel');
    };
    node.addEventListener('pointerover', over);
    node.addEventListener('pointerleave', leave);
    node.addEventListener('pointerdown', down);
    node.addEventListener('focusin', focus);
    node.addEventListener('focusout', blur);
    return () => {
      node.removeEventListener('pointerover', over);
      node.removeEventListener('pointerleave', leave);
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('focusin', focus);
      node.removeEventListener('focusout', blur);
      pointAtNote('panel');
    };
  }, [root, annotations]);

  const link = useSyncExternalStore(subscribeNoteLink, getNoteLink);
  const lit = link?.from === 'panel' ? undefined : link?.id;
  useLayoutEffect(() => {
    const card = lit !== undefined && Array.from(root.current?.querySelectorAll<HTMLElement>('.note-card') ?? []).find((node) => noteOf(node) === lit);
    if (!card) return;
    card.dataset.linked = 'true';
    return () => { delete card.dataset.linked; };
  }, [root, lit]);
  return null;
}
