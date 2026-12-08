import { memo, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowLeft, ArrowRight, Bookmark, BookImage, BookOpen, BookOpenText, Check, ChevronDown, ChevronLeft, ChevronRight, DatabaseBackup, Ellipsis,
  Columns2, File, FolderOpen, Keyboard, Maximize2, Minus, Moon, MoveHorizontal, PanelLeft, PanelRight, Plus,
  ChevronsDown, Crop, RotateCw, Rows2, Scan, Search, Settings2, SlidersHorizontal, Square, Sun, UnfoldHorizontal, X,
} from 'lucide-react';
import {
  clampScale, clampZoomStepPercent, MAX_SCALE, MAX_ZOOM_STEP_PERCENT, MIN_SCALE, MIN_ZOOM_STEP_PERCENT,
  normalizeRotation, stepScale, ZOOM_STEP_PRESETS,
} from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useBookmarkActions } from '../../store/useBookmarkStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { useTranslationActions } from '../../store/useTranslationStore';
import { countLeaves, MAX_WINDOWS } from '../../store/windowTree';
import { resolveAmbience } from '../../store/readerState';
import type { AmbiencePreferences, DarkPaperMode, KeepFigureColors, MotionPreference, ReadingTheme, Rotation, UiLocaleSetting } from '../../types';
import { abortActiveViewTransition, runViewTransition } from '../../utils/motion';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { observeHorizontalScroll } from '../../utils/horizontalScroll';
import { IconButton, Popover } from './controls';
import { AnnotationTools } from '../annotations/AnnotationTools';
import { getLiveZoomScale, subscribeLiveZoom } from '../viewer/scrollActivity';
import { toggleAutoScroll, useAutoScrollActive } from '../viewer/autoScrollState';
import { requestFitColumn } from '../viewer/columnView';
import { GoalRing } from '../reading/GoalRing';

const menuZoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
const splitActions = [
  { direction: 'vertical', label: 'windows.splitVertical', hint: 'Alt+W V', Icon: Columns2 },
  { direction: 'horizontal', label: 'windows.splitHorizontal', hint: 'Alt+W S', Icon: Rows2 },
] as const;

const themes = [
  { id: 'light', key: 'topbar.themeLight', Icon: Sun },
  { id: 'sepia', key: 'topbar.themeSepia', Icon: BookOpen },
  { id: 'dark', key: 'topbar.themeDark', Icon: Moon },
] as const;

const darkPaperModes = ['invert', 'dim', 'white'] as const satisfies readonly DarkPaperMode[];
const figureColorModes = ['off', 'images', 'images-and-charts'] as const satisfies readonly KeepFigureColors[];

const localeOptions: readonly { id: UiLocaleSetting; key: 'topbar.langAuto' | 'topbar.langZh' | 'topbar.langEn' }[] = [
  { id: 'auto', key: 'topbar.langAuto' },
  { id: 'zh-CN', key: 'topbar.langZh' },
  { id: 'en', key: 'topbar.langEn' },
];

const motionOptions = [
  { id: 'system', key: 'ambience.motionSystem' },
  { id: 'reduced', key: 'ambience.motionReduced' },
  { id: 'full', key: 'ambience.motionFull' },
] as const satisfies readonly { id: MotionPreference; key: string }[];
const chapterCardOptions = [
  { id: 0, key: 'ambience.chapterOff' },
  { id: 1, key: 'ambience.chapterTop' },
  { id: 2, key: 'ambience.chapterNested' },
] as const satisfies readonly { id: AmbiencePreferences['chapterCardDepth']; key: string }[];
const ambienceToggles = [
  { id: 'delights', key: 'ambience.delights' },
  { id: 'keepAwake', key: 'ambience.keepAwake' },
  { id: 'sectionProgress', key: 'ambience.sectionProgress' },
] as const satisfies readonly { id: keyof AmbiencePreferences; key: string }[];

