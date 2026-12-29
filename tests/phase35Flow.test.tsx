// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { flowLayout } from '../src/core/plates/flow';
import { readPlate, type FlowPlate } from '../src/core/plates/schema';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';

const sources = [{ page: 4 }, { page: 8 }];
const basic = { v: 1, type: 'flow', title: 'Pilot', direction: 'right', origin: 'paper',
  nodes: [{ id: 'a', label: 'Begin', cites: ['s9'] }, { id: 'b', label: 'Ready?', kind: 'decision', cites: ['s2'], main: true },
    { id: 'c', label: 'Finish', kind: 'end', main: true }],
  edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: 'Yes' }, { from: 'b', to: 'a', label: 'No', dashed: true }] };
function flow(changes = {}) {
  const result = readPlate(JSON.stringify({ ...basic, ...changes }), sources);
  if (result.plate?.type !== 'flow') throw Error(JSON.stringify(result));
  return result.plate;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('switches direction at 520px and ends the arrow on the diamond', () => {
  const p = flow();
  expect(flowLayout(p, 519).right).toBe(false);
  const s = flowLayout(p, 520);
  expect(s.right).toBe(true);
  const b = s.nodes[1], { tip } = s.edges[0];
  expect(2 * (Math.abs(tip.x - b.x) / b.width + Math.abs(tip.y - b.y) / b.height)).toBeCloseTo(1);
  expect(s.nodes.filter(n => n.main)).toHaveLength(1);
  expect(s.edges[2].dashed).toBe(true);
  expect(p.cites).toEqual([1]);
  expect(p.nodes[0].cites).toEqual([]);
});

it('handles one node, self loops, disconnected nodes, parallel edges and long CJK labels', () => {
  const label = '逐项检查数据是否满足要求'.repeat(12);
  const nodes = [{ id: 'constructor', label }];
  const p = flow({ nodes, edges: [] });
  expect(flowLayout(p, 420).nodes[0].lines.join('')).toBe(label);
  const question = '是否已知离散程度？';
  const decision = flow({ nodes: [{ id: 'd', kind: 'decision', label: question }], edges: [] });
  expect(flowLayout(decision, 420).nodes[0].lines).toEqual([question]);
  const loop = { from: 'constructor', to: 'constructor', label: '重试' };
  const scene = flowLayout(flow({ nodes: [...nodes, ...basic.nodes], edges: [loop, loop] }), 420);
  expect(scene.nodes).toHaveLength(4);
  expect(new Set(scene.edges.map(e => e.path)).size).toBe(2);
  expect(JSON.stringify(scene)).not.toMatch(/NaN|Infinity/);
});

const nodes = Array.from({ length: 40 }, (_, i) => ({ id: 'n' + i, label: 'Step ' + i }));
const edges = Array.from({ length: 60 }, (_, i) => ({ from: 'n' + (i % 39), to: 'n' + (i % 39 + (i < 39 ? 1 : 4)) }));
it('lays out the full 40 nodes and 60 edges', () => {
  const p: FlowPlate = flow({ nodes, edges });
  const scene = flowLayout(p, 420);
  expect(scene.nodes).toHaveLength(40);
  expect(scene.edges).toHaveLength(60);
  expect(scene.edges.every(e => Number.isFinite(e.angle) && !/NaN|Infinity/.test(e.path))).toBe(true);
});
it.each([{ nodes: [...nodes, ...basic.nodes] }, { nodes, edges: [...edges, edges[0]] },
  { nodes: [basic.nodes[0], basic.nodes[0]], edges: [] }, { edges: [{ from: 'a', to: 'missing' }] },
  { nodes: [{ id: 'a', label: 'Start', kind: 'unknown' }], edges: [] }])('rejects invalid graphs %#', input => {
  expect(readPlate(JSON.stringify({ ...basic, ...input })).problems).toBeDefined();
});

it('draws all edges in the answer and opens only a supplied node source', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const open = vi.fn();
  const { container } = render(<SourceCiteContext value={{ sources, open }}>
    <StudyResponse content={'```plate\n' + JSON.stringify(basic) + '\n```'} />
  </SourceCiteContext>);
  const step = await screen.findByRole('button', { name: 'Ready?, p. 8' });
  expect(container.querySelectorAll('.plate-edge')).toHaveLength(3);
  expect(container.querySelectorAll('.plate-node[role=button]')).toHaveLength(1);
  fireEvent.keyDown(step, { key: 'Enter' });
  fireEvent.click(step);
  expect(open.mock.calls).toEqual([[1], [1]]);
});
