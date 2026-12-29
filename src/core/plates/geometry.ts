import { compile } from './expr';
import { SAMPLES, sampleX } from './schema';

import type { Axis, ChartPlate, FunctionPlate, PlateData, Positions } from './schema';

type Pair = [number, number];
type Anchor = 'start' | 'middle' | 'end';
export interface Stop {
  x: number; axis?: string; label: string; band?: Pair; row?: Pair;
  values: { i: number; label: string; text: string; y?: number; missing?: boolean }[];
}
export interface Mark {
  id: string; label: string; main: boolean; i: number; kind: 'line' | 'area' | 'bars' | 'points';
  d?: string; fill?: string; dots?: Pair[];
  /** The reader's own line, and the one it was a guess at. */
  guess?: boolean; answer?: boolean; hidden?: boolean;
  rects?: { x: number; y: number; width: number; height: number; main: boolean }[];
}
export interface Scene {
  width: number; height: number; box: { l: number; r: number; t: number; b: number };
  base: number; grid: number[]; axis: string; across: boolean; labels: { x?: string; y?: string };
  xTicks: { x: number; y?: number; text: string; lines?: string[]; anchor: Anchor }[];
  yTicks: { y: number; text: string }[];
  notes: { x: number; y: number; text: string; anchor: Anchor; quiet?: boolean }[];
  marks: Mark[]; stops: Stop[] | number[]; readingLines: number;
  positions?: Positions;
  /** Value to height, and back. Not where bars lie down. */
  Y?: (v: number) => number; V?: (y: number) => number;
  curve?: (i: number, positions: Positions) => string;
  stop?: (k: number, positions: Positions) => Stop;
}

type Point = [number, number | null];
type Words = { missing: string };
type Series<X extends number | string> = Omit<ChartPlate['series'][number], 'points'> & { points: [X, number | null][] };

export const TEXT = 12, LINE = 16, GAP = 8;
const wide = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/;
/** Close enough to set DM Sans at 12px, and the same on every machine. Slightly generous, so labels never touch. */
export const measure = (s: string, size = TEXT) => [...s].reduce((n, c) => n + (wide.test(c) ? 1 : /[MWmw@%]/.test(c) ? .88 : /[iljtf.,:;'|! ]/.test(c) ? .34 : .58), 0) * size;

export function wrap(text: string, max: number, lines = 2, size = TEXT) {
  const parts = text.match(/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uff60]|[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uff60]+\s*|\s+/g) ?? [];
  const out = [''];
  for (const part of parts) {
    if (out.at(-1) && measure(out.at(-1) + part.trimEnd(), size) > max) out.push('');
    out[out.length - 1] += part;
  }
  const set = out.map(l => l.trim()).filter(Boolean);
  const fits = set.length <= lines && set.every(l => measure(l, size) <= max);
  const cut = set.slice(0, lines).map((l, i) => {
    const more = i === lines - 1 && set.length > lines;
    if (!more && measure(l, size) <= max) return l;
    let s = l;
    while (s && measure(s + '…', size) > max) s = s.slice(0, -1).trimEnd();
    return s + '…';
  });
  return { lines: cut, fits };
}

/* ── Numbers ── */
const sign = (s: string) => s.replace('-', '−');
const group = (s: string) => { const [whole, rest] = s.split('.'); return (whole.replace('-', '').length > 4 ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole) + (rest ? '.' + rest : ''); };
const power = (n: number) => { const e = Math.floor(Math.log10(Math.abs(n)) + 1e-12), m = +(n / 10 ** e).toPrecision(3); return sign((m === 1 ? '' : m === -1 ? '-' : m + '×') + '10') + [...String(e)].map(c => c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join(''); };
/** A tick: all of an axis share their decimals. */
export function tickText(n: number, step?: number) {
  if (n && (Math.abs(n) >= 1e6 || Math.abs(n) < 1e-4)) return power(n);
  const places = step ? Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9) + (/^[^0]*2\.?5/.test(step.toExponential()) ? 1 : 0))) : 0;
  return sign(group(step ? n.toFixed(places) : String(+n.toPrecision(6))));
}
/** One notation per axis: where one mark needs a power of ten, all but 0 have one. */
const axisTexts = (at: number[], step?: number) => at.some(v => v && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4)) ? at.map(v => v ? power(v) : '0') : at.map(v => tickText(v, step));
/** A given value as it was given; a computed one to three figures. */
export function valueText(n: number, computed = false) {
  if (!Number.isFinite(n)) return '–';
  if (computed && Math.abs(n) < 5e-7) return '0';
  if (n && (Math.abs(n) >= 1e6 || Math.abs(n) < 1e-4)) return power(n);
  return sign(group(String(+n.toPrecision(computed ? 3 : 8))));
}
/** A slider's value, to the places its step has. */
export const paramText = (n: number, step: number) => tickText(n, Math.min(step, 1));

