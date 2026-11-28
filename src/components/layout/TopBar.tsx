import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Bookmark, BookImage, BookOpen, BookOpenText, Check, ChevronDown, ChevronLeft, ChevronRight, DatabaseBackup, Ellipsis,
  File, FolderOpen, Keyboard, Maximize2, Minus, Moon, MoveHorizontal, PanelLeft, PanelRight, Plus, RotateCw, Scan, Search, Settings2, Square, Sun, X,
} from 'lucide-react';
import { clampScale, MAX_SCALE, MIN_SCALE, normalizeRotation, stepScale } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { useBookmarkActions, useBookmarkStore } from '../../store/useBookmarkStore';
import { useReaderStore } from '../../store/useReaderStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import type { DarkPaperMode, ReadingTheme, Rotation, UiLocaleSetting } from '../../types';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { observeHorizontalScroll } from '../../utils/horizontalScroll';
import { IconButton, Popover } from './controls';
import { AnnotationTools } from '../annotations/AnnotationTools';

const menuZoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;

const themes = [
  { id: 'light', key: 'topbar.themeLight', Icon: Sun },
  { id: 'sepia', key: 'topbar.themeSepia', Icon: BookOpen },
  { id: 'dark', key: 'topbar.themeDark', Icon: Moon },
] as const;

const darkPaperModes = ['invert', 'dim', 'white'] as const satisfies readonly DarkPaperMode[];

const localeOptions: readonly { id: UiLocaleSetting; key: 'topbar.langAuto' | 'topbar.langZh' | 'topbar.langEn' }[] = [
  { id: 'auto', key: 'topbar.langAuto' },
  { id: 'zh-CN', key: 'topbar.langZh' },
  { id: 'en', key: 'topbar.langEn' },
];

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><BookOpen size={18} /></span>;
}

