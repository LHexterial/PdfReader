export interface Axis { label?: string; log: boolean; min?: number; max?: number }
export interface Param { id: string; label: string; min: number; max: number; step: number; value: number; at: number }
interface Common { v: 1; title: string; caption?: string; origin: 'paper' | 'illustration'; cites: number[]; approximate: boolean; x: Axis; y: Axis }
export interface FunctionPlate extends Common { type: 'function'; params: Param[]; curves: { id: string; label: string; expr: string; main: boolean }[] }
export interface ChartPlate extends Common { type: 'chart'; mark: 'line' | 'bar' | 'scatter' | 'area'; highlight?: string;
  series: { id: string; label: string; main: boolean; points: [x: number | string, y: number | null][] }[] }
interface GraphData extends Common {
  direction: 'down' | 'right' | 'left' | 'up';
  nodes: { id: string; label: string; kind: 'step' | 'decision' | 'end'; cites: number[]; main: boolean }[];
  edges: { from: string; to: string; label?: string; dashed: boolean; cites: number[] }[];
}
export type FlowPlate = GraphData & { type: 'flow' };
export type ConceptPlate = GraphData & { type: 'concept' };
export type GraphPlate = FlowPlate | ConceptPlate;
export type SvgPlate = Common & { type: 'svg' } & ParsedSvg;
export interface TimelinePlate extends Common {
  type: 'timeline'; notToScale: boolean;
  events: { when: string; at: number; label: string; cites: number[]; main: boolean }[];
}
export type Cell = { text: string | null; cites: number[] };
export interface ComparePlate extends Common {
  type: 'compare'; columns: string[]; rows: { label: string; cells: Cell[]; cites: number[] }[];
}
export type PlateData = TimelinePlate | ComparePlate | FunctionPlate | ChartPlate | GraphPlate | SvgPlate;
export type PlateResult = { plate: PlateData; problems?: undefined; later?: undefined }
  | { problems: string[]; plate?: undefined; later?: undefined } | { later: 'version' | 'type'; plate?: undefined; problems?: undefined };
export type Positions = Readonly<Record<string, number>>;

/*
 * The plate format supported by the reader.
 *
 * It narrows design/phase32/reference/plate.mjs to the supported types, and adds what drawing them needed:
 *   - `later`: a plate from a newer version, or of a type a later phase draws. Not an error, so no correction is asked for.
 *   - `at`: where the reader left a slider. `value` stays the author's default, so Reset works for good.
 *   - `approximate`: values were read off a picture.
 *   - page references in `cites` ("p. 6"), the form citations take once the request that numbered them is over.
 *
 * readPlate(source, sources) returns exactly one of { plate }, { problems } or { later }. It never throws.
 * `sources` is the list the block's citations count from: this answer's sources, or the block's anchors. s1 is the first.
 */
import { normalizeRowCites } from '../sheet/comparison';
import { parseSvg, type ParsedSvg } from './svg';
import { compile, reserved } from './expr';

export const PLATE_LIMITS = { source: 16000, svgSource: 82_000, points: 600, series: 6, curves: 5, params: 4, text: 160, svgCaption: 1200, name: 60, cites: 8, categories: 40 };
export const SAMPLES = 241;
const MARKS = ['line', 'bar', 'scatter', 'area'];
const ID = /^[a-z][a-z0-9_]{0,23}$/i;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const sampleX = ({ min, max, log }: Axis, t: number) => log ? Math.exp(Math.log(min!) * (1 - t) + Math.log(max!) * t) : min! * (1 - t) + max! * t;

/** `s2` or `p. 6` to the position of a supplied source, or -1. */
export function sourceIndex(cite: string, sources: readonly { page: number }[]) {
  const id = /^s(\d{1,4})$/.exec(cite), page = /^p\. ?(\d{1,6})$/.exec(cite);
  if (id) return sources[+id[1] - 1] ? +id[1] - 1 : -1;
  return page ? sources.findIndex(s => s.page === +page[1]) : -1;
}