/* ── Scales ── */
const nice = (raw: number) => { const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].find(m => m * p >= raw * .999)! * p; };
export function ticks(min: number, max: number, count: number) {
  const step = nice((max - min) / Math.max(1, count)), out = [];
  // At adjacent floating-point values a tick index can be too large for i++ to advance.
  if (!(step > 0) || Math.max(Math.abs(min), Math.abs(max)) / step >= Number.MAX_SAFE_INTEGER) return { step: max - min, at: [min, max] };
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-9; i++) out.push(+(i * step).toPrecision(12) + 0);
  return { step, at: out };
}
export function logTicks(min: number, max: number, count: number): { at: number[]; step?: number } {
  const lo = Math.log10(min), hi = Math.log10(max), decades = hi - lo;
  const out: number[] = [], every = Math.max(1, Math.ceil(decades / count));
  const within = (v: number) => v >= min * (1 - 1e-9) && v <= max * (1 + 1e-9);
  for (const set of decades < 1 ? [[1, 2, 3, 4, 5, 6, 7, 8, 9]] : decades < 2.5 ? [[1, 2, 5], [1, 3], [1]] : [[1]]) {
    out.length = 0;
    for (let e = Math.floor(lo); e <= Math.ceil(hi); e++) if (e % every === 0) for (const m of set) if (within(m * 10 ** e)) out.push(+(m * 10 ** e).toPrecision(3));
    if (out.length <= count + 1) break;
  }
  if (out.length > count + 1) { const skip = Math.ceil(out.length / count); return { at: out.filter((_, i) => i % skip === 0) }; }
  // Less than one power on the axis: its ends are the only honest marks.
  return { at: out.length > 1 ? out : [min, max] };
}
/** Data ends to axis ends. Fixed ends stay; the others move out to the next tick, and equal values get room. */
export function domain([lo, hi]: Pair, axis: Partial<Axis>, { zero = false, pad = true, count = 4 } = {}): Pair {
  if (axis.log) {
    if (lo === hi) { lo /= 2; hi *= 2; }
    const down = 10 ** Math.floor(Math.log10(lo) + 1e-9), up = 10 ** Math.ceil(Math.log10(hi) - 1e-9);
    // Out to the next 1, 2 or 5, which wastes less paper than the next power.
    return [axis.min ?? ([5, 2, 1].map(m => m * down).find(v => v <= lo * 1.0000001) ?? down), axis.max ?? ([.2, .5, 1].map(m => m * up).find(v => v >= hi * .9999999) ?? up)];
  }
  // From 0 when that costs little, so a line's height means something too.
  if (zero || (lo > 0 && lo < hi * .45)) lo = Math.min(0, lo);
  if (zero) hi = Math.max(0, hi);
  if (lo === hi) { const room = Math.abs(lo) * .1 || 1; lo -= room; hi += room; }
  const a = axis.min ?? lo, b = axis.max ?? hi;
  if (!(a < b)) return axis.min !== undefined ? [a, a + 1] : [b - 1, b];
  const { step } = ticks(a, b, count);
  if (a.toPrecision(12) === b.toPrecision(12)) return [a, b];
  return [axis.min ?? (pad ? +(Math.floor(a / step + 1e-9) * step).toPrecision(12) : a), axis.max ?? (pad ? +(Math.ceil(b / step - 1e-9) * step).toPrecision(12) : b)];
}
const scale = ([a, b]: Pair, [c, d]: Pair, log = false): ((v: number) => number) => log ? v => c + (Math.log(v / a) / Math.log(b / a)) * (d - c) : v => c + (v - a) / (b - a) * (d - c);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** A path with a gap wherever a value is missing. */
export function linePath(points: Point[]) {
  let d = '', pen = false;
  for (const [x, y] of points) {
    if (y === null || !Number.isFinite(y)) { pen = false; continue; }
    d += (pen ? 'L' : 'M') + r1(x) + ' ' + r1(y);
    pen = true;
  }
  return d;
}
/** The runs between gaps, each closed down to `base`. */
export function areaPath(points: Point[], base: number) {
  let d = '', run: Pair[] = [];
  const close = () => { if (run.length > 1) d += 'M' + r1(run[0][0]) + ' ' + r1(base) + run.map(p => 'L' + r1(p[0]) + ' ' + r1(p[1])).join('') + 'L' + r1(run.at(-1)![0]) + ' ' + r1(base) + 'Z'; run = []; };
  for (const p of points) { if (p[1] === null || !Number.isFinite(p[1])) close(); else run.push([p[0], p[1]]); }
  close();
  return d;
}

