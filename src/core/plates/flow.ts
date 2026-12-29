import { graphlib, layout } from '@dagrejs/dagre';
import { measure } from './geometry';
import type { GraphPlate } from './schema';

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

function shape({ width, height }: Box, kind: GraphPlate['nodes'][number]['kind']) {
  const a = width / 2, b = height / 2;
  if (kind === 'decision') return `M${-a} 0L0 ${-b}L${a} 0L0 ${b}Z`;
  const r = kind === 'end' ? Math.min(a, b) : 4;
  const arc = `A${r} ${r} 0 0 1 `;
  return `M${r - a} ${-b}H${a - r}${arc}${a} ${r - b}V${b - r}${arc}${a - r} ${b}H${r - a}${arc}${-a} ${b - r}V${r - b}${arc}${r - a} ${-b}Z`;
}

export type FlowScene = ReturnType<typeof flowLayout>;
type RankDir = 'TB' | 'LR' | 'RL' | 'BT';

/** Component-grouped topological order and arrow-following stagger depth (at most 8). */
function flowOrder(plate: GraphPlate) {
  const out = new Map<string, string[]>();
  const inCount = new Map<string, number>();
  for (const n of plate.nodes) { out.set(n.id, []); inCount.set(n.id, 0); }
  for (const e of plate.edges) {
    if (e.from === e.to) continue;
    out.get(e.from)!.push(e.to);
    inCount.set(e.to, inCount.get(e.to)! + 1);
  }
  const depth = new Map<string, number>();
  const seen = new Set<string>();
  const order: string[] = [];
  function drain(start: string) {
    const ready = [start];
    depth.set(start, depth.get(start) ?? 0);
    for (let i = 0; i < ready.length; i++) {
      const id = ready[i];
      if (seen.has(id)) continue;
      seen.add(id);
      order.push(id);
      const nextDepth = (depth.get(id) ?? 0) + 1;
      for (const to of out.get(id)!) {
        // A back edge cannot delay a node that was already placed.
        if (seen.has(to)) continue;
        depth.set(to, Math.max(depth.get(to) ?? 0, nextDepth));
        const left = inCount.get(to)! - 1;
        inCount.set(to, left);
        if (left === 0) ready.push(to);
      }
    }
  }
  for (const n of plate.nodes) if (!seen.has(n.id) && inCount.get(n.id) === 0) drain(n.id);
  for (const n of plate.nodes) if (!seen.has(n.id)) drain(n.id);
  return { order, step: new Map(order.map(id => [id, Math.min(depth.get(id) ?? 0, 8)])) };
}

export function flowLayout(plate: GraphPlate, width: number) {
  const right = plate.direction === 'right' && width >= 520;
  const graph = new graphlib.Graph({ multigraph: true });
  const rankdir: RankDir = plate.direction === 'up' ? 'BT' : plate.direction === 'left' ? 'RL' : right ? 'LR' : 'TB';
  graph.setGraph({ rankdir, nodesep: 24, ranksep: 36, edgesep: 16, marginx: 6, marginy: 6 });
  const keys = new Map(plate.nodes.map((n, i) => [n.id, 'n' + i]));
  const key = (id: string) => keys.get(id)!;
  const { order, step } = flowOrder(plate);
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
    return { ...node, ...box, lines: labels[i], path: shape(box, node.kind), step: step.get(node.id) ?? 0 };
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
    return { ...edge, path, x, y, lines: captions[i], tip: b, angle: Math.atan2(b.y - a.y, b.x - a.x), step: step.get(edge.from) ?? 0 };
  });
  const size = graph.graph() as { width: number; height: number };
  return { nodes, edges, order, rankdir, width: Math.ceil(size.width), height: Math.ceil(size.height), right };
}

const arrowVector: Record<string, [number, number]> = {
  ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0],
};
const flowVector: Record<RankDir, [number, number]> = {
  TB: [0, 1], LR: [1, 0], RL: [-1, 0], BT: [0, -1],
};

/** Follow arrows with the keyboard so every node in the diagram is reachable without a pointer. */
export function nextFlowNode(scene: FlowScene, plate: GraphPlate, currentId: string, key: string): string | undefined {
  if (!scene.order.length) return;
  if (key === 'Home') return scene.order[0];
  if (key === 'End') return scene.order.at(-1);
  // A linear alternative to graphical navigation, including disconnected nodes.
  if (key === 'PageDown') return scene.order[scene.order.indexOf(currentId) + 1];
  if (key === 'PageUp') return scene.order[scene.order.indexOf(currentId) - 1];
  if (!Object.hasOwn(arrowVector, key)) return;
  const dir = arrowVector[key];
  const byId = new Map(scene.nodes.map(n => [n.id, n]));
  const cur = byId.get(currentId);
  if (!cur) return scene.order[0];
  const rank = new Map(scene.order.map((id, i) => [id, i]));
  const [dx, dy] = dir, [fx, fy] = flowVector[scene.rankdir];
  const align = dx * fx + dy * fy;
  const proj = (n: Box) => (n.x - cur.x) * dx + (n.y - cur.y) * dy;
  const perp = (n: Box) => Math.abs((n.x - cur.x) * dy - (n.y - cur.y) * dx);
  const unique = (ids: string[]) => [...new Set(ids)].filter(id => id !== cur.id && byId.has(id)).map(id => byId.get(id)!);
  const bestDirectional = (list: typeof scene.nodes) => {
    let best: (typeof scene.nodes)[number] | undefined, bestScore = Infinity;
    for (const n of list) {
      const p = proj(n);
      if (p <= 1) continue;
      const score = perp(n) * 2 + p;
      if (score < bestScore) { bestScore = score; best = n; }
    }
    return best?.id;
  };
  const outgoing = unique(plate.edges.filter(e => e.from === cur.id).map(e => e.to));
  const incoming = unique(plate.edges.filter(e => e.to === cur.id).map(e => e.from));
  const at = rank.get(cur.id) ?? 0;

  if (align === 1) {
    const forward = outgoing.filter(n => proj(n) > 1).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    if (forward.length) return forward[0].id;
    return scene.order[at + 1];
  }
  if (align === -1) {
    const back = incoming.filter(n => proj(n) > 1).sort((a, b) => (rank.get(b.id) ?? 0) - (rank.get(a.id) ?? 0));
    if (back.length) return back[0].id;
    return scene.order[at - 1];
  }
  // Cross-axis: switch between sibling branches first, then follow angled arrows, then any node in that direction.
  const parents = new Set(incoming.map(n => n.id));
  const children = new Set(outgoing.map(n => n.id));
  const siblings = unique(plate.edges.flatMap(e =>
    (parents.has(e.from) ? [e.to] : []).concat(children.has(e.to) ? [e.from] : [])));
  const sameBand = scene.nodes.filter(n => n.id !== cur.id && perp(n) < Math.max(cur.width, cur.height));
  return bestDirectional(siblings)
    ?? bestDirectional(sameBand)
    ?? bestDirectional(outgoing)
    ?? bestDirectional(incoming)
    ?? bestDirectional(scene.nodes);
}
