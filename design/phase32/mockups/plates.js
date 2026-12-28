/*
 * Board renderer for the plate format. It reads the same specs through reference/plate.mjs, so what the board shows is what
 * the format can say. Production draws React SVG elements instead of strings; the geometry and the class names carry over.
 */
import { compile } from '../reference/expr.mjs';
import dagre from './vendor/dagre.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const wide = /[\u2e80-\u9fff\uff00-\uffef]/;
const measure = (s, size = 13) => [...s].reduce((n, c) => n + (wide.test(c) ? 1 : .54), 0) * size;
function wrap(s, max, size) {
  const words = s.match(/[\u2e80-\u9fff\uff00-\uffef]|[^\s\u2e80-\u9fff\uff00-\uffef]+\s*|\s+/g) ?? [], lines = [''];
  for (const w of words) { if (lines.at(-1) && measure(lines.at(-1) + w.trimEnd(), size) > max) lines.push(''); lines[lines.length - 1] += w; }
  return lines.map(l => l.trim()).filter(Boolean);
}
export function ticks(min, max, count = 5) {
  const raw = (max - min) / count, power = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(m => m * power >= raw * .999) * power;
  const out = []; for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-9; i++) out.push(+(i * step).toPrecision(12)); return out;
}
const fmt = n => Math.abs(n) >= 1e4 ? n.toExponential(0) : String(+n.toFixed(Math.abs(n) < 1 ? 3 : 2)).replace('-', '−');

