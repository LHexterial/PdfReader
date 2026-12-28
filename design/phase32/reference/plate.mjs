/*
 * Phase 34–36 reference: the plate format, version 1. A plate is one ```plate fence holding JSON. `readPlate` returns
 * { plate } or { problems }, never throws, and copies only known fields. Port to src/core/plates/schema.ts.
 *
 * Citations are source ids ('s1'), as in Phase 31. `sources` are the excerpts this request supplied to the model, or the
 * anchors stored with the block. An id that wasn't supplied is dropped: a page that exists is not evidence.
 */
import { compile, reserved } from './expr.mjs';

export const PLATE_LIMITS = { source: 16000, points: 600, series: 6, curves: 5, params: 4, nodes: 40, edges: 60, events: 24, rows: 12, columns: 6, text: 160 };
const TYPES = ['function', 'chart', 'flow', 'concept', 'timeline', 'compare'];
const ID = /^[a-z][a-z0-9_]{0,23}$/i;

// Probe the same bounded grid used for drawing. A curve touching only the axis
// (including a tail rounded to zero) has no visible interior segment.
function probeCurves({ x, y, params }, functions, bad) {
  const defaults = Object.fromEntries(params.map(p => [p.id, p.value]));
  const xs = Array.from({ length: 241 }, (_, i) => {
    const t = i / 240;
    return x.log ? Math.exp(Math.log(x.min) * (1 - t) + Math.log(x.max) * t) : x.min * (1 - t) + x.max * t;
  });
  const drawable = v => Number.isFinite(v) && (!y.log || v > 0);
  const inside = v => drawable(v) && v > (y.min ?? -Infinity) && v < (y.max ?? Infinity);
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
      return functions.some((fn, j) => xs.some((at, i) => {
        const a = samples[j][i], b = fn(at, varied);
        if (!drawable(a) && !drawable(b)) return false;
        return !drawable(a) || !drawable(b) || Math.abs(a - b) > 1e-10 * Math.max(Math.abs(a), Math.abs(b));
      }));
    });
    if (!changes) bad('params.' + index, p.id + ' has no effect on the sampled curves. Use it in the formula or remove the slider');
  });
}

export function checkCorrection(original, result) {
  if (!result.plate) return result;
  let before;
  try { before = JSON.parse(original); } catch { return result; }
  if (before?.type !== 'compare' || !Array.isArray(before.rows)) return result;
  const labels = new Set(result.plate.rows?.map(row => row.label));
  if (before.rows.some(row => typeof row?.label === 'string' && !labels.has(row.label.trim())))
    return { problems: ['rows: correction dropped a comparison group'] };
  return result;
}

