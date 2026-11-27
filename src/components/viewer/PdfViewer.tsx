import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { groupMatches } from '../../core/pdf/search';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { fitScale, PAGE_GAP, STAGE_INSET } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useReaderStore } from '../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import type { OpenDocument } from '../../store/readerState';
import { mostVisiblePage, viewportBounds } from './geometry';
import { PdfPage } from './PdfPage';
import { useTouchGestures, zoomScrollOffset } from './useTouchGestures';
import type { GestureZoom } from './useTouchGestures';

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
}

export function PdfViewer({ opened, onImmersiveTap }: { opened: OpenDocument; onImmersiveTap?: () => void }) {
  const {
    state: { preferences, navigation, currentPage, activeMatchIndex, searchMatches },
    setVisiblePage, setEffectiveScale, setPreferences,
  } = useReaderStore();
  const { t } = useI18n();
  const annotations = useAnnotationActions();
  const translations = useOptionalTranslationActions();
  const { compactTouchUi, maxDpr, preloadMarginPx } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { fitMode, rotation, viewMode } = preferences;
  const root = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const slots = useRef<HTMLElement[]>([]);
  const [view, setView] = useState({ width: 0, height: 0, dpr: window.devicePixelRatio || 1 });
  const [active, setActive] = useState<Set<number>>(() => new Set([currentPage]));
  const near = useRef(active);
  const scheduleTracking = useRef<(() => void) | undefined>(undefined);
  const lastSequence = useRef(-1);
  const layout = useRef('');
  const suppressTracking = useRef(false);
  const guardTimer = useRef<number | undefined>(undefined);
  const pendingMatch = useRef<{ id: string; behavior: ScrollBehavior } | null>(null);
  const anchor = useRef({ page: currentPage, y: 0, x: 0.5 });
  const zoomAnchor = useRef<{ element: HTMLElement; x: number; y: number; clientX: number; clientY: number } | null>(null);
  const reportedPage = useRef(currentPage);

  const matches = useMemo(() => groupMatches(searchMatches), [searchMatches]);
  const activeMatch = searchMatches[activeMatchIndex];
  const rows = useMemo(() => {
    const perRow = viewMode === 'double' ? 2 : 1;
    const pages = opened.pages.map((geometry, offset) => ({ geometry, number: offset + 1 }));
    return Array.from({ length: Math.ceil(pages.length / perRow) }, (_, index) =>
      pages.slice(index * perRow, (index + 1) * perRow));
  }, [opened.pages, viewMode]);
  const scale = useMemo(() => fitMode === 'manual'
    ? preferences.scale
    : fitScale(opened.pages, {
      width: view.width - STAGE_INSET * 2,
      height: view.height - STAGE_INSET * 2,
    }, fitMode, viewMode, rotation), [
    fitMode, preferences.scale, opened.pages, view.width, view.height, viewMode, rotation,
  ]);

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
    setPreferences(zoom);
  }

  useTouchGestures({
    root, stack, enabled: compactTouchUi, scale, fitMode, onZoom: gestureZoom, onImmersiveTap,
    canTap: () => {
      const selection = window.getSelection();
      return (!selection || selection.isCollapsed) && !translations?.getSnapshot().popoverOpen
        && annotations.getSnapshot().activeTool === 'select';
    },
  });

  useLayoutEffect(() => {
    const node = root.current!;
    const measure = () => {
      const next = { width: node.clientWidth, height: node.clientHeight, dpr: window.devicePixelRatio || 1 };
      setView((previous) => previous.width === next.width && previous.height === next.height
        && previous.dpr === next.dpr ? previous : next);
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
  }, []);

  useLayoutEffect(() => {
    const node = root.current!;
    const elements = Array.from(stack.current!.querySelectorAll<HTMLElement>('[data-page-number]'));
    slots.current = elements;
    const observer = new IntersectionObserver((entries) => {
      const updated = new Set(near.current);
      for (const entry of entries) {
        const number = Number((entry.target as HTMLElement).dataset.pageNumber);
        if (entry.isIntersecting) updated.add(number);
        else updated.delete(number);
      }
      near.current = updated;
      setActive(updated);
      scheduleTracking.current?.();
    }, { root: node, rootMargin: `${preloadMarginPx}px 0px` });
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [rows, preloadMarginPx]);

  useLayoutEffect(() => setEffectiveScale(scale), [scale, setEffectiveScale]);

  const beginProgrammaticScroll = useCallback(() => {
    suppressTracking.current = true;
    window.clearTimeout(guardTimer.current);
    guardTimer.current = window.setTimeout(() => {
      suppressTracking.current = false;
    }, 850);
  }, []);

  const onMatchReady = useCallback((id: string, mark: HTMLElement) => {
    const pending = pendingMatch.current;
    if (pending?.id !== id || !mark.isConnected) return;
    const node = root.current!;
    const page = mark.closest<HTMLElement>('[data-page-number]')!;
    const box = page.getBoundingClientRect();
    const stage = viewportBounds(node);
    const markBox = mark.getBoundingClientRect();
    const y = box.height <= node.clientHeight - 2 * STAGE_INSET
      ? box.top - STAGE_INSET
      : Math.max(box.top - STAGE_INSET, markBox.top - node.clientHeight * 0.35);
    const markVisible = markBox.left >= stage.left && markBox.right <= stage.right;
    pendingMatch.current = null;
    beginProgrammaticScroll();
    node.scrollTo({
      top: node.scrollTop + y - stage.top,
      left: node.scrollLeft + (markVisible ? 0 : (markBox.left + markBox.right - stage.left - stage.right) / 2),
      behavior: pending.behavior,
    });
  }, [beginProgrammaticScroll]);

  useLayoutEffect(() => {
    if (!view.width || !view.height) return;
    const node = root.current!;
    const signature = `${scale}:${rotation}:${viewMode}:${view.width}:${view.height}`;
    const jumped = navigation.sequence !== lastSequence.current;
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
      beginProgrammaticScroll();
      node.scrollTo({ left: offset.x, top: offset.y, behavior: 'instant' });
      return;
    }
    if (!jumped && signature === layout.current) return;
    const initial = !layout.current;
    const point = jumped ? { page: currentPage, y: 0, x: 0.5 } : anchor.current;
    const target = slots.current[point.page - 1];
    if (!target) return;
    const stage = viewportBounds(node);
    const page = target.getBoundingClientRect();
    const behavior = jumped && !initial ? scrollBehavior() : 'instant';
    lastSequence.current = navigation.sequence;
    layout.current = signature;
    if (jumped) {
      anchor.current = point;
      reportedPage.current = point.page;
      pendingMatch.current = navigation.matchId ? { id: navigation.matchId, behavior } : null;
    }
    const readingMark = navigation.matchId && jumped ? target.querySelector<HTMLElement>('.pdf-match.active') : null;
    if (readingMark && navigation.matchId) {
      onMatchReady(navigation.matchId, readingMark);
      return;
    }
    beginProgrammaticScroll();
    const rect = jumped && navigation.rect
      ? denormalizeRect(navigation.rect, opened.pages[point.page - 1].rotation + rotation)
      : undefined;
    const x = rect ? rect.x + rect.width / 2 : point.x;
    const y = rect && page.height > node.clientHeight - 2 * STAGE_INSET
      ? Math.max(0, (rect.y + rect.height / 2) * page.height - node.clientHeight * .35)
      : page.height * point.y;
    const horizontal = page.left < stage.left || page.right > stage.right
      ? page.left + page.width * x - (stage.left + stage.right) / 2
      : 0;
    node.scrollTo({
      top: node.scrollTop + page.top - stage.top - STAGE_INSET + y,
      left: node.scrollLeft + horizontal,
      behavior,
    });
  }, [navigation, currentPage, scale, fitMode, rotation, viewMode, view, opened.pages, beginProgrammaticScroll, onMatchReady]);

  useEffect(() => {
    const node = root.current!;
    let frame = 0;
    function track() {
      frame = 0;
      const stage = viewportBounds(node);
      const candidates: Array<[number, DOMRect]> = [];
      for (const number of near.current) {
        const element = slots.current[number - 1];
        if (element) candidates.push([number, element.getBoundingClientRect()]);
      }
      const winner = mostVisiblePage(candidates, stage, reportedPage.current);
      if (winner && !suppressTracking.current) {
        reportedPage.current = winner;
        setVisiblePage(winner);
      }
      const page = slots.current[reportedPage.current - 1]?.getBoundingClientRect();
      if (page?.height) {
        anchor.current = {
          page: reportedPage.current,
          y: Math.max(0, Math.min(1, (stage.top + STAGE_INSET - page.top) / page.height)),
          x: Math.max(0, Math.min(1, ((stage.left + stage.right) / 2 - page.left) / page.width)),
        };
      }
    }
    function onScroll() {
      if (!frame) frame = requestAnimationFrame(track);
    }
    function releaseTracking() {
      suppressTracking.current = false;
      pendingMatch.current = null;
    }
    function onScrollEnd() {
      if (suppressTracking.current && frame) {
        cancelAnimationFrame(frame);
        track();
      }
      suppressTracking.current = false;
      window.clearTimeout(guardTimer.current);
    }
    scheduleTracking.current = onScroll;
    node.addEventListener('scroll', onScroll, { passive: true });
    node.addEventListener('scrollend', onScrollEnd);
    node.addEventListener('wheel', releaseTracking, { passive: true });
    node.addEventListener('pointerdown', releaseTracking);
    node.addEventListener('keydown', releaseTracking);
    return () => {
      scheduleTracking.current = undefined;
      node.removeEventListener('scroll', onScroll);
      node.removeEventListener('scrollend', onScrollEnd);
      node.removeEventListener('wheel', releaseTracking);
      node.removeEventListener('pointerdown', releaseTracking);
      node.removeEventListener('keydown', releaseTracking);
      cancelAnimationFrame(frame);
      window.clearTimeout(guardTimer.current);
    };
  }, [setVisiblePage]);

  return (
    <main
      className="reader-scroll"
      ref={root}
      tabIndex={0}
      aria-label={t('viewer.pages')}
      aria-description={compactTouchUi
        ? t(onImmersiveTap ? 'mobile.readerGestures' : 'mobile.zoomGestures') : undefined}
      data-touch={compactTouchUi || undefined}
      data-paper={preferences.theme === 'dark'
        ? (preferences.darkPdfInvert ? 'night' : 'white')
        : preferences.theme}
    >
      <div
        className="page-stack"
        ref={stack}
        style={{ padding: STAGE_INSET, gap: PAGE_GAP, visibility: view.width ? undefined : 'hidden' }}
      >
        {rows.map((row) => (
          <div className="page-row" style={{ gap: PAGE_GAP }} key={row[0].number}>
            {row.map(({ number, geometry }) => (
              <PdfPage
                key={number} doc={opened.pdfDoc} documentId={opened.docMeta.id} geometry={geometry} number={number}
                scale={scale} rotation={rotation} dpr={Math.min(view.dpr, maxDpr)} active={active.has(number)}
                suppressMarkupAnnotations={Boolean(opened.docMeta.pdfAnnotationsSuppressed)}
                matches={matches.get(number)}
                activeMatch={activeMatch?.pageNumber === number ? activeMatch.id : null}
                onMatchReady={onMatchReady}
                pulseRect={navigation.pulsePage === number ? navigation.rect : undefined}
                pulseSequence={navigation.pulsePage === number ? navigation.sequence : undefined}
              />
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}
