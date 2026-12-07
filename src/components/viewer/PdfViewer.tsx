import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { LoaderCircle } from 'lucide-react';
import { groupMatches } from '../../core/pdf/search';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import {
  clampScale, DEFAULT_ZOOM_STEP_PERCENT, fitScale, PAGE_GAP, PAGE_GAP_COMPACT, pageRowLength, rotateDimensions,
  STAGE_INSET, STAGE_INSET_COMPACT, stepScale,
} from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { LiveProgressSnapshot } from '../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import { clampPage, resolveAmbience } from '../../store/readerState';
import { RESUME_MARKER_MIN_Y, sampleReadingLineAnchor } from '../../core/reading/anchor';
import type { NavigationState, OpenDocument, WindowPreferencesPatch } from '../../store/readerState';
import { findLeaf } from '../../store/windowTree';
import type { ViewportAnchor } from '../../store/windowTree';
import type { ReaderPreferences, ReadingAnchor } from '../../types';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { prefersReducedMotion } from '../../utils/motion';
import { intersectionArea, mostVisiblePage, READING_LINE_RATIO, viewportBounds } from './geometry';
import type { Bounds } from './geometry';
import { ChapterCard } from './ChapterCard';
import { PdfPage } from './PdfPage';
import { ReadingLampLayer } from './ReadingLampLayer';
import type { PageLocator } from './ReadingLampLayer';
import { ReadingRuler } from './ReadingRuler';
import { effectiveLampMode, useAmbienceRuntime } from '../../store/ambienceRuntime';
import {
  clearPaneScrolling, clearPaneZooming, isPaneScrolling, isPaneZooming, isSplitResizing,
  markPaneScrolling, markPaneZooming, setLiveZoomScale, subscribeScrollActivity, subscribeSplitResizing,
} from './scrollActivity';
import { createSmoothWheelController } from './smoothWheel';
import { useHandPan } from './useHandPan';
import { usePageWarmup } from './usePageWarmup';
import { useTouchGestures, zoomScrollOffset } from './useTouchGestures';
import type { GestureZoom } from './useTouchGestures';

export { buildWarmupOrder } from './usePageWarmup';

const darkPaperStyles = { invert: 'night', dim: 'dim', white: 'white' } as const;
const noSearchMatches = [] as const;
const VISIBLE_MARGIN = 120;
export const SCROLL_IDLE_MS = 220;
export const ZOOM_IDLE_MS = 140;

export function canvasKeepAliveLimit(windowCount: number, compactTouchUi: boolean): number {
  if (compactTouchUi) return 4;
  if (windowCount <= 1) return 10;
  return windowCount === 2 ? 8 : 6;
}

function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'instant' : 'smooth';
}

type TrackingSource = 'scroll' | 'observer';

interface PageMetrics {
  number: number;
  width: number;
  height: number;
  leftOffset: number;
  topOffset: number;
}

interface RowMetrics {
  top: number;
  bottom: number;
  height: number;
  width: number;
  pages: PageMetrics[];
}

function pageBounds(row: RowMetrics, page: PageMetrics, width: number, topInset: number): Bounds {
  const left = (width - row.width) / 2 + page.leftOffset;
  const top = topInset + row.top + page.topOffset;
  return { left, right: left + page.width, top, bottom: top + page.height };
}

function firstIntersectingRow(rows: RowMetrics[], top: number) {
  let start = 0;
  let end = rows.length;
  while (start < end) {
    const middle = (start + end) >>> 1;
    if (rows[middle].bottom <= top) start = middle + 1;
    else end = middle;
  }
  return start;
}

function samePages(previous: ReadonlySet<number>, next: ReadonlySet<number>) {
  if (previous.size !== next.size) return false;
  for (const page of next) if (!previous.has(page)) return false;
  return true;
}

/** How long the "you were here" line stays before it is removed (matches §2.3 2.4s). */
const RESUME_MARKER_MS = 2400;

function chapterCardDepth(preferences: ReaderPreferences) {
  const { delights, chapterCardDepth: depth } = resolveAmbience(preferences);
  return delights ? depth : 0;
}

/** Lamp, ruler and fading-gloss settings, flattened so the selector stays shallow-comparable. */
function focusAmbience(preferences: ReaderPreferences) {
  const { lamp, ruler, fadingGloss } = resolveAmbience(preferences);
  return {
    storedLampMode: lamp.mode, lampDim: lamp.dim, fadingGloss,
    rulerEnabled: ruler.enabled, rulerLines: ruler.lines, rulerTint: ruler.tint,
  };
}

interface PdfViewerProps {
  opened: OpenDocument;
  openTabCount?: number;
  windowCount?: number;
  immersive?: boolean;
  onImmersiveTap?: () => void;
  windowId?: string;
  tabId?: string;
  isActiveWindow?: boolean;
  windowState?: {
    tabId?: string;
    preferences?: Partial<ReaderPreferences>;
    currentPage?: number;
    navigation?: NavigationState;
    viewport?: ViewportAnchor;
  };
  onFocusWindow?: (windowId: string) => void;
  onVisiblePage?: (page: number) => void;
  onEffectiveScale?: (scale: number) => void;
  onPreferencesPatch?: (patch: WindowPreferencesPatch) => void;
  onReportViewport?: (anchor: ViewportAnchor, readingAnchor?: ReadingAnchor) => void;
}