export function TopBar({ openPicker, openSearch, openShortcuts, openBackup, onToggleFocusMode, syncing }: {
  openPicker: () => void; openSearch: () => void; openShortcuts: () => void; openBackup: () => void;
  onToggleFocusMode: () => void; syncing?: boolean;
}) {
  const {
    state, setPreferences, goToPage, goBack, goForward, canGoBack, canGoForward, closeDocument, openDesk, closeDesk, setLeftTab,
  } = useReaderStore();
  const { localeSetting, setLocale, t } = useI18n();
  const translations = useTranslationActions();
  const bookmarkActions = useBookmarkActions();
  const { bookmarks } = useBookmarkStore();
  const { preferences, currentPage, effectiveScale, opened, tabs, deskOpen } = state;
  const reader = deskOpen ? null : opened;
  const readerOpen = Boolean(reader);
  const toolbarScroll = useRef<HTMLDivElement>(null);
  const pageBookmarked = Boolean(opened && bookmarks.some((b) => b.pageNumber === currentPage));
  const { leftSidebarOpen, rightInspectorOpen, theme, fitMode, viewMode, rotation } = preferences;
  const darkPaperMode = resolveDarkPaperMode(preferences);
  const coverPage = Boolean(preferences.doublePageCover);
  const count = opened?.docMeta.numPages ?? 1;
  const activeTheme = themes.find(({ id }) => id === theme) ?? themes[0];
  const ThemeIcon = activeTheme.Icon;
  const searchOpen = leftSidebarOpen && state.leftTab === 'search';
  const zoom = (direction: 1 | -1) => setPreferences({
    fitMode: 'manual', scale: stepScale(effectiveScale, direction),
  });
  const toggleSpread = () => setPreferences({ viewMode: viewMode === 'single' ? 'double' : 'single' });
  const toggleCover = () => setPreferences({ doublePageCover: !coverPage });
  const turn = () => setPreferences({ rotation: normalizeRotation(rotation + 90) as Rotation });
  const setTheme = (next: ReadingTheme) => setPreferences({ theme: next });

  const scrollToolbar = (direction: -1 | 1) => {
    const track = toolbarScroll.current;
    if (!track) return;
    const delta = direction * Math.max(140, Math.round(track.clientWidth * 0.55));
    if (typeof track.scrollBy === 'function') {
      track.scrollBy({ left: delta, behavior: 'smooth' });
    } else {
      track.scrollLeft += delta;
    }
  };

  useLayoutEffect(() => {
    const track = toolbarScroll.current;
    if (track) return observeHorizontalScroll(track);
  }, [readerOpen]);

  return (
    <header className="top-bar">
      <button type="button" className="top-bar-scroll-btn left" tabIndex={-1} aria-hidden="true"
        onClick={() => scrollToolbar(-1)}><ChevronLeft /></button>
      <div className="top-bar-scroll" ref={toolbarScroll}>
        <div className="toolbar-left">
          {reader && <IconButton className="mobile-reader-redundant" label={leftSidebarOpen ? t('topbar.hideNav') : t('topbar.showNav')}
            shortcutHint="Ctrl / ⌘ + \" aria-keyshortcuts="Control+\ Meta+\"
            aria-controls="navigation-sidebar" aria-expanded={leftSidebarOpen}
            onClick={() => setPreferences({ leftSidebarOpen: !leftSidebarOpen })}><PanelLeft /></IconButton>}
          {opened || deskOpen
            ? <button className="wordmark" type="button" aria-label={t('app.name')} aria-pressed={deskOpen}
                title={t(deskOpen ? 'welcome.resumeCurrent' : 'topbar.backToDesk')} onClick={deskOpen ? closeDesk : openDesk}>
                <BrandMark /><span>{t('app.name')}</span>
              </button>
            : <div className="wordmark"><BrandMark /><span>{t('app.name')}</span></div>}
          {reader && tabs.length < 2 && <>
            <span className="toolbar-divider document-divider" />
            <span className="document-chip" title={reader.docMeta.name}>
              <File /><span>{reader.docMeta.name}</span>
              <IconButton label={t('topbar.closeDoc')} className="close-document" onClick={closeDocument}><X /></IconButton>
            </span>
          </>}
          <IconButton label={t('topbar.openLocal')} shortcutHint="Ctrl / ⌘ + O" onClick={openPicker}><FolderOpen /></IconButton>
        </div>

        {reader && <div className="toolbar-center" role="group" aria-label={t('topbar.pageZoomGroup')}>
          <div className="history-controls">
            <IconButton label={t('topbar.historyBack')} disabled={!canGoBack} onClick={goBack}><ArrowLeft /></IconButton>
            <IconButton label={t('topbar.historyForward')} disabled={!canGoForward} onClick={goForward}><ArrowRight /></IconButton>
          </div>
          <div className="page-navigation">
            <IconButton label={t('topbar.prevPage')} shortcutHint="[" className="page-arrow" disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1, undefined, undefined, true)}><ChevronLeft /></IconButton>
            <PageNumber current={currentPage} count={count} go={goToPage} />
            <IconButton label={t('topbar.nextPage')} shortcutHint="]" className="page-arrow" disabled={currentPage >= count}
              onClick={() => goToPage(currentPage + 1, undefined, undefined, true)}><ChevronRight /></IconButton>
            <IconButton
              label={pageBookmarked ? t('topbar.removeBookmark') : t('topbar.bookmarkPage')}
              shortcutHint="B"
              aria-pressed={pageBookmarked}
              onClick={() => void bookmarkActions.togglePage(
                reader.docMeta.id,
                currentPage,
                t('bookmarks.defaultTitle', { page: currentPage }),
              )}
            >
              <Bookmark fill={pageBookmarked ? 'currentColor' : 'none'} />
            </IconButton>
          </div>
          <span className="toolbar-divider" />
          <div className="zoom-controls">
            <IconButton label={t('topbar.zoomOut')} shortcutHint="−" disabled={effectiveScale <= MIN_SCALE} onClick={() => zoom(-1)}><Minus /></IconButton>
            <ZoomMenu />
            <IconButton label={t('topbar.zoomIn')} shortcutHint="+" disabled={effectiveScale >= MAX_SCALE} onClick={() => zoom(1)}><Plus /></IconButton>
          </div>
          <div className="wide-view-controls">
            <IconButton label={t('topbar.fitWidth')} shortcutHint="W" aria-pressed={fitMode === 'fit-width'} onClick={() => setPreferences({ fitMode: 'fit-width' })}>
              <MoveHorizontal />
            </IconButton>
            <IconButton label={t('topbar.fitPage')} shortcutHint="F" aria-pressed={fitMode === 'fit-page'} onClick={() => setPreferences({ fitMode: 'fit-page' })}>
              <Scan />
            </IconButton>
            <span className="toolbar-divider" />
            <IconButton label={t('topbar.twoPage')} aria-pressed={viewMode === 'double'} onClick={toggleSpread}><BookOpenText /></IconButton>
            {viewMode === 'double' && <IconButton label={t('topbar.separateCover')} aria-pressed={coverPage}
              onClick={toggleCover}><BookImage /></IconButton>}
            <IconButton label={t('topbar.rotateCw')} shortcutHint="R" aria-keyshortcuts="R" onClick={turn}><RotateCw /></IconButton>
          </div>
          <Popover className="compact-view-controls" label={t('topbar.viewOptions')} trigger={<Ellipsis />}>
            {(dismiss) => <>
              <button type="button" disabled={!canGoBack} onClick={() => { goBack(); dismiss(); }}>
                <ArrowLeft /> {t('topbar.back')}
              </button>
              <button type="button" disabled={!canGoForward} onClick={() => { goForward(); dismiss(); }}>
                <ArrowRight /> {t('topbar.forward')}
              </button>
              <button type="button" aria-pressed={fitMode === 'fit-width'} onClick={() => {
                setPreferences({ fitMode: 'fit-width' }); dismiss();
              }}><MoveHorizontal /> {t('topbar.fitWidth')}</button>
              <button type="button" aria-pressed={fitMode === 'fit-page'} onClick={() => {
                setPreferences({ fitMode: 'fit-page' }); dismiss();
              }}><Scan /> {t('topbar.fitPage')}</button>
              <button type="button" aria-pressed={viewMode === 'double'} onClick={() => {
                toggleSpread(); dismiss();
              }}><BookOpenText /> {t('topbar.twoPage')}</button>
              {viewMode === 'double' && <button type="button" aria-pressed={coverPage} onClick={() => {
                toggleCover(); dismiss();
              }}><BookImage /> {t('topbar.separateCover')}</button>}
              <button type="button" aria-keyshortcuts="R" title={`${t('topbar.rotateCw')} (R)`}
                onClick={() => { turn(); dismiss(); }}><RotateCw /> {t('topbar.rotateCw')}</button>
              <button type="button" onClick={() => { closeDocument(); dismiss(); }}>
                <X /> {t('topbar.closeDoc')}
              </button>
            </>}
          </Popover>
        </div>}

        <div className="toolbar-right">
          {reader && <AnnotationTools opened={reader} />}
          <IconButton label={t('topbar.translationSettings')} onClick={translations.openSettings}><Settings2 /></IconButton>
          <IconButton label={t('topbar.backupRestore')} aria-haspopup="dialog" aria-busy={syncing} onClick={openBackup}>
            <DatabaseBackup className={syncing ? 'sync-active' : undefined} />
          </IconButton>
          {reader && <IconButton label={t('topbar.findInDoc')} shortcutHint="Ctrl / ⌘ + F" aria-pressed={searchOpen}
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
              {theme === 'dark' && <div className="paper-setting">
                <div className="popover-heading">{t('topbar.paperAppearance')}</div>
                <div className="paper-segments" role="group" aria-label={t('topbar.paperAppearance')}>
                  {darkPaperModes.map((id) => (
                    <button key={id} type="button" aria-pressed={darkPaperMode === id}
                      onClick={() => setPreferences({ darkPaperMode: id })}>
                      {t(`topbar.darkPaper.${id}`)}
                    </button>
                  ))}
                </div>
              </div>}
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
          <IconButton className="touch-only-hide" label={t('topbar.shortcuts')} shortcutHint="?" aria-haspopup="dialog" aria-keyshortcuts="?"
            onClick={openShortcuts}><Keyboard /></IconButton>
          {reader && <>
            <IconButton label={t('topbar.focusMode')} shortcutHint="Shift+F" aria-keyshortcuts="Shift+F"
              onClick={onToggleFocusMode}><Maximize2 /></IconButton>
            <span className="toolbar-divider right-divider mobile-reader-redundant" />
            <IconButton className="mobile-reader-redundant" label={rightInspectorOpen ? t('topbar.hideInspector') : t('topbar.showInspector')}
              shortcutHint="Ctrl / ⌘ + Shift + \" aria-keyshortcuts="Control+Shift+\ Meta+Shift+\"
              aria-controls="reader-inspector" aria-expanded={rightInspectorOpen}
              onClick={() => setPreferences({ rightInspectorOpen: !rightInspectorOpen })}><PanelRight /></IconButton>
          </>}
        </div>
      </div>
      <button type="button" className="top-bar-scroll-btn right" tabIndex={-1} aria-hidden="true"
        onClick={() => scrollToolbar(1)}><ChevronRight /></button>
    </header>
  );
}

