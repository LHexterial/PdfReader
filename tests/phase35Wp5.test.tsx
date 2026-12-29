// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { flowRevisions } from '../src/components/plates/host';
import { BlockList } from '../src/components/notebook/BlockList';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';
import { flowLayout, nextFlowNode } from '../src/core/plates/flow';
import { plateExamples } from '../src/core/plates/instructions';
import { readPlate, type FlowPlate } from '../src/core/plates/schema';
import { sheetSession } from '../src/store/sheetSession';
import { visible } from '../src/core/notebook/model';
import { setMotionPreference } from '../src/utils/motion';

const sources = [{ page: 6 }, { page: 7 }];
const fence = (value: unknown) => '```plate\n' + JSON.stringify(value) + '\n```';

const pilotFlow = {
  v: 1, type: 'flow', title: 'Choosing a sample size', origin: 'paper', cites: ['s1', 's2'],
  nodes: [
    { id: 'a', label: 'State the smallest effect', cites: ['s1'] },
    { id: 'b', label: 'Is the spread known?', kind: 'decision', cites: ['s1'] },
    { id: 'c', label: 'Run a small pilot', cites: ['s2'] },
    { id: 'd', label: 'Solve for n', main: true, cites: ['s2'] },
    { id: 'e', label: 'Collect data', kind: 'end' },
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c', label: 'no' },
    { from: 'c', to: 'd' },
    { from: 'b', to: 'd', label: 'yes', dashed: true },
    { from: 'd', to: 'e' },
  ],
};

const pilotWithStep = {
  ...pilotFlow,
  nodes: [
    ...pilotFlow.nodes.slice(0, 3),
    { id: 'p', label: 'Check pilot spread', cites: ['s2'] },
    ...pilotFlow.nodes.slice(3),
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c', label: 'no' },
    { from: 'c', to: 'p' },
    { from: 'p', to: 'd' },
    { from: 'b', to: 'd', label: 'yes', dashed: true },
    { from: 'd', to: 'e' },
  ],
};

function parseFlow(raw: unknown): FlowPlate {
  const result = readPlate(JSON.stringify(raw), sources);
  if (result.plate?.type !== 'flow') throw Error(JSON.stringify(result));
  return result.plate;
}

afterEach(() => {
  cleanup();
  setMotionPreference('system');
  delete document.documentElement.dataset.motion;
  vi.restoreAllMocks();
});

it('orders nodes along the arrows and clamps entrance staggers to eight', () => {
  const shuffled = parseFlow({
    ...pilotFlow,
    nodes: [...pilotFlow.nodes].reverse(),
    edges: [...pilotFlow.edges].reverse(),
  });
  const scene = flowLayout(shuffled, 420);
  expect(scene.order).toEqual(['a', 'b', 'c', 'd', 'e']);
  expect(scene.nodes.map(n => [n.id, n.step])).toEqual([
    ['e', 4], ['d', 3], ['c', 2], ['b', 1], ['a', 0],
  ]);

  const chain = parseFlow({
    v: 1, type: 'flow', title: 'Long chain',
    nodes: Array.from({ length: 12 }, (_, i) => ({ id: 'n' + i, label: 'Step ' + i })),
    edges: Array.from({ length: 11 }, (_, i) => ({ from: 'n' + i, to: 'n' + (i + 1) })),
  });
  const longScene = flowLayout(chain, 420);
  expect(longScene.nodes.at(-1)?.step).toBe(8);
  expect(Math.max(...longScene.edges.map(e => e.step))).toBe(8);
});

