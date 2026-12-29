import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { SheetBlock } from '../../core/sheet/model';
import type { Block } from '../../core/notebook/model';
import { layout } from '../../core/plates/geometry';
import { readPlate } from '../../core/plates/schema';
import { prefersReducedMotion } from '../../utils/motion';
import { flowRevisions } from './host';
import { plateLabels } from './labels';
import { Reading } from './Reading';
import './plates.css';

type Locale = keyof typeof plateLabels;
type Sources = readonly { page: number }[];

/** Static proof: no editing, correction or parameter controls. */
export default function PlateProof({ source, sources = [], locale, before }: {
  source: string; sources?: Sources; locale: Locale; before?: boolean;
}) {
  const labels = locale === 'en' ? ['Before', 'After'] : ['修改前', '修改后'];
  return <><h5>{labels[before ? 0 : 1]}</h5><div className="plate-proof">
    <Side source={source} sources={sources} locale={locale} />
  </div></>;
}

function Side({ source, sources, locale }: { source: string; sources: Sources; locale: Locale }) {
  const words = plateLabels[locale];
  const { plate, later } = readPlate(source, sources);
  if (!plate) return <p>{later === 'version' ? words.newer : later ? words.laterType : words.failedOwn}</p>;
  const pages = [...new Set(plate.cites.map(i => sources[i].page))].map(page => 'p. ' + page).join(', ');
  return <div className="plate" data-type={plate.type} role="figure" aria-label={plate.title}>
    <h4 className="plate-title">{plate.title}</h4>
    <Reading plate={plate} words={words} sources={sources} />
    <div className="plate-foot"><span className="plate-from">{plate.origin === 'paper'
      ? words.from.replace('{pages}', pages) + (plate.approximate ? ' · ' + words.approximate : '') : plate.type === 'function' || plate.type === 'chart' ? words.example : words.illustration}
      {plate.type === 'timeline' && plate.notToScale && ' · ' + words.notToScale}</span></div>
  </div>;
}

/** A slider echo or a step back to an earlier reply must not replay the entrance. */
export function Revision({ parent, block, source, locale }: {
  parent: RefObject<HTMLDivElement | null>; block: Block; source: string; locale: Locale;
}) {
  const previous = useRef({ block, source });
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = { block, source };
    if (!block.messageId || old.block.messageId === block.messageId || old.source === source ||
      ((block as SheetBlock).sentAt ?? 0) < ((old.block as SheetBlock).sentAt ?? 0)) return;
    const node = parent.current?.querySelector<HTMLElement>('.plate');
    if (node) return printRevision(node, old.source, old.block.anchors ?? [], locale);
  }, [block, source, parent, locale]);
  return null;
}

/** Lay the previous marks underneath the replacement, at the new plot's width. */
function printRevision(node: HTMLElement, source: string, sources: Sources, locale: Locale) {
  if (prefersReducedMotion()) return;
  const old = readPlate(source, sources).plate;
  if (node.dataset.type === 'flow' || node.dataset.type === 'concept') {
    if (old?.type !== node.dataset.type) return;
    node.dataset.revised = '';
    const stop = flowRevisions.get(node)?.();
    const clear = () => { stop?.(); delete node.dataset.revised; };
    const timer = setTimeout(clear, 1200);
    return () => { clearTimeout(timer); clear(); };
  }
  const marks = node.querySelector('.plate-marks');
  const plot = marks?.closest('svg');
  if (!marks || !plot) return;
  node.dataset.print = '';
  const ghost = document.createElementNS(plot.namespaceURI, 'g');
  if (old && old.type === node.dataset.type) {
    ghost.classList.add('plate-ghost');
    const add = (tag: string, kind: string, attrs: Record<string, string | number>) => {
      const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
      // Only the new ink prints. The old outline is already there when it starts.
      shape.style.animation = 'none';
      shape.classList.add(kind);
      for (const [key, value] of Object.entries(attrs)) shape.setAttribute(key, String(value));
      ghost.append(shape);
    };
    for (const mark of layout(old, Number(plot.getAttribute('viewBox')!.split(' ')[2]), plateLabels[locale]).marks) {
      if (mark.d) add('path', 'plate-line', { d: mark.d });
      for (const { x, y, width, height } of mark.rects ?? []) add('rect', 'plate-bar', { x, y, width, height });
      if (!mark.d) for (const [cx, cy] of mark.dots ?? []) add('circle', 'plate-dot', { cx, cy, r: 2 });
    }
    marks.before(ghost);
  }
  const clear = () => { ghost.remove(); delete node.dataset.print; };
  ghost.addEventListener('transitionend', clear, { once: true });
  const timer = setTimeout(clear, 4000);
  return () => { clearTimeout(timer); clear(); };
}