/* ── The frame both types share ── */
export const plotHeight = (width: number) => Math.round(Math.min(300, Math.max(176, width * .5)));
/** How many marks a value axis of this height can carry. The axis ends on one of them, so `domain` is asked for the same number. */
const yCount = (plate: PlateData, width: number) => Math.max(2, Math.round((plotHeight(width) - (plate.y.label ? 28 : 8) - (plate.x.label ? 42 : 22)) / 48));
function frame(plate: PlateData, width: number, yDomain: Pair, { below = LINE + 6, top = plate.y.label ? LINE + 12 : GAP } = {}) {
  const height = plotHeight(width), count = yCount(plate, width);
  const { at, step } = plate.y.log ? logTicks(...yDomain, count) : ticks(...yDomain, count);
  const texts = axisTexts(at, step);
  const l = Math.ceil(Math.max(...texts.map(t => measure(t))) + GAP + 2);
  const box = { l, r: width - GAP, t: top, b: height - below - (plate.x.label ? LINE + 4 : 0) };
  const Y = scale(yDomain, [box.b, box.t], plate.y.log);
  const [low, high] = yDomain, V = (y: number) => { const t = (box.b - y) / (box.b - box.t); return plate.y.log ? low * (high / low) ** t : low + (high - low) * t; };
  const base = r1(plate.y.log ? box.b : Y(Math.min(Math.max(0, yDomain[0]), yDomain[1])));
  return { width, height, box, Y, V, base, axis: `M${box.l} ${base}H${box.r}`,
    grid: at.map(v => r1(Y(v))), yTicks: at.map((v, i) => ({ y: r1(Y(v)), text: texts[i] })), labels: { x: plate.x.label, y: plate.y.label } };
}
function xAxis(plate: PlateData, xDomain: Pair, box: Scene['box']) {
  const X = scale(xDomain, [box.l, box.r], plate.x.log);
  const make = (n: number) => plate.x.log ? logTicks(...xDomain, n) : ticks(...xDomain, n);
  let n = 6, found, set: { x: number; text: string }[];
  // As many as stand clear of each other.
  do {
    found = make(n);
    const texts = axisTexts(found.at, found.step);
    set = found.at.map((v, i) => ({ x: r1(X(v)), text: texts[i] }));
  } while (--n > 1 && set.some((t, i) => i && t.x - set[i - 1].x < (measure(t.text) + measure(set[i - 1].text)) / 2 + 12));
  // A label at the frame's end stays on the paper.
  return { X, xTicks: set.map(t => ({ ...t, anchor: t.x + measure(t.text) / 2 > box.r + GAP ? 'end' as const : 'middle' as const })) };
}
export const readingLines = (stops: Stop[], width: number) => Math.min(3, Math.max(1, Math.ceil(Math.max(0, ...stops.map(s => measure(readingText(s)))) / width)));

