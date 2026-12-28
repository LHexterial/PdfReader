import { NotebookButton } from '../notebook/NotebookButton';
import { VocabContexts } from './VocabContexts';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Download, Pencil, Search, Trash2, Volume2, X } from 'lucide-react';
import { exportVocabAnkiTsv, exportVocabCsv, exportVocabMarkdown } from '../../core/storage/exporters';
import { formatLocalizedMessage, useI18n } from '../../i18n';
import type { LocalizedMessage } from '../../i18n';
import { isNarrowReaderViewport } from '../../platform/runtime';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { PdfDocumentMeta, VocabEntry } from '../../types';
import { pdfStem, shareOrDownloadFile } from '../../utils/download';
import { pronounce } from '../../utils/speech';
import { nextDue, sessionQueue } from '../../core/vocab/fsrs';
import { formatWait } from './formatWait';
import { openReviewDeck } from './reviewDeckState';
import { entryContexts } from '../../core/vocab/contextsRead';
import { ListMotion } from '../../utils/listMotion';
import { useTransientState } from '../../utils/useTransientState';
import { IconButton, Popover } from '../layout/controls';
import spotVocabulary from '../ornaments/art/spot-vocabulary.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import '../ornaments/ornaments.css';
import { AlphaList } from './AlphaList';
import './VocabList.css';

const exportFormats = [
  { label: 'vocab.formatAnki', extension: 'tsv', mime: 'text/tab-separated-values', format: exportVocabAnkiTsv },
  { label: 'vocab.formatCsv', extension: 'csv', mime: 'text/csv', format: exportVocabCsv },
  { label: 'notes.exportMdBtn', extension: 'md', mime: 'text/markdown', format: exportVocabMarkdown },
] as const;

const sortOptions = ['recent', 'alpha', 'page'] as const;
type VocabSort = typeof sortOptions[number];

function VocabEditor({ entry, onClose }: { entry: VocabEntry; onClose: () => void }) {
  const { t } = useI18n();
  const actions = useVocabActions();
  const [meaning, setMeaning] = useState(entry.summaryZh);
  const [note, setNote] = useState(entry.contextualNote ?? '');
  const [saving, setSaving] = useState(false);

  return <form className="vocab-edit-form" onSubmit={async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const summaryZh = meaning.trim();
    const contextualNote = note.trim() || undefined;
    const ok = await actions.update(entry, {
      ...(summaryZh !== entry.summaryZh ? { summaryZh } : {}),
      ...(contextualNote !== entry.contextualNote ? { contextualNote } : {}),
    });
    if (ok) onClose();
    else setSaving(false);
  }} onKeyDown={(event) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!saving) onClose();
  }}>
    <label>{t('vocab.meaning')}<input value={meaning} dir="auto" autoFocus readOnly={saving}
      onChange={(event) => setMeaning(event.target.value)} /></label>
    <label>{t('vocab.contextNote')}<input value={note} dir="auto" readOnly={saving}
      onChange={(event) => setNote(event.target.value)} /></label>
    <div className="vocab-edit-actions">
      <IconButton label={t('app.save')} type="submit" disabled={saving}><Check /></IconButton>
      <IconButton label={t('app.cancel')} onClick={onClose} disabled={saving}><X /></IconButton>
    </div>
  </form>;
}

