import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Download, Ellipsis, Highlighter, LoaderCircle, MousePointer2, Redo2, SquareDashed, StickyNote, Undo2 } from 'lucide-react';
import { useSlidingIndicator } from '../../utils/slidingIndicator';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { formatLocalizedMessage, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useHistoryStore, useOptionalHistoryActions } from '../../store/useHistoryStore';
import type { OpenDocument } from '../../store/readerState';
import { useVocabActions, useVocabStore } from '../../store/useVocabStore';
import type { AnnotationTool } from '../../types';
import { PresenceFrame, usePresence } from '../../utils/presence';
import { panelSize, positionPopover } from '../../utils/positioning';
import { InlineGloss, RegionRecognize } from '../icons';
import { ToolbarAdd, ToolbarCustomize } from '../icons/phase17';
import { DISMISS_POPOVERS_EVENT, dismissPopovers, IconButton, MenuCheckSlot, MenuSwitch, Popover, useBottomScrollShade } from '../layout/controls';
import { ToastPortal } from '../layout/ToastHost';
import { useShellActions, useShellCommands } from '../layout/shellActions';
import { useColorName } from '../../store/meaningsView';
import { ColorDot } from './ColorDot';
import { MeaningsSwitch } from './MeaningsSwitch';
import { useRestoreToolbar } from './useRestoreToolbar';
import { DEFAULT_TOOLBAR_ITEMS, isDefaultToolbar, MAX_TOOLBAR_VISIBLE, TOOLBAR_CATALOG } from './toolbarRegistry';

export const annotationToolLabels = {
  select: 'annot.toolSelect', area: 'annot.toolArea', 'area-ai': 'phase7.areaTool', note: 'annot.toolNote',
} satisfies Record<AnnotationTool, MessageKey>;
const modeIcons = { select: MousePointer2, area: SquareDashed, 'area-ai': RegionRecognize, note: StickyNote };
const historyTools = [
  { id: 'undo', Icon: Undo2, label: 'history.undo', title: 'history.undoTitle',
    shortcut: 'Ctrl / ⌘ + Z', keys: 'Control+Z Meta+Z' },
  { id: 'redo', Icon: Redo2, label: 'history.redo', title: 'history.redoTitle',
    shortcut: 'Ctrl / ⌘ + Shift + Z', keys: 'Control+Shift+Z Meta+Shift+Z Control+Y' },
] as const;

interface ToolbarAction {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  pressed?: boolean;
  stateKind?: 'radio' | 'toggle';
  keys?: string;
  title?: string;
  detail?: string;
  shortcut?: string;
  run?: (origin?: HTMLElement) => void;
  doubleClick?: () => void;
}

export function useAnnotationToolbar(opened: OpenDocument, focused: boolean) {
  const { t } = useI18n();
  const colorName = useColorName();
  const { activeTool, activeColor, ready, exporting, exportFeedback, error } = useAnnotationStore();
  const annotations = useAnnotationActions();
  const history = useOptionalHistoryActions();
  const { canUndo, canRedo, busy, undoLabel, redoLabel } = useHistoryStore();
  const { showInlineGloss } = useVocabStore();
  const vocab = useVocabActions();
  const ExportIcon = exporting ? LoaderCircle : Download;
  const status = exporting ? t('annot.exportingPdf') : exportFeedback ? t(exportFeedback)
    : error && formatLocalizedMessage(t, error);
  const buttons: Record<string, ToolbarAction> = {
    color: { label: t('annot.activeColor', { color: colorName(activeColor) }),
      icon: <ColorDot color={activeColor} decorative /> },
    gloss: { label: t('annot.inlineGloss'), icon: <InlineGloss />, pressed: showInlineGloss, stateKind: 'toggle',
      run: () => vocab.setInlineGloss(!showInlineGloss) },
    export: { label: t('annot.exportPdf'), disabled: !ready || exporting,
      icon: <ExportIcon className={exporting ? 'spinner' : undefined} />, run: () => void annotations.exportPdf(opened) },
    divider: { label: t('toolbar.divider'), icon: <ToolbarAdd /> },
  };

  for (const { id, Icon, label: labelKey, title, shortcut, keys } of historyTools) {
    const action = id === 'undo' ? undoLabel : redoLabel;
    const label = t(labelKey);
    buttons[id] = {
      label, icon: <Icon />, keys, disabled: busy || !(id === 'undo' ? canUndo : canRedo),
      detail: !action && !busy ? t(id === 'undo' ? 'tip.noUndo' : 'tip.noRedo') : undefined,
      title: action ? t(title, { action: t(action.key, action.params) }) : label, shortcut,
      run: async () => {
        await annotations.flushComments(opened.docMeta.id);
        await history?.[id](opened.docMeta.id);
      },
    };
  }
  for (const id of Object.keys(modeIcons) as AnnotationTool[]) {
    const Icon = modeIcons[id];
    buttons[id] = {
      label: t(annotationToolLabels[id]), icon: <Icon />, disabled: !ready || (id !== 'select' && focused),
      pressed: activeTool === id, stateKind: 'radio', run: () => annotations.setTool(id),
      doubleClick: id === 'select' ? undefined : () => {
        annotations.setTool(id);
        annotations.setToolLocked(true);
      },
    };
  }

  const colors = (dismiss?: () => void) => annotationColorOptions.map((color) => <ColorDot key={color}
    color={color} disabled={!ready} aria-pressed={activeColor === color}
    onClick={() => { annotations.setColor(color); dismiss?.(); }} />);

  return { buttons, colors, status, compactActive: activeTool !== 'select' || showInlineGloss };
}

