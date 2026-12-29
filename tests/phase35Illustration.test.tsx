// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { boundary, refused, stripped, svg } from '../design/phase35/tools/svg-corpus';
import { BlockList } from '../src/components/notebook/BlockList';
import { SourceCiteContext, StudyResponse } from '../src/components/translation/StudyResult';
import { failedPlates } from '../src/core/assistant/correction';
import { textBlock } from '../src/core/notebook/model';
import { plateImage } from '../src/core/plates/image';
import { figureRules, plateExamples } from '../src/core/plates/instructions';
import { PLATE_LIMITS, readPlate, summarise } from '../src/core/plates/schema';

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
  expect(readPlate(source(boundary, { caption: 'x'.repeat(PLATE_LIMITS.svgCaption) })).plate?.type).toBe('svg');
  expect(readPlate(source(boundary + ' ')).problems).toEqual(['svg: exceeds 40000 characters']);
  expect(readPlate(source(sample, { caption: 'x'.repeat(PLATE_LIMITS.svgCaption + 1) })).problems).toBeDefined();
  expect(readPlate(JSON.stringify(plateExamples.chart).padEnd(16001)).problems).toEqual(['plate: too large']);
  for (const xml of refused) expect(readPlate(source(xml)).plate).toBeUndefined();
  for (const xml of stripped) expect(readPlate(source(xml)).plate?.type).toBe('svg');
});

it('reports specific safe SVG reasons alongside common field errors', () => {
  const combined = readPlate(source(svg('<style>.x{}</style>'), { title: '' }));
  expect(combined.problems).toHaveLength(2);
  expect(combined.problems?.[0]).toMatch(/^title:/);
  expect(combined.problems?.[1]).toMatch(/^svg: disallowed element; allowed: .*marker$/);
  expect(combined.problems?.[1]).not.toContain('.x');
  expect(readPlate(source('<svg><circle r="4"/></svg>')).problems).toEqual([
    'svg: missing a valid numeric viewBox with positive width and height',
  ]);
  expect(readPlate(source(svg('<g></svg>'))).problems?.[0]).toMatch(/^svg: not valid XML/);
  expect(readPlate(source(svg('<g/>'.repeat(400)))).problems).toEqual(['svg: exceeds 400 elements']);
  expect(readPlate(source(svg('<g>'.repeat(8) + '</g>'.repeat(8)))).problems).toEqual(['svg: exceeds nesting depth 8']);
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

it('edits a notebook drawing, normalises marker attributes and preserves safe text and sizing', async () => {
  const xml = '<svg viewBox="0 0 320 160" width="800" height="200">'
    + '<defs><marker id="a" marker-width="8" marker-height="8" ref-x="4" ref-y="3"/></defs>'
    + '<line marker-end="url(#a)"/><rect width="20" height="10" fill="accent"/>'
    + '<text x="10" y="20">Ink</text><text x="10" y="40" fill="paper">Paper</text></svg>';
  const block = textBlock(fence(source(xml))), onPlate = vi.fn();
  const { container } = render(<BlockList items={[block]} margin={false} onPlate={onPlate}
    onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={vi.fn()} />);
  const stage = await screen.findByRole('img', { name: 'Pendulum' });
  const frame = stage.firstElementChild as HTMLElement;
  expect(frame.style.maxWidth).toBe('366px');
  expect(frame.style.marginInline).toBe('auto');
  const rootSvg = container.querySelector('.plate-illustration svg')!;
  expect(rootSvg).not.toHaveAttribute('width');
  expect(rootSvg).not.toHaveAttribute('height');
  expect(rootSvg.querySelector('rect')).toHaveAttribute('width', '20');
  const marker = rootSvg.querySelector('marker')!;
  expect(marker).toHaveAttribute('markerWidth', '8');
  expect(marker).toHaveAttribute('markerHeight', '8');
  expect(marker).toHaveAttribute('refX', '4');
  expect(marker).toHaveAttribute('refY', '3');
  const labels = rootSvg.querySelectorAll('text');
  expect(labels[0]).toHaveAttribute('stroke', 'var(--paper)');
  expect(labels[1]).not.toHaveAttribute('stroke');
  fireEvent.click(screen.getByLabelText('Show source'));
  fireEvent.change(screen.getByLabelText('Plate source'), { target: { value: source(sample) } });
  expect(onPlate).toHaveBeenCalledWith(block, fence(source(sample)), 'edit');
});

it('exports narrow and wide SVGs within bounded typography scales and separates caption from foot', async () => {
  const drawCalls: [number, number, number, number][] = [];
  const textCalls: [string, number, number][] = [];
  const ctx = {
    scale() {}, fillRect() {}, translate() {},
    fillText(text: string, x: number, y: number) { textCalls.push([text, x, y]); },
    drawImage(_img: unknown, x: number, y: number, w: number, h: number) { drawCalls.push([x, y, w, h]); },
    set fillStyle(_v: string) {}, set font(_v: string) {},
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(new Blob(['png'], { type: 'image/png' })));
  const decodeDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');
  Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: () => Promise.resolve() });
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:svg-fixture');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const fontsDesc = Object.getOwnPropertyDescriptor(document, 'fonts');
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]) } });
  try {
    const narrow = readPlate(source('<svg viewBox="0 0 320 160"><circle cx="160" cy="80" r="40"/></svg>', { caption: 'One line.' })).plate!;
    await plateImage(narrow, { foot: 'Illustration by AI', words: { missing: 'Not reported' } });
    expect(drawCalls.at(-1)).toEqual([0, 0, 366, 183]);
    const capY = textCalls.find(([t]) => t === 'One line.')![2];
    const footY = textCalls.find(([t]) => t === 'Illustration by AI')![2];
    expect(footY - capY).toBe(26);

    const wide = readPlate(source('<svg viewBox="0 0 1000 400"><line x1="0" y1="0" x2="1000" y2="400"/></svg>')).plate!;
    await plateImage(wide, { foot: 'Illustration by AI', words: { missing: 'Not reported' } });
    expect(drawCalls.at(-1)).toEqual([0, 0, 857, 857 * 400 / 1000]);
  } finally {
    if (decodeDesc) Object.defineProperty(HTMLImageElement.prototype, 'decode', decodeDesc);
    else Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
    if (fontsDesc) Object.defineProperty(document, 'fonts', fontsDesc);
    else Reflect.deleteProperty(document, 'fonts');
    vi.restoreAllMocks();
  }
});
