import { BookOpen, Languages, ListTree, Maximize, NotebookPen } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';

const inspectorTabs = [
  { tab: 'translate', label: 'inspector.tabTranslate', icon: Languages },
  { tab: 'annotations', label: 'inspector.tabNotes', icon: NotebookPen },
  { tab: 'vocab', label: 'inspector.tabVocab', icon: BookOpen },
] as const;

export function MobileBottomBar({ immersive, onToggleImmersive }: {
  immersive: boolean;
  onToggleImmersive: () => void;
}) {
  const { state, setLeftTab, setRightTab } = useReaderStore();
  const { t } = useI18n();
  if (!state.opened) return null;
  const { currentPage, leftTab, rightTab, preferences } = state;
  const total = state.opened.docMeta.numPages;
  return <nav className="mobile-bottom-bar" aria-label={t('mobile.navigation')} inert={immersive}>
    <button type="button" aria-controls="navigation-sidebar"
      aria-expanded={preferences.leftSidebarOpen && leftTab === 'outline'} onClick={() => setLeftTab('outline')}>
      <ListTree aria-hidden="true" />{t('nav.tabOutline')}
    </button>
    {inspectorTabs.map(({ tab, label, icon: Icon }) => <button key={tab} type="button"
      aria-controls="reader-inspector" aria-expanded={preferences.rightInspectorOpen && rightTab === tab}
      onClick={() => setRightTab(tab, true)}>
      <Icon aria-hidden="true" />{t(label)}
    </button>)}
    <button type="button" aria-label={t('mobile.immerseAtPage', { page: currentPage, total })}
      onClick={onToggleImmersive}>
      <Maximize aria-hidden="true" />{currentPage} / {total}
    </button>
  </nav>;
}
