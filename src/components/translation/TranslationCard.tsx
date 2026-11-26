import { useState } from 'react';
import type { ReactNode } from 'react';
import { Copy, LoaderCircle, Pin, RotateCw, Sparkles, Volume2, X } from 'lucide-react';
import type { TranslationResult, TranslationSource } from '../../types';
import { cleanPdfText, selectionMatches } from '../../core/text/cleanPdfText';
import { isAiConfigured } from '../../core/translation/aiProvider';
import { useTranslationActions } from '../../store/useTranslationStore';
import { pronounce } from '../../utils/speech';
import { IconButton } from '../layout/controls';

const sourceNames: Record<TranslationSource, string> = {
  cache: 'Cached',
  'custom-dict': 'Custom dictionary',
  offline: 'Offline lexicon',
  'online-dict': 'Online dictionary',
  'online-mt': 'Online translation',
  ai: 'AI context',
};

export function TranslationActions({ query, result, pending, pin, close, leading }: {
  query: string;
  result?: TranslationResult;
  pending: boolean;
  pin?: () => void;
  close?: () => void;
  leading?: ReactNode;
}) {
  const store = useTranslationActions();
  const [feedback, setFeedback] = useState('');
  const canSpeak = Boolean(query.trim());
  const ai = () => {
    if (isAiConfigured(store.getSnapshot().settings.ai)) store.retry(true);
    else store.openSettings();
  };

  return <div className="translation-tools">
    <div className="translation-tools-buttons">
      {leading}
      <div className="translation-action-group" role="group" aria-label="Translation actions">
        <IconButton label="Play English pronunciation" disabled={!canSpeak} onClick={() => {
          setFeedback('');
          const spoken = result?.lemma ?? result?.cleanedText ?? cleanPdfText(query);
          void pronounce(spoken, result?.audioUrl).catch((error: Error) => setFeedback(error.message));
        }}><Volume2 /></IconButton>
        <IconButton label="Copy translation" disabled={!result?.summaryZh} onClick={async () => {
          try {
            await navigator.clipboard.writeText(result!.summaryZh);
            setFeedback('Copied');
          } catch {
            setFeedback('Clipboard unavailable.');
          }
        }}><Copy /></IconButton>
        <IconButton label="Translate with AI context" className="context-action" onClick={ai} disabled={!query.trim()}>
          <Sparkles />
        </IconButton>
        {close ? <>
          <IconButton label="Pin translation to inspector" onClick={pin}><Pin /></IconButton>
          <IconButton label="Close translation popover" onClick={close}><X /></IconButton>
        </> : <IconButton label="Retry translation" disabled={!query.trim() || pending}
          onClick={() => store.retry()}><RotateCw /></IconButton>}
      </div>
    </div>
    {feedback && <p className="translation-feedback" role="status">{feedback}</p>}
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

export function TranslationCard({ query, result, pending, error, compact = false }: {
  query: string;
  result?: TranslationResult;
  pending: boolean;
  error?: string;
  compact?: boolean;
}) {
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
        {result?.lemma && result.lemma !== displayQuery.toLowerCase() && <span title="Dictionary form">← {result.lemma}</span>}
        {origin && <span className="translation-source" title={result?.source === 'cache' ? 'From cache' : undefined}>
          {sourceNames[origin]}
        </span>}
      </div>
    </div>
    {result?.summaryZh && <p className="translation-summary" dir="auto">{result.summaryZh}</p>}
    {pending && <p className="translation-pending" role="status"><LoaderCircle className="spinner" />
      {result ? 'Checking for more detail…' : 'Translating…'}
    </p>}
    {error && <p className="translation-feedback" role="status">{error}</p>}
    {result?.meanings.length ? (compact
      ? <details className="translation-detail"><summary>Definitions</summary>{details}</details> : details) : null}
    {!compact && Boolean(result?.synonyms?.length) && <section className="translation-context">
      <h4>Synonyms</h4><p>{result!.synonyms!.join(', ')}</p>
    </section>}
    {!compact && result?.contextSentence && <section className="translation-context">
      <h4>In the PDF</h4>
      <blockquote><HighlightedContext text={result.contextSentence} query={result.cleanedText} /></blockquote>
    </section>}
    {result?.contextualNote && <section className="translation-context">
      <h4>Context note</h4><p dir="auto">{result.contextualNote}</p>
    </section>}
    {result?.sentenceTranslation && <section className="translation-context">
      <h4>Sentence translation</h4><p dir="auto">{result.sentenceTranslation}</p>
    </section>}
  </div>;
}
