import './glossary.css';
import { setPagesView, usePagesView } from '../../store/pagesView';
import { Fragment, lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { flushSync } from 'react-dom';
import {
  Bookmark, BookmarkPlus, Check, ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, FileText,
  Pencil, Search, Trash2, X,
} from 'lucide-react';
import { INFER_OUTLINE_ALGORITHM } from '../../core/pdf/inferOutline';
import { resolveAmbience } from '../../store/readerState';
import { groupMatches } from '../../core/pdf/search';
import type { IndexedMatch } from '../../core/pdf/search';
import { formatLocalizedMessage, useI18n } from '../../i18n';
import { isMobileViewport, isNarrowReaderViewport } from '../../platform/runtime';
import { useBookmarkActions, useBookmarkStore } from '../../store/useBookmarkStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { setOutlineMode, useOutlineMode } from '../../store/glossaryView';
import { useOutlineScanProgress } from '../../store/inferredOutline';
import type { OpenDocument } from '../../store/readerState';
import type { BookmarkRecord, OutlineItem } from '../../types';
import { getActiveReader } from '../../utils/readerDom';
import { EmptyBookmarksIllustration, EmptyOutlineIllustration, EmptySearchIllustration, EmptyState } from '../icons/EmptyIllustrations';
import { Thumbnails } from '../viewer/Thumbnails';
import { IconButton } from './controls';
import { IndexTabs, TextSwitcher } from './switchers';
import searchSweep from '../ornaments/art/search-sweep.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { useWaitingArt } from '../useWaitingArt';
import '../ornaments/ornaments.css';
import './LeftSidebar.css';
import { ListMotion, slideRows } from '../../utils/listMotion';
import { usePresence } from '../../utils/presence';
import { useSlidingIndicator } from '../../utils/slidingIndicator';

const GlossaryPanel = lazy(() => import('./GlossaryPanel'));

const FiguresPanel = lazy(() => import('./FiguresPanel'));

export const LeftSidebar = memo(function LeftSidebar({ opened, hidden, resizeHandle }: {
  opened: OpenDocument; hidden?: boolean; resizeHandle?: ReactNode;
}) {
  // Focus mode hides the panel once its exit has played; it stays mounted and keeps its scroll position.
  const presence = usePresence(!hidden);
  const { setLeftTab, goToPage, setPreferences, editInferredOutline } = useReaderActions();
  const inferOutline = useReaderSelector(({ state }) => resolveAmbience(state.preferences).paper.inferOutline);
  const deskGlossary = useReaderSelector(({ state }) => state.preferences.glossary);
  const inferredHidden = inferOutline && Boolean(opened.docMeta.inferredOutline?.hidden);
  const inferred = opened.outline.some(({ source }) => source === 'inferred');
  const detected = opened.docMeta.inferredOutline?.algorithm === INFER_OUTLINE_ALGORITHM && !inferredHidden;
  const leftTab = useReaderSelector(({ state }) => state.leftTab);
  // The content rises when its tab changes; when the panel opens, the panel's own slide is enough.
  const openedOn = useRef<typeof leftTab | undefined>(leftTab);
  if (hidden) openedOn.current = leftTab;
  else if (openedOn.current !== leftTab) openedOn.current = undefined;
  const pagesView = usePagesView(opened.docMeta.id);
  const outlineMode = useOutlineMode(opened.docMeta.id);
  const hasGlossaryTerms = useMemo(() => {
    const removed = new Set(opened.docMeta.glossary?.edits?.removed);
    const items = opened.docMeta.glossary?.items ?? [];
    const desk = deskGlossary ?? [];
    return items.some((item) => !removed.has(item.id)) || desk.some((item) => !removed.has(item.id));
  }, [opened.docMeta.glossary, deskGlossary]);
  const showGlossarySwitcher = hasGlossaryTerms || outlineMode === 'glossary';
  const activeOutlineMode = showGlossarySwitcher ? outlineMode : 'contents';
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const tabs = [
    { id: 'outline', label: t('nav.tabOutline') },
    { id: 'thumbnails', label: t('nav.tabPages') },
    { id: 'bookmarks', label: t('nav.tabBookmarks') },
    { id: 'search', label: t('nav.tabSearch'), icon: <Search aria-hidden="true" />, iconFallback: true },
  ] as const;

  function jumpToPage(page: number, top?: number, pulse = true) {
    // An inferred heading knows its line: land on it rather than at the top of the page.
    goToPage(page, top === undefined ? undefined : { x: 0.08, y: top, width: 0.84, height: 0.02 }, pulse);
    if (isNarrowReaderViewport()) setPreferences({ leftSidebarOpen: false });
  }

  return (
    <aside ref={presence.ref} className="reader-sidebar left-sidebar" id="navigation-sidebar" aria-label={t('nav.aria')} hidden={!presence.mounted} inert={hidden}
      data-away={presence.closing || undefined}
      data-turned={openedOn.current === undefined || undefined}>
      <div className="sidebar-head">
        {/* Phase 20 · R4: the index tabs are the panel's visible title; the heading stays for screen readers. */}
        <h2 className="visually-hidden">{t('nav.title')}</h2>
        <div className="sidebar-title">
          <IconButton className="narrow-panel-close" label={t('nav.close')}
            onClick={() => setPreferences({ leftSidebarOpen: false })}><X /></IconButton>
        </div>
        <IndexTabs name="navigation" ariaLabel={t('nav.title')} tabs={tabs} active={leftTab} setTab={setLeftTab} />
      </div>
      <div className="sidebar-content scroll-area" role="tabpanel" id="navigation-panel"
        aria-labelledby={`navigation-tab-${leftTab}`} key={leftTab}>
        {leftTab === 'outline' && showGlossarySwitcher && <div className="outline-glossary-switcher">
          <TextSwitcher name="outline-view" ariaLabel={t('glossary.switcher')}
            options={[
              { id: 'contents', label: t('glossary.contents') },
              { id: 'glossary', label: t('glossary.tab') },
            ]}
            active={activeOutlineMode}
            setMode={(mode) => setOutlineMode(opened.docMeta.id, mode)} />
        </div>}
        {leftTab === 'outline' && activeOutlineMode === 'glossary' ? (
          <div className="outline-mode-pane" key="glossary">
            <Suspense fallback={null}>
              <GlossaryPanel opened={opened} goToPage={jumpToPage} />
            </Suspense>
          </div>
        ) : leftTab === 'outline' && (showGlossarySwitcher ? (
          <div className="outline-mode-pane" key="contents">
            {!hidden && inferOutline && <OutlineScanStatus key={opened.docMeta.id}
              documentId={opened.docMeta.id} inferred={inferred} detected={detected} />}
            {opened.outline.length > 0
              ? <OutlinePanel items={opened.outline} hidden={hidden} goToPage={jumpToPage}
                  collapsed={collapsed} setCollapsed={setCollapsed} editable={inferred && detected} />
              : <EmptyState illustration={<EmptyOutlineIllustration />}
                  title={t('nav.noOutlineTitle')} body={t('nav.noOutlineBody')} actions={<>
                    {inferredHidden && <button type="button" className="button secondary"
                      onClick={() => editInferredOutline({ hidden: false })}>{t('nav.inferredShow')}</button>}
                    <button type="button" className="button secondary" onClick={() => setLeftTab('thumbnails')}>
                      {t('nav.browsePages')}
                    </button>
                  </>} />}
          </div>
        ) : <>
          {!hidden && inferOutline && <OutlineScanStatus key={opened.docMeta.id}
            documentId={opened.docMeta.id} inferred={inferred} detected={detected} />}
          {opened.outline.length > 0
            ? <OutlinePanel items={opened.outline} hidden={hidden} goToPage={jumpToPage}
                collapsed={collapsed} setCollapsed={setCollapsed} editable={inferred && detected} />
            : <EmptyState illustration={<EmptyOutlineIllustration />}
                title={t('nav.noOutlineTitle')} body={t('nav.noOutlineBody')} actions={<>
                  {inferredHidden && <button type="button" className="button secondary"
                    onClick={() => editInferredOutline({ hidden: false })}>{t('nav.inferredShow')}</button>}
                  <button type="button" className="button secondary" onClick={() => setLeftTab('thumbnails')}>
                    {t('nav.browsePages')}
                  </button>
                </>} />}
        </>)}
        {leftTab === 'thumbnails' && <>
          <div className="outline-glossary-switcher">
            <TextSwitcher name="pages-view" ariaLabel={t('pages.switcher')}
              options={[{ id: 'pages', label: t('nav.tabPages') }, { id: 'figures', label: t('figures.tab') }]}
              active={pagesView.mode} setMode={mode => setPagesView(opened.docMeta.id, { mode })} />
          </div>
          {pagesView.mode === 'figures'
            ? <Suspense fallback={null}><FiguresPanel opened={opened} goToPage={goToPage} /></Suspense>
            : <ThumbnailsPanel key={opened.instance} opened={opened} goToPage={(page) => jumpToPage(page, undefined, false)} />}
        </>}
        {leftTab === 'bookmarks' && <BookmarksPanel opened={opened} goToPage={jumpToPage} />}
        {leftTab === 'search' && <SearchPanel hidden={hidden} />}
      </div>
      {resizeHandle}
    </aside>
  );
});

function OutlineScanStatus({ documentId, inferred, detected }: { documentId: string; inferred: boolean; detected: boolean }) {
  const { t } = useI18n();
  const { editInferredOutline } = useReaderActions();
  const scan = useOutlineScanProgress();
  const current = scan?.documentId === documentId ? scan : null;
  const wasScanning = useRef(false);
  useEffect(() => {
    if (current) wasScanning.current = true;
  }, [current]);
  return <>
    <span className="visually-hidden" role="status">
      {current ? t('nav.inferredScanStarted') : detected && wasScanning.current ? t('nav.inferredScanComplete') : ''}
    </span>
    {(current || inferred) && <div className="outline-hint">
      <span>{current ? t('nav.inferredScanning', { done: current.done, total: current.total }) : t('nav.inferredHint')}</span>
      <button type="button" className="text-button" aria-label={t('nav.inferredHideAria')}
        onClick={() => editInferredOutline({ hidden: true })}>{t('nav.inferredHide')}</button>
    </div>}
  </>;
}

function ThumbnailsPanel({ opened, goToPage }: { opened: OpenDocument; goToPage: (page: number) => void }) {
  const { currentPage, rotation } = useReaderSelector(({ state }) => ({
    currentPage: state.currentPage, rotation: state.preferences.rotation,
  }), shallowEqual);
  return <Thumbnails opened={opened} currentPage={currentPage} rotation={rotation} goToPage={goToPage} />;
}

function BookmarksPanel({ opened, goToPage }: { opened: OpenDocument; goToPage: (page: number) => void }) {
  const currentPage = useReaderSelector(({ state }) => state.currentPage);
  const { t } = useI18n();
  const { bookmarks, error } = useBookmarkStore();
  const actions = useBookmarkActions();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const panel = useRef<HTMLDivElement>(null);

  const pageBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);
  const bookmarkButton = (
    <button type="button" className="button secondary bookmarks-add-btn"
      onClick={() => void actions.togglePage(
        opened.docMeta.id, currentPage, t('bookmarks.defaultTitle', { page: currentPage }),
      )}>
      <BookmarkPlus aria-hidden="true" />
      {pageBookmarked ? t('topbar.removeBookmark') : t('bookmarks.addCurrent', { page: currentPage })}
    </button>
  );

  function startEdit(record: BookmarkRecord) {
    setEditingId(record.id);
    setDraft(record.title);
  }

  async function commitEdit(record: BookmarkRecord) {
    setEditingId(null);
    if (draft.trim() && draft.trim() !== record.title) {
      await actions.rename(record, draft);
    }
  }

  return (
    <div ref={panel} className="bookmarks-panel">
      <ListMotion root={panel} order={bookmarks.map(({ id }) => id)} view={opened.docMeta.id} />
      {bookmarks.length > 0 && <div className="bookmarks-toolbar">{bookmarkButton}</div>}
      {error && <p className="panel-copy" role="alert">{formatLocalizedMessage(t, error)}</p>}
      {!bookmarks.length ? (
        <EmptyState illustration={<EmptyBookmarksIllustration />}
          title={t('bookmarks.emptyTitle')} body={t('bookmarks.emptyBody')} actions={bookmarkButton} />
      ) : (
        <ul className="outline-tree bookmarks-list">
          {bookmarks.map((item) => {
            const current = currentPage === item.pageNumber;
            const editing = editingId === item.id;
            return (
              <li key={item.id} data-row={item.id}>
                <div className="outline-row bookmark-row" data-current={current}>
                  <Bookmark className="outline-leaf" aria-hidden="true" />
                  {editing ? (
                    <form
                      className="bookmark-edit-form"
                      onSubmit={(event) => { event.preventDefault(); void commitEdit(item); }}
                    >
                      <input
                        type="text"
                        value={draft}
                        aria-label={t('bookmarks.rename')}
                        autoFocus
                        onChange={(event) => setDraft(event.target.value)}
                        onBlur={() => void commitEdit(item)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') setEditingId(null);
                        }}
                      />
                      <IconButton label={t('app.save')} type="submit"><Check /></IconButton>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="outline-link"
                        aria-current={current ? 'page' : undefined}
                        data-tip={item.title}
                        onClick={() => goToPage(item.pageNumber)}
                        onDoubleClick={() => startEdit(item)}
                      >
                        <span className="outline-label">{item.title}</span>
                        <span className="outline-page">{item.pageNumber}</span>
                      </button>
                      <IconButton label={t('bookmarks.rename')} onClick={() => startEdit(item)}><Pencil /></IconButton>
                      <IconButton label={t('bookmarks.delete')} onClick={() => void actions.remove(item)}><Trash2 /></IconButton>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function indexOutline(items: OutlineItem[], ancestors: string[] = []): { item: OutlineItem; ancestors: string[] }[] {
  return items.flatMap((item) => [{ item, ancestors }, ...indexOutline(item.items, [...ancestors, item.id])]);
}

function filterOutline(items: OutlineItem[], query: string): OutlineItem[] {
  return items.flatMap((item) => {
    const children = filterOutline(item.items, query);
    return children.length || item.title.toLocaleLowerCase().includes(query) ? [{ ...item, items: children }] : [];
  });
}

/**
 * Marks the current heading, behind the rows. It slides within a chapter or to a row close by, both in view; elsewhere it
 * fades in, because a marker flying across the list explains nothing. `rows` and `closed` place it again when they change.
 */
const OutlineMarker = memo(function OutlineMarker({ current, chapter }: {
  current?: string; chapter?: string; rows: OutlineItem[]; closed: Set<string>;
}) {
  const from = useRef(chapter);
  const tree = useRef<HTMLElement>(null);
  const marker = useSlidingIndicator(tree, '.outline-row[data-current="true"]', current, 2, (last, next) => {
    const root = tree.current!;
    const view = root.closest('.scroll-area')?.getBoundingClientRect();
    const top = root.getBoundingClientRect().top;
    const near = from.current === chapter || Math.abs(next.y - last.y) < 3 * next.height;
    return near && [last, next].every(({ y, height }) => !view || (top + y + height > view.top && top + y < view.bottom));
  });
  useLayoutEffect(() => { from.current = chapter; });
  return <span className="sliding-indicator outline-marker" aria-hidden="true" ref={(node) => {
    // The list's own ref is set only after this has measured for the first time.
    marker.current = node;
    tree.current = node && node.parentElement;
  }} />;
});

function OutlinePanel({ items, hidden: sidebarHidden, goToPage, collapsed, setCollapsed, editable }: {
  items: OutlineItem[]; hidden?: boolean; goToPage: (page: number, top?: number) => void;
  collapsed: Set<string>; setCollapsed: Dispatch<SetStateAction<Set<string>>>;
  editable: boolean;
}) {
  const { t } = useI18n();
  const { currentPage, navigationSequence, hidden } = useReaderSelector(({ state }) => ({
    currentPage: state.currentPage, navigationSequence: state.navigation.sequence, hidden: sidebarHidden || state.deskOpen,
  }), shallowEqual);
  const [filter, setFilter] = useState('');
  const filterInput = useRef<HTMLInputElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const lastNavigation = useRef(navigationSequence);
  const openingChapter = useRef<string | undefined>(undefined);
  const foldedByHand = useRef(false);
  const entries = useMemo(() => indexOutline(items), [items]);
  const parents = useMemo(() => entries.filter(({ item }) => item.items.length).map(({ item }) => item.id), [entries]);
  const active = entries.findLast(({ item }) => item.pageNumber !== null && item.pageNumber <= currentPage);
  const query = filter.trim().toLocaleLowerCase();
  const visibleItems = useMemo(() => query ? filterOutline(items, query) : items, [items, query]);
  const allExpanded = collapsed.size === 0;

  useEffect(() => {
    if (hidden || !active?.ancestors.length) return;
    setCollapsed((previous) => active.ancestors.some((id) => previous.has(id))
      ? new Set([...previous].filter((id) => !active.ancestors.includes(id)))
      : previous);
  }, [active, currentPage, hidden, setCollapsed]);

  useEffect(() => {
    if (navigationSequence !== lastNavigation.current) {
      lastNavigation.current = navigationSequence;
      openingChapter.current = active?.ancestors.some((id) => collapsed.has(id)) ? active.item.id : undefined;
    }
    const byHand = foldedByHand.current;
    foldedByHand.current = false;
    if (hidden) return;
    const scrollToCurrent = () => {
      tree.current?.querySelector('.outline-row[data-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
    };
    if (openingChapter.current && openingChapter.current === active?.item.id
      && !active.ancestors.some((id) => collapsed.has(id))) {
      // Reveal a chapter opened by an explicit jump as soon as its row appears.
      openingChapter.current = undefined;
      scrollToCurrent();
      return;
    }
    // Someone looking through the outline keeps their place in it.
    if (byHand) return;
    const timer = window.setTimeout(scrollToCurrent, 180);
    return () => window.clearTimeout(timer);
  }, [active, currentPage, hidden, navigationSequence, collapsed, visibleItems]);

  function toggle(id: string) {
    foldedByHand.current = true;
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return <>
    <div className="outline-toolbar">
      <div className="search-field">
        <Search aria-hidden="true" />
        <input ref={filterInput} type="search" aria-label={t('nav.filterOutline')} placeholder={t('nav.filterOutlinePlaceholder')}
          value={filter} onChange={(event) => setFilter(event.target.value)} />
        {filter && <IconButton label={t('nav.clearOutlineFilter')} onClick={() => {
          setFilter('');
          filterInput.current?.focus();
        }}><X /></IconButton>}
      </div>
      {parents.length > 0 && <IconButton label={t(allExpanded ? 'nav.collapseAll' : 'nav.expandAll')}
        disabled={Boolean(query)} onClick={() => setCollapsed(new Set(allExpanded ? parents : []))}>
        {allExpanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
      </IconButton>}
    </div>
    <div ref={tree} className="outline-panel indicator-track">
      {visibleItems.length > 0 ? <OutlineTree items={visibleItems} currentId={active?.item.id}
        ancestors={active?.ancestors} goToPage={goToPage} collapsed={collapsed} toggle={toggle} filtering={Boolean(query)}
        editable={editable} />
        : <p className="panel-copy outline-no-matches" role="status">{t('nav.noOutlineMatches')}</p>}
      <OutlineMarker current={active?.item.id} chapter={active?.ancestors[0] ?? active?.item.id}
        rows={visibleItems} closed={collapsed} />
    </div>
  </>;
}

function OutlineTree({ items, currentId, ancestors, goToPage, collapsed, toggle, filtering, editable }: {
  items: OutlineItem[]; currentId?: string; ancestors?: string[]; goToPage: (page: number, top?: number) => void;
  collapsed: Set<string>; toggle: (id: string) => void;
  filtering: boolean;
  /** Inferred headings can be renamed and removed. */
  editable?: boolean;
}) {
  const { t } = useI18n();
  const { editInferredOutline } = useReaderActions();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const commit = (item: OutlineItem) => {
    setEditingId(null);
    if (draft.trim() && draft.trim() !== item.title) editInferredOutline({ rename: { id: item.id, title: draft } });
  };
  return <ul className="outline-tree">
    {items.map((item) => {
      const expanded = filtering || !collapsed.has(item.id);
      const hasChildren = item.items.length > 0;
      const emphasized = currentId === item.id;
      return <li key={item.id}>
        <div className="outline-row" data-current={emphasized} data-ancestor={ancestors?.includes(item.id) || undefined}
          data-editable={editable || undefined}>
          {hasChildren
            ? <IconButton label={t(expanded ? 'nav.collapse' : 'nav.expand', { title: item.title })}
                aria-expanded={expanded} disabled={filtering}
                onClick={(event) => slideRows(event.currentTarget.closest('li')!, () => flushSync(() => toggle(item.id)))}><ChevronDown /></IconButton>
            : <FileText className="outline-leaf" aria-hidden="true" />}
          {editingId === item.id
            ? <form className="bookmark-edit-form" onSubmit={(event) => { event.preventDefault(); commit(item); }}>
                <input type="text" value={draft} aria-label={t('nav.inferredRename', { title: item.title })} autoFocus
                  onChange={(event) => setDraft(event.target.value)} onBlur={() => commit(item)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    setEditingId(null);
                  }} />
                <IconButton label={t('app.save')} type="submit"><Check /></IconButton>
              </form>
            : item.pageNumber === null
            ? <span className="outline-label muted" data-tip={item.title}>{item.title}</span>
            : <button type="button" className="outline-link" aria-current={emphasized ? 'page' : undefined}
                data-tip={item.title} onClick={() => goToPage(item.pageNumber!, item.top)}>
                <span className="outline-label">{item.title}</span>
                <span className="outline-leader" aria-hidden="true" /><span className="outline-page">{item.pageNumber}</span>
              </button>}
          {editable && editingId !== item.id && <>
            <IconButton label={t('nav.inferredRename', { title: item.title })} onClick={() => {
              setEditingId(item.id);
              setDraft(item.title);
            }}><Pencil /></IconButton>
            <IconButton label={t('nav.inferredRemove', { title: item.title })} onClick={() => editInferredOutline({ remove: item.id })}><Trash2 /></IconButton>
          </>}
        </div>
        {hasChildren && expanded && <OutlineTree items={item.items} currentId={currentId} ancestors={ancestors}
          goToPage={goToPage} collapsed={collapsed} toggle={toggle} filtering={filtering} editable={editable} />}
      </li>;
    })}
  </ul>;
}

function SearchPanel({ hidden: sidebarHidden }: { hidden?: boolean }) {
  const { changeQuery, submitSearch, moveMatch, selectMatch, setPreferences } = useReaderActions();
  const { t } = useI18n();
  const { searchQuery, searchMatches, activeMatchIndex, isSearching, searchError, hidden } = useReaderSelector(({ state }) => {
    const { searchQuery, searchMatches, activeMatchIndex, isSearching, searchError, deskOpen } = state;
    return { searchQuery, searchMatches, activeMatchIndex, isSearching, searchError, hidden: sidebarHidden || deskOpen };
  }, shallowEqual);
  const sweep = useWaitingArt(!hidden && isSearching && !searchMatches.length, searchQuery);
  const grouped = useMemo(() => groupMatches(searchMatches), [searchMatches]);
  const indices = useMemo(() => new Map(searchMatches.map(({ id }, index) => [id, index])), [searchMatches]);
  const panel = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const noMatches = !isSearching && !searchError && !searchMatches.length && Boolean(searchQuery.trim());
  function clearSearch() {
    changeQuery('');
    searchInput.current?.focus();
  }
  useLayoutEffect(() => {
    if (!hidden && !sweep && activeMatchIndex >= 0) {
      panel.current?.querySelector('button[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [activeMatchIndex, hidden, sweep]);
  return <div className="search-panel" ref={panel}>
    <form className="search-field" role="search" onSubmit={(event) => { event.preventDefault(); submitSearch(); }}>
      <Search aria-hidden="true" />
      <input id="reader-search-query" ref={searchInput} type="search" value={searchQuery} placeholder={t('nav.searchPlaceholder')}
        aria-label={t('nav.searchAria')} autoComplete="off" onChange={(event) => changeQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && event.shiftKey) {
            event.preventDefault();
            moveMatch(-1);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.currentTarget.blur();
            getActiveReader()?.focus({ preventScroll: true });
          }
        }} />
      {searchQuery && !noMatches && <IconButton label={t('nav.clearSearch')} onClick={clearSearch}><X /></IconButton>}
    </form>
    <div className="search-toolbar">
      <span aria-live="polite">
        {isSearching ? t('nav.searching') : searchMatches.length ? (
          activeMatchIndex < 0
            ? t(searchMatches.length === 1 ? 'nav.matchSingle' : 'nav.matchPlural', { count: searchMatches.length })
            : t('nav.matchOf', { current: activeMatchIndex + 1, total: searchMatches.length })
        ) : searchQuery.trim() && !searchError ? t('nav.zeroMatches') : t('nav.findInDoc')}
      </span>
      <div>
        <IconButton label={t('nav.prevMatch')} shortcutHint="Shift+Enter" disabled={!searchMatches.length}
          onClick={() => moveMatch(-1)}><ChevronUp /></IconButton>
        <IconButton label={t('nav.nextMatch')} disabled={!searchMatches.length} onClick={() => moveMatch(1)}><ChevronDown /></IconButton>
      </div>
    </div>
    {sweep ? <Ornament svg={searchSweep} name="search-sweep" className="search-wait" /> : <>
      {searchError && <p className="panel-copy" role="alert">{formatLocalizedMessage(t, searchError)}</p>}
      {noMatches ? <EmptyState illustration={<EmptySearchIllustration />}
        title={t('nav.noMatchesTitle')} body={t('nav.noMatches')}
        actions={<button type="button" className="button secondary" onClick={clearSearch}>{t('nav.clearSearch')}</button>} />
        : !isSearching && !searchError && !searchMatches.length && <p className="panel-copy">{t('nav.searchPrompt')}</p>}
      {Array.from(grouped, ([page, matches]) => <Fragment key={page}>
        <h3 className="search-page-label sidebar-section-label">{t('nav.pageLabel', { page })}</h3>
        <ul className="search-results">
          {matches.map((match) => {
            const index = indices.get(match.id)!;
            return <li key={match.id}>
              <button type="button" aria-current={index === activeMatchIndex ? 'true' : undefined}
                onClick={() => {
                  selectMatch(index);
                  if (isMobileViewport()) setPreferences({ leftSidebarOpen: false });
                }}><Snippet match={match} /></button>
            </li>;
          })}
        </ul>
      </Fragment>)}
    </>}
  </div>;
}

function Snippet({ match }: { match: IndexedMatch }) {
  return <>{match.snippet.slice(0, match.snippetStart)}
    <mark>{match.snippet.slice(match.snippetStart, match.snippetEnd)}</mark>
    {match.snippet.slice(match.snippetEnd)}</>;
}

export default LeftSidebar;
