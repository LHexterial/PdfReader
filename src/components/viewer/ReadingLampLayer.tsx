import { publishLit } from '../../store/lampLit';
import { memo, useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import type { PageGeometry } from '../../core/pdf/document';
import { detectPageFigures } from '../../core/pdf/pageFigures';
import type { PageFigureDrawings } from '../../core/pdf/pageFigures';
import { loadPageDrawings, loadPageLayout, peekPageDrawings, peekPageLayout } from '../../core/pdf/paragraphCache';
import type { PageTextLayout } from '../../core/pdf/paragraphCache';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import type { LampMode, NormalizedRect } from '../../types';
import { READING_LINE_RATIO } from './geometry';
import { afterPaneZoom } from './pageSettle';
import { isPaneZooming } from './scrollActivity';
import {
  bandBox, LAMP_SETTLE_MS, lampBlocks, paragraphBox, pickLampParagraph, POPOVER_DIM_FACTOR, sameColumn,
} from './lampTarget';
import type { LampBox } from './lampTarget';
import { easeEnter, LAMP_FEATHER, LAMP_PIECES, lampTransforms, mixBox } from './lampGlide';
import { motionDuration } from '../../utils/motionTokens';

export interface PageLocator {
  /** Page numbers in the row at `offsetY` pixels below the top of the scroll pane. */
  rowPagesAt: (offsetY: number) => number[];
  getPageElement: (pageNumber: number) => HTMLElement | undefined;
}

interface LampTarget extends LampBox {
  page: number;
  band: boolean;
}

function hasFinePointer() {
  return typeof window.matchMedia === 'function'
    && Boolean(window.matchMedia('(pointer: fine)')?.matches || window.matchMedia('(any-pointer: fine)')?.matches);
}

/** True while a selection bubble or annotation popover is open, so the lamp steps back. */
function usePopoverOpen() {
  const annotations = useAnnotationActions();
  const translations = useOptionalTranslationActions();
  const subscribe = useCallback((listener: () => void) => {
    const offAnnotations = annotations.subscribe(listener);
    const offTranslations = translations?.subscribe(listener);
    return () => {
      offAnnotations();
      offTranslations?.();
    };
  }, [annotations, translations]);
  const read = () => Boolean(annotations.getSnapshot().activePopover || translations?.getSnapshot().popoverOpen);
  return useSyncExternalStore(subscribe, read, read);
}

/** Finds the page row at a pane offset and returns the page (and its client rect) to work with. */
export function locatePage(
  locator: PageLocator, offsetY: number, { pointerX, pointerY, preferred }: { pointerX?: number; pointerY?: number; preferred?: number },
): { page: number; rect: DOMRect } | undefined {
  const candidates: Array<{ page: number; rect: DOMRect }> = [];
  for (const page of locator.rowPagesAt(offsetY)) {
    const rect = locator.getPageElement(page)?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) candidates.push({ page, rect });
  }
  if (pointerX !== undefined && pointerY !== undefined) {
    return candidates.find(({ rect }) => pointerX >= rect.left && pointerX <= rect.right
      && pointerY >= rect.top && pointerY <= rect.bottom);
  }
  return candidates.find(({ page }) => page === preferred) ?? candidates[0];
}

/**
 * Reading lamp: a shade with a feathered opening around the paragraph or figure being read.
 * It lives in the page stack, so it scrolls with the pages; follow-scroll re-targets only once scrolling has settled.
 * pointer-events: none keeps selection, annotation and links untouched. Never redraws a page canvas.
 */
