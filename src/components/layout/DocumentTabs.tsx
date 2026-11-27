import { FileText, Home, Minimize2, Plus, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';
import { IconButton } from './controls';

export function DocumentTabs({ openPicker, focusMode, onExitFocusMode }: {
  openPicker: () => void; focusMode?: boolean; onExitFocusMode?: () => void;
}) {
  const { state, switchTab, closeTab, openDesk, closeDesk } = useReaderStore();
  const { t } = useI18n();
  const { tabs, activeTabId, deskOpen } = state;

  if (!tabs.length || (tabs.length < 2 && !deskOpen && !focusMode)) return null;

  return (
    <nav className="document-tabs" aria-label={t('tabs.barLabel')} data-focus-mode={focusMode || undefined}>
      <div className="document-tabs-list" role="tablist" aria-label={t('tabs.barLabel')}>
        {tabs.map((tab) => {
          const active = !deskOpen && tab.tabId === activeTabId;
          return (
            <div
              key={tab.tabId}
              className="document-tab"
              data-active={active}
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
}
