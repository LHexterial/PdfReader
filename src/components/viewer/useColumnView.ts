import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { loadPageLayout, peekPageLayout } from '../../core/pdf/paragraphCache';
import type { PageGeometry } from '../../core/pdf/document';
import { normalizeRotation, rotateDimensions } from '../../core/pdf/zoom';
import type { WindowPreferencesPatch } from '../../store/readerState';
import type { FitMode } from '../../types';
import { prefersReducedMotion } from '../../utils/motion';
import { getAutoScroll } from './autoScrollState';
import { getActiveReader } from '../../utils/readerDom';
import { getPass } from '../../store/passView';
import { getSkim } from '../../store/skimView';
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
  columnPage?: number;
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
  deskOpen: boolean;
  activeWindow: boolean;
  columnScrollBehavior: () => ScrollBehavior | undefined;
  /** The reading line's page, for the menu command without a pointer over the pages. */
  readingPage: () => number;
  applyZoom: (patch: WindowPreferencesPatch, anchor: ZoomAnchor | null) => void;
  scrollTo: (left: number, top: number, behavior: ScrollBehavior, pageNumber: number) => void;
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
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable], button, a[href], [role="button"], [role="slider"], summary, label'));
}

/**
 * Phase 15 · column view for one reader pane: double tap (or the menu command / Shift+W) zooms to the column's
 * width; page keys and tap zones then step down the column, across to the next and on to the next page. Any other
 * zoom, a rotation or a new document ends it. Not saved and not synced.
 */
