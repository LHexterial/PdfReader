import { forwardPages, projectedPages, RapidScroll, ScrollDirection } from './forwardPreload';
import '../../styles/navigation.css';
import { useMarginEditorRequest } from '../../store/marginNotesView';
import { usePassing, usePassStop } from '../../store/passView';
import { useSkimming } from '../../store/skimView';
import { lazy, Suspense, memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { DURATION, EASING, motionDuration } from '../../utils/motionTokens';
import { groupMatches } from '../../core/pdf/search';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import {
  normalizeRotation, rotateDimensions, clampScale, DEFAULT_ZOOM_STEP_PERCENT, fitScale, PAGE_GAP, PAGE_GAP_COMPACT,
  PILL_RESERVE, STAGE_INSET, STAGE_INSET_COMPACT, stepScale,
} from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { LiveProgressSnapshot } from '../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import { clampPage, resolveAmbience } from '../../store/readerState';
import { anchorsClose, RESUME_MARKER_MIN_Y, sampleReadingLineAnchor } from '../../core/reading/anchor';
import type { NavigationState, OpenDocument, WindowPreferencesPatch } from '../../store/readerState';
import { findLeaf } from '../../store/windowTree';
import type { ViewportAnchor } from '../../store/windowTree';
import type { ReaderPreferences, ReadingAnchor } from '../../types';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { prefersReducedMotion, useReducedMotion } from '../../utils/motion';
import { getReaderShortcut } from '../../utils/shortcuts';
import { intersectionArea, mostVisiblePage, READING_LINE_RATIO, viewportBounds } from './geometry';
import type { Bounds } from './geometry';
import { BeforeLayout } from './BeforeLayout';
import { ChapterCard } from './ChapterCard';
import { EndColophon } from './EndColophon';
import { JourneyRail } from './JourneyRail';
import type { Journey } from './JourneyRail';
import { MarginMap } from './MarginMap';
import { PlaceholderSlips } from './PlaceholderSlips';
import { useDragQuote } from './useDragQuote';
import type { MarginTarget } from './MarginMap';
import { PeekHost } from './PeekHost';
import { linkTargetRect } from '../../core/pdf/links';
import type { DestinationTarget } from '../../core/pdf/outline';
import type { DocumentOffsets } from '../../core/pdf/marginMarks';
import { documentRatio } from '../../core/pdf/marginMarks';
import { warmDeskReferences } from '../../core/links/deskReference';
import { DeskRefMarks } from './DeskRefMarks';
import { markPointerActivatedDoc, PdfPage } from './PdfPage';
import { ReadingLampLayer } from './ReadingLampLayer';
import { openOverlay, Presence } from '../../utils/presence';
import type { PageLocator } from './ReadingLampLayer';
import { COLUMN_REACH, heldOnScreen, PageSettle } from './pageSettle';
import { ReadingRuler } from './ReadingRuler';
import { effectiveLampMode, useAmbienceRuntime } from '../../store/ambienceRuntime';
import { useCleanCopy } from './useCleanCopy';
import { FIT_COLUMN_EVENT, useColumnView } from './useColumnView';
import { watchDock } from '../../core/notebook/layout';
import { loadContentBoxes } from '../../core/pdf/contentBox';
import type { ContentBoxes } from '../../core/pdf/contentBox';
import { loadPageDrawings, scanPageLayout } from '../../core/pdf/paragraphCache';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import {
  clearPaneJumping, clearPaneScrolling, clearPaneZooming, isPaneScrolling, isPaneZooming, isPaneJumping, isSplitResizing,
  markPaneJumping, markPaneScrolling, markPaneZooming, setLiveZoomScale, subscribeScrollActivity, subscribeSplitResizing,
} from './scrollActivity';
import { createSmoothWheelController } from './smoothWheel';
import { useHandPan } from './useHandPan';
import { usePageWarmup } from './usePageWarmup';
import { useTouchGestures, zoomScrollOffset } from './useTouchGestures';
import type { GestureZoom, TapZoneSide } from './useTouchGestures';
import { useAutoScroll } from './useAutoScroll';
import { useAutoScrollPlaying } from './autoScrollState';
import { haptic } from '../../utils/haptics';
import { buildBaseLayout, buildPageRows, computePageBoxAtScale, computeViewerMetrics, firstIntersectingRow, marginGutter, marginMode, notesReserve, pageBounds } from './viewerLayout';

export { buildWarmupOrder } from './usePageWarmup';

const darkPaperStyles = { invert: 'night', dim: 'dim', white: 'white' } as const;
// Shared by split panes, released with this open document's PDF proxy.
const roomHintShown = new WeakSet<object>();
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

function samePages(previous: ReadonlySet<number>, next: ReadonlySet<number>) {
  if (previous.size !== next.size) return false;
  for (const page of next) if (!previous.has(page)) return false;
  return true;
}

/** How long the "you were here" line stays before it is removed (matches §2.3 2.4s). */
const RESUME_MARKER_MS = 2400;

/** Phase 13 spatial jumps: farther than this many pages, a jump flies instead of scrolling. */
export const FLY_MIN_PAGE_DISTANCE = 2;
/** Leaving: the pages shrink and dim slightly before the instant scroll. */
export const FLY_OUT_MS = DURATION[1];
/** Arriving: the destination grows back to full size. Out + in stays under the 320ms budget. */
export const FLY_IN_MS = DURATION[2];
const FLY_SCALE = 0.985;
const FLY_DIM = 0.6;
/** Keys that carry a running page glide on instead of ending it; Shift and the like only lead up to one. */
const ZOOM_COMMANDS = new Set<string>([
  'zoom-in', 'zoom-out', 'reset-zoom', 'fit-width', 'fit-page', 'fit-column',
  'toggle-left-sidebar', 'toggle-right-inspector', 'toggle-focus-mode', 'escape', 'Shift', 'Control', 'Meta',
]);
/** The "return" capsule at the departure point fades after two minutes unused. */
export const JUMP_ORIGIN_MS = 120_000;

interface Flight {
  phase: 'out' | 'in';
  stackNode: HTMLElement;
  timer?: number;
  animation?: Animation;
}

function chapterCardDepth(preferences: ReaderPreferences) {
  const { delights, chapterCardDepth: depth } = resolveAmbience(preferences);
  return delights ? depth : 0;
}

/** Lamp, ruler and fading-gloss settings, flattened so the selector stays shallow-comparable. */
function focusAmbience(preferences: ReaderPreferences) {
  const { lamp, ruler, fadingGloss, marginMap, peek, tapZones, paper } = resolveAmbience(preferences);
  return {
    marginNotes: paper.marginNotes, tapZones, cleanCopy: paper.cleanCopy, columnPaging: paper.columnPaging,
    storedLampMode: lamp.mode, lampDim: lamp.dim, fadingGloss,
    rulerEnabled: ruler.enabled, rulerLines: ruler.lines, rulerTint: ruler.tint,
    marginMapEnabled: marginMap, peekEnabled: peek.enabled, textReferences: peek.enabled && peek.textReferences,
  };
}

const loadMargin = () => import('./MarginNotesLayer');
const MarginNotesLayer = lazy(loadMargin);
const DESK_REFERENCES_DELAY_MS = 1000;
const SkimLayer = lazy(() => import('./SkimLayer'));
const PassLayer = lazy(() => import('./pass/PassLayer'));
const PassControls = lazy(() => import('./pass/PassLayer').then(({ PassControls }) => ({ default: PassControls })));

interface PdfViewerProps {
  opened: OpenDocument;
  openTabCount?: number;
  windowCount?: number;
  immersive?: boolean;
  focused?: boolean;
  onImmersiveTap?: () => void;
  pillShown?: boolean;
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

const pageLandingRect = { x: 0.08, y: 0.08, width: 0.84, height: 0.04 };

export const PdfViewer = memo(function PdfViewer({
  opened, openTabCount = 1, windowCount = 1, immersive, focused = false, onImmersiveTap, windowId, tabId: viewerTabId, isActiveWindow, windowState,
  onFocusWindow, onVisiblePage, onEffectiveScale, onPreferencesPatch, onReportViewport, pillShown: showPill,
}: PdfViewerProps) {
  const {
    setVisiblePage, setEffectiveScale, setPreferences, reportViewport, getWindowViewport, registerViewportReader,
    registerProgressReader, focusWindow, setWindowVisiblePage, setWindowEffectiveScale, setWindowPreferences,
    goToPage, goBack, selectMatch,
  } = useReaderActions();
  const {
    deskOpen, id, tabId, activeWindow, navigation, currentPage, savedViewport, visibleMatches, activeMatchIndex,
    paper, fitMode, rotation, viewMode, doublePageCover, zoomStepPercent, scale: preferredScale, chapterCardDepth: cardDepth,
    marginNotes, storedLampMode, lampDim, rulerEnabled, rulerLines, rulerTint, fadingGloss, marginMapEnabled, peekEnabled, textReferences,
    tapZones, cleanCopy, keepFigureColors, columnPaging, trimMargins, notesRoom, openPanels,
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
      keepFigureColors: preferences.keepFigureColors ?? 'images',
      trimMargins: Boolean(preferences.trimMargins),
      notesRoom: Boolean(preferences.notesRoom),
      openPanels: `${preferences.leftSidebarOpen}:${preferences.rightInspectorOpen}`,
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
  /** Phase 29 R16 · the line the reader came back to. It holds through layout changes until they scroll away from it. */
  const resumed = useRef<ViewportAnchor>(undefined);
  const [jumpOrigin, setJumpOrigin] = useState<{ page: number; key: number } | null>(null);
  const jumpOriginRef = useRef(jumpOrigin);
  jumpOriginRef.current = jumpOrigin;
  const [journey, setJourney] = useState<Journey | null>(null);
  const flight = useRef<Flight>(undefined);
  const [pageSettle] = useState(() => new PageSettle());
  useEffect(() => {
    setResumeMarker(null);
    setJumpOrigin(null);
    setJourney(null);
  }, [opened.instance]);
  useEffect(() => {
    if (!flight.current && jumpOrigin?.page === currentPage) setJumpOrigin(null);
  }, [currentPage, jumpOrigin]);
  useEffect(() => {
    if (!jumpOrigin) return;
    const timer = window.setTimeout(() => setJumpOrigin(null), JUMP_ORIGIN_MS);
    return () => window.clearTimeout(timer);
  }, [jumpOrigin]);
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
  const pillShown = showPill ?? !compactTouchUi;
  const paneScrollKey = id ?? `viewer-${opened.instance}`;
  const keepAliveLimit = canvasKeepAliveLimit(windowCount, compactTouchUi);
  const pageCount = opened.pages.length;
  // SplitWorkspace keys this viewer by document instance. Snapshot progress before this visit changes it.
  const [finishedBefore] = useState(() => opened.docMeta.lastPage >= opened.docMeta.numPages);
  const stageInset = compactTouchUi ? STAGE_INSET_COMPACT : STAGE_INSET;
  const pageGap = compactTouchUi ? PAGE_GAP_COMPACT : PAGE_GAP;
  const coverPage = viewMode === 'double' && Boolean(doublePageCover);
  const root = useRef<HTMLDivElement>(null);
  const paintedInstance = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || paintedInstance.current === opened.instance) return;
    const report = () => {
      if (!node.querySelector('.pdf-canvas-stage[data-painted]')) return;
      observer.disconnect();
      paintedInstance.current = opened.instance;
      node.dispatchEvent(new CustomEvent('lexipdf:first-paint', {
        bubbles: true, detail: { paneId: paneScrollKey, documentId: opened.docMeta.id, instance: opened.instance },
      }));
    };
    const observer = new MutationObserver(report);
    observer.observe(node, { subtree: true, childList: true, attributeFilter: ['data-painted'] });
    report();
    return () => observer.disconnect();
  }, [opened.instance, opened.docMeta.id, paneScrollKey]);
  const folioTimer = useRef<number>(undefined);
  const stack = useRef<HTMLDivElement>(null);
  useCleanCopy({ root, doc: opened.pdfDoc, docInstance: opened.instance, enabled: cleanCopy });
  const slots = useRef<HTMLElement[]>([]);
  const [view, setView] = useState({ width: 0, height: 0, topInset: 0, dpr: window.devicePixelRatio || 1, pillReserve: PILL_RESERVE });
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
  const laidOut = useRef({ structure: '', scale: 0, width: 0, fitMode });
  /** Zoom steps settle faster than fits; what a scrollbar changes on the way keeps the pace. */
  const settlePace = useRef<2 | 3>(2);
  const settleReach = useRef<number | undefined>(undefined);
  /** The pane size a side panel or Focus mode just made, until the pages are laid out for it. Other resizes do not glide. */
  const shellPane = useRef<{ width: number; height: number } | undefined>(undefined);
  const measurePane = useRef<((ignoreHorizontalBar?: boolean) => void) | undefined>(undefined);
  const programmaticScroll = useRef<ScrollBehavior | undefined>(undefined);
  const columnScrollPage = useRef<number | undefined>(undefined);
  const guardTimer = useRef<number | undefined>(undefined);
  const pendingMatch = useRef<{ id: string; behavior: ScrollBehavior } | null>(null);
  const anchor = useRef({ page: currentPage, y: 0, x: 0.5 });
  const zoomAnchor = useRef<{
    element: HTMLElement; x: number; y: number; clientX: number; clientY: number; columnPage?: number; glides?: boolean;
  } | null>(null);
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

  useLayoutEffect(() => {
    const node = root.current;
    if (!textReferences || !node) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      markPointerActivatedDoc(opened.instance);
      node.removeEventListener('pointermove', onMove);
    };
    node.addEventListener('pointermove', onMove, { passive: true });
    return () => node.removeEventListener('pointermove', onMove);
  }, [opened.instance, textReferences]);

  const matches = useMemo(() => groupMatches(visibleMatches), [visibleMatches]);
  const activeMatch = visibleMatches[activeMatchIndex];
  useDragQuote(root, opened);
  const rows = useMemo(() => buildPageRows(opened.pages, viewMode, coverPage), [opened.pages, viewMode, coverPage]);
  // Phase 15 · trim margins: fit the sampled text block instead of the whole sheet, once it is known.
  const [contentBox, setContentBox] = useState<{ doc: OpenDocument['pdfDoc']; boxes?: ContentBoxes }>();
  useEffect(() => {
    if (!trimMargins) return;
    let live = true;
    const { pdfDoc: doc, instance } = opened;
    void loadContentBoxes(doc, async (pageNumber) => ({
      layout: await scanPageLayout(doc, instance, pageNumber),
      drawings: await loadPageDrawings(doc, instance, pageNumber, { idle: true }),
    })).then((boxes) => {
      if (live) setContentBox({ doc, boxes });
    });
    return () => {
      live = false;
    };
  }, [trimMargins, opened.pdfDoc, opened.instance]);
  const fitBox = trimMargins && fitMode !== 'manual' && contentBox?.doc === opened.pdfDoc ? contentBox.boxes?.all : undefined;
  const previousFitBox = useRef(fitBox);
  const scale = useMemo(() => {
    // Column view applies its target as manual zoom.
    if (fitMode === 'manual') return preferredScale;
    const reserve = notesRoom ? notesReserve(marginMapEnabled) * 2 : 0;
    const bottomInset = fitMode === 'fit-page' && pillShown ? Math.max(stageInset, view.pillReserve) : stageInset;
    return fitScale(opened.pages, {
      width: notesRoom ? Math.max(1, view.width - stageInset * 2 - reserve) : view.width - stageInset * 2,
      height: view.height - stageInset - bottomInset,
    }, fitMode, viewMode, rotation, pageGap, coverPage, fitBox);
  }, [
    fitMode, preferredScale, opened.pages, view.width, view.height, view.pillReserve, pillShown,
    viewMode, rotation, coverPage, stageInset, pageGap, fitBox, notesRoom, marginMapEnabled,
  ]);
  const baseLayout = useMemo(() => buildBaseLayout(rows, rotation), [rows, rotation]);

  const pageBoxAtScale = useCallback((pageNumber: number, targetScale: number, clientWidth: number, topInset: number) =>
    computePageBoxAtScale(baseLayout, pageNumber, targetScale, clientWidth, topInset, pageGap, stageInset),
  [baseLayout, pageGap, stageInset]);

  const metrics = useMemo(() => computeViewerMetrics(rows, scale, rotation, stageInset, pageGap),
    [rows, scale, rotation, stageInset, pageGap]);
  /** Each page's top and height in the scrolled layout, for document-ratio positions (margin map, journey rail). */
  const offsets = useMemo<DocumentOffsets>(() => {
    const tops: number[] = [];
    const heights: number[] = [];
    for (const { row, page } of metrics.byPage) {
      tops.push(row.top + page.topOffset);
      heights.push(page.height);
    }
    const last = metrics.rowMetrics[metrics.rowMetrics.length - 1];
    return { tops, heights, total: last ? last.bottom : 0 };
  }, [metrics]);
  const renderLayout = useRef({ metrics, view, scale });
  useLayoutEffect(() => {
    renderLayout.current = { metrics, view, scale };
  }, [metrics, view, scale]);

  const [rapid] = useState(() => new RapidScroll());
  const landing = useRef(new Set<number>());
  const ahead = useRef(new Set<number>());
  const direction = useMemo(() => new ScrollDirection(2 * preloadMarginPx), [preloadMarginPx]);
  const sampleAhead = useEffectEvent((moving: boolean) => {
    const node = root.current;
    const enabled = moving && node && !compactTouchUi && !deskOpen && !document.hidden
      && !programmaticScroll.current && !isSplitResizing() && !isPaneZooming(paneScrollKey)
      && !isPaneJumping(paneScrollKey);
    if (!enabled) direction.reset();
    const sign = enabled ? direction.sample(node.scrollTop, performance.now()) : 0;
    if (!sign && !ahead.current.size) return false;
    const next = sign && node ? forwardPages(metrics.rowMetrics, node.scrollTop - view.topInset,
      node.clientHeight, preloadMarginPx, sign) : new Set<number>();
    if (samePages(ahead.current, next)) return false;
    ahead.current = next;
    return true;
  });

  const updatePageSets = useEffectEvent((nearTouches?: number[], aheadChanged = false) => {
    const node = root.current;
    if (!node) return;
    const busy = isPaneScrolling(paneScrollKey) || isPaneZooming(paneScrollKey);
    if (busy && !aheadChanged && !nearTouches?.length) return;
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

    // Use existing canvas slots. Predicted pages never enter the visible set
    // or acquire text and annotation layers until the viewport reaches them.
    if (landing.current.size && rapid.direction(performance.now())) {
      for (const page of landing.current) touched.add(page);
    }
    const order = keepAliveOrder.current.filter((page) => !touched.has(page)
      && (busy || (page >= 1 && page <= pageCount)));
    for (const page of touched) order.push(page);
    // Wheel preloads stay outside the return trail until observed. Rapid
    // steps use the trail above so each scrollend needn't restart the job.
    const canvases = new Set([...order, ...ahead.current]);
    // Keep a short return trail during a fling, but never accumulate a whole book of live canvases.
    const limit = busy ? keepAliveLimit * 2 : keepAliveLimit;
    if (canvases.size > limit) {
      for (const page of order) {
        if (canvases.size <= limit) break;
        if (!near.current.has(page) && !visibleMembership.current.has(page) && !ahead.current.has(page)) canvases.delete(page);
      }
    }
    keepAliveOrder.current = order.filter((page) => canvases.has(page));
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
      const predicting = landing.current.size && rapid.direction(performance.now());
      // A stationary pane's visible jobs retain priority zero.
      if (predicting && landing.current.has(number)) return 0.5;
      if (intersectionArea(bounds, viewport) > 0) return predicting ? 1 : 0;
    }
    return Math.min(10, 1 + Math.abs(number - reportedPage.current));
  }, [rapid]);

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

  /** Stops a fly-to transition, leaving the pages at full size (a newer jump or layout change supersedes it). */
  const cancelFlight = useCallback(() => {
    const current = flight.current;
    if (!current) return;
    flight.current = undefined;
    window.clearTimeout(current.timer);
    current.animation?.cancel();
    current.stackNode.style.removeProperty('transform-origin');
    clearPaneJumping(paneScrollKey);
  }, [paneScrollKey]);
  useEffect(() => cancelFlight, [cancelFlight]);

  const reducedMotion = useReducedMotion();
  useEffect(() => { if (reducedMotion) pageSettle.cancel(); }, [reducedMotion, pageSettle]);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const stop = () => pageSettle.cancel();
    // Another zoom step goes on from the pages on screen; any other key ends the glide first.
    const stopOnKey = (event: KeyboardEvent) => {
      if (!pageSettle.running || ZOOM_COMMANDS.has(getReaderShortcut(event)?.command ?? event.key)) return;
      stop();
    };
    const options = { capture: true, passive: true };
    // The wheel ends it too, in the pane's one wheel listener below.
    const presses = ['pointerdown', 'touchstart'] as const;
    for (const type of presses) node.addEventListener(type, stop, options);
    window.addEventListener('keydown', stopOnKey, true);
    return () => {
      for (const type of presses) node.removeEventListener(type, stop, options);
      window.removeEventListener('keydown', stopOnKey, true);
      stop();
    };
  }, [pageSettle, opened.instance]);

  const clearProgrammaticTracking = useCallback(() => {
    columnScrollPage.current = undefined;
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
  /** At the first or last page a tap-zone turn nudges the pages 6px and back instead. */
  const bounceAtBoundary = useCallback((forward: boolean) => {
    haptic('light', true);
    if (prefersReducedMotion()) return;
    const offset = forward ? -6 : 6;
    stack.current?.animate?.([
      { transform: 'translateY(0)' }, { transform: `translateY(${offset}px)` }, { transform: 'translateY(0)' },
    ], { duration: DURATION[3], easing: EASING.enter });
  }, []);
  const history = useOptionalHistoryActions();
  /** A zoom anchor that keeps the page point under (x, y) at (x, y). */
  const anchorAt = (x: number, y: number) => {
    const point = getZoomAnchor(x, y);
    return point && { ...point, clientX: x, clientY: y };
  };
  const scrollColumn = (left: number, top: number, behavior: ScrollBehavior, page: number) => {
    beginProgrammaticScroll(behavior, page);
    const node = root.current;
    const slot = slots.current[page - 1];
    if (behavior === 'smooth' && node && slot) {
      const { height, top: screenTop } = slot.getBoundingClientRect();
      const pageTop = node.scrollTop + screenTop - viewportBounds(node).top;
      const maxTop = Math.max(0, node.scrollHeight - node.clientHeight);
      const targetTop = Math.min(Math.max(0, top), maxTop);
      if (height > 0) pendingJumpAnchor.current = {
        page, y: Math.round(Math.max(0, Math.min(1, (targetTop + node.clientHeight * READING_LINE_RATIO - pageTop) / height)) * 10_000) / 10_000,
      };
    }
    if (reportedPage.current !== page) {
      reportedPage.current = page;
      visiblePageChanged(page);
    }
    root.current?.scrollTo({ left, top, behavior });
    if (behavior === 'instant') track('scroll');
  };
  const columnView = useColumnView({
    root, slots, doc: opened.pdfDoc, docInstance: opened.instance, pages: opened.pages, rotation, scale, fitMode,
    paging: columnPaging && !deskOpen, deskOpen, activeWindow,
    columnScrollBehavior: () => columnScrollPage.current === undefined ? undefined : programmaticScroll.current,
    readingPage: () => readViewportSnapshot('scroll')?.viewport.page ?? reportedPage.current,
    applyZoom: (patch, point) => {
      zoomAnchor.current = point && { ...point, glides: true };
      preferencesChanged(patch);
    },
    scrollTo: scrollColumn,
    bounce: (forward) => bounceAtBoundary(forward),
    onStructureChange: (page) => {
      history?.showToast({ key: 'columnView.ended' });
      goToPage(page, undefined, undefined, true, id);
    },
  });
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const toggle = () => columnView.toggle(anchorAt);
    node.addEventListener(FIT_COLUMN_EVENT, toggle);
    return () => node.removeEventListener(FIT_COLUMN_EVENT, toggle);
  }, []);
  const turnByZone = useEffectEvent((side: TapZoneSide) => {
    const node = root.current;
    if (!node) return;
    const forward = side === 'next';
    if (columnView.step(forward)) return;
    const maxScroll = node.scrollHeight - node.clientHeight;
    if (tapZones === 'page') {
      const target = currentPage + (forward ? 1 : -1);
      if (target >= 1 && target <= pageCount) goToPage(target, undefined, undefined, true, id);
      else if (!forward && node.scrollTop > 1) goToPage(1, undefined, undefined, true, id);
      else bounceAtBoundary(forward);
      return;
    }
    if (forward ? node.scrollTop >= maxScroll - 1 : node.scrollTop <= 1) {
      bounceAtBoundary(forward);
      return;
    }
    // One screen less a 10% overlap, so the last lines stay in view as the first lines of the next screen.
    node.scrollBy({ top: (forward ? 1 : -1) * node.clientHeight * 0.9, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  });
  useTouchGestures({
    root, stack, enabled: compactTouchUi, scale, fitMode, onZoom: gestureZoom, onImmersiveTap,
    onDoubleTap: (where, fallback, gestureIsCurrent) => {
      const hit = document.elementFromPoint?.(where.x, where.y)?.closest('.pdf-page');
      return columnView.doubleTap(hit ? anchorAt(where.x, where.y) : null, fallback, gestureIsCurrent);
    },
    onZoneTap: tapZones !== 'off' ? turnByZone : undefined,
    canTap: () => {
      const selection = window.getSelection();
      const { activeTool, activePopover } = annotations.getSnapshot();
      return (!selection || selection.isCollapsed) && !translations?.getSnapshot().popoverOpen
        && activeTool === 'select' && !activePopover && !openOverlay('.peek-card');
    },
  });

  useLayoutEffect(() => {
    const node = root.current!;
    let measureDeferred = false;
    const measure = (ignoreHorizontalBar = false) => {
      if (isSplitResizing()) {
        measureDeferred = true;
        return;
      }
      measureDeferred = false;
      const style = getComputedStyle(node);
      const rawReserve = Number.parseFloat(style.getPropertyValue('--pill-reserve'));
      const pillReserve = Number.isFinite(rawReserve) && rawReserve > 0 ? rawReserve : PILL_RESERVE;
      // When a side panel or Focus mode narrows a fitted pane, the old wider pages momentarily open a horizontal
      // scrollbar before this commit rescales them. Ignore that transient bar so view.height does not jump back a frame later.
      const height = ignoreHorizontalBar && node.offsetHeight > node.clientHeight
        ? node.offsetHeight - node.clientTop * 2 : node.clientHeight;
      const next = {
        width: node.clientWidth, height, dpr: window.devicePixelRatio || 1, pillReserve,
        topInset: immersive ? Number.parseFloat(style.paddingTop) || 0 : 0,
      };
      if (!next.width || !next.height) return;
      setView((previous) => previous.width === next.width && previous.height === next.height
        && previous.topInset === next.topInset && previous.dpr === next.dpr && previous.pillReserve === next.pillReserve
        ? previous : next);
    };
    let density: MediaQueryList;
    function trackDensity() {
      density?.removeEventListener('change', trackDensity);
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      density.addEventListener('change', trackDensity);
      measure();
    }
    trackDensity();
    measurePane.current = measure;
    const resize = new ResizeObserver(() => measure());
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

  // The shell has made room for a side panel or Focus mode in this same commit. Measuring now, not from the observer, lays the pages
  // out before anything is painted, so no frame shows the new width with the old page size.
  const shellKey = `${openPanels}:${focused}`;
  const lastShell = useRef(shellKey);
  const takeRoom = useRef(() => {});
  takeRoom.current = () => {
    const node = root.current!;
    const ignoreHorizontalBar = fitMode !== 'manual' && !fitBox && !columnView.view;
    const width = node.clientWidth;
    const height = ignoreHorizontalBar && node.offsetHeight > node.clientHeight
      ? node.offsetHeight - node.clientTop * 2 : node.clientHeight;
    // Over a narrow window the panels cover the page and nothing moves.
    if (!width || (width === view.width && height === view.height) || deskOpen || isSplitResizing()) return;
    shellPane.current = { width, height };
    measurePane.current?.(ignoreHorizontalBar);
  };
  useLayoutEffect(() => {
    if (lastShell.current === shellKey) return;
    lastShell.current = shellKey;
    takeRoom.current();
  }, [shellKey]);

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

  const finishColumnScroll = useEffectEvent(() => {
    if (columnScrollPage.current === undefined) return false;
    programmaticScroll.current = 'instant';
    track('scroll');
    columnScrollPage.current = undefined;
    return true;
  });
  const beginProgrammaticScroll = useCallback((behavior: ScrollBehavior, columnPage?: number) => {
    columnScrollPage.current = columnPage;
    pendingJumpAnchor.current = undefined;
    smoothWheel.current?.cancel();
    programmaticScroll.current = behavior;
    if (behavior === 'smooth') markScrollActivity.current?.();
    window.clearTimeout(guardTimer.current);
    guardTimer.current = window.setTimeout(() => {
      finishColumnScroll();
      programmaticScroll.current = undefined;
      pendingJumpAnchor.current = undefined;
    }, behavior === 'instant' ? 120 : 850);
  }, []);

  const onMatchReady = useCallback((id: string, mark: HTMLElement) => {
    const pending = pendingMatch.current;
    if (!activeWindow || pending?.id !== id || !mark.isConnected) return;
    // While a fly-to is still leaving the departure point, the arrival places the match.
    if (flight.current?.phase === 'out') return;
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
    mark.dataset.landed = 'true';
    mark.addEventListener('animationend', () => delete mark.dataset.landed, { once: true });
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
    const shell = shellPane.current !== undefined;
    // Focus mode also hides the tool pill, which can change the scale before the new pane size is in `view`. The layout
    // that has both follows at once, so leave everything to it.
    if (shell && (shellPane.current!.width !== view.width || shellPane.current!.height !== view.height)) return;
    shellPane.current = undefined;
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
    const structure = `${rotation}:${viewMode}:${coverPage}:${stageInset}:${pageGap}:${view.topInset}`;
    // Saved with the reading position, so its form must not change.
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
    const relaid = jumped || Boolean(zoom?.element.isConnected) || signature !== layout.current;
    const seen = pageSettle.take();
    const shellBefore = pageSettle.takeShell();
    const last = laidOut.current;
    laidOut.current = { structure, scale, width: view.width, fitMode };
    const resized = !jumped && !finishedLiveZoom && signature !== layout.current
      && last.structure === structure && (shell || last.width === view.width) ? seen : undefined;
    // Zooms and fits the reader asks for glide, and so do the pages a side panel or Focus mode makes room for. A fit that corrects itself (trimmed margins measured, a window made
    // taller) does not, unless it belongs to a glide under way: a zoom can add or remove the sideways scrollbar.
    const asked = shell || (last.scale !== scale && (zoom ? zoom.glides : fitMode === 'manual' || last.fitMode !== fitMode));
    const glides = asked || (!zoom && pageSettle.running) ? resized : undefined;
    const before = !zoom && (glides || (pageSettle.holding && last.scale === scale)) ? resized : undefined;
    if (asked) settlePace.current = shell || zoom || fitMode !== 'manual' ? 3 : 2;
    const settlePages = () => {
      if (!glides) return;
      // Entering or leaving Fit column; the scrollbar it adds or removes must not cut that glide short.
      if (asked) settleReach.current = zoom ? COLUMN_REACH : undefined;
      if (!pageSettle.start(node, paneScrollKey, glides, motionDuration(settlePace.current), settleReach.current)) {
        clearPaneZooming(paneScrollKey);
      }
    };
    // Zooms, Fit width and the shell's changes keep the reading line. Fit page and Fit column choose their own place, but
    // a panel that leaves the page its size leaves it where it is.
    const holdsLine = asked ? fitMode !== 'fit-page' || last.scale === scale : pageSettle.holding;
    if (relaid) {
      cancelFlight();
      pageSettle.cancel(!glides);
      if (!before) pageSettle.keep(node, undefined);
    }
    if (!jumped && zoom?.element.isConnected) {
      const page = zoom.element.getBoundingClientRect();
      const offset = zoomScrollOffset(
        { x: node.scrollLeft, y: node.scrollTop },
        { x: page.left + page.width * zoom.x, y: page.top + page.height * zoom.y },
        { x: zoom.clientX, y: zoom.clientY },
      );
      layout.current = signature;
      pendingMatch.current = null;
      const left = node.scrollWidth > node.clientWidth ? offset.x : 0;
      if (zoom.columnPage !== undefined) scrollColumn(left, offset.y, 'instant', zoom.columnPage);
      else {
        beginProgrammaticScroll('instant');
        node.scrollTo({ left, top: offset.y, behavior: 'instant' });
      }
      if (finishedLiveZoom) clearPaneZooming(paneScrollKey);
      settlePages();
      return;
    }
    if (finishedLiveZoom) clearPaneZooming(paneScrollKey);
    if (!jumped && signature === layout.current && previousFitBox.current === fitBox) return;
    previousFitBox.current = fitBox;
    const initial = !layout.current;
    // Restructuring the split tree can remount a viewer with a more recent live position.
    const liveViewport = initial ? getWindowViewport?.(id, tabId) : undefined;
    const restoredViewport = liveViewport
      ?? (jumped && navigation.restoreViewport && !navigation.rect && !navigation.matchId ? savedViewport : undefined);
    const matchId = activeWindow && !restoredViewport ? navigation.matchId : null;
    const trimmedHorizontalOffset = (pageNumber: number, stage: Bounds) => {
      if (!fitBox || columnView.view) return undefined;
      const row = metrics.byPage[pageNumber - 1]?.row;
      if (!row?.pages.length) return undefined;
      const first = row.pages[0].number;
      const last = row.pages.at(-1)!.number;
      const leftPage = slots.current[first - 1]?.getBoundingClientRect();
      const rightPage = first === last ? leftPage : slots.current[last - 1]?.getBoundingClientRect();
      if (!leftPage || !rightPage) return undefined;
      const leftBox = denormalizeRect(fitBox, opened.pages[first - 1].rotation + rotation);
      const rightBox = first === last ? leftBox : denormalizeRect(fitBox, opened.pages[last - 1].rotation + rotation);
      const left = leftPage.left + leftPage.width * leftBox.x;
      const right = rightPage.left + rightPage.width * (rightBox.x + rightBox.width);
      return (left + right - stage.left - stage.right) / 2;
    };
    if (restoredViewport?.layoutSignature === signature && typeof restoredViewport.scrollTop === 'number') {
      const { page, y, x, scrollTop, scrollLeft = 0 } = restoredViewport;
      const trimmedOffset = trimmedHorizontalOffset(page, viewportBounds(node));
      const left = trimmedOffset === undefined ? scrollLeft : node.scrollLeft + trimmedOffset;
      lastNavigation.current = { sequence: navigation.sequence, windowId: id, tabId, instance: opened.instance };
      layout.current = signature;
      pendingMatch.current = null;
      anchor.current = { page, y, x };
      reportedPage.current = page;
      beginProgrammaticScroll('instant');
      node.scrollTo({ top: scrollTop, left, behavior: 'instant' });
      if (canReportViewport) reportCurrentViewport();
      return;
    }
    // A fit is measured after the first layout. The top of the viewport can lie on an earlier page than the reading
    // line, so its anchor alone would move a short page.
    const held = !jumped && anchorsClose(resumed.current, lastReadingAnchor.current) ? resumed.current : undefined;
    // At the very top of a document the top stays put, as saved positions do.
    const line = before && holdsLine && !before.atTop ? heldOnScreen(node, before) : undefined;
    const point = line ? { page: slots.current.indexOf(line.element) + 1, y: line.y, x: line.x } : held ?? (restoredViewport
      ? { page: clampPage(restoredViewport.page, opened.pages.length), y: restoredViewport.y, x: restoredViewport.x }
      : jumped ? { page: currentPage, y: 0, x: 0.5 } : anchor.current);
    const target = slots.current[point.page - 1];
    if (!target) return;
    const stage = viewportBounds(node);
    const page = target.getBoundingClientRect();
    const behavior = jumped && !restoredViewport && !initial && !navigation.instant ? scrollBehavior() : 'instant';
    // Phase 13: where the reader is leaving from, for the return marker, journey rail and precise history.
    const departure = {
      page: reportedPage.current,
      y: lastReadingAnchor.current?.page === reportedPage.current ? lastReadingAnchor.current.y : anchor.current.y,
    };
    const longJump = jumped && !initial && !restoredViewport && Math.abs(point.page - departure.page) > FLY_MIN_PAGE_DISTANCE;
    const stackNode = stack.current;
    const fly = longJump && behavior === 'smooth' && typeof stackNode?.animate === 'function';
    const scrollMode: ScrollBehavior = fly ? 'instant' : behavior;
    lastNavigation.current = { sequence: navigation.sequence, windowId: id, tabId, instance: opened.instance };
    layout.current = signature;
    if (jumped) {
      anchor.current = point;
      reportedPage.current = point.page;
      pendingMatch.current = matchId ? { id: matchId, behavior: scrollMode } : null;
      const origin = jumpOriginRef.current;
      if (origin && point.page === origin.page) {
        setJumpOrigin(null);
      } else if (longJump && !navigation.fromHistory) {
        setJumpOrigin({ page: departure.page, key: navigation.sequence });
      }
    }
    const readingMark = matchId && jumped ? target.querySelector<HTMLElement>('.pdf-match.active') : null;
    if (readingMark && matchId) {
      onMatchReady(matchId, readingMark);
      return;
    }
    const rect = jumped && !restoredViewport && navigation.rect
      ? denormalizeRect(navigation.rect, opened.pages[point.page - 1].rotation + rotation)
      : undefined;
    const isResume = !line && Boolean(restoredViewport?.resume || held);
    resumed.current = isResume ? point : undefined;
    // A history step back to a recorded anchor restores the reading line exactly, as resuming does.
    const anchorY = jumped && !restoredViewport && navigation.anchorY !== undefined ? navigation.anchorY : undefined;
    const readingY = isResume ? point.y : anchorY;
    const pageDocTop = node.scrollTop + page.top - stage.top;
    const x = rect ? rect.x + rect.width / 2 : point.x;
    const targetTop = line ? Math.max(0, pageDocTop + page.height * line.y - line.screenY) : readingY !== undefined
      ? (point.page === 1 && readingY <= 0
        ? 0
        : Math.max(0, pageDocTop + page.height * readingY - node.clientHeight * READING_LINE_RATIO))
      : pageDocTop - stageInset + (rect && page.height > node.clientHeight - 2 * stageInset
        ? Math.max(0, (rect.y + rect.height / 2) * page.height - node.clientHeight * .35)
        : page.height * point.y);
    const horizontal = trimmedHorizontalOffset(point.page, stage)
      ?? (restoredViewport || page.left < stage.left || page.right > stage.right
        ? page.left + page.width * x - (stage.left + stage.right) / 2
        : 0);

    const commit = () => {
      beginProgrammaticScroll(scrollMode);
      node.scrollTo({
        top: targetTop,
        left: node.scrollLeft + horizontal,
        behavior: scrollMode,
      });
      const destScrollTop = scrollMode === 'instant'
        ? node.scrollTop
        : Math.max(0, node.scrollHeight > node.clientHeight
          ? Math.min(targetTop, node.scrollHeight - node.clientHeight)
          : targetTop);
      const destAnchor: ReadingAnchor | undefined = readingY !== undefined
        ? { page: point.page, y: readingY }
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
      pendingJumpAnchor.current = scrollMode === 'smooth' ? destAnchor : undefined;
      if ((line || readingY !== undefined) && page.height > 0) {
        // Keep anchor.current as a top-of-viewport offset so subsequent zoom/resize preserves the viewport accurately.
        const topY = Math.max(0, Math.min(1, (destScrollTop + stageInset - pageDocTop) / page.height));
        anchor.current = { page: point.page, y: topY, x: point.x };
        if (isResume && resumeShownFor.current !== opened.instance && point.y > RESUME_MARKER_MIN_Y) {
          resumeShownFor.current = opened.instance;
          setResumeMarker({ page: point.page, y: point.y, key: navigation.sequence });
        }
      }
      if (scrollMode === 'instant' && canReportViewport) {
        publishViewport(
          { ...anchor.current, scrollTop: node.scrollTop, scrollLeft: node.scrollLeft, layoutSignature: signature },
          destAnchor,
        );
      }
    };

    if (!fly || !stackNode) {
      commit();
      if (before) {
        pageSettle.keep(node, line);
        settlePages();
      }
      if (shell && activeWindow && shellBefore) {
        pageSettle.startShell(node, shellBefore, motionDuration(3), Boolean(focused));
      }
      return;
    }
    // Fly-to: shrink and dim the departure (transform / opacity only, no canvas work), jump instantly, then grow the
    // destination back. Warmup pauses for the whole flight so the pages passed over are never rendered.
    const centre = () => `50% ${Math.round(node.scrollTop - stackNode.offsetTop + node.clientHeight / 2)}px`;
    const destinationY = readingY ?? (rect ? rect.y + rect.height / 2 : point.y);
    setJourney({
      from: documentRatio(offsets, departure.page, departure.y),
      to: documentRatio(offsets, point.page, destinationY),
      key: navigation.sequence,
    });
    markPaneJumping(paneScrollKey, FLY_OUT_MS + FLY_IN_MS);
    // Hold page tracking at the destination while the departure is still on screen.
    beginProgrammaticScroll('instant');
    stackNode.style.transformOrigin = centre();
    const leaving = stackNode.animate(
      [{ transform: 'scale(1)', opacity: 1 }, { transform: `scale(${FLY_SCALE})`, opacity: FLY_DIM }],
      { duration: FLY_OUT_MS, easing: EASING.exit, fill: 'forwards' },
    );
    const current: Flight = { phase: 'out', stackNode, animation: leaving };
    current.timer = window.setTimeout(() => {
      if (flight.current !== current) return;
      current.phase = 'in';
      current.timer = undefined;
      commit();
      stackNode.style.transformOrigin = centre();
      const arriving = stackNode.animate(
        [{ transform: `scale(${FLY_SCALE})`, opacity: FLY_DIM }, { transform: 'scale(1)', opacity: 1 }],
        { duration: FLY_IN_MS, easing: EASING.enter },
      );
      leaving.cancel();
      current.animation = arriving;
      void arriving.finished.then(() => {
        if (flight.current !== current) return;
        flight.current = undefined;
        stackNode.style.removeProperty('transform-origin');
        if (jumpOriginRef.current?.page === reportedPage.current) setJumpOrigin(null);
      }, () => undefined);
      const pending = pendingMatch.current;
      const mark = pending ? target.querySelector<HTMLElement>('.pdf-match.active') : null;
      if (pending && mark) onMatchReady(pending.id, mark);
    }, FLY_OUT_MS);
    flight.current = current;
  }, [deskOpen, activeWindow, focused, navigation, currentPage, savedViewport, getWindowViewport, scale, fitMode, fitBox, rotation, viewMode, coverPage, view, opened.pages,
    opened.instance, id, tabId, beginProgrammaticScroll, onMatchReady, stageInset, pageGap, canReportViewport, publishViewport,
    cancelFlight, metrics, offsets, paneScrollKey, pageSettle]);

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
  const captureLayout = useCallback(() => {
    const node = root.current;
    // The shell's changes are measured before it makes room; by the next layout the pages have already moved.
    if (node?.clientHeight && !shellPane.current) {
      pageSettle.capture(node, () => pageLocator.rowPagesAt(node.clientHeight * READING_LINE_RATIO).map(pageLocator.getPageElement), activeWindow);
    }
  }, [pageSettle, pageLocator, activeWindow]);
  // The dock beside the page glides it as a side panel does, from its own commit. A page not drawn yet just takes its place.
  const beforeDock = useRef<{ width: number; height: number; left: number; top: number }>(undefined);
  useLayoutEffect(() => {
    const node = root.current!;
    return watchDock(node, {
      before() {
        if (!node.querySelector('.pdf-canvas-stage[data-painted]')) return;
        beforeDock.current = { width: node.clientWidth, height: node.clientHeight, left: node.scrollLeft, top: node.scrollTop };
        captureLayout();
      },
      after() {
        const from = beforeDock.current;
        beforeDock.current = undefined;
        // Between two tabs the dock is gone for a moment, and the wider pane can lose its sideways scroll.
        if (from && from.width === node.clientWidth && from.height === node.clientHeight) node.scrollTo({ ...from, behavior: 'instant' });
        else flushSync(() => from ? takeRoom.current() : measurePane.current?.());
      },
    });
  }, [captureLayout]);
  const readingPageMark = useRef<HTMLElement | undefined>(undefined);
  /** Marks the page under the reading line for the paper-depth shadow (a DOM attribute, no React render). */
  const markReadingPage = (pageNumber: number) => {
    const element = slots.current[pageNumber - 1];
    if (element === readingPageMark.current) return;
    readingPageMark.current?.removeAttribute('data-reading-page');
    element?.setAttribute('data-reading-page', '');
    readingPageMark.current = element;
  };
  const { cancelIdle, resumeIdle } = usePageWarmup({
    opened, openTabCount, windowCount, scale, rotation, dpr, compactTouchUi, hasViewport,
    deskOpen, currentPage, reportedPage, navigationSequence: navigation.sequence, active: canvasPages,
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
    const readingCandidates = candidates.length && columnScrollPage.current === undefined ? candidates : [[page, box] as const];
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
      if (isPaneJumping(paneScrollKey) || isPaneZooming(paneScrollKey)) resetAhead();
      const nextActive = isActive();
      if (active === nextActive) return;
      active = nextActive;
      if (!active) {
        sampleAhead(false);
        updatePageSets();
        resumeIdle();
      }
    });
    if (!active) resumeIdle();

    function runTracking() {
      frame = undefined;
      updatePageSets(undefined, trackingSource === 'scroll' && sampleAhead(isPaneScrolling(paneScrollKey)));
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
      const now = performance.now();
      if (compactTouchUi || programmaticScroll.current || isSplitResizing() || document.hidden
        || isPaneZooming(paneScrollKey) || isPaneJumping(paneScrollKey)) rapid.reset();
      else rapid.move(node.scrollTop, now);
      const sign = rapid.direction(now);
      landing.current.clear();
      if (sign) {
        const { metrics, view } = renderLayout.current;
        landing.current = projectedPages(metrics.rowMetrics, node.scrollTop, node.clientHeight,
          node.scrollHeight - node.clientHeight, view.topInset, sign);
      }
      if (!node.dataset.folioVisible) node.dataset.folioVisible = 'true';
      window.clearTimeout(folioTimer.current);
      folioTimer.current = window.setTimeout(() => {
        delete node.dataset.folioVisible;
      }, DURATION.folioHold);
      if (programmaticScroll.current !== 'instant') markScrolling();
      schedule('scroll');
    }
    function onScrollEnd() {
      if (smoothWheel.current?.isGliding()) return;
      if (programmaticScroll.current && frame !== undefined) {
        cancelAnimationFrame(frame);
        frame = undefined;
      }
      if (!finishColumnScroll()) track('scroll', true);
      programmaticScroll.current = undefined;
      pendingJumpAnchor.current = undefined;
      window.clearTimeout(guardTimer.current);
      // Clearing an active pane synchronously reconciles its page sets via the subscription.
      if (isPaneScrolling(paneScrollKey)) clearPaneScrolling(paneScrollKey);
      else updatePageSets();
    }
    const resetAhead = () => {
      rapid.reset();
      if (sampleAhead(false)) updatePageSets(undefined, true);
    };
    const stopResize = subscribeSplitResizing(resetAhead);
    document.addEventListener('visibilitychange', resetAhead);
    scheduleTracking.current = schedule;
    markScrollActivity.current = markScrolling;
    node.addEventListener('scroll', onScroll, { passive: true });
    node.addEventListener('scrollend', onScrollEnd);
    node.addEventListener('pointerdown', releaseTracking, true);
    const onKeyDown = (event: KeyboardEvent) => { if (!event.defaultPrevented) releaseTracking(); };
    node.addEventListener('keydown', onKeyDown);
    return () => {
      rapid.reset();
      stopResize();
      document.removeEventListener('visibilitychange', resetAhead);
      scheduleTracking.current = undefined;
      markScrollActivity.current = undefined;
      node.removeEventListener('scroll', onScroll);
      window.clearTimeout(folioTimer.current);
      delete node.dataset.folioVisible;
      node.removeEventListener('scrollend', onScrollEnd);
      node.removeEventListener('pointerdown', releaseTracking, true);
      node.removeEventListener('keydown', onKeyDown);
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
  }, [releaseTracking, cancelIdle, resumeIdle, clearLiveZoomDom, paneScrollKey, opened.instance, compactTouchUi, rapid]);

  useEffect(() => {
    const node = root.current!;
    const wheel = createSmoothWheelController(node, { onStep: () => markScrollActivity.current?.() });
    smoothWheel.current = wheel;
    // Keep the wheel listener in place when pane tracking is reset.
    function onWheel(event: WheelEvent) {
      pageSettle.cancel();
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
  }, [clearProgrammaticTracking, releaseTracking, pageSettle]);

  const autoScrollPlaying = useAutoScrollPlaying();
  const autoScrollRunning = autoScrollPlaying && activeWindow && !deskOpen && hasViewport;
  useLayoutEffect(() => {
    if (autoScrollRunning) smoothWheel.current?.cancel();
  }, [autoScrollRunning, paneScrollKey]);
  useAutoScroll(root, {
    paneId: paneScrollKey, playing: autoScrollRunning,
    isBlocked: () => Boolean(annotations.getSnapshot().activePopover || translations?.getSnapshot().popoverOpen
      || openOverlay('dialog[open], .peek-card, .session-end-card, .eye-rest-card')),
  });

  const focusPaneRef = useRef(focusPane);
  focusPaneRef.current = focusPane;
  /** The return capsule is "Alt + ←": back along the history to the exact departure line. */
  const returnToOrigin = useCallback(() => {
    focusPaneRef.current();
    setJumpOrigin(null);
    goBack(id);
  }, [goBack, id]);
  const jumpToPeek = useCallback((target: DestinationTarget) => {
    focusPaneRef.current();
    goToPage(target.pageNumber, linkTargetRect(target), undefined, undefined, id);
  }, [goToPage, id]);
  const jumpToMark = useCallback((target: MarginTarget) => {
    focusPaneRef.current();
    if (target.matchIndex !== undefined && selectMatch) selectMatch(target.matchIndex, id);
    // A spot on the rail (a scrub, or a click between marks) lands on the reading line.
    else if (target.y !== undefined) goToPage(target.page, undefined, undefined, undefined, id, false, target.y);
    else goToPage(target.page, target.rect, undefined, undefined, id);
  }, [goToPage, selectMatch, id]);
  const finishJourney = useCallback(() => setJourney(null), []);

  const skimming = useSkimming(paneScrollKey);
  const passing = usePassing(paneScrollKey);
  const passStop = usePassStop(paneScrollKey);
  const hasComments = useSyncExternalStore(annotations.subscribe, () => {
    const snapshot = annotations.getSnapshot();
    return snapshot.documentId === opened.docMeta.id &&
      snapshot.annotations.some(note => note.kind === 'note' || note.comment?.trim());
  });
  const margins = useMemo(() => metrics.rowMetrics.map(row => marginMode(marginGutter({
    paneWidth: view.width, contentWidth: metrics.minWidth, rowWidth: row.width, marginMap: marginMapEnabled,
  }), marginNotes ?? 'auto')), [metrics, view.width, marginMapEnabled, marginNotes]);
  // A first Add note creates an empty highlight. Keep the layer alive through its first edit.
  const requested = useMarginEditorRequest();
  const drafting = useSyncExternalStore(annotations.subscribe, () => Boolean(activeWindow && requested &&
    annotations.getSnapshot().documentId === opened.docMeta.id &&
    annotations.getSnapshot().annotations.some(note => note.id === requested.id)));
  const showMargin = useMemo(() => (hasComments || drafting) && margins.some(margin => margin.mode !== 'none'),
    [hasComments, drafting, margins]);
  const paneMode = margins[baseLayout.byPage[currentPage - 1]?.rowIndex]?.mode;
  const noRoom = activeWindow && !deskOpen && hasViewport && hasComments &&
    marginNotes !== 'off' && paneMode === 'none' && window.innerWidth > 760;
  const makeRoom = useEffectEvent(() => {
    history?.dismissToast();
    setPreferences(fitMode === 'manual' ? { notesRoom: true, fitMode: 'fit-page' } : { notesRoom: true });
  });
  useEffect(() => {
    if (!noRoom || !history || roomHintShown.has(opened.pdfDoc)) return;
    roomHintShown.add(opened.pdfDoc);
    history.showToast({ key: 'margin.noRoom', action: { labelKey: 'margin.makeRoom', onAction: makeRoom } }, opened.docMeta.id);
    const id = history.getSnapshot().toast?.id;
    return () => {
      if (history.getSnapshot().toast?.id === id) history.dismissToast();
    };
  }, [noRoom, history, opened.pdfDoc, opened.docMeta.id]);
  const [marginReady, setMarginReady] = useState(false);
  useEffect(() => {
    if (showMargin && !marginReady) void loadMargin().then(() => setMarginReady(true));
  }, [showMargin, marginReady]);

  // Phase 29 W2 · matching reads the whole Library, so it waits until the reader has the page.
  const [deskReady, setDeskReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      void warmDeskReferences(opened.docMeta.id).catch(() => undefined).then(() => setDeskReady(true));
    }, DESK_REFERENCES_DELAY_MS);
    return () => clearTimeout(timer);
  }, [opened.docMeta.id]);

  // Give the folio a place on the sheet when the desk has no room beside it.
  const renderRow = useCallback((
    row: typeof rows[number], index: number, canvasPages: ReadonlySet<number>, visiblePages: ReadonlySet<number>,
  ) => (
    <div className="page-row" style={{ gap: pageGap }} key={row[0].number}
      data-margin-mode={margins[index].mode}
      data-marginalia={showMargin && marginReady && margins[index].mode !== 'none' ? margins[index].mode : undefined}
      data-inset-folio={(Math.max(view.width, metrics.minWidth) - metrics.rowMetrics[index].width) / 2 < 48 || undefined}>
      {row.map(({ number, geometry }, col) => {
        const { mode, width } = margins[index];
        const active = visiblePages.has(number) || visiblePages.has(number - 1) || visiblePages.has(number + 1);
        const dimensions = rotateDimensions(geometry, rotation);
        const pageRotation = normalizeRotation(geometry.rotation + rotation);
        return (
          <div className="pdf-page-slot" key={number}
            data-spread-side={row.length === 2 ? (col === 0 ? 'left' : 'right') : undefined}>
            <PdfPage
              doc={opened.pdfDoc} docInstance={opened.instance} documentId={opened.docMeta.id}
              geometry={geometry} number={number}
              scale={scale} rotation={rotation} dpr={dpr} t={t}
              active={hasViewport && canvasPages.has(number)}
              isVisible={hasViewport && (visiblePages.has(number) || activeMatch?.pageNumber === number)}
              paneScrollKey={paneScrollKey} getRenderPriority={getRenderPriority} direction={direction}
              suppressMarkupAnnotations={Boolean(opened.docMeta.pdfAnnotationsSuppressed)}
              matches={matches.get(number)}
              activeMatch={activeMatch?.pageNumber === number ? activeMatch.id : null}
              onMatchReady={onMatchReady}
              pulseRect={navigation.pulsePage === number ? navigation.rect ?? pageLandingRect : undefined}
              pulseSequence={navigation.pulsePage === number ? navigation.sequence : undefined}
              resumeMarkerY={resumeMarker?.page === number ? resumeMarker.y : undefined}
              resumeMarkerKey={resumeMarker?.page === number ? resumeMarker.key : undefined}
              fadingGloss={fadingGloss}
              textReferences={textReferences}
              figureColors={paper === 'night' ? keepFigureColors : 'off'}
            />
            {deskReady && active && mode !== 'none' && <DeskRefMarks
              documentId={opened.docMeta.id} docInstance={opened.instance} pageNumber={number} paneId={paneScrollKey}
              rotation={pageRotation} side={row.length === 2 && !col ? 'left' : 'right'} pageHeight={dimensions.height * scale} />}
            <PlaceholderSlips documentId={opened.docMeta.id} pageNumber={number} side={row.length === 2 && !col ? 'left' : 'right'} />
            <span className="page-folio" aria-hidden="true">{number}</span>
            {showMargin && mode !== 'none' && <Suspense fallback={null}>
              <MarginNotesLayer documentId={opened.docMeta.id} pageNumber={number} paneId={paneScrollKey}
                active={active} rotation={pageRotation} side={row.length === 2 && !col ? 'left' : 'right'}
                mode={mode} width={width} pageWidth={dimensions.width * scale} pageHeight={dimensions.height * scale} />
            </Suspense>}
            {skimming && <Suspense fallback={null}>
              <SkimLayer opened={opened} pageNumber={number} paneId={paneScrollKey} active={active} rotation={pageRotation} />
            </Suspense>}
            {passing && active && <Suspense fallback={null}>
              <PassLayer pageNumber={number} paneId={paneScrollKey} rotation={pageRotation} />
            </Suspense>}
          </div>
        );
      })}
    </div>
  ), [metrics, view.width, margins, showMargin, marginReady, deskReady, skimming, passing, opened, scale, rotation, dpr,
    hasViewport, t, paneScrollKey, getRenderPriority, direction, matches, activeMatch,
    onMatchReady, navigation, pageGap, resumeMarker, fadingGloss, textReferences, paper, keepFigureColors]);

  // Keep the full document's DOM anchors. Reuse inactive row elements when
  // only the viewport moves, including the two neighbors used by margin notes.
  const inactiveRows = useMemo(() => {
    const empty = new Set<number>();
    return rows.map((row, index) => renderRow(row, index, empty, empty));
  }, [rows, renderRow]);
  const pageRows = useMemo(() => {
    const result = inactiveRows.slice();
    const indices = new Set<number>();
    function include(page: number) {
      const entry = baseLayout.byPage[page - 1];
      if (entry) indices.add(entry.rowIndex);
    }
    for (const page of canvasPages) include(page);
    for (const page of visiblePages) {
      include(page - 1);
      include(page);
      include(page + 1);
    }
    for (const index of indices) result[index] = renderRow(rows[index], index, canvasPages, visiblePages);
    return result;
  }, [rows, baseLayout, inactiveRows, renderRow, canvasPages, visiblePages]);

  // Lamp and ruler belong to the active window only; inactive panes are shaded by CSS instead.
  const focusLayers = activeWindow && hasViewport && !deskOpen;

  return (
    <main
      className="reader-scroll scroll-area"
      data-marginalia={showMargin && marginReady && paneMode !== 'none' ? paneMode : undefined}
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
      data-column-view={columnView.view ? 'on' : undefined}
    >
      <BeforeLayout layoutKey={`${scale}:${view.width}:${view.height}:${shellKey}`} capture={captureLayout} />
      <ChapterCard outline={opened.outline} numPages={pageCount} currentPage={currentPage}
        navigationSequence={navigation.sequence} instance={opened.instance} depth={cardDepth} />
      <div className="visually-hidden" aria-live="polite">
        {resumeMarker && <span role="status">{t('progress.resumedHere', { page: resumeMarker.page })}</span>}
      </div>
      {hasViewport && !deskOpen && (marginMapEnabled || journey || (!compactTouchUi && jumpOrigin)) && <div className="pane-rail-anchor">
        {marginMapEnabled && <MarginMap opened={opened} offsets={offsets} railHeight={view.height} topInset={view.topInset}
          root={root} matches={visibleMatches} currentMatch={activeMatch ? activeMatchIndex : undefined} passStop={passStop} rotation={rotation} touch={compactTouchUi} paneScrollKey={paneScrollKey} peekEnabled={peekEnabled} onNavigate={jumpToMark} />}
        {journey && <JourneyRail key={`journey-${journey.key}`} journey={journey} height={view.height} onDone={finishJourney} />}
        {!compactTouchUi && jumpOrigin && <button type="button" className="jump-origin-marker hit" key={`origin-${jumpOrigin.key}`}
          style={{ bottom: 12 + view.topInset - view.height }} onClick={returnToOrigin}
          data-tip={t('journey.backAria', { page: jumpOrigin.page })} aria-label={t('journey.backAria', { page: jumpOrigin.page })}>
          <span aria-hidden="true">↩</span>{t('journey.back', { page: jumpOrigin.page })}
        </button>}
      </div>}
      {peekEnabled && <PeekHost opened={opened} windowId={paneScrollKey} paper={paper} compact={compactTouchUi}
        onJump={jumpToPeek} />}
      {passing && <Suspense fallback={null}><PassControls opened={opened} rotation={rotation} paneId={paneScrollKey} /></Suspense>}
      {focusLayers && ruler.enabled && <ReadingRuler root={root} locator={pageLocator} doc={opened.pdfDoc}
        docInstance={opened.instance} pages={opened.pages} scale={scale} rotation={rotation} ruler={ruler} touch={compactTouchUi}
        withLamp={lampMode !== 'off' && !skimming && !passing} layoutKey={ambienceLayoutKey} />}
      <div
        className="page-stack"
        ref={stack}
        style={{ '--stage-inset': `${stageInset}px`, gap: pageGap, visibility: view.width ? undefined : 'hidden' } as CSSProperties}
      >
        {pageRows}
        <Presence show={focusLayers && lampMode !== 'off' && !skimming && !passing}>
          <ReadingLampLayer root={root} stack={stack} locator={pageLocator}
            doc={opened.pdfDoc} docInstance={opened.instance} pages={opened.pages} rotation={rotation}
            mode={lampMode === 'off' ? 'follow-scroll' : lampMode} dim={lampDim} layoutKey={ambienceLayoutKey} />
        </Presence>
      </div>
      {hasViewport && !columnView.view && <EndColophon pages={pageCount} documentId={opened.docMeta.id} finishedBefore={finishedBefore} near={visiblePages.has(pageCount)} root={root} />}
    </main>
  );
});
