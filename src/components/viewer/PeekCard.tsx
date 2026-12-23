import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { ArrowUpRight, ExternalLink, Pin, X } from 'lucide-react';
import type { DestinationTarget } from '../../core/pdf/outline';
import { flattenSections, sectionAt } from '../../core/pdf/outlineSections';
import { displayTarget, peekCrop, renderPeek } from '../../core/pdf/peekRender';
import type { PeekCrop } from '../../core/pdf/peekRender';
import { isCancelled } from '../../core/pdf/render';
import { rotateDimensions } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import {
  clampPinnedWidth, closePeek, getPeekState, keepPeek, PEEK_CARD_SIZE, peekCardDomId, pinPeek,
  schedulePeekClose, unpinPeek, updatePinned,
} from '../../store/usePeekStore';
import type { HoverPeek, PeekSubject, PinnedPeek } from '../../store/usePeekStore';
import type { AnchorRect } from '../../types';
import { usePresenceClosing, PresenceList } from '../../utils/presence';
import { DeskRow } from './DeskRow';
import { TornPage } from './TornPage';
import '../layout/PopoverTail.css';
import './peek.css';

const TermPeek = lazy(() => import('./TermPeek'));
const TERM_PEEK_WIDTH = 280;
const HEADER_HEIGHT = 40;
const HINT_HEIGHT = 28;
const VIEWPORT_MARGIN = 8;
const ANCHOR_GAP = 8;
/** Narrow viewports get a bottom sheet instead of a floating card. */
const NARROW_VIEWPORT = 600;
const PINNED_BODY_RATIO = 0.66;

type InternalSubject = Extract<PeekSubject, { kind: 'internal' }>;
type TermSubject = Extract<PeekSubject, { kind: 'term' }>;

/** Places the card below the link when it fits, otherwise above, always inside the viewport. */
export function placeHoverCard(anchor: AnchorRect, card: { width: number; height: number }, viewport: { width: number; height: number }) {
  const width = Math.min(card.width, viewport.width - VIEWPORT_MARGIN * 2);
  const height = Math.min(card.height, viewport.height - VIEWPORT_MARGIN * 2);
  const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left + anchor.width / 2 - width / 2, viewport.width - VIEWPORT_MARGIN - width));
  const below = anchor.bottom + ANCHOR_GAP;
  const above = anchor.top - ANCHOR_GAP - height;
  const placement = below + height <= viewport.height - VIEWPORT_MARGIN || above < VIEWPORT_MARGIN ? 'below' : 'above';
  const top = placement === 'below'
    ? Math.min(below, viewport.height - VIEWPORT_MARGIN - height)
    : above;
  return { left, top: Math.max(VIEWPORT_MARGIN, top), width, placement };
}

function hoverPosition(anchor: AnchorRect, place: ReturnType<typeof placeHoverCard>): CSSProperties {
  return {
    left: place.left, top: place.top, width: place.width,
    '--popover-tail-x': `${anchor.left + anchor.width / 2 - place.left}px`,
  } as CSSProperties;
}

/** R10 · Shift + Enter opens the paper on the desk row, Alt + Enter opens it beside. Without the row they do nothing here. */
function pressDeskKey(card: Element | null, event: Pick<globalThis.KeyboardEvent, 'key' | 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey'
  | 'preventDefault' | 'stopPropagation'>) {
  if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey === event.shiftKey) return false;
  const button = card?.querySelector<HTMLButtonElement>(`.desk-row [aria-keyshortcuts="${event.altKey ? 'Alt' : 'Shift'}+Enter"]`);
  if (!button) return false;
  event.preventDefault();
  event.stopPropagation();
  button.click();
  return true;
}

function viewportSize() {
  return { width: window.innerWidth || 1024, height: window.innerHeight || 768 };
}

const LedgerRow = lazy(() => import('./LedgerRow'));
const FollowTick = lazy(() => import('./FollowTick'));

