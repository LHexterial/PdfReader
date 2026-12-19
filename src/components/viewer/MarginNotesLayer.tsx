import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { layoutMarginNotes } from '../../core/annotations/marginLayout';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import { useI18n } from '../../i18n';
import { useLit } from '../../store/lampLit';
import { registerMarginNavigator, takeMarginEditorRequest, useMarginEditorRequest } from '../../store/marginNotesView';
import { resolveAmbience } from '../../store/readerState';
import { useAnnotationActions, useAnnotationStore } from '../../store/useAnnotationStore';
import { useReaderActions, useReaderSelector } from '../../store/useReaderStore';
import { getActiveReader } from '../../utils/readerDom';
import { prefersReducedMotion } from '../../utils/motion';
import { MarginNote, NoteText } from './marginNotes/MarginNote';
import { MarginTick } from './marginNotes/MarginTick';
import { useMeasurements } from './marginNotes/measure';
import { useTickPositions } from './marginNotes/ticks';
import { step } from './marginNotes/navigation';
import './marginNotes/margin.css';

export default function MarginNotesLayer(props: { documentId: string; pageNumber: number; rotation: number; paneId: string;
  side: 'left' | 'right'; mode: 'notes' | 'ticks'; width: number; pageWidth: number; pageHeight: number;
  active: boolean /* visible ±1 */ }) {
  return props.active ? <PageMargin key={props.documentId} {...props} /> : null;
}

