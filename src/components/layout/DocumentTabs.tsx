import { FileText, Home, Minimize2, Plus, X } from 'lucide-react';
import { memo, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { listLeaves } from '../../store/windowTree';
import { observeHorizontalScroll } from '../../utils/horizontalScroll';
import { IconButton } from './controls';

export const DocumentTabs = memo(function DocumentTabs({ openPicker, focusMode, onExitFocusMode }: {
  openPicker: () => void; focusMode?: boolean; onExitFocusMode?: () => void;
}) {
  const { switchTab, closeTab, openDesk, closeDesk } = useReaderActions();
  const { t } = useI18n();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const { activeTabId, deskOpen } = useReaderSelector(({ state }) => ({
    activeTabId: state.activeTabId, deskOpen: state.deskOpen,
  }), shallowEqual);
  const tabs = useReaderSelector(({ state }) => state.tabs, (a, b) => a === b || (
    a.length === b.length && a.every(({ tabId, docMeta }, index) => (
      tabId === b[index].tabId && docMeta.name === b[index].docMeta.name
    ))
  ));
  const otherWindowTabs = useReaderSelector(({ state }) => state.deskOpen || compactTouchUi ? []
    : listLeaves(state.windowTree).filter(({ id }) => id !== state.activeWindowId).map(({ tabId }) => tabId), shallowEqual);
  const list = useRef<HTMLDivElement>(null);
  const visible = tabs.length >= 2 || (tabs.length > 0 && Boolean(deskOpen || focusMode || otherWindowTabs.length));

  useLayoutEffect(() => {
    if (list.current) return observeHorizontalScroll(list.current);
  }, [visible, tabs.length]);

  useLayoutEffect(() => {
    if (deskOpen) return;
    list.current?.querySelector('.document-tab[data-active="true"]')
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [activeTabId, deskOpen, visible]);

  if (!visible) return null;

  return (
    <nav className="document-tabs" aria-label={t('tabs.barLabel')} data-focus-mode={focusMode || undefined}>
      <div className="document-tabs-list" ref={list} role="tablist" aria-label={t('tabs.barLabel')}>
        {tabs.map((tab) => {
          const active = !deskOpen && tab.tabId === activeTabId;
          const inOtherWindow = otherWindowTabs.includes(tab.tabId);
          return (
            <div
              key={tab.tabId}
              className="document-tab"
              data-active={active}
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
                className="document-tab-trigger"
                aria-selected={active}
                aria-description={inOtherWindow ? t('windows.tabInOtherWindow') : undefined}
                title={tab.docMeta.name}
                onClick={() => void switchTab(tab.tabId)}
              >
                <FileText aria-hidden="true" />
                <span>{tab.docMeta.name}</span>
              </button>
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
        <IconButton label={t('tabs.newTab')} onClick={openPicker}><Plus /></IconButton>
        {focusMode
          ? <IconButton className="focus-restore-btn" label={t('tabs.exitFocusMode')} shortcutHint="Shift+F"
              aria-keyshortcuts="Shift+F" onClick={onExitFocusMode}><Minimize2 />{t('tabs.exitFocusMode')}</IconButton>
          : <IconButton label={t('tabs.home')} aria-pressed={deskOpen} onClick={deskOpen ? closeDesk : openDesk}><Home /></IconButton>}
      </div>
    </nav>
  );
});
