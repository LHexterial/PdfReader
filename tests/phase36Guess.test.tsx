// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { good, sources } from '../design/phase34/reference/fixtures.mjs';
import { PlateHostContext, type PlateHost } from '../src/components/plates/host';
import { StudyResponse } from '../src/components/translation/StudyResult';
import { layout, readingText, stopAt, table } from '../src/core/plates/geometry';
import { guessable, guessScene, question } from '../src/core/plates/guess';
import { plateExamples } from '../src/core/plates/instructions';
import { readPlate, withPositions } from '../src/core/plates/schema';

const fence = (value: unknown) => '```plate\n' + (typeof value === 'string' ? value : JSON.stringify(value)) + '\n```';
const read = (value: unknown) => readPlate(JSON.stringify(value), sources).plate!;
const line = (points: unknown[], more = {}) => ({ v: 1, type: 'chart', mark: 'line', title: 'Recall', x: { label: 'days' }, series: [
  { id: 'a', label: 'reread', points: [[0, 50], [10, 40]] }, { id: 'b', label: 'tested', main: true, points }], ...more });
const curve = plateExamples.function, answer = curve.curves.find(c => c.main)!.label, mine = answer + ', your guess';
const name = (label: string) => label + ', your guess';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(480);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 480, height: 240, right: 480, bottom: 240 } as DOMRect);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('is offered for function plots and line charts only', () => {
  for (const [key, raw] of Object.entries(good)) {
    const plate = read(raw);
    // `one` is a line chart with a single point.
    expect(guessable(plate), key).toBe(key !== 'one' && (plate.type === 'function' || (plate.type === 'chart' && plate.mark === 'line')));
  }
  expect(guessable(read(line([[0, 5], [3, null]])))).toBe(false);
  expect(guessable(read(line([[0, 5], [3, 4], [9, 2]], { x: { max: 2 } })))).toBe(false);
});

it('keeps the answer out of the scene until it is shown, at every size', () => {
  for (const raw of Object.values(good)) {
    const plate = read(raw);
    if (!guessable(plate)) continue;
    for (const width of [240, 420, 900]) {
      const scene = layout(plate, width), i = Math.max(0, scene.marks.findIndex(m => m.main)), { label, d } = scene.marks[i];
      const hidden = guessScene(scene, { shown: false }, name), shown = guessScene(scene, { shown: true }, name);
      // Unless the answer is itself level and half way up.
      if (new Set(d!.match(/ [\d.]+/g)).size > 1) expect(hidden.marks.map(m => m.d)).not.toContain(d);
      expect(hidden.marks[i]).toMatchObject({ label, hidden: true, d: undefined, dots: undefined });
      // The key has the same names before and after, so it can't wrap differently.
      expect(hidden.marks.map(m => m.label)).toEqual(shown.marks.map(m => m.label));
      for (let k = 0; k < hidden.stops.length; k++) expect(stopAt(hidden, k).values.map(v => v.label)).not.toContain(label);
      expect(hidden.grips!.length).toBeGreaterThan(1);
      expect(hidden.grips!.length).toBeLessThanOrEqual(5);
      // Level, so nothing is given away.
      expect(new Set(hidden.grips!.map(g => Math.round(g.y))).size).toBe(1);
      expect(shown.marks.map(m => m.label)).toEqual([...scene.marks.map(m => m.label), name(label)]);
      expect(shown.readingLines).toBe(hidden.readingLines);
      const rows = table(shown).rows;
      expect(rows.every(r => r.cells.length === shown.marks.length)).toBe(true);
      expect(table(hidden).rows.every(r => r.cells.length === scene.marks.length)).toBe(true);
    }
  }
});

