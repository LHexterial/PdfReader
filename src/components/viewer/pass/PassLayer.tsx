import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { PassStop } from '../../../core/phase28Contracts';
import { denormalizeRect } from '../../../core/pdf/zoom';
import { usePassStop } from '../../../store/passView';
import type { OpenDocument } from '../../../store/readerState';
import { useAnnotationActions } from '../../../store/useAnnotationStore';
import { useReaderActions } from '../../../store/useReaderStore';
import { useOptionalTranslationActions } from '../../../store/useTranslationStore';
import type { AnnotationRecord } from '../../../types';
import { prefersReducedMotion } from '../../../utils/motion';
import { DURATION, EASING } from '../../../utils/motionTokens';
import { PageShade, shadeBox } from '../skim/PageShade';
import type { ShadeSize } from '../skim/PageShade';
import { getPassPlan, subscribePassPlan } from './passSession';
import { usePassKeys } from './usePassKeys';
import './pass.css';

/** One per passing pane: the plan, the keys and the clicks. */
export function PassControls({ opened, rotation, paneId }: { opened: OpenDocument; rotation: number; paneId: string }) {
  const { goToPage } = useReaderActions();
  const translations = useOptionalTranslationActions();
  usePassKeys(paneId, opened, useAnnotationActions(), {
    rotation, goToPage, lookupOpen: () => Boolean(translations?.getSnapshot().popoverOpen),
  });
  return null;
}

const noStops: readonly PassStop[] = [];
const noMarkers: readonly AnnotationRecord[] = [];

/** A marker's middle, as annotations.css places the 24 px button (and keeps it 10 px inside the page). */
function markerAt({ rects }: AnnotationRecord, rotation: number, { width, height }: ShadeSize) {
  const rect = denormalizeRect(rects[0], rotation);
  const inside = (value: number, size: number) => Math.max(10, Math.min(size - 10, value));
  return { x: inside((rect.x + rect.width) * width, width), y: inside(rect.y * height, height) - 6 };
}

/** Phase 28 W4 · second pass's shade for one page: open at the reader's marks, with a ring around the current one. */
export default function PassLayer({ pageNumber, rotation, paneId }: { pageNumber: number; rotation: number; paneId: string }) {
  const plan = useSyncExternalStore(subscribePassPlan, getPassPlan);
  const stops = plan ? plan.pages.get(pageNumber) ?? noStops : undefined;
  const markers = plan?.markers.get(pageNumber) ?? noMarkers;
  // A sticky note is its marker. The spot it is pinned to shows nothing.
  const holes = useMemo(() => stops?.filter(({ id }) => !markers.some(note => note.id === id && note.kind === 'note')), [stops, markers]);
  const stopId = usePassStop(paneId);
  const stop = stops?.find(({ id }) => id === stopId);
  return <PageShade holes={holes} rotation={rotation}
    openings={size => markers.map(note => {
      const { x, y } = markerAt(note, rotation, size);
      return <circle key={note.id} className="pass-marker-opening" data-kind={note.kind} cx={x.toFixed(1)} cy={y.toFixed(1)} r="15" />;
    })}>
    {size => <Ring stop={stop} rotation={rotation} size={size} note={markers.find(({ id, kind }) => id === stop?.id && kind === 'note')} />}
  </PageShade>;
}

/** The outline of the current mark's lines, 2 px wide. From one mark to the next on a page, it glides. */
function Ring({ stop, note, rotation, size }: { stop?: PassStop; note?: AnnotationRecord; rotation: number; size: ShadeSize }) {
  const group = useRef<SVGGElement>(null);
  const last = useRef<{ id: string; x: number; y: number }>(undefined);
  const boxes = stop ? lines(stop, rotation, size) : [];
  const marker = note && markerAt(note, rotation, size);
  const x = marker?.x ?? boxes[0]?.x;
  const y = marker?.y ?? boxes[0]?.y;
  const id = stop?.id;
  useLayoutEffect(() => {
    const from = last.current;
    last.current = id === undefined ? undefined : { id, x, y };
    const node = group.current;
    if (!from || !node || from.id === id || prefersReducedMotion() || typeof node.animate !== 'function') return;
    // From where the ring is now, even midway to the mark before.
    const { e = 0, f = 0 } = node.getAnimations().length ? new DOMMatrix(getComputedStyle(node).transform) : {};
    node.getAnimations().forEach(animation => animation.cancel());
    node.animate([{ transform: `translate(${from.x - x + e}px, ${from.y - y + f}px)` }, { transform: 'none' }],
      { duration: DURATION[2], easing: EASING.standard });
  }, [id, x, y]);
  if (!stop) return null;
  const mask = `pass-ring-${stop.pageNumber}`;
  const outline = (pad: number) => marker ? <circle cx={marker.x} cy={marker.y} r={13 + pad} /> : boxes.map((box, i) =>
    <rect key={i} x={box.x - pad} y={box.y - pad} width={box.width + 2 * pad} height={box.height + 2 * pad} rx={1 + pad} />);
  return <g ref={group} className="pass-current-ring" data-color={stop.color}>
    <mask id={mask} maskUnits="userSpaceOnUse" x={-size.width} y={-size.height} width={3 * size.width} height={3 * size.height}>
      <g fill="white">{outline(4)}</g>
      <g fill="black">{outline(2)}</g>
    </mask>
    <rect x={-size.width} y={-size.height} width={3 * size.width} height={3 * size.height} mask={`url(#${mask})`} />
  </g>;
}

/** The mark's lines, with the space between two lines filled, so one outline runs around a paragraph. */
function lines(stop: PassStop, rotation: number, size: ShadeSize) {
  const boxes = stop.rects.map(rect => shadeBox(rect, rotation, size, 0));
  const joins = boxes.flatMap((box, i) => {
    const previous = boxes[i - 1];
    if (!previous) return [];
    const top = previous.y + previous.height;
    const left = Math.max(previous.x, box.x);
    const right = Math.min(previous.x + previous.width, box.x + box.width);
    return right > left && box.y > top && box.y - top < box.height ? [{ x: left, y: top, width: right - left, height: box.y - top }] : [];
  });
  return [...boxes, ...joins];
}
