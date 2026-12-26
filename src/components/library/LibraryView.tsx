import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { ComponentProps, DragEvent, KeyboardEvent, MouseEvent, RefObject } from 'react';
import { ArrowLeft, ArrowUpDown, CalendarDays, Check, FolderOpen, LibraryBig, LayoutGrid, List, Search, X } from 'lucide-react';
import { MAX_TOTAL_CACHED_PDF_BYTES } from '../../core/storage/db';
import { resolveVocabulary } from '../../core/vocab/vocabularyPreferences';
import { useI18n } from '../../i18n';
import { isMobileViewport, subscribeRuntimeViewport } from '../../platform/runtime';
import { closeLibrary, useLibraryRoute, type LibraryPlace } from '../../store/libraryView';
import { useOnceHint } from '../../store/onceHints';
import { useOptionalHistoryActions } from '../../store/useHistoryStore';
import { useLibrary } from '../../store/useLibrary';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import type { CatalogueEngine, DeskResult, LibraryCardModel, PdfDocumentMeta } from '../../types';
import { formatBytes } from '../../utils/format';
import { useReducedMotion } from '../../utils/motion';
import { exitDuration } from '../../utils/motionTokens';
import { Presence } from '../../utils/presence';
import { useFlipItems } from '../../utils/slidingIndicator';
import { Collections, KeepOnDevice, NotOnDevice, PinMark, ReadingLog as LogIcon } from '../icons/library';
import { EmptyCollectionIllustration } from '../icons/EmptyIllustrations';
import { Ornament } from '../ornaments/Ornament';
import { hasSeen, markSeen } from '../ornaments/ornamentMemory';
import shelf from '../ornaments/art/library-shelf.svg?raw';
import { CollectionTabs } from './CollectionTabs';
import { CollectionsPopover } from './CollectionsPopover';
import { LibraryCard, LibraryCiteItem, LibraryConnectionsItem } from './LibraryCard';
import { LibraryFloat, ReadingLog } from './ReadingLog';
import { DeskLayout } from '../icons/desk';
import { ConnectedFilterChip } from './ConnectedFilterChip';
import type { ShelfHandle } from './ShelfView';
import './library.css';

const ReadingCalendar = lazy(() => import('./ReadingCalendar'));
const LayoutsFloat = lazy(() => import('../layout/LayoutsFloat'));
const modes = ['list', 'grid', 'shelf'] as const;

// Not lazy(): React holds a Suspense reveal back for 300 ms, and the shelf is the whole view. Without its file (offline,
// or just updated) the list stands in.
let ShelfView: typeof import('./ShelfView').default | undefined;
const loadShelf = () => import('./ShelfView').then(module => { ShelfView = module.default; });
/** The pointer or the focus on its button is notice enough to fetch it. */
const expectShelf = () => { if (!ShelfView) void loadShelf().catch(() => undefined); };
function useShelfView(wanted: boolean) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(ShelfView ? 'ready' : 'loading');
  useEffect(() => {
    if (!wanted || ShelfView) return;
    let live = true;
    void loadShelf().then(() => { if (live) setState('ready'); }, () => { if (live) setState('failed'); });
    return () => { live = false; };
  }, [wanted]);
  return state;
}

const sorts = ['recent', 'progress', 'time', 'name', 'due', 'added'] as const;
const filterKeys = { 'in-progress': 'inProgress', finished: 'finished', 'not-here': 'notHere' } as const;
const emptyMatches = new Map<string, DeskResult>();
const cardNode = (id: string) => document.getElementById('lib-' + id);
/** Where a card begins, below the top of the scroll area. A lifted book is measured by its shelf. */
function cardTop(id: string | undefined, scroller?: Element | null) {
  const node = id === undefined ? null : cardNode(id);
  return node && scroller ? (node.closest('.shelf-row') ?? node).getBoundingClientRect().top - scroller.getBoundingClientRect().top : undefined;
}
/** How long the Library keeps its place on a return while the shelf and the list settle. Any input ends it sooner. */
const RETURN_MS = 1000;

function Shelf({ eligible, empty }: { eligible: boolean; empty: boolean }) {
  // Freeze the tempo for this visit. Search, selection and collection changes reuse the drawing.
  const [motion] = useState(() => !eligible || document.documentElement.dataset.viewTransition === 'desk'
    ? 'still' : hasSeen('library-shelf') ? 'again' : 'first');
  useEffect(() => { if (motion === 'first') markSeen('library-shelf'); }, [motion]);
  return <div className="library-hero" aria-hidden="true">
    <Ornament data-empty={empty ? 'true' : undefined} svg={shelf} name="library-shelf"
      still={motion === 'still'} data-replay={motion === 'again' ? 'true' : undefined} />
    <Presence show={empty}><EmptyCollectionIllustration /></Presence>
  </div>;
}

