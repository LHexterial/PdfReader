import { active as pageActive } from '../../core/notebook/model';
import { book, addEntry, loadNotebookIndex, showPage } from '../../core/notebook/storage';
import { words } from '../notebook/labels';
import { Commonplace } from '../icons/commonplace';
import { useSyncExternalStore, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { ContextType, CSSProperties, ReactNode, Ref } from 'react';
import { Bookmark, BookOpen, FileText, ListTree, Search, StickyNote } from 'lucide-react';
import { flattenSections, sectionAt } from '../../core/pdf/outlineSections';
import { loadPageText } from '../../core/pdf/pageText';
import { peekCrop, renderPeek } from '../../core/pdf/peekRender';
import { buildSnippet, parseQuery, rowSnippet } from '../../core/search/query';
import { clear, list, remember } from '../../core/search/recentSearches';
import { textIndexStorage } from '../../core/storage/textIndexStorage';
import { formatQuote, loadQuoteSource } from '../../core/text/quote';
import { useI18n } from '../../i18n';
import { resolveNavigationWindow, resolveAmbience, type OpenDocument, type PageTarget, type ReaderState } from '../../store/readerState';
import { useDeskSearch } from '../../store/useDeskSearch';
import { type HistoryActions, useOptionalHistoryActions } from '../../store/useHistoryStore';
import { ReaderStoreApiContext, useReaderStore } from '../../store/useReaderStore';
import type { DeskGroup, DeskResult, DeskScope, PdfDocumentMeta } from '../../types';
import { middleEllipsis } from '../../utils/middleEllipsis';
import { Glossary } from '../icons';
import { NotOnDevice, TextIndex } from '../icons/library';
import { Ornament } from '../ornaments/Ornament';
import loopWritingSvg from '../ornaments/art/loop-writing.svg?raw';
import './deskSearch.css';

type Modifiers = { ctrlKey?: boolean; metaKey?: boolean; altKey: boolean; shiftKey: boolean };
export interface DeskControls { run(event: Modifiers): void }
export type OpenFileToGo = (
  meta: PdfDocumentMeta, target: { page: number; rect?: DeskResult['rect'] },
  options: { openAt: (meta: PdfDocumentMeta, target: PageTarget) => void; openFiles: (files: File[]) => void; history?: HistoryActions },
) => Promise<string>;

// WP8 supplies the export. Keep the existing stub usable on branches without reattachment.
const reattach: OpenFileToGo = async (...args) => {
  const mod = await import('../library/LibraryCardDrop') as { openFileToGo?: OpenFileToGo };
  if (mod.openFileToGo) return mod.openFileToGo(...args);
  args[2].history?.showToast({ key: 'search.openFileToGo' });
  return 'unavailable';
};

const labels = {
  notes: 'search.group.notes', words: 'search.group.words', terms: 'search.group.terms',
  bookmarks: 'palette.groupBookmarks', headings: 'search.group.headings', documents: 'search.group.documents',
  'full-text': 'search.group.fullText', document: 'search.scope.document',
} as const;
const icons = {
  note: StickyNote, word: BookOpen, context: BookOpen, term: Glossary, bookmark: Bookmark,
  heading: ListTree, document: FileText, text: TextIndex, match: Search,
};

function toPageTarget({ page, rect }: DeskResult): PageTarget | undefined {
  if (!page) return;
  return { page, rect: rect && { x: rect[0], y: rect[1], width: rect[2], height: rect[3] } };
}

// The palette unmounts before the reader commits the new tab (or split).
// Bind to that navigation and discard late text if the reader has moved on.
function markWhenReady(api: NonNullable<ContextType<typeof ReaderStoreApiContext>>, id: string,
  page: number, query: string, previous: ReaderState['navigation'], remaining: number) {
  function ready() {
    const state = api.getSnapshot().state;
    if (state.deskOpen || state.navigation === previous) return;
    const { windowId, tab, leaf } = resolveNavigationWindow(state);
    if (!windowId || !leaf || tab?.documentId !== id || !tab.runtime || leaf.currentPage !== page) return;
    clearTimeout(timer);
    unsubscribe();
    const { pdfDoc, instance } = tab.runtime;
    void Promise.all([loadPageText(pdfDoc, instance, page), import('../../core/search/landing')])
      .then(([model, { landingRect }]) => {
        const next = resolveNavigationWindow(api.getSnapshot().state, windowId);
        if (next.tab?.runtime?.instance !== instance || next.leaf?.navigation !== leaf.navigation) return;
        const rect = landingRect(model, query);
        if (rect) api.actions.goToPage(page, rect, true, undefined, windowId);
      }).catch(() => { /* Closed tab or unavailable text: keep the page landing. */ });
  }
  const unsubscribe = api.subscribe(ready);
  const timer = setTimeout(unsubscribe, remaining);
  ready();
}

function marked({ snippet, marks }: Pick<DeskResult, 'snippet' | 'marks'>) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of marks) {
    parts.push(snippet.slice(cursor, start), <mark key={start}>{snippet.slice(start, end)}</mark>);
    cursor = end;
  }
  return [...parts, snippet.slice(cursor)];
}

