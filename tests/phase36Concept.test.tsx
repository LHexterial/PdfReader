// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';
import { BlockList } from '../src/components/notebook/BlockList';
import { textBlock } from '../src/core/notebook/model';
import { failedPlates, requestCorrection } from '../src/core/assistant/correction';
import { flowLayout } from '../src/core/plates/flow';
import { readPlate, summarise } from '../src/core/plates/schema';
import { bindCites } from '../src/core/sheet/cites';

const sources = [{ page: 4, text: 'The two groups took breaks.' }, { page: 7, text: 'Breaks improved recall.' }];
const link = { from: 'a', to: 'b', label: 'raises' };
const map = { v: 1, type: 'concept', title: 'Recall', origin: 'paper', cites: ['s1'],
  nodes: [{ id: 'a', label: 'Rest', cites: ['s1'] }, { id: 'b', label: 'Memory', main: true }, { id: 'c', label: 'Confidence' }],
  edges: [{ ...link, cites: ['s2', 's2', 's8'], dashed: true }, { from: 'b', to: 'c', label: 'supports', dashed: false }] };
const fence = (raw: unknown) => '```plate\n' + JSON.stringify(raw) + '\n```';
const parse = (raw: unknown, refs: readonly { page: number }[] = sources) => {
  const { plate } = readPlate(JSON.stringify(raw), refs);
  if (plate?.type !== 'concept') throw Error('Expected map');
  return plate;
};

beforeEach(() => { vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('derives solidity from edge-local supplied citations only, including after source removal', () => {
  const data = parse(map);
  expect(data.cites).toEqual([0, 1]);
  expect(data.edges.map(e => [e.dashed, e.cites])).toEqual([[false, [1]], [true, []]]);
  expect(flowLayout(data, 440).edges.map(e => e.dashed)).toEqual([false, true]);
  expect(parse(map, sources.slice(0, 1)).edges.every(e => e.dashed)).toBe(true);
  expect(parse(map, []).origin).toBe('illustration');
  expect(summarise(data)).toContain('concept map');
  const page = { ...map, edges: [{ ...link, cites: ['p. 4'] }] };
  expect(parse(page).edges[0].dashed).toBe(false);
  expect(parse(page, [{ page: 4 }, { page: 4 }]).edges[0].dashed).toBe(true);
  expect(parse({ ...map, edges: [{ ...link, cites: ['s0', 's99', 'p. 8'] }] }).edges[0].dashed).toBe(true);
  expect(readPlate(JSON.stringify({ ...map, edges: [{ ...link, to: 'unknown' }] })).problems).toBeDefined();
});

it('opens the exact edge passage, shows incident links and quotes, and clears stale evidence', async () => {
  const open = vi.fn();
  const show = (refs: typeof sources) => <SourceCiteContext value={{ sources: refs, open }}>
    <StudyResponse content={fence(map)} />
  </SourceCiteContext>;
  const { container, rerender } = render(show(sources));
  const node = await screen.findByRole('button', { name: 'Memory' });
  expect(screen.getByText('Solid: stated in the paper. Dashed: inferred.')).toBeVisible();
  const edges = container.querySelectorAll('.plate-edge');
  fireEvent.click(edges[0]);
  fireEvent.click(edges[1]);
  expect(open.mock.calls).toEqual([[1]]);
  expect(edges[1]).toHaveAttribute('data-dashed');
  fireEvent.keyDown(node, { key: 'Enter' });
  expect(node).toHaveAttribute('aria-expanded', 'true');
  const panel = within(screen.getByRole('region', { name: 'Memory' }));
  expect(panel.getAllByRole('listitem')).toHaveLength(2);
  expect(panel.getByText(/Inferred/)).toBeVisible();
  expect(panel.getByText(sources[1].text)).toBeVisible();
  fireEvent.click(within(panel.getAllByRole('listitem')[0]).getByRole('button', { name: 'p. 7' }));
  expect(open).toHaveBeenCalledTimes(2);
  rerender(show([sources[0], { page: 7, text: 'A different passage.' }]));
  expect(panel.getByText('A different passage.')).toBeVisible();
  rerender(show([sources[0]]));
  expect(container.querySelectorAll('.plate-edge[data-dashed]')).toHaveLength(2);
  expect(screen.queryByText('A different passage.')).toBeNull();
  fireEvent.keyDown(node, { key: 'Escape' });
  expect(screen.queryByRole('region', { name: 'Memory' })).toBeNull();
});

it('keeps separate node and link passages on the same page after notebook rebinding', async () => {
  const anchors = sources.map(s => ({ documentId: 'doc', name: 'Study', page: 4, quote: s.text }));
  const bound = bindCites(fence(map), anchors);
  const onJump = vi.fn();
  const block = { ...textBlock(bound.text), kind: 'answer' as const, anchors: bound.anchors };
  const { container } = render(<BlockList items={[block]} onJump={onJump}
    onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Rest' }));
  const panel = within(screen.getByRole('region', { name: 'Rest' }));
  expect(panel.getByText(sources[0].text)).toBeVisible();
  expect(panel.getByText(sources[1].text)).toBeVisible();
  fireEvent.click(container.querySelector('.plate-link-hit')!);
  expect(onJump).toHaveBeenCalledWith(anchors[1]);
});

it('does not let a correction invent evidence for a dashed edge', async () => {
  const failed = failedPlates(fence({ ...map, title: '' }), sources);
  const fix = { ...map, edges: [map.edges[0], { ...map.edges[1], cites: ['s2'] }] };
  expect(await requestCorrection(async () => fence(fix), failed, sources, new AbortController().signal)).toEqual([undefined]);
});
