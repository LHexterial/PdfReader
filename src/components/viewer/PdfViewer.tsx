import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { LoaderCircle } from 'lucide-react';
import { groupMatches } from '../../core/pdf/search';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import {
  clampScale, fitScale, PAGE_GAP, PAGE_GAP_COMPACT, pageRowLength, rotateDimensions,
  STAGE_INSET, STAGE_INSET_COMPACT, stepScale,
} from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useReaderStore } from '../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import { clampPage } from '../../store/readerState';
import type { NavigationState, OpenDocument, WindowPreferencesPatch } from '../../store/readerState';
import { findLeaf } from '../../store/windowTree';
import type { ViewportAnchor } from '../../store/windowTree';
import type { ReaderPreferences } from '../../types';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { intersectionArea, mostVisiblePage, viewportBounds } from './geometry';
import type { Bounds } from './geometry';
import { PdfPage } from './PdfPage';
import { useHandPan } from './useHandPan';
import { usePageWarmup } from './usePageWarmup';
import { useTouchGestures, zoomScrollOffset } from './useTouchGestures';
import type { GestureZoom } from './useTouchGestures';

export { buildWarmupOrder } from './usePageWarmup';

const darkPaperStyles = { invert: 'night', dim: 'dim', white: 'white' } as const;
const noSearchMatches = [] as const;

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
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

interface PdfViewerProps {
  opened: OpenDocument;
  openTabCount?: number;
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
  onReportViewport?: (anchor: ViewportAnchor) => void;
}

