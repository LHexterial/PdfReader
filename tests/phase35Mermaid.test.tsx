// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StudyResponse } from '../src/components/translation/StudyResult';
import { BlockList } from '../src/components/notebook/BlockList';
import { textBlock } from '../src/core/notebook/model';
import { readBlocks } from '../src/core/assistant/setText';
import { failedPlates } from '../src/core/assistant/correction';
import { fromMermaid } from '../src/core/plates/mermaid';
import { flowLayout } from '../src/core/plates/flow';
import { readPlate } from '../src/core/plates/schema';
import { plateExamples } from '../src/core/plates/instructions';
import { platesIn, replaceMermaid } from '../src/core/sheet/fences';

const fence = (s: string) => '```mermaid\n' + s + '\n```';
const basic = 'flowchart TD\nA[Plan]-->B{Ready?}\nB -->|Yes| C([Done])\nB -. retry .-> A';
const json = '```plate\n' + JSON.stringify(plateExamples.function) + '\n```';
beforeEach(() => { vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('parses compact chains, fan-out, joins and late node definitions without duplicating nodes', () => {
  const flow = fromMermaid('graph LR; a-one-->b & c-->d; b & c --> a-one & d; d[[Final]]; d-->d');
  expect(flow?.nodes.map(n => n.label)).toEqual(['a-one', 'b', 'c', 'Final']);
  expect(flow?.edges.map(e => [e.from, e.to])).toEqual([
    ['n0', 'n1'], ['n0', 'n2'], ['n1', 'n3'], ['n2', 'n3'],
    ['n1', 'n0'], ['n1', 'n3'], ['n2', 'n0'], ['n2', 'n3'], ['n3', 'n3'],
  ]);
});

it('keeps punctuation, underscores, line breaks and quoted delimiters in labels', () => {
  const flow = fromMermaid('%% example\nflowchart LR\nA["读; [P_1]<br/>100%%"] -- 是 --> B{清楚？}; B -.->|"否"| C((完))');
  expect(flow?.nodes.map(n => [n.label, n.kind])).toEqual([['读; [P_1] 100%%', 'step'], ['清楚？', 'decision'], ['完', 'end']]);
  expect(flow?.edges).toMatchObject([{ label: '是' }, { label: '否', dashed: true }]);
});

it.each(['LR', 'RL', 'TD', 'TB', 'BT'])('keeps the direction of %s links', dir => {
  const plate = readPlate(JSON.stringify(fromMermaid('graph ' + dir + ';A-->B'))).plate;
  if (plate?.type !== 'flow') throw Error('expected flow');
  const [a, b] = flowLayout(plate, 600).nodes;
  expect(dir === 'LR' ? a.x < b.x : dir === 'RL' ? a.x > b.x : dir === 'BT' ? a.y > b.y : a.y < b.y).toBe(true);
});

it.each(['subgraph S', 'end', 'direction LR', 'click A href "https://example.org"', '%%{init: {}}%%', 'A-->B ~~> C',
  'A---B-->C', 'A --x B --> C', 'A --o B --> C', 'A<-->B', 'A ----> B', 'A-->', 'A-->B &', 'A-->B[broken)',
  'A-->B[(database)]', 'A-->|unfinished', 'A-->B["<img src=x>"]', 'style A fill:red --> C', 'linkStyle 1 stroke:red;A~~~C',
])('falls back for the entire diagram on %s', line => {
  expect(fromMermaid(basic + '\n' + line)).toBeUndefined();
});

it('bounds expansion before multiplying groups', () => {
  const ids = Array.from({ length: 41 }, (_, i) => 'x' + i);
  expect(fromMermaid('graph TD;' + ids.join(';'))).toBeUndefined();
  const group = (n: number) => ids.slice(0, n).join(' & ');
  expect(fromMermaid('graph TD;' + group(10) + '-->' + group(6))?.edges).toHaveLength(60);
  expect(fromMermaid('graph TD;' + group(10) + '-->' + group(7))).toBeUndefined();
  expect(fromMermaid('graph TD;A\n%%' + 'b'.repeat(16_000))).toBeUndefined();
});

it('leaves streaming, quoted and unsupported blocks as inert code', async () => {
  const open = fence(basic).slice(0, -3);
  const prior = readBlocks(open);
  expect(prior.blocks[0].kind).toBe('code');
  expect(readBlocks(open + '```', prior).blocks[0].kind).toBe('mermaid');
  const other = 'sequenceDiagram\n Alice->>Bob: hello';
  const broken = basic + '\nA--xB';
  const content = [fence(other), fence(broken), '````md\n' + fence(basic) + '\n````', open].join('\n\n');
  const { container } = render(<StudyResponse content={content} />);
  await waitFor(() => expect(container.querySelectorAll('pre code')).toHaveLength(4));
  expect([...container.querySelectorAll('pre code')].map(e => e.textContent)).toEqual([other, broken, fence(basic), basic + '\n']);
  expect(container.querySelector('.plate')).toBeNull();
  expect(failedPlates(content)).toEqual([]);
});

it('omits styling and exposes exactly the original source for copying', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const original = basic + '\nstyle A fill:#f00\nclassDef c color:red\nclass B c\nlinkStyle 1 stroke:blue';
  const { container } = render(<StudyResponse content={fence(original)} />);
  await screen.findByText('Plan');
  expect(container.querySelectorAll('.plate-edge')).toHaveLength(3);
  expect(container.querySelector('[fill="#f00"]')).toBeNull();
  expect(screen.getByText(/original colours omitted/)).toBeVisible();
  fireEvent.click(screen.getByLabelText('Show source'));
  expect(screen.getByLabelText('Plate source').textContent).toBe(original);
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(original));
  fireEvent.click(screen.getByLabelText('Show drawing'));
  expect(await screen.findByText('Plan')).toBeVisible();
});

it('edits only the selected Mermaid source, preserving adjacent JSON and the longer fence', async () => {
  const text = [fence('pie\n"Other": 1'), json, '````mermaid\n' + basic + '\n````'].join('\n\n');
  const block = textBlock(text), onPlate = vi.fn();
  const { container } = render(<BlockList items={[block]} margin={false} onPlate={onPlate}
    onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={vi.fn()} />);
  await screen.findByText('Plan');
  fireEvent.click(container.querySelector('.plate[data-type="flow"] button[aria-label="Show source"]')!);
  const next = 'graph TD; A-->Z';
  fireEvent.change(screen.getByLabelText('Plate source'), { target: { value: next } });
  expect(onPlate).toHaveBeenCalledWith(block, text.replace(basic, next), 'edit');
  expect(platesIn(text)).toHaveLength(1);
  expect(replaceMermaid(text, 2, next)).toBe(text);
});
