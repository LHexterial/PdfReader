import { Fragment, lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Bookmark, Hash, ListTree, Search, Settings, X } from 'lucide-react';
import { catalogue, commandsWithoutDocument, runCommand } from '../../core/commands/catalogue';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { isAiConfigured } from '../../core/translation/aiProvider';
import { showSheet } from '../../core/notebook/storage';
import { useOptionalTranslationActions } from '../../store/useTranslationStore';
import { usePlaceholders } from '../../store/placeholdersView';
import { useBookmarkStore } from '../../store/useBookmarkStore';
import { useReaderStore } from '../../store/useReaderStore';
import { takeDeskSearchRequest } from '../../store/deskSearchView';
import { openLibrary } from '../../store/libraryView';
import { useOnceHint } from '../../store/onceHints';
import type { DeskScope, LibraryCollection, OutlineItem } from '../../types';
import { fuzzyMatch } from '../../utils/fuzzyMatch';
import { platformShortcut } from '../../utils/platformKeys';
import { useFlipItems, useSlidingIndicator } from '../../utils/slidingIndicator';
import { useModalDialog, usePresenceClosing } from '../../utils/presence';
import { Collections, DeskSearch } from '../icons/library';
import type { DeskControls, OpenFileToGo } from './DeskSearchResults';
import { StudySheet } from '../icons/sheet';
import { sheetLabels } from '../sheet/labels';
import { MiniPage, MiniPageActive } from '../icons/phase17';
import { useLayoutsMenu } from './layoutsMenu';
import { commandIcons } from './commandIcons';
import { onDialogBackdropClick, useBottomScrollShade } from './controls';
import { settingsCategories, useShellActions, useShellCommands } from './shellActions';
import type { ShellAction } from './shellActions';
import './CommandPalette.css';

