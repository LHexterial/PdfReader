import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import pageRenderCache, {
  desktopBitmapBudget, renderPageToBitmap, supportsBitmapCache, touchBitmapBudget,
} from '../../core/pdf/pageRenderCache';
import type { PageRenderKey } from '../../core/pdf/pageRenderCache';
import { rasterSize } from '../../core/pdf/render';
import pdfRenderScheduler from '../../core/pdf/renderScheduler';
import { rotateDimensions } from '../../core/pdf/zoom';
import type { OpenDocument } from '../../store/readerState';
import { isAnyPaneJumping, isAnyPaneScrolling, isAnyPaneZooming, isSplitResizing, subscribeScrollActivity, subscribeSplitResizing } from './scrollActivity';

export function buildWarmupOrder(totalPages: number, centerPage: number, limit = totalPages): number[] {
  const lastPage = Math.floor(totalPages);
  const count = Math.min(lastPage, Math.floor(limit));
  if (!Number.isFinite(lastPage) || !(count > 0)) return [];
  const center = Math.max(1, Math.min(lastPage, Math.trunc(centerPage) || 1));
  const order = [center];
  for (let offset = 1; order.length < count; offset++) {
    if (center + offset <= lastPage) order.push(center + offset);
    if (order.length < count && center - offset >= 1) order.push(center - offset);
  }
  return order;
}

function scheduleWarmupPage(
  doc: OpenDocument['pdfDoc'], key: PageRenderKey, scale: number, priority: number,
  beforeStore?: () => void,
) {
  const { pageNumber, rotation, dpr, suppressMarkupAnnotations } = key;
  return pdfRenderScheduler.schedule({
    getPriority: () => priority,
    async run(signal) {
      if (warmupBlocked() || pageRenderCache.hasBitmap(key)) return;
      const { bitmap, width, height } = await renderPageToBitmap(
        doc, pageNumber, scale, rotation, dpr, suppressMarkupAnnotations, signal,
      );
      if (signal.aborted || pageRenderCache.hasBitmap(key)) {
        bitmap.close?.();
        return;
      }
      beforeStore?.();
      pageRenderCache.setBitmap(key, bitmap, width, height);
    },
  });
}

function warmupBlocked() {
  return isAnyPaneScrolling() || isAnyPaneZooming() || isAnyPaneJumping() || isSplitResizing();
}

function subscribeWarmupActivity(listener: () => void) {
  const unsubscribeScroll = subscribeScrollActivity(listener);
  const unsubscribeResize = subscribeSplitResizing(listener);
  listener();
  return () => {
    unsubscribeScroll();
    unsubscribeResize();
  };
}

interface WarmupOptions {
  opened: OpenDocument;
  openTabCount?: number;
  windowCount?: number;
  scale: number;
  rotation: number;
  dpr: number;
  compactTouchUi: boolean;
  hasViewport: boolean;
  deskOpen: boolean;
  isScrolling: boolean;
  currentPage: number;
  reportedPage: React.RefObject<number>;
  navigationSequence: number;
  active: ReadonlySet<number>;
}