export const ReadingLampLayer = memo(function ReadingLampLayer({
  root, stack, locator, doc, docInstance, pages, rotation, mode, dim, layoutKey,
}: {
  root: RefObject<HTMLElement | null>;
  stack: RefObject<HTMLElement | null>;
  locator: PageLocator;
  doc: PDFDocumentProxy;
  docInstance: number;
  pages: PageGeometry[];
  rotation: number;
  mode: Exclude<LampMode, 'off'>;
  dim: number;
  /** Changes whenever page boxes move without a scroll (zoom, rotation, resize, spread). */
  layoutKey: string;
}) {
  const [target, setTarget] = useState<LampTarget | null>(null);
  const targetRef = useRef<LampTarget | null>(null);
  targetRef.current = target;
  const last = useRef<{ page: number; rect?: NormalizedRect }>(undefined);
  const pointer = useRef<{ x: number; y: number }>(undefined);
  const hoverProbeTimer = useRef<number | undefined>(undefined);
  const waiting = useRef<(() => void) | undefined>(undefined);
  /** Multi-page block cache so moving across pages or two-page spreads never re-clusters figures. */
  const blockCache = useRef(new Map<number, {
    layout: PageTextLayout; drawings?: PageFigureDrawings; rotation: number; blocks: NormalizedRect[];
  }>());
  const popoverOpen = usePopoverOpen();
  const followPointer = mode === 'follow-pointer' && hasFinePointer();

  /** Bumped on unmount and on document change, so extractions that finish late never touch a gone or stale lamp. */
  const generation = useRef(0);

  /**
   * What the lamp can light on a page (paragraphs and figures) in display coordinates, or undefined while the
   * page's text is still being extracted. Figures join in once their probe finishes.
   */
  const blocksOn = (page: number) => {
    const layout = peekPageLayout(doc, docInstance, page);
    if (!layout) return undefined;
    const drawings = peekPageDrawings(doc, docInstance, page);
    const effectiveRotation = (pages[page - 1]?.rotation ?? 0) + rotation;
    const cached = blockCache.current.get(page);
    if (cached?.layout === layout && cached.drawings === drawings && cached.rotation === effectiveRotation) {
      return cached.blocks;
    }
    const figures = drawings ? detectPageFigures(drawings, layout.paragraphs) : [];
    const blocks = lampBlocks(layout.paragraphs.map(({ rect }) => rect), figures, {
      visualLines: layout.visualLines,
      shapes: drawings?.shapes,
      lineHeight: layout.lineHeight,
      columnGutters: layout.columnGutters,
    })
      .map((rect) => denormalizeRect(rect, effectiveRotation));
    if (blockCache.current.size >= 16) blockCache.current.delete(blockCache.current.keys().next().value!);
    blockCache.current.set(page, { layout, drawings, rotation: effectiveRotation, blocks });
    return blocks;
  };

  /** Starts any missing extraction for `page` (when idle) and recomputes once it lands, unless the lamp moved on. */
  const requestBlocks = (page: number) => {
    const requested = generation.current;
    const refresh = () => {
      if (generation.current === requested) compute('refresh');
    };
    if (!peekPageLayout(doc, docInstance, page)) {
      void loadPageLayout(doc, docInstance, page, { idle: true }).then(refresh).catch(() => undefined);
    }
    if (!peekPageDrawings(doc, docInstance, page)) {
      void loadPageDrawings(doc, docInstance, page, { idle: true }).then(refresh).catch(() => undefined);
    }
  };

  /** True while `page` still occupies a meaningful vertical slice of the viewport. */
  const isPageMeaningfullyVisible = (page: number, rootRect: DOMRect) => {
    const rect = locator.getPageElement(page)?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return false;
    const visible = Math.min(rect.bottom, rootRect.bottom) - Math.max(rect.top, rootRect.top);
    return visible >= Math.min(120, rect.height * 0.25);
  };

  /**
   * `pointer` (a mouse move) and `refresh` (an extraction finished) keep the last paragraph when the pointer is off
   * the pages. `settle` (scrolling stopped, layout changed) keeps the current lit page if it is still well inside
   * the viewport while the pointer happens to rest in a page gap, and falls back to the reading line once the old
   * page scrolls away so the lamp is never stranded.
   */
  const compute = useEffectEvent((reason: 'pointer' | 'refresh' | 'settle') => {
    const node = root.current;
    const stackNode = stack.current;
    if (!node || !stackNode || !node.clientHeight) return;
    // Pages on their way to a new size would give the lamp a place it cannot keep.
    const paneId = node.dataset.windowId;
    if (paneId && isPaneZooming(paneId)) {
      waiting.current ??= afterPaneZoom(paneId, () => {
        waiting.current = undefined;
        compute('settle');
      });
      return;
    }
    const rootRect = node.getBoundingClientRect();
    const locate = (at: { x: number; y: number } | undefined) => {
      const clientY = at ? at.y : rootRect.top + node.clientHeight * READING_LINE_RATIO;
      const found = locatePage(locator, clientY - rootRect.top, {
        pointerX: at?.x, pointerY: at?.y, preferred: last.current?.page,
      });
      return found && { ...found, at, clientY };
    };
    let located = locate(followPointer ? pointer.current : undefined);
    if (!located && followPointer && pointer.current && reason === 'settle') {
      const currentPage = last.current?.page;
      if (currentPage && isPageMeaningfullyVisible(currentPage, rootRect)) return;
      located = locate(undefined);
    }
    if (!located) return;
    const { page, rect, at, clientY } = located;
    const stackRect = stackNode.getBoundingClientRect();
    const pageBox = { left: rect.left - stackRect.left, top: rect.top - stackRect.top, width: rect.width, height: rect.height };
    const rects = blocksOn(page);
    if (!rects || !peekPageDrawings(doc, docInstance, page)) {
      if (reason === 'pointer' && targetRef.current) {
        // Avoid blasting layout/drawing probes for transient pages the cursor merely sweeps across.
        window.clearTimeout(hoverProbeTimer.current);
        hoverProbeTimer.current = window.setTimeout(() => {
          hoverProbeTimer.current = undefined;
          requestBlocks(page);
        }, 60);
      } else {
        window.clearTimeout(hoverProbeTimer.current);
        hoverProbeTimer.current = undefined;
        requestBlocks(page);
      }
    }
    // Avoid flashing a full-width band while an uncached page is still extracting if we already have a visible target.
    if (!rects && targetRef.current && isPageMeaningfullyVisible(targetRef.current.page, rootRect)) return;
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const x = at ? (at.x - rect.left) / rect.width : undefined;
    const current = last.current?.page === page ? last.current.rect : undefined;
    const paragraph = pickLampParagraph(rects ?? [], y, { x, column: current, current });
    const box = paragraph ? paragraphBox(pageBox, paragraph) : bandBox(pageBox, clientY - stackRect.top, node.clientHeight);
    last.current = { page, rect: paragraph };
    setTarget((previous) => previous && previous.page === page && previous.band === !paragraph
      && Math.abs(previous.left - box.left) < 0.5 && Math.abs(previous.top - box.top) < 0.5
      && Math.abs(previous.width - box.width) < 0.5 && Math.abs(previous.height - box.height) < 0.5
      ? previous : { ...box, page, band: !paragraph });
  });

  /** In follow-scroll mode a click or tap on a column makes it the lit column at the reading line. */
  const chooseColumn = useEffectEvent((clientX: number, clientY: number) => {
    const node = root.current;
    if (!node) return;
    const located = locatePage(locator, clientY - node.getBoundingClientRect().top, { pointerX: clientX, pointerY: clientY });
    const rects = located && blocksOn(located.page);
    if (!located || !rects) return;
    const { page, rect } = located;
    const paragraph = pickLampParagraph(rects, (clientY - rect.top) / rect.height, { x: (clientX - rect.left) / rect.width });
    if (!paragraph || (last.current?.page === page && last.current.rect && sameColumn(last.current.rect, paragraph))) return;
    last.current = { page, rect: paragraph };
    compute('settle');
  });

  useLayoutEffect(() => {
    last.current = undefined;
    blockCache.current.clear();
    setTarget(null);
    return () => {
      window.clearTimeout(hoverProbeTimer.current);
      hoverProbeTimer.current = undefined;
      waiting.current?.();
      waiting.current = undefined;
      generation.current++;
    };
  }, [docInstance]);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let settle: number | undefined;
    let frame: number | undefined;
    const scheduleSettle = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(() => compute('settle'), LAMP_SETTLE_MS);
    };
    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      pointer.current = { x: event.clientX, y: event.clientY };
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        compute('pointer');
      });
    }
    function onPointerLeave() {
      pointer.current = undefined;
      window.clearTimeout(hoverProbeTimer.current);
      hoverProbeTimer.current = undefined;
    }
    function onPointerDown(event: PointerEvent) {
      if (event.button === 0) chooseColumn(event.clientX, event.clientY);
    }
    frame = requestAnimationFrame(() => {
      frame = undefined;
      compute('settle');
    });
    node.addEventListener('scroll', scheduleSettle, { passive: true });
    if (followPointer) {
      node.addEventListener('pointermove', onPointerMove, { passive: true });
      node.addEventListener('pointerleave', onPointerLeave, { passive: true });
    } else node.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.clearTimeout(settle);
      window.clearTimeout(hoverProbeTimer.current);
      hoverProbeTimer.current = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      node.removeEventListener('scroll', scheduleSettle);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerleave', onPointerLeave);
      node.removeEventListener('pointerdown', onPointerDown);
    };
  }, [root, followPointer, layoutKey, docInstance]);

  useEffect(() => {
    const id = root.current?.dataset.windowId;
    const rect = last.current?.rect;
    if (id) publishLit(id, target && rect ? { page: target.page, top: rect.y, bottom: rect.y + rect.height } : null);
  }, [target, root]);
  useEffect(() => {
    const id = root.current?.dataset.windowId;
    return () => { if (id) publishLit(id, null); };
  }, [root]);

  if (!target) return null;
  const shade = popoverOpen ? dim * POPOVER_DIM_FACTOR : dim;
  // The clip box matches the page stack, so the feathered edge and shade slabs never grow the pane's scroll area.
  // `.reading-lamp` carries the lit box for layout queries and tests; the painted shade is the glass beside it.
  return <div className="reading-lamp-clip" aria-hidden="true" style={{ '--lamp-dim': shade } as CSSProperties}>
    <div className="reading-lamp" aria-hidden="true" data-lamp-page={target.page} data-band={target.band || undefined}
      style={{
        left: target.left, top: target.top, width: target.width, height: target.height, '--lamp-dim': shade,
      } as CSSProperties} />
    <LampGlass box={target} band={target.band} />
  </div>;
});

