import type { ReactNode } from 'react';
import { LoaderCircle, Pin, RotateCw, Sparkles, Volume2, X } from 'lucide-react';
import type { TranslationResult } from '../../types';
import { cleanPdfText, selectionMatches } from '../../core/text/cleanPdfText';
import { isAiConfigured } from '../../core/translation/aiProvider';
import { formatLocalizedMessage, translationSourceLabel, useI18n } from '../../i18n';
import type { LocalizedMessage, MessageKey } from '../../i18n';
import { useTranslationActions } from '../../store/useTranslationStore';
import { copyToClipboard } from '../../utils/clipboard';
import { pronounce } from '../../utils/speech';
import { useTransientState } from '../../utils/useTransientState';
import { CopyStateIcon, IconButton, useCopyConfirmation } from '../layout/controls';

export function TranslationActions({ query, result, pending, pin, close, closeLabel, leading }: {
  query: string;
  result?: TranslationResult;
  pending: boolean;
  pin?: () => void;
  close?: () => void;
  closeLabel?: string;
  leading?: ReactNode;
}) {
  const { t } = useI18n();
  const store = useTranslationActions();
  const [feedback, setFeedback] = useTransientState<MessageKey>();
  const [copyConfirmed, confirmCopy] = useCopyConfirmation();
  const canSpeak = Boolean(query.trim());
  const ai = () => {
    setFeedback();
    if (isAiConfigured(store.getSnapshot().settings.ai)) store.retry(true);
    else store.openSettings();
  };

  return <div className="translation-tools" onMouseDown={close ? (event) => event.preventDefault() : undefined}>
    <div className="translation-tools-buttons">
      {leading}
      <div className="translation-action-group" role="group" aria-label={t('translate.actionsAria')}>
        <IconButton label={t('translate.pronounce')} disabled={!canSpeak} onClick={() => {
          setFeedback(undefined);
          const spoken = result?.lemma ?? result?.cleanedText ?? cleanPdfText(query);
          void pronounce(spoken, result?.audioUrl).catch(() => setFeedback('translate.speechUnavailable'));
        }}><Volume2 /></IconButton>
        <IconButton label={t('translate.copy')} disabled={!result?.summaryZh} onClick={async () => {
          setFeedback();
          const copied = await copyToClipboard(result!.summaryZh);
          if (copied) confirmCopy();
          setFeedback(copied ? 'app.copied' : 'app.clipboardUnavailable', copied);
        }}><CopyStateIcon copied={copyConfirmed} /></IconButton>
        <IconButton label={t('translate.aiContext')} className="context-action" onClick={ai} disabled={!query.trim()}>
          <Sparkles />
        </IconButton>
        {close ? <>
          {pin && <IconButton label={t('translate.pin')} onClick={pin}><Pin /></IconButton>}
          <IconButton label={closeLabel ?? t('translate.closePopover')} onClick={close}><X /></IconButton>
        </> : <IconButton label={t('translate.retry')} disabled={!query.trim() || pending}
          onClick={() => { setFeedback(); store.retry(); }}><RotateCw /></IconButton>}
      </div>
    </div>
    {feedback && <p className="translation-feedback" role="status">{t(feedback)}</p>}
  </div>;
}

function HighlightedContext({ text, query }: { text: string; query: string }) {
  const matches = selectionMatches(text, query);
  let last = 0;
  const pieces = matches.map((match) => {
    const before = text.slice(last, match.index);
    last = match.index + match[0].length;
    return <span key={match.index}>{before}<mark>{match[0]}</mark></span>;
  });
  return <>{pieces}{text.slice(last)}</>;
}

export function TranslationCard({ query, result, pending, error, streamPreview, streamStopped, compact = false }: {
  query: string;
  result?: TranslationResult;
  pending: boolean;
  error?: LocalizedMessage;
  streamPreview?: string;
  streamStopped?: boolean;
  compact?: boolean;
}) {
  const { locale, t } = useI18n();
  const store = useTranslationActions();
  const origin = result?.cachedSource ?? result?.source;
  const displayQuery = result?.cleanedText ?? query;
  const details = result && <ol className="translation-meanings">
    {result.meanings.map(({ partOfSpeech, en, zh, examples }, index) =>
      <li key={index}>
        {partOfSpeech && <em>{partOfSpeech}</em>}
        {zh && zh !== result.summaryZh && <p>{zh}</p>}
        {en && <p>{en}</p>}
        {examples?.map((example, i) => <q key={i}>{example}</q>)}
      </li>)}
  </ol>;

  return <div className="translation-card">
    <div className="translation-entry">
      <h3 className={result?.isWord || !/\s/.test(displayQuery.trim()) ? 'headword' : 'headphrase'}>{displayQuery}</h3>
      <div className="translation-meta">
        {result?.phonetic && <span>{result.phonetic}</span>}
        {result?.lemma && result.lemma !== displayQuery.toLowerCase() && <span title={t('translate.dictForm')}>← {result.lemma}</span>}
        {origin && <span className="translation-source" title={result?.source === 'cache' ? t('translate.fromCache') : undefined}>
          {translationSourceLabel(locale, origin)}
        </span>}
      </div>
    </div>
    {(streamPreview || result?.summaryZh) && <p className="translation-summary" dir="auto">{streamPreview || result?.summaryZh}</p>}
    {pending && <div className="translation-progress">
      <p className="translation-pending" role="status"><LoaderCircle className="spinner" />
        {result ? t('translate.checkingDetail') : t('translate.translating')}
      </p>
      <button type="button" className="button secondary" onClick={store.stop}>{t('phase7.stop')}</button>
    </div>}
    {streamStopped && <p className="translation-feedback" role="status">{t('phase7.stopped')}</p>}
    {error && <p className="translation-feedback" role="status">{formatLocalizedMessage(t, error)}</p>}
    {result?.meanings.length ? (compact
      ? <details className="translation-detail"><summary>{t('translate.definitions')}</summary>{details}</details> : details) : null}
    {!compact && Boolean(result?.synonyms?.length) && <section className="translation-context">
      <h4>{t('translate.synonyms')}</h4><p>{result!.synonyms!.join(', ')}</p>
    </section>}
    {!compact && result?.contextSentence && <section className="translation-context">
      <h4>{t('translate.inPdf')}</h4>
      <blockquote><HighlightedContext text={result.contextSentence} query={result.cleanedText} /></blockquote>
    </section>}
    {result?.contextualNote && <section className="translation-context">
      <h4>{t('translate.contextNote')}</h4><p dir="auto">{result.contextualNote}</p>
    </section>}
    {result?.sentenceTranslation && <section className="translation-context">
      <h4>{t('translate.sentenceTranslation')}</h4><p dir="auto">{result.sentenceTranslation}</p>
    </section>}
  </div>;
}
