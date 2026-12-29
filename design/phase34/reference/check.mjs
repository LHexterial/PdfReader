/* node design/phase34/reference/check.mjs   (add --write to accept new golden scenes after looking at them on the board) */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { compile } from '../../phase32/reference/expr.mjs';
import { formatSource, readPlate, summarise, withPositions, sourceIndex } from './schema.mjs';
import { mapCites, platesIn, recentPlates, replacePlate } from './fences.mjs';
import { domain, layout, logTicks, measure, nearestStop, readingText, stopAt, table, tickText, ticks, valueText, wrap } from './geometry.mjs';
import { broken, good, later, sources } from './fixtures.mjs';
import { barFill } from './marks.mjs';
import { figureRules, plateExamples } from './instructions.mjs';

const text = v => typeof v === 'string' ? v : JSON.stringify(v);
const plate = name => { const r = readPlate(text(good[name]), sources); assert.ok(r.plate, name + ': ' + r.problems); return r.plate; };
const scene = (name, width = 560) => layout(plate(name), width);
const all = Object.keys(good);
const rng = seed => () => (seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6d2b79f5 | 0, ((seed ^ seed >>> 14) >>> 0) / 4294967296);

test('every good plate is read, every broken one says where', () => {
  for (const name of all) plate(name);
  for (const [name, source, reason] of broken) { const { plate, problems, later } = readPlate(text(source), sources); assert.ok(!plate && !later, name); assert.match(problems.join('\n'), new RegExp(reason.replaceAll('.', '\\.')), name); }
  for (const [name, source, why] of later) assert.deepEqual(readPlate(text(source), sources), { later: why }, name);
});
test('only a supplied source makes it "from the paper"', () => {
  assert.equal(plate('line').origin, 'paper'); assert.deepEqual(plate('line').cites, [1]);
  assert.equal(readPlate(text(good.line), []).plate.origin, 'illustration');
  assert.equal(readPlate(text({ ...good.line, cites: ['s9'] }), sources).plate.origin, 'illustration');
  assert.equal(readPlate(text({ ...good.line, cites: ['p. 90'] }), sources).plate.origin, 'illustration');
  assert.deepEqual(plate('read').cites, [1]); assert.equal(plate('read').approximate, true);
  assert.equal(sourceIndex('s0', sources), -1);
});
test('one clay mark at most', () => {
  const two = { ...good.line, series: good.line.series.map(s => ({ ...s, main: true })) };
  assert.deepEqual(readPlate(text(two), sources).plate.series.map(s => s.main), [true, false]);
  assert.equal(readPlate(text({ ...good.bar, series: [{ ...good.bar.series[0], main: true }] }), sources).plate.series[0].main, false);
});
test('slider positions live beside the default', () => {
  const moved = withPositions(text(good.function), { n: 50, d: .6 });
  const { plate: p } = readPlate(moved);
  assert.deepEqual(p.params.map(q => [q.value, q.at]), [[12, 50], [.6, .6]]);
  assert.equal(withPositions(moved, { n: 12 }), text(good.function));
  assert.equal(readPlate(moved.replace('"at":50', '"at":900')).plate.params[0].at, 60);
  assert.equal(readPlate(moved.replace('"at":50', '"at":"x"')).plate.params[0].at, 12);
});
test('the source reads well and says the same', () => {
  for (const name of all) assert.deepEqual(JSON.parse(formatSource(text(good[name]))), good[name]);
  assert.match(formatSource(text(good.line)), /\n  "x": \{ "label": "days" \},\n/); assert.equal(formatSource('{"v":'), '{"v":'); assert.equal(formatSource('{"a":"x\\n y"}'), '{\n  "a": "x\\n y"\n}');
});
test('fences: found, replaced, their citations renumbered', () => {
  const t = 'A\n```plate\n{"title":"\\"cites\\": [\\"s1\\"]","cites": ["s3", "s1","s9"]}\n```\nB [s3]\n```plate\n{"v":1';
  assert.deepEqual(platesIn(t).map(p => p.closed), [true, false]);
  assert.equal(mapCites(platesIn(t)[0].source, id => ({ s3: 's1', s1: 's2' })[id]), '{"title":"\\"cites\\": [\\"s1\\"]","cites": ["s1","s2"]}');
  assert.match(replacePlate(t, 0, '{"x":1}\n'), /^A\n```plate\n\{"x":1\}\n```\nB/); assert.equal(replacePlate(t, 1, 'x'), t);
  assert.equal(replacePlate(t, 0, '{"a":"$&$1"}').includes('"$&$1"'), true);
  assert.deepEqual(platesIn('```plate\n{}\n````\n'), [{ index: 0, source: '{}', closed: true }]);
  assert.deepEqual(platesIn('````md\n```plates\n```\n````'), []);
  const quoted = '````md\n```plate\n{}\n```\n````';
  assert.deepEqual(platesIn(quoted), []);
  assert.equal(replacePlate(quoted, 0, 'new'), quoted);
  const line = s => '[' + s + ']', f = n => '```plate\n' + n + '\n```';
  assert.deepEqual(recentPlates([f(1) + '\n' + f(2), f(3), 'x', f(4)], line), ['[1]\n' + f(2), f(3), 'x', f(4)]);
});
test('numbers read the same in both languages', () => {
  assert.deepEqual([tickText(-0.5, .5), tickText(1, .25), tickText(2019, 1), tickText(20000, 5000), tickText(2e6, 1e6), tickText(0, .5), tickText(1e-5)], ['−0.5', '1.00', '2019', '20,000', '2×10⁶', '0.0', '10⁻⁵']);
  assert.deepEqual([valueText(394), valueText(.123456, true), valueText(95263072), valueText(NaN), valueText(-1234567.8), valueText(1e-9, true), valueText(12345.678)], ['394', '0.123', '9.53×10⁷', '–', '−1.23×10⁶', '0', '12,345.678']);
});
test('adjacent floating-point bounds keep a finite tick count and distinct ends', () => {
  const ends = [1, 1 + Number.EPSILON];
  assert.deepEqual(ticks(...ends, 4).at, ends);
  assert.deepEqual(domain(ends, {}), ends);
});
test('axes', () => {
  assert.deepEqual(ticks(0, 1, 4).at, [0, .25, .5, .75, 1]); assert.deepEqual(ticks(-1, 2, 6).at, [-1, -.5, 0, .5, 1, 1.5, 2]);
  assert.deepEqual(logTicks(1, 1000, 5).at, [1, 10, 100, 1000]); assert.deepEqual(logTicks(1, 20, 5).at, [1, 2, 5, 10, 20]); assert.deepEqual(logTicks(2.2, 2.4, 4).at, [2.2, 2.4]);
  assert.deepEqual(domain([26, 394], {}, { zero: true }), [0, 400]); assert.deepEqual(domain([5, 5], {}), [4.4, 5.6].map((v, i) => domain([5, 5], {})[i])); assert.ok(domain([0, 0], {})[0] < 0);
  assert.deepEqual(domain([942, 95263072], { log: true }), [500, 1e8]);
  // The axis stays where it is, whatever the sliders do.
  const p = plate('function'), at50 = layout({ ...p, params: p.params.map(q => ({ ...q, at: q.max })) }, 560);
  assert.deepEqual(at50.yTicks, layout(p, 560).yTicks); assert.notEqual(at50.marks[1].d, layout(p, 560).marks[1].d);
});
test('a missing value is a gap, and is said', () => {
  const s = scene('gaps');
  assert.equal(s.marks[0].d.match(/M/g).length, 4); assert.equal(s.stops.length, 9);
  const l = scene('line'), last = l.stops.at(-1);
  assert.equal(readingText(last), 'days 7: with pauses 64 · without Not reported');
  assert.deepEqual(table(l).rows.at(-1).cells, ['64', 'Not reported']);
  assert.equal(readingText(scene('bar').stops[3]), 'Unknown: readers Not reported');
  assert.ok(scene('bar').notes.some(n => n.quiet)); assert.equal(scene('bar').marks[0].rects.length, 3);
});
test('all six series retain distinct fills without colour, including the main one', () => {
  const marks = scene('groups').marks;
  assert.equal(new Set(marks.map(m => barFill(m.i, 'key'))).size, 6);
  assert.equal(barFill(marks.find(m => m.main).i, 'key'), 'url(#keyh3)');
});
test('bars start at zero', () => {
  const s = layout(readPlate(text({ ...good.bar, y: { min: 20 } }), []).plate, 560);
  assert.equal(s.yTicks[0]?.text ?? '0', '0');
  for (const m of [...scene('signs').marks, ...scene('groups').marks]) for (const r of m.rects) assert.ok(r.height >= 1 && r.width > 2);
  const signs = scene('signs'); assert.ok(signs.marks[0].rects.every(r => Math.abs(r.y - signs.base) < .2 || Math.abs(r.y + r.height - signs.base) < .2));
});
test('long names lie down instead of colliding', () => {
  assert.equal(scene('names', 560).across, true); assert.equal(scene('bar', 560).across, false); assert.equal(scene('bar', 320).across, false);
  assert.deepEqual(wrap('一二三四五六七八', 48), { lines: ['一二三四', '五六七八'], fits: true }); assert.match(wrap('A considerably longer name', 60).lines[1], /…$/);
});
test('nothing leaves the paper and no two axis labels touch, at every width', () => {
  for (const name of all) for (const width of [240, 280, 320, 400, 560, 720, 960]) {
    const s = scene(name, width), where = name + ' at ' + width;
    assert.ok(s.height >= 60 && s.box.r - s.box.l > 120, where);
    for (const [i, t] of s.xTicks.entries()) {
      if (s.across) continue;
      const w = Math.max(...(t.lines ?? [t.text]).map(l => measure(l))), left = t.anchor === 'end' ? t.x - w : t.x - w / 2, p = s.xTicks[i - 1];
      assert.ok(left >= -1 && left + w <= width + 1, where + ': ' + t.text);
      if (p && !t.lines && t.anchor !== 'end') assert.ok(t.x - p.x >= (w + measure(p.text)) / 2 + 4, where + ': ' + p.text + ' ' + t.text);
    }
    for (const [i, t] of s.yTicks.entries()) { assert.ok(measure(t.text) <= s.box.l, where); if (i) assert.ok(Math.abs(t.y - s.yTicks[i - 1].y) >= 14, where + ': ' + t.text); }
    for (const n of s.notes) { const w = measure(n.text), l = n.anchor === 'middle' ? n.x - w / 2 : n.anchor === 'end' ? n.x - w : n.x; assert.ok(l >= -1 && l + w <= width + 1, where + ': note ' + n.text); }
    assert.ok(!JSON.stringify(s.marks).match(/NaN|Infinity|null/), where);
    const k = nearestStop(s, width / 2, s.height / 2); assert.ok(stopAt(s, k).values.length, where); assert.ok(readingText(stopAt(s, k)).length > 2);
    assert.ok(table(s).shown <= 60);
  }
});
test('a pole is not a line, and does not flatten the rest', () => {
  const s = scene('pole'); assert.ok(s.marks[0].d.match(/M/g).length >= 2); assert.ok(s.marks[1].d.match(/M/g).length >= 3);
  assert.ok(Math.abs(Number(s.yTicks.at(-1).text.replace('−', '-'))) < 200, s.yTicks.at(-1).text);
});
test('20,000 formulas give a number or a formula error', () => {
  const r = rng(7), parts = ['x', 'a', '2', '.5', 'pi', '+', '-', '*', '/', '^', '(', ')', ',', 'sin(', 'max(', 'ln(', 'q', ' ', '1e9'];
  for (let i = 0; i < 20000; i++) { const s = Array.from({ length: 1 + r() * 12 | 0 }, () => parts[r() * parts.length | 0]).join(''); try { assert.equal(typeof compile(s, ['a'])(1, { a: 2 }), 'number'); } catch (e) { assert.equal(e.constructor.name, 'FormulaError', s + ': ' + e); } }
});
test('10,000 damaged plates never throw and never draw partly', () => {
  const r = rng(11), junk = [null, -1, 0, 1e300, 'x', '', [], {}, true, [[1]], 'a'.repeat(200), '__proto__', 1e-300]; let drawn = 0;
  for (let i = 0; i < 10000; i++) {
    const p = structuredClone(good[all[i % all.length]]);
    for (let n = 1 + r() * 2 | 0; n--;) { let at = p; while (r() < .7) { const next = Object.values(at).filter(v => v && typeof v === 'object'); if (!next.length) break; at = next[r() * next.length | 0]; } const keys = Object.keys(at); if (keys.length) at[keys[r() * keys.length | 0]] = structuredClone(junk[r() * junk.length | 0]); }
    let source = text(p); if (r() < .1) source = source.slice(0, r() * source.length | 0);
    const got = readPlate(source, sources); assert.equal(Object.keys(got).length, 1);
    if (got.plate) { drawn++; const s = layout(got.plate, 320); assert.ok(!/NaN|Infinity/.test(JSON.stringify([s.marks, s.xTicks, s.yTicks, s.box])), source); table(s); }
  }
  assert.ok(drawn > 500, String(drawn));
});
test('what the model is shown is itself drawable', () => {
  for (const p of Object.values(plateExamples)) assert.ok(readPlate(text(p), sources).plate);
  assert.equal(platesIn(figureRules).length, Object.keys(plateExamples).length); assert.doesNotMatch(figureRules, /\b(flow|concept|timeline|compare)\b/);
  assert.match(summarise(plate('line')), /^\[line chart “Recall by delay”: with pauses, without\]$/);
});
test('fast enough: a slider step, and the first picture', () => {
  const { y: _, ...free } = good.five, p = readPlate(text(free)).plate; layout(p, 560); let t = performance.now(); for (let i = 0; i < 20; i++) layout(p, 560); const first = (performance.now() - t) / 20;
  const s = layout(p, 560); t = performance.now(); for (let k = 0; k < 200; k++) for (let i = 0; i < 5; i++) s.curve(i, { ...s.positions, k: .1 + k / 250 }); const step = (performance.now() - t) / 200;
  console.log(`  first picture ${first.toFixed(1)} ms, slider step ${step.toFixed(2)} ms (5 curves, 241 points)`); assert.ok(first < 50 && step < 4);
});
test('golden scenes', () => {
  const file = new URL('golden.json', import.meta.url);
  const now = Object.fromEntries(all.map(name => { const { curve, stop, stops, ...s } = scene(name); return [name, JSON.parse(JSON.stringify({ ...s, stops: typeof stops[0] === 'number' ? stops.length : stops, table: table(scene(name)) }))]; }));
  if (process.argv.includes('--write') || !existsSync(file)) writeFileSync(file, JSON.stringify(now, null, 1) + '\n');
  assert.deepEqual(now, JSON.parse(readFileSync(file, 'utf8')));
});

test('mixed units and slider peaks from the model review', () => {
  const series = [{ id: 'a', label: 'results', points: [['Gain, %', 41.8], ['Benchmark passages', 1200]] }];
  assert.match(readPlate(text({ ...good.bar, series, highlight: undefined })).problems.join(), /mixed units/);
  const bell = { v: 1, type: 'function', title: 'Density', x: { min: -8, max: 8 }, y: { min: 0, max: 1.2 },
    params: [{ id: 's', label: 'sigma', min: .3, max: 4, value: 1, step: .1 }],
    curves: [{ id: 'f', label: 'Normal', expr: 'exp(-x^2/(2*s^2))/(s*sqrt(2*pi))' }] };
  const p = readPlate(text(bell)).plate;
  const s = layout(p, 420);
  assert.ok(s.Y(1 / (.3 * Math.sqrt(2 * Math.PI))) >= s.box.t);
  assert.deepEqual(s.yTicks, layout(readPlate(text({ ...bell, params: [{ ...bell.params[0], at: .3 }] })).plate, 420).yTicks);
});