// Keep memoized cards stable when only the scroll window moves. Event handlers
// still read the selection, anchor and sort order from the latest commit.
type CardEvents = Pick<ComponentProps<typeof LibraryCard>, 'onActivate' | 'onDragStart' | 'onDragEnd' | 'onMenu' | 'onReattached'>;
function useCardEvents(events: CardEvents) {
  const latest = useRef(events);
  useLayoutEffect(() => { latest.current = events; });
  return useMemo<CardEvents>(() => ({
    onActivate: (...args) => latest.current.onActivate(...args),
    onDragStart: (...args) => latest.current.onDragStart(...args),
    onDragEnd: () => latest.current.onDragEnd(),
    onMenu: (...args) => latest.current.onMenu(...args),
    onReattached: meta => latest.current.onReattached(meta),
  }), []);
}

function useSearchableLibrary() {
  const { place } = useLibraryRoute();
  const [matches, setMatches] = useState(place?.matches ?? emptyMatches);
  const library = useLibrary(matches);
  const text = library.query.trim();
  const matched = useRef(place?.query.trim());
  const engine = useRef<CatalogueEngine>(undefined);
  useEffect(() => () => engine.current?.release(), []);
  useLayoutEffect(() => {
    if (matched.current !== text) setMatches(emptyMatches);
    matched.current = text;
  }, [text]);
  useEffect(() => {
    if (!text) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const { catalogueEngine } = await import('../../core/search/catalogue');
        if (signal.aborted) return;
        engine.current = catalogueEngine;
        const results = await catalogueEngine.byDocument(text, signal);
        if (!signal.aborted) setMatches(results);
      } catch { /* Name and collection matches remain usable without the index. */ }
    }, 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text]);
  return { ...library, matches };
}

// Only layout changes read the container geometry. Scroll events need just scrollTop.
function useCardWindow(list: RefObject<HTMLDivElement | null>, grid: boolean, narrow: boolean,
  snippets: boolean, count: number, layoutKey: string) {
  const stride = grid ? 208 : snippets ? 100 : 80;
  const [bounds, setBounds] = useState({ first: 0, end: 12, columns: 1 });
  useLayoutEffect(() => {
    if (!list.current) return;   // The shelf keeps its own rows.
    const node = list.current;
    const parent = node.closest<HTMLElement>('.welcome-scroll') ?? node.parentElement!;
    let top: number, height: number, columns: number;
    function scroll() {
      const y = parent.scrollTop - top;
      const first = Math.max(0, Math.floor(y / stride) - 12);
      const end = Math.max(0, Math.ceil((y + height) / stride) + 12);
      setBounds(old => old.first === first && old.end === end && old.columns === columns
        ? old : { first, end, columns });
    }
    function resize() {
      top = node.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop;
      height = parent.clientHeight || innerHeight;
      columns = !grid ? 1 : narrow ? 2 : Math.max(1, Math.floor((node.clientWidth + 12) / 180));
      scroll();
    }
    resize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(parent);
    observer?.observe(node);
    parent.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      parent.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', resize);
    };
  }, [grid, narrow, stride, list, layoutKey, count]);
  const { columns, first, end } = bounds;
  const rows = Math.ceil(count / columns);
  return { start: first * columns, end: Math.min(count, end * columns), columns,
    style: { gridTemplateRows: rows ? 'repeat(' + rows + ', ' + (stride - (grid ? 12 : 4)) + 'px)' : undefined } };
}

type Menu = { anchor: HTMLElement } & ({ kind: 'sort' } | { kind: 'card' | 'log'; card: LibraryCardModel });
type Popover = { anchor: HTMLElement; ids: string[] };