/* ── Function plots ── */
/** Five of the samples, end to end. */
export const SAMPLED = [0, 60, 120, 180, 240];
export function valueRange(plate: FunctionPlate, functions: ReturnType<typeof compile>[]): Pair {
  if (!plate.params.length && plate.y.min !== undefined && plate.y.max !== undefined) return [plate.y.min, plate.y.max];
  const { params } = plate, N = params.length && params.length <= 2 ? SAMPLES : 61;
  const xs = Array.from({ length: N }, (_, i) => sampleX(plate.x, i / (N - 1)));
  const drawable = (v: number) => Number.isFinite(v) && (!plate.y.log || v > 0);
  const collect = (at: Positions) => functions.flatMap(fn => xs.map(x => fn(x, at)).filter(drawable));
  const own = Object.fromEntries(params.map(p => [p.id, p.value]));
  const values = collect(own).sort((a, b) => a - b);
  // A pole reaches as far as the grid happens to catch it. Leave out what stands far beyond the middle 96%.
  const q = (t: number) => values[Math.round((values.length - 1) * t)];
  const middle = q(.98) - q(.02) || Math.abs(q(.98)) || 1;
  const lo = q(.02) - values[0] > 4 * middle ? q(.02) - middle / 2 : values[0];
  const hi = values.at(-1)! - q(.98) > 4 * middle ? q(.98) + middle / 2 : values.at(-1)!;
  let [a, b] = [lo, hi];
  // Every end and default of every slider, so the axis holds still under the hand.
  const levels = params.map(p => [...new Set([p.min, p.value, p.max])]);
  const walk = (i: number, at: Positions) => {
    if (i === levels.length) { for (const v of collect(at)) { if (v < a) a = v; if (v > b) b = v; } return; }
    for (const v of levels[i]) walk(i + 1, { ...at, [params[i].id]: v });
  };
  walk(0, {});
  // Keep bounded slider peaks even when the default curve is much flatter.
  if (params.length && !plate.y.log && b - a <= 4 * (hi - lo)) return [a, b];
  // But the plate as it opens still fills at least a quarter of its frame.
  if (plate.y.log) return [Math.max(a, lo / 1e3), Math.min(b, hi * 1e3)];
  const room = (hi - lo || Math.abs(hi) || 1) * 1.5;
  return [Math.max(a, lo - room), Math.min(b, hi + room)];
}
function layoutFunction(plate: FunctionPlate, width: number): Scene {
  const names = plate.params.map(p => p.id), functions = plate.curves.map(c => compile(c.expr, names));
  const xDomain: Pair = [plate.x.min!, plate.x.max!];
  const range = valueRange(plate, functions);
  const axis = { ...plate.y };
  // Allow modest slider overshoot. Preserve deliberate windows on poles and unbounded tails.
  if (plate.params.length && !axis.log) {
    const room = ((axis.max ?? range[1]) - (axis.min ?? range[0])) / 4;
    if (axis.max !== undefined && range[1] > axis.max && range[1] - axis.max <= room) delete axis.max;
    if (axis.min !== undefined && range[0] < axis.min && axis.min - range[0] <= room) delete axis.min;
  }
  const f = frame(plate, width, domain(range, axis, { count: yCount(plate, width) }));
  const { X, xTicks } = xAxis(plate, xDomain, f.box);
  const xs = Float64Array.from({ length: SAMPLES }, (_, i) => sampleX(plate.x, i / (SAMPLES - 1))), px = [...xs].map(X);
  const { t, b } = f.box, far = b - t;
  const y = (v: number) => { if (!Number.isFinite(v) || (plate.y.log && v <= 0)) return null; const at = f.Y(v); return at < t - far ? t - far : at > b + far ? b + far : at; };
  const row = (i: number, at: Positions) => { const out: Point[] = []; for (let k = 0; k < SAMPLES; k++) out.push([px[k], y(functions[i](xs[k], at))]); return out; };
  const curve = (i: number, at: Positions) => {
    const points = row(i, at);
    // Two neighbours far apart are a steep line when the curve passes between them, and a pole when it doesn't.
    for (let k = SAMPLES - 1; k > 0; k--) {
      const a = points[k - 1][1], c = points[k][1];
      if (a === null || c === null || Math.abs(a - c) < far / 2) continue;
      const m = y(functions[i]((xs[k - 1] + xs[k]) / 2, at));
      if (m === null || m < Math.min(a, c) - 1 || m > Math.max(a, c) + 1 || (Math.abs(a - c) >= 2 * far)) points.splice(k, 0, [px[k], null]);
    }
    return linePath(points);
  };
  const positions = Object.fromEntries(plate.params.map(p => [p.id, p.at]));
  /** Read at one of the samples. Computed when asked, since the sliders move. */
  const stop = (k: number, at: Positions) => ({ x: r1(px[k]), axis: plate.x.label ?? 'x', label: valueText(xs[k], true), values: plate.curves.map((c, i) => {
    const v = functions[i](xs[k], at), at_ = y(v);
    return { i, label: c.label, text: valueText(v, true), y: at_ === null || at_ < t || at_ > b ? undefined : r1(at_) };
  }) });
  const stops = Array.from({ length: SAMPLES }, (_, k) => k);
  return { ...f, xTicks, across: false, notes: [], curve, stop, stops, positions,
    readingLines: readingLines(SAMPLED.map(k => stop(k, positions)), width),
    marks: plate.curves.map((c, i) => ({ id: c.id, label: c.label, main: c.main, i, kind: 'line', d: curve(i, positions) })) };
}