// The same bounded grid that is drawn. A curve that only touches the frame has nothing to show, and a slider that moves nothing is a promise broken.
function probe({ x, y, params, curves }: FunctionPlate, functions: ReturnType<typeof compile>[], bad: (path: string, why: string) => void) {
  const defaults = Object.fromEntries(params.map(p => [p.id, p.value]));
  const xs = Array.from({ length: SAMPLES }, (_, i) => sampleX(x, i / (SAMPLES - 1)));
  const drawable = (v: number) => Number.isFinite(v) && (!y.log || v > 0);
  const inside = (v: number) => drawable(v) && v > (y.min ?? -Infinity) && v < (y.max ?? Infinity);
  const samples = functions.map((fn, index) => {
    const values = xs.map(at => fn(at, defaults));
    if (!values.some((v, i) => i && drawable(values[i - 1]) && drawable(v) && (inside(v) || inside(values[i - 1]))))
      bad('curves.' + index + '.expr', 'no visible segment inside the default axes. Check the formula, its offset and the ranges');
    return values;
  });
  params.forEach((p, index) => {
    const steps = Math.floor((p.max - p.min) / p.step + 1e-9);
    const ticks = new Set([0, 1, Math.round(steps / 3), Math.round(steps / 2), steps - 1, steps]);
    const changes = [...ticks].some(tick => {
      const varied = { ...defaults, [p.id]: Math.min(p.max, p.min + tick * p.step) };
      return curves.some((_, j) => xs.some((at, i) => {
        const a = samples[j][i], b = functions[j](at, varied);
        if (!drawable(a) && !drawable(b)) return false;
        return !drawable(a) || !drawable(b) || Math.abs(a - b) > 1e-10 * Math.max(Math.abs(a), Math.abs(b));
      }));
    });
    if (!changes) bad('params.' + index, p.id + ' has no effect on the sampled curves. Use it in the formula or remove the slider');
  });
}

