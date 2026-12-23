import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, Ref } from 'react';
import { shelfMarks } from '../../core/library/shelfMarks';
import { shelfMove, shelfRows } from '../../core/library/spine';
import { connectionCounts, useConnectionGraph } from '../../core/links/useConnections';
import { rowSnippet } from '../../core/search/query';
import { paperLinksStorage } from '../../core/storage/paperLinksStorage';
import { useI18n } from '../../i18n';
import type { DeskResult, LibraryCardModel, LibraryCollection, LibrarySort } from '../../types';
import { isCitationRecord } from '../../types/citation';
import { tooltipHost } from '../layout/tooltipHost';
import { hasSeen, markSeen } from '../ornaments/ornamentMemory';
import { Spine, spineFacts } from './Spine';
import './shelf.css';

export interface ShelfHandle {
  /** The book a key moves to, or undefined when the shelf doesn't use that key. */
  move(id: string | undefined, key: string, ctrl: boolean): string | undefined;
}
type SpineEvents = Pick<ComponentProps<typeof Spine>, 'onFocus' | 'onActivate' | 'onMenu' | 'onDragStart' | 'onDragEnd' | 'onReattached'>;
type Props = SpineEvents & {
  ref?: Ref<ShelfHandle>; cards: readonly LibraryCardModel[]; sort: LibrarySort; collections: readonly LibraryCollection[];
  matches: ReadonlyMap<string, DeskResult>; active?: string; selection: ReadonlySet<string>; dragging: readonly string[];
  menuFor?: string; onLayout(): void;
};

/** The shelf's and its rows' side padding, var(--space-4) four times (shelf.css). */
const INSET = 64;
const SHELF_VIEW = 'shelf-view';
// Two shelves of books at a time, so reading 500 records never holds a frame.
const BATCH = 48;
const detected = new Map<string, number>();
const citedYear = ({ meta }: LibraryCardModel) => isCitationRecord(meta.citation) ? meta.citation.year : undefined;

/** The years the indexer found. The first shelves wait for theirs, so a label never changes under the reader. */
function useYears(cards: readonly LibraryCardModel[]) {
  const [ready, setReady] = useState(false);
  const [, update] = useState(0);
  const asked = useRef(new Set<string>());
  useEffect(() => {
    let live = true;
    const ids = cards.filter(card => citedYear(card) === undefined && !asked.current.has(card.meta.id)).map(card => card.meta.id);
    void (async () => {
      try {
        for (let i = 0; i < ids.length && live; i += BATCH) {
          const batch = ids.slice(i, i + BATCH);
          for (const record of await paperLinksStorage.getMany(batch)) {
            if (record?.identity.year) detected.set(record.documentId, record.identity.year);
            else if (record) detected.delete(record.documentId);
          }
          for (const id of batch) asked.current.add(id);
          if (live) setReady(true);
        }
      } catch { /* A label falls back to the page count. */ }
      if (!live) return;
      setReady(true);
      if (ids.length > BATCH) update(n => n + 1);
    })();
    return () => { live = false; };
  }, [cards]);
  return { ready, yearOf: (card: LibraryCardModel) => citedYear(card) ?? detected.get(card.meta.id) };
}

