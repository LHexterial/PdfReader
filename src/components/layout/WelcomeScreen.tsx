import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, Check, DatabaseBackup, FolderOpen, Search, X } from 'lucide-react';
import { resolveVocabulary } from '../../core/vocab/vocabularyPreferences';
import { MAX_CACHED_PDF_SIZE } from '../../core/storage/db';
import { isMobileViewport, subscribeRuntimeViewport } from '../../platform/runtime';
import { translate, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import type { PdfDocumentMeta, ResolvedLocale } from '../../types';
import { noteOpened, openLibrary, useLibraryRoute } from '../../store/libraryView';
import { dropPendingRemoval, requestRemoval, useHiddenIds } from '../../store/pendingRemoval';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useReaderStore } from '../../store/useReaderStore';
import { MiddleEllipsisText } from './MiddleEllipsisText';
import { platformShortcut } from '../../utils/platformKeys';
import { isEditable } from '../../utils/shortcuts';
import { IconButton } from './controls';
import { useShellCommands } from './shellActions';
import { getFirstSteps, subscribeFirstSteps } from './firstStepsState';

/* Phase 18 ornaments load with their own chunk and motif tiles; the wrappers below reserve their space. */
const welcomeOrnaments = () => import('../ornaments/WelcomeOrnaments');
const WelcomeEndpaper = lazy(() => welcomeOrnaments().then(({ WelcomeEndpaper }) => ({ default: WelcomeEndpaper })));
const WelcomePageMark = lazy(() => welcomeOrnaments().then(({ WelcomePageMark }) => ({ default: WelcomePageMark })));
const WelcomeRule = lazy(() => welcomeOrnaments().then(({ WelcomeRule }) => ({ default: WelcomeRule })));
const WelcomeEmptyArt = lazy(() => welcomeOrnaments().then(({ WelcomeEmptyArt }) => ({ default: WelcomeEmptyArt })));
export const DropZoneArt = lazy(() => import('../ornaments/DropZoneArt'));
const LibraryView = lazy(() => import('../library/LibraryView'));
/* First steps load only for readers who haven't finished them; the wrapper reserves their height. */
const FirstSteps = lazy(() => import('./FirstSteps'));

/** Hours [from, to) for each greeting (§2.5.1); night wraps past midnight. */
export function greetingKey(hour: number): MessageKey {
  if (hour >= 5 && hour < 12) return 'welcome.greeting.morning';
  if (hour >= 12 && hour < 18) return 'welcome.greeting.afternoon';
  if (hour >= 18 && hour < 23) return 'welcome.greeting.evening';
  return 'welcome.greeting.night';
}

/** Relative under 7 days, absolute after (details §4.6). */
export function lastOpenedLabel(lastOpenedAt: number, now: number, locale: ResolvedLocale) {
  if (!Number.isFinite(lastOpenedAt)) return;
  const minutes = Math.max(0, Math.floor((now - lastOpenedAt) / 60_000));
  if (minutes < 1) return translate(locale, 'welcome.justNow');
  if (minutes >= 7 * 1440) {
    try {
      return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(lastOpenedAt);
    } catch {
      return new Date(lastOpenedAt).toLocaleDateString();
    }
  }
  const unit = minutes < 60 ? 'minute' : minutes < 1440 ? 'hour' : 'day';
  const count = Math.floor(minutes / (unit === 'minute' ? 1 : unit === 'hour' ? 60 : 1440));
  try {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' }).format(-count, unit);
  } catch {
    const label = translate(locale, `welcome.relative.${unit}.${count === 1 ? 'one' : 'many'}`);
    return translate(locale, 'welcome.relativeAgo', { count, unit: label });
  }
}

/** Reserve the full entrance for startup. A returning page already has its own transition. */
let entrancePlayed = false;

/** Keeps "2 hours ago" still while the reader looks at the list: refresh once a minute, not under the pointer. */
function useMinuteClock(paused: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [paused]);
  return now;
}

function RecentThumb({ sheets, documentId }: { sheets: 2 | 3; documentId?: string }) {
  return <span className="recent-thumb" data-document-id={documentId} data-sheets={sheets} aria-hidden="true">
    <span className="recent-thumb-front"><i /><i /><i /></span>
  </span>;
}

