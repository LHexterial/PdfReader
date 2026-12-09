import { memo, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Check, ChevronLeft, ChevronRight, Ellipsis, Minus, MoveHorizontal, Plus, Scan, Square } from 'lucide-react';
import { FitColumn, TrimMargins } from '../icons';
import {
  clampScale, clampZoomStepPercent, MAX_SCALE, MAX_ZOOM_STEP_PERCENT, MIN_SCALE, MIN_ZOOM_STEP_PERCENT,
  stepScale, ZOOM_STEP_PRESETS,
} from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useBookmarkActions } from '../../store/useBookmarkStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { DarkPaperMode, KeepFigureColors, ReadingTheme } from '../../types';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { middleEllipsis } from '../../utils/middleEllipsis';
import { platformShortcut } from '../../utils/platformKeys';
import { useSlidingIndicator } from '../../utils/slidingIndicator';
import { IconButton, MenuCheckSlot, MenuSwitch, Popover } from './controls';
import { RollingDigits } from './RollingDigits';
import { AnnotationTools } from '../annotations/AnnotationTools';
import { getLiveZoomScale, subscribeLiveZoom } from '../viewer/scrollActivity';
import { requestFitColumn } from '../viewer/columnView';
import { GoalRing } from '../reading/GoalRing';
import { BookmarkMorph, SidebarToggleMorph, ThemeMorph } from '../icons/morph';
import { themeOptions, useShellActions, useShellCommands } from './shellActions';
import type { ShellAction, ShellActionGroup } from './shellActions';

const menuZoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
const darkPaperModes = ['invert', 'dim', 'white'] as const satisfies readonly DarkPaperMode[];
const figureColorModes = ['off', 'images', 'images-and-charts'] as const satisfies readonly KeepFigureColors[];
/** Groups shown in the "⋯" menu, in order; theme lives in its own popover. */
const menuGroups: readonly ShellActionGroup[] = ['file', 'history', 'view', 'reading', 'windows', 'annotations', 'app'];

export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true">
    <svg viewBox="0 0 40 40" fill="none">
      <path d="M9.5 8.75a2.25 2.25 0 0 1 2.25-2.25H24.5l6 6v18.75a2.25 2.25 0 0 1-2.25 2.25h-16.5a2.25 2.25 0 0 1-2.25-2.25Z"
        stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M24.5 6.5v4a2 2 0 0 0 2 2h4" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M14 17h8M14 21.5h8M14 26h5.5" stroke="currentColor" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
      <rect className="brand-mark-clay" x="25.5" y="16" width="2.5" height="11" rx="1.25" />
    </svg>
  </span>;
}

/** One row of the "⋯" menu or a palette result: icon, label, platform-true shortcut, and why it is disabled. */
export function ActionRow({ action, hint }: { action: ShellAction; hint?: string }) {
  const { Icon } = action;
  return <>
    <Icon aria-hidden="true" />
    <span className="action-label">{action.label}{hint && <small className="action-hint">{hint}</small>}</span>
    <span className="action-end">
      {Boolean(action.badge) && <span className="menu-badge" aria-hidden="true">{action.badge}</span>}
      {action.shortcut && <kbd className="action-kbd">{platformShortcut(action.shortcut)}</kbd>}
      {action.stateKind === 'toggle' && <MenuSwitch on={action.pressed} />}
      {action.stateKind === 'radio' && <MenuCheckSlot selected={action.pressed} />}
    </span>
  </>;
}

function MoreMenu() {
  const { t } = useI18n();
  const actions = useShellActions();
  const reader = useReaderSelector(({ state }) => Boolean(state.opened && !state.deskOpen));
  const visible = actions.filter(({ group, needsDocument }) => menuGroups.includes(group) && (reader || !needsDocument));
  return <Popover className="more-menu" label={t('topbar.more')} trigger={<Ellipsis />}>
    {(dismiss, getTrigger) => menuGroups.map((group) => {
      const items = visible.filter((action) => action.group === group);
      return items.length > 0 && <div className="menu-group" role="group" key={group}>
        {items.map((action) => <button key={action.id} type="button" disabled={action.disabled} aria-label={action.label}
          aria-pressed={action.pressed} aria-keyshortcuts={action.keys} aria-haspopup={action.dialog ? 'dialog' : undefined}
          onClick={(event) => {
            const origin = action.id === 'buffers' ? getTrigger() : event.currentTarget;
            dismiss();
            action.run(origin);
          }}><ActionRow action={action} /></button>)}
      </div>;
    })}
  </Popover>;
}