/* ── Charts ── */
const extent = (values: number[]): Pair => [Math.min(...values), Math.max(...values)];
function layoutBars(plate: ChartPlate, width: number, words: Words): Scene {
  const series = plate.series as Series<string>[], names = [...new Set(series.flatMap(s => s.points.map(p => p[0])))];
  const byName = series.map(s => new Map(s.points));
  const yDomain = domain(extent(series.flatMap(s => s.points.map(p => p[1]).filter(v => v !== null))), plate.y, { zero: true, count: yCount(plate, width) });
  const main = (s: Series<string>, name: string) => plate.highlight ? name === plate.highlight : s.main;
  const stopsAt = (place: (k: number) => Pick<Stop, 'x' | 'row' | 'band'>) => names.map((name, k) => ({ ...place(k), label: name, values: series.map((s, i) => {
    const v = byName[i].get(name);
    return { i, label: s.label, text: v === null || v === undefined ? words.missing : valueText(v), missing: v === null || v === undefined };
  }) }));
  const probe = frame(plate, width, yDomain), room = (probe.box.r - probe.box.l) / names.length;
  const set = names.map(name => wrap(name, room - 6));
  if (set.every(l => l.fits)) {
    const rows = Math.max(...set.map(l => l.lines.length));
    const f = frame(plate, width, yDomain, { below: rows * LINE + 6 });
    const { l, r } = f.box, band = (r - l) / names.length, bar = Math.min(48, band * .72 / series.length), notes: Scene['notes'] = [];
    const single = series.length === 1 && names.length <= 12;
    const marks: Mark[] = series.map((s, i) => ({ id: s.id, label: s.label, main: s.main, i, kind: 'bars', rects: names.flatMap((name, k) => {
      const v = byName[i].get(name), x = l + band * (k + .5) + (i - series.length / 2) * bar;
      if (v === undefined || v === null) { notes.push({ x: r1(x + bar / 2), y: f.base - 6, text: '–', anchor: 'middle', quiet: true }); return []; }
      const y = f.Y(Math.min(Math.max(v, yDomain[0]), yDomain[1])), top = Math.min(y, f.base), text = valueText(v);
      if (single && measure(text) <= band - 4) notes.push({ x: r1(x + bar / 2), y: r1(v < 0 ? Math.max(y, f.base) + 14 : top - 6), text, anchor: 'middle' });
      return [{ x: r1(x + 1), y: r1(top), width: r1(bar - 2), height: r1(Math.max(1, Math.abs(y - f.base))), main: main(s, name) }];
    }) }));
    // Where every bar carries its number, the grid would only repeat it.
    const labelled = single && notes.length === names.length && !notes.some(n => n.quiet);
    const stops = stopsAt(k => ({ x: r1(l + band * (k + .5)), band: [r1(l + band * k), r1(l + band * (k + 1))] }));
    return { ...f, across: false, grid: labelled ? [] : f.grid, notes, marks, stops, readingLines: readingLines(stops, width),
      xTicks: set.map(({ lines }, k) => ({ x: r1(l + band * (k + .5)), text: lines[0], lines, anchor: 'middle' })) };
  }
  // Names too long to stand under their bars get a line of their own, and the bars lie down.
  const bar = series.length > 3 ? 8 : series.length > 1 ? 10 : 14, first = plate.y.label ? LINE + 8 : 2;
  const labels = names.map(name => wrap(name, width - 2).lines);
  const values = series.flatMap(s => s.points.map(p => p[1] === null ? words.missing : valueText(p[1])));
  const right = Math.ceil(Math.max(...values.map(v => measure(v)))) + GAP;
  const X = scale(yDomain, [yDomain[0] < 0 ? right : 0, width - right]), base = r1(X(0)), notes: Scene['notes'] = [], xTicks: Scene['xTicks'] = [], places: Pair[] = [];
  let axis = '';
  let y = first;
  const rects = series.map<NonNullable<Mark['rects']>>(() => []);
  names.forEach((name, k) => {
    const top = y;
    xTicks.push({ x: 0, y: y + 12, text: labels[k][0], lines: labels[k], anchor: 'start' });
    y += labels[k].length * LINE + 2;
    series.forEach((s, i) => {
      const v = byName[i].get(name), at = y + (bar + 2) * i;
      if (v === undefined || v === null) { notes.push({ x: base + 6, y: at + bar / 2 + 4, text: words.missing, anchor: 'start', quiet: true }); return; }
      const end = X(Math.min(Math.max(v, yDomain[0]), yDomain[1]));
      rects[i].push({ x: r1(Math.min(base, end)), y: at, width: r1(Math.max(1, Math.abs(end - base))), height: bar, main: main(s, name) });
      if (series.length === 1) notes.push({ x: r1(v < 0 ? end - 6 : end + 6), y: at + bar / 2 + 4, text: valueText(v), anchor: v < 0 ? 'end' : 'start' });
    });
    // The zero line stands beside the bars only, clear of the names above them.
    axis += `M${base} ${y - 2}V${y + (bar + 2) * series.length}`;
    y += (bar + 2) * series.length + 10;
    places.push([top, y]);
  });
  const stops = stopsAt(k => ({ x: base, row: places[k] }));
  return { width, height: y - 4, box: { l: 0, r: width, t: first, b: y - 8 }, base, axis, across: true, grid: [], yTicks: [], xTicks, notes, stops,
    labels: { y: plate.y.label }, readingLines: readingLines(stops, width),
    marks: series.map((s, i) => ({ id: s.id, label: s.label, main: s.main, i, kind: 'bars', rects: rects[i] })) };
}
function layoutXY(plate: ChartPlate, width: number, words: Words): Scene {
  const series = plate.series as Series<number>[], mark = plate.mark as Exclude<ChartPlate['mark'], 'bar'>, all = series.flatMap(s => s.points), known = all.filter(p => p[1] !== null);
  const xs = extent(all.map(p => p[0]));
  const xDomain = domain(xs, plate.x, { pad: mark === 'scatter' });
  // Lines start and end at their data. Only an axis with one x, or a scatter, needs air.
  if (mark !== 'scatter' && !plate.x.log && xs[0] !== xs[1]) { xDomain[0] = plate.x.min ?? xs[0]; xDomain[1] = plate.x.max ?? xs[1]; }
  const f = frame(plate, width, domain(extent(known.map(p => p[1]!)), plate.y, { zero: mark === 'area', count: yCount(plate, width) }));
  const { X, xTicks } = xAxis(plate, xDomain, f.box);
  const inX = (x: number) => x >= xDomain[0] && x <= xDomain[1];
  const places = [...new Set(known.map(p => p[0]))].filter(inX).sort((a, b) => a - b);
  const at = series.map(s => { const m = new Map<number, (number | null)[]>(); for (const [x, y] of s.points) m.set(x, [...(m.get(x) ?? []), y]); return m; });
  const { t, b } = f.box;
  const stops = places.map(x => ({ x: r1(X(x)), axis: plate.x.label ?? 'x', label: valueText(x), values: series.flatMap<Stop['values'][number]>((s, i) => {
    const found = at[i].get(x);
    if (!found) return [];
    const real = found.filter(v => v !== null);
    if (!real.length) return [{ i, label: s.label, text: words.missing, missing: true }];
    const y = f.Y(real[0]);
    return [{ i, label: s.label, text: real.slice(0, 3).map(v => valueText(v)).join(', ') + (real.length > 3 ? '…' : ''), y: y < t - 1 || y > b + 1 ? undefined : r1(y) }];
  }) }));
  return { ...f, xTicks, across: false, notes: [], stops, readingLines: readingLines(stops, width), marks: series.map((s, i) => {
    const points = s.points.map<Point>(([x, y]) => [X(x), y === null ? null : f.Y(y)]);
    const shown = points.filter((p, k) => p[1] !== null && inX(s.points[k][0]) && p[1] >= t - 1 && p[1] <= b + 1).map<Pair>(p => [r1(p[0]), r1(p[1]!)]);
    if (mark === 'scatter') return { id: s.id, label: s.label, main: s.main, i, kind: 'points', dots: shown };
    // A point with gaps on both sides has no line to be seen by.
    const alone = points.filter((p, k) => p[1] !== null && (points[k - 1]?.[1] ?? null) === null && (points[k + 1]?.[1] ?? null) === null).map<Pair>(p => [r1(p[0]), r1(p[1]!)]);
    return { id: s.id, label: s.label, main: s.main, i, kind: mark, d: linePath(points), ...(mark === 'area' && { fill: areaPath(points, f.base) }), dots: s.points.length <= 12 ? shown : alone };
  }) };
}