export function WelcomeScreen({ openPicker, openBackup, dragging, onOpenRecent, onResume }: {
  openPicker: () => void; openBackup?: () => void; dragging: boolean;
  onOpenRecent?: (meta: PdfDocumentMeta) => void;
  onResume?: () => void;
}) {
  const { state, recents: documents, openRecent, removeRecent, closeDesk } = useReaderStore();
  const hiddenIds = useHiddenIds();
  const history = useOptionalHistoryActions();
  const recents = documents.filter(doc => !hiddenIds.has(doc.id));
  const library = useLibraryRoute();
  const { locale, t } = useI18n();
  const commands = useShellCommands();
  const [query, setQuery] = useState('');
  const [originalFileId, setOriginalFileId] = useState<string>();
  const [hovering, setHovering] = useState(false);
  const [start] = useState(() => ({
    nonce: library.nonce - Number(library.open),
    entrance: document.documentElement.dataset.viewTransition === 'desk' ? undefined : entrancePlayed ? 'again' : 'first',
  }));
  const returningFromLibrary = library.nonce !== start.nonce;
  const entrance = returningFromLibrary ? 'again' : start.entrance;
  useEffect(() => {
    entrancePlayed = true;
    // Without a toast host, cancel the fallback timer when this Desk goes away.
    if (!history) return dropPendingRemoval;
  }, [history]);
  useEffect(() => {
    if (library.open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'l') return;
      if (document.querySelector('dialog[open]') || isEditable(event.composedPath()[0] ?? event.target)
        || isEditable(document.activeElement)) return;
      event.preventDefault();
      openLibrary();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [library.open]);
  const recentSearch = useRef<HTMLInputElement>(null);
  const needle = query.trim().toLowerCase();
  const resolved = resolveVocabulary(state.preferences.vocabulary);
  const matchingRecents = recents.filter(({ name }) => name.toLowerCase().includes(needle));
  const extra = matchingRecents.length - 5;
  const count = recents.length;
  const now = useMinuteClock(hovering);
  const greeting = t(greetingKey(new Date().getHours()));
  // Phones have no Ctrl + O and too little room for the long hint.
  const phone = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  // New readers get the first steps in place of an empty list; anyone can bring them back from the palette.
  const firstSteps = useSyncExternalStore(subscribeFirstSteps, getFirstSteps, () => 'done' as const);
  const showFirstSteps = firstSteps === 'replay' || (firstSteps === 'auto' && recents.length === 0);
  const pickLocalFile = () => {
    setOriginalFileId(undefined);
    openPicker();
  };
  const open = (meta: (typeof recents)[number]) => {
    noteOpened(meta.id);
    if (meta.size > MAX_CACHED_PDF_SIZE) {
      // Commit the notice before opening the native picker from this click.
      flushSync(() => setOriginalFileId(meta.id));
      openPicker();
    } else {
      setOriginalFileId(undefined);
      if (onOpenRecent) onOpenRecent(meta);
      else void openRecent(meta);
    }
  };
  const stagger = (index: number) => ({ '--enter-index': index } as CSSProperties);

  return (
    <main className="welcome-scroll scroll-area" data-entrance={entrance}>
      <Suspense fallback={null}><WelcomeEndpaper /></Suspense>
      {library.open ? <Suspense fallback={<div className="welcome-shell library-loading" aria-hidden="true" />}>
        <LibraryView onOpenRecent={open} />
      </Suspense> : <div className="welcome-shell" data-state={returningFromLibrary ? 'entering' : undefined}>
        <h1 className="welcome-greeting" lang={locale} style={stagger(0)}>
          <span className="welcome-mark" aria-hidden="true"><Suspense fallback={null}><WelcomePageMark /></Suspense></span>{greeting}
        </h1>

        <form role="search" className="welcome-composer" data-dragging={dragging || undefined} style={stagger(1)}
          onSubmit={(event) => {
            event.preventDefault();
            if (needle && matchingRecents[0]) open(matchingRecents[0]);
            else if (!needle) pickLocalFile();
          }}>
          <div className="welcome-composer-field">
            <Search aria-hidden="true" />
            <input type="search" ref={recentSearch} aria-label={t('welcome.searchRecents')} autoComplete="off"
              placeholder={dragging ? t('welcome.input.drop') : phone ? t('welcome.searchRecents')
                : t('welcome.input.placeholder', { shortcut: platformShortcut('Ctrl / ⌘ + O') })}
              value={query} onChange={(event) => setQuery(event.target.value)} />
            {query && <IconButton label={t('nav.clearSearch')} onClick={() => {
              setQuery('');
              recentSearch.current?.focus();
            }}><X /></IconButton>}
          </div>
          <div className="welcome-composer-actions">
            {state.deskOpen && state.activeTabId && <button type="button" className="chip-button accent" onClick={onResume ?? closeDesk}>
              <ArrowRight /> {t('welcome.resumeCurrent')}
            </button>}
            <button type="button" className="chip-button" aria-label={t('welcome.openLocal')} onClick={pickLocalFile}>
              <FolderOpen /> {t('welcome.openPdf')}
            </button>
            {openBackup && <button type="button" className="chip-button" aria-haspopup="dialog" onClick={openBackup}>
              <DatabaseBackup /> {t('prefs.category.backup')}
            </button>}
            {commands && !phone && <button type="button" className="chip-button welcome-palette" aria-haspopup="dialog"
              aria-keyshortcuts="Control+K Meta+K" onClick={commands.openCommandPalette}>
              {t('topbar.commandPalette')} <kbd className="welcome-kbd" aria-hidden="true">{platformShortcut('Ctrl / ⌘ + K')}</kbd>
            </button>}
          </div>
          {dragging && <div className="welcome-drop" aria-hidden="true">
            <Suspense fallback={null}><DropZoneArt /></Suspense>{t('welcome.input.drop')}
          </div>}
        </form>

        <div className="welcome-rule" aria-hidden="true" style={stagger(2)}>
          <Suspense fallback={null}><WelcomeRule play={!!entrance} replay={entrance === 'again'} /></Suspense>
        </div>

        {showFirstSteps && <div className="welcome-first-steps" style={stagger(3)}>
          <Suspense fallback={null}><FirstSteps openPicker={pickLocalFile} play={entrance === 'first'} /></Suspense>
        </div>}

        {(!showFirstSteps || recents.length > 0) && <section className="recents" aria-labelledby="recents-title" style={stagger(3)}
          onPointerEnter={() => setHovering(true)} onPointerLeave={() => setHovering(false)}>
          <div className="section-heading">
            <h2 id="recents-title">{t('welcome.recentHeading')}</h2>
            {count >= 4 ? <button type="button" className="library-link hit" aria-keyshortcuts="L"
              aria-label={t('library.linkAria', { count })} onClick={() => openLibrary()}>
              {t('library.link', { count })}<ArrowRight className="library-link-arrow" aria-hidden="true" />
            </button> : count > 0 && <span className="recent-count">{t('welcome.allRecents', { count })}</span>}
          </div>
          {recents.length === 0 ? <div className="welcome-empty">
            <div className="welcome-empty-art" aria-hidden="true">
              {state.preferencesReady && <Suspense fallback={null}>
                <WelcomeEmptyArt phone={phone} theme={state.preferences.theme} />
              </Suspense>}
            </div>
            <p className="recent-empty">{t('welcome.recentsEmpty')}</p>
          </div> : matchingRecents.length === 0 ? <p className="recent-empty recent-search-empty" role="status">
            {t('welcome.noMatchingRecents')}
          </p> : <ul className="recent-list">
            {matchingRecents.slice(0, 5).map((meta) => {
              const progress = Math.min(1, Math.max(0, meta.lastPage / Math.max(1, meta.numPages)));
              const finished = meta.numPages > 0 && meta.lastPage >= meta.numPages;
              const when = lastOpenedLabel(meta.lastOpenedAt, now, locale);
              const level = resolved.showReadingLevel && meta.level && meta.level.recognised >= 300
                && meta.level.tier === (resolved.glossTier ?? 'cet4') ? meta.level : undefined;
              const pct = (level?.coverage ?? 0) * 100;
              const bandKey: MessageKey | undefined = !level ? undefined : pct >= resolved.easyFrom
                ? 'level.easy' : pct >= resolved.comfortableFrom ? 'level.comfortable' : 'level.demanding';
              return <li key={meta.id} className="recent-row">
                <button type="button" className="recent-open" onClick={() => open(meta)}
                  aria-label={t('welcome.resumeAria', { name: meta.name, page: meta.lastPage })}>
                  <RecentThumb documentId={meta.id} sheets={meta.numPages > 40 ? 3 : 2} />
                  <span className="recent-text">
                    <strong data-tip={meta.name}><MiddleEllipsisText name={meta.name} /></strong>
                    <small>{t('welcome.pageOf', { page: meta.lastPage, total: meta.numPages })}
                      {meta.size > MAX_CACHED_PDF_SIZE && t('welcome.originalRequired')}
                      {bandKey && <span className="recent-level"> · {t(bandKey)}</span>}</small>
                  </span>
                  {finished
                    ? <span className="recent-finished"><Check aria-hidden="true" />{t('welcome.finished')}</span>
                    : <span className="recent-meter" aria-hidden="true"><i style={{ transform: `scaleX(${progress})` }} /></span>}
                  <span className="recent-when" data-tip={Number.isFinite(meta.lastOpenedAt)
                    ? new Date(meta.lastOpenedAt).toLocaleString(locale) : undefined}>{when}</span>
                </button>
                <IconButton className="recent-remove hit" label={t('welcome.removeRecent', { name: meta.name })}
                  onClick={() => requestRemoval(meta, { history, commit: removeRecent })}><X /></IconButton>
                <progress className="visually-hidden" aria-label={t('welcome.progressAria', { name: meta.name })}
                  max={1} value={progress} />
                {originalFileId === meta.id && <p className="recent-notice" role="status">
                  {t('welcome.uncachedNotice', { name: meta.name })}
                </p>}
              </li>;
            })}
          </ul>}
          {needle && extra > 0 && <button type="button" className="recent-more hit" onClick={() => openLibrary({ query: query.trim() })}>
            {t(extra === 1 ? 'library.moreInLibraryOne' : 'library.moreInLibrary', { count: extra })}
            <ArrowRight aria-hidden="true" />
          </button>}
          <p className="welcome-local">{t('welcome.localOnly')}</p>
        </section>}
      </div>}
    </main>
  );
}