function usePeekCanvas(opened: OpenDocument, crop: PeekCrop | null, cssWidth: number) {
  const [result, setResult] = useState<{ key: string; canvas?: HTMLCanvasElement; failed?: boolean }>();
  const key = crop ? `${opened.instance}:${crop.pageNumber}:${crop.top.toFixed(4)}:${crop.height.toFixed(4)}:${cssWidth}` : '';
  const suppress = Boolean(opened.docMeta.pdfAnnotationsSuppressed);
  useEffect(() => {
    if (!crop || cssWidth <= 0) return;
    const controller = new AbortController();
    renderPeek(opened.pdfDoc, crop, cssWidth, controller.signal, {
      docInstance: opened.instance, suppressMarkupAnnotations: suppress,
    }).then((canvas) => {
      if (!controller.signal.aborted) setResult({ key, canvas });
    }, (error: unknown) => {
      if (!controller.signal.aborted && !isCancelled(error)) setResult({ key, failed: true });
    });
    return () => controller.abort();
    // `key` captures every input of the crop.
  }, [key, opened.pdfDoc, suppress]);
  return result?.key === key ? result : undefined;
}

function PeekPreview({ opened, crop, cssWidth, height, contentHeight, scrollTo, label }: {
  opened: OpenDocument;
  crop: PeekCrop;
  /** Width the page band is rendered at. */
  cssWidth: number;
  /** Visible height of the preview body. */
  height: number;
  /** For pinned whole-page previews: the page's displayed height, so the body scrolls through it. */
  contentHeight?: number;
  /** For pinned previews: the fraction of the page to scroll to once drawn. */
  scrollTo?: number;
  label: string;
}) {
  const { t } = useI18n();
  const body = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const rendered = usePeekCanvas(opened, crop, cssWidth);
  const canvas = rendered?.canvas;
  useLayoutEffect(() => {
    const node = holder.current;
    if (!node || !canvas) return;
    canvas.className = 'peek-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    node.replaceChildren(canvas);
    return () => { if (canvas.parentNode === node) canvas.remove(); };
  }, [canvas]);
  const scrolled = useRef(false);
  useLayoutEffect(() => {
    const node = body.current;
    if (!node || scrollTo === undefined || contentHeight === undefined || scrolled.current) return;
    scrolled.current = true;
    node.scrollTop = Math.max(0, scrollTo * contentHeight);
  }, [scrollTo, contentHeight]);
  return <div className="peek-body scroll-area" ref={body} style={{ height }} data-scrolls={contentHeight !== undefined || undefined}
    role="img" aria-label={label} aria-busy={!rendered || undefined}>
    {rendered?.failed ? <p className="peek-failed">
      <TornPage compact />
      {t('peek.failed')}
    </p> : <div className="peek-page" ref={holder} style={contentHeight !== undefined ? { height: contentHeight } : undefined}>
      {!rendered && <div className="peek-skeleton" />}
    </div>}
  </div>;
}

function useSection(opened: OpenDocument, page: number) {
  const sections = useMemo(() => flattenSections(opened.outline, opened.pages.length, 2),
    [opened.outline, opened.pages.length]);
  return sectionAt(sections, page)?.title;
}

/** Page band geometry for an internal subject at a given card width. */
function useCropFor(opened: OpenDocument, subject: InternalSubject, cssWidth: number, bodyHeight: number, wholePage = false) {
  const geometry = opened.pages[subject.target.pageNumber - 1];
  const { width, height } = geometry ? rotateDimensions(geometry, 0) : { width: 8.5, height: 11 };
  const pageRatio = width > 0 ? height / width : 11 / 8.5;
  const target = geometry ? displayTarget(subject.target, geometry.rotation) : subject.target;
  return useMemo(() => {
    const crop = wholePage
      ? { pageNumber: target.pageNumber, top: 0, height: 1 }
      : peekCrop(target, cssWidth / bodyHeight, { pageRatio, sourcePage: subject.sourcePage, captionBelow: subject.captionBelow });
    return { crop, pageRatio, target, height: Math.round(cssWidth * crop.height * pageRatio) };
  }, [target.pageNumber, target.top, target.left, cssWidth, bodyHeight, pageRatio, subject.sourcePage, subject.captionBelow, wholePage]);
}