function ResultContent({ row, partial }: { row: DeskResult; partial?: number }) {
  const { t, locale } = useI18n();
  // Full-width characters use roughly twice the horizontal space.
  const lead = /\p{Script=Han}/u.test(row.snippet) ? 12 : 24;
  const Icon = row.kind === 'highlight' ? null : icons[row.kind];
  const title = middleEllipsis(row.documentName?.replace(/\.pdf$/i, '') ?? '', 24);
  const folio = !row.page ? title : title ? t('search.folio', { title, page: row.page }) : t('vocab.pageShort', { page: row.page });
  return <>
    <span className="desk-row-lead">{Icon ? <Icon aria-hidden="true" />
      : <span className="desk-row-dot" data-color={row.colour ?? 'amber'} />}</span>
    <span className="desk-row-main">
      <span className="desk-row-snippet">{marked(rowSnippet(row.snippet, row.marks, lead))}</span>
      {row.secondary && <span className="desk-row-second">
        {row.kind === 'note' && <b>{t('search.yourNote')} </b>}
        {row.kind === 'word' || row.kind === 'context' ? <span className="desk-row-meaning">{row.secondary}</span> : row.secondary}
      </span>}
      {partial !== undefined && <span className="desk-row-second">
        {t('search.partial', { pages: partial.toLocaleString(locale), name: row.documentName ?? title })}
      </span>}
    </span>
    {(folio || !row.cached) && <span className="desk-row-folio">
      {!row.cached && <><NotOnDevice aria-hidden="true" /><span className="visually-hidden">{t('search.notHere')}</span></>}
      {folio && <span className="desk-row-folio-text">{folio}</span>}
    </span>}
  </>;
}

