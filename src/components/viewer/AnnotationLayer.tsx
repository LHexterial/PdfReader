import { chatCapture, proposalPreview } from '../../store/chatCapture';
import { useSyncExternalStore, memo, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { MessageSquare } from 'lucide-react';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { annotationColorOptions } from '../../core/pdf/annotationStyles';
import { useI18n } from '../../i18n';
import { isNarrowReaderViewport } from '../../platform/runtime';
import { groupedBatches } from '../../store/annotationGhosts';
import { useDeletedNoteDark, useLinkedNote, useNoteLinkWanted } from '../../store/noteLink';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useAnnotationEditor } from '../../store/useAnnotationEditor';
import { useAreaRecognition } from '../../store/useAreaRecognition';
import type { AnchorRect, AnnotationColor, AnnotationRecord, NormalizedRect } from '../../types';
import { normalizeSelectionRect } from '../../utils/selection';
import { IconButton } from '../layout/controls';
import { rectStyle } from './overlayPosition';
import { useCommentPreview } from './useCommentPreview';
import './ink.css';

interface LayerProps {
  documentId: string;
  pageNumber: number;
  rotation: number;
}

const HIT_PADDING = 4;
/** Lines after the sixth draw together, so long highlights do not take ages to appear. */
const MAX_STROKE_STAGGER = 6;
const INTERACTIVE = '.reader-scroll[data-pan], .annotation-placement, .annotation-marker, .pdf-link-hotspot, .annotation-popover';

function hitAnnotation(notes: AnnotationRecord[], bounds: DOMRect, rotation: number, x: number, y: number) {
  let best: { note: AnnotationRecord; anchor: AnchorRect; line: DOMRect; area: number } | undefined;
  for (const note of notes) {
    let line: DOMRect | undefined;
    let area = 0;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const rect of note.rects) {
      const box = denormalizeRect(rect, rotation);
      const width = box.width * bounds.width;
      const height = box.height * bounds.height;
      const rectLeft = bounds.left + box.x * bounds.width;
      const rectTop = bounds.top + box.y * bounds.height;
      const rectRight = rectLeft + width;
      const rectBottom = rectTop + height;
      if (!line && x >= rectLeft - HIT_PADDING && x <= rectRight + HIT_PADDING
        && y >= rectTop - HIT_PADDING && y <= rectBottom + HIT_PADDING) line = new DOMRect(rectLeft, rectTop, width, height);
      area += width * height;
      left = Math.min(left, rectLeft);
      top = Math.min(top, rectTop);
      right = Math.max(right, rectRight);
      bottom = Math.max(bottom, rectBottom);
    }
    if (line && (!best || area < best.area || (area === best.area && note.createdAt > best.note.createdAt))) {
      best = { note, area, line, anchor: { left, top, right, bottom, width: right - left, height: bottom - top } };
    }
  }
  return best;
}

/** A mark as drawn: live, lifting off, or in a colour it is fading from. */
interface Ink { note: AnnotationRecord; color: AnnotationColor; state?: 'leaving' | 'previous' }

/** The same order whatever comes and goes: an element that moved in the page would lose its transition. */
function byAge(a: Ink, b: Ink) {
  return a.note.createdAt - b.note.createdAt || (a.note.id < b.note.id ? -1 : a.note.id > b.note.id ? 1
    : annotationColorOptions.indexOf(a.color) - annotationColorOptions.indexOf(b.color));
}