it('follows arrows by keyboard across branches, loops and disconnected components', () => {
  const loopPlate = parseFlow({
    v: 1, type: 'flow', title: 'Loop', direction: 'right',
    nodes: [{ id: 'a', label: 'Start' }, { id: 'b', label: 'Check', kind: 'decision' }, { id: 'c', label: 'Done', kind: 'end' }],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: 'Yes' }, { from: 'b', to: 'a', label: 'Retry', dashed: true }],
  });
  const lr = flowLayout(loopPlate, 600);
  expect(lr.rankdir).toBe('LR');
  expect(lr.nodes.map(n => n.step)).toEqual([0, 1, 2]);
  expect(nextFlowNode(lr, loopPlate, 'a', 'ArrowRight')).toBe('b');
  expect(nextFlowNode(lr, loopPlate, 'b', 'ArrowRight')).toBe('c');
  expect(nextFlowNode(lr, loopPlate, 'b', 'ArrowLeft')).toBe('a');
  expect(nextFlowNode(lr, loopPlate, 'c', 'ArrowLeft')).toBe('b');
  expect(nextFlowNode(lr, loopPlate, 'c', 'Home')).toBe('a');
  expect(nextFlowNode(lr, loopPlate, 'a', 'End')).toBe('c');

  const branchPlate = parseFlow({
    v: 1, type: 'flow', title: 'Branches',
    nodes: [
      { id: 'root', label: 'Root', kind: 'decision' },
      { id: 'left', label: 'Left branch' },
      { id: 'right', label: 'Right branch' },
      { id: 'iso1', label: 'Second group' },
      { id: 'iso2', label: 'Second end', kind: 'end' },
    ],
    edges: [
      { from: 'root', to: 'left' },
      { from: 'root', to: 'right' },
      { from: 'iso1', to: 'iso2' },
    ],
  });
  const tb = flowLayout(branchPlate, 420);
  const leftNode = tb.nodes.find(n => n.id === 'left')!;
  const rightNode = tb.nodes.find(n => n.id === 'right')!;
  const [west, east] = leftNode.x < rightNode.x ? ['left', 'right'] : ['right', 'left'];
  expect(nextFlowNode(tb, branchPlate, west, 'ArrowRight')).toBe(east);
  expect(nextFlowNode(tb, branchPlate, east, 'ArrowLeft')).toBe(west);
  const visited = [tb.order[0]];
  for (let i = 0; i < 10; i++) {
    const next = nextFlowNode(tb, branchPlate, visited.at(-1)!, 'ArrowDown');
    if (!next) break;
    visited.push(next);
  }
  expect(visited).toEqual(['root', 'left', 'right', 'iso1', 'iso2']);
  for (const [i, id] of tb.order.entries()) {
    expect(nextFlowNode(tb, branchPlate, id, 'PageDown')).toBe(tb.order[i + 1]);
    expect(nextFlowNode(tb, branchPlate, id, 'PageUp')).toBe(tb.order[i - 1]);
  }
});

it.each([['left', 'ArrowLeft', 'ArrowRight'], ['up', 'ArrowUp', 'ArrowDown']])(
  'respects reversed %s layouts', (direction, forward, backward) => {
    const plate = parseFlow({ ...pilotFlow, direction });
    const scene = flowLayout(plate, 600);
    expect(nextFlowNode(scene, plate, 'a', forward)).toBe('b');
    expect(nextFlowNode(scene, plate, 'b', backward)).toBe('a');
  });

