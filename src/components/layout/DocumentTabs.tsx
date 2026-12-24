import { Home, Minimize2, Plus, X } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { resolveBufferBarMode, shouldShowBufferBar } from '../../store/readerState';
import { listLeaves } from '../../store/windowTree';
import { observeHorizontalScroll } from '../../utils/horizontalScroll';
import { useReducedMotion } from '../../utils/motion';
import { DURATION } from '../../utils/motionTokens';
import { animateMotion, useFlipItems } from '../../utils/slidingIndicator';
import { Buffers, MiniPage, MiniPageActive } from '../icons/phase17';
import { IconButton } from './controls';
import { MiddleEllipsisText } from './MiddleEllipsisText';
import { useShellCommands } from './shellActions';

/** Loads with the first tab row; until then a closed tab just goes. */
let dropTab: typeof import('./dropTab').dropTab | undefined;

export const DocumentTabs = memo(function DocumentTabs({ openPicker, focusMode = false, onExitFocusMode, onOpenBuffers }: {
  openPicker: () => void;
  focusMode?: boolean;
  onExitFocusMode?: () => void;
  onOpenBuffers?: (anchor: HTMLElement) => void;
}) {
  const { switchTab, closeTab, reorderTab, openDesk, closeDesk } = useReaderActions();
  const { t } = useI18n();
  const commands = useShellCommands();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { activeTabId, deskOpen, mode } = useReaderSelector(({ state }) => ({
    activeTabId: state.activeTabId, deskOpen: state.deskOpen, mode: resolveBufferBarMode(state.preferences),
  }), shallowEqual);
  const tabs = useReaderSelector(({ state }) => state.tabs, (a, b) => a === b || (
    a.length === b.length && a.every(({ tabId, docMeta, currentPage }, index) => (
      tabId === b[index].tabId && docMeta.name === b[index].docMeta.name
      && docMeta.numPages === b[index].docMeta.numPages && currentPage === b[index].currentPage
    ))
  ));
  const otherWindowTabs = useReaderSelector(({ state }) => state.deskOpen || compactTouchUi ? []
    : listLeaves(state.windowTree).filter(({ id }) => id !== state.activeWindowId).map(({ tabId }) => tabId), shallowEqual);
  const list = useRef<HTMLDivElement>(null);
  const overflowButton = useRef<HTMLButtonElement>(null);
  const [overflow, setOverflow] = useState(false);
  const visible = shouldShowBufferBar({
    tabCount: tabs.length, deskOpen, focusMode, otherWindowCount: otherWindowTabs.length, compactTouchUi, mode,
  });
  const reduced = useReducedMotion();
  const [dragging, setDragging] = useState<string>();
  const [dropped, setDropped] = useState<string>();
  const dropTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(dropTimer.current), []);
  const order = JSON.stringify(tabs.map(({ tabId }) => tabId));
  useLayoutEffect(() => {
    if (deskOpen) return;
    list.current?.querySelector('.document-tab[data-active="true"]')
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [activeTabId, deskOpen, visible]);
  // Where the row was scrolled to when a tab closed. A shorter row may scroll back, and the tabs start from where they were seen.
  const scrolledFrom = useRef<number>(undefined);
  // The overflow button coming or going changes the row's width, and with it every tab's place.
  useFlipItems(list, visible ? `${order}${overflow}` : '', 2, true, scrolledFrom);
  const previousCap = useRef<{ tabId: string; x: number; y: number }>(undefined);
  const capMotion = useRef<Animation>(undefined);
  const connected = !deskOpen && !focusMode && !compactTouchUi;

  useLayoutEffect(() => {
    const track = list.current;
    if (!track) return;
    // A tab still sliding to its place makes the row scroll further than its content goes. Showing the overflow button
    // for that would change the row's width, and so hide it again, without end.
    const contentWidth = () => {
      const last = track.lastElementChild as HTMLElement | null;
      const end = last && last.offsetLeft + last.offsetWidth + (parseFloat(getComputedStyle(track).paddingRight) || 0);
      return Math.min(track.scrollWidth, end || Infinity);
    };
    return observeHorizontalScroll(track, track, () => {
      // Measure against the space the list would have with the overflow button removed.
      const trigger = overflowButton.current;
      const reserved = trigger && !trigger.hidden && trigger.parentElement
        ? (parseFloat(getComputedStyle(trigger).width) || trigger.offsetWidth)
          + (parseFloat(getComputedStyle(trigger.parentElement).columnGap) || 0)
        : 0;
      const width = track.getBoundingClientRect().width || track.clientWidth;
      setOverflow(contentWidth() > width + reserved + 0.5);
    }, contentWidth);
  }, [visible, tabs.length, overflow]);

  useLayoutEffect(() => {
    const cap = list.current?.querySelector<HTMLElement>('.document-tab[data-connected] .document-tab-cap');
    const tab = cap?.parentElement;
    const before = previousCap.current;
    if (reduced) capMotion.current?.cancel();
    if (!cap?.offsetWidth || !tab || !activeTabId) {
      previousCap.current = undefined;
      return;
    }
    const x = tab.offsetLeft + cap.offsetLeft;
    const y = tab.offsetTop + cap.offsetTop;
    previousCap.current = { tabId: activeTabId, x, y };
    if (before && before.tabId !== activeTabId && !reduced) {
      capMotion.current?.cancel();
      capMotion.current = animateMotion(cap, [
        { transform: `translate3d(${before.x - x}px, ${before.y - y}px, 0)` },
        { transform: 'none' },
      ], 2);
    }
  }, [activeTabId, connected, order, visible, reduced]);
  useLayoutEffect(() => () => capMotion.current?.cancel(), []);

  // React calls this just before it takes a closed tab's element out: the last moment to see where it is.
  const closing = useRef<(() => void)[]>([]);
  const watchClosing = useCallback((tab: HTMLElement | null) => () => {
    if (!tab || !list.current) return; // Without a list, the whole row is going.
    scrolledFrom.current ??= list.current.scrollLeft;
    const drop = dropTab?.(tab, list.current);
    if (drop) closing.current.push(drop);
  }, []);
  useLayoutEffect(() => {
    for (const drop of closing.current.splice(0)) drop();
  });
  useEffect(() => {
    if (visible) void import('./dropTab').then((module) => { dropTab = module.dropTab; }).catch(() => undefined);
  }, [visible]);

  function finishDrop(tabId: string, targetId: string) {
    setDragging(undefined);
    reorderTab(tabId, targetId);
    if (reduced) return;
    clearTimeout(dropTimer.current);
    setDropped(tabId);
    dropTimer.current = setTimeout(() => setDropped(undefined), DURATION[2]);
  }

  if (!visible) return null;

  return (
    <nav className="document-tabs" aria-label={t('tabs.barLabel')} data-focus-mode={focusMode || undefined}
      data-connected={connected || undefined}>
      <div className="document-tabs-list scroll-area" ref={list} role="tablist" aria-label={t('tabs.barLabel')}>
        {tabs.map((tab) => {
          const active = !deskOpen && tab.tabId === activeTabId;
          const inOtherWindow = otherWindowTabs.includes(tab.tabId);
          const PageIcon = active ? MiniPageActive : MiniPage;
          const progress = tab.currentPage / Math.max(1, tab.docMeta.numPages);
          return (
            <div
              key={tab.tabId}
              ref={watchClosing}
              className="document-tab"
              data-active={active}
              data-flip-key={tab.tabId}
              data-dragging={dragging === tab.tabId || undefined}
              data-dropped={dropped === tab.tabId || undefined}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(event) => {
                if (!dragging) return;
                event.preventDefault();
                finishDrop(dragging, tab.tabId);
              }}
              data-connected={(active && connected) || undefined}
              data-in-window={inOtherWindow || undefined}
              onMouseDown={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  closeTab(tab.tabId);
                }
              }}
            >
              <button
                type="button"
                role="tab"
                draggable={!compactTouchUi}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('application/x-lexipdf-tab', tab.tabId);
                  setDragging(tab.tabId);
                }}
                onDragEnd={() => setDragging(undefined)}
                className="document-tab-trigger"
                aria-selected={active}
                aria-label={tab.docMeta.name}
                aria-description={inOtherWindow ? t('windows.tabInOtherWindow') : undefined}
                data-tip={tab.docMeta.name}
                onClick={() => {
                  if (deskOpen && commands?.switchDeskTab) commands.switchDeskTab(tab.tabId, tab.docMeta.id);
                  else void switchTab(tab.tabId);
                }}
              >
                <PageIcon aria-hidden="true" />
                <span className="document-tab-label" data-text={tab.docMeta.name}>
                  <MiddleEllipsisText name={tab.docMeta.name} />
                </span>
              </button>
              {active && <i className="document-tab-cap" aria-hidden="true" />}
              {(!focusMode || !active) && <span className="document-tab-progress" aria-hidden="true">
                <i style={{ transform: `scaleX(${progress})` }} />
              </span>}
              <IconButton
                className="document-tab-close"
                label={t('tabs.closeTab', { name: tab.docMeta.name })}
                onClick={(event) => {
                  event.stopPropagation();
                  closeTab(tab.tabId);
                }}
              >
                <X />
              </IconButton>
            </div>
          );
        })}
      </div>
      <div className="document-tabs-actions">
        {onOpenBuffers && <IconButton ref={overflowButton} hidden={!overflow} className="document-tabs-overflow"
          label={t('buffers.all', { count: tabs.length })} aria-haspopup="dialog"
          onClick={(event) => onOpenBuffers(event.currentTarget)}>
          <Buffers aria-hidden="true" />{t('buffers.all', { count: tabs.length })}
        </IconButton>}
        <IconButton label={t('tabs.newTab')} onClick={openPicker}><Plus /></IconButton>
        {focusMode
          ? <IconButton className="focus-restore-btn" label={t('tabs.exitFocusMode')} shortcutHint="Shift+F"
              aria-keyshortcuts="Shift+F" onClick={onExitFocusMode}><Minimize2 />{t('tabs.exitFocusMode')}</IconButton>
          : <IconButton label={t('tabs.home')} aria-pressed={deskOpen} onClick={commands?.toggleDesk ?? (deskOpen ? closeDesk : openDesk)}><Home /></IconButton>}
      </div>
    </nav>
  );
});
