import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { peekReferenceIndex, referenceAt } from '../../core/pdf/referenceIndex';
import type { HoverPeek, PinnedPeek } from '../../store/usePeekStore';
import type { DestinationTarget } from '../../core/pdf/outline';
import type { OpenDocument } from '../../store/readerState';
import { clearPeeks, retainPeeksFor, usePeekState } from '../../store/usePeekStore';

function withReference<T extends HoverPeek | PinnedPeek>(card: T): T {
  const { subject } = card;
  if (subject.kind !== 'internal' || subject.referenceKey || subject.label) return card;
  const referenceKey = referenceAt(peekReferenceIndex(card.docInstance), subject.target);
  return referenceKey ? { ...card, subject: { ...subject, referenceKey } } : card;
}

const loadPeekCard = () => import('./PeekCard');
const PeekCards = lazy(loadPeekCard);
let preloaded: Promise<unknown> | undefined;

/** Starts fetching the preview chunk (PeekCard + peekRender) as soon as a link is hovered or pressed. */
export function preloadPeekCard() {
  preloaded ??= loadPeekCard().catch(() => { preloaded = undefined; });
}

/**
 * Mounts a pane's peek cards (hover and pinned) in a body portal. Nothing loads until the first preview:
 * the card UI and renderer are a separate chunk.
 */
export function PeekHost({ opened, windowId, paper, compact, onJump }: {
  opened: OpenDocument;
  windowId: string;
  paper: string;
  compact: boolean;
  onJump: (target: DestinationTarget) => void;
}) {
  const { hover, pinned } = usePeekState();
  const instance = opened.instance;
  useEffect(() => { retainPeeksFor(windowId, instance); }, [windowId, instance]);
  useEffect(() => () => clearPeeks(windowId), [windowId]);
  const ownHover = hover && hover.windowId === windowId && hover.docInstance === instance ? withReference(hover) : null;
  const ownPinned = pinned.filter((item) => item.windowId === windowId && item.docInstance === instance).map(withReference);
  // Once a card has been shown the host stays, so the last card can play its exit animation.
  const [engaged, setEngaged] = useState(false);
  if (!engaged && (ownHover || ownPinned.length)) setEngaged(true);
  if (!engaged || typeof document === 'undefined') return null;
  // Inside the app shell the cards inherit its theme variables; fixed positioning keeps them in the viewport.
  return createPortal(<Suspense fallback={null}>
    <PeekCards opened={opened} windowId={windowId} hover={ownHover} pinned={ownPinned} paper={paper}
      compact={compact} onJump={onJump} />
  </Suspense>, document.querySelector('.app-shell') ?? document.body);
}