it('supports roving tabindex, arrow keys, Enter activation and an accessible outline in both languages', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const open = vi.fn();
  const { container } = render(<SourceCiteContext value={{ sources, open }}>
    <StudyResponse content={fence(pilotFlow)} />
  </SourceCiteContext>);

  const first = await screen.findByRole('button', { name: 'State the smallest effect, p. 6' });
  const nodes = Array.from(container.querySelectorAll<SVGGElement>('.plate-node'));
  expect(nodes).toHaveLength(5);
  expect(nodes.filter(n => n.getAttribute('tabindex') === '0')).toEqual([first]);
  expect(nodes.filter(n => n.getAttribute('tabindex') === '-1')).toHaveLength(4);

  // Follow arrows a -> b -> c -> d -> e and activate a cited node with Enter.
  first.focus();
  expect(fireEvent.keyDown(first, { key: 'ArrowDown', altKey: true, shiftKey: true })).toBe(true);
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  const decision = screen.getByRole('button', { name: 'Is the spread known?, p. 6' });
  expect(document.activeElement).toBe(decision);
  expect(decision.getAttribute('tabindex')).toBe('0');
  expect(first.getAttribute('tabindex')).toBe('-1');
  fireEvent.keyDown(decision, { key: 'ArrowDown' });
  const pilot = screen.getByRole('button', { name: 'Run a small pilot, p. 7' });
  expect(document.activeElement).toBe(pilot);
  fireEvent.keyDown(pilot, { key: 'Enter' });
  expect(open).toHaveBeenCalledWith(1);
  fireEvent.keyDown(pilot, { key: 'End' });
  const finish = screen.getByRole('group', { name: 'Collect data' });
  expect(document.activeElement).toBe(finish);
  fireEvent.keyDown(finish, { key: 'Enter' });
  expect(open).toHaveBeenCalledTimes(1);

  // Screen-reader outline always present in arrow order.
  const outline = container.querySelector('.plate-outline')!;
  expect(outline).toHaveTextContent('Outline of “Choosing a sample size”');
  const items = Array.from(outline.querySelectorAll('li'), li => li.textContent);
  expect(items).toEqual([
    'State the smallest effect (p. 6) → Is the spread known?',
    'Is the spread known? (decision, p. 6) → no: Run a small pilot; yes (dashed): Solve for n',
    'Run a small pilot (p. 7) → Solve for n',
    'Solve for n (p. 7) → Collect data',
    'Collect data (end)',
  ]);
  expect(document.getElementById(decision.getAttribute('aria-describedby')!)?.textContent).toBe(items[1]);

  cleanup();
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-CN');
  const zh = render(<SourceCiteContext value={{ sources, open }}>
    <StudyResponse content={fence(pilotFlow)} />
  </SourceCiteContext>);
  const zhOutline = await vi.waitFor(() => {
    const node = zh.container.querySelector('.plate-outline');
    if (!node) throw Error('waiting for outline');
    return node;
  });
  expect(zhOutline).toHaveTextContent('“Choosing a sample size”的大纲');
  expect(zhOutline.querySelectorAll('li')[1].textContent).toContain('判断');
  expect(zhOutline.querySelectorAll('li')[1].textContent).toContain('虚线');
  expect(zhOutline.querySelectorAll('li')[4].textContent).toContain('结束');
});