function ThemeMenu() {
  const { t } = useI18n();
  const commands = useShellCommands();
  const { setPreferences } = useReaderActions();
  const { theme, darkPaperMode, keepFigureColors } = useReaderSelector(({ state }) => ({
    theme: state.preferences.theme, darkPaperMode: resolveDarkPaperMode(state.preferences),
    keepFigureColors: state.preferences.keepFigureColors ?? 'images',
  }), shallowEqual);
  return <Popover label={t('topbar.readingTheme')} className="theme-menu" trigger={<ThemeMorph theme={theme} />}>
    {(dismiss, getTrigger) => <>
      <div className="popover-heading">{t('topbar.readingTheme')}</div>
      <ThemeOptions theme={theme} select={(id, button) => commands?.setTheme(id, getTrigger() ?? button)} />
      {theme === 'dark' && <div className="paper-setting">
        <div className="popover-heading">{t('topbar.paperAppearance')}</div>
        <div className="paper-segments" role="group" aria-label={t('topbar.paperAppearance')}>
          {darkPaperModes.map((id) => <button key={id} type="button" aria-pressed={darkPaperMode === id}
            onClick={() => setPreferences({ darkPaperMode: id })}>{t(`topbar.darkPaper.${id}`)}</button>)}
        </div>
        {darkPaperMode === 'invert' && <>
          <div className="popover-heading" id="figure-colors-label">{t('topbar.figureColors')}</div>
          <div className="paper-segments" role="group" aria-labelledby="figure-colors-label">
            {figureColorModes.map((id) => <button key={id} type="button" aria-pressed={keepFigureColors === id}
              onClick={() => setPreferences({ keepFigureColors: id })}>{t(`topbar.figureColors.${id}`)}</button>)}
          </div>
        </>}
      </div>}
      <div className="menu-group">
        <button type="button" className="ambience-more" aria-haspopup="dialog" onClick={() => {
          dismiss();
          commands?.openSettings('general');
        }}>{t('ambience.more')}</button>
      </div>
    </>}
  </Popover>;
}

function ThemeOptions({ theme, select }: {
  theme: ReadingTheme; select: (id: ReadingTheme, button: HTMLButtonElement) => void;
}) {
  const { t } = useI18n();
  const track = useRef<HTMLDivElement>(null);
  const indicator = useSlidingIndicator(track, '[aria-pressed="true"]', theme);
  return <div className="theme-options indicator-track" ref={track}>
    <span className="sliding-indicator" ref={indicator} data-target={theme} aria-hidden="true" />
    {themeOptions.map(({ id, key }) => <button key={id} type="button" aria-pressed={theme === id}
      onClick={(event) => select(id, event.currentTarget)}>
      <span className={`theme-swatch ${id}`} aria-hidden="true" />{t(key)}
      {theme === id && <Check className="theme-check" aria-hidden="true" />}
    </button>)}
  </div>;
}

