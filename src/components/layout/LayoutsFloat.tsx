import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, Copy, Pencil, Trash2 } from 'lucide-react';
import { runCommand } from '../../core/commands/catalogue';
import { duplicateLayout, moveLayout, nameError, removeLayout, updateLayout } from '../../core/layouts/deskLayouts';
import type { LayoutError } from '../../core/layouts/deskLayouts';
import { layoutLeaves } from '../../core/layouts/serialize';
import type { DeskLayout } from '../../core/phase29Contracts';
import { useI18n } from '../../i18n';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { platformShortcut } from '../../utils/platformKeys';
import { LibraryFloat } from '../library/ReadingLog';
import spotLayouts from '../ornaments/art/spot-layouts.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { IconButton } from './controls';
import { LayoutDiagram, useLayoutDocuments } from './LayoutDiagram';
import { useSavedLayouts } from './layoutsMenu';

const DRAG_TYPE = 'application/x-lexipdf-layout';
type Hint = { id: string; error: LayoutError };

/** Phase 29 W4 · every saved layout: open, rename, reorder, duplicate and remove. */
export default function LayoutsFloat({ anchor, onClose }: { anchor: HTMLElement; onClose(): void }) {
  const { t, locale } = useI18n();
  const history = useOptionalHistoryActions();
  const layouts = useSavedLayouts();
  const describe = useLayoutDocuments();
  const titleId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState<string>();
  const [renaming, setRenaming] = useState<{ id: string; name: string }>();
  const [hint, setHint] = useState<Hint>();
  const [drag, setDrag] = useState<{ id: string; over?: number }>();
  /** The control to focus once the list has changed. */
  const refocus = useRef<{ id: string; action: string }>(undefined);
  useLayoutEffect(() => {
    const next = refocus.current;
    const row = next && list.current?.querySelector(`[data-layout="${next.id}"]`);
    if (!row) return;
    refocus.current = undefined;
    (row.querySelector<HTMLElement>(`[data-action="${next.action}"]:not(:disabled)`)
      ?? row.querySelector<HTMLElement>('[data-action="open"]'))?.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'nearest' });
  }, [layouts, renaming]);

  if (!layouts) return null;
  if (!layouts.length) return <LibraryFloat anchor={anchor} titleId={titleId} onClose={onClose} className="layouts-float scroll-area">
    <div className="layouts-empty">
      <Ornament svg={spotLayouts} name="spot-layouts" still />
      <h3 id={titleId}>{t('layouts.emptyTitle')}</h3>
      <p>{t('layouts.empty')}</p>
    </div>
  </LibraryFloat>;

  const activeId = layouts.some(({ id }) => id === current) ? current : layouts[0].id;
  const date = (time: number) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short',
    ...(new Date(time).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }).format(time);
  const failed = () => history?.showToast({ key: 'app.storageUnavailable' });

  function move(layout: DeskLayout, to: number, action: string) {
    if (to < 0 || to >= layouts!.length) return;
    refocus.current = { id: layout.id, action };
    setCurrent(layout.id);
    void moveLayout(layout.id, to).catch(failed);
  }
  async function duplicate(layout: DeskLayout) {
    try {
      const result = await duplicateLayout(layout.id, name => t('layouts.copyName', { name }));
      if ('error' in result) return setHint({ id: layout.id, error: result.error });
      refocus.current = { id: result.layout.id, action: 'open' };
      setCurrent(result.layout.id);
    } catch { failed(); }
  }
  async function remove(layout: DeskLayout, index: number) {
    const next = layouts![index + 1] ?? layouts![index - 1];
    if (next) refocus.current = { id: next.id, action: 'remove' };
    else anchor.focus({ preventScroll: true });
    setCurrent(next?.id);
    try {
      const restore = await removeLayout(layout.id);
      if (restore) history?.showToast({ key: 'layouts.removed', params: { name: layout.name },
        action: { labelKey: 'history.undo', onAction: () => { history.dismissToast(); void restore().catch(failed); } } });
    } catch { failed(); }
  }
  async function rename(layout: DeskLayout, keepOpen: boolean) {
    const name = renaming!.name.trim();
    const finish = () => {
      if (keepOpen) refocus.current = { id: layout.id, action: 'rename' };
      setHint(undefined);
      setRenaming(undefined);
    };
    if (!name || name === layout.name) return finish();
    const error = nameError(layouts!, name, layout.id);
    if (error) {
      // Leaving the field with a name that can't be used keeps the old one.
      if (keepOpen) return setHint({ id: layout.id, error });
      return finish();
    }
    finish();
    await updateLayout(layout.id, { name }).catch(failed);
  }

  function onKeyDown(event: KeyboardEvent, layout: DeskLayout, index: number) {
    if (!['ArrowUp', 'ArrowDown'].includes(event.key) || event.ctrlKey || event.metaKey || event.shiftKey || renaming) return;
    const step = event.key === 'ArrowDown' ? 1 : -1;
    event.preventDefault();
    // In the reader these keys go to the next note (brief R14).
    event.stopPropagation();
    const action = (event.target as HTMLElement).dataset.action ?? 'open';
    if (event.altKey) return move(layout, index + step, action);
    const next = layouts![index + step];
    if (!next) return;
    setCurrent(next.id);
    list.current?.querySelector<HTMLElement>(`[data-layout="${next.id}"] [data-action="open"]`)?.focus();
  }

  const over = drag?.over;
  const from = layouts.findIndex(({ id }) => id === drag?.id);
  function dragOver(event: DragEvent<HTMLElement>, index: number) {
    if (!drag || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const box = event.currentTarget.getBoundingClientRect();
    const to = index + (event.clientY > box.top + box.height / 2 ? 1 : 0);
    if (to !== over) setDrag({ ...drag, over: to });
  }

  return <LibraryFloat anchor={anchor} titleId={titleId} onClose={onClose} className="layouts-float">
    <div className="layouts-head">
      <h3 id={titleId}>{t('layouts.title')}</h3>
      <kbd className="action-kbd" aria-hidden="true">{platformShortcut('Ctrl / ⌘ + Alt + S')}</kbd>
    </div>
    <ul ref={list} className="layouts-list scroll-area"
      onDrop={event => {
        if (!drag || over === undefined) return;
        event.preventDefault();
        move(layouts[from], over > from ? over - 1 : over, 'open');
        setDrag(undefined);
      }}>
      {layouts.map((layout, index) => {
        const { id, name, tree, activeLeaf, updatedAt } = layout;
        const documents = [...new Set(layoutLeaves(tree).map(leaf => leaf.documentId))].map(describe);
        const editing = renaming?.id === id;
        const error = hint?.id === id && hint.error !== 'not-found' ? hint.error : undefined;
        const tab = id === activeId ? 0 : -1;
        const count = t(documents.length === 1 ? 'layouts.documentsOne' : 'layouts.documents', { count: documents.length });
        const action = (key: string, label: string, Icon: typeof Copy, run: () => void, extra: { disabled?: boolean; keys?: string } = {}) =>
          <IconButton label={label} data-action={key} tabIndex={tab} disabled={extra.disabled} shortcutHint={extra.keys}
            onClick={run}><Icon aria-hidden="true" /></IconButton>;
        return <li key={id} className="layout-item" data-layout={id} data-editing={editing || undefined} data-dragging={drag?.id === id || undefined}
          data-drop={!drag || over === undefined || over === from || over === from + 1 ? undefined
            : over === index ? 'before' : over === layouts.length && index === over - 1 ? 'after' : undefined}
          draggable={!editing}
          onDragStart={event => {
            event.dataTransfer.setData(DRAG_TYPE, id);
            event.dataTransfer.effectAllowed = 'move';
            setDrag({ id });
          }} onDragOver={event => dragOver(event, index)} onDragEnd={() => setDrag(undefined)}
          onFocus={() => setCurrent(id)} onKeyDown={event => onKeyDown(event, layout, index)}>
          <button type="button" className="layout-open" data-action="open" data-autofocus={id === activeId || undefined} tabIndex={tab}
            aria-label={t('palette.openLayout', { name })} aria-describedby={`${titleId}-${id}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onClick={() => {
              onClose();
              void runCommand('open_layout', id, { locale }).catch(failed);
            }} />
          <LayoutDiagram small tree={tree} activeLeaf={activeLeaf} describe={describe} />
          <div className="layout-text">
            {editing ? <input className="name" autoFocus value={renaming.name} aria-label={t('layouts.name')} autoComplete="off"
              aria-invalid={error ? true : undefined} aria-describedby={`${titleId}-${id}`} onFocus={event => event.target.select()}
              onChange={event => { setRenaming({ id, name: event.target.value }); setHint(undefined); }}
              onBlur={() => void rename(layout, false)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void rename(layout, true);
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  refocus.current = { id, action: 'rename' };
                  setHint(undefined);
                  setRenaming(undefined);
                }
              }} /> : <span className="name" data-tip={name}>{name}</span>}
            <span className="docs" id={`${titleId}-${id}`} role={error ? 'alert' : undefined} data-error={error}>
              <span className="visually-hidden">{error ? '' : count + ': '}</span>
              {error ? t(error) : documents.map(({ title, missing }) => missing ? `${title} (${t('library.filter.notHere')})` : title).join(' · ')}</span>
            <span className="layout-foot">
              <span className="when">{t('layouts.updatedAt', { date: date(updatedAt) })}</span>
              <span className="layout-tools">
                {action('rename', t('layouts.rename'), Pencil, () => { setHint(undefined); setRenaming({ id, name }); })}
                {action('up', t('layouts.moveUp'), ArrowUp, () => move(layout, index - 1, 'up'), { disabled: !index, keys: 'Alt + ↑' })}
                {action('down', t('layouts.moveDown'), ArrowDown, () => move(layout, index + 1, 'down'),
                  { disabled: index === layouts.length - 1, keys: 'Alt + ↓' })}
                {action('duplicate', t('layouts.duplicate'), Copy, () => void duplicate(layout))}
                {action('remove', t('layouts.remove'), Trash2, () => void remove(layout, index))}
              </span>
            </span>
          </div>
        </li>;
      })}
    </ul>
  </LibraryFloat>;
}
