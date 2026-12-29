import assert from 'node:assert/strict';
import { expect, it } from 'vitest';
import { broken, good, later, sources } from '../design/phase34/reference/fixtures.mjs';
import * as reference from '../design/phase34/reference/schema.mjs';
import { compile, FormulaError } from '../src/core/plates/expr';
import { layout, table } from '../src/core/plates/geometry';
import { figureRules, plateExamples } from '../src/core/plates/instructions';
import { formatSource, readPlate, summarise, withPositions } from '../src/core/plates/schema';
import { platesIn } from '../src/core/sheet/fences';

const all = Object.keys(good);
const text = (v: unknown) => typeof v === 'string' ? v : JSON.stringify(v);
const rng = (seed: number) => () => {
  seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6d2b79f5 | 0;
  return ((seed ^ seed >>> 14) >>> 0) / 4294967296;
};

it('matches the complete result including every reason, citation and summary', () => {
  expect([all.length, broken.length, later.length]).toEqual([16, 18, 3]);
  for (const [name, value] of [...Object.entries(good), ...broken, ...later]) {
    const raw = text(value);
    if (name === 'a comparison') {
      expect(readPlate(raw, sources).problems).toContain('columns: expected 1 to 6 items');
      continue;
    }
    if (name === 'a flowchart') {
      expect(readPlate(raw, sources).problems?.[0]).toMatch(/^nodes:/);
      continue;
    }
    const result = readPlate(raw, sources);
    const expected = name === 'unknown type' ? { problems: ['type: expected function, chart, flow, concept, svg, timeline or compare'] } : reference.readPlate(raw, sources);
    expect(result, name).toStrictEqual(expected);
    if (result.plate) {
      expect(summarise(result.plate)).toBe(reference.summarise(result.plate));
      expect(formatSource(raw)).toBe(reference.formatSource(raw));
      expect(JSON.parse(formatSource(raw))).toEqual(value);
    }
  }
  expect(readPlate(text(good.line)).plate).toMatchObject({ origin: 'illustration', cites: [] });
  expect(readPlate(text({ ...good.line, cites: ['s0', 'p. 90', 's9'] }), sources).plate?.origin).toBe('illustration');
  expect(readPlate(text(good.read), sources).plate).toMatchObject({ cites: [1], approximate: true });
  expect(formatSource('{"v":')).toBe('{"v":');
});

it('preserves defaults, clamps positions and removes redundant positions', () => {
  for (const raw of [text(good.function), JSON.stringify(good.function, null, 2)]) {
    const moved = withPositions(raw, { n: 90, d: .6 });
    expect(moved).toBe(reference.withPositions(raw, { n: 90, d: .6 }));
    expect(withPositions(moved, { n: 12 })).toBe(raw);
    expect(readPlate(moved).plate).toMatchObject({ params: [{ value: 12, at: 60 }, { value: .6, at: .6 }] });
    expect(readPlate(moved.replace('90', '"x"')).plate).toMatchObject({ params: [{ at: 12 }, { at: .6 }] });
  }
});

it('draws every example sent to the model', () => {
  const figures = platesIn(figureRules);
  expect(figures.map(f => JSON.parse(f.source))).toEqual(Object.values(plateExamples));
  for (const f of figures) expect(readPlate(f.source, sources).plate).toBeDefined();
});

it('limits formulas to named parameters and bounded expressions', () => {
  expect(compile('-2^2+2^3^2')(0)).toBe(508);
  expect(compile('erf(1)')(0)).toBeCloseTo(.84270079, 6);
  for (const expr of ['x.constructor', 'sin()', 'x=3', 'a', '1+'.repeat(45) + '2', '-'.repeat(25) + 'x', '1'.repeat(201)])
    expect(() => compile(expr)).toThrow(FormulaError);
});

it('20,000 random formulas give a number or a formula error', () => {
  const r = rng(7), parts = ['x', 'a', '2', '.5', 'pi', '+', '-', '*', '/', '^', '(', ')', ',', 'sin(', 'max(', 'ln(', 'q', ' ', '1e9'];
  for (let i = 0; i < 20000; i++) {
    const s = Array.from({ length: 1 + r() * 12 | 0 }, () => parts[r() * parts.length | 0]).join('');
    try { assert.equal(typeof compile(s, ['a'])(1, { a: 2 }), 'number'); }
    catch (e) { assert.ok(e instanceof FormulaError, s); }
  }
});

it('10,000 mutated plates never throw or return partial results', () => {
  const r = rng(11), junk = [null, -1, 0, 1e300, 'x', '', [], {}, true, [[1]], 'a'.repeat(200), '__proto__', 1e-300];
  let drawn = 0;
  for (let i = 0; i < 10000; i++) {
    const p = structuredClone(good[all[i % all.length]]);
    for (let n = 1 + r() * 2 | 0; n--;) {
      let at = p;
      while (r() < .7) {
        const next = Object.values(at).filter(v => v && typeof v === 'object');
        if (!next.length) break;
        at = next[r() * next.length | 0] as Record<string, unknown>;
      }
      const keys = Object.keys(at);
      if (keys.length) at[keys[r() * keys.length | 0]] = structuredClone(junk[r() * junk.length | 0]);
    }
    let source = text(p);
    if (r() < .1) source = source.slice(0, r() * source.length | 0);
    const got = readPlate(source, sources);
    assert.equal(Object.keys(got).length, 1);
    if (got.plate) {
      drawn++;
      const s = layout(got.plate, 320);
      assert.doesNotMatch(JSON.stringify([s.marks, s.xTicks, s.yTicks, s.box]), /NaN|Infinity/, source);
      table(s);
    }
  }
  assert.ok(drawn > 500);
}, 10000);