function frame(plate, width, [x0, x1], [y0, y1]) {
  const height = Math.round(Math.min(300, Math.max(180, width * .52)));
  const yt = ticks(y0, y1, 4), left = Math.max(...yt.map(t => measure(fmt(t), 12))) + 12, box = { l: left, r: width - 8, t: plate.y?.label ? 24 : 8, b: height - (plate.x?.label ? 40 : 22) };
  const X = v => box.l + (v - x0) / (x1 - x0) * (box.r - box.l), Y = v => box.b - (v - y0) / (y1 - y0) * (box.b - box.t);
  const axes = yt.map(t => `<path class="plate-grid" d="M${box.l} ${Y(t).toFixed(1)}H${box.r}"/><text x="${box.l - 8}" y="${Y(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('')
    + (plate.y?.label ? `<text x="0" y="12">${esc(plate.y.label)}</text>` : '') + (plate.x?.label ? `<text x="${(box.l + box.r) / 2}" y="${height - 4}" text-anchor="middle">${esc(plate.x.label)}</text>` : '')
    + `<path class="plate-axis" d="M${box.l} ${box.b}H${box.r}"/>`;
  return { height, box, X, Y, axes };
}
const svg = (plate, w, h, body) => `<svg class="plate-art" viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="${esc(plate.title)}">${body}</svg>`;
const key = items => items.length > 1 ? `<ul class="plate-key">${items.map((c, i) => `<li ${c.main ? 'data-main' : ''}><svg viewBox="0 0 24 8" aria-hidden="true"><path class="plate-line" data-i="${i}" ${c.main ? 'data-main' : ''} d="M1 4h22"/></svg>${esc(c.label)}</li>`).join('')}</ul>` : '';
const path = pts => { let d = '', pen = false; for (const [x, y] of pts) { if (y === null || !Number.isFinite(y)) { pen = false; continue; } d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); pen = true; } return d; };

function functionPlate(plate, width) {
  const names = plate.params.map(p => p.id), fns = plate.curves.map(c => compile(c.expr, names)), N = 160;
  const { min, max } = plate.x, values = Object.fromEntries(plate.params.map(p => [p.id, p.value]));
  // The scale is set once, from every end of every slider, so the axis never jumps under the reader's hand.
  let lo = plate.y.min ?? Infinity, hi = plate.y.max ?? -Infinity;
  if (plate.y.min === undefined || plate.y.max === undefined) for (let m = 0; m < 1 << plate.params.length; m++) {
    const at = Object.fromEntries(plate.params.map((p, i) => [p.id, m >> i & 1 ? p.max : p.min]));
    for (const f of fns) for (let i = 0; i <= 60; i++) { const y = f(min + (max - min) * i / 60, at); if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }
  }
  lo = plate.y.min ?? lo; hi = plate.y.max ?? hi; if (!(hi > lo)) hi = lo + 1;
  const f = frame(plate, width, [min, max], [lo, hi]), clip = 'c' + Math.random().toString(36).slice(2, 8);
  const curve = i => path(Array.from({ length: N + 1 }, (_, k) => { const x = min + (max - min) * k / N, y = fns[i](x, values); return [f.X(x), Number.isFinite(y) ? Math.max(-1e4, Math.min(1e4, f.Y(y))) : null]; }));
  const xt = ticks(min, max, 5).map(t => `<text x="${f.X(t)}" y="${f.box.b + 16}" text-anchor="middle">${fmt(t)}</text>`).join('');
  return { height: f.height, html: key(plate.curves) + svg(plate, width, f.height, `<clipPath id="${clip}"><path d="M${f.box.l} ${f.box.t - 4}H${f.box.r}V${f.box.b + 1}H${f.box.l}z"/></clipPath>${f.axes}${xt}<g clip-path="url(#${clip})">${plate.curves.map((c, i) => `<path class="plate-line" data-part="${c.id}" data-i="${i}" style="--n:${i}" ${c.main ? 'data-main' : ''} d="${curve(i)}"/>`).join('')}</g>`)
    + `<div class="plate-controls">${plate.params.map(p => `<label class="plate-control" data-part-control="${p.id}"><span>${esc(p.label)}</span><input type="range" data-param="${p.id}" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.value}" style="--at:${(p.value - p.min) / (p.max - p.min) * 100}%"><output>${fmt(p.value)}</output></label>`).join('')}</div>`,
    // Moving a slider rewrites path data and one number. Nothing else on the sheet hears about it.
    bind(root) { const lines = [...root.querySelectorAll('.plate-art .plate-line[data-part]')];
      root.querySelectorAll('[data-param]').forEach(input => { input.oninput = () => { const p = plate.params.find(q => q.id === input.dataset.param); values[p.id] = +input.value; input.style.setProperty('--at', (input.value - p.min) / (p.max - p.min) * 100 + '%'); input.nextElementSibling.textContent = fmt(+input.value); lines.forEach((l, i) => l.setAttribute('d', curve(i))); }; }); } };
}
function chartPlate(plate, width) {
  const all = plate.series.flatMap(s => s.points), ys = all.map(p => p[1]).filter(y => y !== null), bar = plate.mark === 'bar';
  const cats = bar ? [...new Set(all.map(p => p[0]))] : [], xs = bar ? [0, cats.length] : [plate.x.min ?? Math.min(...all.map(p => p[0])), plate.x.max ?? Math.max(...all.map(p => p[0]))];
  const f = frame(plate, width, xs, [plate.y.min ?? Math.min(bar || plate.mark === 'area' ? 0 : Infinity, ...ys), plate.y.max ?? Math.max(...ys)]);
  let body = f.axes;
  if (bar) { const band = (f.box.r - f.box.l) / cats.length, w = Math.min(44, band * .7 / plate.series.length);
    cats.forEach((c, i) => { body += `<text x="${f.X(i + .5)}" y="${f.box.b + 16}" text-anchor="middle">${esc(c)}</text>`; });
    plate.series.forEach((s, j) => s.points.forEach(([c, y]) => { if (y === null) return; const x = f.X(cats.indexOf(c) + .5) + (j - plate.series.length / 2) * w; body += `<rect class="plate-bar" data-part="${s.id}" ${plate.highlight ? c === plate.highlight ? 'data-main' : '' : s.main && plate.series.length > 1 ? 'data-main' : ''} x="${x + 1}" y="${f.Y(y)}" width="${w - 2}" height="${f.box.b - f.Y(y)}"/>`; }));
  } else { body += ticks(...xs, 5).map(t => `<text x="${f.X(t)}" y="${f.box.b + 16}" text-anchor="middle">${fmt(t)}</text>`).join('');
    plate.series.forEach((s, i) => { const pts = s.points.map(([x, y]) => [f.X(x), y === null ? null : f.Y(y)]);
      if (plate.mark !== 'scatter') body += `<path class="plate-line" data-part="${s.id}" data-i="${i}" style="--n:${i}" ${s.main ? 'data-main' : ''} d="${path(pts)}"/>`;
      if (plate.mark === 'scatter' || pts.length <= 12) body += pts.filter(p => p[1] !== null).map(([x, y]) => `<circle class="plate-dot" data-part="${s.id}" ${s.main ? 'data-main' : ''} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"/>`).join(''); }); }
  return { height: f.height, html: key(plate.series) + svg(plate, width, f.height, body) };
}
function flowPlate(plate, width, words, sources) {
  const g = new dagre.graphlib.Graph({ multigraph: true }); const right = plate.direction === 'right' && width > 520;
  g.setGraph({ rankdir: right ? 'LR' : 'TB', nodesep: 24, ranksep: 36, edgesep: 16, marginx: 2, marginy: 2 }); g.setDefaultEdgeLabel(() => ({}));
  const lines = new Map(plate.nodes.map(n => [n.id, wrap(n.label, n.kind === 'decision' ? 112 : 136, 13)]));
  for (const n of plate.nodes) { const l = lines.get(n.id), w = Math.max(...l.map(s => measure(s))) + 28, h = l.length * 18 + 16, d = n.kind === 'decision'; g.setNode(n.id, { width: d ? w + 32 : Math.max(64, w), height: d ? h + 20 : h }); }
  plate.edges.forEach((e, i) => g.setEdge(e.from, e.to, e.label ? { width: measure(e.label, 12) + 10, height: 16, labelpos: 'c' } : {}, 'e' + i));
  dagre.layout(g); const { width: gw, height: gh } = g.graph(), scale = Math.min(1, width / gw), h = Math.ceil(gh * scale), dx = (width / scale - gw) / 2;
  // Dagre ends every edge on the node's box. A decision is a diamond, so its edges end on the slanted side instead.
  const kinds = new Map(plate.nodes.map(n => [n.id, n.kind]));
  const onDiamond = (id, toward, point) => { if (kinds.get(id) !== 'decision') return point; const n = g.node(id), dx = toward.x - n.x, dy = toward.y - n.y, k = 1 / (Math.abs(dx) / (n.width / 2) + Math.abs(dy) / (n.height / 2) || 1); return { x: n.x + dx * k, y: n.y + dy * k }; };
  const edges = plate.edges.map((e, i) => { const { points: p, x, y } = g.edge(e.from, e.to, 'e' + i); p[0] = onDiamond(e.from, p[1], p[0]); p[p.length - 1] = onDiamond(e.to, p.at(-2), p.at(-1)); const a = p.at(-2), b = p.at(-1), t = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    const d = `M${p[0].x} ${p[0].y}` + p.slice(1, -1).map((q, k) => { const n = p[k + 2], end = k === p.length - 3; return `Q${q.x} ${q.y} ${end ? n.x : (q.x + n.x) / 2} ${end ? n.y : (q.y + n.y) / 2}`; }).join('');
    return `<g style="--n:${i}"><path class="plate-edge" ${e.dashed ? 'data-dashed' : ''} d="${d}"/><path class="plate-arrow" transform="translate(${b.x} ${b.y}) rotate(${t})" d="M0 0L-8 -4V4z"/>${e.label ? `<text class="plate-edge-label" x="${x}" y="${y + 4}" text-anchor="middle">${esc(e.label)}</text>` : ''}</g>`; }).join('');
  const nodes = plate.nodes.map((n, i) => { const q = g.node(n.id), { x, y, width: w, height: hh } = q, l = lines.get(n.id), page = sources.find(s => s.id === n.cites[0])?.page, cited = page ? `role="button" tabindex="0" data-page="${page}" aria-label="${esc(n.label)}, p. ${page}"` : '';
    const shape = n.kind === 'decision' ? `<path d="M${x - w / 2} ${y}L${x} ${y - hh / 2}L${x + w / 2} ${y}L${x} ${y + hh / 2}z" stroke-linejoin="round"/>` : `<rect x="${x - w / 2}" y="${y - hh / 2}" width="${w}" height="${hh}" rx="${n.kind === 'end' ? hh / 2 : 4}"/>`;
    return `<g class="plate-node" data-part="${n.id}" style="--n:${i}" ${n.main ? 'data-main' : ''} ${cited}>${shape}${l.map((s, k) => `<text x="${x}" y="${y + 4.5 + (k - (l.length - 1) / 2) * 18}" text-anchor="middle">${esc(s)}</text>`).join('')}</g>`; }).join('');
  return { height: h, html: svg(plate, width, h, `<g transform="scale(${scale}) translate(${dx} 0)">${edges}${nodes}</g>`).replace('role="img"', 'role="group"') };
}
function timelinePlate(plate, width) {
  let y = 14, body = ''; const x = 74;
  plate.events.forEach((e, i) => { const l = wrap(e.label, width - x - 28, 13); body += `<g class="plate-node" data-part="t${i}" style="--n:${i}" ${e.main ? 'data-main' : ''}><text x="${x - 16}" y="${y + 4}" text-anchor="end" style="fill:var(--muted)">${esc(e.when)}</text><circle class="plate-dot" ${e.main ? 'data-main' : ''} cx="${x}" cy="${y}" r="4"/>${l.map((s, k) => `<text x="${x + 18}" y="${y + 4.5 + k * 18}">${esc(s)}</text>`).join('')}</g>`; e.y = y; y += l.length * 18 + 16; });
  return { height: y, html: svg(plate, width, y - 8, `<path class="plate-axis" d="M${x} ${plate.events[0].y}V${plate.events.at(-1).y}"/>` + body) };
}
const comparePlate = (plate, width, words) => ({ html: `<div class="plate-scroll"><table class="plate-table"><thead><tr><td></td>${plate.columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${plate.rows.map(r => `<tr><th scope="row">${esc(r.label)}</th>${r.cells.map(c => c === null ? `<td data-missing>${words.missing}</td>` : `<td>${esc(c.text ?? c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` });

export function draw(plate, width, words, sources = []) {
  return { function: functionPlate, chart: chartPlate, flow: flowPlate, concept: flowPlate, timeline: timelinePlate, compare: comparePlate }[plate.type](plate, width, words, sources);
}
export { esc };