function PageMargin({ documentId, paneId, pageNumber, rotation, side, width, mode, pageHeight }:
  Parameters<typeof MarginNotesLayer>[0]) {
  const { t, locale } = useI18n();
  const region = useRef<HTMLDivElement>(null);
  const { annotations, documentId: current } = useAnnotationStore();
  const actions = useAnnotationActions();
  const { getReaderState } = useReaderActions();
  const lit = useLit(paneId);
  const dim = useReaderSelector(store => resolveAmbience(store.state.preferences).lamp.dim);
  const request = useMarginEditorRequest();
  const [editing, edit] = useState<string>();
  const [card, toggle] = useState<string>();
  const [focus, setFocus] = useState<string>();
  const [expanded, expand] = useState<{ id: string; children: string[] }>();
  const [full, read] = useState<string>();
  const [hover, setHover] = useState<string>();
  const ticks = mode === 'ticks';
  const items = useMemo(() => {
    let offset = 0;
    return annotations.flatMap(note => {
      if (current !== documentId || note.pageNumber !== pageNumber || !note.rects.length) return [];
      // AnnotationLayer flattens all rects in store order, including uncommented marks.
      const start = offset;
      offset += note.rects.length;
      if (!(note.comment.trim() || note.kind === 'note' || note.id === editing)) return [];
      const rect = denormalizeRect(note.rects[0], rotation);
      return [{ note, id: note.id, createdAt: note.createdAt, rect, anchorY: rect.y * pageHeight, start }];
    }).sort((a, b) => a.anchorY - b.anchorY || a.createdAt - b.createdAt);
  }, [annotations, current, documentId, editing, pageNumber, rotation, pageHeight]);

  // Tick cards use 8px of padding per side. A stack reserves 20px above the 48px folio zone.
  const { measure, sizes } = useMeasurements(ticks ? 264 : width, items, editing);
  const points = useTickPositions(region, side, items, pageHeight, ticks);
  const limit = Math.max(0, pageHeight - 48 - 20);
  const readHeight = 6 * 18 + 8; // Six lines at --leading-sm, plus the text's vertical padding.
  const placements = useMemo(() => ticks ? [] : layoutMarginNotes(items.map(({ id, anchorY, createdAt }, i) => ({
    id, anchorY, createdAt, height: Math.min(limit, id === full || id === editing ? sizes[i] ?? 32 : Math.min(sizes[i] ?? 32, readHeight)),
  })), { gap: 8, bottomReserve: 48, maxDisplacement: 240, pageHeight, focusId: editing ?? focus,
    expanded: expanded ? new Set([expanded.id]) : undefined }),
  [ticks, items, pageHeight, sizes, limit, editing, expanded, focus, full]);

  useLayoutEffect(() => {
    if (!request || !getActiveReader()?.contains(region.current) ||
        !annotations.some(n => n.id === request.id && n.pageNumber === pageNumber && n.documentId === documentId)) return;
    edit(request.id);
    if (ticks) toggle(request.id);
    // Keep a first, still-empty highlight mounted until the shared field commits or exits.
    if (annotations.some(n => n.id === request.id && n.comment.trim())) takeMarginEditorRequest(request.nonce);
  }, [request, annotations, pageNumber, documentId, ticks]);

  useLayoutEffect(() => {
    if (!editing || request?.id !== editing) return;
    return () => takeMarginEditorRequest(request.nonce);
  }, [editing, request]);

  useEffect(() => registerMarginNavigator(paneId, { step: direction => step(annotations, direction, getReaderState()) }),
    [annotations, paneId, getReaderState]);
  useLayoutEffect(() => {
    const node = region.current!;
    const reveal = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const child = Array.from(node.querySelectorAll<HTMLElement>('[data-margin-id]')).find(n => n.dataset.marginId === id);
      if (child) child.querySelector<HTMLElement>('article, .margin-tick')?.focus({ preventScroll: true });
      else setFocus(id);
    };
    node.addEventListener('margin-focus', reveal);
    return () => node.removeEventListener('margin-focus', reveal);
  }, []);
  useLayoutEffect(() => {
    if (!focus) return;
    const target = Array.from(region.current!.querySelectorAll<HTMLElement>('[data-margin-id]'))
      .find(node => node.dataset.marginId === focus);
    target?.querySelector<HTMLElement>('article, .margin-tick')?.focus({ preventScroll: true });
  }, [focus]);

  useLayoutEffect(() => {
    const item = items.find(item => item.id === hover);
    if (!item) return;
    const marks = Array.from(region.current!.parentElement!.querySelectorAll<HTMLElement>('.annotation-mark'))
      .slice(item.start, item.start + item.note.rects.length);
    marks.forEach(mark => { mark.dataset.linked = item.id; });
    return () => marks.forEach(mark => { delete mark.dataset.linked; });
  }, [items, hover]);

  useEffect(() => {
    const page = region.current!.parentElement!.querySelector<HTMLElement>('.pdf-page');
    if (!page || ticks || !items.length) return;
    const move = (event: PointerEvent) => {
      const box = page.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      setHover(items.find(({ note }) => note.rects.some(rect => {
        const r = denormalizeRect(rect, rotation);
        return x >= r.x && y >= r.y && x <= r.x + r.width && y <= r.y + r.height;
      }))?.id);
    };
    const leave = () => setHover(undefined);
    page.addEventListener('pointermove', move);
    page.addEventListener('pointerleave', leave);
    return () => { page.removeEventListener('pointermove', move); page.removeEventListener('pointerleave', leave); };
  }, [items, rotation, ticks]);

  function remove(note: typeof annotations[number]) {
    const nodes = region.current?.querySelectorAll<HTMLElement>('[data-margin-id]');
    const node = Array.from(nodes ?? []).find(node => node.dataset.marginId === note.id);
    if (node && !prefersReducedMotion() && node.getAnimations) {
      node.dataset.leaving = 'true';
      node.inert = true;
      const exit = node.getAnimations({ subtree: true }).map(animation => animation.finished);
      void Promise.allSettled(exit).then(() => actions.remove(note)).finally(() => {
        delete node.dataset.leaving;
        node.inert = false;
      });
    } else void actions.remove(note);
  }

  return <div ref={region} className="margin-region" role="complementary" data-side={side}
    aria-label={t('margin.region', { page: pageNumber.toLocaleString(locale) })} aria-keyshortcuts="Alt+ArrowDown Alt+ArrowUp"
    style={{ width, height: pageHeight, '--margin-limit': limit + 'px', '--margin-dim': 1 - dim * .5 } as CSSProperties}
    onKeyDown={event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      setFocus(undefined);
      region.current?.closest<HTMLElement>('.reader-scroll')?.focus({ preventScroll: true });
    }}>
    <div className="margin-measure" aria-hidden="true" ref={measure} style={{ width: ticks ? 264 : width }}>
      {items.map(({ note }) => <div key={note.id} data-id={note.id}><NoteText note={note} /></div>)}
    </div>
    {items.map(({ id, note, rect, anchorY }, i) => {
      const placement = placements[i];
      if (placement?.stackedInto) return null;
      const count = placement?.stackCount?.toLocaleString(locale);
      const open = !ticks && expanded?.id === id;
      const index = expanded?.children.indexOf(id) ?? -1;
      const y = placement?.y ?? points[i].y;
      const offset = points[i]?.offset ?? 0;
      const shifted = ticks && (offset !== 0 || y !== anchorY);
      const leader = ticks ? offset + 28 : 16;
      const dimmed = lit && (lit.page !== pageNumber || rect.y + rect.height < lit.top || rect.y > lit.bottom);
      const content = <MarginNote note={note} editing={editing === id} edit={() => edit(id)}
        exit={() => {
          if (request?.id !== id) edit(undefined);
          else {
            // A quick save can precede the very first persisted comment. Let the queued write
            // make it visible before releasing the request that keeps this layer mounted.
            void actions.flushComments(documentId).then(() => edit(previous => previous === id ? undefined : previous));
          }
        }} full={full === id} clipped={full !== id && sizes[i] > Math.min(readHeight, limit)}
        expand={() => read(id)} remove={() => remove(note)} />;
      return <div key={id} className="margin-item" data-margin-id={id} data-full={full === id || undefined}
        data-lit={dimmed ? 'false' : undefined} data-linked={hover === id || undefined}
        data-enter={index >= 0 || undefined}
        style={{ transform: `translateY(${y}px) translateX(${side === 'left' ? -offset : offset}px)`, '--order': index } as CSSProperties}
        onPointerEnter={() => setHover(id)} onPointerLeave={event => {
          if (!event.currentTarget.contains(document.activeElement)) setHover(undefined);
        }} onFocus={() => setHover(id)} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setHover(undefined);
        }}>
        {(placement?.displaced || shifted) && <svg className="margin-leader" data-tick={shifted || undefined}
          aria-hidden="true" width={leader} height="1">
          <line x1={side === 'left' ? 0 : leader} x2={side === 'left' ? leader : 0} y1="0" y2={anchorY - y} />
        </svg>}
        {ticks ? <MarginTick note={note} open={card === id} toggle={toggle}>{content}</MarginTick> : content}
        {(count || open) && <button className="margin-stack hit" aria-expanded={open}
          aria-label={!open ? t('margin.moreAria', { count: count! }) : undefined}
          onClick={() => expand(open ? undefined : { id, children: placements.filter(p => p.stackedInto === id).map(p => p.id) })}>{open ? t('margin.fewer') : t('margin.more', { count: count! })}</button>}
      </div>;
    })}
  </div>;
}
