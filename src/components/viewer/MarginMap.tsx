import { memo, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { layoutMarginMarks } from '../../core/pdf/marginMarks';
import type { DocumentOffsets, MarginMark } from '../../core/pdf/marginMarks';
import { flattenSections } from '../../core/pdf/outlineSections';
import type { IndexedMatch } from '../../core/pdf/search';
import { normalizeRotation } from '../../core/pdf/zoom';
import { useI18n } from '../../i18n';
import type { OpenDocument } from '../../store/readerState';
import { useAnnotationActions } from '../../store/useAnnotationStore';
import { useBookmarkActions } from '../../store/useBookmarkStore';
import type { AnnotationRecord, BookmarkRecord } from '../../types';
import { isPaneScrolling, subscribeScrollActivity } from './scrollActivity';
import { useSkimCoverage } from './skim/coverage';

/** How long the touch rail stays after scrolling stops. */
export const TOUCH_RAIL_LINGER_MS = 1500;
const QUOTE_LENGTH = 60;
const noAnnotations: readonly AnnotationRecord[] = [];
const noBookmarks: readonly BookmarkRecord[] = [];

function excerpt(text: string) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > QUOTE_LENGTH ? `${clean.slice(0, QUOTE_LENGTH)}…` : clean;
}

export interface MarginTarget {
  page: number;
  rect?: { x: number; y: number; width: number; height: number };
  matchIndex?: number;
}

/**
 * A thin rail on the reading pane's right edge with the document's "note terrain": annotations in their highlight
 * colour, bookmarks, search hits, chapter boundaries and the current viewport. Positions come from the pane's own
 * page layout, so zoom, rotation and single / double page modes are all reflected. Clicking a mark jumps to it.
 */
export const MarginMap = memo(function MarginMap({
  opened, offsets, railHeight, topInset, root, matches, rotation, touch, paneScrollKey, onNavigate, covered,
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
  /** Phase 28 R12 · the index in `matches` of the current search hit, when there is one (WP6 draws it). */
  currentMatch?: number;
}) {
  const { t } = useI18n();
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
  const sections = useMemo(() => flattenSections(opened.outline, opened.pages.length, 0), [opened.outline, opened.pages.length]);

  const marks = useMemo(() => {
    const ratio = (page: number, y = 0) => {
      const index = page - 1;
      if (!offsets.total || index < 0 || index >= offsets.tops.length) return Number.NaN;
      return (offsets.tops[index] + offsets.heights[index] * Math.max(0, Math.min(1, y))) / offsets.total;
    };
    const list: MarginMark[] = [];
    for (const section of sections) {
      if (section.pageNumber > 1) list.push({
        kind: 'section', ratio: ratio(section.pageNumber), target: { page: section.pageNumber },
        label: t('marginMap.section', { title: section.title }),
      });
    }
    matches.forEach((match, index) => list.push({
      kind: 'search', ratio: ratio(match.pageNumber, 0.5), target: { page: match.pageNumber, matchIndex: index },
      label: t('marginMap.search', { page: match.pageNumber, text: excerpt(match.snippet) }),
    }));
    for (const note of annotations) {
      const rect = note.rects[0];
      const pageRotation = normalizeRotation((opened.pages[note.pageNumber - 1]?.rotation ?? 0) + rotation);
      const box = rect && denormalizeRect(rect, pageRotation);
      list.push({
        kind: 'annotation', color: note.color, ratio: ratio(note.pageNumber, box ? box.y + box.height / 2 : 0),
        target: { page: note.pageNumber, rect },
        label: t('marginMap.annotation', { page: note.pageNumber, text: excerpt(note.comment || note.quote) }),
      });
    }
    for (const bookmark of bookmarks) list.push({
      kind: 'bookmark', ratio: ratio(bookmark.pageNumber), target: { page: bookmark.pageNumber },
      label: t('marginMap.bookmark', { title: bookmark.title || t('peek.page', { page: bookmark.pageNumber }) }),
    });
    return list;
  }, [annotations, bookmarks, matches, sections, offsets, opened.pages, rotation, t]);
  const laidOut = useMemo(() => layoutMarginMarks(marks, railHeight), [marks, railHeight]);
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
  // The viewport block follows scrolling by writing styles directly: no React render per frame.
  useLayoutEffect(() => {
    const node = root.current;
    const block = viewportBlock.current;
    if (!node || !block) return;
    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      if (!offsets.total || !railHeight) return;
      const top = Math.max(0, (node.scrollTop - topInset) / offsets.total);
      const span = Math.min(1, node.clientHeight / offsets.total);
      block.style.transform = `translateY(${(Math.min(top, 1 - span) * railHeight).toFixed(1)}px)`;
      block.style.height = `${Math.max(4, span * railHeight).toFixed(1)}px`;
    };
    const schedule = () => { frame ??= requestAnimationFrame(update); };
    update();
    node.addEventListener('scroll', schedule, { passive: true });
    return () => {
      node.removeEventListener('scroll', schedule);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [root, offsets, railHeight, topInset]);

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
  return <div className="margin-map" ref={rail} aria-hidden="true"
    data-touch={touch || undefined} style={{ height: railHeight }}>
    {bands.map(band => <span key={band.page} className="margin-map-covered"
      style={{ transform: `translateY(${band.y.toFixed(1)}px)`, height: band.height }} />)}
    <div className="margin-map-viewport" ref={viewportBlock} aria-hidden="true" />
    {laidOut.map((mark) => {
      const label = mark.count > 1 ? t('marginMap.more', { label: mark.label, count: mark.count - 1 }) : mark.label;
      return <span key={`${mark.kind}:${mark.color ?? ''}:${mark.y.toFixed(1)}`} className="margin-mark"
        data-kind={mark.kind} data-color={mark.color} data-count={mark.count > 1 ? mark.count : undefined}
        style={{ transform: `translateY(${mark.y.toFixed(1)}px)` }} data-tip={label} data-tip-placement="left"
        onClick={() => onNavigate(mark.target)} />;
    })}
  </div>;
});
