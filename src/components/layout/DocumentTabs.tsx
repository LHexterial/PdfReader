import { FileText, Home, Plus, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';
import { IconButton } from './controls';

export function DocumentTabs({ openPicker }: { openPicker: () => void }) {
  const { state, switchTab, closeTab, closeAllDocuments } = useReaderStore();
  const { t } = useI18n();
  const { tabs, activeTabId } = state;

  if (tabs.length < 2) return null;

  return (
    <nav className="document-tabs" aria-label={t('tabs.barLabel')}>
      <div className="document-tabs-list" role="tablist" aria-label={t('tabs.barLabel')}>
        {tabs.map((tab) => {
          const active = tab.tabId === activeTabId;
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
        <IconButton label={t('tabs.home')} onClick={closeAllDocuments}><Home /></IconButton>
      </div>
    </nav>
  );
}
