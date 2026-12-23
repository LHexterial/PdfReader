import { useMemo, type KeyboardEvent, type MouseEvent } from 'react';
import { layoutMarginNotes } from '../../core/annotations/marginLayout';
import { usePaperTitles } from '../../core/links/deskReference';
import { useConnections } from '../../core/links/useConnections';
import { denormalizeRect } from '../../core/pdf/annotationCoords';
import type { Connection } from '../../core/phase29Contracts';
import { useI18n } from '../../i18n';
import { resolveAmbience } from '../../store/readerState';
import { getPeekState, schedulePeekClose, showPeek } from '../../store/usePeekStore';
import { useReaderSelector } from '../../store/useReaderStore';
import { OnDesk } from '../icons/desk';
import { paperName, useDeskPaper } from './deskPaper';
import { preloadPeekCard } from './PeekHost';
import './deskRefMarks.css';

const PLATE = 16, HIT = 32;
/** An entry's first line, as a fraction of the page: the mark sits on its middle. */
const LINE = .012;

interface Props {
  documentId: string; docInstance: number; pageNumber: number; paneId: string; rotation: number;
  side: 'left' | 'right'; pageHeight: number;
}

/** Where the marks go: each on its entry, apart only when the entries themselves are closer than a mark. */
export function placeDeskMarks(items: readonly Connection[], rotation: number, pageHeight: number) {
  const anchors = items.map(({ top }) => {
    const line = denormalizeRect({ x: 0, y: top, width: 1, height: LINE }, rotation);
    // On a page turned sideways the lines run up and down, so the marks share the top corner in reading order.
    return (line.y + Math.min(line.height, LINE) / 2) * pageHeight - PLATE / 2;
  });
  const placed = new Map(layoutMarginNotes(anchors.map((anchorY, i) => ({ id: String(i), anchorY, height: PLATE, createdAt: i })),
    { gap: 0, bottomReserve: 0, maxDisplacement: Infinity, pageHeight }).map(place => [place.id, place]));
  const centers = anchors.map((anchor, i) => {
    const place = placed.get(String(i));
    return (!place || place.stackedInto ? Math.max(0, Math.min(anchor, pageHeight - PLATE)) : place.y) + PLATE / 2;
  });
  // Neighbours share the space between them, so each keeps its own target around its own entry.
  return centers.map((center, i) => {
    const room = Math.min(...centers.filter((_, other) => other !== i).map(other => Math.abs(other - center)), HIT);
    const height = Math.max(PLATE, room);
    return { top: center - height / 2, height };
  });
}

/** Plan W2 · a small mark beside each bibliography entry that is a paper you have. */
export function DeskRefMarks({ documentId, pageNumber, ...props }: Props) {
  const { cites } = useConnections(documentId);
  const items = useMemo(() => cites.filter(({ page }) => page === pageNumber).sort((a, b) => a.top - b.top), [cites, pageNumber]);
  return items.length ? <Marks {...props} items={items} /> : null;
}

function Marks({ items, docInstance, paneId, rotation, side, pageHeight }:
  Omit<Props, 'documentId' | 'pageNumber'> & { items: readonly Connection[] }) {
  const { t } = useI18n();
  const recents = useReaderSelector(store => store.recents);
  const cached = useReaderSelector(store => store.cachedRecentIds);
  const canPeek = useReaderSelector(({ state }) => resolveAmbience(state.preferences).peek.enabled);
  const titleOf = usePaperTitles(items.map(({ to }) => to));
  const paper = useDeskPaper(paneId);
  const places = useMemo(() => placeDeskMarks(items, rotation, pageHeight), [items, rotation, pageHeight]);
  return items.map((item, i) => {
    const meta = recents.find(({ id }) => id === item.to);
    if (!meta) return null;
    const here = cached.has(meta.id);
    const title = paperName(meta, titleOf(meta.id));
    const open = () => here ? paper.open(meta) : paper.showInLibrary(meta);
    const peek = (event: MouseEvent<HTMLElement>) => {
      if (!canPeek) { open(); return; }
      const { left, top, right, bottom, width, height } = event.currentTarget.getBoundingClientRect();
      const { label } = item;
      const numbered = label && /^\d+$/.test(label);
      showPeek({
        windowId: paneId, docInstance, anchor: { left, top, right, bottom, width, height },
        trigger: (event.nativeEvent as PointerEvent).pointerType === 'touch' ? 'touch' : 'focus',
        subject: {
          kind: 'internal', sourcePage: item.page, target: { pageNumber: item.page, top: item.top },
          label: numbered ? `[${label}]` : label, ...(numbered && { referenceKey: 'reference:' + label }),
        },
      });
    };
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.altKey && here) paper.openBeside(meta);
      else open();
    };
    return <button key={item.refIndex} type="button" className="desk-ref-mark" data-side={side} style={places[i]}
      aria-label={t('links.markAria', { title })} aria-haspopup={canPeek ? 'dialog' : undefined} aria-keyshortcuts={here ? 'Enter Alt+Enter' : 'Enter'}
      data-tip={title} data-tip-detail={t(here ? 'links.markDetail' : 'links.notHere')} data-tip-placement={side}
      data-tip-keys={here ? 'Enter / Alt + Enter' : undefined}
      onPointerEnter={preloadPeekCard} onFocus={preloadPeekCard} onClick={peek} onKeyDown={press}
      onBlur={event => {
        const next = event.relatedTarget;
        if (getPeekState().hover?.trigger === 'focus' && !(next instanceof Element && next.closest('.peek-card'))) schedulePeekClose();
      }}><OnDesk aria-hidden="true" /></button>;
  });
}