function AmbienceSettings({ ambience, onChange, onMore }: {
  ambience: AmbiencePreferences;
  onChange: (patch: Partial<AmbiencePreferences>) => void;
  onMore?: () => void;
}) {
  const { t } = useI18n();
  return <div className="ambience-setting">
    <div className="popover-heading">{t('ambience.heading')}</div>
    <div className="ambience-row">
      <span id="ambience-motion-label">{t('ambience.motion')}</span>
      <div className="locale-segments" role="group" aria-labelledby="ambience-motion-label">
        {motionOptions.map(({ id, key }) => <button key={id} type="button" aria-pressed={ambience.motion === id}
          onClick={() => onChange({ motion: id })}>{t(key)}</button>)}
      </div>
    </div>
    {ambienceToggles.map(({ id, key }) => <button key={id} type="button" className="ambience-toggle"
      aria-pressed={ambience[id]} onClick={() => onChange({ [id]: !ambience[id] })}>
      <span className="ambience-switch" aria-hidden="true" />{t(key)}
    </button>)}
    <div className="ambience-row" data-disabled={!ambience.delights || undefined}>
      <span id="ambience-chapter-label">{t('ambience.chapterCards')}</span>
      <div className="locale-segments" role="group" aria-labelledby="ambience-chapter-label">
        {chapterCardOptions.map(({ id, key }) => <button key={id} type="button" disabled={!ambience.delights}
          aria-pressed={ambience.chapterCardDepth === id} onClick={() => onChange({ chapterCardDepth: id })}>{t(key)}</button>)}
      </div>
    </div>
    {onMore && <button type="button" className="ambience-more" aria-haspopup="dialog" onClick={onMore}>
      <SlidersHorizontal aria-hidden="true" />{t('ambience.more')}
    </button>}
  </div>;
}

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><BookOpen /></span>;
}

