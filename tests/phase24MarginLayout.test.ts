import { expect, it } from 'vitest';
import { layoutMarginNotes } from '../src/core/annotations/marginLayout';
import { budget } from './budget';

const opts = { gap: 8, maxDisplacement: 240, pageHeight: 900, bottomReserve: 48 };
const note = (id: string, anchorY: number, height = 40, createdAt = 0) => ({ id, anchorY, height, createdAt });

it('orders ties by creation time, gaps collisions and leaves inputs intact', () => {
  const items = Object.freeze([note('c', 180), note('b', 100, 40, 2), note('a', 100, 40, 1)]);
  const result = layoutMarginNotes(items, opts);
  expect(result).toEqual([
    { id: 'a', y: 100, displaced: false },
    { id: 'b', y: 148, displaced: true },
    { id: 'c', y: 196, displaced: true },
  ]);
  expect(layoutMarginNotes(items, opts)).toEqual(result);
});

it('packs up and down from focus', () => {
  const items = [note('a', 180, 50), note('b', 200), note('c', 205)];
  expect(layoutMarginNotes(items, { ...opts, focusId: 'b' }).map(p => p.y)).toEqual([142, 200, 248]);
});

it('stacks beyond 240 and allows expansion', () => {
  const items = Array.from({ length: 8 }, (_, i) => note(String(i), 10));
  const result = layoutMarginNotes(items, opts);
  expect(result[5]).toMatchObject({ y: 250, stackCount: 2 });
  expect(result.slice(6).map(p => p.stackedInto)).toEqual(['5', '5']);
  const open = layoutMarginNotes(items, { ...opts, expanded: new Set(['5']) });
  expect(open.every(p => !p.stackedInto)).toBe(true);
});

it('reserves the control row and folio', () => {
  const items = [note('a', 100, 250), note('b', 101), note('c', 365), note('d', 820)];
  const result = layoutMarginNotes(items, opts);
  expect(result[1].stackedInto).toBe('a');
  expect(result[2]).toMatchObject({ y: 378, stackCount: 1 });
  expect(result[3].stackedInto).toBe('c');
});

it('lays out 40 notes within 1 ms', () => {
  const items = Array.from({ length: 40 }, (_, i) => note(String(i), (i * 103) % 830));
  const start = performance.now();
  for (let i = 0; i < 100; i++) layoutMarginNotes(items, opts);
  const ms = (performance.now() - start) / 100;
  console.log('40 notes (ms)', ms);
  expect(ms).toBeLessThanOrEqual(budget(1));
});
