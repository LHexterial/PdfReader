import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { loadPageLayout, peekPageLayout } from '../../core/pdf/paragraphCache';
import type { PageGeometry } from '../../core/pdf/document';
import { normalizeRotation } from '../../core/pdf/zoom';
import type { WindowPreferencesPatch } from '../../store/readerState';
import type { FitMode } from '../../types';
import { prefersReducedMotion } from '../../utils/motion';
import { getAutoScroll } from './autoScrollState';
import { getActiveReader } from '../../utils/readerDom';
import {
  FIT_COLUMN_EVENT, columnAt, columnScale, columnScrollTarget, columnStart, neighbourColumn, pageColumns, stepWithinColumn,
} from './columnView';
import type { ColumnView } from './columnView';

export { FIT_COLUMN_EVENT };

interface ZoomAnchor {
  element: HTMLElement;
  x: number;
  y: number;
  clientX: number;
  clientY: number;
}

export interface ColumnViewOptions {
  root: RefObject<HTMLDivElement | null>;
  slots: RefObject<HTMLElement[]>;
  doc: PDFDocumentProxy;
  docInstance: number;
  pages: readonly PageGeometry[];
  rotation: number;
  scale: number;
  fitMode: FitMode;
  /** Column paging setting: page keys and tap zones step through columns while column view is on. */
  paging: boolean;
  /** The reading line's page, for the menu command without a pointer over the pages. */
  readingPage: () => number;
  applyZoom: (patch: WindowPreferencesPatch, anchor: ZoomAnchor | null) => void;
  scrollTo: (left: number, top: number, behavior: ScrollBehavior) => void;
  bounce: (forward: boolean) => void;
  /** Column view ended because the next page is laid out differently. */
  onStructureChange: (pageNumber: number) => void;
}

function pageBox(node: HTMLElement, element: HTMLElement) {
  const frame = node.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left - frame.left + node.scrollLeft, top: rect.top - frame.top + node.scrollTop,
    width: rect.width, height: rect.height,
  };
}

function isEditableTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable], button, a[href]'));
}

/**
 * Phase 15 · column view for one reader pane: double tap (or the menu command / Shift+W) zooms to the column's
 * width; page keys and tap zones then step down the column, across to the next and on to the next page. Any other
 * zoom, a rotation or a new document ends it. Not saved and not synced.
 */
