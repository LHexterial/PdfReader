import { useEffect, useRef } from 'react';
import type { PassStop } from '../../../core/phase28Contracts';
import { loadPassColumns, planAnnotationPass } from '../../../core/pdf/passPlan';
import { denormalizeRect, normalizeRotation } from '../../../core/pdf/zoom';
import { endPass, getPass, getPassColors, setPassStop, showPassEmpty, subscribePass } from '../../../store/passView';
import type { OpenDocument } from '../../../store/readerState';
import type { useAnnotationActions } from '../../../store/useAnnotationStore';
import type { AnnotationColor, AnnotationRecord, NormalizedRect } from '../../../types';
import { openOverlay } from '../../../utils/presence';
import { getActiveReader } from '../../../utils/readerDom';
import { pauseAutoScroll } from '../autoScrollState';
import { isEditableTarget, pageBox, readingPosition, SKIP_CLICK, STEP_SETTLE_MS } from '../skim/pane';
import { setPassPlan } from './passSession';

export interface PassKeyDeps {
  /** The view rotation added to each page's own rotation. */
  rotation: number;
  goToPage(page: number, rect?: NormalizedRect, pulse?: boolean, instant?: boolean, windowId?: string,
    skipHistory?: boolean, anchorY?: number): void;
  /** The lookup popover is open. */
  lookupOpen(): boolean;
}

type Annotations = ReturnType<typeof useAnnotationActions>;

/** AnnotationLayer takes a click this far outside a mark. */
const HIT_PADDING = 4;
/** Controls whose own Escape or typing comes first. The chip's own buttons don't keep the reader in the pass. */
const TYPING = 'input, textarea, select, [contenteditable]';

function byPage<T extends { pageNumber: number }>(items: readonly T[]) {
  const pages = new Map<number, T[]>();
  for (const item of items) {
    const page = pages.get(item.pageNumber);
    if (page) page.push(item);
    else pages.set(item.pageNumber, [item]);
  }
  return pages;
}

