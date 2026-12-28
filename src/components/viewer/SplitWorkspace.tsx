import { NotebookOutlet, useNotebookHost } from '../notebook/NotebookOutlet';
import { chatCapture } from '../../store/chatCapture';
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Columns2, FileText, Rows2, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { connectOpenBeside } from '../../core/commands/openBeside';
import type { OpenDocument, WindowPreferencesPatch } from '../../store/readerState';
import { countLeaves, findLeaf, listLeaves, MAX_SPLIT_RATIO, MAX_WINDOWS, MIN_SPLIT_RATIO } from '../../store/windowTree';
import type { ViewportAnchor, WindowLeaf, WindowNode, WindowSplit } from '../../store/windowTree';
import type { PdfDocumentMeta, ReadingAnchor } from '../../types';
import { useReducedMotion } from '../../utils/motion';
import { useWaitingArt } from '../useWaitingArt';
import { IconButton } from '../layout/controls';
import { isSplitResizing, setSplitResizing } from './scrollActivity';

let loadedViewer: typeof import('./PdfViewer').PdfViewer | undefined;

export async function preloadPdfViewer() {
  loadedViewer ??= (await import('./PdfViewer')).PdfViewer;
  return loadedViewer;
}

const MissingPane = lazy(() => import('./MissingPane'));
/** Restored panes start anyway if the active one hasn't painted by then: a page may fail to draw. */
export const PANE_HOLD_MS = 4000;

const LazyPdfViewer = lazy(async () => ({ default: await preloadPdfViewer() }));

interface ViewerChrome {
  immersive?: boolean;
  focused?: boolean;
  onImmersiveTap?: () => void;
  pillShown?: boolean;
}

function sameLayout(a: WindowNode | null, b: WindowNode | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.id !== b.id) return false;
  if (a.kind === 'leaf') return b.kind === 'leaf' && a.tabId === b.tabId;
  return b.kind === 'split' && a.direction === b.direction && a.ratio === b.ratio
    && sameLayout(a.first, b.first) && sameLayout(a.second, b.second);
}