export const AnnotationLayer = memo(function AnnotationLayer({ documentId, pageNumber, rotation }: LayerProps) {
  const { t } = useI18n();
  const {
    documentId: currentId, annotations, activeTool, activePopover, ready, activeColor, focusedAnnotationId, focusSequence,
    freshAnnotationIds, leavingAnnotations, recolouredAnnotations,
  } = useAnnotationStore();
  const actions = useAnnotationActions();
  const edit = useAnnotationEditor();
  const recognizeArea = useAreaRecognition();
  const { draft, marks } = useSyncExternalStore(proposalPreview.subscribe, proposalPreview.getSnapshot);
  const { current } = useSyncExternalStore(chatCapture.subscribe, chatCapture.getSnapshot);
  const capture = current?.documentId === documentId ? current : undefined;
  const placementKind = capture || activeTool === 'area-ai' ? 'area' : activeTool;
  const layer = useRef<HTMLDivElement>(null);
  const notes = useMemo(() => currentId === documentId ? annotations.filter((note) => note.pageNumber === pageNumber) : [],
    [annotations, currentId, documentId, pageNumber]);
  const { inks, groups } = useMemo(() => {
    const leaving = currentId === documentId ? leavingAnnotations.filter(({ record }) => record.pageNumber === pageNumber) : [];
    const grouped = groupedBatches(leaving, pageNumber);
    const inks: Ink[] = [
      ...notes.map((note) => ({ note, color: note.color })),
      ...recolouredAnnotations.flatMap(({ id, previous }) => {
        const note = notes.find((item) => item.id === id);
        return note ? [{ note, color: previous, state: 'previous' as const }] : [];
      }),
      ...leaving.flatMap(({ record, at }) => grouped.has(at) ? [] : [{ note: record, color: record.color, state: 'leaving' as const }]),
    ];
    return {
      inks: inks.sort(byAge),
      groups: [...grouped].map((at) => ({ at, records: leaving.flatMap((item) => item.at === at ? [item.record] : []) })),
    };
  }, [notes, currentId, documentId, pageNumber, leavingAnnotations, recolouredAnnotations]);
  const canHit = activeTool === 'select' && notes.length > 0;
  const linked = useLinkedNote(notes);
  useDeletedNoteDark('page', annotations);
  const linkWanted = useNoteLinkWanted();
  const openHit = useEffectEvent((event: PointerEvent, page: HTMLElement) => {
    const bounds = page.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const hit = hitAnnotation(notes, bounds, rotation, event.clientX, event.clientY);
    if (hit) actions.openPopover(hit.note.id, pageNumber, hit.anchor, hit.note.kind === 'note');
  });

  useEffect(() => {
    const page = layer.current?.closest<HTMLElement>('.pdf-page');
    if (!canHit || !page) return;
    let press: { pointerId: number; x: number; y: number } | undefined;
    const blocked = (event: PointerEvent) => event.target instanceof Element && event.target.closest(INTERACTIVE);
    const pointerDown = (event: PointerEvent) => {
      press = undefined;
      if (event.button !== 0 || blocked(event)) return;
      press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const pointerUp = (event: PointerEvent) => {
      if (!press || press.pointerId !== event.pointerId) return;
      const { x, y } = press;
      press = undefined;
      if (blocked(event) || Math.hypot(event.clientX - x, event.clientY - y) >= 4
        || window.getSelection()?.isCollapsed === false) return;
      openHit(event, page);
    };
    const pointerCancel = () => { press = undefined; };
    page.addEventListener('pointerdown', pointerDown);
    page.addEventListener('pointerup', pointerUp);
    page.addEventListener('pointercancel', pointerCancel);
    return () => {
      page.removeEventListener('pointerdown', pointerDown);
      page.removeEventListener('pointerup', pointerUp);
      page.removeEventListener('pointercancel', pointerCancel);
    };
  }, [actions, canHit, documentId, pageNumber, rotation]);

  const canRest = canHit && !activePopover;
  useCommentPreview(layer, {
    preview: canRest && notes.some((note) => note.kind !== 'note' && note.comment.trim() !== ''), link: canRest && linkWanted,
  }, INTERACTIVE, (page, x, y) => {
      const bounds = page.getBoundingClientRect();
      const hit = bounds.width && bounds.height ? hitAnnotation(notes, bounds, rotation, x, y) : undefined;
      return hit && {
        id: hit.note.id, comment: hit.note.comment, line: hit.line,
        open: () => actions.openPopover(hit.note.id, pageNumber, hit.anchor, true),
      };
    });

  if (currentId !== documentId) return null;
  return <>
    <div ref={layer} className="annotation-layer" data-rotation={rotation} aria-hidden="true">
      {marks?.map(mark => mark.documentId === documentId && mark.pageNumber === pageNumber && mark.rects.map((rect, i) =>
        <div key={mark.quote + i} className="chat-mark-preview" data-quiet={mark !== draft || undefined} data-kind={mark.kind}
          data-color={mark.color} style={rectStyle(denormalizeRect(rect, rotation))} />))}
      {inks.flatMap(({ note, color, state }) => note.rects.map((rect, i) => {
        const box = denormalizeRect(rect, rotation);
        const recoloured = !state && recolouredAnnotations.some(({ id }) => id === note.id);
        const fresh = !state && !recoloured && freshAnnotationIds.includes(note.id);
        const leaving = state === 'leaving';
        return <div className={`annotation-mark mark-${note.kind}`} data-color={color}
          data-annotation-id={state ? undefined : note.id} data-linked={(!state && note.id === linked) || undefined}
          data-fresh={fresh || undefined} data-leaving={leaving || undefined}
          data-previous={state === 'previous' || undefined} data-recoloured={recoloured || undefined}
          key={`${note.id}:${i}:${color}`}
          style={fresh || leaving ? { ...rectStyle(box), '--stroke-index': Math.min(i, MAX_STROKE_STAGGER) } as CSSProperties : rectStyle(box)}>
          {(fresh || leaving) && note.kind === 'area' && <svg className="ink-area-frame" aria-hidden="true">
            <rect pathLength="100" />
          </svg>}
          {!state && note.id === focusedAnnotationId && <div className="overlay-pulse" key={focusSequence} />}
        </div>;
      }))}
      {groups.map(({ at, records }) => <div className="ink-group" key={at}>
        {records.flatMap((note) => note.rects.map((rect, i) => <div className={`annotation-mark mark-${note.kind}`}
          data-color={note.color} key={`${note.id}:${i}`} style={rectStyle(denormalizeRect(rect, rotation))} />))}
      </div>)}
    </div>
    <div className="annotation-markers">
      {inks.map(({ note, state }) => {
        if (state === 'previous' || !(note.kind === 'note' || note.comment.trim()) || !note.rects[0]) return null;
        const { x, y, width } = denormalizeRect(note.rects[0], rotation);
        const fresh = freshAnnotationIds.includes(note.id);
        const leaving = state === 'leaving';
        return <IconButton key={note.id} className="annotation-marker" data-kind={note.kind} data-color={note.color}
          data-note-id={leaving ? undefined : note.id} data-linked={(!leaving && note.id === linked) || undefined}
          data-fresh={fresh || undefined} data-leaving={leaving || undefined} inert={leaving} aria-hidden={leaving || undefined}
          style={{ left: `clamp(10px, ${(x + width) * 100}%, calc(100% - 10px))`,
            top: `clamp(10px, ${y * 100}%, calc(100% - 10px))` }}
          label={note.kind === 'note' ? t('annot.editSticky') : t('annot.editComment')}
          aria-expanded={activePopover?.id === note.id} tabIndex={activeTool === 'select' ? undefined : -1}
          onClick={(event) => actions.openPopover(note.id, pageNumber, event.currentTarget.getBoundingClientRect(), true)}>
          <MessageSquare />
        </IconButton>;
      })}
    </div>
    {ready && placementKind !== 'select' && <PagePlacement key={capture ? 'chat' : activeTool} tool={placementKind} color={activeColor}
      rotation={rotation} onPlace={(rect, anchor) => {
        if (capture) return capture.finish({ page: pageNumber, rect, rotation });
        const { toolLocked } = actions.getSnapshot();
        if (!toolLocked) actions.setTool('select');
        void actions.create({
          documentId, pageNumber, kind: placementKind, color: activeColor, rects: [rect], quote: '', comment: '',
        }).then((record) => {
          const current = actions.getSnapshot();
          if (!record || current.documentId !== documentId) return;
          if (activeTool === 'area-ai') {
            recognizeArea(record);
          } else if (toolLocked) {
            if (current.activeTool === activeTool && current.toolLocked) {
              actions.openPopover(record.id, pageNumber, anchor, !isNarrowReaderViewport());
            }
          } else edit(record);
        });
      }} />}
  </>;
});

interface Point { x: number; y: number }

function pointerPosition(event: ReactPointerEvent<HTMLElement>, bounds: DOMRect): Point {
  return {
    x: Math.max(0, Math.min(event.clientX - bounds.left, bounds.width)),
    y: Math.max(0, Math.min(event.clientY - bounds.top, bounds.height)),
  };
}

function between(start: Point, end: Point) {
  return {
    left: Math.min(start.x, end.x),
    right: Math.max(start.x, end.x),
    top: Math.min(start.y, end.y),
    bottom: Math.max(start.y, end.y),
  };
}

function PagePlacement({ tool, color, rotation, onPlace }: {
  tool: 'area' | 'note';
  color: AnnotationColor;
  rotation: number;
  onPlace: (rect: NormalizedRect, anchor: AnchorRect) => void;
}) {
  const drag = useRef<{ start: Point; pointerId: number } | null>(null);
  const activePointers = useRef<Set<number>>(new Set());
  const [preview, setPreview] = useState<NormalizedRect>();
  const cancel = () => {
    drag.current = null;
    setPreview(undefined);
  };
  const releasePointer = (pointerId: number) => {
    activePointers.current.delete(pointerId);
    if (drag.current?.pointerId === pointerId) cancel();
  };
  return <div className="annotation-placement" data-tool={tool} data-color={color}
    onPointerDown={(event) => {
      if (event.button !== 0) return;
      activePointers.current.add(event.pointerId);
      if (activePointers.current.size >= 2) {
        // Yield immediately to two-finger pinch-zoom / pan gestures.
        const activeDrag = drag.current;
        cancel();
        if (activeDrag && event.currentTarget.hasPointerCapture?.(activeDrag.pointerId)) {
          event.currentTarget.releasePointerCapture?.(activeDrag.pointerId);
        }
        return;
      }
      if (drag.current) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      window.getSelection()?.removeAllRanges();
      drag.current = { start: pointerPosition(event, bounds), pointerId: event.pointerId };
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (activePointers.current.size >= 2 || tool !== 'area' || !drag.current || event.pointerId !== drag.current.pointerId) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const area = between(drag.current.start, pointerPosition(event, bounds));
      setPreview({ x: area.left, y: area.top, width: area.right - area.left, height: area.bottom - area.top });
    }}
    onPointerUp={(event) => {
      activePointers.current.delete(event.pointerId);
      if (!drag.current || event.pointerId !== drag.current.pointerId) return;
      const { start } = drag.current;
      cancel();
      const bounds = event.currentTarget.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const end = pointerPosition(event, bounds);
      const area = between(start, end);
      if (tool === 'area' && (area.right - area.left < 4 || area.bottom - area.top < 4)) return;
      if (tool === 'note' && Math.hypot(end.x - start.x, end.y - start.y) > 8) return;
      const local = tool === 'area' ? area : between(end, end);
      const anchor = new DOMRect(local.left + bounds.left, local.top + bounds.top,
        local.right - local.left, local.bottom - local.top);
      onPlace(normalizeSelectionRect(anchor, bounds, rotation), anchor);
    }}
    onPointerCancel={(event) => releasePointer(event.pointerId)}
    onLostPointerCapture={(event) => releasePointer(event.pointerId)}>
    {preview && <div className="annotation-preview"
      style={{ left: preview.x, top: preview.y, width: preview.width, height: preview.height }} />}
  </div>;
}
