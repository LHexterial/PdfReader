import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Bookmark, ListTree, Search, Settings } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useBookmarkStore } from '../../store/useBookmarkStore';
import { useReaderStore } from '../../store/useReaderStore';
import type { OutlineItem } from '../../types';
import { fuzzyMatch } from '../../utils/fuzzyMatch';
import { platformShortcut } from '../../utils/platformKeys';
import { useFlipItems, useSlidingIndicator } from '../../utils/slidingIndicator';
import { useModalDialog } from '../../utils/presence';
import { MiniPage, MiniPageActive } from '../icons/phase17';
import { onDialogBackdropClick, useBottomScrollShade } from './controls';
import { settingsCategories, useShellActions, useShellCommands } from './shellActions';
import type { ShellAction } from './shellActions';
import './CommandPalette.css';

const RECENT_KEY = 'lexipdf-palette-recent';
const MAX_RECENT = 5;
/** Without a query each group shows only its first few items; typing searches everything. */
const IDLE_LIMIT = { buffers: 5, actions: 8, outline: 0, bookmarks: 0, recents: 3, settings: 0 } as const;
const QUERY_LIMIT = 8;

type Group = keyof typeof IDLE_LIMIT;
const groupKeys = {
  buffers: 'palette.groupBuffers',
  actions: 'palette.groupActions', outline: 'palette.groupOutline', bookmarks: 'palette.groupBookmarks',
  recents: 'palette.groupRecents', settings: 'palette.groupSettings',
} as const;

interface Item {
  id: string;
  group: Group;
  label: string;
  detail?: string;
  icon: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  hint?: string;
  recent?: boolean;
  current?: boolean;
  stateKind?: ShellAction['stateKind'];
  pressed?: boolean;
  dialog?: boolean;
  indices?: number[];
  score?: number;
  run: () => void;
}

