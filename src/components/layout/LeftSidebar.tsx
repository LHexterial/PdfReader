import { Fragment, useMemo, useState } from 'react';
import {
  Bookmark, BookmarkPlus, Check, ChevronDown, ChevronRight, ChevronUp, FileText,
  Grid2X2, ListTree, Pencil, Search, Trash2, X,
} from 'lucide-react';
import { groupMatches } from '../../core/pdf/search';
import type { IndexedMatch } from '../../core/pdf/search';
import { useI18n } from '../../i18n';
import { useBookmarkActions, useBookmarkStore } from '../../store/useBookmarkStore';
import { useReaderStore } from '../../store/useReaderStore';
import type { OpenDocument } from '../../store/readerState';
import type { BookmarkRecord, OutlineItem } from '../../types';
import { Thumbnails } from '../viewer/Thumbnails';
import { IconButton, SegmentedTabs } from './controls';

export function LeftSidebar({ opened }: { opened: OpenDocument }) {
  const { state, setLeftTab, goToPage, setPreferences } = useReaderStore();
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const tabs = [
    { id: 'outline', label: t('nav.tabOutline'), icon: <ListTree /> },
    { id: 'thumbnails', label: t('nav.tabPages'), icon: <Grid2X2 /> },
    { id: 'bookmarks', label: t('nav.tabBookmarks'), icon: <Bookmark /> },
    { id: 'search', label: t('nav.tabSearch'), icon: <Search /> },
  ] as const;

  return (
    <aside className="reader-sidebar left-sidebar" id="navigation-sidebar" aria-label={t('nav.aria')}>
      <div className="sidebar-head">
        <div className="sidebar-title"><h2>{t('nav.title')}</h2>
          <IconButton className="narrow-panel-close" label={t('nav.close')}
            onClick={() => setPreferences({ leftSidebarOpen: false })}><X /></IconButton>
        </div>
        <SegmentedTabs name="navigation" ariaLabel={t('nav.title')} tabs={tabs} active={state.leftTab} setTab={setLeftTab} />
      </div>
      <div className="sidebar-content" role="tabpanel" id="navigation-panel"
        aria-labelledby={`navigation-tab-${state.leftTab}`} key={state.leftTab}>
        {state.leftTab === 'outline' && (opened.outline.length > 0
          ? <OutlineTree items={opened.outline} current={state.currentPage} goToPage={goToPage}
              collapsed={collapsed} toggle={(id) => setCollapsed((previous) => {
                const next = new Set(previous);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })} />
          : <div className="panel-empty">
              <span className="panel-icon"><Bookmark /></span>
              <h3>{t('nav.noOutlineTitle')}</h3>
              <p>{t('nav.noOutlineBody')}</p>
              <button type="button" className="text-button" onClick={() => setLeftTab('thumbnails')}>{t('nav.browsePages')} <ChevronRight /></button>
            </div>)}
        {state.leftTab === 'thumbnails' && <Thumbnails key={opened.instance} opened={opened}
          currentPage={state.currentPage} rotation={state.preferences.rotation} goToPage={goToPage} />}
        {state.leftTab === 'bookmarks' && <BookmarksPanel opened={opened} />}
        {state.leftTab === 'search' && <SearchPanel />}
      </div>
    </aside>
  );
}

