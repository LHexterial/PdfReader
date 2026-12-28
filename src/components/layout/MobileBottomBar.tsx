import { useEffect, useRef, useSyncExternalStore } from 'react';
import { BookOpen, Languages, ListTree, Maximize, NotebookPen } from 'lucide-react';
import { AskPage } from '../icons/ask';
import { useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';
import { useVocabActions } from '../../store/useVocabStore';
import { consumePendingVocabBump } from '../../utils/flyTo';
import { GoalRing } from '../reading/GoalRing';

const inspectorTabs = [
  { tab: 'translate', label: 'inspector.tabTranslate', icon: Languages },
  { tab: 'annotations', label: 'inspector.tabNotes', icon: NotebookPen },
  { tab: 'vocab', label: 'inspector.tabVocab', icon: BookOpen },
  { tab: 'ask', label: 'inspector.tabAsk', icon: AskPage },
] as const;

export function MobileBottomBar({ immersive, onToggleImmersive }: {
  immersive: boolean;
  onToggleImmersive: () => void;
}) {
  const { state, setLeftTab, setRightTab, setPreferences } = useReaderStore();
  const { t } = useI18n();
  const vocab = useVocabActions();
  const readVocabCount = () => vocab.getSnapshot().entries.length;
  const vocabCount = useSyncExternalStore(vocab.subscribe, readVocabCount, readVocabCount);
  const vocabButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!immersive && state.opened) consumePendingVocabBump(vocabButtonRef.current);
  }, [immersive, state.opened, vocabCount]);
  if (!state.opened) return null;
  const { currentPage, leftTab, rightTab, preferences } = state;
  const total = state.opened.docMeta.numPages;
  const outlineOpen = preferences.leftSidebarOpen && leftTab === 'outline';
  return <nav className="mobile-bottom-bar" aria-label={t('mobile.navigation')} inert={immersive}>
    <button type="button" aria-controls="navigation-sidebar"
      aria-expanded={outlineOpen} onClick={() => {
        if (outlineOpen) setPreferences({ leftSidebarOpen: false });
        else setLeftTab('outline');
      }}>
      <ListTree aria-hidden="true" />{t('nav.tabOutline')}
    </button>
    {inspectorTabs.map(({ tab, label, icon: Icon }) => {
      const expanded = preferences.rightInspectorOpen && rightTab === tab;
      return <button key={tab} ref={tab === 'vocab' ? vocabButtonRef : undefined}
        type="button" data-vocab-target={tab === 'vocab' || undefined}
        aria-controls="reader-inspector" aria-expanded={expanded}
        onClick={() => {
          if (expanded) setPreferences({ rightInspectorOpen: false });
          else setRightTab(tab, true);
        }}>
        <Icon aria-hidden="true" />{t(label)}
        {tab === 'vocab' && vocabCount > 0 && (
          <span className="vocab-count-badge" aria-hidden="true">{vocabCount > 99 ? '99+' : vocabCount}</span>
        )}
      </button>;
    })}
    <button type="button" aria-label={t('mobile.immerseAtPage', { page: currentPage, total })}
      onClick={onToggleImmersive}>
      <Maximize aria-hidden="true" />{currentPage} / {total}
      <GoalRing />
    </button>
  </nav>;
}
