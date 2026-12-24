import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent, RefObject } from 'react';
import { goToPlaceholder } from '../../core/commands/placeholders';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { layoutMarginMarks, pageAtRatio } from '../../core/pdf/marginMarks';
import type { DocumentOffsets, LaidOutMark, MarginMark } from '../../core/pdf/marginMarks';
import { flattenSections } from '../../core/pdf/outlineSections';
import type { IndexedMatch } from '../../core/pdf/search';
import { normalizeRotation } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import { getNoteLink, subscribeNoteLink } from '../../store/noteLink';
import { usePassing } from '../../store/passView';
import { usePlaceholders } from '../../store/placeholdersView';
import type { OpenDocument } from '../../store/readerState';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useBookmarkActions } from '../../store/useBookmarkStore';
import { schedulePeekClose, showPeek } from '../../store/usePeekStore';
import type { AnnotationRecord, BookmarkRecord } from '../../types';
import { prefersReducedMotion } from '../../utils/motion';
import { DURATION, exitDuration } from '../../utils/motionTokens';
import { READING_LINE_RATIO } from './geometry';
import { preloadPeekCard } from './PeekHost';
import { isPaneJumping, isPaneScrolling, subscribeScrollActivity } from './scrollActivity';
import { useSkimCoverage } from './skim/coverage';

/** How long the touch rail stays after scrolling stops. */
export const TOUCH_RAIL_LINGER_MS = 1500;
/** Below this a press on the rail is a click; beyond it the press scrubs. */
export const SCRUB_START_PX = 4;
/** Moving this far sideways from the rail gives the scrub up. */
export const SCRUB_CANCEL_PX = 48;
/** How long the viewport block waits at the released spot for the jump to begin. */
const LANDING_MS = 500;
const TICK_STAGGER_MS = 16;
const QUOTE_LENGTH = 60;
const noAnnotations: readonly AnnotationRecord[] = [];
const noBookmarks: readonly BookmarkRecord[] = [];
const noKeys: ReadonlySet<string> = new Set();
const noTicks: readonly LaidOutMark[] = [];

let layouts = 0;

const loadScrubCard = () => import('./ScrubCard');
const ScrubCard = lazy(loadScrubCard);

function excerpt(text: string) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > QUOTE_LENGTH ? `${clean.slice(0, QUOTE_LENGTH)}…` : clean;
}

export interface MarginTarget {
  page: number;
  rect?: { x: number; y: number; width: number; height: number };
  matchIndex?: number;
  /** A spot between marks: the fraction of the page, as displayed, that lands on the reading line. */
  y?: number;
}

/** R14 · a tick keeps its identity through zooming and resizing. */
const tickKey = (match: IndexedMatch) => `search:${match.pageNumber}:${match.matchIndex}`;

/** A mark's place on the rail; `--y` lets it grow on hover without leaving that place. */
const at = (y: number) => ({ transform: `translateY(${y.toFixed(1)}px)`, '--y': `${y.toFixed(1)}px` }) as CSSProperties;

interface Press {
  x: number;
  y: number;
  /** The rail's place on screen, read once when the press starts. */
  left: number;
  top: number;
  mark?: MarginMark;
  scrubbing: boolean;
  frame?: number;
  onKey(event: KeyboardEvent): void;
}

interface Scrub {
  id: number;
  end?: 'released' | 'cancelled';
}

/** Phase 30 Wave B · a note pointed at in Notes whose passage is out of view shows where it is. The page itself stays put. */
function LinkedTick({ place }: { place: (id: string) => number | undefined }) {
  const id = useSyncExternalStore(subscribeNoteLink, () => {
    const link = getNoteLink();
    return link?.from === 'panel' ? link.id : undefined;
  });
  const y = useMemo(() => id === undefined ? undefined : place(id), [id, place]);
  return y === undefined ? null : <span key={id} className="margin-linked" style={at(y)} />;
}

/**
 * A thin rail on the reading pane's right edge with the document's "note terrain": annotations in their highlight
 * colour, bookmarks, search hits, chapter boundaries and the current viewport. Positions come from the pane's own
 * page layout, so zoom, rotation and single / double page modes are all reflected. Clicking a mark jumps to it, and
 * dragging along the rail previews each page before the reader lands on it (Phase 28 W3).
 */