export function layout(plate: PlateData, width: number, words = { missing: 'Not reported' }) {
  if (plate.type === 'compare' || plate.type === 'timeline') throw new Error('Study plates use text layout');
  if (plate.type === 'svg') throw new Error('SVG illustrations have their own viewBox');
  if (plate.type === 'flow' || plate.type === 'concept') throw new Error('Use flowLayout for flowcharts');
  const w = Math.max(240, Math.round(width));
  return plate.type === 'function' ? layoutFunction(plate, w) : plate.mark === 'bar' ? layoutBars(plate, w, words) : layoutXY(plate, w, words);
}

/* ── Reading ── */
/** The stop nearest a pointer. `y` matters only where bars lie down. */
export function nearestStop(scene: Scene, x: number, y: number) {
  if (scene.across) { const k = (scene.stops as Stop[]).findIndex(s => y < s.row![1]); return k < 0 ? scene.stops.length - 1 : k; }
  if (typeof scene.stops[0] === 'number') return Math.min(SAMPLES - 1, Math.max(0, Math.round((x - scene.box.l) / (scene.box.r - scene.box.l) * (SAMPLES - 1))));
  const stops = scene.stops as Stop[];
  return stops.reduce((best, s, k) => Math.abs(s.x - x) < Math.abs(stops[best].x - x) ? k : best, 0);
}
export const stopAt = (scene: Scene, k: number, positions = scene.positions): Stop => {
  const entry = scene.stops[k];
  return typeof entry === 'number' ? scene.stop!(entry, positions!) : entry;
};
/** One line, the same for the eye, a screen reader and the test. */
export const readingText = ({ axis, label, values }: Stop) => (axis ? axis + ' ' : '') + label + ': ' + values.map(v => v.label + ' ' + v.text).join(' · ');

/** The hidden table. At most 60 rows: every kth, and the caption says so. */
export function table(scene: Scene, positions?: Positions, limit = 60) {
  const all = typeof scene.stops[0] === 'number' ? (scene.stops as number[]).filter(k => k % 24 === 0) : scene.stops.map((_, k) => k);
  const every = Math.ceil(all.length / limit), kept = all.filter((_, i) => i % every === 0);
  const rows = kept.map(k => stopAt(scene, k, positions));
  return { total: all.length, shown: rows.length, rows: rows.map(s => ({ label: s.label, cells: scene.marks.filter(m => !m.hidden).map(m => s.values.find(v => v.i === m.i)?.text ?? '–') })) };
}
