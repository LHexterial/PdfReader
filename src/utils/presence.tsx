import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode, RefObject } from 'react';
import { prefersReducedMotion } from './motion';

/**
 * Phase 15 exit animations. An overlay that closes stays mounted, inert and marked `data-presence="closing"` until
 * its exit animation ends, then unmounts. Without the Web Animations API (or with reduced motion) it unmounts at once,
 * exactly as before.
 */

/** Safety net for an exit animation that never reports its end. */
export const PRESENCE_TIMEOUT_MS = 600;

type Phase = 'shown' | 'closing' | 'gone';

const ClosingContext = createContext(false);

/** True inside a <Presence> whose content is playing its exit animation. */
export function usePresenceClosing() {
  return useContext(ClosingContext);
}

function canAnimateExit() {
  return typeof Element !== 'undefined' && typeof Element.prototype.getAnimations === 'function' && !prefersReducedMotion();
}

/** Running animations and transitions that will end on their own (a spinner's infinite loop never does). */
function finiteAnimations(node: Element) {
  // A float or sidebar fades as a unit. A child's drawing, spinner or scroll
  // timeline must not keep an invisible surface mounted after its own exit.
  const surface = node.classList.contains('presence') ? node.firstElementChild : node;
  const whole = surface?.matches('.float-rise, .reader-sidebar');
  return node.getAnimations({ subtree: true }).filter((animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    if (whole && target && target !== surface) return false;
    const end = animation.effect?.getComputedTiming().endTime;
    return typeof end === 'number' && Number.isFinite(end) && animation.playState !== 'finished';
  });
}

/**
 * The state machine behind <Presence>, for hosts that must stay mounted themselves (a live region, for example).
 * Attach `ref` to the element whose subtree plays the exit animation.
 */
export function usePresence<E extends Element = HTMLElement>(show: boolean) {
  const [phase, setPhase] = useState<Phase>(show ? 'shown' : 'gone');
  let current = phase;
  if (show && phase !== 'shown') current = 'shown';
  else if (!show && phase === 'shown') current = canAnimateExit() ? 'closing' : 'gone';
  if (current !== phase) setPhase(current);

  const ref = useRef<E>(null);
  useEffect(() => {
    if (current !== 'closing') return;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      setPhase((value) => value === 'closing' ? 'gone' : value);
    };
    const timer = setTimeout(finish, PRESENCE_TIMEOUT_MS);
    const node = ref.current;
    const animations = node ? finiteAnimations(node) : [];
    if (!animations.length) finish();
    else void Promise.allSettled(animations.map((animation) => animation.finished)).then(finish);
    return () => {
      settled = true;
      clearTimeout(timer);
    };
  }, [current]);

  return { mounted: current !== 'gone', closing: current === 'closing', ref };
}

/**
 * Keeps the last children on screen while they play their exit animation. The wrapper uses `display: contents`,
 * so it adds no box; while closing it is inert, so the leaving overlay takes no clicks, focus or keys.
 */
export function Presence({ show, children, onExited }: { show: boolean; children: ReactNode; onExited?: () => void }) {
  const last = useRef<ReactNode>(null);
  if (show) last.current = children;
  const presence = usePresence<HTMLDivElement>(show);
  const exited = !presence.mounted && !show;
  const notify = useRef(onExited);
  notify.current = onExited;
  useEffect(() => {
    if (exited) notify.current?.();
  }, [exited]);
  if (!presence.mounted) {
    last.current = null;
    return null;
  }
  return <PresenceFrame presence={presence}>{show ? children : last.current}</PresenceFrame>;
}

/** The wrapper <Presence> renders, for hosts that drive usePresence themselves (inside a portal, for example). */
export function PresenceFrame({ presence, children }: {
  presence: { closing: boolean; ref: RefObject<HTMLDivElement | null> };
  children: ReactNode;
}) {
  return <ClosingContext.Provider value={presence.closing}>
    <div ref={presence.ref} className="presence" data-presence={presence.closing ? 'closing' : 'open'}
      inert={presence.closing || undefined}>{children}</div>
  </ClosingContext.Provider>;
}

/**
 * A keyed list whose removed items stay on screen while they play their exit animation, then drop out.
 * Items keep their order; an item that returns while still leaving simply stays.
 */
export function PresenceList<T>({ items, getKey, children }: {
  items: readonly T[];
  getKey: (item: T) => string;
  children: (item: T) => ReactNode;
}) {
  const retained = useRef(new Map<string, T>());
  const [, setExited] = useState(0);
  const live = new Set(items.map(getKey));
  for (const item of items) retained.current.set(getKey(item), item);
  return <>{[...retained.current].map(([key, item]) => <Presence key={key} show={live.has(key)} onExited={() => {
    if (retained.current.delete(key)) setExited((count) => count + 1);
  }}>{children(item)}</Presence>)}</>;
}

const modalToastLayers = new Set<HTMLDivElement>();
const modalListeners = new Set<() => void>();

function subscribeToModals(listener: () => void) {
  modalListeners.add(listener);
  return () => { modalListeners.delete(listener); };
}

function activeModalToastLayer() {
  return Array.from(modalToastLayers).at(-1);
}

export function useModalToastLayer() {
  return useSyncExternalStore(subscribeToModals, activeModalToastLayer);
}

/** Closes a native modal at the start of its exit so the browser can restore focus immediately. */
export function useModalDialog(dialog: RefObject<HTMLDialogElement | null>) {
  const closing = usePresenceClosing();
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || closing) return;
    if (!node.open) node.showModal();
    // A modal makes its siblings inert. A child popover keeps notifications interactive and clears the dialog's clip.
    const toastLayer = document.createElement('div');
    toastLayer.className = 'modal-toast-layer';
    if (typeof toastLayer.showPopover === 'function') toastLayer.popover = 'manual';
    node.append(toastLayer);
    toastLayer.showPopover?.();
    modalToastLayers.add(toastLayer);
    modalListeners.forEach((listener) => listener());
    return () => {
      toastLayer.remove();
      if (node.open) node.close();
      modalToastLayers.delete(toastLayer);
      modalListeners.forEach((listener) => listener());
    };
  }, [closing, dialog]);
}

/**
 * The first element matching `selector` that is not on its way out. Use it wherever code asks "is this overlay
 * open?", so a closing overlay never blocks a tap zone, an Escape or a pan.
 */
export function openOverlay(selector: string, root: ParentNode = document): Element | null {
  for (const element of root.querySelectorAll(selector)) {
    if (!element.closest('[data-presence="closing"]')) return element;
  }
  return null;
}
