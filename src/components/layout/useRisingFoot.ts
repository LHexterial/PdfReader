import { useCallback, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { prefersReducedMotion } from '../../utils/motion';
import { DURATION, EASING } from '../../utils/motionTokens';

/**
 * A section at a panel's foot that rises when it grows and sinks when it shrinks, clipped at the panel's edge. It follows
 * the section's size, so content that arrives late goes on from wherever the section is. Only a press starts this, for as
 * long as `owner` (the document) stays the same: resizing the window or the panel just changes the size.
 * Returns what to call right before a press changes the section, with the body that closes.
 */
export function useRisingFoot(section: RefObject<HTMLElement | null>, owner: string) {
  const pressed = useRef<string>(undefined);
  const current = useRef(owner);
  const ghost = useRef<HTMLElement>(undefined);
  useLayoutEffect(() => { current.current = owner; });

  useLayoutEffect(() => {
    const node = section.current;
    if (!node?.animate || typeof ResizeObserver === 'undefined') return;
    const read = () => ({ width: node.offsetWidth, height: node.offsetHeight, window: innerHeight });
    let last = read();
    let rising: Animation | undefined;
    let above: HTMLElement | null = null;
    const settle = () => {
      ghost.current?.remove();
      ghost.current = undefined;
      above?.style.removeProperty('margin-bottom');
    };
    const observer = new ResizeObserver(() => {
      const was = last;
      last = read();
      const grown = last.height - was.height;
      if (!grown) return;
      const offset = rising?.playState === 'running' || rising?.pending ? new DOMMatrixReadOnly(getComputedStyle(node).transform).f : 0;
      rising?.cancel();
      if (!was.height || !last.height || was.width !== last.width || was.window !== last.window
        || pressed.current !== current.current || prefersReducedMotion()) return settle();
      const y = grown + offset;
      // What's above keeps its size below the rising sheet, so nothing disappears before the sheet has reached it.
      above?.style.removeProperty('margin-bottom');
      above = node.previousElementSibling as HTMLElement | null; // Another tab brings another element.
      if (y > 0) above?.style.setProperty('margin-bottom', `${-y}px`);
      const animation = node.animate([
        { transform: `translate3d(0, ${y}px, 0)`, clipPath: `inset(-24px 0 ${y}px)` },
        { transform: 'none', clipPath: 'inset(-24px 0 0px)' },
      ], { duration: DURATION[2], easing: EASING.standard });
      rising = animation;
      void animation.finished.then(settle, () => undefined);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      rising?.cancel();
      settle();
    };
  }, [section]);

  return useCallback((closing?: HTMLElement | null) => {
    pressed.current = current.current;
    ghost.current?.remove();
    ghost.current = undefined;
    const node = section.current;
    if (!closing || !node?.animate || prefersReducedMotion()) return;
    // The body closes at once. A picture of it sinks below the header.
    const { offsetTop, offsetHeight, scrollTop } = closing;
    const picture = closing.cloneNode(true) as HTMLElement;
    for (const part of [picture, ...picture.querySelectorAll('[id], [aria-live], [role]')]) {
      for (const name of ['id', 'aria-live', 'role']) part.removeAttribute(name);
    }
    picture.setAttribute('inert', '');
    picture.setAttribute('aria-hidden', 'true');
    Object.assign(picture.style, { position: 'absolute', insetInline: '0', top: `${offsetTop}px`, height: `${offsetHeight}px`, boxSizing: 'border-box' });
    picture.style.background = 'inherit';
    node.append(picture);
    picture.scrollTop = scrollTop;
    ghost.current = picture;
  }, [section]);
}