function HoverCard({ hover, opened, windowId, paper, compact, onJump }: {
  hover: HoverPeek;
  opened: OpenDocument;
  windowId: string;
  paper: string;
  compact: boolean;
  onJump: (target: DestinationTarget) => void;
}) {
  const closing = usePresenceClosing();
  const card = useRef<HTMLDivElement>(null);
  const viewport = viewportSize();
  const narrow = compact || viewport.width < NARROW_VIEWPORT;
  const width = narrow ? Math.round(viewport.width * 0.92) : PEEK_CARD_SIZE.width;
  const close = () => closePeek(hover.id);

  useLayoutEffect(() => {
    if (closing) return;
    const dismissOutside = (event: Event) => {
      if (card.current?.contains(event.target as Node)) return;
      closePeek(hover.id);
    };
    const dismissOnPointer = (event: PointerEvent) => {
      // Touch dismissal runs after the viewer sees touchstart with the peek still open.
      if (event.pointerType !== 'touch' && hover.trigger !== 'pointer') dismissOutside(event);
    };
    const dismissOnScroll = (event: Event) => {
      if (!card.current?.contains(event.target as Node)) closePeek(hover.id);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || getPeekState().hover?.id !== hover.id) return;
      event.stopPropagation();
      closePeek(hover.id);
    };
    document.addEventListener('pointerdown', dismissOnPointer, true);
    document.addEventListener('touchstart', dismissOutside, { passive: true });
    document.addEventListener('scroll', dismissOnScroll, { capture: true, passive: true });
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', dismissOnPointer, true);
      document.removeEventListener('touchstart', dismissOutside);
      document.removeEventListener('scroll', dismissOnScroll, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [closing, hover.id, hover.trigger]);

  const pointerHandlers = closing ? {} : {
    onPointerEnter: () => keepPeek(),
    onPointerLeave: (event: ReactPointerEvent) => {
      if (event.pointerType !== 'touch' && hover.trigger === 'pointer') schedulePeekClose();
    },
  };

  if (hover.subject.kind === 'external') {
    return <ExternalCard url={hover.subject.url} anchor={hover.anchor} narrow={narrow} width={width} windowId={windowId}
      cardRef={card} {...pointerHandlers} />;
  }
  if (hover.subject.kind === 'term') {
    return <TermHoverCard hover={hover} subject={hover.subject} windowId={windowId} narrow={narrow}
      cardRef={card} onJump={(target) => { close(); onJump(target); }} onClose={close} {...pointerHandlers} />;
  }
  return <InternalHoverCard hover={hover} subject={hover.subject} opened={opened} windowId={windowId} paper={paper}
    narrow={narrow} width={width} cardRef={card} onJump={(target) => { close(); onJump(target); }} {...pointerHandlers} />;
}

function TermHoverCard({ hover, subject, windowId, narrow, cardRef, onJump, onClose, onPointerEnter, onPointerLeave }: {
  hover: HoverPeek; subject: TermSubject; windowId: string; narrow: boolean;
  cardRef: RefObject<HTMLDivElement | null>;
  onJump: (target: DestinationTarget) => void;
  onClose: () => void;
  onPointerEnter?: () => void; onPointerLeave?: (event: ReactPointerEvent) => void;
}) {
  const closing = usePresenceClosing();
  const labelId = useId();
  const width = narrow ? Math.round(viewportSize().width * 0.92) : TERM_PEEK_WIDTH;
  const [measured, setMeasured] = useState<number>();
  const place = placeHoverCard(hover.anchor, { width, height: measured ?? 148 }, viewportSize());
  useLayoutEffect(() => {
    const actual = cardRef.current?.offsetHeight;
    if (actual && Math.abs(actual - (measured ?? 0)) > 1) setMeasured(actual);
  });
  const pin = () => {
    const box = cardRef.current?.getBoundingClientRect();
    pinPeek({ x: box?.left ?? place.left, y: box?.top ?? place.top, width: TERM_PEEK_WIDTH });
  };
  return <div ref={cardRef} id={closing ? undefined : peekCardDomId(windowId)}
    className={narrow ? 'peek-card term-peek' : 'peek-card term-peek float-rise'}
    role="dialog" aria-labelledby={labelId}
    data-narrow={narrow || undefined} data-placement={place.placement} tabIndex={-1}
    style={narrow ? { width } : hoverPosition(hover.anchor, place)}
    onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
    {!narrow && <span className="popover-tail" aria-hidden="true" />}
    <Suspense fallback={null}>
      <TermPeek termId={subject.termId} documentId={subject.documentId} labelId={labelId}
        hoverId={closing ? undefined : hover.id} onJump={onJump} onPin={pin} onClose={onClose} />
    </Suspense>
  </div>;
}

function ExternalCard({ url, anchor, narrow, width, windowId, cardRef, onPointerEnter, onPointerLeave }: {
  url: string; anchor: AnchorRect; narrow: boolean; width: number; windowId: string;
  cardRef: RefObject<HTMLDivElement | null>;
  onPointerEnter?: () => void; onPointerLeave?: (event: ReactPointerEvent) => void;
}) {
  const closing = usePresenceClosing();
  const { t } = useI18n();
  let host = url;
  try {
    const parsed = new URL(url);
    host = parsed.protocol === 'mailto:' ? parsed.pathname : parsed.hostname;
  } catch { /* sanitizeExternalUrl already vetted it */ }
  const [measured, setMeasured] = useState<number>();
  const place = placeHoverCard(anchor, { width: Math.min(width, 320), height: measured ?? 96 }, viewportSize());
  useLayoutEffect(() => {
    const actual = cardRef.current?.offsetHeight;
    if (actual && Math.abs(actual - (measured ?? 0)) > 1) setMeasured(actual);
  });
  return <div ref={cardRef} id={closing ? undefined : peekCardDomId(windowId)} className={narrow ? "peek-card peek-external" : "peek-card peek-external float-rise"} role="tooltip"
    data-narrow={narrow || undefined} data-placement={place.placement}
    style={narrow ? { width } : hoverPosition(anchor, place)}
    onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
    {!narrow && <span className="popover-tail" aria-hidden="true" />}
    <div className="peek-external-head"><ExternalLink aria-hidden="true" /><span>{t('peek.externalTitle')}</span></div>
    <strong className="peek-host">{host}</strong>
    <p className="peek-url">{url}</p>
  </div>;
}

function InternalHoverCard({ hover, subject, opened, windowId, paper, narrow, width, cardRef, onJump, onPointerEnter, onPointerLeave }: {
  hover: HoverPeek; subject: InternalSubject; opened: OpenDocument; windowId: string; paper: string;
  narrow: boolean; width: number; cardRef: RefObject<HTMLDivElement | null>;
  onJump: (target: DestinationTarget) => void;
  onPointerEnter?: () => void; onPointerLeave?: (event: ReactPointerEvent) => void;
}) {
  const closing = usePresenceClosing();
  const { t } = useI18n();
  const titleId = useId();
  const page = subject.target.pageNumber;
  const section = useSection(opened, page);
  const { crop, height } = useCropFor(opened, subject, width, PEEK_CARD_SIZE.height);
  const bodyHeight = Math.max(48, Math.min(height, narrow ? Math.round(viewportSize().height * 0.42) : 420));
  // Header and key hint heights depend on fonts and wrapping: estimate first, then place by the measured card.
  const [measured, setMeasured] = useState<number>();
  const place = placeHoverCard(hover.anchor, { width, height: measured ?? bodyHeight + HEADER_HEIGHT + HINT_HEIGHT },
    viewportSize());
  useLayoutEffect(() => {
    const actual = cardRef.current?.offsetHeight;
    if (actual && Math.abs(actual - (measured ?? 0)) > 1) setMeasured(actual);
  });
  const pin = () => {
    const box = cardRef.current?.getBoundingClientRect();
    pinPeek({ x: box?.left ?? place.left, y: box?.top ?? place.top, width });
  };
  useLayoutEffect(() => {
    if (closing) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || getPeekState().hover?.id !== hover.id) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable]')) return;
      if (pressDeskKey(cardRef.current, event) || event.altKey) return;
      const shouldPin = event.key === 'p' || event.key === 'P';
      const control = target?.closest('button, a[href], [role="button"]');
      const shouldJump = event.key === 'Enter' && !event.shiftKey
        && !(control && (control.closest('.peek-card') || hover.trigger === 'focus'));
      if (!shouldPin && !shouldJump) return;
      event.preventDefault();
      event.stopPropagation();
      if (shouldPin) pin();
      else onJump(subject.target);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });
  const label = subject.label ? `${subject.label} · ${t('peek.page', { page })}` : t('peek.page', { page });
  return <div ref={cardRef} id={closing ? undefined : peekCardDomId(windowId)} className={narrow ? "peek-card" : "peek-card float-rise"} role="dialog" aria-labelledby={titleId}
    data-paper={paper} data-narrow={narrow || undefined} data-placement={place.placement} tabIndex={-1}
    style={narrow ? { width } : hoverPosition(hover.anchor, place)}
    onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
    {!narrow && <span className="popover-tail" aria-hidden="true" />}
    <header className="peek-head">
      <div className="peek-title" id={titleId}>
        <strong>{label}</strong>
        {section && <span className="peek-section" data-tip={section}>{section}</span>}
      </div>
      <button type="button" className="peek-action" onClick={() => onJump(subject.target)}>
        <ArrowUpRight aria-hidden="true" />{t('peek.jump')}
      </button>
      <button type="button" className="peek-action" onClick={pin} aria-keyshortcuts="P">
        <Pin aria-hidden="true" />{t('peek.pin')}
      </button>
    </header>
    <PeekPreview opened={opened} crop={crop} cssWidth={width} height={bodyHeight}
      label={t('peek.cardLabel', { page })} />
    {subject.referenceKey && <div style={{ minHeight: 'var(--control-md)' }}>
      <Suspense fallback={null}>
        <LedgerRow opened={opened} subject={subject} windowId={windowId} onPin={pin} />
      </Suspense>
    </div>}
    {!subject.referenceKey && <DeskRow alone documentId={opened.docMeta.id} subject={subject} paneId={windowId} />}
    {!narrow && <p className="peek-hint">{t('peek.keyHint')}</p>}
  </div>;
}