export function useColumnView(options: ColumnViewOptions) {
  const { root, doc, docInstance, rotation, scale } = options;
  const [view, setView] = useState<ColumnView | null>(null);
  const current = useRef<ColumnView | null>(null);
  const pendingScale = useRef<number | null>(null);
  const entry = useRef<object | null>(null);
  const stepping = useRef<object | null>(null);
  const lastPointer = useRef<{ x: number; y: number; time: number } | null>(null);

  function updateView(next: ColumnView | null) {
    current.current = next;
    setView(next);
  }

  useLayoutEffect(() => {
    entry.current = null;
    pendingScale.current = null;
    updateView(null);
    return () => {
      entry.current = null;
      stepping.current = null;
      current.current = null;
    };
  }, [doc, docInstance, rotation]);

  useLayoutEffect(() => {
    entry.current = null;
    stepping.current = null;
  }, [options.activeWindow, options.deskOpen]);

  useLayoutEffect(() => {
    if (!view || current.current !== view) return;
    if (Math.abs(view.scale - scale) <= 0.01 && options.fitMode === 'manual') {
      pendingScale.current = null;
    } else if (pendingScale.current !== scale) {
      pendingScale.current = null;
      updateView(null);
    }
  }, [view, scale, options.fitMode]);

  const layoutOf = async (pageNumber: number) =>
    peekPageLayout(doc, docInstance, pageNumber) ?? await loadPageLayout(doc, docInstance, pageNumber).catch(() => undefined);

  const unrotated = (pageNumber: number) => {
    const geometry = options.pages[pageNumber - 1];
    return geometry !== undefined && normalizeRotation(geometry.rotation + rotation) === 0;
  };

  const isCurrentEntry = useEffectEvent((request: object, node: HTMLElement, initialScale: number, initialFit: FitMode) =>
    entry.current === request && node === root.current && node.isConnected && !node.closest('[hidden]')
    && !options.deskOpen && getActiveReader() === node && scale === initialScale && options.fitMode === initialFit);

  const enter = useEffectEvent(async (request: object, pageNumber: number, point?: ZoomAnchor, gestureIsCurrent?: () => boolean) => {
    const node = root.current;
    const element = options.slots.current?.[pageNumber - 1];
    const restore = { fitMode: options.fitMode, scale };
    const valid = () => node && (gestureIsCurrent?.() ?? true) && isCurrentEntry(request, node, restore.scale, restore.fitMode);
    if (!valid()) return;
    if (!element || !unrotated(pageNumber)) return false;
    const columns = pageColumns(await layoutOf(pageNumber));
    if (!node || !valid() || options.slots.current[pageNumber - 1] !== element) return;
    const index = columns && (point ? columnAt(columns, point.x) : 0);
    if (!columns || index === undefined) return false;
    const column = columns[index];
    const target = columnScale(column, rotateDimensions(options.pages[pageNumber - 1], rotation).width, node.clientWidth);
    const frame = node.getBoundingClientRect();
    const anchor = {
      element, x: columnStart(column), y: point?.y ?? column.top,
      clientX: frame.left, clientY: point?.clientY ?? frame.top + node.clientHeight / 3,
    };
    const sameScale = options.fitMode === 'manual' && Math.abs(scale - target) <= 0.01;
    pendingScale.current = sameScale ? null : scale;
    updateView({ pageNumber, column: index, scale: sameScale ? scale : target, restore });
    if (sameScale) {
      const box = pageBox(node, element);
      options.scrollTo(box.left + box.width * anchor.x, box.top + box.height * anchor.y - anchor.clientY + frame.top,
        'instant', pageNumber);
    } else {
      options.applyZoom({ fitMode: 'manual', scale: target }, { ...anchor, columnPage: pageNumber });
    }
    return true;
  });

  const leave = useEffectEvent((anchor: ZoomAnchor | null) => {
    const active = current.current;
    if (!active) return;
    pendingScale.current = null;
    updateView(null);
    if (options.fitMode === active.restore.fitMode && (options.fitMode !== 'manual' || scale === active.restore.scale)) return;
    options.applyZoom(active.restore.fitMode === 'manual'
      ? { fitMode: 'manual', scale: active.restore.scale } : { fitMode: active.restore.fitMode }, anchor);
  });

  /** Returns false when the regular double-tap zoom can run immediately. */
  const doubleTap = useEffectEvent((anchor: ZoomAnchor | null, fallback: () => void, gestureIsCurrent: () => boolean) => {
    if (options.deskOpen) return true;
    if (current.current) {
      leave(anchor);
      return true;
    }
    if (!anchor) return false;
    const pageNumber = Number(anchor.element.dataset.pageNumber);
    if (!unrotated(pageNumber)) return false;
    const request = entry.current = {};
    const node = root.current;
    const initialFit = options.fitMode;
    void enter(request, pageNumber, anchor, gestureIsCurrent).then((entered) => {
      if (entered === false && node && isCurrentEntry(request, node, scale, initialFit)) fallback();
    });
    return true;
  });

  const canStep = useEffectEvent((request: object, active: ColumnView, node: HTMLElement) => stepping.current === request
    && current.current === active && options.paging && node === root.current && !node.closest('[hidden]') && getActiveReader() === node);

  /** One page key or tap-zone step. Returns false when column view is off, so the caller does its usual thing. */
  const step = useEffectEvent((forward: boolean) => {
    const active = current.current;
    const node = root.current;
    if (!active || !node || !options.paging) return false;
    if (stepping.current || pendingScale.current !== null || options.columnScrollBehavior() === 'smooth') return true;
    const request = stepping.current = {};
    void (async () => {
      const manual = options.columnScrollBehavior() === undefined;
      const pageNumber = manual ? options.readingPage() : active.pageNumber;
      const element = options.slots.current?.[pageNumber - 1];
      const columns = pageColumns(await layoutOf(pageNumber));
      if (!element || !canStep(request, active, node) || (manual && options.readingPage() !== pageNumber)) return;
      if (!columns || !unrotated(pageNumber)) {
        leave(null);
        options.onStructureChange(pageNumber);
        return;
      }
      const box = pageBox(node, element);
      const viewportColumn = manual
        ? columnAt(columns, (node.scrollLeft + node.clientWidth / 2 - box.left) / box.width) : undefined;
      const index = viewportColumn ?? active.column;
      const column = columns[index];
      const behavior: ScrollBehavior = prefersReducedMotion() ? 'instant' : 'smooth';
      const within = stepWithinColumn({
        scrollTop: node.scrollTop, viewHeight: node.clientHeight, forward,
        columnTop: box.top + column.top * box.height, columnBottom: box.top + column.bottom * box.height,
      });
      if (within !== null) {
        if (pageNumber !== active.pageNumber || index !== active.column) updateView({ ...active, pageNumber, column: index });
        options.scrollTo(columnScrollTarget(column, box, node.clientHeight, 'top').left, within, behavior, pageNumber);
        return;
      }
      const next = neighbourColumn(pageNumber, index, columns.length, options.pages.length, forward);
      if (!next) {
        if (pageNumber !== active.pageNumber || index !== active.column) updateView({ ...active, pageNumber, column: index });
        options.bounce(forward);
        return;
      }
      const nextColumns = next.pageNumber === pageNumber ? columns : pageColumns(await layoutOf(next.pageNumber));
      if (!canStep(request, active, node) || (manual && options.readingPage() !== pageNumber)) return;
      if (!nextColumns || !unrotated(next.pageNumber)) {
        leave(null);
        options.onStructureChange(next.pageNumber);
        return;
      }
      const nextIndex = next.column < 0 ? nextColumns.length - 1 : next.column;
      const nextElement = options.slots.current?.[next.pageNumber - 1];
      if (!nextElement) return;
      const target = columnScrollTarget(nextColumns[nextIndex], pageBox(node, nextElement), node.clientHeight, forward ? 'top' : 'bottom');
      updateView({ ...active, pageNumber: next.pageNumber, column: nextIndex });
      options.scrollTo(target.left, target.top, behavior, next.pageNumber);
    })().finally(() => {
      if (stepping.current === request) stepping.current = null;
    });
    return true;
  });

  /** The menu command and Shift+W enter at a recent pointer, otherwise at the reading page. */
  const toggle = useEffectEvent((anchorAt: (x: number, y: number) => ZoomAnchor | null) => {
    if (options.deskOpen) return;
    const request = entry.current = {};
    if (current.current) {
      const frame = root.current?.getBoundingClientRect();
      leave(frame ? anchorAt(frame.left + frame.width / 2, frame.top + frame.height / 3) : null);
      return;
    }
    const pointer = lastPointer.current;
    const hovered = pointer && performance.now() - pointer.time < 10_000 ? anchorAt(pointer.x, pointer.y) : null;
    if (hovered) {
      void enter(request, Number(hovered.element.dataset.pageNumber), hovered).then((entered) => {
        const node = root.current;
        if (entered === false && node && isCurrentEntry(request, node, scale, options.fitMode)) {
          void enter(request, options.readingPage());
        }
      });
    } else void enter(request, options.readingPage());
  });

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') lastPointer.current = { x: event.clientX, y: event.clientY, time: performance.now() };
    };
    const clearPointer = () => { lastPointer.current = null; };
    const onKey = (event: KeyboardEvent) => {
      if (!current.current || !options.paging || event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      // Keys reach the window wherever focus is; only the active pane pages.
      if (getActiveReader() !== node || document.querySelector('dialog[open]')) return;
      // R34 · skim and second pass take the page keys in their pane.
      if ((getSkim() ?? getPass())?.paneId === node.dataset.windowId) return;
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement) || getAutoScroll().active) return;
      const forward = event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey);
      const backward = event.key === 'PageUp' || (event.key === ' ' && event.shiftKey);
      if ((forward || backward) && step(forward)) event.preventDefault();
    };
    node.addEventListener('pointermove', onPointer, { passive: true });
    node.addEventListener('pointerleave', clearPointer);
    // Capture, so a page key is taken before the browser or the reader shortcuts scroll a whole screen.
    window.addEventListener('keydown', onKey, true);
    return () => {
      node.removeEventListener('pointermove', onPointer);
      node.removeEventListener('pointerleave', clearPointer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [root, options.paging]);

  return { view, doubleTap, step, toggle };
}
