import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const ROWS = ['[data-block]', '.sheet-recent li'];

/**
 * A pressed control often goes away with what it did: a deleted block, an answered proof, *Undo change*. Focus then falls
 * out of the dock, and the next Ctrl+Z would undo something on the page instead. It stays by that place when the reader
 * works with the keyboard. After a click it goes to the pane as a whole, so no caret or phone keyboard appears.
 */
export function useKeepFocus(root: RefObject<HTMLElement | null>) {
  const held = useRef<{ el: Element; rows?: string; id?: string; at: number; keys: boolean }>(undefined);
  useEffect(() => {
    const note = (e: Event) => {
      const el = e.target as Element;
      if (!root.current?.contains(el)) held.current = undefined;
      else if (e.type === 'focusin') {
        const rows = ROWS.find(selector => el.closest(selector));
        const row = rows && el.closest<HTMLElement>(rows)!;
        held.current = { el, rows, id: row ? row.dataset.block : undefined, keys: el.matches(':focus-visible'),
          at: row ? [...root.current.querySelectorAll(rows!)].indexOf(row) : -1 };
      }
    };
    document.addEventListener('focusin', note);
    document.addEventListener('pointerdown', note, true);
    return () => {
      document.removeEventListener('focusin', note);
      document.removeEventListener('pointerdown', note, true);
    };
  }, [root]);
  useLayoutEffect(() => {
    const was = held.current;
    if (!was || was.el.isConnected || document.activeElement !== document.body) return;
    const pane = root.current!;
    const rows = was.rows ? [...pane.querySelectorAll<HTMLElement>(was.rows)] : [];
    const row = rows.find(el => was.id && el.dataset.block === was.id) ?? rows[Math.min(was.at, rows.length - 1)];
    const near = row ? row.querySelector<HTMLElement>('textarea') ?? row.querySelector<HTMLElement>('button') : pane.querySelector<HTMLElement>('[data-next]');
    if (was.keys && near) near.focus();
    else pane.focus({ preventScroll: true });
  });
}
