import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FocusEvent, KeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { extractPageLinks, linkTargetRect } from '../../core/pdf/links';
import type { PdfPageLink } from '../../core/pdf/links';
import pageRenderCache from '../../core/pdf/pageRenderCache';
import { useI18n } from '../../i18n';
import { resolveAmbience } from '../../store/readerState';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import {
  closePeek, getPeekState, keepPeek, PEEK_HOVER_DELAY_MS, PEEK_LONG_PRESS_MS, peekCardDomId, pinActivePeek,
  schedulePeekClose, showPeek,
} from '../../store/usePeekStore';
import type { PeekSubject, PeekTrigger } from '../../store/usePeekStore';
import { useOptionalReaderSelector, useReaderActions } from '../../store/useReaderStore';
import { rectStyle } from './overlayPosition';
import { preloadPeekCard } from './PeekHost';

/** Finger travel that turns a press into a scroll and cancels the long-press preview. */
const LONG_PRESS_SLOP_PX = 8;

function subjectFor(link: PdfPageLink, pageNumber: number): PeekSubject {
  return link.kind === 'internal'
    ? { kind: 'internal', target: link.target ?? { pageNumber: link.pageNumber }, sourcePage: pageNumber }
    : { kind: 'external', url: link.url };
}

/** Keyboard focus only: a click also focuses the hotspot, and must not open a second, focus-driven preview. */
function focusVisible(element: Element) {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
}

function anchorOf(element: Element) {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
  return { left, top, right, bottom, width, height };
}

