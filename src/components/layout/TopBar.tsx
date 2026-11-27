import { useState } from 'react';
import {
  ArrowLeft, ArrowRight, Bookmark, BookOpen, BookOpenText, Check, ChevronDown, ChevronLeft, ChevronRight, DatabaseBackup, Ellipsis,
  File, FolderOpen, Keyboard, Minus, Moon, MoveHorizontal, PanelLeft, PanelRight, Plus, RotateCw, Scan, Search, Settings2, Sun, X,
} from 'lucide-react';
import { MAX_SCALE, MIN_SCALE, normalizeRotation, stepScale } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { useBookmarkActions, useBookmarkStore } from '../../store/useBookmarkStore';
import { useReaderStore } from '../../store/useReaderStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import type { ReadingTheme, Rotation, UiLocaleSetting } from '../../types';
import { IconButton, Popover } from './controls';
import { AnnotationTools } from '../annotations/AnnotationTools';

const themes = [
  { id: 'light', key: 'topbar.themeLight', Icon: Sun },
  { id: 'sepia', key: 'topbar.themeSepia', Icon: BookOpen },
  { id: 'dark', key: 'topbar.themeDark', Icon: Moon },
] as const;

const localeOptions: readonly { id: UiLocaleSetting; key: 'topbar.langAuto' | 'topbar.langZh' | 'topbar.langEn' }[] = [
  { id: 'auto', key: 'topbar.langAuto' },
  { id: 'zh-CN', key: 'topbar.langZh' },
  { id: 'en', key: 'topbar.langEn' },
];

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><BookOpen size={16} /></span>;
}

