import type { CSSProperties } from 'react';
import { useI18n } from '../../i18n';
import type { ConnectionSide } from '../../store/connectionsView';
import type { RelatedPaper } from './relatedPapers';

/** Papers drawn on each side; the rest are a number. */
export const THREAD_CAP = 6;
// On half pixels, so that a level line is one pixel wide.
const MIDDLE = 48.5;

/** Where the papers of one side stand, top to bottom: a shallow arc around the paper in the centre. */
export function threadPlaces(count: number) {
  const n = Math.min(count, THREAD_CAP);
  const spread = Math.min(66, (n - 1) * 30);
  return Array.from({ length: n }, (_, i) => {
    const t = n > 1 ? i / (n - 1) * 2 - 1 : 0;   // −1 at the top, 1 at the bottom
    return { y: Math.round(MIDDLE + t * spread / 2) - .5, out: Math.round(112 - 10 * t * t) };
  });
}

type Props = Record<ConnectionSide, readonly RelatedPaper[]> & {
  side: ConnectionSide; onSide(side: ConnectionSide): void;
  /** The paper whose row has the pointer or the focus. */
  active?: string;
};

/**
 * Plan W3 · this paper in the middle, the papers that cite it on the left and the papers it cites on the right. Every
 * arrow runs from the paper that cites to the one it cites. Drawn once, when the float opens. The lists say the same.
 */
export function ConnectionThread({ side, onSide, active, ...papers }: Props) {
  const { t } = useI18n();
  const half = (which: ConnectionSide) => {
    const items = papers[which];
    const places = threadPlaces(items.length);
    const right = which === 'cites';
    const x = (out: number) => right ? 202 + out - 18 : 166 - out + 18;
    return <g key={which} className="half" data-side={which} data-on={side === which || undefined} onClick={() => onSide(which)}>
      <rect className="ground" x={right ? 202 : 0} y="0" width="166" height="96" />
      {places.map(({ y, out }, i) => {
        const { meta, connection } = items[i];
        const end = x(out);
        const style = { '--i': i } as CSSProperties;
        // From the centre outwards, so that both sides draw away from this paper.
        const d = right ? `M202 ${MIDDLE}C240 ${MIDDLE} 250 ${y} ${end - 3} ${y}` : `M159 ${MIDDLE}C128 ${MIDDLE} 118 ${y} ${end} ${y}`;
        return <g key={meta.id} data-active={active === meta.id || undefined} style={style}>
          <path className="curve" pathLength="1" d={d} />
          {right && <path className="dot tip" d={`M${end - 6} ${y - 2.5}l3 2.5-3 2.5`} />}
          <rect className="dot" data-confidence={connection.confidence} x={right ? end + .5 : end - 7.5} y={y - 4.5} width="7" height="9" rx="1" />
        </g>;
      })}
      {!right && !!places.length && <path className="dot tip" d={`M160 ${MIDDLE - 3}l3.5 3-3.5 3`} />}
      {items.length > THREAD_CAP && <text className="more" x={right ? 322 : 46} y={MIDDLE + 4.5} textAnchor={right ? 'start' : 'end'}>
        {t('links.more', { count: items.length - THREAD_CAP })}</text>}
    </g>;
  };
  return <svg className="thread" viewBox="0 0 368 96" aria-hidden="true" data-drawing="">
    {half('citedBy')}{half('cites')}
    <g className="here">
      <rect x="166" y="27" width="36" height="44" rx="2" />
      <path className="lines" d="M173 39h22M173 47h18M173 55h20" />
      <path className="edge" d="M166 27h36" />
    </g>
  </svg>;
}