export const SplitWorkspace = memo(function SplitWorkspace({ immersive, focused, onImmersiveTap, pillShown }: ViewerChrome) {
  const { resizeSplit, releaseWindows, openBeside } = useReaderActions();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const windowTree = useReaderSelector(({ state }) => state.windowTree, sameLayout);
  const activeWindowId = useReaderSelector(({ state }) => state.activeWindowId);
  const tabs = useReaderSelector(({ state }) => state.tabs, (a, b) => a === b || (
    a.length === b.length && a.every((tab, index) => {
      const next = b[index];
      return tab.tabId === next.tabId && tab.runtime === next.runtime
        && tab.docMeta.name === next.docMeta.name && tab.docMeta.numPages === next.docMeta.numPages;
    })
  ));
  const notebookHost = useNotebookHost(windowTree, tabs, activeWindowId);
  const paneIds = useRef<Set<string>>(null);
  useEffect(() => connectOpenBeside(openBeside), [openBeside]);
  const workspace = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const previous = paneIds.current;
    paneIds.current = windowTree ? new Set(listLeaves(windowTree).map(({ id }) => id)) : null;
    const root = workspace.current;
    if (!root || !previous) return;
    if (reduced) {
      root.querySelectorAll('[data-split-enter]').forEach((pane) => pane.removeAttribute('data-split-enter'));
      return;
    }
    if (!activeWindowId || previous.has(activeWindowId) || findLeaf(windowTree, activeWindowId)?.entering) return;
    const pane = Array.from(root.querySelectorAll<HTMLElement>('.window-pane'))
      .find((node) => node.dataset.windowId === activeWindowId);
    const direction = pane?.closest<HTMLElement>('.split-node')?.dataset.direction;
    if (pane && direction) pane.dataset.splitEnter = direction;
  }, [activeWindowId, reduced, windowTree]);

  // Phase 29 R17 · the active pane of a restored arrangement loads first, and the others follow its first page.
  const holding = useReaderSelector(({ state }) => !state.deskOpen && listLeaves(state.windowTree).some(({ waiting }) => waiting));
  const activeLoad = useReaderSelector(({ state }) => {
    const leaf = findLeaf(state.windowTree, state.activeWindowId ?? '');
    return state.opened || (leaf && !leaf.waiting) ? 'started' : state.loading === null ? 'idle' : 'loading';
  });
  const wasLoading = useRef(false);
  useEffect(() => {
    if (!holding || !activeWindowId) {
      wasLoading.current = false;
      return;
    }
    if (activeLoad === 'loading') wasLoading.current = true;
    // It was cancelled or it failed: nothing is going to paint.
    if (activeLoad === 'idle' && wasLoading.current) return releaseWindows();
    if (activeLoad !== 'started') return;
    const pane = Array.from(workspace.current?.querySelectorAll<HTMLElement>('.window-pane') ?? [])
      .find((node) => node.dataset.windowId === activeWindowId);
    if (pane?.querySelector('.pdf-canvas-stage[data-painted]')) return releaseWindows();
    const painted = (event: Event) => {
      if ((event as CustomEvent<{ paneId: string }>).detail.paneId === activeWindowId) releaseWindows();
    };
    window.addEventListener('lexipdf:first-paint', painted);
    const timer = window.setTimeout(releaseWindows, PANE_HOLD_MS);
    return () => {
      window.removeEventListener('lexipdf:first-paint', painted);
      window.clearTimeout(timer);
    };
  }, [holding, activeWindowId, activeLoad, releaseWindows]);
  if (!windowTree) return null;
  const leafCount = countLeaves(windowTree);

  function renderNode(node: WindowNode, showWinbar: boolean) {
    if (node.kind === 'split') {
      return <div className="split-node" data-direction={node.direction} key={node.id}>
        <div className="split-child" style={{ flexGrow: node.ratio, flexBasis: 0 }}>
          {renderNode(node.first, true)}
        </div>
        <SplitDivider node={node} resizeSplit={resizeSplit} />
        <div className="split-child" style={{ flexGrow: 1 - node.ratio, flexBasis: 0 }}>
          {renderNode(node.second, true)}
        </div>
      </div>;
    }
    const tab = tabs.find(({ tabId }) => tabId === node.tabId);
    return tab && <Pane key={node.id} leaf={node} runtime={tab.runtime} meta={tab.docMeta}
      created={showWinbar && !node.entering && paneIds.current !== null && !paneIds.current.has(node.id)}
      numPages={tab.docMeta.numPages} isActive={node.id === activeWindowId}
      showWinbar={showWinbar} splitDisabled={leafCount >= MAX_WINDOWS} windowCount={leafCount} notebook={showWinbar && notebookHost === node.id} immersive={immersive} focused={focused}
      onImmersiveTap={onImmersiveTap} pillShown={pillShown} />;
  }

  if (compactTouchUi || leafCount <= 1) {
    const leaf = findLeaf(windowTree, activeWindowId ?? '');
    const tab = tabs.find(({ tabId }) => tabId === leaf?.tabId);
    return leaf ? <>{renderNode(leaf, false)}<CaptureCancel />{tab && <NotebookOutlet documentId={tab.docMeta.id} />}</> : null;
  }
  return <><div className="split-workspace" ref={workspace}>{renderNode(windowTree, true)}</div><CaptureCancel /></>;
});