function PinnedTermCard({ pinned, subject, onJump }: {
  pinned: PinnedPeek; subject: TermSubject; onJump: (target: DestinationTarget) => void;
}) {
  const labelId = useId();
  const drag = useRef<{ x: number; y: number; start: PinnedPeek } | null>(null);
  const begin = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, start: pinned };
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    const { width: vw, height: vh } = viewportSize();
    updatePinned(pinned.id, {
      x: Math.max(VIEWPORT_MARGIN - current.start.width + 80, Math.min(vw - 80, current.start.x + event.clientX - current.x)),
      y: Math.max(VIEWPORT_MARGIN, Math.min(vh - HEADER_HEIGHT, current.start.y + event.clientY - current.y)),
    });
  };
  const end = () => { drag.current = null; };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      unpinPeek(pinned.id);
    }
  };
  return <section className="peek-card peek-pinned term-peek float-rise"
    aria-labelledby={labelId} tabIndex={-1}
    style={{ left: pinned.x, top: pinned.y, width: Math.min(pinned.width, TERM_PEEK_WIDTH) }}
    onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    onKeyDown={onKeyDown}>
    <Suspense fallback={null}>
      <TermPeek termId={subject.termId} documentId={subject.documentId} labelId={labelId} pinned
        onJump={onJump} onClose={() => unpinPeek(pinned.id)} />
    </Suspense>
  </section>;
}