export function readRecentCommands(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function rememberCommand(id: string) {
  try {
    const next = [id, ...readRecentCommands().filter((other) => other !== id)].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Private mode: ordering just isn't remembered.
  }
}

function flattenOutline(items: readonly OutlineItem[], out: OutlineItem[] = []) {
  for (const item of items) {
    if (item.pageNumber !== null) out.push(item);
    flattenOutline(item.items, out);
  }
  return out;
}

/** The label as one inline run, matched characters grouped into as few marks as possible. */
function Highlighted({ text, indices }: { text: string; indices?: number[] }) {
  if (!indices?.length) return <span>{text}</span>;
  const marked = new Set(indices);
  const runs: { text: string; mark: boolean }[] = [];
  [...text].forEach((char, index) => {
    const mark = marked.has(index);
    const last = runs.at(-1);
    if (last && last.mark === mark) last.text += char;
    else runs.push({ text: char, mark });
  });
  return <span>{runs.map((run, index) => run.mark
    ? <mark key={index}>{run.text}</mark> : <Fragment key={index}>{run.text}</Fragment>)}</span>;
}

/**
 * The command palette (Phase 16 §2.8), opened with Ctrl / ⌘ + K: every action the top bar used to show, plus the
 * outline (auto outline included), bookmarks, recent documents and settings categories. Loaded on demand.
 */
export default function CommandPalette({ onClose }: { onClose: (restoreFocus?: boolean) => void }) {
  const { locale, t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const actions = useShellActions();
  const commands = useShellCommands();
  const { state, recents, openRecent, goToPage, switchTab } = useReaderStore();
  const { bookmarks } = useBookmarkStore();
  const [recentIds] = useState(readRecentCommands);
  useModalDialog(dialog);
  const input = useRef<HTMLInputElement>(null);
  // After showModal(): React's autoFocus runs while the dialog is still closed, where focus can't land.
  useLayoutEffect(() => input.current?.focus(), []);

  const reader = state.opened && !state.deskOpen ? state.opened : null;
  const { tabs, activeTabId, deskOpen } = state;
  const items = useMemo(() => {
    const all: Item[] = [];
    const openDocumentIds = new Set<string>();
    for (const tab of tabs) {
      openDocumentIds.add(tab.documentId);
      const current = tab.tabId === activeTabId && !deskOpen;
      const PageIcon = current ? MiniPageActive : MiniPage;
      all.push({
        id: `buffer:${tab.tabId}`, group: 'buffers', label: tab.docMeta.name, current, icon: <PageIcon aria-hidden="true" />,
        detail: t('welcome.pageOf', { page: tab.currentPage, total: tab.docMeta.numPages }),
        run: () => {
          if (deskOpen && commands?.switchDeskTab) commands.switchDeskTab(tab.tabId, tab.documentId);
          else void switchTab(tab.tabId);
        },
      });
    }
    for (const action of actions) {
      const disabled = action.disabled || (action.needsDocument && !reader);
      all.push({
        id: `action:${action.id}`, group: 'actions', label: action.label, icon: <action.Icon aria-hidden="true" />,
        shortcut: action.shortcut, dialog: action.dialog, disabled,
        stateKind: action.stateKind, pressed: action.pressed,
        hint: action.needsDocument && !reader ? t('palette.needsDocument') : undefined,
        recent: recentIds.includes(`action:${action.id}`),
        run: () => action.run(),
      });
    }
    if (reader) {
      for (const item of flattenOutline(reader.outline)) {
        all.push({
          id: `outline:${item.id}`, group: 'outline', label: item.title, icon: <ListTree aria-hidden="true" />,
          detail: t('palette.page', { page: item.pageNumber! }),
          run: () => goToPage(item.pageNumber!, item.top === undefined ? undefined
            : { x: 0.08, y: item.top, width: 0.84, height: 0.02 }, true),
        });
      }
      for (const bookmark of bookmarks) {
        all.push({
          id: `bookmark:${bookmark.id}`, group: 'bookmarks', label: bookmark.title, icon: <Bookmark aria-hidden="true" />,
          detail: t('palette.page', { page: bookmark.pageNumber }), run: () => goToPage(bookmark.pageNumber, undefined, true),
        });
      }
    }
    for (const meta of recents) {
      if (openDocumentIds.has(meta.id)) continue;
      all.push({
        id: `recent:${meta.id}`, group: 'recents', label: meta.name, icon: <MiniPage aria-hidden="true" />,
        detail: t('welcome.pageOf', { page: meta.lastPage, total: meta.numPages }), run: () => void openRecent(meta),
      });
    }
    for (const category of settingsCategories) {
      all.push({
        id: `settings:${category}`, group: 'settings', label: t(`prefs.category.${category}`), icon: <Settings aria-hidden="true" />,
        detail: t('prefs.title'), dialog: true, run: () => commands?.openSettings(category),
      });
    }
    return all;
  }, [tabs, activeTabId, deskOpen, switchTab, actions, reader, bookmarks, recents, recentIds, commands, goToPage, openRecent, t]);

  const groups = useMemo(() => {
    const searching = query.trim().length > 0;
    const byGroup = new Map<Group, Item[]>();
    for (const item of items) {
      if (!searching && item.id === 'action:palette') continue;
      let entry: Item = item;
      if (searching) {
        const match = fuzzyMatch(item.label, query);
        if (!match) continue;
        // Recently used actions lead; enabled ones before ones that can't run right now.
        entry = { ...item, indices: match.indices, score: match.score + (item.recent ? 40 : 0) - (item.disabled ? 25 : 0) };
      } else if (item.group === 'actions') {
        entry = { ...item, score: (item.recent ? 1000 - recentIds.indexOf(item.id) : 0) - (item.disabled ? 500 : 0) };
      }
      byGroup.set(item.group, [...(byGroup.get(item.group) ?? []), entry]);
    }
    return (Object.keys(groupKeys) as Group[]).flatMap((group) => {
      const list = byGroup.get(group) ?? [];
      const sorted = searching || group === 'actions' ? list.toSorted((a, b) => (b.score ?? 0) - (a.score ?? 0)) : list;
      const limited = sorted.slice(0, searching ? QUERY_LIMIT : IDLE_LIMIT[group]);
      return limited.length ? [{ group, items: limited }] : [];
    });
  }, [items, query, recentIds]);
  const flat = groups.flatMap(({ items }) => items);
  const current = Math.min(active, Math.max(0, flat.length - 1));
  const results = useRef<HTMLDivElement>(null);
  useBottomScrollShade(results, true);
  const activeId = flat[current]?.id;
  const cursor = useSlidingIndicator(results, '[aria-selected="true"]', activeId, 1);
  useFlipItems(results, JSON.stringify(flat.map(({ id }) => id)), 1);
  const optionId = (index: number) => `${listId}-option-${index}`;

  const run = (item: Item | undefined) => {
    if (!item || item.disabled) return;
    if (item.id === 'action:palette') {
      setQuery('');
      setActive(0);
      input.current?.focus();
      return;
    }
    if (item.group === 'actions') rememberCommand(item.id);
    if (item.id === 'action:open') {
      // The native file picker needs the original click or keydown gesture.
      item.run();
      onClose();
      return;
    }
    onClose(!item.dialog);
    // Close the palette before another dialog takes focus.
    requestAnimationFrame(() => item.run());
  };
  const move = (delta: number) => {
    if (!flat.length) return;
    const next = (current + delta + flat.length) % flat.length;
    setActive(next);
    dialog.current?.querySelector(`#${CSS.escape(optionId(next))}`)?.scrollIntoView?.({ block: 'nearest' });
  };

  let index = -1;
  return <dialog ref={dialog} className="command-palette scroll-area" aria-label={t('palette.title')}
    onClick={(event) => onDialogBackdropClick(event, onClose)}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="palette-input">
      <Search aria-hidden="true" />
      <input ref={input} type="text" role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={flat.length ? optionId(current) : undefined} aria-label={t('palette.title')}
        placeholder={t('palette.placeholder')} value={query} spellCheck={false} autoComplete="off"
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown') { event.preventDefault(); move(1); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
          else if (event.key === 'Home' && event.ctrlKey) { event.preventDefault(); setActive(0); }
          else if (event.key === 'Enter') { event.preventDefault(); run(flat[current]); }
          else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); onClose(); }
        }} />
      <kbd>Esc</kbd>
    </div>
    <div className="palette-results indicator-track scroll-area" ref={results} role="listbox" id={listId} aria-label={t('palette.results')}>
      <span className="sliding-indicator palette-cursor" ref={cursor} data-target={flat.length ? optionId(current) : undefined} aria-hidden="true" />
      {groups.length === 0 && <p className="palette-empty" role="status">{t('palette.empty')}</p>}
      {groups.map(({ group, items }) => <div role="group" key={group} aria-labelledby={`${listId}-${group}`}>
        <div className="palette-group" id={`${listId}-${group}`} role="presentation">{t(groupKeys[group])}</div>
        {items.map((item) => {
          index++;
          const position = index;
          return <div key={item.id} role="option" id={optionId(position)} className="palette-option" data-flip-key={item.id}
            aria-selected={position === current} aria-disabled={item.disabled || undefined}
            onPointerMove={() => { if (position !== current) setActive(position); }}
            onClick={() => run(item)}>
            {item.icon}
            <span className="palette-label"><Highlighted text={item.label} indices={item.indices} />
              {item.hint && <small className="action-hint">{item.hint}</small>}</span>
            {item.recent && item.group === 'actions' && <span className="palette-tag">{t('palette.recentTag')}</span>}
            {item.detail && <span className="palette-detail">{item.detail}</span>}
            {item.current && <span className="palette-tag">{t('buffers.current')}</span>}
            {item.stateKind === 'toggle' && <span className="palette-state" data-on={item.pressed || undefined}>
              {t(item.pressed ? 'palette.stateOn' : 'palette.stateOff')}
            </span>}
            {item.stateKind === 'radio' && item.pressed && <span className="palette-state" data-on="true">{t('buffers.current')}</span>}
            {item.shortcut && <kbd>{platformShortcut(item.shortcut)}</kbd>}
          </div>;
        })}
      </div>)}
    </div>
    <div className="palette-shade" aria-hidden="true" />
    <footer className="palette-footer" aria-hidden="true">
      <span><kbd>↑</kbd><kbd>↓</kbd> {t('palette.hintSelect')}</span>
      <span><kbd>↵</kbd> {t('palette.hintRun')}</span>
      <span><kbd>Esc</kbd> {t('palette.hintClose')}</span>
      {locale === 'zh-CN' && <span className="palette-pinyin">{t('palette.pinyinHint')}</span>}
    </footer>
  </dialog>;
}