export const MarginMap = memo(function MarginMap({
  opened, offsets, railHeight, topInset, root, matches, rotation, touch, paneScrollKey, onNavigate, covered,
  currentMatch, passStop, peekEnabled = true,
}: {
  opened: OpenDocument;
  offsets: DocumentOffsets;
  railHeight: number;
  topInset: number;
  root: RefObject<HTMLElement | null>;
  matches: readonly IndexedMatch[];
  rotation: number;
  touch: boolean;
  paneScrollKey: string;
  onNavigate: (target: MarginTarget) => void;
  /** R39 · section start pages skim has covered. Defaults to this pane's skim coverage. */
  covered?: ReadonlySet<number>;
  /** Phase 28 R12 · the index in `matches` of the current search hit, when there is one. */
  currentMatch?: number;
  /** Second pass: the id of the highlight the reader is on, which takes the current mark (WP9 passes it). */
  passStop?: string;
  /** Whether Shift + click may open a mark's target in a peek card. */
  peekEnabled?: boolean;
}) {
  const { t, locale } = useI18n();
  const documentId = opened.docMeta.id;
  const annotationStore = useAnnotationActions();
  const annotations = useSyncExternalStore(annotationStore.subscribe, () => {
    const snapshot = annotationStore.getSnapshot();
    return snapshot.documentId === documentId ? snapshot.annotations : noAnnotations;
  });
  const bookmarkStore = useBookmarkActions();
  // Read-only: the active document's store and BookmarkRibbon's split-pane lazy load already fill these.
  const bookmarks = useSyncExternalStore(bookmarkStore.subscribe, () => {
    const snapshot = bookmarkStore.getSnapshot();
    return (snapshot.documentId === documentId ? snapshot.bookmarks : snapshot.bookmarksByDoc[documentId]) ?? noBookmarks;
  });
  const placeholders = usePlaceholders(documentId, opened.pages.length);
  const passing = usePassing(paneScrollKey);
  const sections = useMemo(() => flattenSections(opened.outline, opened.pages.length, 0), [opened.outline, opened.pages.length]);

  const ratio = useCallback((page: number, y = 0) => {
    const index = page - 1;
    if (!offsets.total || index < 0 || index >= offsets.tops.length) return Number.NaN;
    return (offsets.tops[index] + offsets.heights[index] * Math.max(0, Math.min(1, y))) / offsets.total;
  }, [offsets]);
  const tickMarks = useCallback((list: readonly IndexedMatch[]) => list.map((match, index): MarginMark => {
    const text = excerpt(match.snippet);
    return {
      kind: 'search', key: tickKey(match), ratio: ratio(match.pageNumber, 0.5), text,
      target: { page: match.pageNumber, matchIndex: index },
      label: t('marginMap.search', { page: match.pageNumber, text }),
    };
  }), [ratio, t]);
  const marks = useMemo(() => {
    const list: MarginMark[] = [];
    for (const section of sections) {
      if (section.pageNumber > 1) list.push({
        kind: 'section', ratio: ratio(section.pageNumber), target: { page: section.pageNumber },
        label: t('marginMap.section', { title: section.title }),
      });
    }
    list.push(...tickMarks(matches));
    for (const note of annotations) {
      const rect = note.rects[0];
      const pageRotation = normalizeRotation((opened.pages[note.pageNumber - 1]?.rotation ?? 0) + rotation);
      const box = rect && denormalizeRect(rect, pageRotation);
      const text = excerpt(note.comment || note.quote);
      list.push({
        kind: 'annotation', key: note.id, color: note.color, ratio: ratio(note.pageNumber, box ? box.y + box.height / 2 : 0),
        target: { page: note.pageNumber, rect }, text,
        label: t('marginMap.annotation', { page: note.pageNumber, text }),
      });
    }
    for (const bookmark of bookmarks) {
      const text = bookmark.title || t('peek.page', { page: bookmark.pageNumber });
      list.push({
        kind: 'bookmark', ratio: ratio(bookmark.pageNumber), target: { page: bookmark.pageNumber }, text,
        label: t('marginMap.bookmark', { title: text }),
      });
    }
    for (const { slot, page, y } of placeholders) {
      const text = t('marginMap.placeholder', { n: slot });
      list.push({ kind: 'placeholder', key: String(slot), ratio: ratio(page, y), target: { page, y }, text, label: text });
    }
    return list;
  }, [annotations, bookmarks, matches, placeholders, sections, opened.pages, rotation, ratio, tickMarks, t]);
  const laidOut = useMemo(() => layoutMarginMarks(marks, railHeight), [marks, railHeight]);

  // W12 · ticks that weren't there before settle in and the ones that are gone fade out. Opening a document with a
  // search already in it, or coming back to a split pane, brings the same results back as they were.
  const [ticks, setTicks] = useState({ documentId, matches, last: matches, fresh: noKeys, leaving: noTicks });
  if (ticks.matches !== matches || ticks.documentId !== documentId) {
    const still = prefersReducedMotion() || ticks.documentId !== documentId;
    const before = new Set(ticks.matches.map(tickKey));
    const now = new Set(matches.map(tickKey));
    setTicks({
      documentId, matches, last: matches.length ? matches : ticks.last,
      fresh: still || matches === ticks.last ? noKeys : new Set([...now].filter(key => !before.has(key))),
      leaving: still ? noTicks : layoutMarginMarks(tickMarks(ticks.matches), railHeight).filter(tick => !now.has(tick.key!)),
    });
  }
  useEffect(() => {
    if (!ticks.fresh.size && !ticks.leaving.length) return;
    // Half as long again as the animations, which may never report their end.
    const settled = Math.min(ticks.fresh.size * TICK_STAGGER_MS, DURATION[4]) + DURATION[2];
    const timer = setTimeout(() => setTicks(state => state === ticks ? { ...ticks, fresh: noKeys, leaving: noTicks } : state),
      Math.max(ticks.fresh.size ? settled : 0, exitDuration(2)) * 1.5);
    return () => clearTimeout(timer);
  }, [ticks]);

  // One marker glides from match to match. A new layout or search replaces it, so it never drifts after a zoom.
  const layoutId = useMemo(() => ++layouts, [offsets, railHeight, matches]);
  const current = useMemo(() => {
    if (passing) {
      const stop = passStop === undefined ? undefined : marks.find(mark => mark.kind === 'annotation' && mark.key === passStop);
      if (stop) return stop;
    }
    const match = currentMatch === undefined ? undefined
      : marks.find(mark => mark.kind === 'search' && mark.target.matchIndex === currentMatch);
    return match && { ...match, label: t('marginMap.current', { n: currentMatch! + 1, total: matches.length }) };
  }, [marks, matches, currentMatch, passing, passStop, t]);
  const skimCovered = useSkimCoverage(paneScrollKey);
  const coveredPages = covered ?? skimCovered;
  // Each covered section is filled from its start to the next top-level section's start.
  const bands = useMemo(() => {
    if (!coveredPages?.size || !offsets.total) return [];
    const top = (page: number) => (offsets.tops[page - 1] ?? offsets.total) / offsets.total * railHeight;
    return sections.filter(section => coveredPages.has(section.pageNumber)).map(section => ({
      page: section.pageNumber, y: top(section.pageNumber),
      height: Math.max(1, top(section.endPage + 1) - top(section.pageNumber)),
    }));
  }, [coveredPages, sections, offsets, railHeight]);

  const rail = useRef<HTMLDivElement>(null);
  const viewportBlock = useRef<HTMLDivElement>(null);
  /** While scrubbing, and until the jump lands: the document ratio under the pointer, which the block shows instead. */
  const held = useRef<number | undefined>(undefined);
  const placeBlock = useRef(() => {});
  // The viewport block follows scrolling by writing styles directly: no React render per frame.
  useLayoutEffect(() => {
    const node = root.current;
    const block = viewportBlock.current;
    if (!node || !block) return;
    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      if (!offsets.total || !railHeight) return;
      const span = Math.min(1, node.clientHeight / offsets.total);
      const top = Math.max(0, held.current === undefined
        ? (node.scrollTop - topInset) / offsets.total : held.current - span * READING_LINE_RATIO);
      block.style.transform = `translateY(${(Math.min(top, 1 - span) * railHeight).toFixed(1)}px)`;
      block.style.height = `${Math.max(4, span * railHeight).toFixed(1)}px`;
    };
    const schedule = () => { frame ??= requestAnimationFrame(update); };
    placeBlock.current = update;
    update();
    node.addEventListener('scroll', schedule, { passive: true });
    return () => {
      node.removeEventListener('scroll', schedule);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [root, offsets, railHeight, topInset]);

  // W3 · scrub. The rail holds the pointer; each frame moves the block and the card without a React render.
  const press = useRef<Press | null>(null);
  const [scrub, setScrub] = useState<Scrub | null>(null);
  const followCard = useRef<((ratio: number) => void) | null>(null);
  const skipClick = useRef(false);
  const peeked = useRef(false);
  const stopLanding = useRef<(() => void) | undefined>(undefined);
  const release = useCallback(() => {
    stopLanding.current?.();
    stopLanding.current = undefined;
    held.current = undefined;
    placeBlock.current();
  }, []);
  /** Ends the press. Without an `end` (the document or pane went away) the card goes at once. */
  const finish = useCallback((end?: Scrub['end']) => {
    const active = press.current;
    if (!active) return;
    press.current = null;
    window.removeEventListener('keydown', active.onKey, true);
    if (active.frame !== undefined) cancelAnimationFrame(active.frame);
    if (!active.scrubbing) return;
    skipClick.current = true;
    setScrub(state => end && state ? { ...state, end } : null);
    if (end !== 'released') release();
  }, [release]);
  useEffect(() => () => {
    finish();
    release();
  }, [documentId, finish, release]);
  useEffect(() => {
    if (!scrub?.end) return;
    const timer = setTimeout(() => setScrub(state => state === scrub ? null : state), exitDuration(2) * 1.5);
    return () => clearTimeout(timer);
  }, [scrub]);

  const ratioAt = (clientY: number, top: number) => Math.max(0, Math.min(1, (clientY - top) / railHeight));
  const jumpTo = (at: number) => onNavigate(pageAtRatio(offsets, at));
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    skipClick.current = false;
    if (touch || event.button !== 0 || event.pointerType === 'touch' || press.current) return;
    const { left, width, top } = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    void loadScrubCard();
    press.current = {
      x: event.clientX, y: event.clientY, left: left + width / 2, top, mark: markAt(event.target), scrubbing: false,
      onKey(key) {
        if (key.key !== 'Escape' || !press.current?.scrubbing) return;
        key.preventDefault();
        key.stopImmediatePropagation();
        finish('cancelled');
      },
    };
    window.addEventListener('keydown', press.current.onKey, true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = press.current;
    if (!active) return;
    if (!active.scrubbing) {
      if (Math.hypot(event.clientX - active.x, event.clientY - active.y) <= SCRUB_START_PX) return;
      active.scrubbing = true;
      release();
      held.current = ratioAt(event.clientY, active.top);
      setScrub(state => ({ id: (state?.id ?? 0) + 1 }));
    }
    if (Math.abs(event.clientX - active.left) > SCRUB_CANCEL_PX) {
      finish('cancelled');
      return;
    }
    held.current = ratioAt(event.clientY, active.top);
    active.frame ??= requestAnimationFrame(() => {
      active.frame = undefined;
      placeBlock.current();
      if (held.current !== undefined) followCard.current?.(held.current);
    });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const active = press.current;
    if (!active?.scrubbing) {
      finish();
      // The click that follows is the rail's own: the captured pointer hides which mark was pressed.
      pressedMark.current = active?.mark;
      return;
    }
    const landing = held.current = ratioAt(event.clientY, active.top);
    finish('released');
    placeBlock.current();
    // Hold the block where the reader let go until the jump has landed there.
    const landed = () => { if (!isPaneScrolling(paneScrollKey) && !isPaneJumping(paneScrollKey)) release(); };
    const unsubscribe = subscribeScrollActivity(landed);
    const timer = setTimeout(landed, LANDING_MS);
    stopLanding.current = () => { unsubscribe(); clearTimeout(timer); };
    jumpTo(landing);
  };
  const pressedMark = useRef<MarginMark | undefined>(undefined);
  function markAt(target: EventTarget): MarginMark | undefined {
    const index = (target as Element).closest<HTMLElement>('[data-mark]')?.dataset.mark;
    return index === undefined ? undefined : index === 'current' ? current : laidOut[Number(index)];
  }
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const mark = markAt(event.target) ?? pressedMark.current;
    pressedMark.current = undefined;
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    if (!mark) {
      jumpTo(ratioAt(event.clientY, event.currentTarget.getBoundingClientRect().top));
    } else if (event.shiftKey && peekEnabled) {
      openPeek(mark, event);
    } else if (mark.kind === 'placeholder') {
      void goToPlaceholder.run(Number(mark.key), { documentId, paneId: paneScrollKey, locale });
    } else onNavigate(mark.target);
  };
  function openPeek({ target: { page, rect, y } }: MarginMark, event: MouseEvent) {
    // Peek targets are measured on the unrotated page; placeholders are measured on the page as shown.
    const spot = rect ?? (y === undefined ? undefined : denormalizeRect({ x: 0, y, width: 1, height: 0 },
      normalizeRotation(-(opened.pages[page - 1]?.rotation ?? 0) - rotation)));
    preloadPeekCard();
    peeked.current = true;
    const { clientX, clientY } = event;
    showPeek({
      windowId: paneScrollKey, docInstance: opened.instance, trigger: 'pointer',
      // No source page: a mark low on this page is a place to look at, not a footnote.
      subject: { kind: 'internal', target: { pageNumber: page, ...(spot && { top: spot.y, left: spot.x }) }, sourcePage: 0 },
      anchor: { left: clientX - 4, right: clientX + 4, top: clientY - 4, bottom: clientY + 4, width: 8, height: 8 },
    });
  }

  const placeLinked = useCallback((id: string) => {
    const note = annotations.find(item => item.id === id);
    const node = root.current;
    if (!note?.rects.length || !node || !offsets.total) return;
    const pageRotation = normalizeRotation((opened.pages[note.pageNumber - 1]?.rotation ?? 0) + rotation);
    const boxes = note.rects.map(rect => denormalizeRect(rect, pageRotation));
    const from = (node.scrollTop - topInset) / offsets.total;
    const seen = boxes.some(box => ratio(note.pageNumber, box.y + box.height) > from
      && ratio(note.pageNumber, box.y) < from + node.clientHeight / offsets.total);
    const y = ratio(note.pageNumber, boxes[0].y + boxes[0].height / 2);
    return seen || Number.isNaN(y) ? undefined : y * railHeight;
  }, [annotations, root, offsets, opened.pages, rotation, topInset, ratio, railHeight]);

  // On touch screens the rail only shows while scrolling and briefly after, to keep narrow screens clear.
  useEffect(() => {
    const node = rail.current;
    if (!node || !touch) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      if (isPaneScrolling(paneScrollKey)) {
        clearTimeout(timer);
        timer = undefined;
        node.dataset.visible = 'true';
      } else if (node.dataset.visible && timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined;
          delete node.dataset.visible;
        }, TOUCH_RAIL_LINGER_MS);
      }
    };
    const unsubscribe = subscribeScrollActivity(sync);
    sync();
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [touch, paneScrollKey]);

  if (!railHeight || !offsets.total) return null;
  // A visual overview of what the outline, annotation, bookmark and search panels already list accessibly,
  // so it stays out of the accessibility tree (hundreds of marks would swamp it).
  let fresh = 0;
  return <div className="margin-map" ref={rail} aria-hidden="true"
    data-touch={touch || undefined} data-scrubbing={(scrub && !scrub.end) || undefined} data-pass={passing || undefined}
    style={{ height: railHeight }}
    onPointerEnter={touch ? undefined : () => void loadScrubCard()}
    onPointerLeave={() => {
      if (peeked.current) schedulePeekClose();
      peeked.current = false;
    }}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
    onPointerCancel={() => finish('cancelled')} onLostPointerCapture={() => finish('cancelled')} onClick={onClick}>
    {bands.map(band => <span key={band.page} className="margin-map-covered"
      style={{ transform: `translateY(${band.y.toFixed(1)}px)`, height: band.height }} />)}
    <div className="margin-map-viewport" ref={viewportBlock} aria-hidden="true"
      data-tip={touch ? undefined : t('scrub.hint')} data-tip-placement="left" />
    {ticks.leaving.map(tick => <span key={`leaving:${tick.key}`} className="margin-mark" data-kind="search" data-leaving
      style={at(tick.y)} />)}
    {laidOut.map((mark, index) => {
      const label = mark.count > 1 ? t('marginMap.more', { label: mark.label, count: mark.count - 1 }) : mark.label;
      const settling = mark.kind === 'search' && ticks.fresh.has(mark.key!);
      return <span key={mark.kind === 'search' || mark.kind === 'placeholder' ? `${mark.kind}:${mark.key}` : `${mark.kind}:${mark.color ?? ''}:${mark.y.toFixed(1)}`}
        className={mark.kind === 'placeholder' ? 'margin-mark margin-placeholder' : 'margin-mark'} data-mark={index}
        data-kind={mark.kind} data-color={mark.color} data-count={mark.count > 1 ? mark.count : undefined} data-settle={settling || undefined}
        style={{ ...at(mark.y), ...(settling && { '--i': fresh++ }) } as CSSProperties}
        data-tip={label} data-tip-placement="left" />;
    })}
    {current && Number.isFinite(current.ratio) && <span key={`current:${current.kind}:${layoutId}`}
      className="margin-current" data-mark="current" data-kind={current.kind} data-color={current.color} data-current
      style={at(current.ratio * railHeight)}
      data-tip={current.label} data-tip-placement="left" />}
    {!touch && <LinkedTick place={placeLinked} />}
    {scrub && <Suspense fallback={null}>
      <ScrubCard key={scrub.id} opened={opened} offsets={offsets} railHeight={railHeight} rotation={rotation} marks={marks}
        current={current} at={held} follow={followCard} end={scrub.end} />
    </Suspense>}
  </div>;
});