const DeskSearchResults = lazy(() => import('./DeskSearchResults'));
const paletteIcons = { Collections, DeskSearch };
const scopes: DeskScope[] = ['commands', 'everything', 'document', 'notes', 'words', 'full-text'];
const scopeKey = (id: DeskScope) => id === 'full-text' ? 'fullText' : id;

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
export default function CommandPalette({ onClose, openFileToGo }: {
  onClose: (restoreFocus?: boolean) => void; openFileToGo?: OpenFileToGo;
}) {
  const { locale, t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [scope, setScope] = useState<DeskScope>('commands');
  const previousScope = useRef(scope);
  const [announcement, announce] = useState('');
  const layouts = useLayoutsMenu();
  const [collections, setCollections] = useState<LibraryCollection[]>([]);
  const [deskCount, setDeskCount] = useState(0);
  const desk = useRef<DeskControls>(null);
  const wide = scope !== 'commands';
  const scopesRef = useRef<HTMLDivElement>(null);
  const scopeIndicator = useSlidingIndicator(scopesRef, '[aria-checked="true"]', scope, 2);
  const searchHint = useOnceHint('desk-search');
  const closing = usePresenceClosing();
  const actions = useShellActions(false, paletteIcons);
  const commands = useShellCommands();
  const { state, recents, openRecent, goToPage, switchTab, setRightTab } = useReaderStore();
  const { bookmarks } = useBookmarkStore();
  const ai = useOptionalTranslationActions()?.getSnapshot().settings.ai;
  const [recentIds] = useState(readRecentCommands);
  useModalDialog(dialog);
  const input = useRef<HTMLInputElement>(null);
  // After showModal(): React's autoFocus runs while the dialog is still closed, where focus can't land.
  useLayoutEffect(() => input.current?.focus(), []);

  const reader = state.opened && !state.deskOpen ? state.opened : null;
  const { tabs, activeTabId, deskOpen, activeWindowId } = state;
  const placeholders = usePlaceholders(reader?.docMeta.id ?? '', reader?.docMeta.numPages);
  const available = scopes.filter(id => id !== 'document' || reader);
  const changeScope = (id: DeskScope) => {
    input.current?.focus();
    if (scope === id) return;
    if (wide && searchHint.show) searchHint.spend();
    setScope(id);
    setActive(0);
    setDeskCount(0);
    announce(t('search.scopeAnnounce', { scope: t(`search.scope.${scopeKey(id)}`) }));
  };

  // Consume requests after mount, including a reopen during Presence's exit animation.
  useLayoutEffect(() => {
    if (closing) return;
    const request = takeDeskSearchRequest();
    if (!request) return;
    setScope(request.scope === 'document' && !reader ? 'everything' : request.scope);
    setQuery(request.query);
    // Wait for the controlled value to commit before positioning the caret.
    queueMicrotask(() => input.current?.setSelectionRange(request.query.length, request.query.length));
    setActive(0);
    input.current?.focus();
  }, [closing, reader]);

  useLayoutEffect(() => {
    if (previousScope.current === scope) return;
    previousScope.current = scope;
    scopesRef.current?.querySelector('[aria-checked="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [scope]);

  useEffect(() => {
    let live = true;
    void import('../../core/storage/db').then(({ collectionsStorage }) => collectionsStorage.get()).then(map => {
      if (live) setCollections(Object.values(map).filter(c => !c.removedAt).sort((a, b) => a.order - b.order));
    }).catch(() => { /* Commands remain available without storage. */ });
    return () => { live = false; };
  }, []);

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
    // Phase 28 R11 · registry commands. A command that can't act yet (a stub) resolves quietly.
    for (const command of catalogue) {
      if (!command.palette) continue;
      const Icon = commandIcons[command.icon ?? ''] ?? Hash;
      const id = `command:${command.name}`;
      const blocked = !commandsWithoutDocument.has(command.name) && !reader;
      const row = (args: unknown, extra: Partial<Item> = {}): Item => ({
        id, group: 'actions', label: t(command.labelKey as MessageKey), icon: <Icon aria-hidden="true" />,
        shortcut: command.shortcut, disabled: blocked, hint: blocked ? t('palette.needsDocument') : undefined,
        recent: recentIds.includes(extra.id ?? id),
        run: () => void runCommand(command.name, args, {
          documentId: reader?.docMeta.id, paneId: activeWindowId ?? undefined, locale,
        }),
        ...extra,
      });
      const none = reader && !placeholders.length
        ? { disabled: true, hint: t('placeholder.none') } : {};
      if (command.name === 'go_to_placeholder') {
        if (reader && placeholders.length) {
          for (const { slot, page } of placeholders) all.push(row(slot, {
            id: `${id}:${slot}`, label: t('palette.goToPlaceholder', { n: slot }),
            detail: t('palette.page', { page }), shortcut: undefined, recent: recentIds.includes(`${id}:${slot}`),
          }));
        } else all.push(row('next', { label: t('placeholder.next'), ...none }));
      } else all.push(row(undefined, command.name === 'clear_placeholders' ? none : {}));
    }
    // Only with an AI service: without one, nothing leads to a new sheet.
    if (reader && ai?.enabled && isAiConfigured(ai)) all.push({
      id: 'sheet', group: 'actions', label: sheetLabels[locale].name, icon: <StudySheet aria-hidden="true" />,
      recent: recentIds.includes('sheet'), run: () => showSheet(reader.docMeta.id, activeWindowId ?? undefined),
    }, {
      id: 'recent-sheets', group: 'actions', label: sheetLabels[locale].recent, icon: <StudySheet aria-hidden="true" />,
      recent: recentIds.includes('recent-sheets'), run: () => {
        const id = reader.docMeta.id;
        void import('../../store/sheetSession').then(({ sheetSession }) => {
          showSheet(id, activeWindowId ?? undefined);
          sheetSession(id).list(true);
        });
      },
    }, {
      id: 'make-sheet', group: 'actions', label: sheetLabels[locale].make, icon: <StudySheet aria-hidden="true" />,
      recent: recentIds.includes('make-sheet'), run: () => {
        void import('../../store/sheetSession').then(({ sheetSession }) => sheetSession(reader.docMeta.id).ask('make'));
        setRightTab('ask', true, true);
      },
    });
    for (const layout of layouts) {
      const id = 'command:open_layout:' + layout.id;
      const Icon = commandIcons.DeskLayout;
      all.push({ id, group: 'actions', label: t('palette.openLayout', { name: layout.name }), icon: <Icon aria-hidden="true" />,
        recent: recentIds.includes(id), run: () => void runCommand('open_layout', layout.id, { locale }) });
    }
    for (const collection of collections) {
      const id = 'collection:' + collection.id;
      all.push({
        id, group: 'actions', label: t('palette.libraryCollection', { name: collection.name }),
        icon: <Collections aria-hidden="true" />, recent: recentIds.includes(id),
        run: () => { openLibrary({ collection: collection.id }); if (reader) window.dispatchEvent(new CustomEvent('lexipdf:open-desk')); },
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
  }, [layouts, collections, tabs, activeTabId, deskOpen, switchTab, setRightTab, actions, reader, bookmarks, recents, recentIds,
    commands, goToPage, openRecent, t, locale, activeWindowId, placeholders, ai]);

  const groups = useMemo(() => {
    if (wide) return [];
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
  }, [wide, items, query, recentIds]);
  const flat = groups.flatMap(({ items }) => items);
  const count = wide ? deskCount : flat.length;
  const current = Math.min(active, Math.max(0, count - 1));
  const results = useRef<HTMLDivElement>(null);
  useBottomScrollShade(results, !wide);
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
    if (!count) return;
    const next = (current + delta + count) % count;
    setActive(next);
    dialog.current?.querySelector(`#${CSS.escape(optionId(next))}`)?.scrollIntoView?.({ block: 'nearest' });
  };

  const updateQuery = (value: string) => {
    setQuery(value);
    setActive(0);
    input.current?.focus();
  };
  let index = -1;
  return <dialog ref={dialog} data-scope={scope} data-wide={wide ? '' : undefined} className="command-palette scroll-area" aria-label={t('palette.title')}
    onClick={(event) => onDialogBackdropClick(event, onClose)}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="palette-input">
      {wide ? <DeskSearch aria-hidden="true" /> : <Search aria-hidden="true" />}
      <input ref={input} type="text" role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={count ? optionId(current) : undefined} aria-label={t('palette.title')}
        placeholder={wide ? t(`search.placeholder.${scope === 'full-text' ? 'fullText' : scope}`) : t('palette.placeholder')} value={query} spellCheck={false} autoComplete="off"
        onChange={event => updateQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Tab') {
            event.preventDefault();
            changeScope(available[(available.indexOf(scope) + (event.shiftKey ? -1 : 1) + available.length) % available.length]);
          } else if (event.key === 'ArrowDown') { event.preventDefault(); move(1); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
          else if (event.key === 'Home' && event.ctrlKey) { event.preventDefault(); setActive(0); }
          else if (event.key === 'Enter') {
            event.preventDefault();
            if (wide) desk.current?.run(event);
            else run(flat[current]);
          }
          else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); onClose(); }
        }} />
      <kbd key={wide ? 'search-escape' : 'commands-escape'}>Esc</kbd>
    </div>
    <div ref={scopesRef} className="palette-scopes" role="radiogroup" aria-label={t('search.scopesLabel')}>
      {available.map(id => <button type="button" className="palette-scope" key={id} role="radio" tabIndex={-1}
        aria-checked={id === scope} onClick={() => changeScope(id)}>{t(`search.scope.${scopeKey(id)}`)}</button>)}
      <span key={scope} ref={scopeIndicator} className="palette-scope-indicator" aria-hidden="true" />
    </div>
    <span className="visually-hidden" aria-live="polite">{announcement}</span>
    {wide && searchHint.show && <div className="palette-search-hint">{t('search.hint')}
      <button type="button" aria-label={t('app.dismissMessage')} onClick={() => { searchHint.spend(); input.current?.focus(); }}>
        <X aria-hidden="true" />
      </button>
    </div>}
    {wide ? <Suspense fallback={<div className="desk-search-body" style={{ flex: 1 }} aria-hidden="true" />}>
      <DeskSearchResults controls={desk} scope={scope} query={query} listId={listId} active={current}
        setActive={setActive} setCount={setDeskCount} setQuery={updateQuery} onClose={onClose} openFileToGo={openFileToGo} />
    </Suspense> : <>
    <div data-scope-changed={announcement ? '' : undefined} className="palette-results indicator-track scroll-area" ref={results} role="listbox" id={listId} aria-label={t('palette.results')}>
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
    </>}
    <footer key={wide ? 'search' : 'commands'} className="palette-footer" aria-hidden="true">
      <span><kbd>↑</kbd><kbd>↓</kbd> {t('palette.hintSelect')}</span>
      <span><kbd>↵</kbd> {t('palette.hintRun')}</span>
      <span><kbd>Esc</kbd> {t('palette.hintClose')}</span>
      {locale === 'zh-CN' && <span className="palette-pinyin">{t('palette.pinyinHint')}</span>}
    </footer>
  </dialog>;
}
