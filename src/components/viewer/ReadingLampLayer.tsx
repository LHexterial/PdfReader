import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import type { PageGeometry } from '../../core/pdf/document';
import { loadPageFigures, loadPageLayout, peekPageFigures, peekPageLayout } from '../../core/pdf/paragraphCache';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import type { LampMode, NormalizedRect } from '../../types';
import { READING_LINE_RATIO } from './geometry';
import {
  bandBox, LAMP_SETTLE_MS, lampBlocks, paragraphBox, pickLampParagraph, POPOVER_DIM_FACTOR, sameColumn,
} from './lampTarget';
import type { LampBox } from './lampTarget';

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
  return typeof window.matchMedia === 'function' && Boolean(window.matchMedia('(pointer: fine)')?.matches);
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
 * Reading lamp: one element whose 200vmax box-shadow shades everything except the paragraph or figure being read.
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
  const last = useRef<{ page: number; rect?: NormalizedRect }>(undefined);
  const pointer = useRef<{ x: number; y: number }>(undefined);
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
    const effectiveRotation = (pages[page - 1]?.rotation ?? 0) + rotation;
    return lampBlocks(layout.paragraphs.map(({ rect }) => rect), peekPageFigures(doc, docInstance, page))
      .map((rect) => denormalizeRect(rect, effectiveRotation));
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
    if (!peekPageFigures(doc, docInstance, page)) {
      void loadPageFigures(doc, docInstance, page, { idle: true }).then(refresh).catch(() => undefined);
    }
  };

  /**
   * `pointer` (a mouse move) and `refresh` (an extraction finished) keep the last paragraph when the pointer is off
   * the pages. `settle` (scrolling stopped, layout changed) falls back to the reading line instead, so the lamp is
   * never stranded on a page that has scrolled away. Mode and pointer are read fresh on every call.
   */
  const compute = useEffectEvent((reason: 'pointer' | 'refresh' | 'settle') => {
    const node = root.current;
    const stackNode = stack.current;
    if (!node || !stackNode || !node.clientHeight) return;
    const rootRect = node.getBoundingClientRect();
    const locate = (at: { x: number; y: number } | undefined) => {
      const clientY = at ? at.y : rootRect.top + node.clientHeight * READING_LINE_RATIO;
      const found = locatePage(locator, clientY - rootRect.top, {
        pointerX: at?.x, pointerY: at?.y, preferred: last.current?.page,
      });
      return found && { ...found, at, clientY };
    };
    let located = locate(followPointer ? pointer.current : undefined);
    if (!located && followPointer && pointer.current && reason === 'settle') located = locate(undefined);
    if (!located) return;
    const { page, rect, at, clientY } = located;
    const stackRect = stackNode.getBoundingClientRect();
    const pageBox = { left: rect.left - stackRect.left, top: rect.top - stackRect.top, width: rect.width, height: rect.height };
    const rects = blocksOn(page);
    requestBlocks(page);
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const x = at ? (at.x - rect.left) / rect.width : undefined;
    const column = last.current?.page === page ? last.current.rect : undefined;
    const paragraph = pickLampParagraph(rects ?? [], y, { x, column });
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
    setTarget(null);
    return () => { generation.current++; };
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
      if (frame !== undefined) cancelAnimationFrame(frame);
      node.removeEventListener('scroll', scheduleSettle);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerleave', onPointerLeave);
      node.removeEventListener('pointerdown', onPointerDown);
    };
  }, [root, followPointer, layoutKey, docInstance]);

  if (!target) return null;
  const shade = popoverOpen ? dim * POPOVER_DIM_FACTOR : dim;
  // The clip box matches the page stack, so the feathered edge can never grow the pane's scrollable area.
  return <div className="reading-lamp-clip" aria-hidden="true">
    <div className="reading-lamp" aria-hidden="true" data-lamp-page={target.page} data-band={target.band || undefined}
      style={{
        left: target.left, top: target.top, width: target.width, height: target.height, '--lamp-dim': shade,
      } as CSSProperties} />
  </div>;
});
