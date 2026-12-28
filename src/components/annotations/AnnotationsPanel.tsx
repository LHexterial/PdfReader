import { NotebookButton } from '../notebook/NotebookButton';
import { AddedByAi } from '../assistant/AddedByAi';
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Download, FileDown, FileText, ListFilter, Search, Trash2, X } from 'lucide-react';
import { RegionRecognize } from '../icons';
import { EmptyNotesIllustration, EmptyState } from '../icons/EmptyIllustrations';
import { annotationColorOptions, annotationLabels } from '../../core/pdf/annotationStyles';
import { exportAnnotationsMarkdown } from '../../core/storage/exporters';
import type { MarkdownExportPreset } from '../../core/storage/exporters';
import { annotationColorLabel, annotationKindLabel, formatLocalizedMessage, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { isNarrowReaderViewport } from '../../platform/runtime';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { ColorMeanings, SecondPass } from '../icons/craft';
import { useColorMeanings } from '../../store/meaningsView';
import { usePassing } from '../../store/passView';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useAreaRecognition } from '../../store/useAreaRecognition';
import type { OpenDocument } from '../../store/readerState';
import type { AnnotationColor, AnnotationKind, AnnotationRecord } from '../../types';
import { copyToClipboard } from '../../utils/clipboard';
import { pdfStem, shareOrDownloadFile } from '../../utils/download';
import { ListMotion } from '../../utils/listMotion';
import { useTransientState } from '../../utils/useTransientState';
import { IconButton, Popover } from '../layout/controls';
import bracket from '../ornaments/art/margin-bracket.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import '../ornaments/ornaments.css';
import { QuoteGrip } from '../viewer/QuoteGrip';
import { useNoteDrag } from '../viewer/useDragQuote';
import { CardLink } from './CardLink';
import { ColorDot } from './ColorDot';
import { MeaningsSwitch } from './MeaningsSwitch';
import { NoteCommentField } from './NoteCommentField';
import './meaningTag.css';

const MD_PRESET_KEY = 'lexipdf:md-preset';
const MD_GROUP_KEY = 'lexipdf:md-group-by-meaning';
const kinds = Object.keys(annotationLabels) as AnnotationKind[];

const presets: readonly { id: MarkdownExportPreset; key: MessageKey }[] = [
  { id: 'standard', key: 'notes.presetStandard' },
  { id: 'obsidian', key: 'notes.presetObsidian' },
  { id: 'outline', key: 'notes.presetOutline' },
];

function readSavedPreset(): MarkdownExportPreset {
  try {
    const saved = window.localStorage.getItem(MD_PRESET_KEY);
    if (saved === 'standard' || saved === 'obsidian' || saved === 'outline') return saved;
  } catch { /* ignore */ }
  return 'standard';
}

function readSavedGrouping() {
  try { return window.localStorage.getItem(MD_GROUP_KEY) === 'true'; } catch { return false; }
}

const RevisionButton = lazy(() => import('../assistant/RevisionButton').then(m => ({ default: m.RevisionButton })));

