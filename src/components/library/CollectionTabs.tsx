import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, JSX, KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Ellipsis, Plus } from 'lucide-react';
import { MAX_COLLECTION_NAME_LENGTH } from '../../core/library/collections';
import { useI18n } from '../../i18n';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { createCollection, deleteCollectionWithUndo, moveCollection, renameCollection } from '../../store/useLibrary';
import { useReaderSelector } from '../../store/useReaderStore';
import type { LibraryCollection } from '../../types';
import { panelSize, positionPopover } from '../../utils/positioning';
import { Presence, useModalDialog, usePresenceClosing } from '../../utils/presence';
import { IconButton, onDialogBackdropClick } from '../layout/controls';
import { RollingDigits } from '../layout/RollingDigits';
import './CollectionTabs.css';

const cardsType = 'application/x-lexipdf-library-cards';

function dragIds(event: DragEvent, drop: boolean) {
  const transfer = event.dataTransfer;
  if (transfer.types.includes('Files')) return;
  const fallback = event.currentTarget.closest<HTMLElement>('.library-view')?.dataset.draggingCards;
  if (!fallback && !transfer.types.includes(cardsType)) return;
  if (drop) {
    const raw = transfer.getData(cardsType);
    if (raw) {
      try {
        const ids: unknown = JSON.parse(raw);
        if (Array.isArray(ids) && ids.every(id => typeof id === 'string' && id)) return ids as string[];
      } catch { /* The library also publishes the selection on its root. */ }
    }
  }
  return fallback?.split(',').filter(Boolean) ?? [];
}

// Keep panels outside the horizontally scrolling tab strip.
function usePosition(anchor: HTMLElement | null, below = false) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || !anchor) return;
    const viewport = window.visualViewport;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const size = panelSize(panel);
      const bounds = { width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight,
        left: viewport?.offsetLeft ?? 0, top: viewport?.offsetTop ?? 0 };
      const { left, top } = positionPopover(rect, size, bounds, 4);
      panel.style.left = left + 'px';
      panel.style.top = (below ? Math.min(rect.bottom + 4, bounds.top + bounds.height - size.height) : top) + 'px';
    };
    position();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(panel);
    observer?.observe(anchor);
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [anchor, below]);
  return ref;
}

export function CollectionPanel({ anchor, label, menu, children, dismiss }: {
  anchor: HTMLElement; label: string; menu?: boolean; children: ReactNode; dismiss(): void;
}) {
  const panel = usePosition(anchor);
  const closing = usePresenceClosing();
  useLayoutEffect(() => {
    if (!closing) panel.current?.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus();
  }, [closing, panel]);
  useLayoutEffect(() => {
    if (closing) return;
    function outside(event: Event) {
      if (!panel.current?.contains(event.target as Node)) dismiss();
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('click', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [closing, dismiss, panel]);

  return <div ref={panel} role={menu ? 'menu' : 'dialog'} aria-label={label}
    className={menu ? 'collection-menu popover-panel float-rise' : 'collections-popover popover float-rise'}
    onKeyDown={event => {
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input, button:not(:disabled)'));
      const index = controls.indexOf(event.target as HTMLElement);
      if (event.key === 'Tab') {
        if (event.shiftKey ? index === 0 : index === controls.length - 1) {
          event.preventDefault();
          dismiss();
        }
      } else if (menu) {
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: controls.length - 1 };
        if (Object.hasOwn(next, event.key)) {
          event.preventDefault();
          controls.at(next[event.key as keyof typeof next] % controls.length)?.focus();
        }
      }
      event.stopPropagation();
    }}>
    <div className="float-scroll scroll-area">{children}</div>
  </div>;
}

export function CollectionName({ collection, width, finish, beforeCreate, inPopover }: {
  collection?: LibraryCollection; width?: number; finish(created?: LibraryCollection, blur?: boolean): void;
  beforeCreate?(): string | undefined; inPopover?: boolean;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  // An IndexedDB write can outlive a checkbox change. Assign against the latest selection.
  const onSaved = useRef(finish);
  useLayoutEffect(() => { onSaved.current = finish; }, [finish]);
  const [error, setError] = useState('');
  const errorId = useId();
  const alert = usePosition(error && !inPopover ? input.current : null, true);
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  async function save(blur: boolean) {
    if (busy.current) return;
    const name = input.current!.value.trim();
    if (!name) return finish(undefined, blur);
    const problem = beforeCreate?.();
    if (problem) return setError(problem);
    busy.current = true;
    const result = await (collection ? renameCollection(collection.id, name) : createCollection(name));
    if (result.ok) onSaved.current(result.collection, blur);
    else {
      busy.current = false;
      setError(t(result.error, { name }));
    }
  }

  const message = <div ref={alert} id={errorId} className={inPopover ? 'collection-error' : 'collection-error collection-error-floating'} role="alert">{error}</div>;
  return <>
    <input ref={input} id={collection ? 'collections-tab-' + collection.id : undefined} style={{ width }}
      className="collection-tab-new" data-state="entering" maxLength={MAX_COLLECTION_NAME_LENGTH}
      aria-label={t('library.collections.newName')} defaultValue={collection?.name}
      aria-invalid={!!error} aria-describedby={error ? errorId : undefined}
      onChange={() => setError('')} onBlur={() => { if (!inPopover) void save(true); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          void save(false);
        } else if (event.key === 'Escape' && !busy.current) {
          busy.current = true;
          finish();
        }
      }} />
    {error && (inPopover ? message : createPortal(message, input.current?.closest('.app-shell') ?? document.body))}
  </>;
}

function DeleteDialog({ collection, close }: { collection: LibraryCollection; close(deleted: boolean): void }) {
  const { t } = useI18n();
  const history = useOptionalHistoryActions();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [pending, setPending] = useState(false);
  useModalDialog(dialog);
  const cancel = () => { if (!pending) close(false); };
  return <dialog ref={dialog} className="password-dialog scroll-area" aria-labelledby={title}
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); cancel(); }} onClick={event => onDialogBackdropClick(event, cancel)}>
    <h2 id={title}>{t('library.collections.deleteTitle', { name: collection.name })}</h2>
    <p>{t('library.collections.deleteBody')}</p>
    <div className="dialog-actions">
      <button type="button" className="button secondary" disabled={pending} onClick={cancel}>{t('app.cancel')}</button>
      <button type="button" className="button primary" disabled={pending} onClick={async () => {
        setPending(true);
        const result = await deleteCollectionWithUndo(collection.id, history);
        if (!result.ok) history?.showToast({ key: result.error });
        close(result.ok);
      }}>{t('app.delete')}</button>
    </div>
  </dialog>;
}