/** Plans the pass from the live annotations, and takes the pane's keys and clicks while it runs. */
function install(paneId: string, node: HTMLElement, opened: OpenDocument, annotations: Annotations, deps: () => PassKeyDeps) {
  const documentId = opened.docMeta.id;
  const pageCount = opened.pages.length;
  const columns = new Map<number, Awaited<ReturnType<typeof loadPassColumns>>>();
  let stops: readonly PassStop[] = [];
  let records: readonly AnnotationRecord[] | undefined;
  let colors: readonly AnnotationColor[] | undefined;
  let ordered = 0;
  let live = true;
  /** Where the pass stands without a stop, and the scroll position that holds for. */
  let behind = 0;
  let behindAt = -Infinity;
  let settlesAt = 0;
  let walked = false;

  const current = () => live && getPass()?.paneId === paneId && node.isConnected;
  const indexNow = () => {
    const id = getPass()?.stop;
    return id === undefined ? -1 : stops.findIndex(stop => stop.id === id);
  };

  function refresh() {
    if (!current()) return;
    const snapshot = annotations.getSnapshot();
    if (snapshot.documentId !== documentId || !snapshot.ready) return;
    const nextColors = getPassColors(documentId);
    if (records === snapshot.annotations && colors === nextColors && ordered === columns.size) return;
    const filtered = colors !== nextColors && records !== undefined;
    records = snapshot.annotations;
    colors = nextColors;
    ordered = columns.size;
    if (!records.length) {
      // The last mark was deleted. The store calls this while it notifies, so the pass ends after it.
      queueMicrotask(() => {
        if (!current()) return;
        endPass();
        showPassEmpty(paneId);
      });
    }
    const index = indexNow();
    stops = planAnnotationPass({ annotations: records, colors, columnsOf: page => columns.get(page) });
    if (filtered && indexNow() < 0) {
      // Other marks now: the pass finds its place among them from the page.
      queueMicrotask(() => {
        if (!current() || indexNow() >= 0) return;
        setPassStop(undefined);
        findPlace();
      });
    } else if (index >= 0 && indexNow() < 0) {
      // The current mark is gone: the next step goes to the one that took its place.
      behind = Math.min(index, stops.length);
      behindAt = node.scrollTop;
      queueMicrotask(() => { if (current() && indexNow() < 0) setPassStop(undefined); });
    } else behind = Math.min(behind, stops.length);
    publish();
  }

  function publish() {
    const lit = new Set(stops.map(({ id }) => id));
    setPassPlan({
      stops, behind, walked, pages: byPage(stops),
      markers: byPage((records ?? []).filter(note => note.rects[0] && (note.kind === 'note' || (lit.has(note.id) && note.comment.trim())))),
    });
  }

  /** Reads the columns of the pages that need an order. True when a new one may have changed it. */
  async function order(...pages: (number | undefined)[]) {
    const wanted = [...new Set(pages)].filter((page): page is number => page !== undefined && !columns.has(page)
      && stops.filter(stop => stop.pageNumber === page).length > 1);
    await Promise.all(wanted.map(async page => { columns.set(page, await loadPassColumns(opened.pdfDoc, opened.instance, page)); }));
    if (wanted.length) refresh();
    return wanted.length > 0;
  }

  const shownRects = (stop: PassStop) => {
    const rotation = normalizeRotation((opened.pages[stop.pageNumber - 1]?.rotation ?? 0) + deps().rotation);
    return stop.rects.map(rect => denormalizeRect(rect, rotation));
  };
  const topOf = (stop: PassStop) => Math.min(...shownRects(stop).map(({ y }) => y));
  /** The mark on screen, in the viewport. */
  function bounds(stop: PassStop) {
    const page = node.querySelector(`.pdf-page[data-page-number="${stop.pageNumber}"]`)?.getBoundingClientRect();
    if (!page?.height) return;
    const rects = shownRects(stop);
    const left = page.left + Math.min(...rects.map(({ x }) => x)) * page.width;
    const right = page.left + Math.max(...rects.map(({ x, width }) => x + width)) * page.width;
    const top = page.top + Math.min(...rects.map(({ y }) => y)) * page.height;
    const bottom = page.top + Math.max(...rects.map(({ y, height }) => y + height)) * page.height;
    return new DOMRect(left, top, right - left, bottom - top);
  }
  function inView(stop: PassStop, whole = false) {
    const box = bounds(stop);
    if (!box) return false;
    const frame = node.getBoundingClientRect();
    const bottom = frame.top + node.clientHeight;
    return whole ? box.top >= frame.top && box.bottom <= bottom : box.bottom >= frame.top && box.top <= bottom;
  }

  /** A stop's place against the reading line, in pixels: negative above it. */
  function fromLine(stop: PassStop, line: { page: number; y: number }) {
    if (stop.pageNumber !== line.page) return stop.pageNumber < line.page ? -Infinity : Infinity;
    return (topOf(stop) - line.y) * (pageBox(node, line.page)?.height ?? 1);
  }

  function next(forward: boolean): PassStop | undefined {
    const index = indexNow();
    if (index >= 0 && (performance.now() < settlesAt || inView(stops[index]))) return stops[index + (forward ? 1 : -1)];
    if (index < 0 && Math.abs(node.scrollTop - behindAt) <= 2) return stops[forward ? behind : behind - 1];
    // The reader has moved on: the next mark is the first below the reading line, in reading order.
    const line = readingPosition(node, pageCount);
    const below = stops.findIndex(stop => fromLine(stop, line) > 4);
    // Past the last mark, as after finishing a paper, the pass starts from the first.
    if (forward) return stops[Math.max(0, below)];
    return stops.slice(0, below < 0 ? undefined : below).findLast(stop => fromLine(stop, line) < -4);
  }

  function land(stop: PassStop) {
    if (annotations.getSnapshot().activePopover) annotations.closePopover();
    const { page } = readingPosition(node, pageCount);
    const [rect] = stop.rects;
    // On a page wider than the pane, the whole column comes into view, so marks in one column don't sway.
    const column = columns.get(stop.pageNumber)?.find(({ left, right }) => rect.x + rect.width / 2 >= left && rect.x + rect.width / 2 <= right);
    if (!walked) {
      walked = true;
      publish();
    }
    setPassStop(stop.id);
    settlesAt = performance.now() + STEP_SETTLE_MS;
    deps().goToPage(stop.pageNumber, column ? { ...rect, x: column.left, width: column.right - column.left } : rect,
      undefined, undefined, paneId, page === stop.pageNumber, topOf(stop));
    annotations.focus(stop.id);
    void order(stops[stop.order + 1]?.pageNumber, stops[stop.order - 1]?.pageNumber);
  }

  async function step(forward: boolean) {
    if (!current()) return;
    await order(readingPosition(node, pageCount).page, stops[indexNow()]?.pageNumber);
    let target = next(forward);
    if (await order(target?.pageNumber)) target = next(forward);
    if (target && current()) land(target);
  }

  /** Started from a button or a menu, the page takes the keys, so Space doesn't press that button again. */
  function takeFocus() {
    const { activeElement } = document;
    if (activeElement && activeElement !== document.body && !node.contains(activeElement)) node.focus({ preventScroll: true });
  }

  /** The pass begins without moving the page. */
  async function begin() {
    takeFocus();
    refresh();
    const { page } = readingPosition(node, pageCount);
    await order(page, page - 1, page + 1);
    if (current() && indexNow() < 0) findPlace();
  }

  /** On the first mark in full view, or between the marks around the reading line. */
  function findPlace() {
    const first = stops.find(stop => inView(stop, true));
    if (first) return setPassStop(first.id);
    const line = readingPosition(node, pageCount);
    const below = stops.findIndex(stop => fromLine(stop, line) > 0);
    behind = below < 0 ? stops.length : below;
    behindAt = -Infinity;
    publish();
  }

  // Quick presses each take their step, in turn.
  let queue = begin().catch(() => undefined);
  const enqueue = (forward: boolean) => { queue = queue.then(() => step(forward)).catch(() => undefined); };

  const onKey = (event: KeyboardEvent) => {
    if (!current() || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (getActiveReader() !== node || document.querySelector('dialog[open]') || openOverlay('.shell-menu')) return;
    const { activeElement } = document;
    const take = () => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    if (event.key === 'Escape') {
      if (activeElement?.matches(TYPING) || annotations.getSnapshot().activePopover || deps().lookupOpen() || openOverlay('.peek-card')) return;
      take();
      endPass();
      return;
    }
    if (isEditableTarget(event.target) || isEditableTarget(activeElement)) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      const stop = stops[indexNow()];
      const box = stop && inView(stop) && bounds(stop);
      if (!box || annotations.getSnapshot().activePopover) return;
      take();
      const note = records?.find(({ id }) => id === stop.id);
      annotations.openPopover(stop.id, stop.pageNumber, box, note?.kind === 'note' || Boolean(stop.comment));
      return;
    }
    const forward = event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey);
    if (!forward && event.key !== 'PageUp' && event.key !== ' ') return;
    take();
    if (!event.repeat) enqueue(forward);
  };

  // A click on a lit mark goes back to reading there. Its card opens as it always does.
  const onClick = (event: MouseEvent) => {
    if (!current() || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const page = target?.closest<HTMLElement>('.pdf-page');
    if (!target || !page || !node.contains(page) || target.closest(SKIP_CLICK) || window.getSelection()?.isCollapsed === false) return;
    const box = page.getBoundingClientRect();
    if (stops.some(stop => stop.pageNumber === Number(page.dataset.pageNumber) && shownRects(stop).some(rect =>
      event.clientX >= box.left + rect.x * box.width - HIT_PADDING && event.clientX <= box.left + (rect.x + rect.width) * box.width + HIT_PADDING
      && event.clientY >= box.top + rect.y * box.height - HIT_PADDING && event.clientY <= box.top + (rect.y + rect.height) * box.height + HIT_PADDING))) endPass();
  };

  pauseAutoScroll();
  const unsubscribe = [annotations.subscribe(refresh), subscribePass(refresh)];
  // Capture, so the keys are taken before the browser, column paging and the reader shortcuts.
  window.addEventListener('keydown', onKey, true);
  node.addEventListener('click', onClick, true);
  return () => {
    live = false;
    unsubscribe.forEach(stop => stop());
    window.removeEventListener('keydown', onKey, true);
    node.removeEventListener('click', onClick, true);
    setPassPlan(null);
  };
}

export function usePassKeys(paneId: string, opened: OpenDocument, annotations: Annotations, deps: PassKeyDeps) {
  const latest = useRef(deps);
  useEffect(() => { latest.current = deps; });
  // The document's proxy and instance never change while it is open; its details may.
  const { pdfDoc, instance } = opened;
  const doc = useRef(opened);
  useEffect(() => { doc.current = opened; });
  useEffect(() => {
    const node = [...document.querySelectorAll<HTMLElement>('.reader-scroll')].find(n => n.dataset.windowId === paneId);
    return node && install(paneId, node, doc.current, annotations, () => latest.current);
  }, [paneId, pdfDoc, instance, annotations]);
}
