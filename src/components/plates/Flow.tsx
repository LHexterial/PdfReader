import { useMemo, type CSSProperties } from 'react';
import { flowLayout } from '../../core/plates/flow';
import type { FlowPlate } from '../../core/plates/schema';
import './flow.css';

const stagger = (i: number) => ({ '--n': Math.min(i, 8) }) as CSSProperties;
export default function Flow({ plate, width, sources, open }: {
  plate: FlowPlate; width: number; sources?: readonly { page: number }[]; open?: (i: number) => void;
}) {
  const right = plate.direction === 'right' && width >= 520;
  const scene = useMemo(() => flowLayout(plate, right ? 520 : 0), [plate, right]);
  return <div className="plate-flow scroll-area">
    <svg width={scene.width} height={scene.height} role="group" aria-label={plate.title} textAnchor="middle">
      {scene.edges.map((edge, i) => <g key={i} style={stagger(i)}>
        <path className="plate-edge" data-dashed={edge.dashed || undefined} d={edge.path} />
        <path className="plate-arrow" transform={`translate(${edge.tip.x} ${edge.tip.y}) rotate(${edge.angle * 180 / Math.PI})`} d="M0 0L-8 -4V4Z" />
        {edge.lines.map((s, j) => <text key={j} className="plate-edge-label" x={edge.x} y={edge.y + 4 + (j - (edge.lines.length - 1) / 2) * 18}>{s}</text>)}
      </g>)}
      {scene.nodes.map((node, i) => {
        const index = node.cites[0], page = sources?.[index]?.page;
        const jump = page && open ? () => open(index) : undefined;
        return <g className="plate-node" key={node.id} data-part={node.id} style={stagger(i)}
          transform={`translate(${node.x} ${node.y})`} data-main={node.main || undefined}
          role={jump ? 'button' : undefined} tabIndex={jump ? 0 : undefined} aria-label={jump ? node.label + ', p. ' + page : undefined}
          onClick={jump} onKeyDown={jump && (e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jump(); }
          })}>
          <path d={node.path} />
          {node.lines.map((s, j) => <text key={j} y={4.5 + (j - (node.lines.length - 1) / 2) * 18}>{s}</text>)}
        </g>;
      })}
    </svg>
  </div>;
}