export function CollectionTabs(props: { collections: LibraryCollection[]; counts: Record<string, number>; current: string;
  onSelect(id: string): void; onDropCards(collectionId: string, documentIds: string[]): void }): JSX.Element {
  const { t, locale } = useI18n();
  const recents = useReaderSelector(s => s.recents);
  const history = useOptionalHistoryActions();
  const list = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<LibraryCollection | 'new'>();
  const [context, setMenu] = useState<{ collection: LibraryCollection; anchor: HTMLElement }>();
  const menu = context?.collection;
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [deleting, setDeleting] = useState<LibraryCollection>();
  const [drop, setDrop] = useState<string>();
  const live = props.collections.filter(c => c.removedAt === undefined).sort((a, b) => a.order - b.order);
  const current = live.find(c => c.id === props.current);
  const tabs = [{ id: 'all', name: t('library.tab.all') }, { id: 'pinned', name: t('library.tab.pinned') }, ...live];
  const numbers = new Intl.NumberFormat(locale);
  const tab = (id: string) => Array.from(list.current!.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    .find(button => button.id === 'collections-tab-' + id);

  function focus(id: string) {
    requestAnimationFrame(() => { if (list.current) tab(id)?.focus(); });
  }

  async function move(c: LibraryCollection, delta: -1 | 1) {
    setMenu(undefined);
    const result = await moveCollection(c.id, delta);
    if (!result.ok) history?.showToast({ key: result.error });
    focus(c.id);
  }

  // Keep the original auto width through editing and save so later tabs stay put.
  function rename(c: LibraryCollection, anchor: HTMLElement) {
    const width = anchor.getBoundingClientRect().width;
    if (width) setWidths(previous => ({ ...previous, [c.id]: width }));
    setMenu(undefined);
    setEditing(c);
  }

  function keys(event: KeyboardEvent<HTMLButtonElement>, index: number, c?: LibraryCollection) {
    const { key, altKey, shiftKey } = event;
    if (event.ctrlKey || event.metaKey) return;
    const direction = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    if (c && (key === 'ContextMenu' || (shiftKey && key === 'F10'))) setMenu({ collection: c, anchor: event.currentTarget });
    else if (c && key === 'F2') rename(c, event.currentTarget);
    else if (c && key === 'Delete') setDeleting(c);
    else if (altKey && direction && c) void move(c, direction);
    else if (!altKey && !shiftKey && (direction || key === 'Home' || key === 'End')) {
      const next = key === 'Home' ? 0 : key === 'End' ? tabs.length - 1 : (index + direction + tabs.length) % tabs.length;
      tab(tabs[next].id)?.focus();
      props.onSelect(tabs[next].id);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  function drag(event: DragEvent, c: LibraryCollection | undefined, dropping: boolean) {
    if (!c) return setDrop(undefined);
    const ids = dragIds(event, dropping);
    // The transfer payload may only be readable at drop time.
    const redundant = ids?.length && ids.every(id => recents.find(doc => doc.id === id)?.collections?.includes(c.id));
    if (!ids || redundant || (dropping && !ids.length)) {
      setDrop(undefined);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDrop(dropping ? undefined : c.id);
    if (dropping) props.onDropCards(c.id, ids);
  }

  // During save, the new tab can arrive one render before the editor closes.
  const field = editing && <CollectionName key={editing === 'new' ? 'new' + tabs.length : editing.id}
    width={editing === 'new' ? undefined : widths[editing.id]}
    collection={editing === 'new' ? undefined : editing} finish={(saved, blur) => {
      setEditing(previous => previous === editing ? undefined : previous);
      if (saved && editing === 'new') props.onSelect(saved.id);
      if (!blur) {
        if (editing !== 'new') focus(editing.id);
        else if (saved) focus(saved.id);
        else requestAnimationFrame(() => add.current?.focus());
      }
    }} />;
  const anchor = context?.anchor;
  return <div className="collection-tabs-row">
    <div ref={list} className="index-tabs collection-tabs" role="tablist" aria-label={t('library.collections.label')}>
      {tabs.map(({ id, name }, i) => {
        const c = live[i - 2];
        const count = numbers.format(props.counts[id] ?? 0);
        const active = props.current === id;
        if (editing && editing !== 'new' && editing.id === id) return field;
        // Reordering replaces only the moved boxes. Selection keeps the same buttons.
        return <button key={id + ':' + i} type="button" id={'collections-tab-' + id}
          className="index-tab collection-tab" role="tab" style={{ width: widths[id] }}
          aria-label={t('library.tab.aria', { name, count })} aria-selected={active}
          aria-controls={active ? 'collections-panel' : undefined} tabIndex={active ? 0 : -1}
          data-drop={drop === id ? 'valid' : undefined} aria-dropeffect={drop === id ? 'copy' : undefined}
          onClick={() => props.onSelect(id)} onKeyDown={event => keys(event, i, c)}
          onContextMenu={event => { if (c) { event.preventDefault(); setMenu({ collection: c, anchor: event.currentTarget }); } }}
          onDragOver={event => drag(event, c, false)} onDrop={event => drag(event, c, true)}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDrop(undefined);
          }}>
          <span className="index-tab-label" data-name={name}><span>{name}</span></span>
          <span className="collection-tab-count"><RollingDigits value={count} /></span>
          <i className="collection-tab-drop" aria-hidden="true" />
        </button>;
      })}
      {editing === 'new' && field}
    </div>
    <IconButton key={editing === 'new' ? 'adding' + tabs.length : tabs.length} ref={add} className="collection-tab-add" label={t('library.collections.new')}
      onClick={() => {
        if (editing === 'new') list.current?.querySelector('input')?.focus();
        else setEditing('new');
      }}><Plus aria-hidden="true" /></IconButton>
    {current && <IconButton className="collection-more" label={t('library.menuAria', { name: current.name })}
      aria-haspopup="menu" aria-expanded={menu?.id === current.id} onClick={() => {
        const anchor = tab(current.id);
        if (anchor) setMenu({ collection: current, anchor });
      }}><Ellipsis aria-hidden="true" /></IconButton>}
    {createPortal(<Presence show={!!anchor}>
      {menu && anchor && <CollectionPanel menu anchor={anchor} label={menu.name}
        dismiss={() => { setMenu(undefined); focus(menu.id); }}>
        <button type="button" role="menuitem" onClick={() => rename(menu, anchor)}>{t('library.collections.rename')}</button>
        <button type="button" role="menuitem" disabled={live[0]?.id === menu.id} onClick={() => move(menu, -1)}>{t('library.collections.moveLeft')}</button>
        <button type="button" role="menuitem" disabled={live.at(-1)?.id === menu.id} onClick={() => move(menu, 1)}>{t('library.collections.moveRight')}</button>
        <button type="button" role="menuitem" onClick={() => { setMenu(undefined); setDeleting(menu); }}>{t('library.collections.delete')}</button>
      </CollectionPanel>}
    </Presence>, list.current?.closest('.app-shell') ?? document.body)}
    {deleting && <DeleteDialog collection={deleting} close={deleted => {
      setDeleting(undefined);
      if (deleted && deleting.id === props.current) props.onSelect('all');
      focus(deleted ? (props.current === deleting.id ? 'all' : props.current) : deleting.id);
    }} />}
  </div>;
}