/**
 * The painted shade. It glides to each new box over `--dur-2` with the enter easing, writing transforms only; a new
 * target mid-glide starts from where the light is now. Reduced motion, a first appearance or a switch between box
 * and band move it at once.
 */
function LampGlass({ box, band }: { box: LampBox; band: boolean }) {
  const glass = useRef<SVGSVGElement>(null);
  const gradientId = useId();
  const shown = useRef<{ box: LampBox; band: boolean }>(undefined);
  const glide = useRef<{ from: LampBox; to: LampBox; start: number; frame: number }>(undefined);
  const { left, top, width, height } = box;

  useLayoutEffect(() => {
    const node = glass.current;
    if (!node) return;
    const pieces = new Map(LAMP_PIECES.map((piece) => [piece, node.querySelector<SVGRectElement>(`[data-piece="${piece}"]`)]));
    const paint = (current: LampBox) => {
      const transforms = lampTransforms(current, band);
      for (const [piece, element] of pieces) if (element) element.style.transform = transforms[piece];
      shown.current = { box: current, band };
    };
    const to = { left, top, width, height };
    const running = glide.current;
    const from = shown.current?.band === band ? shown.current.box : undefined;
    if (running) {
      cancelAnimationFrame(running.frame);
      glide.current = undefined;
    }
    const duration = motionDuration(2);
    if (!from || !duration) {
      paint(to);
      return;
    }
    if (from.left === to.left && from.top === to.top && from.width === to.width && from.height === to.height) return;
    const state = { from, to, start: performance.now(), frame: 0 };
    const step = (now: number) => {
      const progress = Math.min(1, (now - state.start) / duration);
      paint(mixBox(state.from, state.to, easeEnter(progress)));
      if (progress < 1) state.frame = requestAnimationFrame(step);
      else glide.current = undefined;
    };
    glide.current = state;
    state.frame = requestAnimationFrame(step);
  }, [left, top, width, height, band]);

  useEffect(() => () => {
    if (glide.current) cancelAnimationFrame(glide.current.frame);
  }, []);

  const gradient = (piece: string) => `${gradientId}-${piece}`;
  return <svg className="reading-lamp-glass" ref={glass} data-band={band || undefined} shapeRendering="crispEdges">
    {/* User-space gradients keep the ramp aligned with each rect at fractional zoom. */}
    <defs>
      <linearGradient id={gradient('edge-top')} gradientUnits="userSpaceOnUse" x1="0" y1={LAMP_FEATHER} x2="0" y2="0">
        <stop offset="0" stopOpacity={0} />
        <stop offset="55%" stopOpacity={0.5} />
        <stop offset="100%" />
      </linearGradient>
      <linearGradient id={gradient('edge-bottom')} href={`#${gradient('edge-top')}`} y1="0" y2={LAMP_FEATHER} />
      <linearGradient id={gradient('edge-left')} href={`#${gradient('edge-top')}`} x1={LAMP_FEATHER} y1="0" />
      <linearGradient id={gradient('edge-right')} href={`#${gradient('edge-top')}`} y1="0" x2={LAMP_FEATHER} />
      <radialGradient id={gradient('corner-tl')} gradientUnits="userSpaceOnUse" cx={LAMP_FEATHER} cy={LAMP_FEATHER} r={LAMP_FEATHER}>
        <stop offset="0" stopOpacity={0} />
        <stop offset="55%" stopOpacity={0.5} />
        <stop offset="100%" />
      </radialGradient>
      <radialGradient id={gradient('corner-tr')} href={`#${gradient('corner-tl')}`} cx="0" />
      <radialGradient id={gradient('corner-bl')} href={`#${gradient('corner-tl')}`} cy="0" />
      <radialGradient id={gradient('corner-br')} href={`#${gradient('corner-tl')}`} cx="0" cy="0" />
    </defs>
    {LAMP_PIECES.map((piece) => {
      const feather = piece.startsWith('edge') || piece.startsWith('corner');
      return <rect key={piece} data-piece={piece} className={feather ? undefined : 'reading-lamp-shade'}
        fill={feather ? `url(#${gradient(piece)})` : undefined} />;
    })}
  </svg>;
}