export function useToolbarActions(annotationActions: Record<string, ToolbarAction>) {
  const actions = { ...annotationActions };
  for (const { id, Icon, label, disabled, keys, shortcut, pressed, stateKind, run } of useShellActions(true)) {
    if (id === 'export' || !TOOLBAR_CATALOG.has(id)) continue;
    actions[id] = { icon: <Icon />, label, disabled, keys, pressed, stateKind, run, shortcut };
  }
  return actions;
}

type AnnotationToolbar = ReturnType<typeof useAnnotationToolbar>;

function ToolbarButton({ item, mode }: { item: ToolbarAction; mode?: string }) {
  return <IconButton label={item.label} data-tip={item.title ?? item.label} data-tip-detail={item.detail}
    shortcutHint={item.shortcut} aria-keyshortcuts={item.keys}
    disabled={item.disabled} aria-pressed={item.pressed} data-tool-mode={mode} onClick={(event) => item.run?.(event.currentTarget)}
    onDoubleClick={item.doubleClick}>{item.icon}</IconButton>;
}

function MenuAction({ item, run }: { item: ToolbarAction; run: () => void }) {
  return <button type="button" disabled={item.disabled} aria-pressed={item.pressed} onClick={run}>
    {item.icon}{item.label}
    {item.stateKind && <span className="action-end">
      {item.stateKind === 'radio' ? <MenuCheckSlot selected={item.pressed} /> : <MenuSwitch on={item.pressed} />}
    </span>}
  </button>;
}

function ColorMenu({ toolbar }: { toolbar: AnnotationToolbar }) {
  const { label, icon } = toolbar.buttons.color;
  return <Popover className="annotation-color-menu" label={label} trigger={icon}>
    {(dismiss) => <MeaningsSwitch>{(edit) => <><div className="toolbar-colors">{toolbar.colors(dismiss)}</div>{edit}</>}</MeaningsSwitch>}
  </Popover>;
}

function DefaultTools({ toolbar, indicator }: { toolbar: AnnotationToolbar; indicator: ReactNode }) {
  const { t } = useI18n();
  const { buttons, colors, compactActive } = toolbar;
  const menuAction = (id: string, dismiss: () => void) => <MenuAction key={id} item={buttons[id]} run={() => {
    buttons[id].run?.();
    dismiss();
  }} />;
  return <>
    <div className="toolbar-history-actions">
      {indicator}
      {historyTools.map(({ id }) => <ToolbarButton key={id} item={buttons[id]} />)}
      <span className="toolbar-divider" aria-hidden="true" />
    </div>
    <ToolbarButton item={buttons.select} mode="select" />
    <div className="wide-annotation-tools">
      {['area', 'area-ai', 'note'].map((id) => <ToolbarButton key={id} item={buttons[id]} mode={id} />)}
      <ColorMenu toolbar={toolbar} />
      <span className="toolbar-divider" aria-hidden="true" />
      <ToolbarButton item={buttons.gloss} />
      <ToolbarButton item={buttons.export} />
    </div>
    <Popover label={t('annot.toolsGroup')} className="compact-annotation-tools"
      trigger={<Highlighter data-active={compactActive} />}>
      {(dismiss) => <>
        {['area', 'area-ai', 'note'].map((id) => menuAction(id, dismiss))}
        <div className="toolbar-colors" role="group" aria-label={buttons.color.label}>{colors()}</div>
        {menuAction('gloss', dismiss)}
        {menuAction('export', dismiss)}
      </>}
    </Popover>
  </>;
}

