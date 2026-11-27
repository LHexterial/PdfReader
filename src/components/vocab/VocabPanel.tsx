import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Download, Search, Trash2, Volume2 } from 'lucide-react';
import { exportVocabAnkiTsv, exportVocabCsv, exportVocabMarkdown } from '../../core/storage/exporters';
import { useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { PdfDocumentMeta, VocabEntry } from '../../types';
import { pdfStem, shareOrDownloadFile } from '../../utils/download';
import { pronounce } from '../../utils/speech';
import { IconButton, Popover } from '../layout/controls';

const exportFormats = [
  { label: 'Anki TSV', extension: 'tsv', mime: 'text/tab-separated-values', format: exportVocabAnkiTsv },
  { label: 'CSV', extension: 'csv', mime: 'text/csv', format: exportVocabCsv },
  { label: 'Markdown', extension: 'md', mime: 'text/markdown', format: exportVocabMarkdown },
];

export function VocabPanel({ document }: { document: PdfDocumentMeta }) {
  const { goToPage, recents, cachedRecentIds, openRecent } = useReaderStore();
  const { t } = useI18n();
  const { entries, ready, error, showInlineGloss, focusedEntryId, focusSequence } = useVocabStore();
  const actions = useVocabActions();
  const [scope, setScope] = useState<'document' | 'all'>('document');
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const focusedCard = useRef<HTMLLIElement>(null);
  const needle = query.trim().toLowerCase();
  const scoped = entries.filter((entry) => scope === 'all' || entry.documentId === document.id);
  const filtered = scoped.filter((entry) => [
    entry.word, entry.lemma, entry.summaryZh, entry.contextSentence, entry.contextualNote, entry.documentName,
  ].some((part) => part?.toLowerCase().includes(needle))).sort((a, b) => b.updatedAt - a.updatedAt);
  const cachedSources = new Map(recents.filter(({ id }) => cachedRecentIds.has(id)).map((meta) => [meta.id, meta]));

  useEffect(() => {
    focusedCard.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [focusSequence]);

  async function jump(entry: VocabEntry, source?: PdfDocumentMeta) {
    if (!entry.pageNumber) return;
    const rect = entry.rects?.[0];
    if (source) {
      if (!await openRecent(source, { page: entry.pageNumber, rect })) return;
    } else {
      goToPage(entry.pageNumber, rect);
    }
    actions.focus(entry.id);
  }

  function sourceBadge(entry: VocabEntry) {
    const source = scope === 'all' && entry.documentId && entry.documentId !== document.id
      ? cachedSources.get(entry.documentId) : undefined;
    const sameDocument = entry.documentId === document.id;
    const name = entry.documentName || source?.name;
    const label = sameDocument && entry.pageNumber ? t('nav.pageLabel', { page: entry.pageNumber })
      : [name, entry.pageNumber && t('vocab.pageShort', { page: entry.pageNumber })].filter(Boolean).join(' · ');
    if (entry.pageNumber && (sameDocument || source)) {
      return <button className="study-jump vocab-source" type="button" onClick={() => void jump(entry, source)}>
        {label} <ArrowUpRight />
      </button>;
    }
    return label && <p className="vocab-source">{label}</p>;
  }

  async function exportWords({ label, extension, mime, format }: typeof exportFormats[number]) {
    try {
      const name = scope === 'document' ? `${pdfStem(document.name)}-vocabulary` : 'lexipdf-vocabulary';
      const result = await shareOrDownloadFile(`${name}.${extension}`, format(filtered), `${mime};charset=utf-8`);
      setFeedback(result === 'cancelled' ? '' : t(result === 'shared' ? 'vocab.shared' : 'vocab.downloaded', { format: label }));
    } catch {
      setFeedback(t('vocab.exportError'));
    }
  }

  return <div className="study-panel">
    <div className="study-filters">
      <label className="gloss-setting">
        <span>{t('annot.inlineGloss')}</span>
        <input type="checkbox" checked={showInlineGloss}
          onChange={(event) => actions.setInlineGloss(event.target.checked)} />
      </label>
      <div className="vocab-scope" role="group" aria-label={t('vocab.scopeAria')}>
        <button className="study-filter" type="button" aria-pressed={scope === 'document'}
          onClick={() => setScope('document')}>{t('vocab.scopeCurrent')}</button>
        <button className="study-filter" type="button" aria-pressed={scope === 'all'}
          onClick={() => setScope('all')}>{t('vocab.scopeAll')}</button>
      </div>
      <label className="search-field"><Search /><input type="search" value={query}
        aria-label={t('vocab.searchAria')} placeholder={t('vocab.searchPlaceholder')} onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="study-exports">
        <Popover className="vocab-export" label={t('vocab.exportAria')} trigger={<><Download /><span>{t('vocab.exportBtn')}</span></>}>
          {(dismiss) => exportFormats.map((format) => <button key={format.extension} type="button"
            disabled={!filtered.length} onClick={() => { void exportWords(format); dismiss(); }}>{format.label}</button>)}
        </Popover>
      </div>
    </div>
    {(error || feedback) && <p className="study-status" role="status">{error || feedback}</p>}
    {ready && !filtered.length && <p className="study-status">
      {scoped.length ? t('vocab.emptyFiltered') : t('vocab.emptyInitial')}
    </p>}
    <ul className="study-cards">
      {filtered.map((entry) => <li key={entry.id} className="study-card vocab-card" data-focused={focusedEntryId === entry.id}
        ref={focusedEntryId === entry.id ? focusedCard : undefined}>
        <div className="study-card-head">
          <div className="vocab-word"><h3>{entry.word}</h3>{entry.phonetic && <span>{entry.phonetic}</span>}</div>
          <IconButton label={t('vocab.pronounce', { word: entry.word })} onClick={() => {
            setFeedback('');
            void pronounce(entry.lemma ?? entry.word, entry.audioUrl).catch((issue: Error) => setFeedback(issue.message));
          }}><Volume2 /></IconButton>
          <IconButton label={t('vocab.delete', { word: entry.word })} onClick={() => void actions.remove(entry)}><Trash2 /></IconButton>
        </div>
        {entry.summaryZh && <p className="vocab-meaning" dir="auto">{entry.summaryZh}</p>}
        {entry.contextualNote && <p className="vocab-context" dir="auto">{entry.contextualNote}</p>}
        {entry.contextSentence && <blockquote className="study-quote">{entry.contextSentence}</blockquote>}
        {sourceBadge(entry)}
      </li>)}
    </ul>
  </div>;
}
