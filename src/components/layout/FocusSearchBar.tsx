import { useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { formatLocalizedMessage, useI18n } from '../../i18n';
import { useReaderStore } from '../../store/useReaderStore';
import { IconButton } from './controls';

export function FocusSearchBar({ onClose }: { onClose: () => void }) {
  const { state, changeQuery, submitSearch, moveMatch } = useReaderStore();
  const { t } = useI18n();
  const { searchQuery, searchMatches, activeMatchIndex, isSearching, searchError } = state;
  const input = useRef<HTMLInputElement>(null);
  const total = searchMatches.length;
  const status = searchError ? formatLocalizedMessage(t, searchError)
    : isSearching ? t('nav.searching')
    : activeMatchIndex >= 0 ? t('nav.matchOf', { current: activeMatchIndex + 1, total })
    : total ? t(total === 1 ? 'nav.matchSingle' : 'nav.matchPlural', { count: total })
    : searchQuery.trim() ? t('nav.zeroMatches') : '';

  return <form className="focus-search-bar" role="search" aria-label={t('nav.findInDoc')}
    onSubmit={(event) => { event.preventDefault(); submitSearch(); }}>
    <div className="search-field">
      <Search aria-hidden="true" />
      <input id="focus-search-query" ref={input} type="search" value={searchQuery} autoComplete="off"
        placeholder={t('nav.searchPlaceholder')} aria-label={t('nav.searchAria')}
        onChange={(event) => changeQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.key !== 'Enter') return;
          event.preventDefault();
          if (event.shiftKey) moveMatch(-1);
          else submitSearch();
        }} />
      {searchQuery && <IconButton label={t('nav.clearSearch')} onClick={() => {
        changeQuery('');
        input.current?.focus({ preventScroll: true });
      }}><X /></IconButton>}
    </div>
    <span className="focus-search-status" role="status">{status}</span>
    <div className="focus-search-actions">
      <IconButton label={t('nav.prevMatch')} shortcutHint="Shift+Enter" aria-keyshortcuts="Shift+Enter" disabled={!total}
        onClick={() => moveMatch(-1)}><ChevronUp /></IconButton>
      <IconButton label={t('nav.nextMatch')} shortcutHint="Enter" aria-keyshortcuts="Enter" disabled={!total}
        onClick={() => moveMatch(1)}><ChevronDown /></IconButton>
      <IconButton label={t('nav.closeSearch')} shortcutHint="Esc" aria-keyshortcuts="Escape"
        onClick={onClose}><X /></IconButton>
    </div>
  </form>;
}
