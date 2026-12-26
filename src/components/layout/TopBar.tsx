import { lazy, memo, Suspense, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentType, KeyboardEvent, MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { PanelRightDashed, BookOpen, Check, ChevronLeft, ChevronRight, Columns2, Ellipsis, Minus, MoveHorizontal, Plus, Scan, Square } from 'lucide-react';
import { FitColumn, TrimMargins } from '../icons';
import {
  clampScale, clampZoomStepPercent, MAX_SCALE, MAX_ZOOM_STEP_PERCENT, MIN_SCALE, MIN_ZOOM_STEP_PERCENT,
  stepScale, ZOOM_STEP_PRESETS,
} from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { getRenderBudget, subscribeRuntimeViewport } from '../../platform/runtime';
import { useBookmarkActions } from '../../store/useBookmarkStore';
import { shallowEqual, useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { DarkPaperMode, KeepFigureColors, ReadingTheme } from '../../types';
import { resolveDarkPaperMode } from '../../utils/darkPaperMode';
import { MiddleEllipsisText } from './MiddleEllipsisText';
import { platformShortcut } from '../../utils/platformKeys';
import { useMediaQuery } from '../../utils/useMediaQuery';
import { useSlidingIndicator } from '../../utils/slidingIndicator';
import { panelSize } from '../../utils/positioning';
import { Presence, usePresenceClosing } from '../../utils/presence';
import { getActiveReader } from '../../utils/readerDom';
import { IconButton, MenuCheckSlot, MenuSwitch, Popover, useBottomScrollShade } from './controls';
import { AnnotationTools } from '../annotations/AnnotationTools';
import { getLiveZoomScale, subscribeLiveZoom } from '../viewer/scrollActivity';
import { requestFitColumn } from '../viewer/columnView';
import { GoalRing } from '../reading/GoalRing';
import { BookmarkMorph, SidebarToggleMorph, ThemeMorph } from '../icons/morph';
import { themeOptions, useShellActions, useShellCommands } from './shellActions';
import type { ShellAction } from './shellActions';

const menuZoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
const darkPaperModes = ['invert', 'dim', 'white'] as const satisfies readonly DarkPaperMode[];
const figureColorModes = ['off', 'images', 'images-and-charts'] as const satisfies readonly KeepFigureColors[];
const fitModes = ['fit-width', 'fit-page', 'fit-column'] as const;
// Phase 28 · registry rows (Second pass, Placeholders) and their icons load with the menu (brief §4.3).
const RollingDigits = lazy(() => import('./RollingDigits').then(({ RollingDigits }) => ({ default: RollingDigits })));

const loadCommandRows = () => import('./CommandMenuRows');
const CommandMenuRows = lazy(loadCommandRows);
type TriggerIcon = ComponentType<{ 'aria-hidden'?: 'true' }>;
const submenus = {
  'reading-aids': { label: 'menu.readingAids', Icon: BookOpen, items: ['lamp', 'ruler', 'auto-scroll', 'gloss', 'focus', 'bookmark', 'margin-notes', 'skim'] },
  placeholders: { label: 'placeholder.menu', Icon: null, items: [] },
  windows: { label: 'menu.windows', Icon: Columns2, items: ['split-vertical', 'split-horizontal'] },
} as const;
type SubmenuId = keyof typeof submenus;
/** Ways of reading take over the page and its keys, and auto-scroll waits while a menu is open: they close the menu. */
const readingModes = new Set(['focus', 'auto-scroll', 'skim', 'second-pass']);
/** A setting keeps the menu open, so several can be changed in one go. */
const keepsMenuOpen = ({ id, stateKind }: ShellAction) =>
  (Boolean(stateKind) || id === 'fit-column' || id === 'rotate') && !readingModes.has(id);
const menuLayout = {
  document: ['open', 'buffers', 'export'],
  find: ['find', 'palette'],
  view: ['sidebar', 'inspector', 'two-page', 'cover', 'trim-margins', 'rotate'],
  submenus: ['reading-aids', 'placeholders', 'windows'],
  app: ['customize-toolbar', 'settings'],
} as const;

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

function MoreMenu({ compactTouchUi }: { compactTouchUi: boolean }) {
  const { t } = useI18n();
  const actions = useShellActions();
  const reader = useReaderSelector(({ state }) => Boolean(state.opened && !state.deskOpen));
  const available = new Map(actions.filter(({ needsDocument }) => reader || !needsDocument).map((action) => [action.id, action]));
  return <Popover className="more-menu" label={t('topbar.more')} trigger={<Ellipsis />}>
    {(dismiss, getTrigger, { id, open }) => <MoreMenuRows actions={available} owner={id} open={open} reader={reader}
      compactTouchUi={compactTouchUi} dismiss={dismiss} getTrigger={getTrigger} />}
  </Popover>;
}

function MoreMenuRows({ actions, owner, open, reader, compactTouchUi, dismiss, getTrigger }: {
  actions: Map<string, ShellAction>; owner: string; open: boolean; reader: boolean; compactTouchUi: boolean;
  dismiss: () => void; getTrigger: () => HTMLButtonElement | null;
}) {
  const { t } = useI18n();
  const [submenu, setSubmenu] = useState<{ id: SubmenuId; trigger: HTMLButtonElement; focus: boolean } | null>(null);
  const [columnView, setColumnView] = useState(false);
  if (!open && submenu) setSubmenu(null);

  useLayoutEffect(() => {
    if (!open || !reader) return;
    if (window.matchMedia?.(previewQuery).matches) void loadAidPreview();
    void loadCommandRows();
    const workspace = getActiveReader()?.closest('.workspace');
    const update = () => setColumnView(getActiveReader()?.dataset.columnView === 'on');
    update();
    if (!workspace) return;
    const observer = new MutationObserver(update);
    observer.observe(workspace, { subtree: true, attributes: true, attributeFilter: ['data-column-view', 'data-active-window'] });
    return () => observer.disconnect();
  }, [open, reader]);

  const closeSubmenu = () => setSubmenu(null);
  function run(action: ShellAction, event: MouseEvent<HTMLButtonElement>) {
    const origin = action.id === 'buffers' ? getTrigger() : event.currentTarget;
    if (!keepsMenuOpen(action)) dismiss();
    action.run(origin);
  }
  function rows(ids: readonly string[]) {
    return ids.flatMap((id) => {
      const action = actions.get(id);
      return action ? [<button key={id} type="button" disabled={action.disabled} aria-label={action.label}
        data-tip={action.disabled ? action.label : undefined}
        data-tip-detail={action.disabled && id === 'buffers' ? t('tip.disabledNoDocument') : undefined}
        aria-pressed={action.pressed} aria-keyshortcuts={action.keys} aria-haspopup={action.dialog ? 'dialog' : undefined}
        onPointerEnter={closeSubmenu} onKeyDown={navigateMoreMenu} onClick={(event) => run(action, event)}>
        <ActionRow action={action} />
      </button>] : [];
    });
  }

  return <>
    <div className="menu-group" role="group">
      {rows(compactTouchUi ? [...menuLayout.document, 'close'] : menuLayout.document)}
    </div>
    <div className="menu-group" role="group">{rows(menuLayout.find)}</div>
    {reader && <>
      <div className="menu-group" role="group">
        <div className="menu-fit-row" role="group" aria-label={t('menu.fitGroup')} onPointerEnter={closeSubmenu}>
          {fitModes.map((id) => {
            const action = actions.get(id);
            if (!action) return null;
            return <IconButton key={id} label={action.label} shortcutHint={action.shortcut && platformShortcut(action.shortcut)}
              disabled={action.disabled} aria-pressed={id === 'fit-column' ? columnView : !columnView && action.pressed}
              aria-keyshortcuts={action.keys} onKeyDown={navigateMoreMenu} onClick={(event) => run(action, event)}>
              <action.Icon aria-hidden="true" />
            </IconButton>;
          })}
        </div>
        {rows(menuLayout.view)}
      </div>
      <div className="menu-group" role="group">
        {menuLayout.submenus.filter((id) => id === 'placeholders' || submenus[id].items.some((item) => actions.has(item))).map((id) => {
          const { label, Icon } = submenus[id];
          const expanded = submenu?.id === id;
          const submenuId = `${owner}-${id}`;
          const show = (trigger: HTMLButtonElement, focus: boolean) => setSubmenu({ id, trigger, focus });
          const trigger = (Glyph: TriggerIcon) => <button key={id} type="button" aria-expanded={expanded} aria-controls={expanded ? submenuId : undefined}
            onPointerEnter={(event) => { if (event.pointerType !== 'touch') show(event.currentTarget, false); }}
            onClick={(event) => show(event.currentTarget, false)}
            onKeyDown={(event) => {
              if (event.altKey || event.ctrlKey || event.metaKey) return;
              if (['ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) {
                event.preventDefault();
                show(event.currentTarget, true);
              } else {
                navigateMoreMenu(event);
              }
            }}>
            <Glyph aria-hidden="true" /><span className="action-label">{t(label)}</span><ChevronLeft aria-hidden="true" />
          </button>;
          // Phase 28 · the Placeholders row and its icon come with the registry rows, once its commands are in menus.
          return Icon ? trigger(Icon) : <Suspense key={id} fallback={null}><CommandMenuRows kind="trigger" trigger={trigger} /></Suspense>;
        })}
      </div>
    </>}
    <div className="menu-group" role="group">{rows(menuLayout.app)}</div>
    {createPortal(<Presence show={open && reader && !!submenu}>
      {submenu && <MoreSubmenu key={submenu.id} id={`${owner}-${submenu.id}`} owner={owner}
        label={t(submenus[submenu.id].label)} trigger={submenu.trigger} focus={submenu.focus} close={closeSubmenu}
        actions={submenus[submenu.id].items.flatMap((id) => actions.get(id) ?? [])} run={run} />}
    </Presence>, getTrigger()?.closest('.app-shell') ?? document.body)}
  </>;
}

function navigateMoreMenu(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const button = event.currentTarget;
  const fitRow = button.closest('.menu-fit-row');
  const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
  if (!vertical && !(sideways && fitRow)) return;
  const scope = sideways ? fitRow : button.closest('.float-scroll');
  const selector = sideways ? 'button:not(:disabled)' : '.menu-group > button:not(:disabled), .menu-group > .menu-fit-row';
  const rows = Array.from(scope?.querySelectorAll<HTMLElement>(selector) ?? []);
  const index = rows.findIndex((row) => row === (vertical && fitRow ? fitRow : button));
  if (index < 0) return;
  const step = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1;
  const next = rows[(index + step + rows.length) % rows.length];
  event.preventDefault();
  (next.querySelector<HTMLElement>('button[aria-pressed="true"]:not(:disabled)')
    ?? next.querySelector<HTMLElement>('button:not(:disabled)') ?? next).focus();
}

const previewQuery = '(hover: hover) and (pointer: fine) and (min-height: 640px)';
const loadAidPreview = () => import('./AidPreview');
const AidPreview = lazy(loadAidPreview);
export type ReadingAidId = typeof submenus['reading-aids']['items'][number];
/** The aids the Reading aids preview draws: the menu's own, plus Phase 28's Second pass row. */
export type PreviewAidId = ReadingAidId | 'second-pass';
// The original button aids remain distinct from the binary switches.
export type AidId = Exclude<ReadingAidId, 'margin-notes' | 'skim'>;

function MoreSubmenu({ id, owner, label, trigger, focus, close, actions, run }: {
  id: string; owner: string; label: string; trigger: HTMLButtonElement; focus: boolean; close: () => void;
  actions: ShellAction[]; run: (action: ShellAction, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const { t } = useI18n();
  const closing = usePresenceClosing();
  const aids = id === `${owner}-reading-aids`;
  const matches = useMediaQuery(previewQuery);
  const [showPreview] = useState(aids && matches);
  const [selected, setSelected] = useState(() => (actions.find((action) => !action.disabled) ?? actions[0])?.id as PreviewAidId);
  // 'auto-scroll' → aids.preview.autoScroll, 'second-pass' → aids.preview.secondPass.
  const caption = (aid: PreviewAidId) => t(`aids.preview.${aid.replace(/-./, (dash) => dash[1].toUpperCase())}` as MessageKey);
  const panel = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useBottomScrollShade(content, true);
  useLayoutEffect(() => {
    const element = panel.current;
    const parent = trigger.closest('.more-menu-panel');
    const scroller = trigger.closest('.float-scroll');
    if (closing || !element || !parent || !scroller) return;
    const viewport = window.visualViewport;
    const position = () => {
      const minX = (viewport?.offsetLeft ?? 0) + 8;
      const minY = (viewport?.offsetTop ?? 0) + 8;
      const width = Math.max(0, (viewport?.width ?? window.innerWidth) - 16);
      const height = Math.max(0, (viewport?.height ?? window.innerHeight) - 16);
      element.style.setProperty('--popover-max-width', `${width}px`);
      element.style.maxHeight = `${height}px`;
      const size = panelSize(element);
      const anchor = parent.getBoundingClientRect();
      const left = anchor.left - size.width;
      const right = anchor.right;
      const preferred = left >= minX || right + size.width > minX + width ? left : right;
      element.dataset.side = preferred === left ? 'left' : 'right';
      element.style.left = `${Math.max(minX, Math.min(preferred, minX + width - size.width))}px`;
      element.style.top = `${Math.max(minY, Math.min(trigger.getBoundingClientRect().top, minY + height - size.height))}px`;
    };
    position();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(parent);
    observer?.observe(element);
    window.addEventListener('resize', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    parent.addEventListener('transitionend', position);
    scroller.addEventListener('scroll', position);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      parent.removeEventListener('transitionend', position);
      scroller.removeEventListener('scroll', position);
    };
  }, [trigger, closing]);
  useLayoutEffect(() => {
    if (focus && !closing) content.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [focus, closing]);

  return <div ref={panel} id={id} data-popover-owner={owner} role="group" aria-label={label}
    className="popover-panel shell-menu float-rise more-submenu-panel"
    onKeyDown={(event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowRight' || event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        trigger.focus();
        close();
      }
    }}>
    <div className="float-scroll scroll-area" ref={content}>
      <div className="menu-group">{actions.map((action) => {
        const aid = action.id as ReadingAidId;
        const binary = aid === 'margin-notes' || aid === 'skim';
        const description = aids ? `${id}-${aid}` : undefined;
        const preview = showPreview ? () => setSelected(aid) : undefined;
        return <button key={action.id} type="button" disabled={action.disabled}
          role={binary ? 'switch' : undefined} aria-checked={binary ? action.pressed : undefined}
          aria-label={action.label} aria-pressed={binary ? undefined : action.pressed} aria-keyshortcuts={action.keys}
          aria-describedby={description} onPointerEnter={preview} onFocus={preview}
          onKeyDown={navigateMoreMenu} onClick={(event) => run(action, event)}>
          <ActionRow action={action} />
          {description && <span id={description} className="visually-hidden">{caption(aid)}</span>}
        </button>;
      })}
      <Suspense fallback={null}>
        <CommandMenuRows kind={aids ? 'second-pass' : id === `${owner}-windows` ? 'windows' : 'placeholders'} Row={ActionRow} describedBy={aids ? id : undefined}
          focus={focus && !actions.length} run={run} onKeyDown={navigateMoreMenu}
          onPreview={showPreview ? () => setSelected('second-pass') : undefined} />
      </Suspense></div>
    </div>
    <span className="popover-bottom-shade" aria-hidden="true" />
    {showPreview && <div className="aid-preview" aria-hidden="true">
      <Suspense fallback={null}><AidPreview key={selected} aid={selected} caption={caption(selected)} /></Suspense>
    </div>}
  </div>;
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
          <div className="choice-buttons" role="group" aria-labelledby="figure-colors-label">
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
              data-tip={t(deskOpen ? 'welcome.resumeCurrent' : 'topbar.backToDesk')} onClick={commands?.toggleDesk ?? (deskOpen ? closeDesk : openDesk)}>
              <BrandMark />{!reader && <span>{t('app.name')}</span>}
            </button>
          : <div className="wordmark"><BrandMark /><span>{t('app.name')}</span></div>}
        {reader && <h1 className="document-title" data-tip={reader.docMeta.name} aria-label={reader.docMeta.name}>
          <MiddleEllipsisText name={reader.docMeta.name} />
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
        {/* The inspector toggle leads the group, and the desk keeps its slot empty: theme and More never move. */}
        {reader
          ? <IconButton className="mobile-reader-redundant"
              label={rightInspectorOpen ? t('topbar.hideInspector') : t('topbar.showInspector')}
              shortcutHint={platformShortcut('Ctrl / ⌘ + Shift + \\')} aria-keyshortcuts="Control+Shift+\ Meta+Shift+\"
              aria-controls="reader-inspector" aria-expanded={rightInspectorOpen} aria-pressed={rightInspectorOpen}
              onClick={() => setPreferences({ rightInspectorOpen: !rightInspectorOpen })}>
              <SidebarToggleMorph open={rightInspectorOpen} side="right" />
            </IconButton>
          : <span className="top-bar-slot" />}
        <ThemeMenu />
        <MoreMenu compactTouchUi={compactTouchUi} />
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
      data-tip-detail={currentPage <= 1 ? t('tip.firstPage') : undefined}
      onClick={() => goToPage(currentPage - 1, undefined, undefined, true)}><ChevronLeft /></IconButton>
    <span className="goal-ring-host"><PageNumber key={documentId} current={currentPage} count={count} go={goToPage} /><GoalRing /></span>
    <IconButton label={t('topbar.nextPage')} shortcutHint="]" className="page-arrow" disabled={currentPage >= count}
      data-tip-detail={currentPage >= count ? t('tip.lastPage') : undefined}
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
    <IconButton label={t('topbar.zoomOut')} shortcutHint="−" className="zoom-step" disabled={atMinimum}
      data-tip-detail={atMinimum ? t('tip.minZoom') : undefined} onClick={() => zoom(-1)}><Minus /></IconButton>
    <ZoomMenu />
    <IconButton label={t('topbar.zoomIn')} shortcutHint="+" className="zoom-step" disabled={atMaximum}
      data-tip-detail={atMaximum ? t('tip.maxZoom') : undefined} onClick={() => zoom(1)}><Plus /></IconButton>
  </div>;
});

const ZoomPercentLabel = memo(function ZoomPercentLabel({ activeWindowId, effectiveScale }: {
  activeWindowId: string | null;
  effectiveScale: number;
}) {
  const liveScale = useSyncExternalStore(subscribeLiveZoom, () => getLiveZoomScale(activeWindowId));
  const value = `${Math.round((liveScale ?? effectiveScale) * 100)}%`;
  return <Suspense fallback={value}><RollingDigits value={value} /></Suspense>;
});

const ZoomMenu = memo(function ZoomMenu() {
  const { setPreferences } = useReaderActions();
  const { activeWindowId, effectiveScale, fitMode, scale, zoomStepPercent, trimMargins, notesRoom } = useReaderSelector(({ state }) => ({
    activeWindowId: state.activeWindowId, notesRoom: !!state.preferences.notesRoom, trimMargins: Boolean(state.preferences.trimMargins),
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
          <button type="button" aria-pressed={trimMargins} data-tip={t('topbar.trimMarginsHint')}
            onClick={() => setPreferences({ trimMargins: !trimMargins })}>
            <TrimMargins /> {t('topbar.trimMargins')} <span className="action-end"><MenuSwitch on={trimMargins} /></span>
          </button>
          <button type="button" aria-pressed={notesRoom} data-tip={t('zoom.roomForNotesHint')}
            onClick={() => setPreferences({ notesRoom: !notesRoom })}>
            <PanelRightDashed /> {t('zoom.roomForNotes')} <span className="action-end"><MenuSwitch on={notesRoom} /></span>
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
    <div className="choice-buttons zoom-step-presets">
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

const PageFinder = lazy(() => import('./PageFinder'));

export function PageNumber(props: { current: number; count: number; go: ReturnType<typeof useReaderActions>['goToPage'] }) {
  const { current, count, go } = props;
  const { t } = useI18n();
  const [draft, setDraft] = useState<string>();
  const listId = useId();
  const [field, setField] = useState<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  return <form className="page-field" onSubmit={event => {
    event.preventDefault();
    if (!focused && draft && /^\d+$/.test(draft)) { go(Number(draft)); setDraft(undefined); }
  }}>
    <span className="page-current"><input ref={setField} id="reader-page-number" aria-label={t('topbar.pageNumber')}
      role={focused ? 'combobox' : undefined} aria-expanded={focused || undefined}
      aria-controls={focused ? listId : undefined} aria-autocomplete={focused ? 'list' : undefined}
      aria-keyshortcuts="Control+G Meta+G" type="text" inputMode="text" autoComplete="off"
      style={{ width: `calc(${Math.max(2, String(count).length)}ch + 2 * var(--space-1))` }}
      value={draft ?? current} onChange={event => setDraft(event.target.value)}
      onFocus={event => { setFocused(true); event.currentTarget.select(); }}
      onBlur={() => { setFocused(false); setDraft(undefined); }} />
      <Suspense fallback={null}><RollingDigits value={String(current)} enabled={!focused} overlay /></Suspense>
    </span>
    <span aria-label={t('topbar.ofPages', { count })}>/ {count}</span>
    {field && <Suspense fallback={null}><PageFinder {...props} id={listId} field={field} open={focused}
      query={draft ?? String(current)} complete={setDraft} /></Suspense>}
  </form>;
}