function BookmarksPanel({ opened }: { opened: OpenDocument }) {
  const { state, goToPage } = useReaderStore();
  const { t } = useI18n();
  const { bookmarks, error } = useBookmarkStore();
  const actions = useBookmarkActions();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const pageBookmarked = bookmarks.some((b) => b.pageNumber === state.currentPage);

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
    <div className="bookmarks-panel">
      <div className="bookmarks-toolbar">
        <button
          type="button"
          className="button secondary bookmarks-add-btn"
          onClick={() => void actions.togglePage(
            opened.docMeta.id,
            state.currentPage,
            t('bookmarks.defaultTitle', { page: state.currentPage }),
          )}
        >
          <BookmarkPlus />
          {pageBookmarked ? t('topbar.removeBookmark') : t('bookmarks.addCurrent', { page: state.currentPage })}
        </button>
      </div>
      {error && <p className="panel-copy" role="alert">{error}</p>}
      {!bookmarks.length ? (
        <div className="panel-empty">
          <span className="panel-icon"><Bookmark /></span>
          <h3>{t('bookmarks.emptyTitle')}</h3>
          <p>{t('bookmarks.emptyBody')}</p>
        </div>
      ) : (
        <ul className="outline-tree bookmarks-list">
          {bookmarks.map((item) => {
            const current = state.currentPage === item.pageNumber;
            const editing = editingId === item.id;
            return (
              <li key={item.id}>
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
                        title={item.title}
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

function OutlineTree({ items, current, goToPage, collapsed, toggle }: {
  items: OutlineItem[]; current: number; goToPage: (page: number) => void;
  collapsed: Set<string>; toggle: (id: string) => void;
}) {
  const { t } = useI18n();
  return <ul className="outline-tree">
    {items.map((item) => {
      const expanded = !collapsed.has(item.id);
      const hasChildren = item.items.length > 0;
      const emphasized = current === item.pageNumber;
      return <li key={item.id}>
        <div className="outline-row" data-current={emphasized}>
          {hasChildren
            ? <IconButton label={t(expanded ? 'nav.collapse' : 'nav.expand', { title: item.title })}
                aria-expanded={expanded} onClick={() => toggle(item.id)}>{expanded ? <ChevronDown /> : <ChevronRight />}</IconButton>
            : <FileText className="outline-leaf" aria-hidden="true" />}
          {item.pageNumber === null
            ? <span className="outline-label muted" title={item.title}>{item.title}</span>
            : <button type="button" className="outline-link" aria-current={emphasized ? 'page' : undefined}
                title={item.title} onClick={() => goToPage(item.pageNumber!)}>
                <span className="outline-label">{item.title}</span><span className="outline-page">{item.pageNumber}</span>
              </button>}
        </div>
        {hasChildren && expanded && <OutlineTree items={item.items} current={current} goToPage={goToPage}
          collapsed={collapsed} toggle={toggle} />}
      </li>;
    })}
  </ul>;
}

function SearchPanel() {
  const { state, changeQuery, submitSearch, moveMatch, selectMatch } = useReaderStore();
  const { t } = useI18n();
  const { searchQuery, searchMatches, activeMatchIndex, isSearching, searchError } = state;
  const grouped = useMemo(() => groupMatches(searchMatches), [searchMatches]);
  const indices = useMemo(() => new Map(searchMatches.map(({ id }, index) => [id, index])), [searchMatches]);
  return <div className="search-panel">
    <form className="search-field" role="search" onSubmit={(event) => { event.preventDefault(); submitSearch(); }}>
      <Search aria-hidden="true" />
      <input id="reader-search-query" type="search" value={searchQuery} placeholder={t('nav.searchPlaceholder')}
        aria-label={t('nav.searchAria')} autoComplete="off" onChange={(event) => changeQuery(event.target.value)} />
      {searchQuery && <IconButton label={t('nav.clearSearch')} onClick={() => {
        changeQuery('');
        document.getElementById('reader-search-query')?.focus();
      }}><X /></IconButton>}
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
        <IconButton label={t('nav.prevMatch')} disabled={!searchMatches.length} onClick={() => moveMatch(-1)}><ChevronUp /></IconButton>
        <IconButton label={t('nav.nextMatch')} disabled={!searchMatches.length} onClick={() => moveMatch(1)}><ChevronDown /></IconButton>
      </div>
    </div>
    {searchError && <p className="panel-copy" role="alert">{searchError}</p>}
    {!isSearching && !searchError && !searchMatches.length && <p className="panel-copy">
      {searchQuery.trim() ? t('nav.noMatches') : t('nav.searchPrompt')}
    </p>}
    {Array.from(grouped, ([page, matches]) => <Fragment key={page}>
      <h3 className="search-page-label">{t('nav.pageLabel', { page })}</h3>
      <ul className="search-results">
        {matches.map((match) => {
          const index = indices.get(match.id)!;
          return <li key={match.id}>
            <button type="button" aria-current={index === activeMatchIndex ? 'true' : undefined}
              onClick={() => selectMatch(index)}><Snippet match={match} /></button>
          </li>;
        })}
      </ul>
    </Fragment>)}
  </div>;
}

function Snippet({ match }: { match: IndexedMatch }) {
  return <>{match.snippet.slice(0, match.snippetStart)}
    <mark>{match.snippet.slice(match.snippetStart, match.snippetEnd)}</mark>
    {match.snippet.slice(match.snippetEnd)}</>;
}