const Pane = memo(function Pane({
  leaf, runtime, created, meta, numPages, isActive, showWinbar, notebook, splitDisabled, windowCount, immersive, focused, onImmersiveTap, pillShown,
}: ViewerChrome & {
  leaf: WindowLeaf;
  created: boolean;
  runtime: OpenDocument | null;
  meta: PdfDocumentMeta;
  numPages: number;
  isActive: boolean;
  showWinbar: boolean;
  notebook: boolean;
  splitDisabled: boolean;
  windowCount: number;
}) {
  const { t } = useI18n();
  const docName = meta.name;
  const {
    hydrateTab, switchTab, focusWindow, splitWindow, closeWindow,
    setWindowVisiblePage, setWindowEffectiveScale, setWindowPreferences, reportViewport,
  } = useReaderActions();
  const openTabCount = useReaderSelector(({ state }) => state.tabs.length);
  const liveLeaf = useReaderSelector(({ state }) => {
    const current = findLeaf(state.windowTree, leaf.id);
    return current?.tabId === leaf.tabId ? current : leaf;
  });
  const { id, tabId, effectiveScale, fitMode, rotation, viewMode, doublePageCover, currentPage, navigation, viewport, waiting } = liveLeaf;
  const windowState = useMemo(() => ({
    preferences: { scale: effectiveScale, fitMode, rotation, viewMode, doublePageCover },
    currentPage, navigation, viewport,
  }), [effectiveScale, fitMode, rotation, viewMode, doublePageCover, currentPage, navigation, viewport]);
  const focus = useCallback(() => {
    if (!isActive) focusWindow(id);
  }, [isActive, focusWindow, id]);
  const [failed, setFailed] = useState(false);
  const missing = useReaderSelector(({ cachedRecentIds }) => !runtime && (failed || !!leaf.missing) && !cachedRecentIds.has(meta.id));
  /** Opens the pane's document as a tab would, with a password prompt or an error where the background load has none. */
  const openHere = () => {
    focusWindow(id);
    void switchTab(tabId);
  };
  const visiblePage = useCallback((page: number) => setWindowVisiblePage(id, page), [setWindowVisiblePage, id]);
  const effectiveScaleChanged = useCallback((scale: number) => setWindowEffectiveScale(id, scale),
    [setWindowEffectiveScale, id]);
  const patchPreferences = useCallback((patch: WindowPreferencesPatch) => setWindowPreferences(id, patch),
    [setWindowPreferences, id]);
  const publishViewport = useCallback(
    (anchor: ViewportAnchor, readingAnchor?: ReadingAnchor) => reportViewport(id, tabId, anchor, readingAnchor),
    [reportViewport, id, tabId],
  );

  useEffect(() => {
    if (runtime) return setFailed(false);
    if (waiting || leaf.missing) return;
    let live = true;
    void (async () => {
      const loaded = await hydrateTab(tabId);
      if (live && loaded === false) setFailed(true);
    })();
    return () => { live = false; };
  }, [hydrateTab, runtime, tabId, waiting, leaf.missing]);
  // Y1 · once per pane, when it is this pane's turn. The stylesheet comes with the layout.
  const [entered, setEntered] = useState(false);

  // Snapshot this pane's first wait. A restored tree has no prior pane IDs, and later
  // document switches in a previously opened pane must not replay the split drawing.
  const [opening, setOpening] = useState(created && (!runtime || !loadedViewer));
  const [Drawing, setDrawing] = useState<typeof import('./SplitOpening').default>();
  useEffect(() => {
    if (!opening) return;
    let live = true;
    void import('./SplitOpening').then(({ default: Art }) => {
      if (live) setDrawing(() => Art);
    }).catch(() => { /* A missing decoration must never prevent opening the document. */ });
    return () => { live = false; };
  }, [opening]);
  useLayoutEffect(() => {
    if (!opening || !runtime) return;
    if (loadedViewer) return setOpening(false);
    let live = true;
    const finish = () => { if (live) setOpening(false); };
    void preloadPdfViewer().then(finish, finish);
    return () => { live = false; };
  }, [opening, runtime]);
  const showDrawing = useWaitingArt(opening, id, Boolean(Drawing));

  const viewerType = useRef<typeof loadedViewer | typeof LazyPdfViewer>(undefined);
  if (runtime && !opening) viewerType.current ??= loadedViewer ?? LazyPdfViewer;
  const PdfViewer = viewerType.current ?? LazyPdfViewer;
  const wait = <div className="viewer-wait" aria-busy="true">{showDrawing && Drawing && <Drawing />}</div>;
  const ready = runtime && (!waiting || isActive);
  const viewer = <Suspense fallback={wait}>
    {missing || (failed && !runtime) ? <MissingPane meta={meta} missing={missing} onOpen={openHere} />
      : ready && !opening && !showDrawing ? <PdfViewer key={`${id}:${runtime.instance}`} opened={runtime}
      windowId={id} tabId={tabId} openTabCount={openTabCount} windowCount={windowCount} isActiveWindow={isActive}
      windowState={windowState}
      onFocusWindow={focus} onVisiblePage={visiblePage} onEffectiveScale={effectiveScaleChanged}
      onPreferencesPatch={patchPreferences} onReportViewport={publishViewport}
      immersive={immersive} focused={focused} onImmersiveTap={onImmersiveTap} pillShown={pillShown} /> : wait}
  </Suspense>;

  if (!showWinbar) return viewer;
  return <section className="window-pane" data-window-id={id} data-active={isActive || undefined}
    data-layout-enter={(leaf.entering && !entered && (ready || missing)) || undefined}
    aria-label={t('windows.paneAria', { name: docName })}
    onPointerDownCapture={focus} onClickCapture={focus} onFocus={focus}
    onAnimationEnd={(event) => {
      if (event.target === event.currentTarget && event.animationName === 'split-unfold') {
        delete event.currentTarget.dataset.splitEnter;
      }
      if (event.target === event.currentTarget && event.animationName === 'pane-in') setEntered(true);
    }}>
    <div className="window-winbar">
      <span className="window-document" data-tip={docName}><FileText aria-hidden="true" /><span>{docName}</span></span>
      <span className="window-page">{currentPage} / {numPages}</span>
      <div className="window-actions">
        <IconButton label={t('windows.splitVertical')} disabled={splitDisabled}
          onClick={() => splitWindow('vertical', id)}><Columns2 /></IconButton>
        <IconButton label={t('windows.splitHorizontal')} disabled={splitDisabled}
          onClick={() => splitWindow('horizontal', id)}><Rows2 /></IconButton>
        <IconButton label={t('windows.closeWindow')} onClick={() => closeWindow(id)}><X /></IconButton>
      </div>
    </div>
    {viewer}
    <NotebookOutlet documentId={meta.id} docks={notebook} />
  </section>;
});

