import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useBookmarkActions } from '../../store/useBookmarkStore';
import type { BookmarkToggleEvent } from '../../store/useBookmarkStore';
import type { BookmarkRecord } from '../../types';
import { DURATION } from '../../utils/motionTokens';

/** Match the ribbon's drop and lift-away animations in ambience.css (--dur-4 and --dur-3). */
const RIBBON_DROP_MS = DURATION[4];
const RIBBON_LEAVE_MS = DURATION[3];

type RibbonState = 'resting' | 'dropping' | 'leaving';

/** Ensures only one corner-ribbon popover can remain open across all mounted pages. */
let closeActiveRibbonPopover: (() => void) | null = null;

/**
 * A fabric ribbon over the page corner while the page is bookmarked. Explicit add/remove actions animate the ribbon;
 * loaded, synced, or undone bookmarks appear at rest. Clicking or activating the ribbon opens rename/delete actions.
 */
export const BookmarkRibbon = memo(function BookmarkRibbon({ documentId, pageNumber }: {
  documentId: string;
  pageNumber: number;
}) {
  const { t } = useI18n();
  const bookmarks = useBookmarkActions();

  const getPageSnapshot = useMemo(() => {
    let previous: {
      bookmark?: BookmarkRecord;
      matchingEvent?: BookmarkToggleEvent;
      ensureFrom?: string;
    } | undefined;
    return () => {
      const snapshot = bookmarks.getSnapshot();
      const docBookmarks = snapshot.bookmarksByDoc[documentId]
        ?? (snapshot.documentId === documentId && snapshot.ready ? snapshot.bookmarks : undefined);
      const bookmark = docBookmarks?.find((mark) => mark.pageNumber === pageNumber);
      const matchingEvent = snapshot.lastEvent?.documentId === documentId && snapshot.lastEvent.pageNumber === pageNumber
        ? snapshot.lastEvent : undefined;
      const ensureFrom = snapshot.documentId !== documentId && !Object.hasOwn(snapshot.bookmarksByDoc, documentId)
        ? snapshot.documentId : undefined;
      if (!previous || previous.bookmark !== bookmark || previous.matchingEvent !== matchingEvent
        || previous.ensureFrom !== ensureFrom) {
        previous = { bookmark, matchingEvent, ensureFrom };
      }
      return previous;
    };
  }, [bookmarks, documentId, pageNumber]);
  const { bookmark, matchingEvent, ensureFrom } = useSyncExternalStore(bookmarks.subscribe, getPageSnapshot, getPageSnapshot);

  useEffect(() => {
    // Only lazy-load inactive split-pane documents once the bookmark store has opened a document.
    if (ensureFrom) bookmarks.ensureDocument(documentId);
  }, [bookmarks, documentId, ensureFrom]);

  const handledSequence = useRef(matchingEvent?.sequence ?? 0);
  const [ribbon, setRibbon] = useState<RibbonState | null>(bookmark ? 'resting' : null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const seq = matchingEvent?.sequence ?? 0;
    const isFreshEvent = seq > 0 && seq !== handledSequence.current;
    if (isFreshEvent) handledSequence.current = seq;

    if (bookmark) {
      if (isFreshEvent && matchingEvent?.kind === 'added') setRibbon('dropping');
      else setRibbon((current) => current === 'dropping' ? current : 'resting');
    } else if (isFreshEvent && matchingEvent?.kind === 'removed') {
      setOpen(false);
      setRibbon('leaving');
    } else {
      setOpen(false);
      setRibbon((current) => current === 'leaving' ? current : null);
    }
  }, [bookmark, matchingEvent]);

  useEffect(() => {
    // Timers rather than animationend: with reduced motion the animation never runs, so the event never fires.
    if (ribbon === 'dropping') {
      const timer = window.setTimeout(() => setRibbon((current) => current === 'dropping' ? 'resting' : current), RIBBON_DROP_MS);
      return () => window.clearTimeout(timer);
    }
    if (ribbon !== 'leaving') return;
    const timer = window.setTimeout(() => setRibbon((current) => current === 'leaving' ? null : current), RIBBON_LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [ribbon]);

  useLayoutEffect(() => {
    const trigger = buttonRef.current;
    const panel = popoverRef.current;
    if (!open || !trigger || !panel) return;
    const closeSelf = () => setOpen(false);
    if (closeActiveRibbonPopover && closeActiveRibbonPopover !== closeSelf) closeActiveRibbonPopover();
    closeActiveRibbonPopover = closeSelf;

    const position = () => {
      const viewport = window.visualViewport;
      const originX = viewport?.offsetLeft ?? 0;
      const originY = viewport?.offsetTop ?? 0;
      const viewW = viewport?.width ?? window.innerWidth;
      const viewH = viewport?.height ?? window.innerHeight;
      const box = trigger.getBoundingClientRect();
      const inset = Math.min(8, Math.floor(viewW / 16));
      const maxWidth = Math.max(0, viewW - inset * 2);
      const maxHeight = Math.max(0, viewH - inset * 2);
      panel.style.maxWidth = `${maxWidth}px`;
      panel.style.maxHeight = `${maxHeight}px`;
      panel.style.width = `${Math.min(220, maxWidth)}px`;
      const panelRect = panel.getBoundingClientRect();
      const width = Math.min(panelRect.width || Math.min(220, maxWidth), maxWidth);
      const height = Math.min(panelRect.height || 92, maxHeight);
      const minX = originX + inset;
      const maxX = Math.max(minX, originX + viewW - width - inset);
      const minY = originY + inset;
      const maxY = Math.max(minY, originY + viewH - height - inset);
      const below = box.bottom + 6;
      const above = box.top - height - 6;
      const top = below + height <= originY + viewH - inset || above < minY
        ? Math.max(minY, Math.min(below, maxY))
        : Math.max(minY, above);
      const left = Math.max(minX, Math.min(box.right - width, maxX));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
    };
    position();
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (panel.contains(target) || trigger.contains(target))) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        trigger.focus({ preventScroll: true });
      }
    };
    const scroller = trigger.closest('.reader-scroll');
    const viewport = window.visualViewport;
    window.addEventListener('resize', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    scroller?.addEventListener('scroll', position, { passive: true });
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      if (closeActiveRibbonPopover === closeSelf) closeActiveRibbonPopover = null;
      window.removeEventListener('resize', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      scroller?.removeEventListener('scroll', position);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  if (!ribbon) return null;

  if (!bookmark) {
    return <div className="bookmark-ribbon" data-state={ribbon} aria-hidden="true" />;
  }

  const toggleMenu = () => {
    if (!open) setDraft(bookmark.title);
    setOpen((value) => !value);
  };

  const submitRename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (trimmed && trimmed !== bookmark.title) void bookmarks.rename(bookmark, trimmed);
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  const portalHost = buttonRef.current?.closest('.app-shell') ?? document.body;

  return <>
    <button
      ref={buttonRef}
      type="button"
      className="bookmark-ribbon"
      data-state={ribbon}
      aria-label={t('bookmarks.ribbonAria', { page: pageNumber })}
      aria-description={bookmark.title}
      aria-expanded={open}
      data-tip={bookmark.title}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        toggleMenu();
      }}
    />
    {open && createPortal(
      <div
        ref={popoverRef}
        className="bookmark-ribbon-popover scroll-area"
        role="group"
        aria-label={t('bookmarks.ribbonAria', { page: pageNumber })}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <form className="bookmark-ribbon-form" onSubmit={submitRename}>
          <input
            ref={inputRef}
            type="text"
            value={draft}
            aria-label={t('bookmarks.rename')}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="bookmark-ribbon-actions">
            <button type="submit" className="button primary">{t('app.save')}</button>
            <button
              type="button"
              className="button secondary"
              aria-label={t('bookmarks.delete')}
              onClick={() => {
                setOpen(false);
                void bookmarks.remove(bookmark);
              }}
            >
              <Trash2 aria-hidden="true" />
              {t('bookmarks.delete')}
            </button>
          </div>
        </form>
      </div>,
      portalHost,
    )}
  </>;
});