export default function ShelfView({ ref, cards, sort, collections, matches, active, selection, dragging, menuFor,
  onLayout, ...events }: Props) {
  const { t, locale } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>();
  const { ready, yearOf } = useYears(cards);
  const pages = useMemo(() => cards.map(card => card.meta.numPages), [cards]);
  const starts = useMemo(() => ready && width !== undefined ? shelfRows(pages, width) : [], [pages, ready, width]);
  const marks = useMemo(() => shelfMarks(cards, sort, starts, locale, Date.now()), [cards, sort, starts, locale]);
  const names = useMemo(() => new Map(collections.map(({ id, name }) => [id, name])), [collections]);
  const collectionsOf = (card: LibraryCardModel) => card.collections.map(id => names.get(id)).filter(Boolean).join(', ');
  const graph = useConnectionGraph();
  const connectionsOf = (id: string) => {
    if (!graph?.cites.has(id) && !graph?.citedBy.has(id)) return;
    return t('links.countTip', connectionCounts(graph, id));
  };
  const factsOf = (card: LibraryCardModel) => ({ year: yearOf(card), collections: collectionsOf(card), connections: connectionsOf(card.meta.id) });

  useLayoutEffect(() => {
    const node = root.current!;
    const measure = () => setWidth(node.clientWidth - INSET);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // A book that moves to another shelf is a new element, so the focus has to follow it.
  const focused = useRef(false);
  const laidOut = useEffectEvent(() => {
    if (!starts.length) return;
    if (focused.current && active && document.activeElement === document.body) {
      document.getElementById('lib-' + active)?.focus({ preventScroll: true });
    }
    onLayout();
  });
  useLayoutEffect(() => laidOut(), [starts]);
  useEffect(() => tooltipHost.hide, []);

  // Motion H2 · three or more books settle as the shelf opens: at leisure on the first visit, briefly after that. A page
  // on its way back to its book is the motion then, and the shelf stands still for it.
  const [settle, setSettle] = useState<'' | 'again' | undefined>(() => cards.length < 3 ? undefined
    : !hasSeen(SHELF_VIEW) ? '' : document.documentElement.dataset.viewTransition === 'desk' ? undefined : 'again');
  const shown = starts.length > 0;
  useEffect(() => {
    if (settle === undefined || !shown) return;
    markSeen(SHELF_VIEW);
    const timer = setTimeout(() => setSettle(undefined), settle ? 400 : 1000);
    return () => clearTimeout(timer);
  }, [settle, shown]);

  useImperativeHandle(ref, () => ({
    move(id, key, ctrl) {
      const next = shelfMove(pages, starts, cards.findIndex(card => card.meta.id === id), key, ctrl);
      return next === undefined ? undefined : cards[next].meta.id;
    },
  }), [cards, pages, starts]);

  function showTip(anchor: HTMLElement, card: LibraryCardModel) {
    const { title, byline, progress, highlights, connections } = spineFacts(card, factsOf(card), locale, t);
    const hit = matches.get(card.meta.id);
    tooltipHost.show(anchor, { title: true, label: title, placement: 'top',
      detail: [byline, progress, highlights, connections].filter(Boolean).join('\n'),
      preview: hit && rowSnippet(hit.snippet, hit.marks).snippet });
  }
  // Stable for the memoized spines; the tip itself is worked out only when a book asks for it.
  const latestTip = useRef(showTip);
  useLayoutEffect(() => { latestTip.current = showTip; });
  const tip = useMemo<Pick<ComponentProps<typeof Spine>, 'onTip' | 'onTipEnd'>>(() => ({
    onTip: (e, card) => latestTip.current(e.currentTarget, card),
    onTipEnd: () => tooltipHost.hide(),
  }), []);

  return <div ref={root} className="shelf" role="grid" aria-label={t('shelf.gridLabel')} aria-multiselectable="true"
    data-settle={shown ? settle : undefined}
    // The reader's first press puts every book in its place, so the one they press can travel at once.
    onPointerDownCapture={() => setSettle(undefined)} onKeyDownCapture={() => setSettle(undefined)}
    onFocus={() => { focused.current = true; }} onBlur={() => { focused.current = false; }}>
    {starts.map((start, row) => {
      const mark = marks[row];
      const label = mark && (mark.to ? t('shelf.mark.range', { from: mark.from, to: mark.to }) : mark.from);
      return <div key={row} role="presentation">
        <div className="shelf-row" role="row"
          aria-label={[t('shelf.rowLabel', { n: (row + 1).toLocaleString(locale) }), label].filter(Boolean).join(' · ')}>
          {cards.slice(start, starts[row + 1]).map((card, i) => {
            const { id } = card.meta;
            return <Spine {...events} {...tip} key={id} card={card} index={start + i} {...factsOf(card)}
              active={active === id} selected={selection.has(id)}
              dragging={dragging.includes(id)} menuOpen={menuFor === id} />;
          })}
        </div>
        <div className="shelf-mark" aria-hidden="true">{label}</div>
      </div>;
    })}
  </div>;
}