export function TopBar({ openPicker, openSearch, openShortcuts, openBackup, syncing }: {
  openPicker: () => void; openSearch: () => void; openShortcuts: () => void; openBackup: () => void; syncing?: boolean;
}) {
  const {
    state, setPreferences, goToPage, goBack, goForward, canGoBack, canGoForward, closeDocument, closeAllDocuments, setLeftTab,
  } = useReaderStore();
  const { localeSetting, setLocale, t } = useI18n();
  const translations = useTranslationActions();
  const bookmarkActions = useBookmarkActions();
  const { bookmarks } = useBookmarkStore();
  const { preferences, currentPage, effectiveScale, opened, tabs } = state;
  const pageBookmarked = Boolean(opened && bookmarks.some((b) => b.pageNumber === currentPage));
  const { leftSidebarOpen, rightInspectorOpen, theme, fitMode, viewMode, rotation, darkPdfInvert } = preferences;
  const count = opened?.docMeta.numPages ?? 1;
  const activeTheme = themes.find(({ id }) => id === theme) ?? themes[0];
  const ThemeIcon = activeTheme.Icon;
  const searchOpen = leftSidebarOpen && state.leftTab === 'search';
  const zoom = (direction: 1 | -1) => setPreferences({
    fitMode: 'manual', scale: stepScale(effectiveScale, direction),
  });
  const toggleSpread = () => setPreferences({ viewMode: viewMode === 'single' ? 'double' : 'single' });
  const turn = () => setPreferences({ rotation: normalizeRotation(rotation + 90) as Rotation });
  const setTheme = (next: ReadingTheme) => setPreferences({ theme: next });

  return (
    <header className="top-bar">
      <div className="toolbar-left">
        {opened && <IconButton label={leftSidebarOpen ? t('topbar.hideNav') : t('topbar.showNav')}
          aria-controls="navigation-sidebar" aria-expanded={leftSidebarOpen}
          onClick={() => setPreferences({ leftSidebarOpen: !leftSidebarOpen })}><PanelLeft /></IconButton>}
        {opened
          ? <button className="wordmark" type="button" title={t('topbar.backToDesk')} onClick={closeAllDocuments}>
              <BrandMark /><span>LexiPDF</span>
            </button>
          : <div className="wordmark"><BrandMark /><span>LexiPDF</span></div>}
        {opened && tabs.length < 2 && <>
          <span className="toolbar-divider document-divider" />
          <span className="document-chip" title={opened.docMeta.name}>
            <File /><span>{opened.docMeta.name}</span>
            <IconButton label={t('topbar.closeDoc')} className="close-document" onClick={closeDocument}><X /></IconButton>
          </span>
        </>}
        <IconButton label={t('topbar.openLocal')} onClick={openPicker}><FolderOpen /></IconButton>
      </div>

      {opened && <div className="toolbar-center" role="group" aria-label={t('topbar.pageZoomGroup')}>
        <div className="history-controls">
          <IconButton label={t('topbar.historyBack')} disabled={!canGoBack} onClick={goBack}><ArrowLeft /></IconButton>
          <IconButton label={t('topbar.historyForward')} disabled={!canGoForward} onClick={goForward}><ArrowRight /></IconButton>
        </div>
        <div className="page-navigation">
          <IconButton label={t('topbar.prevPage')} className="page-arrow" disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}><ChevronLeft /></IconButton>
          <PageNumber current={currentPage} count={count} go={goToPage} />
          <IconButton label={t('topbar.nextPage')} className="page-arrow" disabled={currentPage >= count}
            onClick={() => goToPage(currentPage + 1)}><ChevronRight /></IconButton>
          <IconButton
            label={pageBookmarked ? t('topbar.removeBookmark') : t('topbar.bookmarkPage')}
            aria-pressed={pageBookmarked}
            onClick={() => void bookmarkActions.togglePage(
              opened.docMeta.id,
              currentPage,
              t('bookmarks.defaultTitle', { page: currentPage }),
            )}
          >
            <Bookmark fill={pageBookmarked ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
        <span className="toolbar-divider" />
        <div className="zoom-controls">
          <IconButton label={t('topbar.zoomOut')} disabled={effectiveScale <= MIN_SCALE} onClick={() => zoom(-1)}><Minus /></IconButton>
          <button type="button" className="zoom-label" title={t('topbar.resetZoom')} onClick={() => setPreferences({
            fitMode: 'manual', scale: 1,
          })}>{Math.round(effectiveScale * 100)}%</button>
          <IconButton label={t('topbar.zoomIn')} disabled={effectiveScale >= MAX_SCALE} onClick={() => zoom(1)}><Plus /></IconButton>
        </div>
        <div className="wide-view-controls">
          <IconButton label={t('topbar.fitWidth')} aria-pressed={fitMode === 'fit-width'} onClick={() => setPreferences({ fitMode: 'fit-width' })}>
            <MoveHorizontal />
          </IconButton>
          <IconButton label={t('topbar.fitPage')} aria-pressed={fitMode === 'fit-page'} onClick={() => setPreferences({ fitMode: 'fit-page' })}>
            <Scan />
          </IconButton>
          <span className="toolbar-divider" />
          <IconButton label={t('topbar.twoPage')} aria-pressed={viewMode === 'double'} onClick={toggleSpread}><BookOpenText /></IconButton>
          <IconButton label={t('topbar.rotateCw')} onClick={turn}><RotateCw /></IconButton>
        </div>
        <Popover className="compact-view-controls" label={t('topbar.viewOptions')} trigger={<Ellipsis />}>
          {(dismiss) => <>
            <button type="button" aria-pressed={fitMode === 'fit-width'} onClick={() => {
              setPreferences({ fitMode: 'fit-width' }); dismiss();
            }}><MoveHorizontal /> {t('topbar.fitWidth')}</button>
            <button type="button" aria-pressed={fitMode === 'fit-page'} onClick={() => {
              setPreferences({ fitMode: 'fit-page' }); dismiss();
            }}><Scan /> {t('topbar.fitPage')}</button>
            <button type="button" aria-pressed={viewMode === 'double'} onClick={() => {
              toggleSpread(); dismiss();
            }}><BookOpenText /> {t('topbar.twoPage')}</button>
            <button type="button" onClick={() => { turn(); dismiss(); }}><RotateCw /> {t('topbar.rotateCw')}</button>
          </>}
        </Popover>
      </div>}

      <div className="toolbar-right">
        {opened && <AnnotationTools opened={opened} />}
        <IconButton label={t('topbar.translationSettings')} onClick={translations.openSettings}><Settings2 /></IconButton>
        <IconButton label={t('topbar.backupRestore')} aria-haspopup="dialog" aria-busy={syncing} onClick={openBackup}>
          <DatabaseBackup className={syncing ? 'sync-active' : undefined} />
        </IconButton>
        {opened && <IconButton label={t('topbar.findInDoc')} aria-pressed={searchOpen}
          onClick={searchOpen ? () => setLeftTab('outline') : openSearch}><Search /></IconButton>}
        <Popover label={t('topbar.readingTheme')} trigger={<><ThemeIcon /><span className="theme-label">{t(activeTheme.key)}</span>
          <ChevronDown className="theme-chevron" /></>}>
          {() => <>
            <div className="popover-heading">{t('topbar.readingTheme')}</div>
            {themes.map(({ id, key }) => (
              <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>
                <span className={`theme-swatch ${id}`} aria-hidden="true" />{t(key)}
                {theme === id && <Check className="theme-check" />}
              </button>
            ))}
            {theme === 'dark' && <label className="invert-setting">
              <span>{t('topbar.invertPdf')}</span>
              <input type="checkbox" checked={darkPdfInvert}
                onChange={(event) => setPreferences({ darkPdfInvert: event.target.checked })} />
            </label>}
            <div className="locale-setting">
              <div className="popover-heading">{t('topbar.interfaceLanguage')}</div>
              <div className="locale-segments" role="group" aria-label={t('topbar.interfaceLanguage')}>
                {localeOptions.map(({ id, key }) => (
                  <button key={id} type="button" aria-pressed={localeSetting === id} onClick={() => setLocale(id)}>
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>
          </>}
        </Popover>
        <IconButton label={t('topbar.shortcuts')} aria-haspopup="dialog" aria-keyshortcuts="?"
          onClick={openShortcuts}><Keyboard /></IconButton>
        {opened && <>
          <span className="toolbar-divider right-divider" />
          <IconButton label={rightInspectorOpen ? t('topbar.hideInspector') : t('topbar.showInspector')}
            aria-controls="reader-inspector" aria-expanded={rightInspectorOpen}
            onClick={() => setPreferences({ rightInspectorOpen: !rightInspectorOpen })}><PanelRight /></IconButton>
        </>}
      </div>
    </header>
  );
}

function PageNumber({ current, count, go }: { current: number; count: number; go: (page: number) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  return <form className="page-field" onSubmit={(event) => {
    event.preventDefault();
    if (draft?.trim()) go(Number(draft));
    setDraft(null);
    event.currentTarget.querySelector('input')?.blur();
  }}>
    <input aria-label={t('topbar.pageNumber')} type="text" inputMode="numeric" autoComplete="off"
      style={{ width: `${Math.max(2, String(count).length)}ch` }} value={draft ?? current}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value.replace(/[^0-9]/g, ''))}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.blur();
      }} />
    <span aria-label={t('topbar.ofPages', { count })}>/ {count}</span>
  </form>;
}
