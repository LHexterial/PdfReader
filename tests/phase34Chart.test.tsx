// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { good } from '../design/phase34/reference/fixtures.mjs';
import { layout } from '../design/phase34/reference/geometry.mjs';
import { readPlate } from '../design/phase34/reference/schema.mjs';
import { Reading } from '../src/components/plates/Reading';
import { plateLabels } from '../src/components/plates/labels';

// The board kit installs page-level controls. Only the pure SVG and key builders are needed here.
vi.mock('../design/phase28/mockups/kit.js', () => ({ ic: () => '' }));
const board = await import('../design/phase34/mockups/' + 'plate.js');
let width = 560;
let resize: () => void;
beforeEach(() => {
  width = 560;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.stubGlobal('ResizeObserver', class {
    constructor(fn: () => void) { resize = fn; }
    observe() {}
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const data = (name: string) => readPlate(JSON.stringify(good[name])).plate!;
const draw = (name: string) => render(<Reading plate={data(name)} words={plateLabels.en} />);
const sized = async (next: number) => {
  width = next;
  await act(async () => { resize(); await new Promise(requestAnimationFrame); });
};

it.each(Object.keys(good))('matches board SVG elements, geometry and key for %s', name => {
  const { container } = draw(name);
  const scene = layout(data(name), width);
  const expected = new DOMParser().parseFromString(board.keyOf(scene, 'p') + board.drawing(scene, 'p'), 'text/html');
  const shape = (root: ParentNode) => Array.from(root.querySelectorAll('.plate-key li, svg, svg *'), el => [
    el.tagName, el.getAttribute('class'), el.matches('li, text') ? el.textContent : '',
    ...['d', 'viewBox', 'x', 'y', 'width', 'height', 'transform', 'text-anchor', 'data-i'].map(key => el.getAttribute(key)),
    ...['data-main', 'data-down', 'data-on-line'].map(key => el.hasAttribute(key)),
  ]);
  expect(shape(container)).toEqual(shape(expected));
});

it('uses identical mouse, touch and keyboard values, says missing and lets the second Escape through', () => {
  const { container } = draw('line');
  const probe = screen.getByRole('slider', { name: 'Read values' });
  const stage = probe.parentElement!;
  const line = container.querySelector('.plate-reading')!;
  const reading = 'days 7: with pauses 64 · without Not reported';
  vi.spyOn(stage.querySelector('svg')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 560, 280));
  const point = (pointerType: string) => fireEvent.pointerDown(stage, { pointerType, clientX: 550, clientY: 60 });
  point('mouse');
  expect(line.textContent).toBe(reading);
  fireEvent.pointerOut(stage, { pointerType: 'mouse' });
  expect(line).toBeEmptyDOMElement();
  point('touch');
  fireEvent.pointerOut(stage, { pointerType: 'touch' });
  expect(line.textContent).toBe(reading);
  expect(screen.getByRole('cell', { name: 'Not reported' })).toBeInTheDocument();
  fireEvent.focus(probe);
  fireEvent.input(probe, { target: { value: '2' } });
  expect(probe).toHaveAttribute('aria-valuetext', reading);
  expect(stage.querySelectorAll('[data-shown]')).toHaveLength(1);
  const outside = vi.fn();
  document.addEventListener('keydown', outside);
  fireEvent.keyDown(probe, { key: 'Escape' });
  expect(line).toBeEmptyDOMElement();
  expect(outside).not.toHaveBeenCalled();
  fireEvent.keyDown(probe, { key: 'Escape' });
  expect(outside).toHaveBeenCalledTimes(1);
  document.removeEventListener('keydown', outside);
});

it('waits for width and keeps the focused bar reading on resize', async () => {
  width = 0;
  const { container } = draw('bar');
  expect(container.querySelector('svg')).toBeNull();
  await sized(320);
  const probe = screen.getByRole('slider');
  fireEvent.input(probe, { target: { value: '3' } });
  const reading = probe.getAttribute('aria-valuetext');
  expect(reading).toContain('Not reported');
  expect(container.querySelector('.plate-note-text[data-quiet]')).toHaveTextContent('–');
  await sized(860);
  expect(screen.getByRole('slider')).toBe(probe);
  expect(container.querySelector('.plate-art')).toHaveAttribute('viewBox', '0 0 860 300');
  expect(probe.getAttribute('aria-valuetext')).toBe(reading);
  expect(container.querySelector('.plate-guide-band')).toHaveAttribute('width');
});

it('names function samples and limits a large table to sixty rows', () => {
  const { rerender } = draw('function');
  expect(screen.getByRole('slider')).toHaveAttribute('step', '4');
  const plate = readPlate(JSON.stringify({ ...good.line, series: [{ id: 'a', label: 'A',
    points: Array.from({ length: 600 }, (_, i) => [i, i]) }] })).plate!;
  rerender(<Reading plate={plate} words={plateLabels['zh-CN']} />);
  expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(60);
  expect(screen.getByRole('table')).toHaveAccessibleName(/600.*60/);
});

it('retains six distinct fills in the bar key and plot when colour is removed', () => {
  const { container } = draw('groups');
  const key = [...container.querySelectorAll<SVGRectElement>('.plate-key rect')];
  const fills = key.map(r => r.style.fill);
  expect(new Set(fills).size).toBe(6);
  expect(fills[3]).toContain('h3');
  for (const bar of container.querySelectorAll<SVGRectElement>('.plate-marks rect')) {
    expect(bar.style.fill).toBe(fills[Number(bar.dataset.i)]);
  }
});

it('shares no hatch or clipping ids between consecutive plates', () => {
  const el = <Reading plate={data('groups')} words={plateLabels.en} />;
  const { container } = render(<>{el}{el}</>);
  const ids = [...container.querySelectorAll('defs [id]')].map(node => node.id);
  expect(ids.length).toBeGreaterThan(2);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(/^[a-zA-Z0-9_-]+$/);
});

it('leaves skipped sheet rows unmeasured until their first resize notification', async () => {
  const visible = vi.fn(() => false);
  const widthRead = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get');
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'checkVisibility');
  Object.defineProperty(HTMLElement.prototype, 'checkVisibility', { configurable: true, value: visible });
  try {
    const { container } = draw('line');
    expect(visible).toHaveBeenCalledWith({ contentVisibilityAuto: true });
    expect(widthRead).not.toHaveBeenCalled();
    expect(container.querySelector('.plate-art')).toBeNull();
    visible.mockReturnValue(true);
    await sized(420);
    expect(container.querySelector('.plate-art')).toBeInTheDocument();
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, 'checkVisibility', original);
    else Reflect.deleteProperty(HTMLElement.prototype, 'checkVisibility');
  }
});
