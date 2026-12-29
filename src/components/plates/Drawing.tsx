import { memo, type CSSProperties } from 'react';
import type { Scene } from '../../core/plates/geometry';
import { barFill, HATCHES, POINTS, TILE } from '../../core/plates/marks';
import { useLinked } from './host';

const order = (n: number) => ({ '--n': n } as CSSProperties);
type Props = { scene: Scene; id: string };
export const Key = memo(function Key({ scene, id }: Props) {
  const linked = useLinked();
  if (scene.marks.length < 2) return null;
  return <ul className="plate-key">{scene.marks.map(m => <li key={m.id} data-main={m.main || undefined}
    data-part={linked(m.id) ? m.id : undefined} data-linked={linked(m.id) ? '' : undefined}>
    <svg aria-hidden="true" viewBox="0 0 24 12">
      {m.kind === 'bars' ? <rect className="plate-bar" data-i={m.i} data-main={m.main || undefined}
        style={{ fill: barFill(m.i, id) }} x="2" y="1" width="20" height="10" />
        : m.kind === 'points' ? <path className="plate-dot" data-main={m.main || undefined} transform="translate(12 6)" d={POINTS[m.i]} />
        : <path className="plate-line" data-i={m.guess ? undefined : m.i} data-guess={m.guess} data-main={m.main || undefined} d="M1 6H23" />}
    </svg>{linked(m.id) ? <button type="button" className="plate-word">{m.label}</button> : m.label}
  </li>)}</ul>;
});

export const Drawing = memo(function Drawing({ scene, id }: Props) {
  const linked = useLinked();
  const { box, base, across, width, height, marks, labels } = scene;
  return <svg className="plate-art" aria-hidden="true" viewBox={`0 0 ${width} ${height}`} height={height} data-across={across || undefined}>
    <defs>
      {marks.map(m => m.kind === 'bars' && HATCHES[m.i] && <pattern key={m.id} id={id + 'h' + m.i}
        width={TILE} height={TILE} patternUnits="userSpaceOnUse">
        <path className="plate-hatch" data-main={m.main || undefined} data-dot={m.i === 3 || undefined} d={HATCHES[m.i]!} />
      </pattern>)}
      <clipPath id={id + 'c'}><path d={`M${box.l - 4} ${box.t - 4}H${box.r + 4}V${box.b + 4}H${box.l - 4}Z`} /></clipPath>
    </defs>
    <rect className="plate-guide-band" />
    {scene.grid.map((y, i) => <path key={i} className="plate-grid" d={`M${box.l} ${y}H${box.r}`} />)}
    {scene.yTicks.map((t, i) => <text key={i} x={box.l - 8} y={t.y + 4} textAnchor="end">{t.text}</text>)}
    {scene.xTicks.map(t => (t.lines ?? [t.text]).map((line, i) =>
      <text key={i} x={t.x} y={(across ? t.y! : box.b + 18) + i * 16} textAnchor={t.anchor}>{line}</text>))}
    {labels.y && <text x="0" y="11">{labels.y}</text>}
    {labels.x && <text x={(box.l + box.r) / 2} y={height - 4} textAnchor="middle">{labels.x}</text>}
    <g clipPath={across ? undefined : `url(#${id}c)`}>
      {marks.map(m => m.guess && <g key={m.id} data-part={m.id}><path className="plate-line" data-guess d={m.d} /></g>)}
      <g className="plate-marks">
      {marks.filter(m => !m.guess).sort((a, b) => Number(a.main) - Number(b.main)).map(m => <g key={m.id} data-part={m.id} data-linked={linked(m.id) ? '' : undefined} data-answer={m.answer}>
        {m.fill && <path className="plate-area" data-main={m.main || undefined} style={order(m.i)} d={m.fill} />}
        {m.d !== undefined && <path className="plate-line" data-i={m.i} data-main={m.main || undefined} style={order(m.i)} d={m.d} />}
        {m.rects?.map(({ main, x, y, width, height }, k) => <rect key={k} className="plate-bar" data-i={m.i}
          data-main={main || undefined} data-down={(across ? x + width <= base + .2 : y >= base - .2) || undefined}
          style={{ ...order(k), fill: barFill(m.i, id) }} x={x} y={y} width={width} height={height} />)}
        {m.dots?.map(([x, y], k) => <path key={k} className="plate-dot" data-main={m.main || undefined}
          data-on-line={m.kind !== 'points' || undefined} style={order(k)} transform={`translate(${x} ${y})`} d={POINTS[m.kind === 'points' ? m.i : 0]} />)}
        {linked(m.id) && m.d !== undefined && <path className="plate-link-hit" d={m.d} />}
      </g>)}
    </g></g>
    <path className="plate-axis" d={scene.axis} />
    {scene.notes.map((note, i) => <text key={i} className="plate-note-text" data-quiet={note.quiet || undefined}
      x={note.x} y={note.y} textAnchor={note.anchor}>{note.text}</text>)}
    <path className="plate-guide" />
    {marks.map(m => <circle key={m.id} className="plate-at" r="4" />)}
  </svg>;
});