function OverflowColor({ toolbar, dismiss }: { toolbar: AnnotationToolbar; dismiss: () => void }) {
  const [open, setOpen] = useState(false);
  const { icon, label } = toolbar.buttons.color;
  return <>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{icon}{label}</button>
    {open && <div className="toolbar-colors" role="group" aria-label={label}>{toolbar.colors(dismiss)}</div>}
  </>;
}

export function toolbarItemKey(id: string, index: number) {
  return id === 'divider' ? `divider-${index}` : id;
}

function CustomTools({ items, toolbar }: { items: readonly string[]; toolbar: AnnotationToolbar }) {
  const { t } = useI18n();
  const actions = useToolbarActions(toolbar.buttons);
  const visible = items.slice(0, MAX_TOOLBAR_VISIBLE);
  const overflow = items.slice(MAX_TOOLBAR_VISIBLE);
  return <>
    {visible.map((id, index) => {
      const key = toolbarItemKey(id, index);
      if (id === 'divider') return <span key={key} className="toolbar-divider" aria-hidden="true" />;
      if (id === 'color') return <ColorMenu key={key} toolbar={toolbar} />;
      return <ToolbarButton key={key} item={actions[id]} mode={Object.hasOwn(modeIcons, id) ? id : undefined} />;
    })}
    {overflow.length > 0 && <Popover label={t('toolbar.overflow')} className="toolbar-overflow" trigger={<Ellipsis />}>
      {(dismiss, getTrigger) => overflow.map((id, index) => {
        const key = toolbarItemKey(id, index);
        if (id === 'divider') return <hr key={key} className="toolbar-overflow-divider" />;
        if (id === 'color') return <OverflowColor key={key} toolbar={toolbar} dismiss={dismiss} />;
        const item = actions[id];
        return <MenuAction key={key} item={item} run={() => {
          dismiss();
          item.run?.(getTrigger() ?? undefined);
        }} />;
      })}
    </Popover>}
  </>;
}

export function AnnotationTools({ opened, focused = false, items = DEFAULT_TOOLBAR_ITEMS, inert }: {
  opened: OpenDocument; focused?: boolean; items?: readonly string[]; inert?: boolean;
}) {
  const { t } = useI18n();
  const toolbar = useAnnotationToolbar(opened, focused);
  const { status } = toolbar;
  const root = useRef<HTMLDivElement>(null);
  const mode = Object.keys(modeIcons).find((id) => toolbar.buttons[id].pressed);
  const indicator = useSlidingIndicator(root, '[data-tool-mode][aria-pressed="true"]', mode);
  const [statusHost, setStatusHost] = useState<Element>();
  const customized = !isDefaultToolbar(items);
  useLayoutEffect(() => {
    setStatusHost(root.current?.closest('.app-shell') ?? document.body);
  }, []);

  const thumb = <span className="sliding-indicator" ref={indicator} data-target={mode} aria-hidden="true" />;
  return <div className="top-annotation-tools indicator-track" ref={root} role="group" aria-label={t('annot.toolsGroup')}
    data-customized={customized || undefined} inert={inert}>
    {customized ? <>{thumb}<CustomTools items={items} toolbar={toolbar} /></>
      : <DefaultTools toolbar={toolbar} indicator={thumb} />}
    {status && statusHost && <ToastPortal host={statusHost}>
      <div className="annotation-export-status" role="status" key={status}>{status}</div>
    </ToastPortal>}
  </div>;
}