export function useColumnView(options: ColumnViewOptions) {
  const { root, doc, docInstance, rotation, scale } = options;
  const [view, setView] = useState<ColumnView | null>(null);
  const current = useRef(view);
  current.current = view;
  const lastPointer = useRef<{ x: number; y: number; time: number } | null>(null);

  // Leave column view when something else changes the zoom, the rotation or the document.
  useEffect(() => {
    if (view && Math.abs(view.scale - scale) > 0.01) setView(null);
  }, [view, scale]);
  useEffect(() => setView(null), [doc, docInstance, rotation]);

  const layoutOf = async (pageNumber: number) =>
    peekPageLayout(doc, docInstance, pageNumber) ?? await loadPageLayout(doc, docInstance, pageNumber).catch(() => undefined);

  const unrotated = (pageNumber: number) => {
    const geometry = options.pages[pageNumber - 1];
    return geometry !== undefined && normalizeRotation(geometry.rotation + rotation) === 0;
  };

  /** Zooms to column `column` of `pageNumber`, keeping the page point (x, y) at `client` on screen. */
  const enter = useEffectEvent(async (pageNumber: number, x: number, y: number, clientY?: number) => {
    const node = root.current;
    const element = options.slots.current?.[pageNumber - 1];
    if (!node || !element || !unrotated(pageNumber)) return false;
    const columns = pageColumns(await layoutOf(pageNumber));
    const index = columns && columnAt(columns, x);
    if (!columns || index === undefined) return false;
    const column = columns[index];
    const target = columnScale(column, options.pages[pageNumber - 1].width, node.clientWidth);
    const frame = node.getBoundingClientRect();
    const restore = { fitMode: options.fitMode, scale: options.scale };
    setView({ pageNumber, column: index, scale: target, restore });
    options.applyZoom({ fitMode: 'manual', scale: target }, {
      element, x: columnStart(column), y, clientX: frame.left, clientY: clientY ?? frame.top + node.clientHeight / 3,
    });
    return true;
  });

  const leave = useEffectEvent((anchor: ZoomAnchor | null) => {
    const active = current.current;
    if (!active) return;
    setView(null);
    options.applyZoom(active.restore.fitMode === 'manual'
      ? { fitMode: 'manual', scale: active.restore.scale } : { fitMode: active.restore.fitMode }, anchor);
  });

  /** Touch double tap: enter at the tapped column or leave. Returns false to fall back to the usual double tap. */
  const doubleTap = useEffectEvent((anchor: ZoomAnchor | null) => {
    if (current.current) {
      leave(anchor);
      return true;
    }
    if (!anchor) return false;
    const pageNumber = Number(anchor.element.dataset.pageNumber);
    const columns = pageColumns(peekPageLayout(doc, docInstance, pageNumber));
    // Only a page whose layout is known answers at once; otherwise the usual zoom keeps the gesture responsive.
    if (!columns || !unrotated(pageNumber) || columnAt(columns, anchor.x) === undefined) return false;
    void enter(pageNumber, anchor.x, anchor.y, anchor.clientY);
    return true;
  });

  /** One page key or tap-zone step. Returns false when column view is off, so the caller does its usual thing. */
  const step = useEffectEvent((forward: boolean) => {
    const active = current.current;
    if (!active || !options.paging) return false;
    void (async () => {
      const node = root.current;
      const element = options.slots.current?.[active.pageNumber - 1];
      const columns = pageColumns(await layoutOf(active.pageNumber));
      if (!node || !element || !columns || current.current !== active) return;
      const box = pageBox(node, element);
      const column = columns[active.column] ?? columns[0];
      const behavior: ScrollBehavior = prefersReducedMotion() ? 'instant' : 'smooth';
      const within = stepWithinColumn({
        scrollTop: node.scrollTop, viewHeight: node.clientHeight, forward,
        columnTop: box.top + column.top * box.height, columnBottom: box.top + column.bottom * box.height,
      });
      if (within !== null) {
        options.scrollTo(columnScrollTarget(column, box, node.clientHeight, 'top').left, within, behavior);
        return;
      }
      const next = neighbourColumn(active.pageNumber, active.column, columns.length, options.pages.length, forward);
      if (!next) {
        options.bounce(forward);
        return;
      }
      const nextColumns = next.pageNumber === active.pageNumber ? columns : pageColumns(await layoutOf(next.pageNumber));
      if (current.current !== active) return;
      if (!nextColumns || nextColumns.length !== columns.length || !unrotated(next.pageNumber)) {
        leave(null);
        options.onStructureChange(next.pageNumber);
        return;
      }
      const index = next.column < 0 ? nextColumns.length - 1 : next.column;
      const nextElement = options.slots.current?.[next.pageNumber - 1];
      if (!nextElement) return;
      const target = columnScrollTarget(nextColumns[index], pageBox(node, nextElement), node.clientHeight, forward ? 'top' : 'bottom');
      setView({ ...active, pageNumber: next.pageNumber, column: index });
      options.scrollTo(target.left, target.top, behavior);
    })();
    return true;
  });

  /** The menu command and Shift+W: leave, or enter at the column under a recent pointer, else the reading page. */
  const toggle = useEffectEvent((anchorAt: (x: number, y: number) => ZoomAnchor | null) => {
    if (current.current) {
      const node = root.current;
      const frame = node?.getBoundingClientRect();
      leave(frame ? anchorAt(frame.left + frame.width / 2, frame.top + frame.height / 3) : null);
      return;
    }
    const pointer = lastPointer.current;
    const hovered = pointer && performance.now() - pointer.time < 10_000 ? anchorAt(pointer.x, pointer.y) : null;
    if (hovered) {
      void enter(Number(hovered.element.dataset.pageNumber), hovered.x, hovered.y, pointer!.y).then((entered) => {
        if (!entered) void enterReadingPage();
      });
    } else void enterReadingPage();
  });

  const enterReadingPage = async () => {
    const pageNumber = options.readingPage();
    const columns = pageColumns(await layoutOf(pageNumber));
    if (columns) await enter(pageNumber, (columns[0].left + columns[0].right) / 2, columns[0].top);
  };

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') lastPointer.current = { x: event.clientX, y: event.clientY, time: performance.now() };
    };
    const onKey = (event: KeyboardEvent) => {
      if (!current.current || !options.paging || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      // Keys reach the window wherever focus is; only the active pane pages.
      if (getActiveReader() !== node || document.querySelector('dialog[open]')) return;
      if (isEditableTarget(event.target) || getAutoScroll().active) return;
      const forward = event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey);
      const backward = event.key === 'PageUp' || (event.key === ' ' && event.shiftKey);
      if ((forward || backward) && step(forward)) event.preventDefault();
    };
    node.addEventListener('pointermove', onPointer, { passive: true });
    // Capture, so a page key is taken before the browser or the reader shortcuts scroll a whole screen.
    window.addEventListener('keydown', onKey, true);
    return () => {
      node.removeEventListener('pointermove', onPointer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [root, options.paging]);

  return { view, doubleTap, step, toggle };
}
