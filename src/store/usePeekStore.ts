import { useSyncExternalStore } from 'react';
import type { DestinationTarget } from '../core/pdf/outline';
import type { AnchorRect } from '../types';

/** What a peek shows: a spot in this document, or (without rendering anything) an external URL. */
export type PeekSubject =
  | {
    kind: 'internal';
    target: DestinationTarget;
    /** Page the link or reference sits on, used to recognise same-page footnotes. */
    sourcePage: number;
    /** Text reference label such as "Figure 3" or "[12]", when the peek came from the text rather than a link. */
    label?: string;
    /** The target is a figure caption printed under its figure: the preview ends at the caption instead. */
    captionBelow?: boolean;
  }
  | { kind: 'external'; url: string };

export type PeekTrigger = 'pointer' | 'touch' | 'focus';

export interface HoverPeek {
  id: string;
  /** Pane that owns the peek (PdfViewer's pane key); each pane shows only its own cards. */
  windowId: string;
  docInstance: number;
  subject: PeekSubject;
  /** Viewport rectangle of the link or reference the card attaches to. */
  anchor: AnchorRect;
  trigger: PeekTrigger;
}

export interface PinnedPeek {
  id: string;
  windowId: string;
  docInstance: number;
  subject: Extract<PeekSubject, { kind: 'internal' }>;
  /** Viewport position of the floating window's top-left corner. */
  x: number;
  y: number;
  width: number;
  pinnedAt: number;
}

export interface PeekState {
  hover: HoverPeek | null;
  pinned: PinnedPeek[];
}

export const PEEK_HOVER_DELAY_MS = 350;
export const PEEK_LONG_PRESS_MS = 450;
export const PEEK_CLOSE_DELAY_MS = 200;
export const MAX_PINNED_PEEKS = 3;
export const PINNED_WIDTH_RANGE = { min: 240, max: 640 } as const;
export const PEEK_CARD_SIZE = { width: 360, height: 240 } as const;
/** DOM id of the hover card, referenced by the focused link's aria-describedby. */
export const peekCardDomId = (windowId: string) => `peek-card-${windowId.replace(/[^\w-]/g, '_')}`;

let state: PeekState = { hover: null, pinned: [] };
let closeTimer: ReturnType<typeof setTimeout> | undefined;
let sequence = 0;
const listeners = new Set<() => void>();

function set(next: PeekState) {
  if (next === state) return;
  state = next;
  for (const listener of listeners) listener();
}

function cancelClose() {
  clearTimeout(closeTimer);
  closeTimer = undefined;
}