export function PdfViewer({
  opened, openTabCount = 1, immersive, onImmersiveTap, windowId, tabId: viewerTabId, isActiveWindow, windowState,
  onFocusWindow, onVisiblePage, onEffectiveScale, onPreferencesPatch, onReportViewport,
}: PdfViewerProps) {
  const {
    state, setVisiblePage, setEffectiveScale, setPreferences, reportViewport, getWindowViewport, focusWindow,
    setWindowVisiblePage, setWindowEffectiveScale, setWindowPreferences,
  } = useReaderStore();
  const { deskOpen } = state;
  const id = windowId ?? state.activeWindowId ?? undefined;
  const leaf = id ? findLeaf(state.windowTree, id) : undefined;
  const tabId = viewerTabId ?? windowState?.tabId ?? leaf?.tabId ?? state.activeTabId ?? undefined;
  const tab = state.tabs?.find((item) => item.tabId === tabId);
  const leafView = windowId && leaf ? {
    scale: leaf.effectiveScale, fitMode: leaf.fitMode, rotation: leaf.rotation,
    viewMode: leaf.viewMode, doublePageCover: leaf.doublePageCover,
  } : undefined;
  const preferences = { ...state.preferences, ...leafView, ...windowState?.preferences };
  const navigation = windowState?.navigation ?? leaf?.navigation ?? state.navigation;
  const currentPage = windowState?.currentPage ?? leaf?.currentPage ?? state.currentPage;
  const savedViewport = windowState?.viewport ?? (leaf ? leaf.viewport : tab?.viewport);
  const { searchMatches, activeMatchIndex } = tab?.search ?? state;
  const activeWindow = isActiveWindow ?? (!id || id === state.activeWindowId);
  const visibleMatches = activeWindow ? searchMatches : noSearchMatches;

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
  const canReportViewport = Boolean(onReportViewport || (typeof reportViewport === 'function' && id && tabId));
  const publishViewport = useCallback((node: HTMLElement, point: Pick<ViewportAnchor, 'page' | 'x' | 'y'>, signature: string) => {
    const viewport = { ...point, scrollTop: node.scrollTop, scrollLeft: node.scrollLeft, layoutSignature: signature };
    if (onReportViewport) onReportViewport(viewport);
    else reportViewport?.(id, tabId, viewport);
  }, [onReportViewport, reportViewport, id, tabId]);
  const { t } = useI18n();
  const annotations = useAnnotationActions();
  const translations = useOptionalTranslationActions();
  const { compactTouchUi, maxDpr, preloadMarginPx } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const stageInset = compactTouchUi ? STAGE_INSET_COMPACT : STAGE_INSET;
  const pageGap = compactTouchUi ? PAGE_GAP_COMPACT : PAGE_GAP;
  const { fitMode, rotation, viewMode } = preferences;
  const coverPage = viewMode === 'double' && Boolean(preferences.doublePageCover);
  const root = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const slots = useRef<HTMLElement[]>([]);
  const [view, setView] = useState({ width: 0, height: 0, topInset: 0, dpr: window.devicePixelRatio || 1 });
  const [active, setActive] = useState<Set<number>>(() => new Set([currentPage]));
  const [isScrolling, setIsScrolling] = useState(false);
  const near = useRef(active);
  const scheduleTracking = useRef<((source: TrackingSource) => void) | undefined>(undefined);
  const markScrollActivity = useRef<(() => void) | undefined>(undefined);
  const lastNavigation = useRef<{ sequence: number; windowId?: string; tabId?: string; instance: number }>(undefined);
  const layout = useRef('');
  const programmaticScroll = useRef<ScrollBehavior | undefined>(undefined);
  const guardTimer = useRef<number | undefined>(undefined);
  const pendingMatch = useRef<{ id: string; behavior: ScrollBehavior } | null>(null);
  const anchor = useRef({ page: currentPage, y: 0, x: 0.5 });
  const zoomAnchor = useRef<{ element: HTMLElement; x: number; y: number; clientX: number; clientY: number } | null>(null);
  const pendingWheelScale = useRef<number | null>(null);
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
    ? preferences.scale
    : fitScale(opened.pages, {
      width: view.width - stageInset * 2,
      height: view.height - stageInset * 2,
    }, fitMode, viewMode, rotation, pageGap, coverPage), [
    fitMode, preferences.scale, opened.pages, view.width, view.height, viewMode, rotation, coverPage, stageInset, pageGap,
  ]);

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
  const renderLayout = useRef({ metrics, view });
  useLayoutEffect(() => {
    renderLayout.current = { metrics, view };
  }, [metrics, view]);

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

  function gestureZoom(zoom: GestureZoom, from: { x: number; y: number }, to: typeof from) {
    const hit = document.elementFromPoint?.(from.x, from.y)?.closest<HTMLElement>('.pdf-page');
    const element = hit && stack.current?.contains(hit) ? hit : slots.current[reportedPage.current - 1];
    const bounds = element?.getBoundingClientRect();
    if (bounds?.width && bounds.height) {
      zoomAnchor.current = {
        element, x: (from.x - bounds.left) / bounds.width, y: (from.y - bounds.top) / bounds.height,
        clientX: to.x, clientY: to.y,
      };
    }
    preferencesChanged(zoom);
  }

  const releaseTracking = useCallback(() => {
    programmaticScroll.current = undefined;
    pendingMatch.current = null;
  }, []);
  const onZoomWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (!event.deltaY) return;

    const current = pendingWheelScale.current ?? scale;
    const nextScale = Math.abs(event.deltaY) < 40
      ? clampScale(Math.round(current * Math.exp(-event.deltaY * 0.008) * 1000) / 1000)
      : stepScale(current, event.deltaY < 0 ? 1 : -1);
    if (nextScale === current) return;
    // Wheel events can arrive in a batch before the latest scale has committed.
    pendingWheelScale.current = nextScale;
    const point = { x: event.clientX, y: event.clientY };
    gestureZoom({ fitMode: 'manual', scale: nextScale }, point, point);
  });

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
    const measure = () => {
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
    return () => {
      density.removeEventListener('change', trackDensity);
      resize.disconnect();
    };
  }, [immersive]);

  useLayoutEffect(() => {
    const node = root.current!;
    const elements = Array.from(stack.current!.querySelectorAll<HTMLElement>('[data-page-number]'));
    slots.current = elements;
    const observer = new IntersectionObserver((entries) => {
      if (!node.clientWidth || !node.clientHeight) return;
      const updated = new Set(near.current);
      for (const entry of entries) {
        const number = Number((entry.target as HTMLElement).dataset.pageNumber);
        if (entry.isIntersecting) updated.add(number);
        else updated.delete(number);
      }
      near.current = updated;
      setActive(updated);
      scheduleTracking.current?.('observer');
    }, { root: node, rootMargin: `${preloadMarginPx}px 0px` });
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [rows, preloadMarginPx]);

  useLayoutEffect(() => {
    if (!deskOpen && view.width && view.height) effectiveScaleChanged(scale);
  }, [deskOpen, scale, view.width, view.height, effectiveScaleChanged]);

  const beginProgrammaticScroll = useCallback((behavior: ScrollBehavior) => {
    programmaticScroll.current = behavior;
    if (behavior === 'smooth') markScrollActivity.current?.();
    window.clearTimeout(guardTimer.current);
    guardTimer.current = window.setTimeout(() => {
      programmaticScroll.current = undefined;
    }, behavior === 'instant' ? 120 : 850);
  }, []);

  const onMatchReady = useCallback((id: string, mark: HTMLElement) => {
    const pending = pendingMatch.current;
    if (!activeWindow || pending?.id !== id || !mark.isConnected) return;
    const node = root.current!;
    const page = mark.closest<HTMLElement>('[data-page-number]')!;
    const box = page.getBoundingClientRect();
    const stage = viewportBounds(node);
    const markBox = mark.getBoundingClientRect();
    const y = box.height <= node.clientHeight - 2 * stageInset
      ? box.top - stageInset
      : Math.max(box.top - stageInset, markBox.top - node.clientHeight * 0.35);
    const markVisible = markBox.left >= stage.left && markBox.right <= stage.right;
    pendingMatch.current = null;
    beginProgrammaticScroll(pending.behavior);
    node.scrollTo({
      top: node.scrollTop + y - stage.top,
      left: node.scrollLeft + (markVisible ? 0 : (markBox.left + markBox.right - stage.left - stage.right) / 2),
      behavior: pending.behavior,
    });
  }, [activeWindow, beginProgrammaticScroll, stageInset]);

  useLayoutEffect(() => {
    pendingWheelScale.current = null;
  });

  useLayoutEffect(() => {
    if (deskOpen || !view.width || !view.height) return;
    const node = root.current!;
    const signature = `${scale}:${rotation}:${viewMode}:${coverPage}:${view.width}:${view.height}:${stageInset}:${pageGap}:${view.topInset}`;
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
      node.scrollTo({ left: offset.x, top: offset.y, behavior: 'instant' });
      return;
    }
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
      if (canReportViewport) publishViewport(node, anchor.current, signature);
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
    const x = rect ? rect.x + rect.width / 2 : point.x;
    const y = rect && page.height > node.clientHeight - 2 * stageInset
      ? Math.max(0, (rect.y + rect.height / 2) * page.height - node.clientHeight * .35)
      : page.height * point.y;
    const horizontal = restoredViewport || page.left < stage.left || page.right > stage.right
      ? page.left + page.width * x - (stage.left + stage.right) / 2
      : 0;
    node.scrollTo({
      top: node.scrollTop + page.top - stage.top - stageInset + y,
      left: node.scrollLeft + horizontal,
      behavior,
    });
    if (behavior === 'instant' && canReportViewport) {
      publishViewport(node, anchor.current, signature);
    }
  }, [deskOpen, activeWindow, navigation, currentPage, savedViewport, getWindowViewport, scale, rotation, viewMode, coverPage, view, opened.pages,
    opened.instance, id, tabId, beginProgrammaticScroll, onMatchReady, stageInset, pageGap, canReportViewport, publishViewport]);

  const dpr = Math.min(view.dpr, maxDpr);
  const hasViewport = view.width > 0 && view.height > 0;
  const { pending, blocking, done, total, skip, cancelIdle } = usePageWarmup({
    opened, openTabCount, scale, rotation, dpr, compactTouchUi, hasViewport,
    deskOpen, isScrolling, currentPage, reportedPage, navigationSequence: navigation.sequence, active,
  });

  const track = useEffectEvent((source: TrackingSource, reportOnly = false) => {
    const node = root.current!;
    const { clientWidth, clientHeight, scrollTop, scrollLeft } = node;
    if (!clientWidth || !clientHeight || deskOpen || (reportOnly && !canReportViewport)) return;
    const viewport = { top: scrollTop, bottom: scrollTop + clientHeight, left: scrollLeft, right: scrollLeft + clientWidth };
    const width = Math.max(clientWidth, metrics.minWidth);
    const { rowMetrics, byPage } = metrics;
    let start = 0;
    let end = rowMetrics.length;
    while (start < end) {
      const middle = (start + end) >>> 1;
      if (rowMetrics[middle].bottom + view.topInset <= viewport.top) start = middle + 1;
      else end = middle;
    }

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
    if (!reportOnly && page !== reportedPage.current) {
      reportedPage.current = page;
      visiblePageChanged(page);
    }
    const entry = byPage[page - 1];
    if (entry?.page.height && entry.page.width) {
      const box = pageBounds(entry.row, entry.page, width, view.topInset);
      anchor.current = {
        page,
        y: Math.max(0, Math.min(1, (scrollTop + stageInset - box.top) / entry.page.height)),
        x: Math.max(0, Math.min(1, (scrollLeft + clientWidth / 2 - box.left) / entry.page.width)),
      };
      if (canReportViewport) publishViewport(node, anchor.current, layout.current);
    }
  });

  useEffect(() => {
    const node = root.current!;
    let frame: number | undefined;
    let trackingSource: TrackingSource;
    let scrollTimer: number | undefined;
    let wheelTimer: number | undefined;
    let normalWheels = 0;
    let modifierHeld = false;
    let zoomAttached = false;

    function runTracking() {
      frame = undefined;
      track(trackingSource);
    }
    function schedule(source: TrackingSource) {
      if (frame === undefined || source === 'scroll') trackingSource = source;
      frame ??= requestAnimationFrame(runTracking);
    }
    function stopScrolling() {
      window.clearTimeout(scrollTimer);
      setIsScrolling(false);
    }
    function markScrolling() {
      cancelIdle();
      setIsScrolling(true);
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(stopScrolling, 80);
    }
    const zoomWheel = (event: WheelEvent) => onZoomWheel(event);
    function attachZoom() {
      if (zoomAttached) return;
      node.addEventListener('wheel', zoomWheel, { passive: false });
      zoomAttached = true;
    }
    function detachZoom() {
      if (!zoomAttached) return;
      node.removeEventListener('wheel', zoomWheel);
      zoomAttached = false;
    }
    function resetWheel() {
      window.clearTimeout(wheelTimer);
      normalWheels = 0;
      attachZoom();
    }
    function postponeWheelReset() {
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(resetWheel, 180);
    }
    function onPassiveWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        // Capture restores the zoom listener before the pinch event bubbles.
        resetWheel();
        return;
      }
      releaseTracking();
      normalWheels++;
      postponeWheelReset();
      if (normalWheels > 1) {
        if (!modifierHeld) detachZoom();
        markScrolling();
      }
    }
    function onScroll() {
      // Keep the live snapshot current even if a tab switch happens before the tracking frame.
      track('scroll', true);
      if (programmaticScroll.current !== 'instant') markScrolling();
      if (normalWheels) {
        if (!modifierHeld) detachZoom();
        postponeWheelReset();
      }
      schedule('scroll');
    }
    function onScrollEnd() {
      if (programmaticScroll.current && frame !== undefined) {
        cancelAnimationFrame(frame);
        runTracking();
      } else {
        track('scroll', true);
      }
      programmaticScroll.current = undefined;
      window.clearTimeout(guardTimer.current);
      stopScrolling();
      resetWheel();
    }
    function onPointerDown() {
      releaseTracking();
      stopScrolling();
    }
    function onModifier(event: KeyboardEvent) {
      if (event.key !== 'Control' && event.key !== 'Meta') return;
      modifierHeld = event.type === 'keydown' || event.ctrlKey || event.metaKey;
      if (modifierHeld) resetWheel();
    }
    function onBlur() {
      modifierHeld = false;
      resetWheel();
    }
    scheduleTracking.current = schedule;
    markScrollActivity.current = markScrolling;
    node.addEventListener('scroll', onScroll, { passive: true });
    node.addEventListener('scrollend', onScrollEnd);
    node.addEventListener('wheel', onPassiveWheel, { passive: true, capture: true });
    attachZoom();
    node.addEventListener('pointerdown', onPointerDown, true);
    node.addEventListener('keydown', releaseTracking);
    window.addEventListener('keydown', onModifier, true);
    window.addEventListener('keyup', onModifier, true);
    window.addEventListener('blur', onBlur);
    return () => {
      scheduleTracking.current = undefined;
      markScrollActivity.current = undefined;
      node.removeEventListener('scroll', onScroll);
      node.removeEventListener('scrollend', onScrollEnd);
      node.removeEventListener('wheel', onPassiveWheel, true);
      detachZoom();
      node.removeEventListener('pointerdown', onPointerDown, true);
      node.removeEventListener('keydown', releaseTracking);
      window.removeEventListener('keydown', onModifier, true);
      window.removeEventListener('keyup', onModifier, true);
      window.removeEventListener('blur', onBlur);
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(scrollTimer);
      window.clearTimeout(wheelTimer);
      window.clearTimeout(guardTimer.current);
    };
  }, [releaseTracking, cancelIdle]);

  const pageRows = useMemo(() => rows.map((row) => (
    <div className="page-row" style={{ gap: pageGap }} key={row[0].number}>
      {row.map(({ number, geometry }) => {
        const isActive = hasViewport && !pending && active.has(number);
        return <PdfPage
          key={number} doc={opened.pdfDoc} docInstance={opened.instance} documentId={opened.docMeta.id}
          geometry={geometry} number={number}
          scale={scale} rotation={rotation} dpr={dpr} active={isActive} t={t}
          isScrolling={isActive && isScrolling}
          deferTextLayer={isActive && isScrolling} getRenderPriority={getRenderPriority}
          suppressMarkupAnnotations={Boolean(opened.docMeta.pdfAnnotationsSuppressed)}
          matches={matches.get(number)}
          activeMatch={activeMatch?.pageNumber === number ? activeMatch.id : null}
          onMatchReady={onMatchReady}
          pulseRect={navigation.pulsePage === number ? navigation.rect : undefined}
          pulseSequence={navigation.pulsePage === number ? navigation.sequence : undefined}
        />;
      })}
    </div>
  )), [rows, opened.pdfDoc, opened.instance, opened.docMeta.id, opened.docMeta.pdfAnnotationsSuppressed, scale, rotation, dpr,
    hasViewport, pending, active, t, isScrolling, getRenderPriority, matches, activeMatch, onMatchReady, navigation, pageGap]);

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
      data-paper={preferences.theme === 'dark'
        ? darkPaperStyles[resolveDarkPaperMode(preferences)]
        : preferences.theme}
    >
      <div
        className="page-stack"
        ref={stack}
        inert={blocking}
        style={{ padding: stageInset, gap: pageGap, visibility: view.width && !blocking ? undefined : 'hidden' }}
      >
        {pageRows}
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
}