export function readPlate(source: string, sources: readonly { page: number }[] = []): PlateResult {
  // Reserve space for escaped XML and metadata without raising the other plate limits.
  if (typeof source !== 'string' || source.length > PLATE_LIMITS.svgSource) return { problems: ['plate: too large'] };
  let raw: unknown;
  try { raw = JSON.parse(source); } catch { return { problems: ['plate: not valid JSON'] }; }
  if (source.length > PLATE_LIMITS.source && (!isObject(raw) || raw.type !== 'svg')) return { problems: ['plate: too large'] };
  if (!isObject(raw)) return { problems: ['plate: expected an object'] };
  if (typeof raw.v === 'number' && Number.isInteger(raw.v) && raw.v > 1) return { later: 'version' };
  if (raw.v !== 1) return { problems: ['v: expected 1'] };
  if (raw.type !== 'function' && raw.type !== 'chart' && raw.type !== 'flow' && raw.type !== 'concept' && raw.type !== 'svg' && raw.type !== 'timeline' && raw.type !== 'compare')
    return { problems: ['type: expected function, chart, flow, concept, svg, timeline or compare'] };

  const problems: string[] = [];
  const bad = (path: string, why: string) => { problems.push(path + ': ' + why); };
  const text = (v: unknown, path: string, required = false, limit = PLATE_LIMITS.text) => {
    if (typeof v === 'string' && v.trim() && v.length <= limit) return v.trim();
    if (v !== undefined || required) bad(path, 'expected 1 to ' + limit + ' characters');
  };
  const number = (v: unknown, path: string, fallback?: number) => {
    if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12) return v;
    if (v === undefined && fallback !== undefined) return fallback;
    bad(path, 'expected a number');
    return 0;
  };
  const array = (v: unknown, path: string, max: number, min = 1): unknown[] => {
    if (Array.isArray(v) && v.length >= min && v.length <= max) return v;
    bad(path, 'expected ' + min + ' to ' + max + ' items');
    return [];
  };
  const ids = new Set();
  const id = (v: unknown, path: string) => {
    if (typeof v !== 'string' || !ID.test(v)) bad(path, 'expected a short name');
    else if (ids.has(v)) bad(path, 'used twice');
    ids.add(v);
    return v as string;
  };
  const axis = (v: unknown, path: string) => {
    const a = isObject(v) ? v : {};
    const out = { label: text(a.label, path + '.label', false, PLATE_LIMITS.name), log: a.log === true,
      min: a.min === undefined ? undefined : number(a.min, path + '.min'), max: a.max === undefined ? undefined : number(a.max, path + '.max') };
    if (out.min !== undefined && out.max !== undefined && out.min >= out.max) bad(path, 'needs min below max');
    if (out.log && ((out.min ?? 1) <= 0 || (out.max ?? 1) <= 0)) bad(path, 'a log axis needs bounds above 0');
    return out;
  };

  const resolve = (refs: unknown) => [...new Set((Array.isArray(refs) ? refs : []).filter(c => typeof c === 'string').map(c => sourceIndex(c, sources)).filter(i => i >= 0))]
    .slice(0, PLATE_LIMITS.cites);
  const cites = resolve(raw.cites);
  const common: Common = { v: 1, title: text(raw.title, 'title', true)!, caption: text(raw.caption, 'caption', false, raw.type === 'svg' ? PLATE_LIMITS.svgCaption : PLATE_LIMITS.text),
    // "Paper" needs a source that was really supplied. Anything else is an illustration, whatever it says.
    origin: raw.origin === 'paper' && cites.length ? 'paper' : 'illustration', cites, approximate: raw.approximate === true,
    x: axis(raw.x, 'x'), y: axis(raw.y, 'y') };

  if (raw.type === 'svg') {
    const parsed = typeof raw.svg === 'string' ? parseSvg(raw.svg) : { problem: 'expected an SVG string' };
    if (!parsed.svg) bad('svg', parsed.problem);
    return problems.length ? { problems: problems.slice(0, 6) } : { plate: { ...common, type: 'svg', ...parsed.svg! } };
  }
  const withSources = (nested: number[]): Common => {
    const refs = [...new Set([...cites, ...nested])];
    return { ...common, cites: refs, origin: raw.origin === 'paper' && refs.length ? 'paper' : 'illustration' };
  };
  let plate: Exclude<PlateData, SvgPlate | ComparePlate>;
  if (raw.type === 'flow' || raw.type === 'concept') {
    const concept = raw.type === 'concept';
    // Page-only references cannot choose between two distinct passages on the same page.
    const locate = (refs: unknown) => !concept || !Array.isArray(refs) ? resolve(refs) : resolve(refs.filter(id =>
      typeof id === 'string' && (!id.startsWith('p.') || sources.filter(s => s.page === +id.slice(2)).length === 1)));
    const nodes = array(raw.nodes, 'nodes', 40).map((entry, i): FlowPlate['nodes'][number] => {
      const path = 'nodes.' + i, n = isObject(entry) ? entry : {};
      const kind = n.kind ?? 'step';
      if (kind !== 'step' && kind !== 'decision' && kind !== 'end') bad(path + '.kind', 'expected step, decision or end');
      return { id: id(n.id, path + '.id'), label: text(n.label, path + '.label', true)!,
        cites: locate(n.cites), main: n.main === true, kind: kind === 'end' || kind === 'decision' ? kind : 'step' };
    });
    const edges = array(raw.edges ?? [], 'edges', 60, 0).map((entry, i) => {
      const path = 'edges.' + i, e = isObject(entry) ? entry : {};
      if (!ids.has(e.from) || !ids.has(e.to)) bad(path, 'joins a node that is not there');
      // A concept link needs its own passage. Neither endpoint nor a flag is evidence.
      const refs = concept ? locate(e.cites) : [];
      return { from: e.from as string, to: e.to as string, label: text(e.label, path + '.label'),
        cites: refs, dashed: concept ? !refs.length : e.dashed === true };
    });
    plate = { ...withSources([...nodes.flatMap(n => n.cites), ...edges.flatMap(e => e.cites)]), type: raw.type, nodes, edges,
      direction: raw.direction === 'right' || raw.direction === 'left' || raw.direction === 'up' ? raw.direction : 'down' };
  } else if (raw.type === 'timeline') {
    const events = array(raw.events, 'events', 24).map((entry, i) => {
      const path = 'events.' + i, e = isObject(entry) ? entry : {};
      return { when: text(e.when, path + '.when', true)!, at: number(e.at, path + '.at'),
        label: text(e.label, path + '.label', true)!, cites: resolve(e.cites), main: e.main === true };
    }).sort((a, b) => a.at - b.at);
    const gaps = events.slice(1).map((e, i) => e.at - events[i].at);
    plate = { ...withSources(events.flatMap(e => e.cites)), type: 'timeline', events,
      notToScale: gaps.length > 1 && Math.max(...gaps) > 2 * Math.min(...gaps) };
  } else if (raw.type === 'compare') {
    normalizeRowCites(raw, sources.length);
    const columns = array(raw.columns, 'columns', 6).map((col, i) => text(col, 'columns.' + i, true)!);
    const rows = array(raw.rows, 'rows', 12).map((entry, i) => {
      const path = 'rows.' + i, r = isObject(entry) ? entry : {};
      const cells = array(r.cells, path + '.cells', 6);
      return { label: text(r.label, path + '.label', true)!, cites: resolve(r.cites),
        cells: cells.map((c, j): Cell => {
          const obj = isObject(c), value = obj ? c.text : c;
          const missing = value === null || (typeof value === 'string' && !value.trim());
          return { text: missing ? null : text(typeof value === 'number' && Number.isFinite(value) ? String(value) : value,
            path + '.cells.' + j, true)!, cites: obj ? resolve(c.cites) : [] };
        }) };
    });
    // Avoid shifting observations under the wrong header when a data column is absent.
    if (rows.length > 1 && /^(group|arm|method|item|组别?|分组|方法|项目)$/i.test(columns[0]) &&
        rows.every(r => r.cells.length === columns.length - 1)) columns.shift();
    rows.forEach((r, i) => {
      if (r.cells.length !== columns.length) bad('rows.' + i + '.cells', 'expected ' + columns.length + ', one per column');
    });
    const plate: ComparePlate = { ...withSources(rows.flatMap(r => [...r.cites, ...r.cells.flatMap(c => c.cites)])), type: 'compare', columns, rows };
    return problems.length ? { problems: problems.slice(0, 6) } : { plate };
  } else if (raw.type === 'function') {
    plate = { ...common, type: 'function', params: [], curves: [] };
    if (plate.x.min === undefined || plate.x.max === undefined) bad('x', 'needs min and max');
    plate.params = (raw.params === undefined ? [] : array(raw.params, 'params', PLATE_LIMITS.params, 0)).map((p, i) => {
      const at = 'params.' + i, q = isObject(p) ? p : {};
      const out = { id: id(q.id, at + '.id'), label: text(q.label, at + '.label', true, PLATE_LIMITS.name)!, min: number(q.min, at + '.min'), max: number(q.max, at + '.max'), step: number(q.step, at + '.step', 0) };
      if (reserved.has(out.id)) bad(at + '.id', 'is a reserved name');
      if (out.min >= out.max) bad(at, 'needs min below max');
      if (!(out.step > 0) || (out.max - out.min) / out.step > 1000) out.step = (out.max - out.min) / 100;
      if (out.step > out.max - out.min) bad(at + '.step', 'exceeds slider range');
      const within = (v: number) => Math.min(out.max, Math.max(out.min, v));
      const value = within(number(q.value, at + '.value', (out.min + out.max) / 2));
      const position = typeof q.at === 'number' && Number.isFinite(q.at) ? within(q.at) : value;
      return { ...out, value, at: position };
    });
    const names = plate.params.map(p => p.id), functions: ReturnType<typeof compile>[] = [];
    plate.curves = array(raw.curves, 'curves', PLATE_LIMITS.curves).map((c, i) => {
      const at = 'curves.' + i, q = isObject(c) ? c : {};
      try { functions.push(compile(q.expr as string, names)); } catch (e) {
        bad(at + '.expr', typeof q.expr === 'string' && /\berf\s*\^\s*-1\s*\(/.test(q.expr) ? 'inverse erf is unsupported. Use a numeric cutoff for a fixed level' : (e as Error).message);
      }
      return { id: id(q.id, at + '.id'), label: text(q.label, at + '.label', true, PLATE_LIMITS.name)!, expr: q.expr as string, main: q.main === true };
    });
    if (!problems.length) probe(plate, functions, bad);
    else if (functions.length !== plate.curves.length) {
      // Still name unused sliders when a formula can't be read, so one correction can fix both.
      const used = new Set(plate.curves.flatMap(c => typeof c.expr === 'string' ? c.expr.match(/[a-z][a-z0-9_]*/gi) ?? [] : []));
      names.forEach((name, i) => { if (typeof name === 'string' && ID.test(name) && !used.has(name)) bad('params.' + i, name + ' is unused. Remove it or use it directly'); });
    }
  } else {
    if (typeof raw.mark !== 'string' || !MARKS.includes(raw.mark)) bad('mark', 'expected line, bar, scatter or area');
    plate = { ...common, type: 'chart', mark: raw.mark as ChartPlate['mark'], series: [] };
    const named = raw.mark === 'bar', filled = named || raw.mark === 'area';
    // A bar's length is its value. On a log axis, or cut off below, it would say something else.
    if (filled && plate.y.log) bad('y.log', 'bars and areas are measured from 0, which a log axis does not have. Use line or scatter');
    if (filled && plate.y.min !== undefined && plate.y.min > 0) plate.y.min = 0;
    if (filled && plate.y.max !== undefined && plate.y.max < 0) plate.y.max = 0;
    let total = 0;
    plate.series = array(raw.series, 'series', PLATE_LIMITS.series).map((s, i) => {
      const at = 'series.' + i, q = isObject(s) ? s : {}, seen = new Set();
      const points = array(q.points, at + '.points', PLATE_LIMITS.points).flatMap<[string | number, number | null]>((p, j) => {
        const path = at + '.points.' + j;
        if (!Array.isArray(p) || p.length < 2) { bad(path, 'expected [x, y]'); return []; }
        // A missing value is a gap. It is never drawn as zero.
        const y = p[1] === null ? null : number(p[1], path);
        if (y !== null && plate.y.log && y <= 0) bad(path, 'a log axis needs values above 0');
        // An explicit range may leave room around bars, but must never truncate one.
        if (named && y !== null) {
          if (plate.y.min !== undefined && y < plate.y.min) plate.y.min = y;
          if (plate.y.max !== undefined && y > plate.y.max) plate.y.max = y;
        }
        const x = named ? text(typeof p[0] === 'number' ? String(p[0]) : p[0], path, true)! : number(p[0], path);
        if (!named && plate.x.log && typeof x === 'number' && x <= 0) bad(path, 'a log axis needs values above 0');
        if (raw.mark !== 'scatter' && seen.has(x)) bad(path, 'the same x twice in one series');
        seen.add(x);
        return [[x, y]];
      });
      if (points.length && points.every(p => p[1] === null)) bad(at + '.points', 'has no values');
      total += points.length;
      // Lines and areas run left to right, whatever order they were listed in.
      if (raw.mark === 'line' || raw.mark === 'area') points.sort((a, b) => +a[0] - +b[0]);
      return { id: id(q.id, at + '.id'), label: text(q.label, at + '.label', true, PLATE_LIMITS.name)!, main: q.main === true, points };
    });
    if (named) {
      const names = new Set(plate.series.flatMap(s => s.points.map(p => p[0])));
      if (names.size > PLATE_LIMITS.categories) bad('series', 'more than ' + PLATE_LIMITS.categories + ' bars in a row');
      if (raw.highlight !== undefined) {
        plate.highlight = text(raw.highlight, 'highlight');
        if (!names.has(plate.highlight!)) bad('highlight', 'is not one of the bars');
      }
    }
    // Only reject explicit conflicts. Unlabelled quantities do not tell us their units.
    if (!problems.length) {
      const labels = plate.series.map(s => s.label);
      if (named) for (const s of plate.series) for (const [x] of s.points) labels.push(String(x));
      const units = [plate.y.label ?? '', ...labels];
      if (units.some(l => /\bmixed units?\b|混合单位|不同量纲/i.test(l)) ||
        (units.some(l => /[%％]|百分比/.test(l)) &&
         labels.some(l => !/[%％]|百分比/.test(l) && /\b(?:count|number of)\b|\b(?:participants|passages|readers|samples|subjects|patients)\s*$|人数|段落数|样本量/i.test(l))))
        bad('y.label', 'mixed units require separate charts or text. Do not relabel the values');
    }
    if (total > PLATE_LIMITS.points) bad('series', 'more than ' + PLATE_LIMITS.points + ' points');
    if (!problems.length && !named) {
      const inside = (v: number, a: Axis) => v >= (a.min ?? -Infinity) && v <= (a.max ?? Infinity);
      plate.series.forEach((s, i) => { if (!s.points.some(([x, y]) => y !== null && inside(+x, plate.x) && inside(y, plate.y))) bad('series.' + i, 'nothing inside the axes. Check the ranges'); });
    }
  }
  // One clay mark at most: the first that asks for it. A picked-out bar takes it from the series.
  let clay = plate.type === 'chart' && plate.highlight !== undefined;
  const marks = plate.type === 'function' ? plate.curves : plate.type === 'chart' ? plate.series
    : plate.type === 'timeline' ? plate.events : plate.nodes;
  for (const item of marks) { if (clay) item.main = false; clay ||= item.main; }
  return problems.length ? { problems: problems.slice(0, 6) } : { plate };
}

