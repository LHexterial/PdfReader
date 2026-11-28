import { lazy, Suspense, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { Columns2, FileText, Rows2, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useReaderStore } from '../../store/useReaderStore';
import type { ReaderTab } from '../../store/readerState';
import { countLeaves, findLeaf, MAX_SPLIT_RATIO, MAX_WINDOWS, MIN_SPLIT_RATIO } from '../../store/windowTree';
import type { ViewportAnchor, WindowLeaf, WindowNode, WindowSplit } from '../../store/windowTree';
import { IconButton } from '../layout/controls';

const PdfViewer = lazy(() => import('./PdfViewer').then(({ PdfViewer }) => ({ default: PdfViewer })));

interface ViewerChrome {
  immersive?: boolean;
  onImmersiveTap?: () => void;
}

export function SplitWorkspace({ immersive, onImmersiveTap }: ViewerChrome) {
  const { state, resizeSplit } = useReaderStore();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { windowTree, activeWindowId, tabs } = state;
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
    return tab && <Pane key={node.id} leaf={node} tab={tab} isActive={node.id === activeWindowId}
      showWinbar={showWinbar} splitDisabled={leafCount >= MAX_WINDOWS} immersive={immersive}
      onImmersiveTap={onImmersiveTap} />;
  }

  if (compactTouchUi || leafCount <= 1) {
    const leaf = findLeaf(windowTree, activeWindowId ?? '');
    return leaf ? renderNode(leaf, false) : null;
  }
  return <div className="split-workspace">{renderNode(windowTree, true)}</div>;
}

function Pane({ leaf, tab, isActive, showWinbar, splitDisabled, immersive, onImmersiveTap }: ViewerChrome & {
  leaf: WindowLeaf;
  tab: ReaderTab;
  isActive: boolean;
  showWinbar: boolean;
  splitDisabled: boolean;
}) {
  const { t } = useI18n();
  const {
    state: { tabs }, hydrateTab, focusWindow, splitWindow, closeWindow,
    setWindowVisiblePage, setWindowEffectiveScale, setWindowPreferences, reportViewport,
  } = useReaderStore();
  const { id, tabId, effectiveScale, fitMode, rotation, viewMode, doublePageCover, currentPage, navigation, viewport } = leaf;
  const focus = useCallback(() => {
    if (!isActive) focusWindow(id);
  }, [isActive, focusWindow, id]);
  const visiblePage = useCallback((page: number) => setWindowVisiblePage(id, page), [setWindowVisiblePage, id]);
  const effectiveScaleChanged = useCallback((scale: number) => setWindowEffectiveScale(id, scale),
    [setWindowEffectiveScale, id]);
  const publishViewport = useCallback((anchor: ViewportAnchor) => reportViewport(id, tabId, anchor),
    [reportViewport, id, tabId]);

  useEffect(() => {
    if (!tab.runtime) void hydrateTab(tabId);
  }, [hydrateTab, tab.runtime, tabId]);

  const wait = <div className="viewer-wait" aria-busy="true" />;
  const viewer = <Suspense fallback={wait}>
    {tab.runtime ? <PdfViewer key={`${id}:${tab.runtime.instance}`} opened={tab.runtime}
      windowId={id} tabId={tabId} openTabCount={tabs.length} isActiveWindow={isActive}
      windowState={{ preferences: { scale: effectiveScale, fitMode, rotation, viewMode, doublePageCover },
        currentPage, navigation, viewport }}
      onFocusWindow={focus} onVisiblePage={visiblePage} onEffectiveScale={effectiveScaleChanged}
      onPreferencesPatch={(patch) => setWindowPreferences(id, patch)} onReportViewport={publishViewport}
      immersive={immersive} onImmersiveTap={onImmersiveTap} /> : wait}
  </Suspense>;

  if (!showWinbar) return viewer;
  const { name, numPages } = tab.docMeta;
  return <section className="window-pane" data-window-id={id} data-active={isActive || undefined}
    aria-label={t('windows.paneAria', { name })}
    onPointerDownCapture={focus} onClickCapture={focus} onFocus={focus} onWheelCapture={focus}>
    <div className="window-winbar">
      <span className="window-document" title={name}><FileText aria-hidden="true" /><span>{name}</span></span>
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
  </section>;
}

function SplitDivider({ node, resizeSplit }: { node: WindowSplit; resizeSplit: (id: string, ratio: number) => void }) {
  const { t } = useI18n();
  const vertical = node.direction === 'vertical';
  const stopDrag = useRef<() => void>(undefined);
  useEffect(() => () => stopDrag.current?.(), []);

  return <div className="split-divider" role="separator" tabIndex={0}
    aria-orientation={node.direction} aria-label={t('windows.resizeSplit')}
    aria-valuemin={MIN_SPLIT_RATIO * 100} aria-valuemax={MAX_SPLIT_RATIO * 100}
    aria-valuenow={Math.round(node.ratio * 100)}
    onPointerDown={(event) => {
      const divider = event.currentTarget;
      const split = divider.parentElement;
      if (event.button !== 0 || !split || stopDrag.current) return;
      event.preventDefault();
      divider.focus({ preventScroll: true });
      const { pointerId } = event;
      const owner = divider.ownerDocument;
      const position = (event: { clientX: number; clientY: number }) => vertical ? event.clientX : event.clientY;
      const start = (bounds: DOMRect) => vertical ? bounds.left : bounds.top;
      const size = (bounds: DOMRect) => vertical ? bounds.width : bounds.height;
      const handle = divider.getBoundingClientRect();
      const thickness = size(handle);
      const offset = thickness ? position(event) - start(handle) : 0;
      const move = (event: PointerEvent) => {
        if (event.pointerId !== pointerId) return;
        const bounds = split.getBoundingClientRect();
        const available = size(bounds) - thickness;
        if (available > 0) resizeSplit(node.id, (position(event) - start(bounds) - offset) / available);
      };
      const finish = (event: PointerEvent) => {
        if (event.pointerId === pointerId) stopDrag.current?.();
      };
      stopDrag.current = () => {
        stopDrag.current = undefined;
        delete divider.dataset.dragging;
        owner.removeEventListener('pointermove', move, true);
        owner.removeEventListener('pointerup', finish, true);
        owner.removeEventListener('pointercancel', finish, true);
        divider.removeEventListener('lostpointercapture', finish);
        owner.defaultView?.removeEventListener('blur', cancel);
        if (divider.hasPointerCapture?.(pointerId)) divider.releasePointerCapture(pointerId);
      };
      const cancel = () => stopDrag.current?.();
      divider.dataset.dragging = 'true';
      owner.addEventListener('pointermove', move, true);
      owner.addEventListener('pointerup', finish, true);
      owner.addEventListener('pointercancel', finish, true);
      divider.addEventListener('lostpointercapture', finish);
      owner.defaultView?.addEventListener('blur', cancel);
      try { divider.setPointerCapture?.(pointerId); } catch { /* Document listeners also handle uncaptured pointers. */ }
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
