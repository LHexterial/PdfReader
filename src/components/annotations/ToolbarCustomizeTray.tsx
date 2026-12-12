import { prefersReducedMotion, useReducedMotion } from '../../utils/motion';
import { DURATION } from '../../utils/motionTokens';
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { useReaderActions } from '../../store/useReaderStore';
import { DragGrip, ToolbarCustomize } from '../icons/phase17';
import { IconButton } from '../layout/controls';
import { AnnotationPill, toolbarItemKey, useAnnotationToolbar, useToolbarActions } from './AnnotationTools';
import {
  isDefaultToolbar, MAX_TOOLBAR_VISIBLE, TOOLBAR_CATALOG, TOOLBAR_CATEGORIES, TOOLBAR_VERSION,
} from './toolbarRegistry';
import type { ToolbarCategory } from './toolbarRegistry';
import { useRestoreToolbar } from './useRestoreToolbar';
import './ToolbarCustomizeTray.css';

type DragSource = { kind: 'tray'; id: string } | { kind: 'pill'; id: string; index: number };

interface Drag {
  source: DragSource;
  items: readonly string[];
  pointerId: number;
  handle: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  layout?: { pill: DOMRect; cells: DOMRect[]; from: number };
}

interface DragPreview {
  drag: Drag;
  destination?: number;
}

const categories = Object.keys(TOOLBAR_CATEGORIES) as ToolbarCategory[];

function destinationAt({ layout, x, y }: Drag, list: HTMLDivElement | null) {
  if (!layout) return;
  const { pill, cells, from } = layout;
  if (x < pill.left || y < pill.top || y > pill.bottom) return;
  if (x > pill.right) {
    // A visible end slot can widen the pill beyond its original right edge.
    const expandedPill = list?.lastElementChild?.firstElementChild && list.closest('.annotation-pill');
    if (!expandedPill || x > expandedPill.getBoundingClientRect().right) return;
  }

  // Use the original cell positions so moving a button out of the way never moves the hit targets.
  const next = cells.findIndex((cell, index) => index !== from && x < (cell.left + cell.right) / 2);
  const before = next < 0 ? cells.length : next;
  return Math.min(before - (from >= 0 && from < before ? 1 : 0), cells.length - (from < 0 ? 1 : 2));
}

function offsetFor(index: number, preview: DragPreview | undefined) {
  if (!preview) return;
  const { from, cells } = preview.drag.layout!;
  const to = preview.destination;
  if (to === undefined || from === index) return;
  const remainingIndex = index - (from >= 0 && from < index ? 1 : 0);
  const shiftedIndex = remainingIndex + (remainingIndex >= to ? 1 : 0);
  if (shiftedIndex === index) return;
  const a = cells[index];
  const b = cells[shiftedIndex];
  return `translate3d(${b.left - a.left}px, ${b.top - a.top}px, 0)`;
}