function PinnedCard({ pinned, opened, paper, onJump }: {
  pinned: PinnedPeek; opened: OpenDocument; paper: string; onJump: (target: DestinationTarget) => void;
}) {
  if (pinned.subject.kind === 'term') {
    return <PinnedTermCard pinned={pinned} subject={pinned.subject} onJump={onJump} />;
  }
  return <PinnedInternalCard pinned={pinned} subject={pinned.subject} opened={opened} paper={paper} onJump={onJump} />;
}

function PinnedInternalCard({ pinned, subject, opened, paper, onJump }: {
  pinned: PinnedPeek; subject: InternalSubject; opened: OpenDocument; paper: string; onJump: (target: DestinationTarget) => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const page = subject.target.pageNumber;
  const section = useSection(opened, page);
  // Re-render the page only once a resize ends; while dragging the drawn page is scaled by CSS.
  const [renderWidth, setRenderWidth] = useState(pinned.width);
  const { crop, target, pageRatio } = useCropFor(opened, subject, renderWidth, 1, true);
  const bodyHeight = Math.round(pinned.width * PINNED_BODY_RATIO);
  // Open scrolled to the same window the hover card showed.
  const scrollTo = peekCrop(target, pinned.width / bodyHeight, {
    pageRatio, sourcePage: subject.sourcePage, captionBelow: subject.captionBelow,
  }).top;
  const drag = useRef<{ kind: 'move' | 'resize'; x: number; y: number; start: PinnedPeek } | null>(null);

  const begin = (kind: 'move' | 'resize') => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (kind === 'move' && (event.target as Element).closest('button'))) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { kind, x: event.clientX, y: event.clientY, start: pinned };
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    const { width: vw, height: vh } = viewportSize();
    if (current.kind === 'move') {
      updatePinned(pinned.id, {
        x: Math.max(VIEWPORT_MARGIN - current.start.width + 80, Math.min(vw - 80, current.start.x + dx)),
        y: Math.max(VIEWPORT_MARGIN, Math.min(vh - HEADER_HEIGHT, current.start.y + dy)),
      });
    } else {
      updatePinned(pinned.id, { width: clampPinnedWidth(current.start.width + dx) });
    }
  };
  const end = () => {
    const current = drag.current;
    drag.current = null;
    if (current?.kind === 'resize') setRenderWidth(clampPinnedWidth(pinned.width));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      unpinPeek(pinned.id);
    } else if (pressDeskKey(event.currentTarget, event)) return;
    else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      onJump(subject.target);
    }
  };
  const label = subject.label ? `${subject.label} · ${t('peek.page', { page })}` : t('peek.page', { page });
  return <section className="peek-card peek-pinned float-rise" aria-labelledby={titleId} data-paper={paper} tabIndex={-1}
    style={{ left: pinned.x, top: pinned.y, width: pinned.width }} onKeyDown={onKeyDown}>
    <header className="peek-head" onPointerDown={begin('move')} onPointerMove={move} onPointerUp={end}
      onPointerCancel={end} data-tip={t('peek.dragHint')}>
      <div className="peek-title" id={titleId}>
        <strong>{label}</strong>
        {section && <span className="peek-section" data-tip={section}>{section}</span>}
      </div>
      <button type="button" className="peek-action" onClick={() => onJump(subject.target)}>
        <ArrowUpRight aria-hidden="true" />{t('peek.jump')}
      </button>
      <Suspense fallback={null}><FollowTick opened={opened} pinned={pinned} /></Suspense>
      <button type="button" className="peek-icon hit" aria-label={t('peek.close')} data-tip={t('peek.close')}
        onClick={() => unpinPeek(pinned.id)}><X aria-hidden="true" /></button>
    </header>
    <PeekPreview opened={opened} crop={crop} cssWidth={renderWidth} height={bodyHeight}
      contentHeight={Math.round(pinned.width * pageRatio)} scrollTo={scrollTo}
      label={t('peek.pinnedLabel', { page })} />
    {subject.referenceKey && <div style={{ minHeight: 'var(--control-md)' }}>
      <Suspense fallback={null}>
        <LedgerRow opened={opened} subject={subject} windowId={pinned.windowId} pinnedId={pinned.id} onPin={() => {}} />
      </Suspense>
    </div>}
    {!subject.referenceKey && <DeskRow alone documentId={opened.docMeta.id} subject={subject} paneId={pinned.windowId} />}
    <span className="peek-resize" role="presentation" data-tip={t('peek.resize')}
      onPointerDown={begin('resize')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
  </section>;
}

/** Hover card and pinned floating previews for one pane. Loaded on the first preview. */
export default function PeekCards({ opened, windowId, hover, pinned, paper, compact, onJump }: {
  opened: OpenDocument;
  windowId: string;
  hover: HoverPeek | null;
  pinned: PinnedPeek[];
  paper: string;
  compact: boolean;
  onJump: (target: DestinationTarget) => void;
}) {
  return <>
    <PresenceList items={pinned} getKey={(item) => item.id}>
      {(item) => <PinnedCard pinned={item} opened={opened} paper={paper} onJump={onJump} />}
    </PresenceList>
    <PresenceList items={hover ? [hover] : []} getKey={(item) => item.id}>
      {(item) => <HoverCard hover={item} opened={opened} windowId={windowId} paper={paper} compact={compact} onJump={onJump} />}
    </PresenceList>
  </>;
}
