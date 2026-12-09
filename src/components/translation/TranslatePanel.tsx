import { useRef, useState } from 'react';
import { ArrowRight, Settings2, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { ParallelText } from '../icons';
import { IconButton, SegmentedTabs } from '../layout/controls';
import { AreaVisionCard } from './AreaVisionCard';
import { PageBilingualPanel } from './PageBilingualPanel';
import { StudyThread } from './StudyThread';
import { TranslationActions, TranslationCard } from './TranslationCard';

export function TranslatePanel({ opened, pageNumber }: { opened?: OpenDocument; pageNumber?: number } = {}) {
  const { t } = useI18n();
  const store = useTranslationActions();
  const { history, query, result, pending, error, streamPreview, streamStopped, inspectorMode, visionResult } = useTranslationState();
  const [input, setInput] = useState('');
  const manualInput = useRef<HTMLTextAreaElement>(null);

  return <section className="translate-panel">
    {opened && <div className="translation-modes">
      <SegmentedTabs name="translation-mode" ariaLabel={t('phase7.modeLabel')} tabs={[
        { id: 'lookup', label: t('phase7.lookupTab'), icon: null },
        { id: 'bilingual', label: t('phase7.pageTab'), icon: <ParallelText /> },
      ]} active={inspectorMode} setTab={store.setInspectorMode} />
    </div>}
    <div id="translation-mode-panel" role={opened ? 'tabpanel' : undefined}
      aria-labelledby={opened ? `translation-mode-tab-${inspectorMode}` : undefined}>
      {opened && inspectorMode === 'bilingual' ? <PageBilingualPanel opened={opened} pageNumber={pageNumber} /> : <>
        {visionResult && <AreaVisionCard result={visionResult} />}
        <div className="translate-search-head">
          <label htmlFor="manual-translation">{t('translate.heading')}</label>
          <IconButton label={t('topbar.translationSettings')} onClick={store.openSettings}><Settings2 /></IconButton>
        </div>
        <form className="translate-search" onSubmit={(event) => {
          event.preventDefault();
          store.lookup(input);
        }}>
          <textarea id="manual-translation" ref={manualInput} rows={2} value={input} placeholder={t('translate.placeholder')}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />
          {input.length > 0 && <IconButton className="clear-translation-input" label={t('translate.clearInput')} onClick={() => {
            setInput('');
            manualInput.current?.focus();
          }}><X /></IconButton>}
          <button type="submit" className="icon-button" title={t('translate.submit')} aria-label={t('translate.submit')} disabled={!input.trim()}>
            <ArrowRight />
          </button>
        </form>
        {query && <div className="inspector-translation">
          <TranslationActions key={`actions:${query}`} query={query} result={result} pending={pending} />
          <TranslationCard query={query} result={result} pending={pending} error={error}
            streamPreview={streamPreview} streamStopped={streamStopped} />
          <StudyThread key={`study:${query}`} documentId={opened?.docMeta.id} pageNumber={pageNumber} />
        </div>}
        {history.length > 0 && <section className="translation-history" aria-labelledby="translation-history-heading">
          <header className="translation-history-head">
            <h3 id="translation-history-heading">{t('translate.historyHeading')}</h3>
            <button className="button secondary" type="button" onClick={store.clearHistory}>{t('translate.clearHistory')}</button>
          </header>
          <ol>{history.map((entry) => <li key={entry.id}>
            <button className="translation-history-entry" type="button" aria-current={result === entry.result ? 'true' : undefined}
              onClick={() => store.showHistory(entry)}>
              <strong id={`translation-history-text-${entry.id}`}>{entry.result.cleanedText}</strong>
              {entry.result.summaryZh && <span dir="auto">{entry.result.summaryZh}</span>}
            </button>
            <IconButton label={t('translate.removeHistoryEntry')} aria-describedby={`translation-history-text-${entry.id}`}
              onClick={() => store.removeHistoryEntry(entry.id)}><X /></IconButton>
          </li>)}</ol>
        </section>}
      </>}
    </div>
  </section>;
}
