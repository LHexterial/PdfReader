import { graphlib, layout } from '@dagrejs/dagre';
import { measure } from './geometry';
import type { FlowPlate } from './schema';

type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };

// Wrap by words where possible, and split unbroken labels without losing CJK text.
function lines(text: string, limit: number) {
  const result: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && measure(line + ' ' + word, 13) > limit) {
      result.push(line);
      line = '';
    }
    if (line) line += ' ';
    for (const ch of word) {
      if (measure(line + ch, 13) > limit && !/[。，、？！：；）”’,.?!:;)]/.test(ch)) {
        result.push(line);
        line = '';
      }
      line += ch;
    }
  }
  return [...result, line];
}

function shape({ width, height }: Box, kind: FlowPlate['nodes'][number]['kind']) {
  const a = width / 2, b = height / 2;
  if (kind === 'decision') return `M${-a} 0L0 ${-b}L${a} 0L0 ${b}Z`;
  const r = kind === 'end' ? Math.min(a, b) : 4;
  const arc = `A${r} ${r} 0 0 1 `;
  return `M${r - a} ${-b}H${a - r}${arc}${a} ${r - b}V${b - r}${arc}${a - r} ${b}H${r - a}${arc}${-a} ${b - r}V${r - b}${arc}${r - a} ${-b}Z`;
}

export function flowLayout(plate: FlowPlate, width: number) {
  const right = plate.direction === 'right' && width >= 520;
  const graph = new graphlib.Graph({ multigraph: true });
  const rankdir = plate.direction === 'up' ? 'BT' : plate.direction === 'left' ? 'RL' : right ? 'LR' : 'TB';
  graph.setGraph({ rankdir, nodesep: 24, ranksep: 36, edgesep: 16, marginx: 6, marginy: 6 });
  const keys = new Map(plate.nodes.map((n, i) => [n.id, 'n' + i]));
  const key = (id: string) => keys.get(id)!;
  const labels = plate.nodes.map(n => {
    const diamond = n.kind === 'decision';
    const rows = lines(n.label, diamond ? 112 : 136);
    const w = Math.max(...rows.map(s => measure(s, 13))), h = rows.length * 18;
    graph.setNode(key(n.id), { width: diamond ? 2 * w + 24 : Math.max(64, w + 28), height: diamond ? 2 * h + 16 : h + 16 });
    return rows;
  });
  const captions = plate.edges.map((edge, i) => {
    const rows = edge.label ? lines(edge.label, 140) : [];
    graph.setEdge(key(edge.from), key(edge.to), rows.length ? {
      width: Math.max(...rows.map(s => measure(s, 13))) + 10, height: 18 * rows.length, labelpos: 'c',
    } : {}, 'e' + i);
    return rows;
  });
  layout(graph);
  const nodes = plate.nodes.map((node, i) => {
    const box = graph.node(key(node.id)) as Box;
    return { ...node, ...box, lines: labels[i], path: shape(box, node.kind) };
  });
  const byId = new Map(nodes.map(n => [n.id, n]));
  function endpoint(id: string, toward: Point, fallback: Point) {
    const n = byId.get(id)!;
    if (n.kind !== 'decision') return fallback;
    const dx = toward.x - n.x, dy = toward.y - n.y;
    const k = Math.abs(dx) * 2 / n.width + Math.abs(dy) * 2 / n.height;
    return k ? { x: n.x + dx / k, y: n.y + dy / k } : fallback;
  }
  const edges = plate.edges.map((edge, i) => {
    const { points: p, x, y } = graph.edge(key(edge.from), key(edge.to), 'e' + i) as Point & { points: Point[] };
    p[0] = endpoint(edge.from, p[1], p[0]);
    const a = p.at(-2)!, b = endpoint(edge.to, a, p.at(-1)!);
    p[p.length - 1] = b;
    let path = `M${p[0].x} ${p[0].y}`;
    for (let j = 1; j < p.length - 1; j++) {
      const q = p[j], next = p[j + 1];
      path += `Q${q.x} ${q.y} ` + (j === p.length - 2 ? `${b.x} ${b.y}` : `${(q.x + next.x) / 2} ${(q.y + next.y) / 2}`);
    }
    if (p.length === 2) path += `L${b.x} ${b.y}`;
    return { ...edge, path, x, y, lines: captions[i], tip: b, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  });
  const size = graph.graph() as { width: number; height: number };
  return { nodes, edges, width: Math.ceil(size.width), height: Math.ceil(size.height), right };
}