function Preview({ row, runtime, meta, query }: {
  row?: DeskResult; runtime?: OpenDocument | null; meta?: PdfDocumentMeta; query: string;
}) {
  const { t } = useI18n();
  const [preview, setPreview] = useState<{ result: DeskResult; body: ReactNode; section?: string }>();
  useEffect(() => {
    if (!row) { setPreview(undefined); return; }
    const narrow = window.matchMedia?.('(max-width: 1099.98px)');
    let cancel: AbortController;
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => { clearTimeout(timer); cancel?.abort(); };
    const update = () => {
      stop();
      if (narrow?.matches) { setPreview(undefined); return; }
      cancel = new AbortController();
      const { signal } = cancel;
      timer = setTimeout(async () => {
        const { rect, page, documentId } = row;
        let body: ReactNode;
        let excerpt: ReturnType<typeof buildSnippet> | undefined;
        try {
          if (runtime) {
            const crop = peekCrop({ pageNumber: page ?? 1, top: rect?.[1] }, 1.6);
            const canvas = await renderPeek(runtime.pdfDoc, crop, 296, signal, { docInstance: runtime.instance });
            canvas.className = 'desk-preview-crop';
            body = <div className="desk-preview-page">
              <div ref={host => { host?.replaceChildren(canvas); }} />
              {rect && <mark style={{ left: rect[0] * 100 + '%', width: rect[2] * 100 + '%',
                top: (rect[1] - crop.top) / crop.height * 100 + '%', height: rect[3] / crop.height * 100 + '%' }} />}
            </div>;
          } else if (row.cached && documentId && page) {
            const { fullTextEngine } = await import('../../core/search/textIndexClient');
            if (signal.aborted) return;
            const text = await fullTextEngine.pageText(documentId, page);
            if (text && !signal.aborted) excerpt = buildSnippet(text, parseQuery(query));
          }
        } catch { /* A closed tab or unavailable index can still show the record. */ }
        if (signal.aborted) return;
        body ??= <p className="desk-preview-text">{marked(excerpt ?? row)}
          {!excerpt && row.secondary && <><br />{row.secondary}</>}</p>;
        const outline = runtime?.outline.length ? runtime.outline : meta?.inferredOutline?.items;
        const section = page && outline && meta ? sectionAt(flattenSections(outline, meta.numPages, 3), page)?.title : undefined;
        setPreview({ result: row, body, section });
      }, 120);
    };
    update();
    narrow?.addEventListener('change', update);
    return () => { stop(); narrow?.removeEventListener('change', update); };
  }, [row, runtime, meta, query]);

  const result = preview?.result;
  return <aside className="desk-preview" aria-hidden="true" data-tip={t('search.previewLabel')}>
    <header>
      <span className="desk-preview-title">{result?.documentName}</span>
      <span className="desk-preview-where">{result?.page && (preview?.section
        ? t('search.where', { page: result.page, section: preview.section })
        : t('vocab.pageShort', { page: result.page }))}</span>
    </header>
    <div className="desk-preview-body" key={result?.key} data-state={preview && 'ready'}>
      {preview?.body}
      {result && !result.cached && <div className="desk-preview-ghost">
        <i aria-hidden="true" /><NotOnDevice aria-hidden="true" />
        <span>{t('search.notHere')}</span><span>{t('search.openFileToGo')}</span>
      </div>}
    </div>
    <div className="desk-preview-keys">
      <span><kbd>↵</kbd> {t('search.keys.open')}</span>
      <span><kbd>Shift + ↵</kbd> {t('search.keys.split')}</span>
    </div>
  </aside>;
}

interface Props {
  controls: Ref<DeskControls>;
  scope: Exclude<DeskScope, 'commands'>;
  query: string;
  listId: string;
  active: number;
  setActive(index: number): void;
  setCount(count: number): void;
  setQuery(text: string): void;
  onClose(): void;
  openFileToGo?: OpenFileToGo;
}

