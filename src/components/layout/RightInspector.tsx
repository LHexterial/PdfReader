import { memo, useEffect, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { Bookmark, Languages, StickyNote, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useVocabActions } from '../../store/useVocabStore';
import type { OpenDocument } from '../../store/readerState';
import { consumePendingVocabBump } from '../../utils/flyTo';
import { formatBytes } from '../../utils/format';
import { TranslatePanel } from '../translation/TranslatePanel';
import { AnnotationsPanel } from '../annotations/AnnotationsPanel';
import { VocabPanel } from '../vocab/VocabPanel';
import { IconButton, SegmentedTabs } from './controls';
import './RightInspector.css';

export const RightInspector = memo(function RightInspector({ opened, hidden, resizeHandle }: {
  opened: OpenDocument; hidden?: boolean; resizeHandle?: ReactNode;
}) {
  const { setRightTab, setPreferences } = useReaderActions();
  const { t } = useI18n();
  const rightTab = useReaderSelector(({ state }) => state.rightTab);
  const vocab = useVocabActions();
  const readVocabCount = () => vocab.getSnapshot().entries.length;
  const vocabCount = useSyncExternalStore(vocab.subscribe, readVocabCount, readVocabCount);
  useEffect(() => {
    if (!hidden) consumePendingVocabBump(document.getElementById('inspector-tab-vocab'));
  }, [hidden, vocabCount]);
  const { name, numPages, size } = opened.docMeta;
  const tabs = [
    { id: 'translate', label: t('inspector.tabTranslate'), icon: <Languages /> },
    { id: 'annotations', label: t('inspector.tabNotes'), icon: <StickyNote /> },
    {
      id: 'vocab', label: t('inspector.tabVocab'), icon: <Bookmark />,
      badge: vocabCount > 0
        ? <span className="vocab-count-badge" aria-hidden="true">{vocabCount > 99 ? '99+' : vocabCount}</span>
        : undefined,
    },
  ] as const;

  return (
    <aside className="reader-sidebar right-inspector" id="reader-inspector" aria-label={t('inspector.aria')} hidden={hidden}>
      <div className="inspector-body sidebar-content">
        <div className="sidebar-head">
          <div className="sidebar-title"><h2>{t('inspector.title')}</h2>
            <IconButton className="narrow-panel-close" label={t('inspector.close')}
              onClick={() => setPreferences({ rightInspectorOpen: false })}><X /></IconButton>
          </div>
          <SegmentedTabs name="inspector" ariaLabel={t('inspector.title')} tabs={tabs} active={rightTab} setTab={setRightTab} />
        </div>
        <div id="inspector-panel" role="tabpanel" aria-labelledby={`inspector-tab-${rightTab}`}
          className="inspector-translate" key={rightTab}>
          {rightTab === 'translate' && <TranslatePanel opened={opened} />}
          {rightTab === 'annotations' && <AnnotationsPanel opened={opened} />}
          {rightTab === 'vocab' && <VocabPanel document={opened.docMeta} />}
        </div>
        <section className="document-details" aria-labelledby="document-details-title">
          <h3 id="document-details-title">{t('inspector.detailsTitle')}</h3>
          <p className="details-name" title={name}>{name}</p>
          <dl><dt>{t('inspector.pages')}</dt><dd>{numPages}</dd><dt>{t('inspector.fileSize')}</dt><dd>{formatBytes(size)}</dd></dl>
          <ReadingProgress numPages={numPages} />
        </section>
      </div>
      {resizeHandle}
    </aside>
  );
});

function ReadingProgress({ numPages }: { numPages: number }) {
  const { t } = useI18n();
  const currentPage = useReaderSelector(({ state }) => state.currentPage);
  return <div className="reading-progress">
    <span>{t('inspector.progress')}</span><span>{currentPage} / {numPages}</span>
    <progress aria-label={t('inspector.progress')} max={numPages} value={currentPage} />
  </div>;
}