function ZoomMenu() {
  const { state: { effectiveScale, preferences: { fitMode, scale } }, setPreferences } = useReaderStore();
  const { t } = useI18n();
  const actualSize = fitMode === 'manual' && scale === 1;

  return <Popover className="zoom-menu" label={t('topbar.zoomMenu')} trigger={`${Math.round(effectiveScale * 100)}%`}>
    {(dismiss) => {
      const setScale = (next: number) => {
        setPreferences({ fitMode: 'manual', scale: clampScale(next) });
        dismiss();
      };
      return <>
        <form className="zoom-custom" onSubmit={(event) => {
          event.preventDefault();
          const percent = event.currentTarget.querySelector('input')!.valueAsNumber;
          if (Number.isFinite(percent)) setScale(percent / 100);
        }}>
          <label htmlFor="zoom-percent">{t('topbar.customZoom')}</label>
          <div className="zoom-custom-controls">
            <div className="zoom-percent-field">
              <input id="zoom-percent" type="number" inputMode="decimal" step="any" required
                defaultValue={Number((effectiveScale * 100).toFixed(2))}
                onFocus={(event) => event.currentTarget.select()} />
              <span aria-hidden="true">%</span>
            </div>
            <button type="submit">{t('topbar.applyZoom')}</button>
          </div>
        </form>
        <div className="zoom-fit-actions">
          <button type="button" aria-pressed={fitMode === 'fit-width'} aria-keyshortcuts="W" onClick={() => {
            setPreferences({ fitMode: 'fit-width' }); dismiss();
          }}><MoveHorizontal /> {t('topbar.fitWidth')} <kbd aria-hidden="true">W</kbd></button>
          <button type="button" aria-pressed={fitMode === 'fit-page'} aria-keyshortcuts="F" onClick={() => {
            setPreferences({ fitMode: 'fit-page' }); dismiss();
          }}><Scan /> {t('topbar.fitPage')} <kbd aria-hidden="true">F</kbd></button>
          <button type="button" aria-pressed={actualSize} aria-keyshortcuts="Control+0 Meta+0 0" onClick={() => setScale(1)}>
            <Square /> {t('topbar.actualSize')} <kbd aria-hidden="true">Ctrl / ⌘ 0</kbd>
          </button>
        </div>
        <div className="zoom-presets" role="group" aria-label={t('topbar.zoomPresets')}>
          {menuZoomPresets.map((preset) => {
            const active = fitMode === 'manual' && scale === preset;
            return <button key={preset} type="button" aria-pressed={active} onClick={() => setScale(preset)}>
              {Math.round(preset * 100)}%{active && <Check aria-hidden="true" />}
            </button>;
          })}
        </div>
      </>;
    }}
  </Popover>;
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
    <input id="reader-page-number" aria-label={t('topbar.pageNumber')} aria-keyshortcuts="Control+G Meta+G"
      type="text" inputMode="numeric" autoComplete="off"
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