export const TopBar = memo(function TopBar({ syncing }: { syncing?: boolean }) {
  const { setPreferences, openDesk, closeDesk } = useReaderActions();
  const commands = useShellCommands();
  const { opened, deskOpen, leftSidebarOpen, rightInspectorOpen } = useReaderSelector(({ state }) => ({
    opened: state.opened, deskOpen: state.deskOpen,
    leftSidebarOpen: state.preferences.leftSidebarOpen, rightInspectorOpen: state.preferences.rightInspectorOpen,
  }), shallowEqual);
  const { t } = useI18n();
  const { compactTouchUi } = useSyncExternalStore(subscribeRuntimeViewport, getRenderBudget);
  const reader = deskOpen ? null : opened;

  return (
    <header className="top-bar" data-syncing={syncing || undefined}>
      <div className="top-bar-start">
        {reader && <IconButton className="mobile-reader-redundant sidebar-toggle"
          label={leftSidebarOpen ? t('topbar.hideNav') : t('topbar.showNav')}
          shortcutHint={platformShortcut('Ctrl / ⌘ + \\')} aria-keyshortcuts="Control+\ Meta+\"
          aria-controls="navigation-sidebar" aria-expanded={leftSidebarOpen} aria-pressed={leftSidebarOpen}
          onClick={() => setPreferences({ leftSidebarOpen: !leftSidebarOpen })}><SidebarToggleMorph open={leftSidebarOpen} /></IconButton>}
        {opened || deskOpen
          ? <button className="wordmark" type="button" aria-label={t('app.name')} aria-pressed={deskOpen}
              title={t(deskOpen ? 'welcome.resumeCurrent' : 'topbar.backToDesk')} onClick={commands?.toggleDesk ?? (deskOpen ? closeDesk : openDesk)}>
              <BrandMark />{!reader && <span>{t('app.name')}</span>}
            </button>
          : <div className="wordmark"><BrandMark /><span>{t('app.name')}</span></div>}
        {reader && <h1 className="document-title" title={reader.docMeta.name} aria-label={reader.docMeta.name}>
          <span>{middleEllipsis(reader.docMeta.name, 72)}</span>
        </h1>}
      </div>

      {reader && <div className="top-bar-center">
        <div className="page-pill" role="group" aria-label={t('topbar.pageZoomGroup')}>
          <TopBarPageNav documentId={reader.docMeta.id} count={reader.docMeta.numPages} />
          <span className="pill-divider" aria-hidden="true" />
          <ZoomControls />
        </div>
      </div>}

      <div className="top-bar-end">
        {reader && compactTouchUi && <AnnotationTools opened={reader} />}
        <ThemeMenu />
        {reader && <IconButton className="mobile-reader-redundant"
          label={rightInspectorOpen ? t('topbar.hideInspector') : t('topbar.showInspector')}
          shortcutHint={platformShortcut('Ctrl / ⌘ + Shift + \\')} aria-keyshortcuts="Control+Shift+\ Meta+Shift+\"
          aria-controls="reader-inspector" aria-expanded={rightInspectorOpen} aria-pressed={rightInspectorOpen}
          onClick={() => setPreferences({ rightInspectorOpen: !rightInspectorOpen })}>
          <SidebarToggleMorph open={rightInspectorOpen} side="right" />
        </IconButton>}
        <MoreMenu />
      </div>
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
    <IconButton label={t(pageBookmarked ? 'topbar.removeBookmark' : 'topbar.bookmarkPage')} className="page-bookmark"
      shortcutHint="B" aria-pressed={pageBookmarked}
      onClick={() => void bookmarkActions.togglePage(documentId, currentPage, t('bookmarks.defaultTitle', { page: currentPage }))}>
      <BookmarkMorph on={pageBookmarked} />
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
    <IconButton label={t('topbar.zoomOut')} shortcutHint="−" className="zoom-step" disabled={atMinimum} onClick={() => zoom(-1)}><Minus /></IconButton>
    <ZoomMenu />
    <IconButton label={t('topbar.zoomIn')} shortcutHint="+" className="zoom-step" disabled={atMaximum} onClick={() => zoom(1)}><Plus /></IconButton>
  </div>;
});

const ZoomPercentLabel = memo(function ZoomPercentLabel({ activeWindowId, effectiveScale }: {
  activeWindowId: string | null;
  effectiveScale: number;
}) {
  const liveScale = useSyncExternalStore(subscribeLiveZoom, () => getLiveZoomScale(activeWindowId));
  return <RollingDigits value={`${Math.round((liveScale ?? effectiveScale) * 100)}%`} />;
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
          }}><MoveHorizontal /> {t('topbar.fitWidth')}
            <span className="action-end"><kbd aria-hidden="true">W</kbd><MenuCheckSlot selected={fitMode === 'fit-width'} /></span>
          </button>
          <button type="button" aria-pressed={fitMode === 'fit-page'} aria-keyshortcuts="F" onClick={() => {
            setPreferences({ fitMode: 'fit-page' }); dismiss();
          }}><Scan /> {t('topbar.fitPage')}
            <span className="action-end"><kbd aria-hidden="true">F</kbd><MenuCheckSlot selected={fitMode === 'fit-page'} /></span>
          </button>
          <button type="button" aria-keyshortcuts="Shift+W" onClick={() => {
            dismiss(); requestFitColumn();
          }}><FitColumn /> {t('topbar.fitColumn')} <kbd aria-hidden="true">{platformShortcut('Shift + W')}</kbd></button>
          <button type="button" aria-pressed={trimMargins} title={t('topbar.trimMarginsHint')}
            onClick={() => setPreferences({ trimMargins: !trimMargins })}>
            <TrimMargins /> {t('topbar.trimMargins')} <span className="action-end"><MenuSwitch on={trimMargins} /></span>
          </button>
          <button type="button" aria-pressed={actualSize} aria-keyshortcuts="Control+0 Meta+0 0" onClick={() => setScale(1)}>
            <Square /> {t('topbar.actualSize')}
            <span className="action-end">
              <kbd aria-hidden="true">{platformShortcut('Ctrl / ⌘ 0')}</kbd><MenuCheckSlot selected={actualSize} />
            </span>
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
  const [focused, setFocused] = useState(false);
  return <form className="page-field" onSubmit={(event) => {
    event.preventDefault();
    if (draft?.trim()) go(Number(draft));
    setDraft(null);
    event.currentTarget.querySelector('input')?.blur();
  }}>
    <span className="page-current"><input id="reader-page-number" aria-label={t('topbar.pageNumber')} aria-keyshortcuts="Control+G Meta+G"
      type="text" inputMode="numeric" autoComplete="off"
      style={{ width: `calc(${Math.max(2, String(count).length)}ch + 2 * var(--space-1))` }} value={draft ?? current}
      onFocus={(event) => { setFocused(true); event.currentTarget.select(); }}
      onChange={(event) => setDraft(event.target.value.replace(/[^0-9]/g, ''))}
      onBlur={() => { setFocused(false); setDraft(null); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.blur();
      }} />
      <RollingDigits value={String(current)} enabled={!focused} overlay />
    </span>
    <span aria-label={t('topbar.ofPages', { count })}>/ {count}</span>
  </form>;
}