export function VocabPanel({ document }: { document: PdfDocumentMeta }) {
  const { goToPage, openRecent, setPreferences } = useReaderActions();
  const { locale, t } = useI18n();
  const { entries, ready, error, showInlineGloss, focusedEntryId, focusSequence } = useVocabStore();
  const actions = useVocabActions();
  const [scope, setScope] = useState<'document' | 'all'>('document');
  const { recents, cachedRecentIds } = useReaderSelector((store) => scope === 'all'
    ? { recents: store.recents, cachedRecentIds: store.cachedRecentIds } : {}, shallowEqual);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<VocabSort>('recent');
  const [editingId, setEditingId] = useState<string>();
  const [feedback, setFeedback] = useTransientState<LocalizedMessage>();
  const searchInput = useRef<HTMLInputElement>(null);
  const focusedCard = useRef<HTMLLIElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const needle = query.trim().toLowerCase();
  const scoped = entries.filter((entry) => scope === 'all' || entry.documentId === document.id);
  const filtered = scoped.filter((entry) => [
    entry.word, entry.lemma, entry.summaryZh, entry.contextSentence, entry.contextualNote, entry.documentName,
  ].some((part) => part?.toLowerCase().includes(needle))).sort((a, b) => {
    if (sort === 'alpha') return a.word.localeCompare(b.word, locale, { sensitivity: 'base' });
    if (sort === 'page' && a.pageNumber !== b.pageNumber) {
      return (a.pageNumber ?? Infinity) - (b.pageNumber ?? Infinity);
    }
    return b.updatedAt - a.updatedAt;
  });
  const now = Date.now();
  const dueCount = sessionQueue(entries, now).length;
  const soonest = dueCount ? undefined : nextDue(entries, now);
  const cachedSources = new Map(recents?.filter(({ id }) => cachedRecentIds?.has(id)).map((meta) => [meta.id, meta]));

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
    if (isNarrowReaderViewport()) setPreferences({ rightInspectorOpen: false });
  }

  function sourceBadge(entry: VocabEntry) {
    const source = scope === 'all' && entry.documentId && entry.documentId !== document.id
      ? cachedSources.get(entry.documentId) : undefined;
    const sameDocument = entry.documentId === document.id;
    const name = entry.documentName || source?.name;
    const label = sameDocument && entry.pageNumber ? t('nav.pageLabel', { page: entry.pageNumber })
      : [name, entry.pageNumber && t('vocab.pageShort', { page: entry.pageNumber })].filter(Boolean).join(' · ');
    if (entry.pageNumber && (sameDocument || source)) {
      return <button className="study-jump vocab-source" type="button" data-row={`source:${entry.id}`} onClick={() => void jump(entry, source)}>
        {label} <ArrowUpRight />
      </button>;
    }
    return label && <p className="vocab-source" data-row={`source:${entry.id}`}>{label}</p>;
  }

  async function exportWords({ label, extension, mime, format }: typeof exportFormats[number]) {
    setFeedback();
    try {
      const name = scope === 'document' ? `${pdfStem(document.name)}-vocabulary` : 'lexipdf-vocabulary';
      const result = await shareOrDownloadFile(`${name}.${extension}`, format(filtered), `${mime};charset=utf-8`);
      if (result !== 'cancelled') setFeedback({
        key: result === 'shared' ? 'vocab.shared' : 'vocab.downloaded', params: { format: { key: label } },
      }, true);
    } catch {
      setFeedback({ key: 'vocab.exportError' });
    }
  }

  function card(entry: VocabEntry) {
    return <li key={entry.id} className="study-card vocab-card" data-row={`word:${entry.id}`} data-focused={focusedEntryId === entry.id}
      ref={focusedEntryId === entry.id ? focusedCard : undefined}>
      <div className="study-card-head">
        <div className="vocab-word"><h3>{entry.word}</h3>{entry.phonetic && <span>{entry.phonetic}</span>}</div>
        <IconButton label={t('vocab.pronounce', { word: entry.word })} onClick={() => {
          setFeedback(undefined);
          void pronounce(entry.lemma ?? entry.word, entry.audioUrl)
            .catch(() => setFeedback({ key: 'translate.speechUnavailable' }));
        }}><Volume2 /></IconButton>
        <NotebookButton doc={document} word={entry} />
        <IconButton label={t('vocab.edit', { word: entry.word })} aria-expanded={editingId === entry.id}
          onClick={() => setEditingId(editingId === entry.id ? undefined : entry.id)}><Pencil /></IconButton>
        <IconButton label={t('vocab.delete', { word: entry.word })} onClick={() => void actions.remove(entry)}><Trash2 /></IconButton>
      </div>
      {editingId === entry.id ? <VocabEditor entry={entry}
        onClose={() => setEditingId((current) => current === entry.id ? undefined : current)} /> : <>
        {entry.summaryZh && <p className="vocab-meaning" dir="auto">{entry.summaryZh}</p>}
        {entry.contextualNote && <p className="vocab-context" dir="auto">{entry.contextualNote}</p>}
      </>}
      <VocabContexts entry={entry} />
      {sourceBadge(entry)}
    </li>;
  }

  const status = error ?? feedback;
  return <div ref={panel} className="study-panel" data-alpha={sort === 'alpha' || undefined}>
    <ListMotion root={panel} order={filtered.flatMap((entry) => [entry.id, ...entryContexts(entry).map(({ id }) => id)])}
      view={JSON.stringify([scope === 'all' || document.id, needle, sort, editingId])} />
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
      <div className="search-field"><Search /><input type="search" ref={searchInput} value={query}
        aria-label={t('vocab.searchAria')} placeholder={t('vocab.searchPlaceholder')} onChange={(event) => setQuery(event.target.value)} />
        {query && <IconButton label={t('nav.clearSearch')} onClick={() => {
          setQuery('');
          searchInput.current?.focus();
        }}><X /></IconButton>}
      </div>
      <div className="study-exports vocab-list-controls">
        <select className="vocab-sort" aria-label={t('vocab.sort')} value={sort}
          onChange={(event) => setSort(event.target.value as VocabSort)}>
          {sortOptions.map((option) => <option key={option} value={option}>{t(`vocab.sort.${option}`)}</option>)}
        </select>
        <Popover className="vocab-export" align="start" label={t('vocab.exportAria')}
          trigger={<><Download /><span>{t('vocab.exportBtn')}</span></>}>
          {(dismiss) => exportFormats.map((format) => <button key={format.extension} type="button"
            disabled={!filtered.length} onClick={() => { void exportWords(format); dismiss(); }}>{t(format.label)}</button>)}
        </Popover>
      </div>
    </div>
    {/* Phase 20 · O1: one quiet line opens the review deck; it counts due words across every document. */}
    {ready && entries.length > 0 && (dueCount > 0
      ? <div className="vocab-review-line">
        <span>{dueCount === 1 ? t('review.dueOne') : t('review.due', { count: dueCount })}</span>
        <button type="button" className="button secondary" onClick={openReviewDeck}>{t('review.start')}</button>
      </div>
      : soonest !== undefined && <p className="vocab-review-line is-caught-up">
        {t('review.caughtUp', { wait: formatWait(soonest - Date.now(), locale) })}
      </p>)}
    {status && <p className="study-status" role="status">{formatLocalizedMessage(t, status)}</p>}
    {ready && !filtered.length && (scoped.length
      ? <p className="study-status">{t('vocab.emptyFiltered')}</p>
      // O14 · an empty vocabulary book gets its margin drawing.
      : <div className="vocab-empty">
        <Ornament svg={spotVocabulary} name="spot-vocabulary" />
        <p className="study-status">{t('vocab.emptyInitial')}</p>
      </div>)}
    {filtered.length > 0 && (sort === 'alpha'
      ? <AlphaList entries={filtered}>{card}</AlphaList>
      : <ul className="study-cards">{filtered.map(card)}</ul>)}
  </div>;
}