export const PdfViewer = memo(function PdfViewer({
  opened, openTabCount = 1, windowCount = 1, immersive, onImmersiveTap, windowId, tabId: viewerTabId, isActiveWindow, windowState,
  onFocusWindow, onVisiblePage, onEffectiveScale, onPreferencesPatch, onReportViewport,
}: PdfViewerProps) {
  const {
    setVisiblePage, setEffectiveScale, setPreferences, reportViewport, getWindowViewport, registerViewportReader,
    registerProgressReader, focusWindow, setWindowVisiblePage, setWindowEffectiveScale, setWindowPreferences,
  } = useReaderActions();
  const {
    deskOpen, id, tabId, activeWindow, navigation, currentPage, savedViewport, visibleMatches, activeMatchIndex,
    paper, fitMode, rotation, viewMode, doublePageCover, zoomStepPercent, scale: preferredScale, chapterCardDepth: cardDepth,
    storedLampMode, lampDim, rulerEnabled, rulerLines, rulerTint, fadingGloss,
  } = useReaderSelector(({ state }) => {
    const id = windowId ?? state.activeWindowId ?? undefined;
    const leaf = id ? findLeaf(state.windowTree, id) : undefined;
    const tabId = viewerTabId ?? windowState?.tabId ?? leaf?.tabId ?? state.activeTabId ?? undefined;
    const activeWindow = isActiveWindow ?? (!id || id === state.activeWindowId);
    const tab = activeWindow || !leaf ? state.tabs?.find((item) => item.tabId === tabId) : undefined;
    const search = tab?.search ?? state;
    const panePreferences = windowState?.preferences;
    const leafView = windowId ? leaf : undefined;
    const { preferences } = state;
    const theme = panePreferences?.theme ?? preferences.theme;
    const paper = theme === 'dark' ? darkPaperStyles[resolveDarkPaperMode({
      darkPaperMode: panePreferences?.darkPaperMode ?? preferences.darkPaperMode,
      darkPdfInvert: panePreferences?.darkPdfInvert ?? preferences.darkPdfInvert,
    })] : theme;
    const cover = panePreferences?.doublePageCover ?? leafView?.doublePageCover ?? preferences.doublePageCover;
    return {
      deskOpen: state.deskOpen, id, tabId, activeWindow,
      navigation: windowState?.navigation ?? leaf?.navigation ?? state.navigation,
      currentPage: windowState?.currentPage ?? leaf?.currentPage ?? state.currentPage,
      savedViewport: windowState?.viewport ?? (leaf ? leaf.viewport : tab?.viewport),
      visibleMatches: activeWindow ? search.searchMatches : noSearchMatches,
      activeMatchIndex: activeWindow ? search.activeMatchIndex : -1,
      paper,
      zoomStepPercent: preferences.zoomStepPercent ?? DEFAULT_ZOOM_STEP_PERCENT,
      scale: panePreferences?.scale ?? leafView?.effectiveScale ?? preferences.scale,
      fitMode: panePreferences?.fitMode ?? leafView?.fitMode ?? preferences.fitMode,
      rotation: panePreferences?.rotation ?? leafView?.rotation ?? preferences.rotation,
      viewMode: panePreferences?.viewMode ?? leafView?.viewMode ?? preferences.viewMode,
      doublePageCover: cover,
      chapterCardDepth: chapterCardDepth(preferences),
      ...focusAmbience(preferences),
    };
  }, shallowEqual);
  const ambienceRuntime = useAmbienceRuntime();
  const lampMode = effectiveLampMode(storedLampMode, ambienceRuntime);
  const ruler = useMemo(() => ({ enabled: rulerEnabled, lines: rulerLines, tint: rulerTint }),
    [rulerEnabled, rulerLines, rulerTint]);

  const visiblePageChanged = useCallback((page: number) => {
    if (onVisiblePage) onVisiblePage(page);
    else if (windowId && setWindowVisiblePage) setWindowVisiblePage(windowId, page);
    else setVisiblePage(page);
  }, [onVisiblePage, windowId, setWindowVisiblePage, setVisiblePage]);
  const effectiveScaleChanged = useCallback((scale: number) => {
    if (onEffectiveScale) onEffectiveScale(scale);
    else if (windowId && setWindowEffectiveScale) setWindowEffectiveScale(windowId, scale);
    else setEffectiveScale(scale);
  }, [onEffectiveScale, windowId, setWindowEffectiveScale, setEffectiveScale]);
  const preferencesChanged = (patch: WindowPreferencesPatch) => {
    if (onPreferencesPatch) onPreferencesPatch(patch);
    else if (windowId && setWindowPreferences) setWindowPreferences(windowId, patch);
    else setPreferences(patch);
  };
  const focusPane = () => {
    if (id && onFocusWindow) onFocusWindow(id);
    else if (windowId) focusWindow?.(windowId);
  };
  const lastViewport = useRef<ViewportAnchor>(undefined);
  const lastReadingAnchor = useRef<ReadingAnchor>(undefined);
  const pendingJumpAnchor = useRef<ReadingAnchor>(undefined);
  const [resumeMarker, setResumeMarker] = useState<{ page: number; y: number; key: number } | null>(null);
  const resumeShownFor = useRef<number | undefined>(undefined);
  useEffect(() => { setResumeMarker(null); }, [opened.instance]);
  useEffect(() => {
    if (!resumeMarker) return;
    const timer = window.setTimeout(() => setResumeMarker(null), RESUME_MARKER_MS);
    return () => window.clearTimeout(timer);
  }, [resumeMarker]);
  const canReportViewport = Boolean(onReportViewport || (typeof reportViewport === 'function' && id && tabId));
  const publishViewport = useCallback((viewport: ViewportAnchor, readingAnchor?: ReadingAnchor) => {
    lastViewport.current = viewport;
    if (readingAnchor) lastReadingAnchor.current = readingAnchor;
    if (onReportViewport) onReportViewport(viewport, readingAnchor);
    else reportViewport?.(id, tabId, viewport, readingAnchor);
  }, [onReportViewport, reportViewport, id, tabId]);
  const { t } = useI18n();
  const annotations = useAnnotationActions();
  const translations = useOptionalTranslationActions();
  const { compactTouchUi, maxDpr, preloadMarginPx } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const paneScrollKey = id ?? `viewer-${opened.instance}`;
  const keepAliveLimit = canvasKeepAliveLimit(windowCount, compactTouchUi);
  const pageCount = opened.pages.length;
  const stageInset = compactTouchUi ? STAGE_INSET_COMPACT : STAGE_INSET;
  const pageGap = compactTouchUi ? PAGE_GAP_COMPACT : PAGE_GAP;
  const coverPage = viewMode === 'double' && Boolean(doublePageCover);
  const root = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const slots = useRef<HTMLElement[]>([]);
  const [view, setView] = useState({ width: 0, height: 0, topInset: 0, dpr: window.devicePixelRatio || 1 });
  const [canvasPages, setCanvasPages] = useState(() => new Set([currentPage]));
  const [visiblePages, setVisiblePages] = useState(() => new Set<number>());
  const keepAliveOrder = useRef<number[]>([currentPage]);
  const canvasMembership = useRef(canvasPages);
  const visibleMembership = useRef(visiblePages);
  const near = useRef(new Set<number>());
  const scheduleTracking = useRef<((source: TrackingSource) => void) | undefined>(undefined);
  const markScrollActivity = useRef<(() => void) | undefined>(undefined);
  const lastNavigation = useRef<{ sequence: number; windowId?: string; tabId?: string; instance: number }>(undefined);
  const layout = useRef('');
  const programmaticScroll = useRef<ScrollBehavior | undefined>(undefined);
  const guardTimer = useRef<number | undefined>(undefined);
  const pendingMatch = useRef<{ id: string; behavior: ScrollBehavior } | null>(null);
  const anchor = useRef({ page: currentPage, y: 0, x: 0.5 });
  const zoomAnchor = useRef<{ element: HTMLElement; x: number; y: number; clientX: number; clientY: number } | null>(null);
  const liveZoom = useRef<{
    baseScale: number;
    targetScale: number;
    pageNumber: number;
    element: HTMLElement | undefined;
    fracX: number;
    fracY: number;
    baseScrollLeft: number;
    baseScrollTop: number;
    baseContentX: number;
    baseContentY: number;
    startClientX: number;
    startClientY: number;
    clientX: number;
    clientY: number;
    timer?: number;
  } | null>(null);
  const committedZoomScale = useRef<number | null>(null);
  const smoothWheel = useRef<ReturnType<typeof createSmoothWheelController>>(undefined);
  const reportedPage = useRef(currentPage);

  const matches = useMemo(() => groupMatches(visibleMatches), [visibleMatches]);
  const activeMatch = visibleMatches[activeMatchIndex];
  const rows = useMemo(() => {
    const pages = opened.pages.map((geometry, offset) => ({ geometry, number: offset + 1 }));
    const rows: (typeof pages)[] = [];
    for (let start = 0; start < pages.length;) {
      const end = start + pageRowLength(start, pages.length, viewMode, coverPage);
      rows.push(pages.slice(start, end));
      start = end;
    }
    return rows;
  }, [opened.pages, viewMode, coverPage]);
  const scale = useMemo(() => fitMode === 'manual'
    ? preferredScale
    : fitScale(opened.pages, {
      width: view.width - stageInset * 2,
      height: view.height - stageInset * 2,
    }, fitMode, viewMode, rotation, pageGap, coverPage), [
    fitMode, preferredScale, opened.pages, view.width, view.height, viewMode, rotation, coverPage, stageInset, pageGap,
  ]);
  const baseLayout = useMemo(() => {
    const rowTopBase: number[] = [];
    const byPage: Array<{
      rowIndex: number;
      colIndex: number;
      baseWidth: number;
      baseHeight: number;
      baseLeftOffset: number;
      rowBaseWidth: number;
      rowGapCount: number;
    }> = [];
    let cumHeight = 0;
    let maxSingleWidth = 0;
    let maxDoubleWidth = 0;
    rows.forEach((row, rowIndex) => {
      rowTopBase[rowIndex] = cumHeight;
      let leftBase = 0;
      let heightBase = 0;
      row.forEach(({ geometry, number }, colIndex) => {
        const rotated = rotateDimensions(geometry, rotation);
        byPage[number - 1] = {
          rowIndex, colIndex,
          baseWidth: rotated.width, baseHeight: rotated.height,
          baseLeftOffset: leftBase,
          rowBaseWidth: 0, rowGapCount: row.length - 1,
        };
        leftBase += rotated.width;
        heightBase = Math.max(heightBase, rotated.height);
      });
      for (const { number } of row) byPage[number - 1].rowBaseWidth = leftBase;
      if (row.length > 1) maxDoubleWidth = Math.max(maxDoubleWidth, leftBase);
      else maxSingleWidth = Math.max(maxSingleWidth, leftBase);
      cumHeight += heightBase;
    });
    return { rowTopBase, byPage, maxSingleWidth, maxDoubleWidth };
  }, [rows, rotation]);

  const pageBoxAtScale = useCallback((pageNumber: number, targetScale: number, clientWidth: number, topInset: number) => {
    const info = baseLayout.byPage[pageNumber - 1];
    if (!info) return null;
    const maxContentW = Math.max(
      baseLayout.maxSingleWidth * targetScale,
      baseLayout.maxDoubleWidth > 0 ? baseLayout.maxDoubleWidth * targetScale + pageGap : 0,
    ) + stageInset * 2;
    const contentW = Math.max(clientWidth, maxContentW);
    const rowW = info.rowBaseWidth * targetScale + info.rowGapCount * pageGap;
    const width = info.baseWidth * targetScale;
    const height = info.baseHeight * targetScale;
    const left = (contentW - rowW) / 2 + info.baseLeftOffset * targetScale + info.colIndex * pageGap;
    const top = topInset + stageInset + baseLayout.rowTopBase[info.rowIndex] * targetScale + info.rowIndex * pageGap;
    return { left, top, width, height, contentW };
  }, [baseLayout, pageGap, stageInset]);

  const metrics = useMemo(() => {
    let top = stageInset;
    let width = 0;
    const byPage: Array<{ row: RowMetrics; page: PageMetrics }> = [];
    const rowMetrics = rows.map((row) => {
      let left = 0;
      let height = 0;
      const pages = row.map(({ geometry, number }) => {
        const rotated = rotateDimensions(geometry, rotation);
        // Rows center the spread horizontally and align both pages at the top.
        const page = { number, width: rotated.width * scale, height: rotated.height * scale, leftOffset: left, topOffset: 0 };
        left += page.width + pageGap;
        height = Math.max(height, page.height);
        return page;
      });
      const metric = { top, bottom: top + height, height, width: left - pageGap, pages };
      width = Math.max(width, metric.width);
      top = metric.bottom + pageGap;
      for (const page of pages) byPage[page.number - 1] = { row: metric, page };
      return metric;
    });
    return { rowMetrics, byPage, minWidth: width + stageInset * 2 };
  }, [rows, scale, rotation, stageInset, pageGap]);
  const renderLayout = useRef({ metrics, view, scale });
  useLayoutEffect(() => {
    renderLayout.current = { metrics, view, scale };
  }, [metrics, view, scale]);

  const updatePageSets = useEffectEvent((nearTouches?: number[]) => {
    const node = root.current;
    if (!node) return;
    const busy = isPaneScrolling(paneScrollKey) || isPaneZooming(paneScrollKey);
    if (busy && !nearTouches?.length) return;
    for (const page of near.current) {
      if (page < 1 || page > pageCount) near.current.delete(page);
    }

    const touched = new Set<number>();
    for (const page of nearTouches ?? []) if (near.current.has(page)) touched.add(page);
    if (!busy) {
      const visible = new Set<number>();
      const { clientHeight } = node;
      const { rowMetrics } = metrics;
      if (!deskOpen && clientHeight) {
        const top = node.scrollTop - view.topInset - VISIBLE_MARGIN;
        const bottom = top + clientHeight + 2 * VISIBLE_MARGIN;
        for (let index = firstIntersectingRow(rowMetrics, top);
          index < rowMetrics.length && rowMetrics[index].top < bottom; index++) {
          const row = rowMetrics[index];
          for (const page of row.pages) {
            const pageTop = row.top + page.topOffset;
            if (pageTop < bottom && pageTop + page.height > top) visible.add(page.number);
          }
        }
      }
      if (!deskOpen && !visible.size) for (const page of near.current) visible.add(page);
      if (!samePages(visibleMembership.current, visible)) {
        visibleMembership.current = visible;
        setVisiblePages(visible);
      }
      for (const page of visible) {
        touched.delete(page);
        touched.add(page);
      }
    }

    const order = keepAliveOrder.current.filter((page) => !touched.has(page)
      && (busy || (page >= 1 && page <= pageCount)));
    for (const page of touched) order.push(page);
    const canvases = new Set(order);
    if (!busy) {
      for (const page of order) {
        if (canvases.size <= keepAliveLimit) break;
        if (!near.current.has(page) && !visibleMembership.current.has(page)) canvases.delete(page);
      }
    }
    keepAliveOrder.current = busy ? order : order.filter((page) => canvases.has(page));
    if (!samePages(canvasMembership.current, canvases)) {
      canvasMembership.current = canvases;
      setCanvasPages(canvases);
    }
  });

  const getRenderPriority = useCallback((number: number) => {
    const node = root.current;
    const { metrics, view } = renderLayout.current;
    const entry = metrics.byPage[number - 1];
    if (node && entry && view.width && view.height) {
      const left = node.scrollLeft;
      const top = node.scrollTop;
      const viewport = { left, right: left + view.width, top, bottom: top + view.height };
      const bounds = pageBounds(entry.row, entry.page, Math.max(view.width, metrics.minWidth), view.topInset);
      if (intersectionArea(bounds, viewport) > 0) return 0;
    }
    return Math.min(10, 1 + Math.abs(number - reportedPage.current));
  }, []);

  function getZoomAnchor(clientX: number, clientY: number) {
    const hit = document.elementFromPoint?.(clientX, clientY)?.closest<HTMLElement>('.pdf-page');
    const element = hit && stack.current?.contains(hit) ? hit : slots.current[reportedPage.current - 1];
    const bounds = element?.getBoundingClientRect();
    return bounds?.width && bounds.height
      ? { element, x: (clientX - bounds.left) / bounds.width, y: (clientY - bounds.top) / bounds.height }
      : null;
  }

  function gestureZoom(zoom: GestureZoom, from: { x: number; y: number }, to: typeof from) {
    const point = getZoomAnchor(from.x, from.y);
    zoomAnchor.current = point && { ...point, clientX: to.x, clientY: to.y };
    preferencesChanged(zoom);
  }

  const clearProgrammaticTracking = useCallback(() => {
    programmaticScroll.current = undefined;
    pendingJumpAnchor.current = undefined;
    pendingMatch.current = null;
    window.clearTimeout(guardTimer.current);
  }, []);
  const releaseTracking = useCallback(() => {
    smoothWheel.current?.cancel();
    clearProgrammaticTracking();
  }, [clearProgrammaticTracking]);

  useHandPan(root, !deskOpen, releaseTracking);
  useTouchGestures({
    root, stack, enabled: compactTouchUi, scale, fitMode, onZoom: gestureZoom, onImmersiveTap,
    canTap: () => {
      const selection = window.getSelection();
      const { activeTool, activePopover } = annotations.getSnapshot();
      return (!selection || selection.isCollapsed) && !translations?.getSnapshot().popoverOpen
        && activeTool === 'select' && !activePopover;
    },
  });

  useLayoutEffect(() => {
    const node = root.current!;
    let measureDeferred = false;
    const measure = () => {
      if (isSplitResizing()) {
        measureDeferred = true;
        return;
      }
      measureDeferred = false;
      const next = {
        width: node.clientWidth, height: node.clientHeight, dpr: window.devicePixelRatio || 1,
        topInset: immersive ? Number.parseFloat(getComputedStyle(node).paddingTop) || 0 : 0,
      };
      if (!next.width || !next.height) return;
      setView((previous) => previous.width === next.width && previous.height === next.height
        && previous.topInset === next.topInset && previous.dpr === next.dpr ? previous : next);
    };
    let density: MediaQueryList;
    function trackDensity() {
      density?.removeEventListener('change', trackDensity);
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      density.addEventListener('change', trackDensity);
      measure();
    }
    trackDensity();
    const resize = new ResizeObserver(measure);
    resize.observe(node);
    const unsubscribe = subscribeSplitResizing(() => {
      if (isSplitResizing()) measureDeferred = true;
      else if (measureDeferred) measure();
    });
    return () => {
      unsubscribe();
      density.removeEventListener('change', trackDensity);
      resize.disconnect();
    };
  }, [immersive]);

  useLayoutEffect(() => {
    const node = root.current!;
    const elements = Array.from(stack.current!.querySelectorAll<HTMLElement>('[data-page-number]'));
    slots.current = elements;
    const observer = new IntersectionObserver((entries) => {
      const touched: number[] = [];
      for (const entry of entries) {
        const number = Number((entry.target as HTMLElement).dataset.pageNumber);
        if (entry.isIntersecting) {
          near.current.add(number);
          touched.push(number);
        } else near.current.delete(number);
      }
      updatePageSets(touched);
      scheduleTracking.current?.('observer');
    }, { root: node, rootMargin: `${preloadMarginPx}px 0px` });
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [rows, preloadMarginPx]);

  useLayoutEffect(() => {
    if (!deskOpen && view.width && view.height) effectiveScaleChanged(scale);
  }, [deskOpen, scale, view.width, view.height, effectiveScaleChanged]);

  const beginProgrammaticScroll = useCallback((behavior: ScrollBehavior) => {
    smoothWheel.current?.cancel();
    programmaticScroll.current = behavior;
    if (behavior === 'smooth') markScrollActivity.current?.();
    window.clearTimeout(guardTimer.current);
    guardTimer.current = window.setTimeout(() => {
      programmaticScroll.current = undefined;
      pendingJumpAnchor.current = undefined;
    }, behavior === 'instant' ? 120 : 850);
  }, []);

  const onMatchReady = useCallback((id: string, mark: HTMLElement) => {
    const pending = pendingMatch.current;
    if (!activeWindow || pending?.id !== id || !mark.isConnected) return;
    const node = root.current!;
    const page = mark.closest<HTMLElement>('[data-page-number]')!;
    const pageNumber = Number(page.dataset.pageNumber) || reportedPage.current;
    const box = page.getBoundingClientRect();
    const stage = viewportBounds(node);
    const markBox = mark.getBoundingClientRect();
    const y = box.height <= node.clientHeight - 2 * stageInset
      ? box.top - stageInset
      : Math.max(box.top - stageInset, markBox.top - node.clientHeight * 0.35);
    const markVisible = markBox.left >= stage.left && markBox.right <= stage.right;
    const pageDocTop = node.scrollTop + box.top - stage.top;
    const targetTop = node.scrollTop + y - stage.top;
    pendingMatch.current = null;
    beginProgrammaticScroll(pending.behavior);
    node.scrollTo({
      top: targetTop,
      left: node.scrollLeft + (markVisible ? 0 : (markBox.left + markBox.right - stage.left - stage.right) / 2),
      behavior: pending.behavior,
    });
    const destScrollTop = pending.behavior === 'instant'
      ? node.scrollTop
      : Math.max(0, node.scrollHeight > node.clientHeight
        ? Math.min(targetTop, node.scrollHeight - node.clientHeight)
        : targetTop);
    const destAnchor: ReadingAnchor | undefined = box.height > 0
      ? (pageNumber === 1 && destScrollTop <= 1
        ? { page: 1, y: 0 }
        : {
          page: pageNumber,
          y: Math.round(Math.max(0, Math.min(1,
            (destScrollTop + node.clientHeight * READING_LINE_RATIO - pageDocTop) / box.height,
          )) * 10_000) / 10_000,
        })
      : undefined;
    lastReadingAnchor.current = destAnchor;
    pendingJumpAnchor.current = pending.behavior === 'smooth' ? destAnchor : undefined;
    if (pending.behavior === 'instant' && canReportViewport) {
      const topY = box.height > 0 ? Math.max(0, Math.min(1, (node.scrollTop + stageInset - pageDocTop) / box.height)) : 0;
      anchor.current = { page: pageNumber, y: topY, x: anchor.current.x };
      publishViewport(
        { ...anchor.current, scrollTop: node.scrollTop, scrollLeft: node.scrollLeft, layoutSignature: layout.current },
        destAnchor,
      );
    }
  }, [activeWindow, beginProgrammaticScroll, canReportViewport, publishViewport, stageInset]);

  useLayoutEffect(() => {
    if (deskOpen || !view.width || !view.height) return;
    const node = root.current!;
    const pageStack = stack.current;
    const finishedLiveZoom = committedZoomScale.current !== null && Math.abs(scale - committedZoomScale.current) < 1e-6;
    if (finishedLiveZoom) {
      committedZoomScale.current = null;
      delete node.dataset.zooming;
      pageStack?.style.removeProperty('--zoom-scale');
      setLiveZoomScale(paneScrollKey, undefined);
    } else if (liveZoom.current && liveZoom.current.baseScale !== scale) {
      window.clearTimeout(liveZoom.current.timer);
      liveZoom.current = null;
      committedZoomScale.current = null;
      delete node.dataset.zooming;
      pageStack?.style.removeProperty('--zoom-scale');
      setLiveZoomScale(paneScrollKey, undefined);
      clearPaneZooming(paneScrollKey);
    }
    const signature = `${scale}:${rotation}:${viewMode}:${coverPage}:${view.width}:${view.height}:${stageInset}:${pageGap}:${view.topInset}`;
    const reportCurrentViewport = () => publishViewport({
      ...anchor.current, scrollTop: node.scrollTop, scrollLeft: node.scrollLeft, layoutSignature: signature,
    });
    const previous = lastNavigation.current;
    const jumped = !previous || previous.sequence !== navigation.sequence
      || previous.windowId !== id || previous.tabId !== tabId || previous.instance !== opened.instance;
    if (!activeWindow) pendingMatch.current = null;
    const zoom = zoomAnchor.current;
    zoomAnchor.current = null;
    if (!jumped && zoom?.element.isConnected) {
      const page = zoom.element.getBoundingClientRect();
      const offset = zoomScrollOffset(
        { x: node.scrollLeft, y: node.scrollTop },
        { x: page.left + page.width * zoom.x, y: page.top + page.height * zoom.y },
        { x: zoom.clientX, y: zoom.clientY },
      );
      layout.current = signature;
      pendingMatch.current = null;
      beginProgrammaticScroll('instant');
      node.scrollTo({ left: node.scrollWidth > node.clientWidth ? offset.x : 0, top: offset.y, behavior: 'instant' });
      if (finishedLiveZoom) clearPaneZooming(paneScrollKey);
      return;
    }
    if (finishedLiveZoom) clearPaneZooming(paneScrollKey);
    if (!jumped && signature === layout.current) return;
    const initial = !layout.current;
    // Restructuring the split tree can remount a viewer with a more recent live position.
    const liveViewport = initial ? getWindowViewport?.(id, tabId) : undefined;
    const restoredViewport = liveViewport
      ?? (jumped && navigation.restoreViewport && !navigation.rect && !navigation.matchId ? savedViewport : undefined);
    const matchId = activeWindow && !restoredViewport ? navigation.matchId : null;
    if (restoredViewport?.layoutSignature === signature && typeof restoredViewport.scrollTop === 'number') {
      const { page, y, x, scrollTop, scrollLeft = 0 } = restoredViewport;
      lastNavigation.current = { sequence: navigation.sequence, windowId: id, tabId, instance: opened.instance };
      layout.current = signature;
      pendingMatch.current = null;
      anchor.current = { page, y, x };
      reportedPage.current = page;
      beginProgrammaticScroll('instant');
      node.scrollTo({ top: scrollTop, left: scrollLeft, behavior: 'instant' });
      if (canReportViewport) reportCurrentViewport();
      return;
    }
    const point = restoredViewport
      ? { page: clampPage(restoredViewport.page, opened.pages.length), y: restoredViewport.y, x: restoredViewport.x }
      : jumped ? { page: currentPage, y: 0, x: 0.5 } : anchor.current;
    const target = slots.current[point.page - 1];
    if (!target) return;
    const stage = viewportBounds(node);
    const page = target.getBoundingClientRect();
    const behavior = jumped && !restoredViewport && !initial && !navigation.instant ? scrollBehavior() : 'instant';
    lastNavigation.current = { sequence: navigation.sequence, windowId: id, tabId, instance: opened.instance };
    layout.current = signature;
    if (jumped) {
      anchor.current = point;
      reportedPage.current = point.page;
      pendingMatch.current = matchId ? { id: matchId, behavior } : null;
    }
    const readingMark = matchId && jumped ? target.querySelector<HTMLElement>('.pdf-match.active') : null;
    if (readingMark && matchId) {
      onMatchReady(matchId, readingMark);
      return;
    }
    beginProgrammaticScroll(behavior);
    const rect = jumped && !restoredViewport && navigation.rect
      ? denormalizeRect(navigation.rect, opened.pages[point.page - 1].rotation + rotation)
      : undefined;
    const isResume = Boolean(restoredViewport?.resume);
    const pageDocTop = node.scrollTop + page.top - stage.top;
    const x = rect ? rect.x + rect.width / 2 : point.x;
    const targetTop = isResume
      ? (point.page === 1 && point.y <= 0
        ? 0
        : Math.max(0, pageDocTop + page.height * point.y - node.clientHeight * READING_LINE_RATIO))
      : pageDocTop - stageInset + (rect && page.height > node.clientHeight - 2 * stageInset
        ? Math.max(0, (rect.y + rect.height / 2) * page.height - node.clientHeight * .35)
        : page.height * point.y);
    const horizontal = restoredViewport || page.left < stage.left || page.right > stage.right
      ? page.left + page.width * x - (stage.left + stage.right) / 2
      : 0;
    node.scrollTo({
      top: targetTop,
      left: node.scrollLeft + horizontal,
      behavior,
    });
    const destScrollTop = behavior === 'instant'
      ? node.scrollTop
      : Math.max(0, node.scrollHeight > node.clientHeight
        ? Math.min(targetTop, node.scrollHeight - node.clientHeight)
        : targetTop);
    const destAnchor: ReadingAnchor | undefined = isResume
      ? { page: point.page, y: point.y }
      : page.height > 0
        ? (point.page === 1 && destScrollTop <= 1
          ? { page: 1, y: 0 }
          : {
            page: point.page,
            y: Math.round(Math.max(0, Math.min(1,
              (destScrollTop + node.clientHeight * READING_LINE_RATIO - pageDocTop) / page.height,
            )) * 10_000) / 10_000,
          })
        : undefined;
    lastReadingAnchor.current = destAnchor;
    pendingJumpAnchor.current = behavior === 'smooth' ? destAnchor : undefined;
    if (isResume && page.height > 0) {
      // Keep anchor.current as a top-of-viewport offset so subsequent zoom/resize preserves the viewport accurately.
      const topY = Math.max(0, Math.min(1, (node.scrollTop + stageInset - pageDocTop) / page.height));
      anchor.current = { page: point.page, y: topY, x: point.x };
      if (resumeShownFor.current !== opened.instance && point.y > RESUME_MARKER_MIN_Y) {
        resumeShownFor.current = opened.instance;
        setResumeMarker({ page: point.page, y: point.y, key: navigation.sequence });
      }
    }
    if (behavior === 'instant' && canReportViewport) {
      publishViewport(
        { ...anchor.current, scrollTop: node.scrollTop, scrollLeft: node.scrollLeft, layoutSignature: signature },
        destAnchor,
      );
    }
  }, [deskOpen, activeWindow, navigation, currentPage, savedViewport, getWindowViewport, scale, rotation, viewMode, coverPage, view, opened.pages,
    opened.instance, id, tabId, beginProgrammaticScroll, onMatchReady, stageInset, pageGap, canReportViewport, publishViewport]);

  const dpr = Math.min(view.dpr, maxDpr);
  const hasViewport = view.width > 0 && view.height > 0;
  const pageLocator = useMemo<PageLocator>(() => ({
    rowPagesAt(offsetY) {
      const node = root.current;
      const { metrics: current, view: currentView } = renderLayout.current;
      if (!node) return [];
      const { rowMetrics } = current;
      const index = Math.min(rowMetrics.length - 1,
        firstIntersectingRow(rowMetrics, node.scrollTop + offsetY - currentView.topInset));
      return index >= 0 ? rowMetrics[index].pages.map(({ number }) => number) : [];
    },
    getPageElement: (pageNumber) => slots.current[pageNumber - 1],
  }), []);
  const ambienceLayoutKey = `${scale}:${rotation}:${viewMode}:${coverPage}:${view.width}x${view.height}:${view.topInset}`;
  const readingPageMark = useRef<HTMLElement | undefined>(undefined);
  /** Marks the page under the reading line for the paper-depth shadow (a DOM attribute, no React render). */
  const markReadingPage = (pageNumber: number) => {
    const element = slots.current[pageNumber - 1];
    if (element === readingPageMark.current) return;
    readingPageMark.current?.removeAttribute('data-reading-page');
    element?.setAttribute('data-reading-page', '');
    readingPageMark.current = element;
  };
  const { pending, blocking, done, total, skip, cancelIdle, resumeIdle } = usePageWarmup({
    opened, openTabCount, windowCount, scale, rotation, dpr, compactTouchUi, hasViewport,
    deskOpen, isScrolling: false, currentPage, reportedPage, navigationSequence: navigation.sequence, active: canvasPages,
  });

  const clearLiveZoomDom = useCallback((node: HTMLElement | null, pageStack: HTMLElement | null) => {
    if (node) delete node.dataset.zooming;
    pageStack?.style.removeProperty('--zoom-scale');
    setLiveZoomScale(paneScrollKey, undefined);
  }, [paneScrollKey]);

  const commitLiveZoom = useEffectEvent(() => {
    const zoom = liveZoom.current;
    if (!zoom) {
      if (committedZoomScale.current === null) {
        clearLiveZoomDom(root.current, stack.current);
        clearPaneZooming(paneScrollKey);
      }
      return;
    }
    window.clearTimeout(zoom.timer);
    liveZoom.current = null;
    if (zoom.targetScale === zoom.baseScale && fitMode === 'manual') {
      committedZoomScale.current = null;
      clearLiveZoomDom(root.current, stack.current);
      clearPaneZooming(paneScrollKey);
      return;
    }
    committedZoomScale.current = zoom.targetScale;
    zoomAnchor.current = zoom.element ? {
      element: zoom.element, x: zoom.fracX, y: zoom.fracY, clientX: zoom.clientX, clientY: zoom.clientY,
    } : null;
    // Keep zooming active through the synchronous React commit so PdfPage skips button-zoom delay
    // and starts off-main-thread rasterization immediately once PdfViewer's commit useLayoutEffect runs.
    markPaneZooming(paneScrollKey, ZOOM_IDLE_MS);
    preferencesChanged({ fitMode: 'manual', scale: zoom.targetScale });
  });

  const onZoomWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const { deltaMode, deltaY, clientX, clientY } = event;
    const node = root.current;
    const pageStack = stack.current;
    if (!deltaY || !node || !pageStack) return;

    const current = liveZoom.current?.targetScale ?? scale;
    const nextScale = deltaMode === 0 && Math.abs(deltaY) < 40
      ? clampScale(Math.round(current * Math.exp(-deltaY * 0.008) * 1000) / 1000)
      : stepScale(current, deltaY < 0 ? 1 : -1, zoomStepPercent);
    if (!liveZoom.current) {
      if (nextScale === current && fitMode === 'manual') {
        markPaneZooming(paneScrollKey, ZOOM_IDLE_MS);
        cancelIdle();
        return;
      }
      const point = getZoomAnchor(clientX, clientY);
      const pageNumber = Number(point?.element.dataset.pageNumber) || reportedPage.current;
      const fracX = point?.x ?? 0.5;
      const fracY = point?.y ?? 0;
      const baseBox = pageBoxAtScale(pageNumber, scale, node.clientWidth, view.topInset);
      liveZoom.current = {
        baseScale: scale,
        targetScale: nextScale,
        pageNumber,
        element: point?.element,
        fracX,
        fracY,
        baseScrollLeft: node.scrollLeft,
        baseScrollTop: node.scrollTop,
        baseContentX: baseBox ? baseBox.left + baseBox.width * fracX : 0,
        baseContentY: baseBox ? baseBox.top + baseBox.height * fracY : 0,
        startClientX: clientX,
        startClientY: clientY,
        clientX,
        clientY,
      };
    }

    const zoom = liveZoom.current;
    if (clientX !== zoom.clientX || clientY !== zoom.clientY) {
      const prevBox = pageBoxAtScale(zoom.pageNumber, zoom.targetScale, node.clientWidth, view.topInset);
      if (prevBox && prevBox.width > 0 && prevBox.height > 0) {
        zoom.fracX += (clientX - zoom.clientX) / prevBox.width;
        zoom.fracY += (clientY - zoom.clientY) / prevBox.height;
        zoom.baseContentX = prevBox.left + prevBox.width * zoom.fracX;
        zoom.baseContentY = prevBox.top + prevBox.height * zoom.fracY;
        zoom.baseScrollLeft = node.scrollLeft;
        zoom.baseScrollTop = node.scrollTop;
        zoom.startClientX = clientX;
        zoom.startClientY = clientY;
      }
    }
    zoom.targetScale = nextScale;
    zoom.clientX = clientX;
    zoom.clientY = clientY;
    node.dataset.zooming = 'true';
    pageStack.style.setProperty('--zoom-scale', String(nextScale));
    setLiveZoomScale(paneScrollKey, nextScale);

    const nextBox = pageBoxAtScale(zoom.pageNumber, nextScale, node.clientWidth, view.topInset);
    if (nextBox) {
      const deltaYScroll = (nextBox.top + nextBox.height * zoom.fracY) - zoom.baseContentY - (clientY - zoom.startClientY);
      const deltaXScroll = (nextBox.left + nextBox.width * zoom.fracX) - zoom.baseContentX - (clientX - zoom.startClientX);
      const overflowX = nextBox.contentW > node.clientWidth || node.scrollWidth > node.clientWidth;
      beginProgrammaticScroll('instant');
      node.scrollTo({
        left: overflowX ? Math.max(0, zoom.baseScrollLeft + deltaXScroll) : 0,
        top: Math.max(0, zoom.baseScrollTop + deltaYScroll),
        behavior: 'instant',
      });
    }

    markPaneZooming(paneScrollKey, ZOOM_IDLE_MS + 60);
    cancelIdle();
    window.clearTimeout(zoom.timer);
    zoom.timer = window.setTimeout(commitLiveZoom, ZOOM_IDLE_MS);
  });
  const endWheelZoom = useEffectEvent(() => commitLiveZoom());

  useLayoutEffect(() => {
    if (hasViewport) updatePageSets();
  }, [hasViewport, metrics, view, navigation.sequence, pageCount, keepAliveLimit, deskOpen]);

  const readViewportSnapshot = useCallback((source: TrackingSource, onlyUnreported = false): {
    viewport: ViewportAnchor;
    readingAnchor?: ReadingAnchor;
  } | undefined => {
    const node = root.current;
    if (!node || deskOpen) return;
    const { clientWidth, clientHeight, scrollTop, scrollLeft } = node;
    if (!clientWidth || !clientHeight) return;
    const previous = lastViewport.current;
    // A stationary viewport may have a newer anchor from an explicit navigation or report.
    if (onlyUnreported && previous?.scrollTop === scrollTop && previous.scrollLeft === scrollLeft
      && previous.layoutSignature === layout.current) return;
    const viewport = { top: scrollTop, bottom: scrollTop + clientHeight, left: scrollLeft, right: scrollLeft + clientWidth };
    const { metrics, view } = renderLayout.current;
    const width = Math.max(clientWidth, metrics.minWidth);
    const { rowMetrics, byPage } = metrics;
    const start = firstIntersectingRow(rowMetrics, viewport.top - view.topInset);

    const candidates: Array<[number, Bounds]> = [];
    for (let index = start; index < rowMetrics.length && rowMetrics[index].top + view.topInset < viewport.bottom; index++) {
      const row = rowMetrics[index];
      for (const page of row.pages) candidates.push([page.number, pageBounds(row, page, width, view.topInset)]);
    }

    let winner = mostVisiblePage(candidates, viewport, reportedPage.current);
    if (source === 'observer' && scrollTop === 0 && near.current.size
      && !candidates.some(([number, box]) => near.current.has(number) && intersectionArea(box, viewport) > 0)) {
      // Mock observers can move visibility without changing jsdom's scroll offsets.
      const observed: Array<[number, Bounds]> = [];
      for (const number of near.current) {
        const element = slots.current[number - 1];
        if (element) observed.push([number, element.getBoundingClientRect()]);
      }
      winner = mostVisiblePage(observed, viewportBounds(node), reportedPage.current);
    }
    const page = !programmaticScroll.current && winner ? winner : reportedPage.current;
    const entry = byPage[page - 1];
    if (!entry?.page.height || !entry.page.width) return;
    const box = pageBounds(entry.row, entry.page, width, view.topInset);
    const readingCandidates = candidates.length ? candidates : [[page, box] as const];
    const readingAnchor = programmaticScroll.current === 'smooth'
      ? undefined
      : sampleReadingLineAnchor(readingCandidates, { scrollTop, scrollLeft, clientWidth, clientHeight }, READING_LINE_RATIO, page);
    return {
      viewport: {
        page,
        y: Math.max(0, Math.min(1, (scrollTop + stageInset - box.top) / entry.page.height)),
        x: Math.max(0, Math.min(1, (scrollLeft + clientWidth / 2 - box.left) / entry.page.width)),
        scrollTop, scrollLeft, layoutSignature: layout.current,
      },
      readingAnchor,
    };
  }, [deskOpen, stageInset]);

  const track = useEffectEvent((source: TrackingSource, reportOnly = false) => {
    if (reportOnly && !canReportViewport) return;
    const snapshot = readViewportSnapshot(source);
    if (!snapshot) return;
    const { viewport, readingAnchor } = snapshot;
    const { page, x, y } = viewport;
    if (!reportOnly && page !== reportedPage.current) {
      reportedPage.current = page;
      visiblePageChanged(page);
    }
    anchor.current = { page, x, y };
    markReadingPage(readingAnchor?.page ?? page);
    if (canReportViewport) publishViewport(viewport, readingAnchor);
  });

  const readLiveViewport = useCallback(() => {
    if (!layout.current) return undefined;
    const snapshot = readViewportSnapshot('scroll', true);
    if (snapshot) {
      lastViewport.current = snapshot.viewport;
      if (snapshot.readingAnchor) lastReadingAnchor.current = snapshot.readingAnchor;
    }
    return snapshot?.viewport;
  }, [readViewportSnapshot]);

  const readLiveProgress = useCallback((): LiveProgressSnapshot | undefined => {
    const node = root.current;
    if (!node || !layout.current || deskOpen) return undefined;
    const zoom = liveZoom.current;
    const activeScale = zoom?.targetScale ?? committedZoomScale.current ?? renderLayout.current.scale;
    // During an active live Ctrl+wheel zoom, compute both page and 38% reading line in the live zoomed layout.
    if (zoom && node.clientWidth > 0 && node.clientHeight > 0) {
      const { scrollTop, scrollLeft, clientWidth, clientHeight } = node;
      const topInset = renderLayout.current.view.topInset;
      const viewport = { top: scrollTop, bottom: scrollTop + clientHeight, left: scrollLeft, right: scrollLeft + clientWidth };
      const scaledCandidates: Array<[number, Bounds]> = [];
      for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
        const box = pageBoxAtScale(pageNum, zoom.targetScale, clientWidth, topInset);
        if (!box) continue;
        const bottom = box.top + box.height;
        if (bottom <= viewport.top) continue;
        if (box.top >= viewport.bottom) break;
        scaledCandidates.push([pageNum, { left: box.left, right: box.left + box.width, top: box.top, bottom }]);
      }
      const winner = mostVisiblePage(scaledCandidates, viewport, reportedPage.current) ?? reportedPage.current;
      const fallback = !scaledCandidates.length ? pageBoxAtScale(winner, zoom.targetScale, clientWidth, topInset) : null;
      const candidates = scaledCandidates.length
        ? scaledCandidates
        : fallback
          ? [[winner, { left: fallback.left, right: fallback.left + fallback.width, top: fallback.top, bottom: fallback.top + fallback.height }] as const]
          : [];
      const readingAnchor = sampleReadingLineAnchor(
        candidates, { scrollTop, scrollLeft, clientWidth, clientHeight }, READING_LINE_RATIO, winner,
      );
      return { page: winner, scale: zoom.targetScale, anchor: readingAnchor, moved: true };
    }
    // During an in-flight smooth jump, report the jump destination atomically if closed/hidden before scrollend.
    if (programmaticScroll.current === 'smooth' && pendingJumpAnchor.current) {
      return {
        page: reportedPage.current,
        scale: activeScale,
        anchor: pendingJumpAnchor.current,
        moved: true,
      };
    }
    // If DOM scroll moved since the last reported frame, sample page, scale, and 38% anchor atomically from live DOM.
    const movedSnapshot = readViewportSnapshot('scroll', true);
    if (movedSnapshot) {
      return {
        page: movedSnapshot.viewport.page,
        scale: activeScale,
        anchor: movedSnapshot.readingAnchor,
        moved: true,
      };
    }
    if (!lastReadingAnchor.current) {
      const currentSnapshot = readViewportSnapshot('scroll', false);
      if (currentSnapshot?.readingAnchor) lastReadingAnchor.current = currentSnapshot.readingAnchor;
    }
    return {
      page: reportedPage.current,
      scale: activeScale,
      anchor: lastReadingAnchor.current,
      moved: false,
    };
  }, [deskOpen, pageBoxAtScale, pageCount, readViewportSnapshot]);

  useLayoutEffect(() => {
    if (!id || !tabId) return;
    // Initial navigation restores the previous anchor before this viewer supplies a new one.
    const unregisterViewport = registerViewportReader?.(id, tabId, readLiveViewport);
    const unregisterProgress = registerProgressReader?.(id, tabId, readLiveProgress);
    return () => {
      unregisterViewport?.();
      unregisterProgress?.();
    };
  }, [id, tabId, opened.instance, readLiveViewport, readLiveProgress, registerViewportReader, registerProgressReader]);

  useEffect(() => {
    const node = root.current!;
    let frame: number | undefined;
    let trackingSource: TrackingSource;
    const isActive = () => isPaneScrolling(paneScrollKey) || isPaneZooming(paneScrollKey);
    let active = isActive();
    const unsubscribe = subscribeScrollActivity(() => {
      const nextActive = isActive();
      if (active === nextActive) return;
      active = nextActive;
      if (!active) {
        updatePageSets();
        resumeIdle();
      }
    });
    if (!active) resumeIdle();

    function runTracking() {
      frame = undefined;
      updatePageSets();
      track(trackingSource);
    }
    function schedule(source: TrackingSource) {
      if (frame === undefined || source === 'scroll') trackingSource = source;
      frame ??= requestAnimationFrame(runTracking);
    }
    function markScrolling() {
      markPaneScrolling(paneScrollKey, SCROLL_IDLE_MS);
      cancelIdle();
    }
    function onScroll() {
      if (programmaticScroll.current !== 'instant') markScrolling();
      schedule('scroll');
    }
    function onScrollEnd() {
      if (smoothWheel.current?.isGliding()) return;
      if (programmaticScroll.current && frame !== undefined) {
        cancelAnimationFrame(frame);
        frame = undefined;
      }
      track('scroll', true);
      programmaticScroll.current = undefined;
      pendingJumpAnchor.current = undefined;
      window.clearTimeout(guardTimer.current);
      // Clearing an active pane synchronously reconciles its page sets via the subscription.
      if (isPaneScrolling(paneScrollKey)) clearPaneScrolling(paneScrollKey);
      else updatePageSets();
    }
    scheduleTracking.current = schedule;
    markScrollActivity.current = markScrolling;
    node.addEventListener('scroll', onScroll, { passive: true });
    node.addEventListener('scrollend', onScrollEnd);
    node.addEventListener('pointerdown', releaseTracking, true);
    node.addEventListener('keydown', releaseTracking);
    return () => {
      scheduleTracking.current = undefined;
      markScrollActivity.current = undefined;
      node.removeEventListener('scroll', onScroll);
      node.removeEventListener('scrollend', onScrollEnd);
      node.removeEventListener('pointerdown', releaseTracking, true);
      node.removeEventListener('keydown', releaseTracking);
      unsubscribe();
      smoothWheel.current?.cancel();
      if (liveZoom.current) {
        window.clearTimeout(liveZoom.current.timer);
        liveZoom.current = null;
      }
      committedZoomScale.current = null;
      clearLiveZoomDom(node, stack.current);
      clearPaneScrolling(paneScrollKey);
      clearPaneZooming(paneScrollKey);
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(guardTimer.current);
    };
  }, [releaseTracking, cancelIdle, resumeIdle, clearLiveZoomDom, paneScrollKey, opened.instance]);

  useEffect(() => {
    const node = root.current!;
    const wheel = createSmoothWheelController(node, { onStep: () => markScrollActivity.current?.() });
    smoothWheel.current = wheel;
    // Keep the wheel listener in place when pane tracking is reset.
    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        releaseTracking();
        onZoomWheel(event);
        return;
      }
      clearProgrammaticTracking();
      if (!wheel.handleWheel(event)) {
        wheel.cancel();
        markScrollActivity.current?.();
      }
    }
    function onKeyUp(event: KeyboardEvent) {
      if (!event.ctrlKey && !event.metaKey) endWheelZoom();
    }
    function onBlur() {
      wheel.cancel();
      endWheelZoom();
    }
    node.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', wheel.cancel, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      wheel.dispose();
      smoothWheel.current = undefined;
      node.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', wheel.cancel, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [clearProgrammaticTracking, releaseTracking]);

  const pageRows = useMemo(() => rows.map((row) => (
    <div className="page-row" style={{ gap: pageGap }} key={row[0].number}>
      {row.map(({ number, geometry }) => {
        return <PdfPage
          key={number} doc={opened.pdfDoc} docInstance={opened.instance} documentId={opened.docMeta.id}
          geometry={geometry} number={number}
          scale={scale} rotation={rotation} dpr={dpr} t={t}
          active={hasViewport && !pending && canvasPages.has(number)}
          isVisible={hasViewport && !pending && (visiblePages.has(number) || activeMatch?.pageNumber === number)}
          paneScrollKey={paneScrollKey} getRenderPriority={getRenderPriority}
          suppressMarkupAnnotations={Boolean(opened.docMeta.pdfAnnotationsSuppressed)}
          matches={matches.get(number)}
          activeMatch={activeMatch?.pageNumber === number ? activeMatch.id : null}
          onMatchReady={onMatchReady}
          pulseRect={navigation.pulsePage === number ? navigation.rect : undefined}
          pulseSequence={navigation.pulsePage === number ? navigation.sequence : undefined}
          resumeMarkerY={resumeMarker?.page === number ? resumeMarker.y : undefined}
          resumeMarkerKey={resumeMarker?.page === number ? resumeMarker.key : undefined}
          fadingGloss={fadingGloss}
        />;
      })}
    </div>
  )), [rows, opened.pdfDoc, opened.instance, opened.docMeta.id, opened.docMeta.pdfAnnotationsSuppressed, scale, rotation, dpr,
    hasViewport, pending, canvasPages, visiblePages, t, paneScrollKey, getRenderPriority, matches, activeMatch,
    onMatchReady, navigation, pageGap, resumeMarker, fadingGloss]);

  // Lamp and ruler belong to the active window only; inactive panes are shaded by CSS instead.
  const focusLayers = activeWindow && hasViewport && !pending && !blocking && !deskOpen;

  return (
    <main
      className="reader-scroll"
      ref={root}
      tabIndex={0}
      onFocus={focusPane}
      onPointerDownCapture={focusPane}
      aria-label={t('viewer.pages')}
      data-window-id={id}
      data-active-window={activeWindow || undefined}
      aria-description={compactTouchUi
        ? t(onImmersiveTap ? 'mobile.readerGestures' : 'mobile.zoomGestures') : undefined}
      data-touch={compactTouchUi || undefined}
      data-paper={paper}
    >
      <ChapterCard outline={opened.outline} numPages={pageCount} currentPage={currentPage}
        navigationSequence={navigation.sequence} instance={opened.instance} depth={cardDepth} />
      <div className="visually-hidden" aria-live="polite">
        {resumeMarker && <span role="status">{t('progress.resumedHere', { page: resumeMarker.page })}</span>}
      </div>
      {focusLayers && ruler.enabled && <ReadingRuler root={root} locator={pageLocator} doc={opened.pdfDoc}
        docInstance={opened.instance} pages={opened.pages} scale={scale} rotation={rotation} ruler={ruler} touch={compactTouchUi}
        withLamp={lampMode !== 'off'} layoutKey={ambienceLayoutKey} />}
      <div
        className="page-stack"
        ref={stack}
        inert={blocking}
        style={{ padding: stageInset, gap: pageGap, visibility: view.width && !blocking ? undefined : 'hidden' }}
      >
        {pageRows}
        {focusLayers && lampMode !== 'off' && <ReadingLampLayer root={root} stack={stack} locator={pageLocator}
          doc={opened.pdfDoc} docInstance={opened.instance} pages={opened.pages} rotation={rotation} mode={lampMode}
          dim={lampDim} layoutKey={ambienceLayoutKey} />}
      </div>
      {blocking && (
        <div className="viewer-warmup-overlay" role="status">
          <div className="viewer-warmup-panel">
            <LoaderCircle className="spinner" aria-hidden="true" />
            <span>{t('viewer.prerendering', { done, total })}</span>
            <progress aria-label={t('viewer.prerendering', { done, total })} value={done} max={total} />
            <button type="button" className="button secondary" onClick={() => {
              skip();
              root.current?.focus({ preventScroll: true });
            }}>{t('viewer.skipPrerender')}</button>
          </div>
        </div>
      )}
    </main>
  );
});