const PILL_REVEAL_DISTANCE = 96;

function ToolbarContextMenu({ point, host, customized, close, customize, restore }: {
  point?: { x: number; y: number }; host: Element; customized: boolean;
  close: (returnFocus?: boolean) => void; customize: () => void; restore: () => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const presence = usePresence<HTMLDivElement>(Boolean(point));
  useBottomScrollShade(content, presence.mounted);
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!point || !menu) return;
    const viewport = window.visualViewport;
    const { top, left } = positionPopover({ left: point.x, right: point.x, top: point.y, bottom: point.y, width: 0, height: 0 },
      panelSize(menu), {
        width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight,
        left: viewport?.offsetLeft, top: viewport?.offsetTop,
      }, 4);
    Object.assign(menu.style, { top: `${top}px`, left: `${left}px` });
    menu.querySelector('button')?.focus({ preventScroll: true });
  }, [point]);
  useEffect(() => {
    if (!point) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close(true);
    };
    const dismiss = () => close();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    window.addEventListener(DISMISS_POPOVERS_EVENT, dismiss);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
      window.removeEventListener(DISMISS_POPOVERS_EVENT, dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [close, point]);
  if (!presence.mounted) return null;
  return createPortal(<PresenceFrame presence={presence}><div className="popover-panel toolbar-context-menu shell-menu float-rise" ref={ref}
    role="group" aria-label={t('toolbar.sectionTitle')} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) close();
    }}>
    <div className="float-scroll scroll-area" ref={content}>
      <button type="button" onClick={customize}><ToolbarCustomize aria-hidden="true" />{t('toolbar.customizeAction')}</button>
      {customized && <button type="button" onClick={() => { close(true); restore(); }}>
        <Undo2 aria-hidden="true" />{t('toolbar.restore')}
      </button>}
    </div>
    <span className="popover-bottom-shade" aria-hidden="true" />
  </div></PresenceFrame>, host);
}

/** The floating annotation pill stays outside the PDF viewer, including during customization. */
export function AnnotationPill({ opened, quiet, focused, items = DEFAULT_TOOLBAR_ITEMS, editing, children }: {
  opened: OpenDocument; quiet: boolean; focused: boolean; items?: readonly string[]; editing?: boolean; children?: ReactNode;
}) {
  const commands = useShellCommands();
  const restore = useRestoreToolbar();
  const root = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const previousFocus = useRef<HTMLElement | null>(null);
  const customized = !isDefaultToolbar(items);
  function closeMenu(returnFocus = false) {
    setMenu(undefined);
    if (returnFocus) (previousFocus.current ?? root.current?.querySelector('button:not(:disabled)'))
      ?.focus({ preventScroll: true });
  }
  useEffect(() => {
    setNear(false);
    if (!quiet || editing) return;
    let frame = 0;
    let y = 0;
    const onMove = (event: PointerEvent) => {
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const host = root.current?.parentElement?.getBoundingClientRect();
        setNear(Boolean(host && y <= host.bottom && y > host.bottom - PILL_REVEAL_DISTANCE));
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [quiet, editing]);

  return <div className="annotation-pill" ref={root} data-quiet={(quiet && !editing && !menu && !near) || undefined}
    data-customized={customized || undefined} data-editing={editing || undefined}
    onContextMenu={(event) => {
      if (editing || !commands) return;
      event.preventDefault();
      dismissPopovers();
      const anchor = event.target instanceof Element ? event.target.getBoundingClientRect() : null;
      previousFocus.current = document.activeElement instanceof HTMLElement && root.current?.contains(document.activeElement)
        ? document.activeElement : null;
      setMenu({ x: event.clientX || anchor?.left || 0, y: event.clientY || anchor?.top || 0 });
    }}>
    {children ?? <AnnotationTools opened={opened} focused={focused} items={items} inert={editing || undefined} />}
    {commands && <ToolbarContextMenu point={editing ? undefined : menu ?? undefined} customized={customized} close={closeMenu}
      host={root.current?.closest('.app-shell') ?? document.body}
      customize={() => { closeMenu(); commands.openToolbarEditor(); }} restore={restore} />}
  </div>;
}