export function subscribePeeks(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getPeekState = () => state;

export function usePeekState(): PeekState {
  return useSyncExternalStore(subscribePeeks, getPeekState, getPeekState);
}

function sameSubject(a: PeekSubject, b: PeekSubject) {
  if (a.kind === 'external' || b.kind === 'external') {
    return a.kind === 'external' && b.kind === 'external' && a.url === b.url;
  }
  return a.target.pageNumber === b.target.pageNumber && a.target.top === b.target.top
    && a.target.left === b.target.left && a.sourcePage === b.sourcePage && a.label === b.label
    && a.captionBelow === b.captionBelow;
}

/** Opens (or retargets) the hover card. Re-showing the same subject only keeps it open, so the card never flickers. */
export function showPeek(request: Omit<HoverPeek, 'id'>) {
  cancelClose();
  const current = state.hover;
  if (current && current.windowId === request.windowId && current.docInstance === request.docInstance
    && sameSubject(current.subject, request.subject)) {
    if (current.trigger !== request.trigger) set({ ...state, hover: { ...current, trigger: request.trigger } });
    return current.id;
  }
  const id = `peek-${++sequence}`;
  set({ ...state, hover: { ...request, id } });
  return id;
}

/** Keeps the hover card open while the pointer moves between the link and the card. */
export function keepPeek() {
  cancelClose();
}

export function schedulePeekClose(delayMs = PEEK_CLOSE_DELAY_MS) {
  if (!state.hover) return;
  cancelClose();
  closeTimer = setTimeout(() => {
    closeTimer = undefined;
    closePeek();
  }, delayMs);
}

export function closePeek(id?: string) {
  cancelClose();
  if (!state.hover || (id && state.hover.id !== id)) return;
  set({ ...state, hover: null });
}

/**
 * Turns the hover card into a floating window at the given position. Each pane keeps at most
 * MAX_PINNED_PEEKS; pinning one more replaces the pane's oldest.
 */
export function pinPeek(position: { x: number; y: number; width: number }, now = Date.now()) {
  const hover = state.hover;
  if (!hover || hover.subject.kind !== 'internal') return undefined;
  cancelClose();
  const width = clampPinnedWidth(position.width);
  const pinned: PinnedPeek = {
    id: hover.id, windowId: hover.windowId, docInstance: hover.docInstance, subject: hover.subject,
    x: position.x, y: position.y, width, pinnedAt: now,
  };
  const others = state.pinned.filter((item) => item.windowId === hover.windowId);
  let kept = state.pinned;
  if (others.length >= MAX_PINNED_PEEKS) {
    const oldest = others.reduce((first, item) => item.pinnedAt < first.pinnedAt ? item : first);
    kept = kept.filter((item) => item !== oldest);
  }
  set({ hover: null, pinned: [...kept, pinned] });
  return pinned.id;
}

let pinHandler: (() => void) | undefined;

/** The visible hover card registers how to pin itself (it knows its own on-screen position). */
export function registerPinHandler(handler: () => void) {
  pinHandler = handler;
  return () => {
    if (pinHandler === handler) pinHandler = undefined;
  };
}

/** Pins the open hover card, as its Pin button would (the P key on a focused link). */
export function pinActivePeek() {
  if (!state.hover || state.hover.subject.kind !== 'internal') return false;
  if (pinHandler) pinHandler();
  else pinPeek({ x: state.hover.anchor.left, y: state.hover.anchor.bottom + 8, width: PEEK_CARD_SIZE.width });
  return true;
}

export function clampPinnedWidth(width: number) {
  return Math.round(Math.min(PINNED_WIDTH_RANGE.max, Math.max(PINNED_WIDTH_RANGE.min, width)));
}

export function updatePinned(id: string, patch: Partial<Pick<PinnedPeek, 'x' | 'y' | 'width'>>) {
  let changed = false;
  const pinned = state.pinned.map((item) => {
    if (item.id !== id) return item;
    const next = { ...item, ...patch, ...(patch.width !== undefined && { width: clampPinnedWidth(patch.width) }) };
    changed = next.x !== item.x || next.y !== item.y || next.width !== item.width;
    return changed ? next : item;
  });
  if (changed) set({ ...state, pinned });
}

export function unpinPeek(id: string) {
  if (state.pinned.some((item) => item.id === id)) set({ ...state, pinned: state.pinned.filter((item) => item.id !== id) });
}

/** Clears every card of one pane (tab switch) or, without a pane, everywhere (document closed). */
export function clearPeeks(windowId?: string) {
  const hover = state.hover && (!windowId || state.hover.windowId === windowId) ? null : state.hover;
  const pinned = windowId ? state.pinned.filter((item) => item.windowId !== windowId) : [];
  if (hover === state.hover && pinned.length === state.pinned.length) return;
  if (!hover) cancelClose();
  set({ hover, pinned });
}

/** Drops cards that belong to a pane showing anything other than `docInstance` (its document changed). */
export function retainPeeksFor(windowId: string, docInstance: number) {
  const hover = state.hover && state.hover.windowId === windowId && state.hover.docInstance !== docInstance
    ? null : state.hover;
  const pinned = state.pinned.filter((item) => item.windowId !== windowId || item.docInstance === docInstance);
  if (hover === state.hover && pinned.length === state.pinned.length) return;
  if (!hover) cancelClose();
  set({ hover, pinned });
}

export function resetPeeksForTests() {
  cancelClose();
  pinHandler = undefined;
  sequence = 0;
  state = { hover: null, pinned: [] };
  for (const listener of listeners) listener();
}
