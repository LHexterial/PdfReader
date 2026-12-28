import { lazy, memo, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useVocabActions } from '../../store/useVocabStore';
import type { OpenDocument } from '../../store/readerState';
import { consumePendingVocabBump } from '../../utils/flyTo';
import { formatBytes } from '../../utils/format';
import { TranslatePanel } from '../translation/TranslatePanel';
import { AnnotationsPanel } from '../annotations/AnnotationsPanel';
import { VocabPanel } from '../vocab/VocabPanel';
import { IconButton } from './controls';
import { IndexTabs, usePanelTurn } from './switchers';
import './RightInspector.css';
import { preloadable } from '../../utils/preloadable';
import { usePresence } from '../../utils/presence';
import { useRisingFoot } from './useRisingFoot';

const ChatPanel = lazy(() => import('../assistant/ChatPanel'));
const overview = preloadable(() => import('./PaperOverview'));

export const RightInspector = memo(function RightInspector({ opened, hidden, overlay, resizeHandle }: {
  opened: OpenDocument; hidden?: boolean; overlay?: boolean; resizeHandle?: ReactNode;
}) {
  // Focus mode hides the panel once its exit has played; it stays mounted and keeps its scroll position.
  const presence = usePresence(!hidden);
  const { setRightTab, setPreferences } = useReaderActions();
  const { t } = useI18n();
  const rightTab = useReaderSelector(({ state }) => state.rightTab);
  const turned = usePanelTurn(rightTab, hidden);
  const vocab = useVocabActions();
  const readVocabCount = () => vocab.getSnapshot().entries.length;
  const vocabCount = useSyncExternalStore(vocab.subscribe, readVocabCount, readVocabCount);
  useEffect(() => {
    if (!hidden) consumePendingVocabBump(document.getElementById('inspector-tab-vocab'));
  }, [hidden, vocabCount]);
  const tabs = [
    { id: 'translate', label: t('inspector.tabTranslate') },
    { id: 'annotations', label: t('inspector.tabNotes') },
    {
      id: 'vocab', label: t('inspector.tabVocab'),
      badge: vocabCount > 0
        ? <span className="vocab-count-badge" aria-hidden="true">{vocabCount > 99 ? '99+' : vocabCount}</span>
        : undefined,
    },
    { id: 'ask', label: t('inspector.tabAsk') },
  ] as const;

  return (
    <aside ref={presence.ref} className="reader-sidebar right-inspector" id="reader-inspector" aria-label={t('inspector.aria')} hidden={!presence.mounted} inert={hidden}
      data-away={presence.closing || undefined} data-turned={turned}
      data-overlay={overlay || undefined}>
      <div className="sidebar-head">
        {/* Phase 20 · R4: the index tabs are the panel's visible title; the heading stays for screen readers. */}
        <h2 className="visually-hidden">{t('inspector.title')}</h2>
        <div className="sidebar-title">
          <IconButton className="narrow-panel-close" label={t('inspector.close')}
            onClick={() => setPreferences({ rightInspectorOpen: false })}><X /></IconButton>
        </div>
        <IndexTabs name="inspector" ariaLabel={t('inspector.title')} tabs={tabs} active={rightTab} setTab={setRightTab} />
      </div>
      <div id="inspector-panel" role="tabpanel" aria-labelledby={`inspector-tab-${rightTab}`}
        className="inspector-body sidebar-content scroll-area" key={rightTab}>
        {rightTab === 'ask' && <Suspense fallback={null}>
          <ChatPanel key={opened.docMeta.id} documentId={opened.docMeta.id} />
        </Suspense>}
        {rightTab === 'translate' && <TranslatePanel opened={opened} />}
        {rightTab === 'annotations' && <AnnotationsPanel opened={opened} />}
        {rightTab === 'vocab' && <VocabPanel document={opened.docMeta} />}
      </div>
      {rightTab !== 'ask' && <DocumentDetails opened={opened} />}
      {resizeHandle}
    </aside>
  );
});

function DocumentDetails({ opened }: { opened: OpenDocument }) {
  const { name, size, numPages } = opened.docMeta;
  const { t } = useI18n();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const currentPage = useReaderSelector(({ state }) => state.currentPage);
  const fileSize = formatBytes(size);
  const section = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const press = useRisingFoot(section, opened.docMeta.id);
  const PaperOverview = overview.use(detailsOpen);
  // Reaching for the header is enough to start reading, so the section can usually open to its full size.
  const warm = () => {
    if (!detailsOpen) void overview.preload().then(({ warmOverview }) => warmOverview(opened)).catch(() => undefined);
  };
  const toggle = () => {
    press(detailsOpen ? body.current : undefined);
    setDetailsOpen(!detailsOpen);
  };

  return <section ref={section} className="document-details" aria-label={t('inspector.detailsTitle')} data-tip={name}>
    <button type="button" className="details-toggle" aria-expanded={detailsOpen} aria-controls="document-details-body"
      data-tip={name} onClick={toggle} onPointerEnter={warm} onFocus={warm}>
      <span>{t(numPages === 1 ? 'inspector.detailsSummaryOne' : 'inspector.detailsSummary',
        { pages: numPages, size: fileSize, current: currentPage })}</span>
      <ChevronDown aria-hidden="true" />
    </button>
    <div ref={body} id="document-details-body" className="document-details-body scroll-area" hidden={!detailsOpen}
      onClickCapture={() => press()}>
      {!detailsOpen ? <DocumentFacts opened={opened} /> : <Suspense fallback={<>
        <DocumentFacts opened={opened} />
        <div className="level-row-placeholder" aria-hidden="true" style={{ minHeight: 'var(--control-lg)' }} />
      </>}>
        <PaperOverview opened={opened} />
      </Suspense>}
    </div>
  </section>;
}

// Keep the existing facts visible during the first import.
export function DocumentFacts({ opened }: { opened: OpenDocument }) {
  const { t } = useI18n();
  const { size, numPages } = opened.docMeta;
  const fileSize = formatBytes(size);
  const currentPage = useReaderSelector(({ state }) => state.currentPage);
  const percent = Math.round((currentPage / Math.max(1, numPages)) * 100);
  return <>
    <dl><dt>{t('inspector.pages')}</dt><dd>{numPages}</dd><dt>{t('inspector.fileSize')}</dt><dd>{fileSize}</dd></dl>
    <p className="reading-progress">{t('inspector.progressText', { current: currentPage, total: numPages, percent })}</p>
  </>;
}

export default RightInspector;