export function readPlate(source, sources = []) {
  const problems = [];
  const bad = (path, why) => { problems.push(path + ': ' + why); };
  if (typeof source !== 'string' || source.length > PLATE_LIMITS.source) return { problems: ['plate: too large'] };
  let raw;
  try { raw = JSON.parse(source); } catch { return { problems: ['plate: not valid JSON'] }; }
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(raw)) return { problems: ['plate: expected an object'] };
  if (raw.v !== 1) return { problems: ['v: this version is not supported'] };
  if (!TYPES.includes(raw.type)) return { problems: ['type: expected one of ' + TYPES.join(', ')] };

  const text = (v, path, required) => {
    if (typeof v === 'string' && v.trim() && v.length <= PLATE_LIMITS.text) return v.trim();
    if (v !== undefined || required) bad(path, 'expected 1 to ' + PLATE_LIMITS.text + ' characters');
  };
  const number = (v, path, fallback) => {
    if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12) return v;
    if (v === undefined && fallback !== undefined) return fallback;
    bad(path, 'expected a number');
    return 0;
  };
  const array = (v, path, max, min = 1) => {
    if (Array.isArray(v) && v.length >= min && v.length <= max) return v;
    bad(path, 'expected ' + min + ' to ' + max + ' items');
    return [];
  };
  const ids = new Set();
  const id = (v, path) => {
    if (typeof v !== 'string' || !ID.test(v)) bad(path, 'expected a short name');
    else if (ids.has(v)) bad(path, 'used twice');
    ids.add(v);
    return v;
  };
  const supplied = new Set(sources.map(s => s.id));
  const cites = v => Array.isArray(v) ? [...new Set(v)].filter(s => supplied.has(s)).slice(0, 8) : [];
  const axis = (v, path) => {
    const a = isObject(v) ? v : {};
    return { label: text(a.label, path + '.label'), log: a.log === true, min: a.min === undefined ? undefined : number(a.min, path + '.min'),
      max: a.max === undefined ? undefined : number(a.max, path + '.max') };
  };

  const cited = cites(raw.cites);
  const plate = { v: 1, type: raw.type, title: text(raw.title, 'title', true), caption: text(raw.caption, 'caption'),
    // "Paper" needs a source the model was given. Anything else is shown as an illustration.
    origin: raw.origin === 'paper' && cited.length ? 'paper' : 'illustration', cites: cited };

  if (raw.type === 'function') {
    plate.x = axis(raw.x, 'x'); plate.y = axis(raw.y, 'y');
    if (plate.x.min === undefined || plate.x.max === undefined || plate.x.min >= plate.x.max) bad('x', 'needs min below max');
    if (plate.x.log && plate.x.min <= 0) bad('x', 'a log axis starts above 0');
    if (plate.y.min >= plate.y.max) bad('y', 'needs min below max');
    if (plate.y.log && (plate.y.min <= 0 || plate.y.max <= 0)) bad('y', 'a log axis needs positive bounds');
    plate.params = (raw.params === undefined ? [] : array(raw.params, 'params', PLATE_LIMITS.params, 0)).map((p, i) => {
      const at = 'params.' + i, q = isObject(p) ? p : {};
      const out = { id: id(q.id, at + '.id'), label: text(q.label, at + '.label', true), min: number(q.min, at + '.min'), max: number(q.max, at + '.max'), step: number(q.step, at + '.step', 0) };
      if (reserved.has(out.id)) bad(at + '.id', 'is a reserved name');
      if (out.min >= out.max) bad(at, 'needs min below max');
      if (!(out.step > 0) || (out.max - out.min) / out.step > 1000) out.step = (out.max - out.min) / 100;
      if (out.step > out.max - out.min) bad(at + '.step', 'exceeds slider range');
      out.value = Math.min(out.max, Math.max(out.min, number(q.value, at + '.value', (out.min + out.max) / 2)));
      return out;
    });
    const names = plate.params.map(p => p.id);
    const functions = [];
    plate.curves = array(raw.curves, 'curves', PLATE_LIMITS.curves).map((c, i) => {
      const at = 'curves.' + i, q = isObject(c) ? c : {};
      const out = { id: id(q.id, at + '.id'), label: text(q.label, at + '.label', true), expr: q.expr, main: q.main === true };
      try { functions.push(compile(q.expr, names)); } catch (e) {
        const reason = typeof q.expr === 'string' && /\berf\s*\^\s*-1\s*\(/.test(q.expr)
          ? 'inverse erf is unsupported. Use a numeric cutoff for a fixed level' : e.message;
        bad(at + '.expr', reason);
      }
      return out;
    });
    if (!problems.length) {
      probeCurves(plate, functions, bad);
    } else if (functions.length !== plate.curves.length) {
      // Still report unused controls when a syntax error prevents sampling.
      const used = new Set(plate.curves.flatMap(c => typeof c.expr === 'string' ? c.expr.match(/[a-z][a-z0-9_]*/gi) ?? [] : []));
      names.forEach((name, i) => {
        if (typeof name === 'string' && ID.test(name) && !used.has(name)) bad('params.' + i, name + ' is unused. Remove it or use it directly');
      });
    }
  } else if (raw.type === 'chart') {
    plate.mark = ['line', 'bar', 'scatter', 'area'].includes(raw.mark) ? raw.mark : (bad('mark', 'expected line, bar, scatter or area'), 'line');
    plate.x = axis(raw.x, 'x'); plate.y = axis(raw.y, 'y');
    let total = 0;
    const named = plate.mark === 'bar';
    plate.series = array(raw.series, 'series', PLATE_LIMITS.series).map((s, i) => {
      const at = 'series.' + i, q = isObject(s) ? s : {};
      const points = array(q.points, at + '.points', PLATE_LIMITS.points).flatMap((p, j) => {
        const path = at + '.points.' + j;
        if (!Array.isArray(p) || p.length < 2) { bad(path, 'expected [x, y]'); return []; }
        // A missing value is a gap. It is never drawn as zero.
        const y = p[1] === null ? null : number(p[1], path);
        if (y !== null && plate.y.log && y <= 0) bad(path, 'a log axis needs values above 0');
        const x = named ? text(String(p[0] ?? ''), path, true) : number(p[0], path);
        if (!named && plate.x.log && x <= 0) bad(path, 'a log axis needs values above 0');
        return [[x, y]];
      });
      total += points.length;
      return { id: id(q.id, at + '.id'), label: text(q.label, at + '.label', true), main: q.main === true, points };
    });
    // Bars are grey. One category may be picked out, or one series when there are several.
    if (named && raw.highlight !== undefined) {
      plate.highlight = text(raw.highlight, 'highlight');
      if (!plate.series.some(s => s.points.some(p => p[0] === plate.highlight))) bad('highlight', 'is not one of the bars');
    }
    if (total > PLATE_LIMITS.points) bad('series', 'more than ' + PLATE_LIMITS.points + ' points');
  } else if (raw.type === 'flow' || raw.type === 'concept') {
    const concept = raw.type === 'concept';
    plate.direction = raw.direction === 'right' ? 'right' : 'down';
    plate.nodes = array(raw.nodes, 'nodes', PLATE_LIMITS.nodes).map((n, i) => {
      const at = 'nodes.' + i, q = isObject(n) ? n : {};
      return { id: id(q.id, at + '.id'), label: text(q.label, at + '.label', true), cites: cites(q.cites), main: q.main === true,
        kind: ['step', 'decision', 'end'].includes(q.kind) ? q.kind : 'step' };
    });
    plate.edges = array(raw.edges ?? [], 'edges', PLATE_LIMITS.edges, 0).map((e, i) => {
      const at = 'edges.' + i, q = isObject(e) ? e : {};
      if (!ids.has(q.from) || !ids.has(q.to)) bad(at, 'joins a node that is not there');
      // In a concept map a link the paper doesn't state is drawn dashed. "Stated" needs a source.
      const stated = cites(q.cites);
      return { from: q.from, to: q.to, label: text(q.label, at + '.label'), cites: stated, dashed: concept ? !stated.length : q.dashed === true };
    });
  } else if (raw.type === 'timeline') {
    plate.events = array(raw.events, 'events', PLATE_LIMITS.events).map((e, i) => {
      const at = 'events.' + i, q = isObject(e) ? e : {};
      return { when: text(q.when, at + '.when', true), at: number(q.at, at + '.at'), label: text(q.label, at + '.label', true), cites: cites(q.cites), main: q.main === true };
    }).sort((a, b) => a.at - b.at);
  } else {
    plate.columns = array(raw.columns, 'columns', PLATE_LIMITS.columns).map((c, i) => text(c, 'columns.' + i, true));
    plate.rows = array(raw.rows, 'rows', PLATE_LIMITS.rows).map((r, i) => {
      const at = 'rows.' + i, q = isObject(r) ? r : {};
      const cells = array(q.cells, at + '.cells', PLATE_LIMITS.columns).map((c, j) => c === null ? null
        : isObject(c) ? { text: text(c.text, at + '.cells.' + j, true), cites: cites(c.cites) } : text(String(c), at + '.cells.' + j, true));
      return { label: text(q.label, at + '.label', true), cells, cites: cites(q.cites) };
    });
    // A trailing citation is row metadata only when all data cells are
    // already present. Never consume a real citation column.
    for (const row of plate.rows) {
      const last = row.cells.at(-1);
      if (row.cells.length !== plate.columns.length + 1 || typeof last !== 'string' || !/^(?:\[s\d+\]\s*)+$/.test(last)) continue;
      const ids = last.match(/s\d+/g);
      if (!ids.every(id => supplied.has(id))) continue;
      row.cites = cites([...row.cites, ...ids]);
      row.cells.pop();
    }
    // Models often head the row labels too. When every one of several rows is one short, that heading is the extra one.
    if (plate.rows.length > 1 && plate.rows.every(row => row.cells.length === plate.columns.length - 1)) plate.columns.shift();
    plate.rows.forEach((row, i) => {
      if (row.cells.length !== plate.columns.length) bad('rows.' + i + '.cells', 'expected ' + plate.columns.length + ', one per column. The row label is not a column');
    });
  }
  // One clay line at most: the first that asks for it.
  for (const group of [plate.curves, plate.series, plate.nodes, plate.events]) {
    let seen = false;
    for (const item of group ?? []) { if (item.main && seen) item.main = false; seen ||= item.main; }
  }
  return problems.length ? { problems: problems.slice(0, 6) } : { plate };
}

/**
 * Source ids belong to one request. Before a plate is stored, its ids are renumbered to match the block's own anchors
 * (s1 is the first), so it reads the same next month, in the notebook and on another device.
 */
export function bindSources(plate, sources) {
  const used = [];
  const bound = structuredClone(plate);
  const move = item => { if (item?.cites) item.cites = item.cites.map(id => { let at = used.findIndex(s => s.id === id); if (at < 0) at = used.push(sources.find(s => s.id === id)) - 1; return 's' + (at + 1); }); };
  for (const item of [bound, ...(bound.nodes ?? []), ...(bound.edges ?? []), ...(bound.events ?? []), ...(bound.rows ?? []), ...(bound.rows ?? []).flatMap(row => row.cells)]) move(item);
  return { plate: bound, anchors: used.map(({ id, ...anchor }) => anchor) };
}

/** What an older plate costs in the conversation: one line instead of its source. */
export function summarise(plate) {
  const parts = plate.curves ?? plate.series ?? plate.nodes ?? plate.events ?? plate.rows;
  return '[' + plate.type + ' plate “' + plate.title + '”: ' + parts.map(p => p.label).join(', ').slice(0, 160) + ']';
}