it('stands on the line’s own points, reads between them, and holds its values on a log axis and at another width', () => {
  const at = (points: unknown[]) => { const s = layout(read(line(points)), 480); return guessScene(s, { shown: false }, name).grips!.map(g => stopAt(s, g.k).label); };
  expect(at([[2, 50], [5, 45], [8, 41]])).toEqual(['2', '5', '8']);
  expect(at([[0, 1], [1, 2], [2, 3], [3, null], [100, 4]])).toEqual(['0', '100']);
  expect(at([[0, 1], [48, 2], [52, 3], [54, 3], [100, 4]])).toEqual(['0', '48', '100']);
  expect(at(Array.from({ length: 21 }, (_, i) => [i, i]))).toEqual(['0', '5', '10', '15', '20']);
  const plate = read(line([[0, 1], [10, 1000]], { y: { log: true } }));
  for (const width of [280, 900]) {
    const drawn = guessScene(layout(plate, width), { shown: true, points: [[0, 1], [1, 100]] }, name);
    expect(stopAt(drawn, 0).values.at(-1)).toMatchObject({ text: '1', label: 'tested, your guess' });
    expect(readingText(stopAt(drawn, 1))).toBe('days 10: reread 40 · tested 1000 · tested, your guess 100');
  }
});

it('asks the same question after a slider moves, and another after a rewrite', () => {
  const source = JSON.stringify(curve), plate = readPlate(source).plate!;
  expect(question(readPlate(withPositions(source, { n: 50 })).plate!)).toBe(question(plate));
  expect(question(read({ ...curve, title: 'Other' }))).not.toBe(question(plate));
});

async function start(content = fence(curve), host: PlateHost = {}) {
  const show = (text: string) => <PlateHostContext value={host}><StudyResponse content={text} /></PlateHostContext>;
  const view = render(show(content));
  const tool = await screen.findByRole('button', { name: 'Guess first' });
  return { ...view, tool, show: (text: string) => view.rerender(show(text)) };
}
const grips = () => screen.queryAllByRole<HTMLInputElement>('slider', { name: new RegExp(', your guess · ') });
const pencil = () => document.querySelector('.plate-art [data-guess]')?.getAttribute('d');
const main = () => document.querySelector('.plate-marks .plate-line[data-main]');
const heads = () => within(document.querySelector('.plate-values')!).getAllByRole('columnheader').map(h => h.textContent);

it('works from the keyboard alone, start to answer', async () => {
  const { tool, container } = await start();
  expect(tool).toHaveAttribute('aria-pressed', 'false');
  expect(main()).not.toBeNull();
  fireEvent.click(tool);
  expect(tool).toHaveAttribute('aria-pressed', 'true');
  expect(main()).toBeNull();
  expect(heads()).toEqual(['estimated effect', 'no effect', mine]);
  expect(grips()).toHaveLength(5);
  await waitFor(() => expect(grips()[0]).toHaveFocus());
  expect(grips()[0]).toHaveAccessibleName(mine + ' · estimated effect −1');
  expect(grips()[0]).toHaveAccessibleDescription('Drag the line to where you think it goes.');
  const flat = pencil(), was = grips()[2].getAttribute('aria-valuetext');
  // What an arrow key does to a native slider.
  fireEvent.change(grips()[2], { target: { value: '80' } });
  expect(grips()[2]).toHaveValue('80');
  expect(grips()[2].getAttribute('aria-valuetext')).not.toBe(was);
  expect(pencil()).not.toBe(flat);
  expect(container.querySelector('.plate-reading')).toHaveTextContent(mine);
  expect(container.querySelector('.plate-reading')!.textContent).not.toContain(answer + ' ');
  fireEvent.keyDown(grips()[0], { key: 'Escape' });
  expect(container.querySelector('.plate-reading')).toBeEmptyDOMElement();
  const drawn = pencil(), button = screen.getByRole('button', { name: 'Show the answer' });
  button.focus();
  fireEvent.click(button);
  expect(main()).not.toBeNull();
  expect(pencil()).toBe(drawn);
  expect(grips()).toHaveLength(0);
  expect(heads()).toEqual(['estimated effect', 'no effect', answer, mine]);
  expect(button).toHaveFocus();
  expect(screen.getByText('The thin dashed line is your guess.')).toHaveAttribute('role', 'status');
  fireEvent.click(screen.getByRole('button', { name: 'Guess again' }));
  expect(main()).toBeNull();
  expect(pencil()).toBe(drawn);
  fireEvent.click(tool);
  expect(pencil()).toBeUndefined();
  expect(main()).not.toBeNull();
});