export default function DeskSearchResults({
  controls, scope, query, listId, active, setActive, setCount, setQuery, onClose, openFileToGo = reattach,
}: Props) {
  const { t, locale } = useI18n();
  const number = new Intl.NumberFormat(locale).format;
  const history = useOptionalHistoryActions();
  const api = useContext(ReaderStoreApiContext);
  const { state, recents, openRecent, openFiles, splitWindow, setPreferences } = useReaderStore();
  const reader = state.deskOpen ? null : state.opened;
  const search = useDeskSearch({ open: true, scope, text: query, activeDocumentId: reader?.docMeta.id });
  const { status, progress, expanded, showAll, fullTextDocuments } = search;
  const groups = search.text === query && search.scope === scope ? search.groups : [];
  const [recent, setRecent] = useState(list);
  const [partial, setPartial] = useState(new Map<string, number>());
  const initialCounts = useRef(new Map<DeskGroup['id'], number>());
  const idle = !query.trim();
  const pages = useSyncExternalStore(book.subscribe, () => book.getSnapshot().pages);
  useEffect(() => { void loadNotebookIndex(); }, []);
  const needle = query.trim().toLowerCase();
  const matches = !idle && (scope === 'notes' || scope === 'everything') ? pages.filter(p => pageActive(p) &&
    (p.title.toLowerCase().includes(needle) || p.blocks.some(b => !b.deleted &&
      (b.text + ' ' + (b.detail ?? '')).toLowerCase().includes(needle)))).slice(0, 8) : [];
  const includesText = scope === 'everything' || scope === 'full-text';
  const left = progress.total - progress.done;
  const fullText = groups.find(g => g.id === 'full-text');

  useEffect(() => {
    if (idle) setRecent(list());
  }, [idle]);
  useEffect(() => {
    let live = true;
    const ids = new Set(fullText?.results.map(row => row.documentId));
    for (const id of ids) {
      if (!id || !progress.partial.includes(id)) continue;
      void textIndexStorage.get(id).then(record => {
        const pages = record?.partial?.indexedPages;
        if (live && pages !== undefined) setPartial(old => new Map(old).set(id, pages));
      }).catch(() => { /* Index removed while searching. */ });
    }
    return () => { live = false; };
  }, [fullText, progress.partial]);

  const tabFor = (row: DeskResult) => state.tabs.find(tab => tab.documentId === row.documentId && tab.runtime);
  const activate = async (row: DeskResult, { altKey, shiftKey, ctrlKey, metaKey }: Modifiers) => {
    const tab = tabFor(row);
    if (altKey) {
      const page = row.page ?? 1;
      const title = row.documentName ?? '';
      const fallback = { page: String(page), title };
      const source = tab?.runtime ? await loadQuoteSource(tab.runtime.pdfDoc, page, title, locale).catch(() => fallback) : fallback;
      try {
        await navigator.clipboard.writeText(formatQuote(row.snippet, source, resolveAmbience(state.preferences).paper.quoteFormat, locale));
        remember(query, scope);
        history?.showToast({ key: 'search.quoteCopied' });
      } catch { history?.showToast({ key: 'app.clipboardUnavailable' }); }
      return;
    }
    const meta = tab?.docMeta ?? recents.find(doc => doc.id === row.documentId)
      ?? (reader?.docMeta.id === row.documentId ? reader?.docMeta : undefined);
    if (!meta) return;
    if ((ctrlKey || metaKey) && row.page && row.snippet) {
      try {
        const result = await addEntry(meta.id, words[locale].page + meta.name.replace(/\.pdf$/i, ''), {
          kind: 'quote', text: row.snippet, anchors: [{ documentId: meta.id, name: meta.name, page: row.page, rect: toPageTarget(row)?.rect }],
        });
        onClose();
        if (!reader) await openRecent(meta, toPageTarget(row));
        showPage(result.pageId, result.focusId);
      } catch { history?.showToast({ key: 'annot.saveError' }); }
      return;
    }
    remember(query, scope);
    onClose();
    // The same callback runs after a successful file reattachment. A cancelled
    // picker must neither split the reader nor start waiting for a runtime.
    const textResult = row.kind === 'text' || row.kind === 'match';
    const openAt = async (doc: PdfDocumentMeta, target?: PageTarget) => {
      if (shiftKey && reader) splitWindow('vertical');
      const deadline = Date.now() + 2000;
      const opened = await openRecent(doc, target);
      const remaining = deadline - Date.now();
      if (opened && api && textResult && target && remaining > 0) {
        markWhenReady(api, doc.id, target.page, query, state.navigation, remaining);
      }
      return opened;
    };
    if (!row.cached) {
      await openFileToGo(meta, { page: row.page ?? meta.lastPage, rect: row.rect },
        { openAt: textResult ? openAt : openRecent, openFiles, history: history ?? undefined });
      return;
    }
    void openAt(meta, toPageTarget(row));
  };

  const options: { row?: DeskResult; run(event: Modifiers): void }[] = [];
  function option(run: DeskControls['run'], row?: DeskResult) {
    const index = options.push({ run, row }) - 1;
    return {
      role: 'option', id: listId + '-option-' + index, 'aria-selected': index === active,
      onPointerMove: () => setActive(index), onClick: run,
    };
  }

  const turnOn = <button type="button" onClick={() => setPreferences({ indexFullText: true })}>{t('search.turnOn')}</button>;
  const indexStatus = <span className="desk-index-status">
    {!progress.enabled ? <>{t('search.fullTextOff')}{turnOn}</> : progress.running && <>
      <Ornament svg={loopWritingSvg} name="loop-writing" />
      {t('search.indexing', { done: number(progress.done), total: number(progress.total) })}
    </>}
  </span>;
  const results = idle ? recent.length > 0 && <div className="desk-group" role="group" aria-labelledby={listId + '-recent'}>
    <div className="desk-group-head"><span id={listId + '-recent'}>{t('search.group.recent')}</span>
      <button type="button" onClick={() => { clear(); setRecent([]); setQuery(''); }}>{t('search.clearRecent')}</button>
    </div>
    {recent.map((text, i) => <div key={i} className="desk-row" {...option(() => setQuery(text))}>
      <Search aria-hidden="true" /><span className="desk-row-main"><span>{rowSnippet(text, []).snippet}</span></span>
    </div>)}
  </div> : groups.map(group => {
    const { id, total, results } = group;
    const start = expanded.has(id) ? initialCounts.current.get(id) ?? results.length : results.length;
    // Expanding a preceding group changes every option id in this block.
    // Replace that block together while keeping the expanded rows mounted.
    const firstOption = options.length;
    return <div key={id + '-' + firstOption} className="desk-group" role="group" aria-labelledby={listId + id}>
      <div className="desk-group-head"><span id={listId + id}>{t(labels[id])}</span>
        {id === 'full-text' && <>
          <small>{t(fullTextDocuments === 1 ? 'search.fullTextCountOne' : 'search.fullTextCount',
            { count: number(total), documents: number(fullTextDocuments || 1) })}</small>{indexStatus}
        </>}
      </div>
      {results.map((row, i) => <div key={row.key} className="desk-row" data-ghost={!row.cached || undefined}
        data-state={i >= start ? 'entering' : undefined}
        style={i >= start ? { '--row-index': Math.min(i - start, 5) } as CSSProperties : undefined}
        {...option(event => void activate(row, event), row)}>
        <ResultContent row={row} partial={row.kind === 'text' && row.documentId && progress.partial.includes(row.documentId)
          ? partial.get(row.documentId) : undefined} />
      </div>)}
      {total > results.length && !expanded.has(id) && <div className="desk-show-all" onMouseDown={event => event.preventDefault()} {...option(() => {
        initialCounts.current.set(id, results.length);
        void showAll(id);
      })}>{t('search.showAll', { count: number(total) })}</div>}
    </div>;
  });

  const notebooks = matches.map(p => <div key={p.id} className="desk-row" {...option(async () => {
    if (!reader) {
      const meta = recents.find(doc => doc.id === p.documentId) ?? recents[0];
      if (!meta || !await openRecent(meta)) return;
    }
    onClose();
    showPage(p.id);
  })}><Commonplace aria-hidden="true" /><span className="desk-row-main">{p.title}</span></div>);
  const current = options[active];
  const tab = current?.row && tabFor(current.row);
  useLayoutEffect(() => setCount(options.length), [options.length, setCount]);
  useImperativeHandle(controls, () => ({ run: event => current?.run(event) }));
  return <div key={scope} className="desk-search-body">
    <div className="palette-results scroll-area" role="listbox" id={listId} aria-label={t('palette.results')} data-scope-changed="">
      {results}
      {!!notebooks.length && <div className="desk-group" role="group" aria-label={words[locale].book}>
        <div className="desk-group-head">{words[locale].book}</div>{notebooks}
      </div>}
      {includesText && !!groups.length && !fullText && (!progress.enabled || progress.running) &&
        <div className="desk-group-head">{t('search.group.fullText')}{indexStatus}</div>}
      {status === 'done' && !idle && !groups.length && !notebooks.length && <div className="desk-empty" role="status">
        <p>{t('search.nothingFound', { query: query.trim() })}</p>
        {includesText && (!progress.enabled ? <><p>{t('search.whyOff')}</p>{turnOn}</>
          : left > 0 && <p>{t(left === 1 ? 'search.whyIndexingOne' : 'search.whyIndexing', { count: number(left) })}</p>)}
      </div>}
    </div>
    <Preview row={current?.row} runtime={tab?.runtime} query={query}
      meta={tab?.docMeta ?? recents.find(doc => doc.id === current?.row?.documentId)} />
  </div>;
}