it('opens Larger for flowcharts and SVG illustrations, closes cleanly and restores focus', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
  const open = vi.fn();
  const lrFlow = { ...pilotFlow, direction: 'right' };
  const svgPlate = {
    v: 1, type: 'svg', title: 'Radius', caption: 'The radius joins centre to circle.',
    svg: "<svg viewBox='0 0 320 160'><circle cx='160' cy='80' r='64' fill='none' stroke='ink'/></svg>",
  };
  const { container } = render(<SourceCiteContext value={{ sources, open }}>
    <StudyResponse content={[fence(plateExamples.chart), fence(lrFlow), fence(svgPlate)].join('\n\n')} />
  </SourceCiteContext>);

  // Charts do not show Larger; flow and svg both do.
  const largerButtons = await screen.findAllByRole('button', { name: 'Larger' });
  expect(largerButtons).toHaveLength(2);

  // Open Larger on the LR flowchart, close via activating a cited node inside the dialog.
  const original = container.querySelector<HTMLElement>('.plate[data-type="flow"]')!;
  const registration = flowRevisions.get(original);
  expect(registration).toBeDefined();
  largerButtons[0].focus();
  fireEvent.click(largerButtons[0]);
  const flowDialog = screen.getByRole('dialog', { name: 'Choosing a sample size' });
  expect(flowDialog).toHaveAttribute('open');
  const dialogPilot = await within(flowDialog).findByRole('button', { name: 'Run a small pilot, p. 7' });
  expect(flowRevisions.get(original)).toBe(registration);
  const dialogSvg = flowDialog.querySelector('.plate-flow svg')!;
  const inlineSvg = original.querySelector('.plate-flow svg')!;
  expect(Number(dialogSvg.getAttribute('width'))).toBeGreaterThan(Number(inlineSvg.getAttribute('width')));
  fireEvent.keyDown(dialogPilot, { key: 'Enter' });
  expect(open).toHaveBeenCalledWith(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(largerButtons[0]);
  expect(flowRevisions.get(original)).toBe(registration);

  // Open Larger on the SVG illustration: expands maxWidth beyond the inline 366px cap and closes on Escape.
  largerButtons[1].focus();
  fireEvent.click(largerButtons[1]);
  const svgDialog = screen.getByRole('dialog', { name: 'Radius' });
  expect(within(svgDialog).getByRole('img')).toHaveAccessibleDescription(svgPlate.caption);
  const expandedFrame = svgDialog.querySelector('.plate-illustration > div') as HTMLElement;
  expect(expandedFrame.style.maxWidth).toBe('640px');
  const inlineFrame = container.querySelector('.plate .plate-illustration > div') as HTMLElement;
  expect(inlineFrame.style.maxWidth).toBe('366px');
  fireEvent.keyDown(svgDialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(largerButtons[1]);
});

it('moves kept nodes, fades added and removed nodes on revision, and stays still on undo or reduced motion', async () => {
  await import('../src/components/plates/PlateProof');
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
  const session = sheetSession('flow-revision');
  const items = () => visible(session.getSnapshot().sheet!);
  const begin = (messageId: string, only?: string) => session.begin({
    messageId, only, name: 'A.pdf', question: '', cutoff: 0, stop() {}, onStart() {},
  });
  const first = await begin('m1');
  first.write([{ op: 'add', text: fence(pilotFlow), done: true }], []);
  first.end('done');

  const rows = () => <BlockList items={items()} margin={false} onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={vi.fn()} />;
  const { container, rerender } = render(rows());
  expect(await screen.findByRole('group', { name: 'Collect data' })).toBeTruthy();
  // Let BlockList's lazy Revision boundary clear React 19's 300ms first-reveal Suspense throttle.
  await act(async () => { await new Promise(r => setTimeout(r, 350)); });

  // "Add a step after the pilot": keeps a, b, c, d, e in order, moves d and e, fades in p.
  const block = items()[0];
  const rev1 = await begin('m2', block.id);
  rev1.write([{ op: 'replace', id: 'b1', text: fence(pilotWithStep), done: true }], []);
  rev1.end('done');
  rerender(rows());

  await vi.waitFor(() => expect(container.querySelector('.plate[data-revised]')).toBeTruthy());
  const outlineLabels = Array.from(container.querySelectorAll('.plate-outline li'), li => li.textContent?.split(' (')[0].split(' →')[0]);
  expect(outlineLabels).toEqual([
    'State the smallest effect',
    'Is the spread known?',
    'Run a small pilot',
    'Check pilot spread',
    'Solve for n',
    'Collect data',
  ]);
  const added = container.querySelector<SVGGElement>('.plate-node[data-part="p"]')!;
  expect(added).toHaveAttribute('data-added');
  const movedEnd = container.querySelector<SVGGElement>('.plate-node[data-part="e"]')!;
  expect(movedEnd).toHaveAttribute('data-moved');
  expect(parseFloat(movedEnd.style.getPropertyValue('--dy'))).not.toBe(0);

  // Removing a node fades out the removed node as an inert ghost.
  const rev2 = await begin('m3', block.id);
  rev2.write([{ op: 'replace', id: 'b1', text: fence(pilotFlow), done: true }], []);
  rev2.end('done');
  rerender(rows());
  await vi.waitFor(() => expect(container.querySelector('.plate-node-out')).toBeTruthy());
  const ghost = container.querySelector('.plate-node-out')!;
  expect(ghost).toHaveAttribute('aria-hidden', 'true');
  expect(ghost.textContent).toContain('Check pilot spread');

  // Undo clears revision state and replays nothing.
  session.step(true);
  rerender(rows());
  expect(container.querySelector('.plate[data-revised], .plate-node-out, [data-moved], [data-added]')).toBeNull();

  // Reduced motion performs no revision animation.
  setMotionPreference('reduced');
  const rev3 = await begin('m4', block.id);
  rev3.write([{ op: 'replace', id: 'b1', text: fence(pilotFlow), done: true }], []);
  rev3.end('done');
  rerender(rows());
  expect(container.querySelector('.plate[data-revised], .plate-node-out, [data-moved], [data-added]')).toBeNull();
});
