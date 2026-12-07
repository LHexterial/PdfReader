import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import type { PageGeometry } from '../../core/pdf/document';
import { loadPageLayout, peekPageLayout } from '../../core/pdf/paragraphCache';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import type { LampMode, NormalizedRect } from '../../types';
import { READING_LINE_RATIO } from './geometry';
import { bandBox, LAMP_SETTLE_MS, paragraphBox, pickLampParagraph, POPOVER_DIM_FACTOR } from './lampTarget';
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
 * Reading lamp: one element whose 200vmax box-shadow shades everything except the paragraph being read. It lives
 * in the page stack, so it scrolls with the pages; follow-scroll re-targets only once scrolling has settled.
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

  const compute = useEffectEvent((usePointer: boolean) => {
    const node = root.current;
    const stackNode = stack.current;
    if (!node || !stackNode || !node.clientHeight) return;
    const rootRect = node.getBoundingClientRect();
    const at = usePointer ? pointer.current : undefined;
    const clientY = at ? at.y : rootRect.top + node.clientHeight * READING_LINE_RATIO;
    const located = locatePage(locator, clientY - rootRect.top, {
      pointerX: at?.x, pointerY: at?.y, preferred: last.current?.page,
    });
    // The pointer left the pages: keep lighting the last paragraph.
    if (!located) return;
    const { page, rect } = located;
    const stackRect = stackNode.getBoundingClientRect();
    const pageBox = { left: rect.left - stackRect.left, top: rect.top - stackRect.top, width: rect.width, height: rect.height };
    const layout = peekPageLayout(doc, docInstance, page);
    if (!layout) {
      void loadPageLayout(doc, docInstance, page, { idle: true })
        .then(() => compute(usePointer)).catch(() => undefined);
    }
    const effectiveRotation = (pages[page - 1]?.rotation ?? 0) + rotation;
    const rects = layout?.paragraphs.map(({ rect: paragraph }) => denormalizeRect(paragraph, effectiveRotation)) ?? [];
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const x = at ? (at.x - rect.left) / rect.width : undefined;
    const column = last.current?.page === page ? last.current.rect : undefined;
    const paragraph = pickLampParagraph(rects, y, { x, column });
    const box = paragraph ? paragraphBox(pageBox, paragraph) : bandBox(pageBox, clientY - stackRect.top, node.clientHeight);
    last.current = { page, rect: paragraph };
    setTarget((previous) => previous && previous.page === page && previous.band === !paragraph
      && Math.abs(previous.left - box.left) < 0.5 && Math.abs(previous.top - box.top) < 0.5
      && Math.abs(previous.width - box.width) < 0.5 && Math.abs(previous.height - box.height) < 0.5
      ? previous : { ...box, page, band: !paragraph });
  });

  useLayoutEffect(() => {
    last.current = undefined;
    setTarget(null);
  }, [docInstance]);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let settle: number | undefined;
    let frame: number | undefined;
    const recompute = () => compute(followPointer && pointer.current !== undefined);
    const scheduleSettle = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(recompute, LAMP_SETTLE_MS);
    };
    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      pointer.current = { x: event.clientX, y: event.clientY };
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        compute(true);
      });
    }
    frame = requestAnimationFrame(() => {
      frame = undefined;
      recompute();
    });
    node.addEventListener('scroll', scheduleSettle, { passive: true });
    if (followPointer) node.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.clearTimeout(settle);
      if (frame !== undefined) cancelAnimationFrame(frame);
      node.removeEventListener('scroll', scheduleSettle);
      node.removeEventListener('pointermove', onPointerMove);
    };
  }, [root, followPointer, layoutKey, docInstance]);

  if (!target) return null;
  const shade = popoverOpen ? dim * POPOVER_DIM_FACTOR : dim;
  return <div className="reading-lamp" aria-hidden="true" data-lamp-page={target.page} data-band={target.band || undefined}
    style={{
      left: target.left, top: target.top, width: target.width, height: target.height, '--lamp-dim': shade,
    } as CSSProperties} />;
});