export const LinkLayer = memo(function LinkLayer({
  doc,
  docInstance,
  pageNumber,
  rotation,
  windowId,
}: {
  doc: PDFDocumentProxy;
  docInstance?: number;
  pageNumber: number;
  rotation: number;
  /** Pane key that owns previews opened from this page. */
  windowId?: string;
}) {
  const { t } = useI18n();
  const { goToPage } = useReaderActions();
  const { subscribe, getSnapshot } = useAnnotationActions();
  const activeTool = useSyncExternalStore(subscribe, () => getSnapshot().activeTool);
  const peekEnabled = useOptionalReaderSelector((store) => Boolean(store?.state.preferences
    && resolveAmbience(store.state.preferences).peek.enabled));
  const [links, setLinks] = useState<PdfPageLink[]>([]);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number; pointerId?: number }>(undefined);
  /** Set when a long press opened a preview, so the release does not also follow the link. */
  const suppressClick = useRef(false);

  useEffect(() => {
    const cached = docInstance === undefined ? undefined : pageRenderCache.getLinks(docInstance, pageNumber);
    if (cached) {
      setLinks(cached);
      return;
    }
    let live = true;
    async function loadLinks() {
      const page = await doc.getPage(pageNumber);
      if (!live) return;
      const result = await extractPageLinks(doc, page);
      if (!live) return;
      if (docInstance !== undefined) pageRenderCache.setLinks(docInstance, pageNumber, result);
      setLinks(result);
    }
    void loadLinks().catch(() => {
      if (live) setLinks([]);
    });
    return () => { live = false; };
  }, [doc, docInstance, pageNumber]);

  useEffect(() => () => clearTimeout(pending.current?.timer), []);

  if (!links.length) return null;
  const interactive = activeTool === 'select';
  const canPeek = peekEnabled && interactive && windowId !== undefined && docInstance !== undefined;

  function cancelPending() {
    clearTimeout(pending.current?.timer);
    pending.current = undefined;
  }

  function open(link: PdfPageLink, element: Element, trigger: PeekTrigger) {
    if (!canPeek || !element.isConnected) return;
    showPeek({ windowId: windowId!, docInstance: docInstance!, subject: subjectFor(link, pageNumber), anchor: anchorOf(element), trigger });
    if (trigger === 'focus') element.setAttribute('aria-describedby', peekCardDomId(windowId!));
  }

  function isOpenFor(link: PdfPageLink) {
    const hover = getPeekState().hover;
    if (!hover || hover.windowId !== windowId) return false;
    const subject = subjectFor(link, pageNumber);
    return subject.kind === 'external'
      ? hover.subject.kind === 'external' && hover.subject.url === subject.url
      : hover.subject.kind === 'internal' && hover.subject.target.pageNumber === subject.target.pageNumber
        && hover.subject.target.top === subject.target.top;
  }

  const handlers = (link: PdfPageLink) => canPeek ? {
    onPointerEnter(event: ReactPointerEvent<HTMLElement>) {
      if (event.pointerType === 'touch') return;
      const element = event.currentTarget;
      if (isOpenFor(link)) {
        keepPeek();
        return;
      }
      preloadPeekCard();
      cancelPending();
      pending.current = { timer: setTimeout(() => open(link, element, 'pointer'), PEEK_HOVER_DELAY_MS), x: 0, y: 0 };
    },
    onPointerLeave(event: ReactPointerEvent<HTMLElement>) {
      if (event.pointerType === 'touch') return;
      cancelPending();
      if (getPeekState().hover?.trigger === 'pointer') schedulePeekClose();
    },
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      suppressClick.current = false;
      if (event.pointerType !== 'touch') return;
      const element = event.currentTarget;
      preloadPeekCard();
      cancelPending();
      pending.current = {
        x: event.clientX, y: event.clientY, pointerId: event.pointerId,
        timer: setTimeout(() => {
          pending.current = undefined;
          suppressClick.current = true;
          open(link, element, 'touch');
          navigator.vibrate?.(10);
        }, PEEK_LONG_PRESS_MS),
      };
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>) {
      const press = pending.current;
      if (event.pointerType !== 'touch' || press?.pointerId !== event.pointerId) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP_PX) cancelPending();
    },
    onPointerUp(event: ReactPointerEvent<HTMLElement>) {
      if (event.pointerType === 'touch') cancelPending();
    },
    onPointerCancel: cancelPending,
    onContextMenu(event: ReactMouseEvent<HTMLElement>) {
      // The long press belongs to the preview, not the browser's link menu or word selection.
      if (suppressClick.current || pending.current?.pointerId !== undefined) event.preventDefault();
    },
    onFocus(event: FocusEvent<HTMLElement>) {
      const element = event.currentTarget;
      if (!focusVisible(element)) return;
      cancelPending();
      preloadPeekCard();
      pending.current = { timer: setTimeout(() => open(link, element, 'focus'), PEEK_HOVER_DELAY_MS), x: 0, y: 0 };
    },
    onBlur(event: FocusEvent<HTMLElement>) {
      cancelPending();
      event.currentTarget.removeAttribute('aria-describedby');
      if (getPeekState().hover?.trigger === 'focus') schedulePeekClose();
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.key === 'Escape' && getPeekState().hover) {
        event.preventDefault();
        event.stopPropagation();
        cancelPending();
        closePeek();
      } else if ((event.key === 'p' || event.key === 'P') && !event.ctrlKey && !event.metaKey && !event.altKey
        && isOpenFor(link)) {
        event.preventDefault();
        pinActivePeek();
      }
    },
  } : {};

  function follow(event: ReactMouseEvent<HTMLElement>, link: PdfPageLink) {
    if (suppressClick.current) {
      suppressClick.current = false;
      event.preventDefault();
      return false;
    }
    cancelPending();
    if (canPeek) closePeek();
    if (link.kind === 'internal') goToPage(link.pageNumber, linkTargetRect(link.target));
    return true;
  }

  return (
    <div className="link-layer" data-interactive={interactive}>
      {links.map((link) => {
        const box = denormalizeRect(link.rect, rotation);
        if (link.kind === 'internal') {
          const label = t('link.jumpToPage', { page: link.pageNumber });
          return (
            <button
              key={link.id}
              type="button"
              className="pdf-link-hotspot"
              style={rectStyle(box)}
              title={canPeek ? undefined : label}
              aria-label={label}
              tabIndex={interactive ? undefined : -1}
              {...handlers(link)}
              onClick={(event) => { follow(event, link); }}
            />
          );
        }
        const label = t('link.openExternal', { url: link.url });
        return (
          <a
            key={link.id}
            className="pdf-link-hotspot"
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            style={rectStyle(box)}
            title={canPeek ? undefined : label}
            aria-label={label}
            tabIndex={interactive ? undefined : -1}
            {...handlers(link)}
            onClick={(event) => { follow(event, link); }}
          />
        );
      })}
    </div>
  );
});
