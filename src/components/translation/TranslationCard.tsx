import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { LoaderCircle, Pin, RotateCw, Sparkles, Volume2, X } from 'lucide-react';
import type { TranslationResult } from '../../types';
import { cleanPdfText, isSingleWord, selectionMatches, wordQuery } from '../../core/text/cleanPdfText';
import { getLemmaCandidates } from '../../core/text/lemmatizer';
import { normalizeVocabWord } from '../../core/text/normalizeVocabWord';
import { isAiConfigured } from '../../core/translation/aiProvider';
import { formatLocalizedMessage, translationSourceLabel, useI18n } from '../../i18n';
import type { LocalizedMessage, MessageKey } from '../../i18n';
import { markKnown, markUnknown, useKnownWords } from '../../store/useKnownWords';
import { useOptionalReaderActions } from '../../store/useReaderStore';
import { useTranslationActions, useTranslationState } from '../../store/useTranslationStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import { announceKnown } from '../../store/wordMarkSources';
import { copyToClipboard } from '../../utils/clipboard';
import { pronounce } from '../../utils/speech';
import { useTransientState } from '../../utils/useTransientState';
import { WordKnown } from '../icons';
import { CopyStateIcon, IconButton, useCopyConfirmation } from '../layout/controls';
import { GlossaryUsedNote } from './GlossaryUsedNote';

const LATIN_WORD = /^[a-z][a-z'\u2019-]{1,47}$/i;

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

function lookupWord(query: string, result?: TranslationResult) {
  const rawWord = wordQuery(result?.cleanedText ?? cleanPdfText(query));
  const isSingleLatin = isSingleWord(rawWord) && LATIN_WORD.test(rawWord);
  const normalized = isSingleLatin ? normalizeVocabWord(rawWord) : '';
  const lemmaCandidates = isSingleLatin ? getLemmaCandidates(normalized) : [];
  const canonicalLemma = isSingleLatin
    ? (normalizeVocabWord(result?.lemma ?? '') || lemmaCandidates[0] || normalized)
    : '';
  return { rawWord, isSingleLatin, normalized, lemmaCandidates, canonicalLemma };
}

function LookupWordFooter({ word, result, pending, shortMeaning }: {
  word: ReturnType<typeof lookupWord>;
  result?: TranslationResult;
  pending: boolean;
  shortMeaning?: string;
}) {
  const { t } = useI18n();
  const { activeSelection } = useTranslationState();
  const vocab = useVocabActions();
  const { ready: vocabReady } = useVocabStore();
  const { known } = useKnownWords();
  const reader = useOptionalReaderActions();
  const [wordBusy, setWordBusy] = useState(false);
  const { rawWord, isSingleLatin, normalized, lemmaCandidates, canonicalLemma } = word;
  const isSaved = vocab.isSaved(rawWord);
  const matchedKnownLemma = known.has(canonicalLemma) ? canonicalLemma : lemmaCandidates.find(c => known.has(c));
  const isKnown = Boolean(matchedKnownLemma);

  async function handleSaveWord() {
    if (!isSingleLatin || isSaved || wordBusy || !vocabReady) return;
    setWordBusy(true);
    try {
      const opened = reader?.getOpenedDocument();
      await vocab.save({
        word: rawWord,
        lemma: result?.lemma ?? canonicalLemma,
        phonetic: result?.phonetic,
        audioUrl: result?.audioUrl,
        summaryZh: result?.summaryZh || shortMeaning || '',
        contextualNote: result?.contextualNote,
        contextSentence: activeSelection?.contextSentence ?? result?.contextSentence,
        documentId: opened?.docMeta.id,
        documentName: opened?.docMeta.name,
        pageNumber: activeSelection?.pageNumber,
        rects: activeSelection?.normalizedRects,
      });
    } finally {
      setWordBusy(false);
    }
  }

  async function handleToggleKnown() {
    if (!isSingleLatin || wordBusy) return;
    setWordBusy(true);
    try {
      const targetLemma = canonicalLemma || normalized;
      if (isKnown) {
        await markUnknown(matchedKnownLemma!);
      } else {
        await markKnown(targetLemma, 'reader');
        const opened = reader?.getOpenedDocument();
        announceKnown({
          lemma: targetLemma,
          documentId: opened?.docMeta.id,
          pageNumber: activeSelection?.pageNumber,
          rects: activeSelection?.normalizedRects,
        });
      }
    } finally {
      setWordBusy(false);
    }
  }

  return <footer className="vocab-lookup-footer" data-single-latin="true" role="group"
    aria-label={t('translate.actionsAria')} onMouseDown={event => event.preventDefault()}>
    {!isSaved && !isKnown && <button type="button" className="button vocab-lookup-btn"
      disabled={wordBusy || !vocabReady || (pending && !result)}
      aria-keyshortcuts="S" onClick={() => void handleSaveWord()}>
      {t('annot.saveWord')} <kbd>S</kbd>
    </button>}
    {isKnown ? <button type="button" className="button vocab-lookup-btn" disabled={wordBusy}
      aria-keyshortcuts="K" onClick={() => void handleToggleKnown()}>
      {t('gloss.notKnown')} <kbd>K</kbd>
    </button> : <button type="button" className="button vocab-lookup-btn" disabled={wordBusy}
      aria-keyshortcuts="K" onClick={() => void handleToggleKnown()}>
      <WordKnown size={16} aria-hidden="true" /> {t('gloss.knowThis')} <kbd>K</kbd>
    </button>}
  </footer>;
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
  const word = lookupWord(query, result);
  const { normalized, canonicalLemma, isSingleLatin } = word;
  const needsMeaning = !pending && !streamPreview && !result?.summaryZh && isSingleLatin;
  const [fallback, setFallback] = useState<{ normalized: string; canonicalLemma: string; meaning?: string }>();
  const shortMeaning = needsMeaning && fallback?.normalized === normalized && fallback.canonicalLemma === canonicalLemma
    ? fallback.meaning : undefined;
  useEffect(() => {
    if (!needsMeaning) return;
    let cancelled = false;
    void import('../../core/vocab/wordTiers').then(async ({ lookupShortMeaning }) => {
      const meaning = await lookupShortMeaning(normalized, canonicalLemma);
      if (!cancelled) setFallback({ normalized, canonicalLemma, meaning });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [needsMeaning, normalized, canonicalLemma]);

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
        {result?.lemma && result.lemma !== displayQuery.toLowerCase() && <span data-tip={t('translate.dictForm')}>← {result.lemma}</span>}
        {origin && <span className="translation-source" data-tip={result?.source === 'cache' ? t('translate.fromCache') : undefined}>
          {translationSourceLabel(locale, origin)}
        </span>}
      </div>
    </div>
    {shortMeaning && <div className="vocab-short-meaning">
      <p className="translation-summary" dir="auto">{shortMeaning}</p>
      <p className="translation-feedback">{t('gloss.shortMeaningSource')}</p>
    </div>}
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
    {Boolean(result?.glossaryTerms?.length) && <GlossaryUsedNote termIds={result!.glossaryTerms!} />}
    {compact && isSingleLatin && <LookupWordFooter word={word} result={result} pending={pending} shortMeaning={shortMeaning} />}
  </div>;
}