export const TopBar = memo(function TopBar({
  openPicker, openSearch, openShortcuts, openBackup, onToggleFocusMode, openAmbienceSettings, syncing,
}: {
  openPicker: () => void; openSearch: () => void; openShortcuts: () => void; openBackup: () => void;
  onToggleFocusMode: () => void; openAmbienceSettings?: () => void; syncing?: boolean;
}) {
  const {
    setPreferences, goBack, goForward, closeDocument, openDesk, closeDesk, setLeftTab, splitWindow,
  } = useReaderActions();
  const {
    opened, deskOpen, showDocumentChip, splitDisabled, canGoBack, canGoForward, searchOpen,
    leftSidebarOpen, rightInspectorOpen, theme, fitMode, viewMode, rotation, darkPaperMode, coverPage, storedAmbience,
    keepFigureColors,
  } = useReaderSelector(({ state, canGoBack, canGoForward }) => {
    const { opened, deskOpen, preferences } = state;
    const { leftSidebarOpen, rightInspectorOpen, theme, fitMode, viewMode, rotation } = preferences;
    return {
      opened, deskOpen, showDocumentChip: state.tabs.length < 2, canGoBack, canGoForward,
      splitDisabled: countLeaves(state.windowTree) >= MAX_WINDOWS,
      searchOpen: leftSidebarOpen && state.leftTab === 'search',
      leftSidebarOpen, rightInspectorOpen, theme, fitMode, viewMode, rotation,
      darkPaperMode: resolveDarkPaperMode(preferences), coverPage: Boolean(preferences.doublePageCover),
      storedAmbience: preferences.ambience, keepFigureColors: preferences.keepFigureColors ?? 'images',
    };
  }, shallowEqual);
  const ambience = useMemo(() => resolveAmbience({ ambience: storedAmbience }), [storedAmbience]);
  const autoScrollActive = useAutoScrollActive();
  const { localeSetting, setLocale, t } = useI18n();
  const translations = useTranslationActions();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const reader = deskOpen ? null : opened;
  const readerOpen = Boolean(reader);
  const toolbar = useRef<HTMLElement>(null);
  const toolbarScroll = useRef<HTMLDivElement>(null);
  const activeTheme = themes.find(({ id }) => id === theme) ?? themes[0];
  const ThemeIcon = activeTheme.Icon;
  const toggleSpread = () => setPreferences({ viewMode: viewMode === 'single' ? 'double' : 'single' });
  const toggleCover = () => setPreferences({ doublePageCover: !coverPage });
  const turn = () => setPreferences({ rotation: normalizeRotation(rotation + 90) as Rotation });
  const setTheme = (next: ReadingTheme, origin?: HTMLElement | null) => {
    if (next === theme) {
      // Cancel any pending transition to another theme if the reader clicked back to the current theme.
      abortActiveViewTransition(false);
      return;
    }
    const box = origin?.getBoundingClientRect();
    // The circle grows from the reading theme button; flushSync is used only inside a live view transition.
    runViewTransition((inTransition) => {
      if (inTransition) flushSync(() => setPreferences({ theme: next }));
      else setPreferences({ theme: next });
    }, box && (box.width > 0 || box.height > 0)
      ? { origin: { x: box.left + box.width / 2, y: box.top + box.height / 2 } }
      : undefined);
  };
  const setAmbience = (patch: Partial<AmbiencePreferences>) => setPreferences({ ambience: { ...ambience, ...patch } });

  useLayoutEffect(() => {
    const track = toolbarScroll.current;
    const header = toolbar.current;
    if (track && header) return observeHorizontalScroll(track, header);
  }, [readerOpen]);

  return (
    <header className="top-bar" ref={toolbar}>
      {reader && <div className="top-bar-pin-left mobile-reader-redundant">
        <IconButton label={leftSidebarOpen ? t('topbar.hideNav') : t('topbar.showNav')}
          shortcutHint="Ctrl / ⌘ + \" aria-keyshortcuts="Control+\ Meta+\"
          aria-controls="navigation-sidebar" aria-expanded={leftSidebarOpen}
          onClick={() => setPreferences({ leftSidebarOpen: !leftSidebarOpen })}><PanelLeft /></IconButton>
      </div>}
      <div className="top-bar-scroll-wrap">
        <div className="top-bar-scroll" ref={toolbarScroll}>
          <div className="toolbar-left">
            {opened || deskOpen
              ? <button className="wordmark" type="button" aria-label={t('app.name')} aria-pressed={deskOpen}
                  title={t(deskOpen ? 'welcome.resumeCurrent' : 'topbar.backToDesk')} onClick={deskOpen ? closeDesk : openDesk}>
                  <BrandMark /><span>{t('app.name')}</span>
                </button>
              : <div className="wordmark"><BrandMark /><span>{t('app.name')}</span></div>}
            {reader && showDocumentChip && <>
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
              <IconButton label={t('topbar.historyBack')} disabled={!canGoBack} onClick={() => goBack()}><ArrowLeft /></IconButton>
              <IconButton label={t('topbar.historyForward')} disabled={!canGoForward} onClick={() => goForward()}><ArrowRight /></IconButton>
            </div>
            <TopBarPageNav documentId={reader.docMeta.id} count={reader.docMeta.numPages} />
            <span className="toolbar-divider" />
            <ZoomControls />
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
              {!compactTouchUi && splitActions.map(({ direction, label, hint, Icon }) =>
                <IconButton key={direction} label={t(label)} shortcutHint={hint} disabled={splitDisabled}
                  onClick={() => splitWindow(direction)}><Icon /></IconButton>)}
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
                <button type="button" onClick={() => {
                  dismiss(); requestFitColumn();
                }}><UnfoldHorizontal /> {t('topbar.fitColumn')}</button>
                <button type="button" aria-pressed={viewMode === 'double'} onClick={() => {
                  toggleSpread(); dismiss();
                }}><BookOpenText /> {t('topbar.twoPage')}</button>
                {viewMode === 'double' && <button type="button" aria-pressed={coverPage} onClick={() => {
                  toggleCover(); dismiss();
                }}><BookImage /> {t('topbar.separateCover')}</button>}
                <button type="button" aria-keyshortcuts="R" title={`${t('topbar.rotateCw')} (R)`}
                  onClick={() => { turn(); dismiss(); }}><RotateCw /> {t('topbar.rotateCw')}</button>
                <button type="button" aria-pressed={autoScrollActive} aria-keyshortcuts="Shift+A"
                  title={`${t('autoScroll.label')} (Shift + A)`}
                  onClick={() => { toggleAutoScroll(); dismiss(); }}><ChevronsDown /> {t('autoScroll.label')}</button>
                {!compactTouchUi && splitActions.map(({ direction, label, hint, Icon }) =>
                  <button key={direction} type="button" title={`${t(label)} (${hint})`} disabled={splitDisabled}
                    onClick={() => { splitWindow(direction); dismiss(); }}><Icon /> {t(label)}</button>)}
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
              {(dismiss, getTrigger) => <>
                <div className="popover-heading">{t('topbar.readingTheme')}</div>
                {themes.map(({ id, key }) => (
                  <button key={id} type="button" aria-pressed={theme === id}
                    onClick={(event) => setTheme(id, getTrigger() ?? event.currentTarget)}>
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
                  {darkPaperMode === 'invert' && <>
                    <div className="popover-heading" id="figure-colors-label">{t('topbar.figureColors')}</div>
                    <div className="paper-segments" role="group" aria-labelledby="figure-colors-label">
                      {figureColorModes.map((id) => (
                        <button key={id} type="button" aria-pressed={keepFigureColors === id}
                          onClick={() => setPreferences({ keepFigureColors: id })}>
                          {t(`topbar.figureColors.${id}`)}
                        </button>
                      ))}
                    </div>
                  </>}
                </div>}
                <AmbienceSettings ambience={ambience} onChange={setAmbience} onMore={openAmbienceSettings && (() => {
                  dismiss();
                  openAmbienceSettings();
                })} />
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
            {reader && <IconButton label={t('topbar.focusMode')} shortcutHint="Shift+F" aria-keyshortcuts="Shift+F"
              onClick={onToggleFocusMode}><Maximize2 /></IconButton>}
          </div>
        </div>
      </div>
      {reader && <div className="top-bar-pin-right mobile-reader-redundant">
        <IconButton label={rightInspectorOpen ? t('topbar.hideInspector') : t('topbar.showInspector')}
          shortcutHint="Ctrl / ⌘ + Shift + \" aria-keyshortcuts="Control+Shift+\ Meta+Shift+\"
          aria-controls="reader-inspector" aria-expanded={rightInspectorOpen}
          onClick={() => setPreferences({ rightInspectorOpen: !rightInspectorOpen })}><PanelRight /></IconButton>
      </div>}
    </header>
  );
});

const TopBarPageNav = memo(function TopBarPageNav({ documentId, count }: { documentId: string; count: number }) {
  const { t } = useI18n();
  const { goToPage } = useReaderActions();
  const currentPage = useReaderSelector(({ state }) => state.currentPage);
  const bookmarkActions = useBookmarkActions();
  const readBookmarked = () => bookmarkActions.hasPage(currentPage);
  const pageBookmarked = useSyncExternalStore(bookmarkActions.subscribe, readBookmarked, readBookmarked);

  return <div className="page-navigation">
    <IconButton label={t('topbar.prevPage')} shortcutHint="[" className="page-arrow" disabled={currentPage <= 1}
      onClick={() => goToPage(currentPage - 1, undefined, undefined, true)}><ChevronLeft /></IconButton>
    <span className="goal-ring-host"><PageNumber current={currentPage} count={count} go={goToPage} /><GoalRing /></span>
    <IconButton label={t('topbar.nextPage')} shortcutHint="]" className="page-arrow" disabled={currentPage >= count}
      onClick={() => goToPage(currentPage + 1, undefined, undefined, true)}><ChevronRight /></IconButton>
    <IconButton label={t(pageBookmarked ? 'topbar.removeBookmark' : 'topbar.bookmarkPage')}
      shortcutHint="B" aria-pressed={pageBookmarked}
      onClick={() => void bookmarkActions.togglePage(documentId, currentPage, t('bookmarks.defaultTitle', { page: currentPage }))}>
      <Bookmark fill={pageBookmarked ? 'currentColor' : 'none'} />
    </IconButton>
  </div>;
});

const ZoomControls = memo(function ZoomControls() {
  const { t } = useI18n();
  const { setPreferences, getReaderState } = useReaderActions();
  const { atMinimum, atMaximum } = useReaderSelector(({ state }) => ({
    atMinimum: state.effectiveScale <= MIN_SCALE, atMaximum: state.effectiveScale >= MAX_SCALE,
  }), shallowEqual);
  const zoom = (direction: 1 | -1) => {
    const { effectiveScale, preferences } = getReaderState();
    setPreferences({ fitMode: 'manual', scale: stepScale(effectiveScale, direction, preferences.zoomStepPercent) });
  };
  return <div className="zoom-controls">
    <IconButton label={t('topbar.zoomOut')} shortcutHint="−" disabled={atMinimum} onClick={() => zoom(-1)}><Minus /></IconButton>
    <ZoomMenu />
    <IconButton label={t('topbar.zoomIn')} shortcutHint="+" disabled={atMaximum} onClick={() => zoom(1)}><Plus /></IconButton>
  </div>;
});

const ZoomPercentLabel = memo(function ZoomPercentLabel({ activeWindowId, effectiveScale }: {
  activeWindowId: string | null;
  effectiveScale: number;
}) {
  const liveScale = useSyncExternalStore(subscribeLiveZoom, () => getLiveZoomScale(activeWindowId));
  return <>{Math.round((liveScale ?? effectiveScale) * 100)}%</>;
});

const ZoomMenu = memo(function ZoomMenu() {
  const { setPreferences } = useReaderActions();
  const { activeWindowId, effectiveScale, fitMode, scale, zoomStepPercent, trimMargins } = useReaderSelector(({ state }) => ({
    activeWindowId: state.activeWindowId, trimMargins: Boolean(state.preferences.trimMargins),
    effectiveScale: state.effectiveScale, fitMode: state.preferences.fitMode,
    scale: state.preferences.scale, zoomStepPercent: state.preferences.zoomStepPercent,
  }), shallowEqual);
  const { t } = useI18n();
  const actualSize = fitMode === 'manual' && scale === 1;

  return <Popover className="zoom-menu" label={t('topbar.zoomMenu')}
    trigger={<ZoomPercentLabel activeWindowId={activeWindowId} effectiveScale={effectiveScale} />}>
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
          <button type="button" aria-keyshortcuts="Shift+W" onClick={() => {
            dismiss(); requestFitColumn();
          }}><UnfoldHorizontal /> {t('topbar.fitColumn')} <kbd aria-hidden="true">⇧ W</kbd></button>
          <button type="button" aria-pressed={trimMargins} title={t('topbar.trimMarginsHint')}
            onClick={() => setPreferences({ trimMargins: !trimMargins })}><Crop /> {t('topbar.trimMargins')}</button>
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
        <ZoomStepSetting zoomStep={clampZoomStepPercent(zoomStepPercent)}
          onChange={(percent) => setPreferences({ zoomStepPercent: percent })} />
      </>;
    }}
  </Popover>;
});

function ZoomStepSetting({ zoomStep, onChange }: { zoomStep: number; onChange: (percent: number) => void }) {
  const { t } = useI18n();
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const selectStep = (percent: number) => {
    onChange(clampZoomStepPercent(percent));
    setDraft(null);
  };

  return <div className="zoom-step-setting" role="group" aria-labelledby={`${id}-heading`}>
    <div className="popover-heading" id={`${id}-heading`}>{t('topbar.zoomStep')}</div>
    <div className="zoom-step-presets">
      {ZOOM_STEP_PRESETS.map((preset) => <button key={preset} type="button" aria-pressed={zoomStep === preset}
        onClick={() => selectStep(preset)}>{preset}%</button>)}
    </div>
    <form className="zoom-custom" noValidate onSubmit={(event) => {
      event.preventDefault();
      const percent = event.currentTarget.querySelector('input')!.valueAsNumber;
      if (Number.isFinite(percent)) selectStep(percent);
    }}>
      <label htmlFor={id}>{t('topbar.customZoomStep')}</label>
      <div className="zoom-custom-controls">
        <div className="zoom-percent-field">
          <input id={id} type="number" inputMode="numeric" min={MIN_ZOOM_STEP_PERCENT} max={MAX_ZOOM_STEP_PERCENT} step={1}
            value={draft ?? zoomStep} onChange={(event) => setDraft(event.currentTarget.value)}
            onFocus={(event) => event.currentTarget.select()} />
          <span aria-hidden="true">%</span>
        </div>
        <button type="submit" aria-label={t('topbar.applyZoomStep')}>{t('topbar.applyZoom')}</button>
      </div>
    </form>
  </div>;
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