export function usePageWarmup({
  opened, openTabCount = 1, windowCount = 1, scale, rotation, dpr, compactTouchUi, hasViewport, deskOpen, isScrolling,
  currentPage, reportedPage, navigationSequence, active,
}: WarmupOptions) {
  const { instance: docInstance, pdfDoc, pages } = opened;
  const suppressMarkupAnnotations = Boolean(opened.docMeta.pdfAnnotationsSuppressed);
  const supported = supportsBitmapCache();
  const budget = compactTouchUi ? touchBitmapBudget : desktopBitmapBudget;
  const total = pages.length <= 20 ? pages.length : compactTouchUi ? 6 : 12;
  const [done, setDone] = useState(0);
  const pending = supported && pages.length > 1 && !pageRenderCache.isWarmedUp(docInstance);
  const blocking = pending && hasViewport && !deskOpen;
  const initialCenter = useRef<{ instance: number; page: number } | null>(null);
  const readCurrentPage = useEffectEvent(() => currentPage);
  const idleWork = useRef<{ start: () => void; stop: () => void } | null>(null);
  const idlePaused = useRef(false);
  const cancelIdle = useCallback(() => {
    if (idlePaused.current) return;
    idlePaused.current = true;
    idleWork.current?.stop();
  }, []);
  const resumeIdle = useCallback(() => {
    if (!idlePaused.current) return;
    idlePaused.current = false;
    idleWork.current?.start();
  }, []);

  useLayoutEffect(() => {
    pageRenderCache.setBudget(budget);
  }, [budget]);

  useLayoutEffect(() => {
    if (initialCenter.current?.instance !== docInstance) {
      initialCenter.current = { instance: docInstance, page: readCurrentPage() };
    }
    if (!blocking) return;
    setDone(0);
    const order = buildWarmupOrder(pages.length, initialCenter.current.page, total);
    const remaining = new Map(order.map((pageNumber, priority) => [pageNumber, priority]));
    let stopWork: (() => void) | undefined;
    function stop() {
      stopWork?.();
      stopWork = undefined;
    }
    const unsubscribe = subscribeWarmupActivity(() => {
      if (warmupBlocked()) {
        stop();
        return;
      }
      if (stopWork || !remaining.size) return;
      let live = true;
      const jobs = Array.from(remaining, ([pageNumber, priority]) => {
        const key = { docInstance, pageNumber, scaleKey: scale.toFixed(3), rotation, dpr, suppressMarkupAnnotations };
        const job = scheduleWarmupPage(pdfDoc, key, scale, priority);
        function finish() {
          if (!live) return;
          remaining.delete(pageNumber);
          if (!remaining.size) pageRenderCache.markWarmedUp(docInstance);
          setDone(order.length - remaining.size);
        }
        void job.promise.then(finish, finish);
        return job;
      });
      stopWork = () => {
        live = false;
        // Remove queued jobs before aborting the running jobs that free their slots.
        for (const job of jobs.reverse()) job.cancel();
      };
    });
    return () => {
      unsubscribe();
      stop();
    };
  }, [blocking, docInstance, pdfDoc, pages.length, total, scale, rotation, dpr, suppressMarkupAnnotations]);

  useLayoutEffect(() => {
    if (!supported || pending || !hasViewport || deskOpen || isScrolling) return;
    const center = reportedPage.current;
    const shareCount = Math.max(1, openTabCount, windowCount);
    const pageLimit = Math.max(compactTouchUi ? 6 : 8, Math.floor(budget.maxPages / shareCount));
    const byteLimit = Math.floor(budget.maxBytes / shareCount);
    const order = buildWarmupOrder(pages.length, center, pageLimit);
    const candidates: PageRenderKey[] = [];
    let bytes = 0;
    for (const pageNumber of order) {
      const { width, height } = rotateDimensions(pages[pageNumber - 1], rotation);
      const { pixelWidth, pixelHeight } = rasterSize(width * scale, height * scale, dpr);
      const pageBytes = pixelWidth * pixelHeight * 4;
      if (pageBytes > byteLimit) continue;
      if (bytes + pageBytes > byteLimit) break;
      bytes += pageBytes;
      candidates.push({ docInstance, pageNumber, scaleKey: scale.toFixed(3), rotation, dpr, suppressMarkupAnnotations });
    }

    let stopWork: (() => void) | undefined;
    function start() {
      if (stopWork || idlePaused.current || warmupBlocked()) return;
      let live = true;
      let next = 0;
      let cancelCallback: (() => void) | undefined;
      let job: ReturnType<typeof scheduleWarmupPage> | undefined;
      function queueNext() {
        if (!live) return;
        while (next < candidates.length) {
          const key = candidates[next++];
          // Mounted pages fill their own entries through the foreground renderer.
          if (active.has(key.pageNumber) || pageRenderCache.hasBitmap(key)) continue;
          const run = () => {
            if (!live) return;
            cancelCallback = undefined;
            job = scheduleWarmupPage(pdfDoc, key, scale, 100 + Math.abs(key.pageNumber - center), () => {
              // Give the pages in this window precedence over pages from earlier windows and scales.
              for (let index = candidates.length - 1; index >= 0; index--) pageRenderCache.getBitmap(candidates[index]);
            });
            void job.promise.then(queueNext, queueNext);
          };
          if (typeof window.requestIdleCallback === 'function') {
            const id = window.requestIdleCallback(run);
            cancelCallback = () => window.cancelIdleCallback?.(id);
          } else {
            const id = window.setTimeout(run, 150);
            cancelCallback = () => window.clearTimeout(id);
          }
          return;
        }
      }
      stopWork = () => {
        live = false;
        cancelCallback?.();
        job?.cancel();
      };
      queueNext();
    }
    function stop() {
      stopWork?.();
      stopWork = undefined;
    }
    idleWork.current = { start, stop };
    const unsubscribe = subscribeWarmupActivity(() => {
      if (warmupBlocked()) stop();
      else start();
    });
    return () => {
      unsubscribe();
      stop();
      idleWork.current = null;
    };
  }, [supported, pending, hasViewport, deskOpen, isScrolling, reportedPage, currentPage, navigationSequence,
    docInstance, pdfDoc, pages, budget, openTabCount, windowCount, compactTouchUi, scale, rotation, dpr,
    suppressMarkupAnnotations, active]);

  function skip() {
    pageRenderCache.markWarmedUp(docInstance);
    setDone(total);
  }

  return { pending, blocking, done, total, skip, cancelIdle, resumeIdle };
}