export default function ToolbarCustomizeTray({ opened, focused, items, onDone }: {
  opened: OpenDocument; focused: boolean; items: readonly string[]; onDone: () => void;
}) {
  const { t } = useI18n();
  const { setPreferences } = useReaderActions();
  const restoreToolbar = useRestoreToolbar();
  const annotation = useAnnotationToolbar(opened, focused);
  const actions = useToolbarActions(annotation.buttons);
  const titleId = useId();
  const keyboardHintId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const gesture = useRef<Drag | undefined>(undefined);
  const suppressedClick = useRef<HTMLElement | undefined>(undefined);
  const pendingFocus = useRef<number | undefined>(undefined);
  const reduced = useReducedMotion();
  const [dropped, setDropped] = useState<number>();
  const dropTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(dropTimer.current), []);
  const [dragPreview, setPreview] = useState<DragPreview>();
  const preview = dragPreview?.drag.items === items ? dragPreview : undefined;
  const [announcement, setAnnouncement] = useState({ message: '', revision: 0 });
  const customized = !isDefaultToolbar(items);

  const labelFor = (id: string) => id === 'color' ? t('toolbar.color') : actions[id].label;
  const announce = (key: MessageKey, params?: Record<string, string | number>) => {
    setAnnouncement(({ revision }) => ({ revision: revision + 1, message: t(key, params) }));
  };
  const save = (next: string[]) => setPreferences({ toolbar: next.length && !isDefaultToolbar(next)
    ? { items: next, version: TOOLBAR_VERSION } : undefined });

  function remove(index: number, focus = false) {
    const next = items.filter((_, i) => i !== index);
    if (focus) pendingFocus.current = Math.max(0, Math.min(index, next.length - 1));
    save(next);
    announce('toolbar.removed', { tool: labelFor(items[index]) });
  }

  function insert(id: string, to: number, from = -1, focus = false) {
    if (from === to) return;
    const next = items.filter((_, index) => index !== from);
    next.splice(to, 0, id);
    if (focus) pendingFocus.current = to;
    save(next);
    announce(from < 0 ? 'toolbar.added' : 'toolbar.moved', { tool: labelFor(id), position: to + 1 });
  }

  function onItemKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      event.stopPropagation();
      const to = index + (event.key === 'ArrowLeft' ? -1 : 1);
      if (to >= 0 && to < items.length) insert(items[index], to, index, true);
    } else if (!event.altKey && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      event.stopPropagation();
      remove(index, true);
    }
  }

  useLayoutEffect(() => {
    const focus = () => title.current?.focus({ preventScroll: true });
    focus();
    if (document.activeElement === title.current) return;
    // The settings dialog may still be in the top layer until its own layout effect closes it.
    const frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, []);
  useLayoutEffect(() => {
    if (gesture.current?.items !== items) gesture.current = undefined;
    if (pendingFocus.current === undefined) return;
    list.current?.querySelectorAll<HTMLButtonElement>('.toolbar-editor-item')[pendingFocus.current]?.focus();
    pendingFocus.current = undefined;
  }, [items]);

  function start(event: PointerEvent<HTMLButtonElement>, source: DragSource) {
    if (event.button !== 0 || gesture.current || event.isPrimary === false) return;
    gesture.current = {
      source, items, handle: event.currentTarget, pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
    };
  }

  function positionGhost(drag: Drag) {
    if (ghost.current) {
      ghost.current.style.transform = `translate3d(${drag.x}px, ${drag.y}px, 0) translate(-50%, -50%)${prefersReducedMotion() ? '' : ' rotate(-2deg)'}`;
    }
  }

  const onMove = useEffectEvent((event: globalThis.PointerEvent) => {
    const drag = gesture.current;
    if (!drag || drag.pointerId !== event.pointerId || !list.current) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.layout) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) <= 4) return;
      const pill = list.current.closest('.annotation-pill')!;
      const from = drag.source.kind === 'pill' ? drag.source.index
        : TOOLBAR_CATALOG.get(drag.source.id)?.repeatable ? -1 : items.indexOf(drag.source.id);
      drag.layout = {
        pill: pill.getBoundingClientRect(),
        cells: Array.from(list.current.children, (node) => node.getBoundingClientRect()),
        from,
      };
      drag.handle.setPointerCapture?.(event.pointerId);
    }
    event.preventDefault();
    const destination = destinationAt(drag, list.current);
    positionGhost(drag);
    setPreview((current) => current?.drag === drag && current.destination === destination ? current : { drag, destination });
  });

  const end = useEffectEvent((event: globalThis.PointerEvent) => {
    const drag = gesture.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    gesture.current = undefined;
    setPreview(undefined);
    if (!drag.layout || event.type !== 'pointerup') return;

    suppressedClick.current = drag.handle;
    drag.x = event.clientX;
    drag.y = event.clientY;
    const to = destinationAt(drag, list.current);
    if (to !== undefined) {
      insert(drag.source.id, to, drag.layout.from, drag.source.kind === 'pill');
      if (!prefersReducedMotion()) {
        clearTimeout(dropTimer.current);
        setDropped(to);
        dropTimer.current = setTimeout(() => setDropped(undefined), DURATION[2]);
      }
    } else if (drag.source.kind === 'pill') remove(drag.source.index, true);
  });

  useLayoutEffect(() => {
    if (preview) positionGhost(preview.drag);
  }, [preview, reduced]);

  useEffect(() => {
    const move = (event: globalThis.PointerEvent) => onMove(event);
    const finish = (event: globalThis.PointerEvent) => end(event);
    const cancel = () => {
      gesture.current = undefined;
      setPreview(undefined);
    };
    const clearClick = () => { suppressedClick.current = undefined; };
    const blockClick = (event: MouseEvent) => {
      if (suppressedClick.current?.contains(event.target as Node)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      clearClick();
    };
    window.addEventListener('pointerdown', clearClick, true);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('lostpointercapture', finish);
    window.addEventListener('click', blockClick, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
    return () => {
      window.removeEventListener('pointerdown', clearClick, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('lostpointercapture', finish);
      window.removeEventListener('click', blockClick, true);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('resize', cancel);
    };
  }, []);

  return <>
    <div className="toolbar-edit-scrim" aria-hidden="true" />
    <div className="toolbar-edit-controls">
      <section className="toolbar-tray" aria-labelledby={titleId}>
        <header>
          <h2 ref={title} id={titleId} tabIndex={-1}><ToolbarCustomize aria-hidden="true" />{t('toolbar.title')}</h2>
          <span className="toolbar-count" aria-hidden="true">
            {items.length} / {MAX_TOOLBAR_VISIBLE}
          </span>
          <span className="toolbar-editor-accessible">{t('toolbar.count', { count: items.length, max: MAX_TOOLBAR_VISIBLE })}</span>
        </header>
        <div className="toolbar-tray-catalog float-scroll scroll-area">
          {categories.map((category) => <section key={category}>
            <h3>{t(`toolbar.${category}`)}</h3>
            <div className="toolbar-tray-cells">
              {TOOLBAR_CATEGORIES[category].map((id) => {
                const repeatable = TOOLBAR_CATALOG.get(id)?.repeatable;
                const index = items.indexOf(id);
                const checked = index >= 0 && !repeatable;
                return <button key={id} type="button" data-toolbar-tool={id}
                  className={checked ? 'toolbar-tray-cell in-bar' : 'toolbar-tray-cell'}
                  role={repeatable ? undefined : 'checkbox'} aria-checked={repeatable ? undefined : checked}
                  onPointerDown={(event) => start(event, { kind: 'tray', id })}
                  onClick={() => checked ? remove(index) : insert(id, items.length)}>
                  <span aria-hidden="true">{actions[id].icon}</span>{labelFor(id)}
                </button>;
              })}
            </div>
          </section>)}
        </div>
        <footer>
          <p>{t('toolbar.dragHint')}</p>
          <button type="button" className="button secondary" disabled={!customized}
            onClick={() => restoreToolbar((restored) => announce(restored ? 'toolbar.restored' : 'toolbar.restoreUndone'))}>
            {t('toolbar.restore')}
          </button>
          <button type="button" className="button primary" onClick={onDone}>{t('toolbar.done')}</button>
        </footer>
      </section>
      <AnnotationPill opened={opened} focused={focused} quiet={false} items={items} editing>
        <div className="top-annotation-tools scroll-area" role="group" aria-label={t('annot.toolsGroup')} aria-describedby={keyboardHintId}
          data-customized={customized || undefined} data-dragging={preview ? true : undefined} ref={list}>
          {items.map((id, index) => <div key={toolbarItemKey(id, index)} className="toolbar-editor-cell">
            {preview?.destination === index && <span className="drag-slot" aria-hidden="true" />}
            <IconButton className="toolbar-editor-item" label={labelFor(id)} data-toolbar-item={id}
              aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Delete Backspace"
              data-dragging={preview?.drag.layout?.from === index || undefined}
              data-dropped={dropped === index || undefined}
              style={{ transform: offsetFor(index, preview) }}
              onPointerDown={(event) => start(event, { kind: 'pill', id, index })}
              onKeyDown={(event) => onItemKey(event, index)}>
              {id === 'divider' ? <span className="toolbar-divider" aria-hidden="true" /> : actions[id].icon}
              <DragGrip className="toolbar-item-grip" aria-hidden="true" />
            </IconButton>
          </div>)}
          <div className="toolbar-editor-cell" aria-hidden="true">
            {preview?.destination === items.length && <span className="drag-slot" />}
          </div>
        </div>
      </AnnotationPill>
      <span id={keyboardHintId} className="toolbar-editor-accessible">{t('toolbar.keyboardHint')}</span>
      <div className="toolbar-editor-accessible" aria-live="polite" aria-atomic="true">
        <span key={announcement.revision}>{announcement.message}</span>
      </div>
    </div>
    {preview && <div className="drag-ghost" ref={ghost} aria-hidden="true">
      {actions[preview.drag.source.id].icon}{labelFor(preview.drag.source.id)}
    </div>}
  </>;
}