/** The source with the sliders where the reader left them. Everything else, its spacing included, reads the same after a round trip through JSON. */
export function withPositions(source: string, positions: Positions) {
  const raw = JSON.parse(source);
  for (const p of raw.params ?? []) {
    const at = positions[p.id];
    if (at === undefined || at === p.value) delete p.at;
    else p.at = at;
  }
  return JSON.stringify(raw, null, /\n/.test(source.trim()) ? 2 : undefined);
}

/** The source as a person reads it: whatever fits on one line stays on one. Text that isn't JSON comes back as it is. */
export function formatSource(source: string, width = 72) {
  let raw: unknown;
  try { raw = JSON.parse(source); } catch { return source; }
  const set = (v: unknown, indent: string): string => {
    const flat = JSON.stringify(v, null, 1)?.replace(/\n\s*/g, ' ');
    if (v === null || typeof v !== 'object' || (indent && flat.length + indent.length <= width)) return v === null || typeof v !== 'object' ? JSON.stringify(v) : flat;
    const inner = indent + '  ', list = Array.isArray(v);
    const lines = list ? v.map(x => inner + set(x, inner)) : Object.entries(v).map(([k, x]) => inner + JSON.stringify(k) + ': ' + set(x, inner));
    return (list ? '[' : '{') + '\n' + lines.join(',\n') + '\n' + indent + (list ? ']' : '}');
  };
  return set(raw, '');
}

/** What an older plate costs in the conversation: one line instead of its source. */
export function summarise(plate: PlateData) {
  if (plate.type === 'compare' || plate.type === 'timeline') {
    const items = plate.type === 'compare' ? plate.rows : plate.events;
    return `[${plate.type} “${plate.title}”: ${items.map(item => item.label).join(', ').slice(0, 160)}]`;
  }
  if (plate.type === 'svg') return `[illustration “${plate.title}”${plate.caption ? ': ' + plate.caption.slice(0, 160) : ''}]`;
  if (plate.type === 'flow' || plate.type === 'concept') return `[${plate.type === 'flow' ? 'flowchart' : 'concept map'} “${plate.title}”: ${plate.nodes.map(n => n.label).join(', ').slice(0, 160)}]`;
  return `[${plate.type === 'chart' ? plate.mark + ' chart' : 'function plot'} “${plate.title}”: ${(plate.type === 'function' ? plate.curves : plate.series).map(p => p.label).join(', ').slice(0, 160)}]`;
}
