import { Fragment, useMemo, useState } from 'react';
import {
  Bookmark, ChevronDown, ChevronRight, ChevronUp, FileText, Grid2X2, ListTree, Search, X,
} from 'lucide-react';
import { groupMatches } from '../../core/pdf/search';
import type { IndexedMatch } from '../../core/pdf/search';
import { useReaderStore } from '../../store/useReaderStore';
import type { OpenDocument } from '../../store/readerState';
import type { OutlineItem } from '../../types';
import { Thumbnails } from '../viewer/Thumbnails';
import { IconButton, SegmentedTabs } from './controls';

const tabs = [
  { id: 'outline', label: 'Outline', icon: <ListTree /> },
  { id: 'thumbnails', label: 'Pages', icon: <Grid2X2 /> },
  { id: 'search', label: 'Search', icon: <Search /> },
] as const;

export function LeftSidebar({ opened }: { opened: OpenDocument }) {
  const { state, setLeftTab, goToPage, setPreferences } = useReaderStore();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  return (
    <aside className="reader-sidebar left-sidebar" id="navigation-sidebar" aria-label="Document navigation">
      <div className="sidebar-head">
        <div className="sidebar-title"><h2>Navigation</h2>
          <IconButton className="narrow-panel-close" label="Close navigation"
            onClick={() => setPreferences({ leftSidebarOpen: false })}><X /></IconButton>
        </div>
        <SegmentedTabs name="navigation" tabs={tabs} active={state.leftTab} setTab={setLeftTab} />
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
              <h3>No bookmarks</h3>
              <p>This PDF has no table of contents.</p>
              <button type="button" className="text-button" onClick={() => setLeftTab('thumbnails')}>Browse pages <ChevronRight /></button>
            </div>)}
        {state.leftTab === 'thumbnails' && <Thumbnails key={opened.instance} opened={opened}
          currentPage={state.currentPage} rotation={state.preferences.rotation} goToPage={goToPage} />}
        {state.leftTab === 'search' && <SearchPanel />}
      </div>
    </aside>
  );
}

function OutlineTree({ items, current, goToPage, collapsed, toggle }: {
  items: OutlineItem[]; current: number; goToPage: (page: number) => void;
  collapsed: Set<string>; toggle: (id: string) => void;
}) {
  return <ul className="outline-tree">
    {items.map((item) => {
      const expanded = !collapsed.has(item.id);
      const hasChildren = item.items.length > 0;
      const emphasized = current === item.pageNumber;
      return <li key={item.id}>
        <div className="outline-row" data-current={emphasized}>
          {hasChildren
            ? <IconButton label={`${expanded ? 'Collapse' : 'Expand'} ${item.title}`}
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
  const { searchQuery, searchMatches, activeMatchIndex, isSearching, searchError } = state;
  const grouped = useMemo(() => groupMatches(searchMatches), [searchMatches]);
  const indices = useMemo(() => new Map(searchMatches.map(({ id }, index) => [id, index])), [searchMatches]);
  return <div className="search-panel">
    <form className="search-field" role="search" onSubmit={(event) => { event.preventDefault(); submitSearch(); }}>
      <Search aria-hidden="true" />
      <input id="reader-search-query" type="search" value={searchQuery} placeholder="Search this PDF…"
        aria-label="Search this PDF" autoComplete="off" onChange={(event) => changeQuery(event.target.value)} />
      {searchQuery && <IconButton label="Clear search" onClick={() => {
        changeQuery('');
        document.getElementById('reader-search-query')?.focus();
      }}><X /></IconButton>}
    </form>
    <div className="search-toolbar">
      <span aria-live="polite">
        {isSearching ? 'Searching…' : searchMatches.length ? (
          activeMatchIndex < 0
            ? `${searchMatches.length} ${searchMatches.length === 1 ? 'match' : 'matches'}`
            : `${activeMatchIndex + 1} of ${searchMatches.length} matches`
        ) : searchQuery.trim() && !searchError ? '0 matches' : 'Find in document'}
      </span>
      <div>
        <IconButton label="Previous match" disabled={!searchMatches.length} onClick={() => moveMatch(-1)}><ChevronUp /></IconButton>
        <IconButton label="Next match" disabled={!searchMatches.length} onClick={() => moveMatch(1)}><ChevronDown /></IconButton>
      </div>
    </div>
    {searchError && <p className="panel-copy" role="alert">{searchError}</p>}
    {!isSearching && !searchError && !searchMatches.length && <p className="panel-copy">
      {searchQuery.trim() ? 'No text matches. Try another word or phrase.' : 'Search for a word or phrase across all pages.'}
    </p>}
    {Array.from(grouped, ([page, matches]) => <Fragment key={page}>
      <h3 className="search-page-label">Page {page}</h3>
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
