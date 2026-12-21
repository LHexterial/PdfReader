import { useId, useRef, useState } from 'react';
import { ArrowRight, Settings2, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { IconButton, TextSwitcher } from '../layout/controls';
import { Ornament } from '../ornaments/Ornament';
import spotParallel from '../ornaments/art/spot-parallel.svg?raw';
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
  const modeId = useId();
  const idleLookup = (!opened || inspectorMode === 'lookup') && !query && !visionResult;

  return <section className="translate-panel" data-idle-lookup={idleLookup || undefined}>
    {/* Phase 20 · R4: one heading level. The mode switch heads the panel and the settings button sits beside it. */}
    <div className="translate-panel-head">
      {opened && <TextSwitcher name={modeId} ariaLabel={t('phase7.modeLabel')} options={[
        { id: 'lookup', label: t('phase7.lookupTab') },
        { id: 'bilingual', label: t('phase7.pageTab') },
      ]} active={inspectorMode} setMode={store.setInspectorMode} />}
      <IconButton label={t('topbar.translationSettings')} onClick={store.openSettings}><Settings2 /></IconButton>
    </div>
    <section className="translate-mode" aria-labelledby={opened ? `${modeId}-${inspectorMode}` : undefined}>
      {opened && inspectorMode === 'bilingual' ? <PageBilingualPanel opened={opened} pageNumber={pageNumber} /> : <>
        {visionResult && <AreaVisionCard result={visionResult} />}
        <label className="visually-hidden" htmlFor="manual-translation">{t('translate.heading')}</label>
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
          <button type="submit" className="icon-button" data-tip={t('translate.submit')} aria-label={t('translate.submit')} disabled={!input.trim()}>
            <ArrowRight />
          </button>
        </form>
        {query && <div className="inspector-translation">
          <TranslationActions key={`actions:${query}`} query={query} result={result} pending={pending} />
          <TranslationCard key={`card:${query}`} query={query} result={result} pending={pending} error={error}
            streamPreview={streamPreview} streamStopped={streamStopped} />
          <StudyThread key={`study:${query}`} documentId={opened?.docMeta.id} pageNumber={pageNumber} />
        </div>}
        {idleLookup && !history.length && <div className="translate-resting">
          <Ornament svg={spotParallel} name="spot-parallel" className="translate-resting-art" still />
          <p>{t('translate.restingHint')}</p>
        </div>}
        {history.length > 0 && <section className="translation-history" aria-labelledby="translation-history-heading">
          <header className="translation-history-head">
            <h3 id="translation-history-heading">{t('translate.historyHeading')}</h3>
            <button className="button secondary" type="button" onClick={store.clearHistory}>{t('translate.clearHistory')}</button>
          </header>
          <ol className="translation-history-list scroll-area">{history.map((entry) => <li key={entry.id}>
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
    </section>
  </section>;
}