export function AnnotationsPanel({ opened }: { opened: OpenDocument }) {
  const { goToPage, updateOpenedDocMeta, setPreferences } = useReaderActions();
  const { locale, t } = useI18n();
  const {
    annotations, ready, error, editingId, exporting, focusedAnnotationId, focusSequence,
    nativeAnnotCount, importingNative, importFeedback, freshAnnotationIds,
  } = useAnnotationStore();
  const actions = useAnnotationActions();
  const recognizeArea = useAreaRecognition();
  const dragNote = useNoteDrag();
  const [color, setColor] = useState<AnnotationColor>();
  const [kind, setKind] = useState<AnnotationKind>();
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useTransientState<MessageKey>();
  const [preset, setPreset] = useState<MarkdownExportPreset>(readSavedPreset);
  const [grouped, setGrouped] = useState(readSavedGrouping);
  const meanings = useColorMeanings();
  const paneId = useReaderSelector(({ state }) => state.activeWindowId) ?? undefined;
  const passing = usePassing(paneId);
  const anyMeaning = annotationColorOptions.some((option) => meanings[option]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const focusedCard = useRef<HTMLLIElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const needle = query.trim().toLowerCase();
  const hasFilter = Boolean(color || kind || needle);
  const matches = (note: AnnotationRecord) =>
    (!color || note.color === color) &&
    (!kind || note.kind === kind) &&
    `${note.quote}\n${note.comment}\n${meanings[note.color] ?? ''}\n${annotationLabels[note.kind]}\n${annotationKindLabel(locale, note.kind)}`.toLowerCase().includes(needle);
  const filtered = annotations.filter((note) => note.id === editingId || matches(note)).sort((a, b) => a.createdAt - b.createdAt);
  const pages = new Map<number, AnnotationRecord[]>();
  for (const note of filtered) {
    const group = pages.get(note.pageNumber);
    if (group) group.push(note);
    else pages.set(note.pageNumber, [note]);
  }

  useLayoutEffect(() => {
    if (!editingId || !editor.current) return;
    setColor(undefined);
    setKind(undefined);
    setQuery('');
    editor.current.focus();
    actions.edit();
  }, [editingId, actions]);

  useLayoutEffect(() => {
    focusedCard.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [focusSequence]);

  function selectPreset(next: MarkdownExportPreset) {
    setPreset(next);
    try {
      window.localStorage.setItem(MD_PRESET_KEY, next);
    } catch { /* ignore */ }
  }

  function toggleGrouping() {
    setGrouped(!grouped);
    try {
      window.localStorage.setItem(MD_GROUP_KEY, String(!grouped));
    } catch { /* ignore */ }
  }

  async function buildMarkdown(selectedPreset: MarkdownExportPreset, filteredOnly = false) {
    const saved = await actions.listSaved(opened.docMeta.id);
    return exportAnnotationsMarkdown(opened.docMeta.name, filteredOnly ? saved.filter(matches) : saved, selectedPreset,
      { meanings, groupByMeaning: grouped, otherLabel: t('meanings.other') });
  }

  async function exportMarkdown(selectedPreset: MarkdownExportPreset, filteredOnly = false) {
    setFeedback();
    try {
      const md = await buildMarkdown(selectedPreset, filteredOnly);
      const suffix = filteredOnly ? '-notes-filtered.md' : '-notes.md';
      const result = await shareOrDownloadFile(`${pdfStem(opened.docMeta.name)}${suffix}`, md, 'text/markdown;charset=utf-8');
      if (result !== 'cancelled') setFeedback(result === 'shared' ? 'notes.shared' : 'notes.downloaded', true);
    } catch {
      setFeedback('notes.exportError');
    }
  }

  async function copyMarkdown(selectedPreset: MarkdownExportPreset, filteredOnly = false) {
    setFeedback();
    try {
      const md = await buildMarkdown(selectedPreset, filteredOnly);
      const ok = await copyToClipboard(md);
      setFeedback(ok ? 'notes.copiedMd' : 'app.clipboardUnavailable', ok);
    } catch {
      setFeedback('notes.exportError');
    }
  }

  function jump(note: AnnotationRecord) {
    goToPage(note.pageNumber, note.rects[0]);
    actions.focus(note.id);
    if (isNarrowReaderViewport()) setPreferences({ rightInspectorOpen: false });
  }

  async function walk() {
    if (isNarrowReaderViewport()) setPreferences({ rightInspectorOpen: false });
    const { runCommand } = await import('../../core/commands/catalogue');
    await runCommand('start_second_pass', { toggle: true }, { documentId: opened.docMeta.id, paneId, locale });
  }

  const groups = [...pages].sort(([a], [b]) => a - b);
  const status = error ?? importFeedback ?? (feedback && { key: feedback });
  return <div ref={panel} className="study-panel">
    <ListMotion root={panel} order={groups.flatMap(([, notes]) => notes.map(({ id }) => id))}
      view={JSON.stringify([opened.docMeta.id, color, kind, needle])} />
    <CardLink root={panel} />
    {/* Phase 20 · R3: one control row. Filters and exports live in two menus beside the search field. */}
    <div className="study-filters">
      <div className="note-search-controls">
        <div className="search-field"><Search /><input type="search" ref={searchInput} value={query}
          aria-label={t('notes.searchAria')} placeholder={t('notes.searchPlaceholder')} onChange={(event) => setQuery(event.target.value)} />
          {query && <IconButton label={t('nav.clearSearch')} onClick={() => {
            setQuery('');
            searchInput.current?.focus();
          }}><X /></IconButton>}
        </div>
        <NotebookButton doc={opened.docMeta} />
        {annotations.length > 0 && <IconButton className="hit" label={t('pass.start')} shortcutHint="Shift + H" aria-pressed={Boolean(paneId) && passing}
          onClick={() => void walk()}><SecondPass /></IconButton>}
        <Popover className={`note-filter-menu${color || kind ? ' is-filtered' : ''}`}
          label={color || kind ? t('notes.filterMenuActive', { count: Number(Boolean(color)) + Number(Boolean(kind)) }) : t('notes.filterMenu')}
          trigger={<ListFilter />}>
          {() => <MeaningsSwitch icon={<ColorMeanings />}>{(edit) => <>
            <div className="popover-heading">{t('notes.filterColorHeading')}</div>
            {anyMeaning ? <div className="note-types" role="group" aria-label={t('notes.filterColorAria')}>
              {[undefined, ...annotationColorOptions].map((option) => <button key={option ?? 'all'} type="button"
                className={option && 'note-color-row'} data-meaning={option && meanings[option] ? '' : undefined}
                aria-pressed={color === option} onClick={() => setColor(option)}>
                <span className="menu-check-slot">{color === option && <Check className="menu-check" />}</span>
                {option && <ColorDot color={option} decorative />}
                {option ? meanings[option] ?? annotationColorLabel(locale, option) : t('notes.filterAll')}
              </button>)}
              {edit}
            </div> : <div className="note-colors" role="group" aria-label={t('notes.filterColorAria')}>
              <button className="study-filter" type="button" aria-pressed={!color} onClick={() => setColor(undefined)}>{t('notes.filterAll')}</button>
              {annotationColorOptions.map((option) => <ColorDot key={option} color={option} aria-pressed={color === option}
                onClick={() => setColor(option)} />)}
            </div>}
            <div className="popover-heading">{t('notes.filterTypeHeading')}</div>
            <div className="note-types" role="group" aria-label={t('notes.filterTypeAria')}>
              {[undefined, ...kinds].map((option) => <button key={option ?? 'all'} type="button" aria-pressed={kind === option}
                onClick={() => setKind(option)}>
                <span className="menu-check-slot">{kind === option && <Check className="menu-check" />}</span>
                {option ? annotationKindLabel(locale, option) : t('notes.filterAll')}
              </button>)}
            </div>
          </>}</MeaningsSwitch>}
        </Popover>
        <Popover className="vocab-export md-export-popover" label={t('notes.exportGroup')} trigger={<Download />}>
          {(dismiss) => <>
            <button type="button" disabled={!ready || exporting} onClick={() => { void actions.exportPdf(opened); dismiss(); }}>
              <Download />{exporting ? t('notes.exporting') : t('notes.exportPdfBtn')}
            </button>
            <button type="button" disabled={!annotations.length} onClick={() => { void exportMarkdown(preset); dismiss(); }}>
              <FileText /> {t('notes.exportMdBtn')}
            </button>
            <button type="button" disabled={!annotations.length} onClick={() => { void copyMarkdown(preset); dismiss(); }}>
              <Copy /> {t('notes.copyMd')}
            </button>
            {hasFilter && <>
              <button type="button" disabled={!filtered.length} onClick={() => { void exportMarkdown(preset, true); dismiss(); }}>
                <FileDown /> {t('notes.downloadFilteredMd')}
              </button>
              <button type="button" disabled={!filtered.length} onClick={() => { void copyMarkdown(preset, true); dismiss(); }}>
                <Copy /> {t('notes.copyFilteredMd')}
              </button>
            </>}
            <div className="md-export-divider" />
            <div className="popover-heading">{t('notes.presetLabel')}</div>
            {presets.map(({ id, key }) => (
              <button key={id} type="button" aria-pressed={preset === id} onClick={() => selectPreset(id)}>
                <span className="menu-check-slot">{preset === id && <Check className="menu-check" />}</span>
                {t(key)}
              </button>
            ))}
            {anyMeaning && <button type="button" aria-pressed={grouped} onClick={toggleGrouping}>
              <span className="menu-check-slot">{grouped && <Check className="menu-check" />}</span>
              {t('meanings.groupExport')}
            </button>}
          </>}
        </Popover>
      </div>
      {hasFilter && <button className="study-filter reset-note-filters" type="button" onClick={() => {
        setColor(undefined);
        setKind(undefined);
        setQuery('');
        searchInput.current?.focus();
      }}>{t('notes.resetFilters')}</button>}
      {nativeAnnotCount > 0 && (
        <button
          type="button"
          className="button secondary native-import-inline"
          disabled={importingNative}
          onClick={() => void actions.importNativeAnnotations(opened, updateOpenedDocMeta)}
        >
          <FileDown /> {importingNative ? t('notes.nativeImporting') : t('notes.nativeImportBtn', { count: nativeAnnotCount })}
        </button>
      )}
    </div>
    {status && <p className="study-status" role="status">{formatLocalizedMessage(t, status)}</p>}
    {ready && !annotations.length && <EmptyState illustration={<EmptyNotesIllustration />}
      body={t('notes.emptyInitial')}
      actions={<button type="button" className="button secondary" onClick={() => {
        actions.setTool('note');
        if (isNarrowReaderViewport()) setPreferences({ rightInspectorOpen: false });
      }}>{t('notes.newStickyNote')}</button>} />}
    {ready && annotations.length > 0 && !filtered.length && <p className="study-status">{t('notes.emptyFiltered')}</p>}
    {groups.map(([pageNumber, notes]) => <section key={pageNumber}
      className="study-page-group" aria-label={t('notes.pageGroupAria', { page: pageNumber })}>
      <h3 data-row={`page:${pageNumber}`}>{t('nav.pageLabel', { page: pageNumber })}</h3>
      <ul className="study-cards">
        {notes.map((note) => {
          const kindText = annotationKindLabel(locale, note.kind);
          const kindLower = locale === 'en' ? kindText.toLowerCase() : kindText;
          const drag = dragNote(note);
          return <li key={note.id} className="study-card note-card" data-row={`note:${note.id}`} data-color={note.color}
            data-fresh={freshAnnotationIds.includes(note.id) || undefined} {...drag}
            data-focused={focusedAnnotationId === note.id} ref={focusedAnnotationId === note.id ? focusedCard : undefined} onClick={(event) => {
              if (event.target instanceof Element && !event.target.closest('button, textarea, select')) jump(note);
            }}>
            <div className="study-card-head">
              <button className="study-jump" type="button" onClick={() => jump(note)}
                aria-label={t('notes.jumpAria', { kind: kindLower, page: pageNumber })}>
                {kindText} <ArrowUpRight />
              </button>
              {note.assistantAdded && <AddedByAi />}
              {meanings[note.color] && <span className="meaning-tag">{meanings[note.color]}</span>}
              {drag && <QuoteGrip />}
              <select aria-label={t('notes.colorSelectAria', { kind: kindLower })} value={note.color}
                onChange={(event) => void actions.update(note, { color: event.target.value as AnnotationColor })}>
                {annotationColorOptions.map((option) => <option key={option} value={option}>{annotationColorLabel(locale, option)}</option>)}
              </select>
              {note.kind === 'area' && note.rects.length > 0 && <IconButton label={t('phase7.recognizeArea')}
                className="recognize-area" onClick={() => recognizeArea(note)}><RegionRecognize /></IconButton>}
              <Suspense fallback={null}><RevisionButton note={note} /></Suspense>
              <NotebookButton doc={opened.docMeta} note={note} />
              <IconButton label={t('notes.deleteAria', { kind: kindLower })}
                onClick={() => {
                  void actions.flushComments(note.documentId);
                  void actions.remove(note);
                }}><Trash2 /></IconButton>
            </div>
            {note.quote && <blockquote className="study-quote">
              <Ornament name="margin-bracket" svg={bracket} data-fixed-stroke="" still />
              <button type="button" onClick={() => jump(note)}>{note.quote}</button>
            </blockquote>}
            <NoteCommentField note={note} inputRef={editingId === note.id ? editor : undefined}
              label={t('notes.commentAria', { kind: kindLower })} placeholder={t('notes.commentPlaceholder')} />
          </li>;
        })}
      </ul>
    </section>)}
  </div>;
}