function SplitDivider({ node, resizeSplit }: { node: WindowSplit; resizeSplit: (id: string, ratio: number) => void }) {
  const { t } = useI18n();
  const vertical = node.direction === 'vertical';
  const stopDrag = useRef<(commit: boolean) => void>(undefined);
  useLayoutEffect(() => () => stopDrag.current?.(false), []);

  return <div className="split-divider" role="separator" tabIndex={0}
    aria-orientation={node.direction} aria-label={t('windows.resizeSplit')}
    aria-valuemin={MIN_SPLIT_RATIO * 100} aria-valuemax={MAX_SPLIT_RATIO * 100}
    aria-valuenow={Math.round(node.ratio * 100)}
    onPointerDown={(event) => {
      const divider = event.currentTarget;
      const split = divider.parentElement;
      if (event.button !== 0 || !split || stopDrag.current || isSplitResizing()) return;
      event.preventDefault();
      divider.focus({ preventScroll: true });
      const firstChild = divider.previousElementSibling as HTMLElement | null;
      const secondChild = divider.nextElementSibling as HTMLElement | null;
      const firstGrow = firstChild?.style.flexGrow ?? '';
      const secondGrow = secondChild?.style.flexGrow ?? '';
      const { pointerId } = event;
      const owner = divider.ownerDocument;
      const position = (event: { clientX: number; clientY: number }) => vertical ? event.clientX : event.clientY;
      const start = (bounds: DOMRect) => vertical ? bounds.left : bounds.top;
      const size = (bounds: DOMRect) => vertical ? bounds.width : bounds.height;
      const handle = divider.getBoundingClientRect();
      const thickness = size(handle);
      const offset = thickness ? position(event) - start(handle) : 0;
      const bounds = split.getBoundingClientRect();
      const available = size(bounds) - thickness;
      let latestRatio: number | undefined;
      const move = (event: PointerEvent) => {
        if (event.pointerId !== pointerId || available <= 0) return;
        const raw = (position(event) - start(bounds) - offset) / available;
        const ratio = Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, raw));
        if (firstChild) firstChild.style.flexGrow = String(ratio);
        if (secondChild) secondChild.style.flexGrow = String(1 - ratio);
        divider.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
        latestRatio = ratio;
      };
      const finish = (event: PointerEvent) => {
        if (event.pointerId === pointerId) stopDrag.current?.(true);
      };
      const finishOnBlur = () => stopDrag.current?.(true);
      stopDrag.current = (commit) => {
        stopDrag.current = undefined;
        delete divider.dataset.dragging;
        owner.removeEventListener('pointermove', move, true);
        owner.removeEventListener('pointerup', finish, true);
        owner.removeEventListener('pointercancel', finish, true);
        divider.removeEventListener('lostpointercapture', finish);
        divider.removeEventListener('blur', finishOnBlur);
        owner.defaultView?.removeEventListener('blur', finishOnBlur);
        if (divider.hasPointerCapture?.(pointerId)) divider.releasePointerCapture(pointerId);
        setSplitResizing(false);
        if (latestRatio === undefined) return;
        if (commit) resizeSplit(node.id, latestRatio);
        else {
          if (firstChild) firstChild.style.flexGrow = firstGrow;
          if (secondChild) secondChild.style.flexGrow = secondGrow;
          divider.setAttribute('aria-valuenow', String(Math.round(node.ratio * 100)));
        }
      };
      divider.dataset.dragging = 'true';
      owner.addEventListener('pointermove', move, true);
      owner.addEventListener('pointerup', finish, true);
      owner.addEventListener('pointercancel', finish, true);
      divider.addEventListener('lostpointercapture', finish);
      divider.addEventListener('blur', finishOnBlur);
      owner.defaultView?.addEventListener('blur', finishOnBlur);
      try { divider.setPointerCapture?.(pointerId); } catch { /* Document listeners also handle uncaptured pointers. */ }
      setSplitResizing(true);
    }}
    onDoubleClick={() => resizeSplit(node.id, 0.5)}
    onKeyDown={(event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || stopDrag.current) return;
      const { key } = event;
      let ratio: number;
      if (key === (vertical ? 'ArrowLeft' : 'ArrowUp')) ratio = node.ratio - 0.05;
      else if (key === (vertical ? 'ArrowRight' : 'ArrowDown')) ratio = node.ratio + 0.05;
      else if (key === 'Home') ratio = MIN_SPLIT_RATIO;
      else if (key === 'End') ratio = MAX_SPLIT_RATIO;
      else if (key === 'Enter' || key === '0') ratio = 0.5;
      else return;
      event.preventDefault();
      resizeSplit(node.id, ratio);
    }} />;
}

const CaptureChip = lazy(() => import('../assistant/CaptureChip'));
function CaptureCancel() {
  const { current } = useSyncExternalStore(chatCapture.subscribe, chatCapture.getSnapshot);
  const active = useReaderSelector(({ state }) => !state.deskOpen && state.opened?.docMeta.id);
  useEffect(() => {
    if (current && current.documentId !== active) current.finish();
  }, [current, active]);
  useEffect(() => () => chatCapture.getSnapshot().current?.finish(), []);
  return current && <Suspense fallback={null}><CaptureChip cancel={() => current.finish()} /></Suspense>;
}
