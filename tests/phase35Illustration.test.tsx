// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { boundary, refused, stripped, svg } from '../design/phase35/tools/svg-corpus';
import { BlockList } from '../src/components/notebook/BlockList';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';
import { failedPlates } from '../src/core/assistant/correction';
import { textBlock } from '../src/core/notebook/model';
import { figureRules, plateExamples } from '../src/core/plates/instructions';
import { readPlate, summarise } from '../src/core/plates/schema';

const source = (xml: string, extra = {}) => JSON.stringify({ v: 1, type: 'svg', title: 'Pendulum', svg: xml, ...extra });
const fence = (body: string) => '```plate\n' + body + '\n```';
const sample = svg('<line x2="50" y2="65" stroke="ink"/><circle cx="50" cy="65" r="5" fill="accent"/>');
afterEach(cleanup);

it('draws the SVG in the actual instructions and summarises without markup', () => {
  const example = JSON.parse(/Example shape of the JSON: (.*?})\. Use single/.exec(figureRules)![1]);
  const { plate } = readPlate(JSON.stringify(example));
  if (plate?.type !== 'svg') throw Error('Invalid example');
  expect(plate).toMatchObject({ width: 320, height: 160 });
  expect(summarise(plate)).toContain('Radius');
  expect(summarise(plate)).not.toContain('<svg');
  expect(render(plate.drawing).container.querySelector('line')).toHaveAttribute('stroke', 'var(--accent)');
});

it('keeps the SVG limits independent from charts and handles long captions', () => {
  expect(readPlate(source(boundary, { caption: 'x'.repeat(600) })).plate?.type).toBe('svg');
  expect(readPlate(source(boundary + ' ')).problems).toBeDefined();
  expect(readPlate(source(sample, { caption: 'x'.repeat(601) })).problems).toBeDefined();
  expect(readPlate(JSON.stringify(plateExamples.chart).padEnd(16001)).problems).toEqual(['plate: too large']);
  for (const xml of refused) expect(readPlate(source(xml)).plate).toBeUndefined();
  for (const xml of stripped) expect(readPlate(source(xml)).plate?.type).toBe('svg');
});

it('renders a closed plate, resolves the citation and preserves the original source', async () => {
  const open = vi.fn();
  const original = source(sample, { origin: 'paper', cites: ['s1'], caption: 'The bob hangs from a cord.' });
  const show = (content: string) => <SourceCiteContext value={{ sources: [{ page: 4 }], open }}>
    <StudyResponse content={content} />
  </SourceCiteContext>;
  const { container, rerender } = render(show(fence(original).slice(0, -3)));
  expect(container.querySelector('.plate-illustration')).toBeNull();
  rerender(show(fence(original)));
  expect(await screen.findByRole('img', { name: 'Pendulum' })).toBeVisible();
  expect(screen.getByText('The bob hangs from a cord.')).toBeVisible();
  fireEvent.click(screen.getByText('p. 4'));
  expect(open).toHaveBeenCalledWith(0);
  fireEvent.click(screen.getByLabelText('Show source'));
  expect(JSON.parse(screen.getByLabelText('Plate source').textContent!)).toEqual(JSON.parse(original));
});

it('keeps a refused illustration inert and available for correction', async () => {
  const content = fence(source(svg('<image href="https://svg-test.invalid/fixture"/>')));
  expect(failedPlates(content)).toHaveLength(1);
  const { container } = render(<StudyResponse content={content} />);
  await screen.findByText('What to fix');
  expect(container.querySelector('image, .plate-illustration, [data-tool=image]')).toBeNull();
  expect(screen.getByLabelText('Plate source').textContent).toContain('svg-test.invalid');
});

it('edits a notebook drawing and normalises only safe marker dimensions', async () => {
  const xml = svg('<defs><marker id="a" marker-width="8" marker-height="8"/></defs><line marker-end="url(#a)"/>');
  const block = textBlock(fence(source(xml))), onPlate = vi.fn();
  const { container } = render(<BlockList items={[block]} margin={false} onPlate={onPlate}
    onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={vi.fn()} />);
  await screen.findByRole('img', { name: 'Pendulum' });
  expect(container.querySelector('marker')).toHaveAttribute('markerWidth', '8');
  expect(container.querySelector('marker')).toHaveAttribute('markerHeight', '8');
  fireEvent.click(screen.getByLabelText('Show source'));
  fireEvent.change(screen.getByLabelText('Plate source'), { target: { value: source(sample) } });
  expect(onPlate).toHaveBeenCalledWith(block, fence(source(sample)), 'edit');
});
