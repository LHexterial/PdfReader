// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as reference from '../design/phase34/reference/schema.mjs';
import * as fences from '../design/phase34/reference/fences.mjs';
import { BlockList } from '../src/components/notebook/BlockList';
import { failedPlates, withoutHalfPlate } from '../src/core/assistant/correction';
import { readBlocks } from '../src/core/assistant/setText';
import { textBlock } from '../src/core/notebook/model';
import { compile, FormulaError } from '../src/core/plates/expr';
import { layout } from '../src/core/plates/geometry';
import { plateExamples } from '../src/core/plates/instructions';
import { readPlate } from '../src/core/plates/schema';
import { withoutHalfFigure } from '../src/core/sheet/apply';
import { platesIn, replacePlate } from '../src/core/sheet/fences';
import { createSheetStream, splitBlocks } from '../src/core/sheet/stream';
import { chatPositions, withChatPositions } from '../src/store/chatSession';
import { singlePlate } from '../src/store/sheetSession';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function checked(input: unknown) {
  const source = JSON.stringify(input);
  const result = readPlate(source);
  expect(result).toStrictEqual(reference.readPlate(source));
  if (!result.plate) throw Error(String(result.problems));
  return result.plate;
}

it('extends only explicit bar bounds across all series and keeps missing values', () => {
  const bars = { ...plateExamples.bars, highlight: undefined, series: [
    { id: 'a', label: 'A', points: [['Low', -80], ['High', null]] },
    { id: 'b', label: 'B', points: [['Low', 20], ['High', 150]] },
  ] };
  const input = { ...bars, y: { min: -50, max: 100 } };
  const plate = checked(input);
  expect(input.y).toEqual({ min: -50, max: 100 });
  expect(plate.y).toMatchObject({ min: -80, max: 150 });
  const { marks, box } = layout(plate, 600);
  const rects = marks.flatMap(m => m.rects!);
  expect(rects).toHaveLength(3);
  expect(rects.every(r => r.y >= box.t - .1 && r.y + r.height <= box.b + .1)).toBe(true);
  expect(checked({ ...bars, y: { min: -90, max: 200 } }).y).toMatchObject({ min: -90, max: 200 });
  expect(checked({ ...bars, y: { max: 1 } }).y).toMatchObject({ min: undefined, max: 150 });
  expect(checked({ ...bars, y: { min: 1 } }).y).toMatchObject({ min: -80, max: undefined });
  for (const mark of ['line', 'area', 'scatter'])
    expect(checked({ ...plateExamples.chart, mark, y: { min: 0, max: 75 } }).y.max).toBe(75);
});

it('keeps long horizontal bars on the canvas without changing their source', () => {
  const bars = { ...plateExamples.bars, highlight: undefined, y: { min: 0, max: 100 },
    series: [{ id: 'a', label: 'A', points: [['Long category '.repeat(8), 300], ['Other', -70]] }] };
  const scene = layout(checked(bars), 320);
  expect(scene.across).toBe(true);
  expect(scene.marks[0].rects!.every(r => r.x >= 0 && r.x + r.width <= scene.width)).toBe(true);
  expect(failedPlates(fence('Plate JSON', JSON.stringify(bars)))).toEqual([]);
});

it('accepts signed powers, leading decimals and case variants of built-ins', () => {
  expect(compile('1++2 + +.5e-3 + .5E+1')(0)).toBeCloseTo(8.0005, 8);
  expect(compile('-2^+2 + 2^-2')(0)).toBe(-3.75);
  expect(compile('mAx(SIN(PI/2), Sqrt(X)) + Ln(E)')(4)).toBeCloseTo(3);
  const fn = plateExamples.function;
  checked({ ...fn, params: [{ ...fn.params[0], id: 'E' }],
    curves: [{ ...fn.curves[0], expr: 'E*Exp(-X^2)+.5E-3' }] });
});

it('prefers exact slider names and keeps the expression limits', () => {
  expect(compile('E+X+PI+Sin+Sin(x)+e+pi', ['E', 'X', 'PI', 'Sin'])(0, { E: 1, X: 2, PI: 3, Sin: 4 }))
    .toBeCloseTo(10 + Math.E + Math.PI);
  for (const expr of ['n', '.5e-', 'step(x)', 'SIN(x,1)', '+'.repeat(25) + 'X', '++1+'.repeat(22) + '1'])
    expect(() => compile(expr, ['N'])).toThrow(FormulaError);
});

const raw = JSON.stringify(plateExamples.function);
const fence = (info: string, source = raw) => '```' + info + '\n' + source + '\n```';
it.each(['Plate', 'PLATE', 'plate json', ' pLaTe\tJSON  '])('handles %s in every plate path', info => {
  const text = fence(info);
  expect(readBlocks(text).blocks[0]).toMatchObject({ kind: 'plate', closed: true });
  expect(platesIn(text)).toStrictEqual(fences.platesIn(text));
  expect(singlePlate(text)).toBe(raw);
  expect(replacePlate(text, 0, 'new')).toBe(fence(info, 'new'));
  expect(failedPlates(fence(info, '{'))).toHaveLength(1);
  const partial = text.slice(0, -3);
  expect(withoutHalfPlate(partial)).toBe('');
  expect(withoutHalfFigure({ op: 'add', text: partial, done: false })).toMatchObject({ text: '' });
  chatPositions(info, 0, { n: 33 });
  expect(JSON.parse(platesIn(withChatPositions(info, text))[0].source).params[0].at).toBe(33);
});

it('keeps examples inert and ignores nested plate fences and sheet directives', () => {
  const outer = '````ts title="demo"\n@@remove b1\n' + fence('Plate JSON', 'bad') + '\n````';
  const text = [outer, ...['plate example', 'plates', 'plate json extra'].map(s => fence(s, 'bad'))].join('\n');
  expect(readBlocks(text).blocks.map(b => b.kind)).toEqual(Array(4).fill('code'));
  expect(platesIn(text)).toEqual([]);
  expect(failedPlates(text)).toEqual([]);
  expect(splitBlocks('```foo```').open).toBe(false);
  expect(readBlocks('```foo```').blocks[0].kind).toBe('p');
  const example = { op: 'add' as const, text: '```plate example\nnot JSON', done: false };
  expect(withoutHalfFigure(example)).toEqual(example);
  const stream = createSheetStream({ has: () => true });
  stream.push(text + '\n```foo```\n@@add kept\n');
  stream.end();
  expect(stream.read().ops).toEqual([{ op: 'add', text: 'kept\n', done: true }]);
  const crlf = fence('Plate json', 'old').replaceAll('\n', '\r\n');
  expect(replacePlate(crlf, 0, 'new')).toBe(crlf.replace('old', 'new'));
});

it('opens and edits an uppercase standalone notebook plate without rewriting the fence', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
  const block = textBlock(fence('PLATE JSON')), onPlate = vi.fn();
  render(<BlockList items={[block]} margin={false} onPlate={onPlate}
    onChange={vi.fn()} onType={vi.fn()} onFocus={vi.fn()} onJump={vi.fn()} />);
  fireEvent.click(await screen.findByLabelText('Show source'));
  fireEvent.change(screen.getByLabelText('Plate source'), { target: { value: '{}' } });
  expect(onPlate).toHaveBeenCalledWith(block, fence('PLATE JSON', '{}'), 'edit');
});