it.each(['mouse', 'touch'])('drags a point by %s without a jump, within the frame', async pointerType => {
  await start();
  fireEvent.click(screen.getByRole('button', { name: 'Guess first' }), { detail: 1 });
  const point = grips()[1], grip = point.parentElement!, from = Number(point.value);
  const go = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientY: number, more = {}) => fireEvent[type](grip, { pointerId: 1, pointerType, clientX: 100, clientY, ...more });
  go('pointerMove', 10);
  go('pointerDown', 100, { button: 2 });
  go('pointerMove', 10);
  expect(point).toHaveValue(String(from));
  go('pointerDown', 100, { button: 0 });
  expect(point).toHaveFocus();
  go('pointerMove', 100);
  expect(point).toHaveValue(String(from));
  go('pointerMove', 60);
  expect(Number(point.value)).toBeGreaterThan(from);
  go('pointerMove', -900);
  expect(point).toHaveValue('100');
  go('pointerUp', -900);
  go('pointerMove', 200);
  expect(point).toHaveValue('100');
  expect(grips().filter(g => g.value === String(from))).toHaveLength(4);
});

it('survives the sliders and a look at the source, goes with a rewrite, and tells no one', async () => {
  const host = { onMove: vi.fn(), onSource: vi.fn() }, ask = vi.spyOn(globalThis, 'fetch');
  const { show } = await start(fence(curve), host);
  fireEvent.click(screen.getByRole('button', { name: 'Guess first' }));
  fireEvent.change(grips()[2], { target: { value: '90' } });
  expect(host.onMove).not.toHaveBeenCalled();
  const drawn = pencil(), slider = screen.getByLabelText('sample size');
  fireEvent.input(slider, { target: { value: '50' } });
  // The hidden line must not come back with the redraw.
  expect(main()).toBeNull();
  expect(pencil()).toBe(drawn);
  fireEvent.change(slider);
  expect(host.onMove).toHaveBeenCalledExactlyOnceWith(0, { n: 50 });
  fireEvent.click(screen.getByRole('button', { name: 'Show the answer' }));
  // The answer to where the slider stands now.
  const there = layout(readPlate(withPositions(JSON.stringify(curve), { n: 50 })).plate!, 480).marks.find(m => m.main)!.d;
  expect(main()).toHaveAttribute('d', there);
  fireEvent.click(screen.getByRole('button', { name: 'Show source' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show drawing' }));
  expect(pencil()).toBe(drawn);
  show(fence(withPositions(JSON.stringify(curve), { n: 50 })));
  expect(pencil()).toBe(drawn);
  show(fence({ ...curve, title: 'Rewritten' }));
  expect(pencil()).toBeUndefined();
  expect(main()).not.toBeNull();
  expect(host.onSource).not.toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalled();
});

it('plots the answer once, and not at all with reduced motion', async () => {
  const { tool } = await start();
  const revealed = () => document.querySelector('[data-revealed] [data-answer] .plate-line');
  fireEvent.click(tool);
  fireEvent.click(screen.getByRole('button', { name: 'Show the answer' }));
  expect(revealed()).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show source' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show drawing' }));
  expect(document.querySelector('[data-answer]')).not.toBeNull();
  expect(revealed()).toBeNull();
  const css = readFileSync('src/components/plates/plates.css', 'utf8');
  expect(css).toContain('html[data-motion="reduced"] :is(.plate, .plate::before, .plate *) { animation: none; transition: none; }');
  expect(css).toMatch(/\.plate-grip \{[^}]*touch-action: none/);
});
