import assert from 'node:assert/strict';
import { expect, it } from 'vitest';
import { good, sources } from '../design/phase34/reference/fixtures.mjs';
import * as reference from '../design/phase34/reference/geometry.mjs';
import golden from '../design/phase34/reference/golden.json';
import { domain, layout, logTicks, nearestStop, readingText, stopAt, table, ticks, wrap } from '../src/core/plates/geometry';
import { readPlate, withPositions } from '../src/core/plates/schema';

const plate = (name: string) => readPlate(JSON.stringify(good[name]), sources).plate!;
const scene = (name: string, width = 560) => layout(plate(name), width);

it('matches every golden scene and the reference at narrow and wide sizes', () => {
  const snapshot = (s: ReturnType<typeof layout>) => JSON.parse(JSON.stringify({
    ...s, stops: s.curve ? s.stops.length : s.stops, table: table(s),
  }));
  expect(Object.fromEntries(Object.keys(good).map(name => [name, snapshot(scene(name))]))).toEqual(golden);
  for (const name of Object.keys(good)) {
    const p = plate(name);
    for (const width of [280, 320, 420, 560, 720, 900]) {
      const s = layout(p, width);
      const other = reference.layout(p, width);
      expect(snapshot(s), name).toEqual(snapshot(other));
      const k = nearestStop(s, width / 2, s.height / 2);
      expect(k).toBe(reference.nearestStop(other, width / 2, s.height / 2));
      expect(readingText(stopAt(s, k))).toBe(reference.readingText(reference.stopAt(other, k)));
      expect(table(s, undefined, 3).shown).toBeLessThanOrEqual(3);
    }
  }
});

it('keeps coordinates finite at every pixel width from 280 to 900', () => {
  for (const name of Object.keys(good)) {
    const p = plate(name);
    for (let width = 280; width <= 900; width++) {
      const s = layout(p, width);
      const data = JSON.stringify(s, (_, v) => {
        if (typeof v === 'number') assert.ok(Number.isFinite(v), name + ' at ' + width);
        return v;
      });
      assert.doesNotMatch(data, /NaN|Infinity/);
    }
  }
}, 10000);

it('keeps the vertical scale fixed while the sample size changes', () => {
  const example = JSON.stringify(good.function);
  const at = (n: number) => layout(readPlate(withPositions(example, { n })).plate!, 560);
  const low = at(4), high = at(60);
  expect(low.yTicks).toEqual(high.yTicks);
  for (const [i, m] of low.marks.entries()) {
    expect(low.curve!(i, high.positions!)).toBe(high.marks[i].d);
    expect(m.d).not.toBe(high.marks[i].d);
  }
});

it('handles nearly identical bounds, log ticks, gaps, poles and long labels', () => {
  const ends: [number, number] = [1, 1 + Number.EPSILON];
  expect(ticks(...ends, 4).at).toEqual(ends);
  expect(domain(ends, {})).toEqual(ends);
  expect(logTicks(1, 20, 5).at).toEqual([1, 2, 5, 10, 20]);
  expect(scene('gaps').marks[0].d?.match(/M/g)).toHaveLength(4);
  expect(scene('pole').marks[0].d?.match(/M/g)?.length).toBeGreaterThan(1);
  expect(table(scene('line')).rows.at(-1)?.cells).toEqual(['64', 'Not reported']);
  expect(scene('names').across).toBe(true);
  expect(wrap('一二三四五六七八', 48).lines).toEqual(['一二三四', '五六七八']);
});

it('meets the first scene and five-curve slider budgets', () => {
  const p = readPlate(JSON.stringify({ ...good.five, y: undefined })).plate!;
  const s = layout(p, 560);
  const median = (run: (k: number) => void) => {
    const times = Array.from({ length: 20 }, (_, k) => {
      const start = performance.now();
      run(k);
      return performance.now() - start;
    }).sort((a, b) => a - b);
    return (times[9] + times[10]) / 2;
  };
  const first = median(() => layout(p, 560));
  const step = median(k => {
    const positions = { ...s.positions, k: .1 + k / 25 };
    for (let i = 0; i < 5; i++) s.curve!(i, positions);
  });
  console.log('Median of 20 (ms)', { first, step });
  expect(first).toBeLessThan(10);
  expect(step).toBeLessThan(2);
});

it('keeps the narrowest bell visible on the same scale at both slider ends', () => {
  const raw = JSON.stringify({ v: 1, type: 'function', title: 'Normal', x: { min: -8, max: 8 }, y: { min: 0, max: 1.2 },
    params: [{ id: 's', label: 'sigma', min: .3, max: 4, value: 1, step: .1 }],
    curves: [{ id: 'f', label: 'density', expr: 'exp(-x^2/(2*s^2))/(s*sqrt(2*pi))' }] });
  for (const width of [420, 900]) {
    const at = (s: number) => layout(readPlate(withPositions(raw, { s })).plate!, width);
    const narrow = at(.3);
    expect(narrow.yTicks).toEqual(at(4).yTicks);
    expect(stopAt(narrow, 120).values[0].y).toBeGreaterThanOrEqual(narrow.box.t);
  }
});