export default function LibraryView({ onOpenRecent }: { onOpenRecent(meta: PdfDocumentMeta): void }) {
  const { t, locale } = useI18n();
  const history = useOptionalHistoryActions();
  const { splitWindow, getReaderState } = useReaderActions();
  const canSplit = useReaderSelector(s => !!s.state.activeTabId);
  const vocabulary = useReaderSelector(s => s.state.preferences.vocabulary);
  const resolved = useMemo(() => resolveVocabulary(vocabulary), [vocabulary]);
  const narrow = useSyncExternalStore(subscribeRuntimeViewport, isMobileViewport);
  const reduced = useReducedMotion();
  const hint = useOnceHint('library');
  const library = useSearchableLibrary();
  const { cards, visibleCards, collections, tab, setTab, setView, query, setQuery, matches,
    filters, sort, selection, clearSelection, toggleSelect, selectRange } = library;
  const mode = library.shelf ? narrow ? 'list' : 'shelf' : library.view;
  const view: 'list' | 'grid' = mode === 'grid' ? 'grid' : 'list';
  const [panel, setPanel] = useState<{ kind: 'calendar' | 'layouts'; anchor: HTMLElement; day?: string }>();
  const calendarButton = useRef<HTMLButtonElement>(null);
  const layoutsButton = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [popover, setCollectionsPopover] = useState<Popover | null>(null);
  const [dragging, setDragging] = useState<string[]>([]);
  const dragSource = useRef<string>(undefined);
  const [leaving, setLeaving] = useState<{ card: LibraryCardModel; index: number }[]>([]);
  const [place] = useState(library.route.place);
  const [activeId, setActiveId] = useState<string | undefined>(place?.active ?? visibleCards[0]?.meta.id);
  const ids = useMemo(() => visibleCards.map(c => c.meta.id), [visibleCards]);
  // An empty shelf has nothing to focus, so the empty list stands in for it.
  const shelfState = useShelfView(mode === 'shelf');
  const onShelf = mode === 'shelf' && ids.length > 0 && shelfState !== 'failed';
  const shelfRef = useRef<ShelfHandle>(null);
  // A card that is gone since hands over to its old neighbour.
  const previous = useRef(place?.ids ?? ids);
  const focusRequested = useRef(false);
  const [heroSlot] = useState(() => !narrow && tab === 'all' && cards.length > 0);
  const showHero = heroSlot && !narrow;
  const [hasSelected, setHasSelected] = useState(false);
  useEffect(() => { if (selection.size) setHasSelected(true); }, [selection.size]);
  const showHint = hint.show && cards.length > 0;
  // Keep the first-use slot for this visit, so pinning or starting a drag
  // never moves the list under the pointer when it spends the hint.
  const [reserveHint, setReserveHint] = useState(showHint);
  useLayoutEffect(() => { if (showHint) setReserveHint(true); }, [showHint]);
  const grid = view === 'grid';
  const { start, end, columns, style } = useCardWindow(listRef, grid, narrow, !!matches.size, ids.length,
    [showHero, reserveHint, tab, onShelf].join('/'));
  const active = activeId ?? ids[0];
  const activeIndex = ids.indexOf(active);
  const selected = useMemo(() => visibleCards.filter(c => selection.has(c.meta.id)), [selection, visibleCards]);
  useLayoutEffect(() => {
    // A tab or search change must never leave hidden documents targeted by Delete.
    if (selected.length !== selection.size) library.selectAll(selected.map(c => c.meta.id));
  }, [selected, selection]);
  const targets = selection.size ? selected : visibleCards.slice(activeIndex, activeIndex + 1);
  const allPinned = (items: LibraryCardModel[]) => items.every(c => c.meta.pinned);
  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = { all: cards.length, pinned: 0 };
    for (const c of collections) counts[c.id] = 0;
    for (const card of cards) {
      if (card.meta.pinned) counts.pinned++;
      for (const id of card.collections) counts[id]++;
    }
    return counts;
  }, [cards, collections]);
  const emptyCollection = tab !== 'all' && tab !== 'pinned' && tabCounts[tab] === 0;

  useLayoutEffect(() => {
    const root = rootRef.current!;
    const scroll = root.closest('.welcome-scroll');
    if (scroll) scroll.scrollTop = 0;
    // A document to reveal takes the focus itself.
    if (!library.route.reveal) root.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const kind = library.route.panel;
    if (!kind) return;
    // The palette returns the focus first; a float closes when the focus leaves it.
    const frame = requestAnimationFrame(() => {
      const anchor = (kind === 'calendar' ? calendarButton : layoutsButton).current;
      if (anchor) setPanel({ kind, anchor });
    });
    return () => cancelAnimationFrame(frame);
  }, [library.route]);
  useLayoutEffect(() => {
    if (library.route.shelf) setView('shelf');
  }, [library.route]);
  const here = useRef<() => LibraryPlace>(undefined);
  const left = useRef<LibraryPlace>(undefined);
  // A paper that opens at once takes the Library away before the click has made its card the active one.
  const chosen = useRef(active);
  useLayoutEffect(() => {
    chosen.current = active;
    here.current = () => ({ tab, query, filters, data: library.data, matches, ids, active: chosen.current,
      readAt: new Map(cards.map(card => [card.meta.id, card.lastReadAt])),
      top: cardTop(chosen.current, rootRef.current?.closest('.welcome-scroll')) });
  });
  // The cards can only be measured before they are taken off the page.
  useLayoutEffect(() => () => { left.current = here.current?.(); }, []);
  const reader = useRef(getReaderState);
  useLayoutEffect(() => { reader.current = getReaderState; }, [getReaderState]);
  useEffect(() => {
    const scroller = rootRef.current?.closest('.welcome-scroll');
    // App.deskCommit needs the original thumbnail until its async activation.
    return () => {
      const state = reader.current();
      if (!state.deskOpen && state.activeTabId) closeLibrary(left.current);
      else if (scroller?.isConnected) {
        const link = scroller.querySelector<HTMLElement>('.library-link');
        (link ?? scroller.querySelector<HTMLInputElement>('.welcome-composer input'))?.focus({ preventScroll: true });
      }
    };
  }, []);

  function focusCard(id?: string) {
    focusRequested.current = true;
    setActiveId(id);
    const node = id && cardNode(id);
    if (node) {
      node.focus();
      focusRequested.current = false;
    } else if (!id) {
      listRef.current?.focus();
      focusRequested.current = false;
    }
  }
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = ids;
    if (!activeId && active) setActiveId(active);
    if (activeId && activeIndex < 0) {
      const i = old.indexOf(activeId);
      const live = new Set(ids);
      const next = old.slice(i + 1).find(id => live.has(id)) ?? old.slice(0, i).reverse().find(id => live.has(id)) ?? ids[0];
      if (document.activeElement?.matches('input, textarea, [contenteditable], [role=tab], .library-filter')) setActiveId(next);
      else focusCard(next);
    } else if (focusRequested.current || (document.activeElement === document.body && rootRef.current?.isConnected)) {
      focusCard(active);
    }
  }, [ids, activeId, activeIndex, active, selection, view]);
  const revealed = useRef<number>(undefined);
  useLayoutEffect(() => {
    const { reveal, nonce } = library.route;
    if (!reveal || revealed.current === nonce) return;
    // The route also resets the tab and search, so the card may be a render away.
    if (!ids.includes(reveal)) return;
    revealed.current = nonce;
    focusCard(reveal);
  }, [library.route, ids]);
  const returning = useRef(place);
  function settleReturn() {
    const scroller = rootRef.current?.closest('.welcome-scroll');
    const node = active && cardNode(active);
    if (!returning.current || !scroller || !node) return;
    // Only while nothing else has it: a menu or dialog keeps the focus.
    if ([null, document.body, rootRef.current].includes(document.activeElement as HTMLElement | null)) node.focus({ preventScroll: true });
    const { top } = returning.current;
    // A card that grows in as the columns are found is not in its place yet.
    node.getAnimations?.().forEach(animation => animation.finish());
    const drift = top === undefined ? 0 : cardTop(active, scroller)! - top;
    if (Math.abs(drift) < 1) return;
    scroller.scrollTop += drift;
    // The list draws the cards around the new position now, not one frame later.
    scroller.dispatchEvent(new Event('scroll'));
  }
  useLayoutEffect(settleReturn);
  useEffect(() => {
    if (!returning.current) return;
    const stop = () => { returning.current = undefined; };
    const timer = setTimeout(stop, RETURN_MS);
    const inputs = ['pointerdown', 'wheel', 'touchstart', 'keydown'];
    for (const type of inputs) window.addEventListener(type, stop, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const type of inputs) window.removeEventListener(type, stop, true);
    };
  }, []);
  useLayoutEffect(() => {
    if (!leaving.length) return;
    const timer = setTimeout(() => setLeaving([]), reduced ? 0 : exitDuration(2));
    return () => clearTimeout(timer);
  }, [leaving, reduced]);

  // Keep the focused card mounted across large scroll jumps and sort changes.
  const indices = Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i);
  if (activeIndex >= 0 && (activeIndex < start || activeIndex >= end)) indices.push(activeIndex);
  // The native dragend event needs its source to survive auto-scrolling.
  if (dragging.length && dragSource.current) {
    const source = ids.indexOf(dragSource.current);
    if (source >= 0 && !indices.includes(source)) indices.push(source);
  }
  // Scroll changes which elements are mounted, not the document order. Calling
  // FLIP only on reorder keeps its layout reads out of the scroll handler.
  // Swap filtered boxes in place, retaining document ids as FLIP keys for motion.
  // With no FLIP animation, replace moved grid boxes and restore focus in the layout effect.
  const filterKey = [...filters].join('/') + ':';
  const visibleOrderKey = useMemo(() => tab + '/' + view + ids.join(','), [tab, view, ids]);
  useFlipItems(listRef, visibleOrderKey, 2, true);

  function selectTab(id: string) {
    // A short panel must not clamp scrollTop while a partially scrolled strip is in view.
    const root = rootRef.current;
    const scroller = root?.closest('.welcome-scroll');
    if (root && scroller) {
      const row = root.querySelector('.collection-tabs-row');
      const { scrollTop } = scroller;
      const visible = scrollTop > 0 && row && row.getBoundingClientRect().bottom > scroller.getBoundingClientRect().top;
      root.style.minHeight = visible ? `calc(100% + ${scrollTop}px)` : '';
    }
    setTab(id);
  }

  function handleDropCards(collectionId: string, documentIds: string[]) {
    const result = library.assign(documentIds, collectionId, true);
    if (!result.ok) return history?.showToast({ key: result.error });
    const collection = collections.find(c => c.id === collectionId)!.name;
    const count = documentIds.length;
    history?.showToast(count === 1 ? { key: 'library.collections.added', params: { collection } }
      : { key: 'library.collections.addedMany', params: { collection, count } });
  }
  function dragStart(e: DragEvent, id: string) {
    const dragged = selection.has(id) ? [...selection] : [id];
    e.dataTransfer.setData('application/x-lexipdf-library-cards', JSON.stringify(dragged));
    e.dataTransfer.effectAllowed = 'copy';
    rootRef.current!.dataset.draggingCards = dragged.join(',');
    dragSource.current = id;
    setDragging(dragged);
    hint.spend();
  }
  function dragEnd() {
    if (rootRef.current) delete rootRef.current.dataset.draggingCards;
    dragSource.current = undefined;
    setDragging([]);
  }
  function pin(items: LibraryCardModel[]) {
    library.pin(items.map(c => c.meta.id), !allPinned(items));
    hint.spend();
  }
  function remove(items: LibraryCardModel[]) {
    if (!onShelf && !reduced && typeof Element.prototype.getAnimations === 'function') {
      const removed = new Set(items.map(c => c.meta.id));
      setLeaving(indices.filter(i => removed.has(ids[i])).map(index => ({ index, card: visibleCards[index] })));
    }
    library.remove(items.map(c => c.meta));
    clearSelection();
    focusRequested.current = true;
  }
  function open(card?: LibraryCardModel, split = false) {
    if (!card) return;
    if (!card.cached) {
      window.dispatchEvent(new CustomEvent('lexipdf:open-ghost-file', { detail: { documentId: card.meta.id } }));
      return;
    }
    chosen.current = card.meta.id;
    if (split && canSplit) splitWindow('vertical');
    onOpenRecent(card.meta);
  }
  function togglePanel(kind: 'calendar' | 'layouts', anchor: HTMLElement) {
    setPanel(panel?.kind === kind ? undefined : { kind, anchor });
  }
  function extend(id: string) {
    if ((!library.anchor || !ids.includes(library.anchor)) && active) toggleSelect(active);
    selectRange(id, ids);
  }
  function activate(e: MouseEvent, card: LibraryCardModel) {
    const id = card.meta.id;
    focusCard(id);
    if (e.shiftKey) extend(id);
    else if (e.metaKey || e.ctrlKey || selection.size) toggleSelect(id);
    else open(card);
  }
  function cardMenu(anchor: HTMLElement, card: LibraryCardModel) {
    setActiveId(card.meta.id);
    setMenu(menu?.anchor === anchor ? null : { kind: 'card', anchor, card });
  }
  function collect(items: LibraryCardModel[], anchor = barRef.current ?? cardNode(active)) {
    if (anchor && items.length) setCollectionsPopover({ ids: items.map(c => c.meta.id), anchor });
  }
  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    const target = e.target as HTMLElement;
    const key = e.key.toLowerCase();
    if (target.matches('input, textarea, [contenteditable]')) {
      if (key === 'escape') {
        e.preventDefault();
        if (target === searchRef.current && query) setQuery('');
        else rootRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    if (key === 'escape') {
      e.preventDefault();
      if (menu) setMenu(null);
      else if (popover) setCollectionsPopover(null);
      else if (selection.size) clearSelection();
      else if (library.connection) library.clearConnection();
      else if (query) setQuery('');
      else closeLibrary();
      return;
    }
    if (menu || popover || target.closest('[role="dialog"],[role="menu"]')) return;
    const book = onShelf && !e.altKey ? shelfRef.current?.move(active, e.key, e.ctrlKey || e.metaKey) : undefined;
    if (book) {
      e.preventDefault();
      if (e.shiftKey) extend(book);
      focusCard(book);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === 'a') { e.preventDefault(); library.selectAll(ids); }
      return;
    }
    if (e.altKey || (target.closest('button') && (key === 'enter' || key === ' '))) return;
    const delta = key === 'arrowdown' ? columns : key === 'arrowup' ? -columns
      : grid && key === 'arrowleft' ? -1 : grid && key === 'arrowright' ? 1 : 0;
    if (delta) {
      e.preventDefault();
      const id = ids[Math.max(0, Math.min(ids.length - 1, activeIndex + delta))];
      if (id && e.shiftKey) extend(id);
      focusCard(id);
      return;
    }
    switch (key) {
      case 'enter': open(targets[0], e.shiftKey); break;
      case 'p': if (targets.length) pin(targets); break;
      case 't': collect(targets); break;
      case ' ': if (active) { focusCard(active); toggleSelect(active); } break;
      case 'delete': case 'backspace': if (targets.length) remove(targets); break;
      case '/': searchRef.current?.focus(); break;
      case '[': case ']': {
        const tabs = ['all', 'pinned', ...collections.map(c => c.id)];
        selectTab(tabs[(tabs.indexOf(tab) + (key === ']' ? 1 : -1) + tabs.length) % tabs.length]);
        break;
      }
      case 'f10': case 'contextmenu':
        if (key === 'f10' && !e.shiftKey) return;
        if (active && cardNode(active)) cardMenu(cardNode(active)!, visibleCards[activeIndex]);
        break;
      default: return;
    }
    e.preventDefault();
  }

  const count = ids.length.toLocaleString(locale);
  const cache = filters.has('not-here');
  const status = <span key={'status-' + sort} className="library-status"><span key={cache ? 'cache' : 'count'}>{cache ? t('library.cacheUse', {
    used: formatBytes(cards.reduce((sum, c) => sum + (c.cached ? c.meta.size : 0), 0)),
    total: formatBytes(MAX_TOTAL_CACHED_PDF_BYTES),
  }) : t(ids.length === 1 ? 'library.countOne' : 'library.count', { count })}</span></span>;
  const selectedLabel = t('library.selected', { count: selection.size.toLocaleString(locale) });
  const card = menu?.kind === 'card' ? menu.card : undefined;
  const sortName = t(`library.sort.${sort}`);
  const sortLabel = t('library.sortButton', { sort: sortName });
  const [prefix, suffix] = sortLabel.split(sortName);
  const events = useCardEvents({ onMenu: cardMenu, onActivate: activate,
    onDragStart: dragStart, onDragEnd: dragEnd, onReattached: onOpenRecent });
  const cardProps = { ...events, resolved, view, columns, total: ids.length, onFocus: setActiveId };
  return <div ref={rootRef} className="library-view" data-view={mode} data-state="entering"
    aria-labelledby="library-title" tabIndex={-1} onKeyDown={handleKeyDown}>
    <span className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
      {selection.size ? selectedLabel : hasSelected ? t('library.selection.cleared') : null}
    </span>
    <header className="library-head">
      <button type="button" className="chip-button library-back" aria-label={t('library.backAria')} onClick={() => closeLibrary()}>
        <ArrowLeft aria-hidden="true" />{t('library.back')}</button>
      <h1 id="library-title" className="library-title">{t('library.title')}</h1>
      <form role="search" className="library-search" onSubmit={e => e.preventDefault()}>
        <Search aria-hidden="true" />
        <input ref={searchRef} type="search" aria-label={t('library.search')} placeholder={t('library.search')}
          aria-keyshortcuts="/" value={query} onChange={e => setQuery(e.target.value)} />
        {query ? <button type="button" className="icon-button hit" aria-label={t('nav.clearSearch')}
          onClick={() => { setQuery(''); searchRef.current?.focus(); }}><X aria-hidden="true" /></button> : <kbd>/</kbd>}
      </form>
      <div className="library-desk-tools">
        <button ref={calendarButton} type="button" className="icon-button hit" aria-label={t('calendar.title')} data-tip={t('calendar.title')}
          onClick={e => togglePanel('calendar', e.currentTarget)}><CalendarDays aria-hidden="true" /></button>
        <button ref={layoutsButton} type="button" className="icon-button hit" aria-label={t('layouts.libraryButton')} data-tip={t('layouts.title')}
          onClick={e => togglePanel('layouts', e.currentTarget)}><DeskLayout aria-hidden="true" /></button>
      </div>
      <div className="library-view-toggle" role="radiogroup" aria-label={t('library.viewLabel')}
        onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
          e.preventDefault();
          const buttons = e.currentTarget.querySelectorAll('button');
          const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
          const index = (modes.indexOf(mode) + step + buttons.length) % buttons.length;
          e.stopPropagation();
          setView(modes[index]);
          buttons[index].focus();
        }}>
        {modes.map(item => {
          if (item === 'shelf' && narrow) return null;
          const Icon = item === 'list' ? List : item === 'grid' ? LayoutGrid : LibraryBig;
          return <button key={item} type="button" role="radio" aria-checked={mode === item}
            tabIndex={mode === item ? 0 : -1} aria-label={t(item === 'list' ? 'library.viewList'
              : item === 'grid' ? 'library.viewGrid' : 'library.viewShelf')}
            onPointerEnter={item === 'shelf' ? expectShelf : undefined} onFocus={item === 'shelf' ? expectShelf : undefined}
            onClick={() => setView(item)}><Icon aria-hidden="true" /></button>;
        })}
      </div>
    </header>
    <div className="library-tabs">
      {heroSlot && <Shelf eligible={cards.length >= 3} empty={showHero && emptyCollection} />}
      <CollectionTabs collections={collections} counts={tabCounts} current={tab} onSelect={selectTab} onDropCards={handleDropCards} />
    </div>
    <div key={tab} className="library-panel" role="tabpanel" id="collections-panel" aria-labelledby={'collections-tab-' + tab}>
      {selection.size ? <div className="library-selection-bar" data-state="entering" ref={barRef} tabIndex={-1}>
        <span className="library-selection-count" data-reserve={t('library.selected', { count })}>
          <span>{selectedLabel}</span>
        </span>
        <button type="button" className="chip-button" onClick={() => open(selected[0])}>{t('library.menu.open')}</button>
        <button type="button" className="chip-button" onClick={() => pin(selected)}><PinMark aria-hidden="true" />
          <span data-reserve={t('library.menu.unpin')}>
            <span>{t(allPinned(selected) ? 'library.menu.unpin' : 'library.menu.pin')}</span>
          </span></button>
        <button type="button" className="chip-button" onClick={() => collect(selected)}><Collections aria-hidden="true" />
          {t('library.menu.collections')}</button>
        <button type="button" className="chip-button" onClick={() => remove(selected)}>{t('library.menu.remove')}</button>
        <button type="button" className="chip-button library-selection-clear"
          onClick={() => { clearSelection(); focusCard(active); }}><X aria-hidden="true" />{t('library.selection.clear')}</button>
      </div> : <div className="library-toolbar">
        <button type="button" className="library-sort chip-button" aria-haspopup="menu" aria-expanded={menu?.kind === 'sort'}
          onClick={e => setMenu(menu?.kind === 'sort' ? null : { kind: 'sort', anchor: e.currentTarget })}>
          <ArrowUpDown aria-hidden="true" />{prefix}<b>{sortName}</b>{suffix}</button>
        {library.connection ? <ConnectedFilterChip title={library.connection.title} /> : <div key={sort} className="library-filters" role="group" aria-label={t('library.filtersLabel')}>
          {(['in-progress', 'finished', 'not-here'] as const).map(filter =>
            <button key={filter} type="button" className="library-filter" aria-pressed={filters.has(filter)}
              onClick={() => library.toggleFilter(filter)}>
              {filter === 'not-here' && <NotOnDevice aria-hidden="true" />}{t(`library.filter.${filterKeys[filter]}`)}
            </button>)}
        </div>}
        {!narrow && status}
      </div>}
      {narrow && status}
      {(showHint || reserveHint) && <div className={showHint ? 'library-hint' : 'library-hint-slot'}
        inert={!showHint} role="note">{t(collections.length ? 'library.hint' : 'library.hintStart')}
        <button type="button" className="icon-button hit" aria-label={t('app.dismissMessage')} onClick={hint.spend}>
          <X aria-hidden="true" /></button></div>}
      {onShelf ? ShelfView && <ShelfView {...events} ref={shelfRef} cards={visibleCards} sort={sort}
        collections={collections} matches={matches} active={active} selection={selection} dragging={dragging}
        menuFor={card?.meta.id} onFocus={setActiveId} onLayout={() => { if (focusRequested.current) focusCard(active); settleReturn(); }} />
      : <div ref={listRef} className="library-list" role="listbox" aria-multiselectable="true"
        aria-label={t('library.listLabel')} tabIndex={ids.length ? -1 : 0} data-snippets={!!matches.size || undefined} style={style}>
        {indices.map(index => {
          const id = ids[index];
          return <LibraryCard {...cardProps} key={filterKey + (reduced ? view + index + ':' : '') + id} card={visibleCards[index]} index={index} hit={matches.get(id)}
            active={active === id} selected={selection.has(id)} dragging={dragging.includes(id)} menuOpen={card?.meta.id === id} />;
        })}
        {!reduced && leaving.map(({ card, index }) => !ids.includes(card.meta.id) &&
          <LibraryCard {...cardProps} key={'leaving-' + card.meta.id} card={card} index={index} leaving
            active={false} selected={false} dragging={false} menuOpen={false} />)}
      </div>}
      {!ids.length && <div className="library-empty">
        {emptyCollection ? <>{!showHero && <EmptyCollectionIllustration />}{t('library.empty.collection')}</>
          : filters.size ? <>{t('library.empty.filtered')}
          <button type="button" className="chip-button" onClick={library.clearFilters}>{t('library.clearFilters')}</button></>
          : query.trim() ? t('library.empty.search', { query: query.trim() })
          : tab === 'pinned' ? t('library.empty.pinned')
          : t('welcome.recentsEmpty')}
      </div>}
    </div>
    {/* Keep each exit observer in the portal with the surface it waits for. */}
    {createPortal(<>
    <Presence show={!!panel && library.loaded}>{panel && <Suspense fallback={null}>
      {panel.kind === 'calendar'
        ? <ReadingCalendar key={panel.day} anchor={panel.anchor} sessions={library.sessions} cards={cards} day={panel.day}
          onOpen={card => { setPanel(undefined); open(card); }} onClose={() => setPanel(undefined)} />
        : <LayoutsFloat anchor={panel.anchor} onClose={() => setPanel(undefined)} />}
    </Suspense>}</Presence>
    <Presence show={!!menu}>{menu && (menu.kind === 'log'
      ? <ReadingLog anchor={menu.anchor} documentId={menu.card.meta.id} sessions={library.sessions} onClose={() => setMenu(null)}
        onAllReading={() => {
          void import('../../core/calendar/month').then(({ lastReadDay, withDays }) => {
            const day = lastReadDay(withDays(library.sessions), menu.card.meta.id);
            setMenu(null);
            setPanel({ kind: 'calendar', anchor: calendarButton.current ?? menu.anchor, day });
          });
        }} />
      : <LibraryFloat anchor={menu.anchor} label={card ? t('library.menuAria', { name: card.meta.name }) : sortLabel}
          onClose={() => setMenu(null)}>
        <div className="float-scroll scroll-area" onClick={e => {
          if ((e.target as Element).closest('button')) setMenu(current => current?.kind === 'log' ? current : null);
        }}>
          {card ? <>
            {card.cached && <button type="button" role="menuitem" onClick={() => open(card)}>{t('library.menu.open')}</button>}
            {card.cached && canSplit && <button type="button" role="menuitem" onClick={() => open(card, true)}>{t('library.menu.openSplit')}</button>}
            {!card.cached && <button type="button" role="menuitem" onClick={() => open(card)}>
              <FolderOpen aria-hidden="true" />{t('library.menu.openFile')}</button>}
            <button type="button" role="menuitem" onClick={() => pin([card])}>
              <PinMark aria-hidden="true" />{t(card.meta.pinned ? 'library.menu.unpin' : 'library.menu.pin')}</button>
            <button type="button" role="menuitem" onClick={() => collect([card], menu.anchor)}>
              <Collections aria-hidden="true" />{t('library.menu.collections')}</button>
            {card.cached && <button type="button" role="menuitemcheckbox" aria-checked={!!card.meta.keepCached}
              onClick={() => library.keep([card.meta.id], !card.meta.keepCached)}>
              <KeepOnDevice aria-hidden="true" />{t('library.menu.keep')}{card.meta.keepCached && <Check aria-hidden="true" />}</button>}
            <button type="button" role="menuitem" onClick={() => setMenu({ kind: 'log', card, anchor: menu.anchor })}>
              <LogIcon aria-hidden="true" />{t('library.menu.log')}</button>
            <LibraryConnectionsItem documentId={card.meta.id} />
            <LibraryCiteItem cached={card.cached} meta={card.meta} />
            <button type="button" role="menuitem" onClick={() => remove([card])}>{t('library.menu.remove')}</button>
          </> : sorts.map(key => <button key={key} type="button" role="menuitemradio" aria-checked={sort === key}
            onClick={() => library.setSort(key)}>{t(`library.sort.${key}`)}{key === sort && <Check aria-hidden="true" />}</button>)}
        </div>
      </LibraryFloat>)}</Presence>
    </>, rootRef.current?.closest('.app-shell') ?? document.body)}
    {popover && <CollectionsPopover documentIds={popover.ids} anchor={popover.anchor} onClose={() => setCollectionsPopover(null)} />}
  </div>;
}
