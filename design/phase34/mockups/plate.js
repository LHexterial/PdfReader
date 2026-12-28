/*
 * The plate as the page draws it. Plain DOM here, React in the app, the same elements, classes and attributes (brief §4.3).
 * plate(el, source, options) draws into `el` and keeps it at its container's width.
 */
import { layout, nearestStop, paramText, readingText, stopAt, table } from '../reference/geometry.mjs';
import { HATCHES, POINTS, TILE } from '../reference/marks.mjs';
import { formatSource, readPlate } from '../reference/schema.mjs';
import { ic } from '../../phase28/mockups/kit.js';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let serial = 0;
const still = () => document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const button = (label, icon, act, extra = '') => `<button type="button" class="icon-button" data-tool="${act}" aria-label="${label}" title="${label}" ${extra}>${ic(icon)}</button>`;
const main = m => m ? 'data-main' : '';

const swatch = (m, pid) => m.kind === 'bars'
  ? `<rect class="plate-bar" data-i="${m.i}" ${main(m.main)} ${hatch(m, pid)} x="2" y="1" width="20" height="10"/>`
  : m.kind === 'points' ? `<path class="plate-dot" ${main(m.main)} transform="translate(12 6)" d="${POINTS[m.i]}"/>`
  : `<path class="plate-line" data-i="${m.i}" ${main(m.main)} d="M1 6H23"/>`;
const hatch = (m, pid, clay = m.main) => HATCHES[m.i] && !clay ? `style="fill:url(#${pid}h${m.i})"` : '';

export function drawing(scene, pid) {
  const { box, across, base } = scene;
  const hatches = scene.marks.filter(m => m.kind === 'bars' && HATCHES[m.i]).map(m => `<pattern id="${pid}h${m.i}" width="${TILE}" height="${TILE}" patternUnits="userSpaceOnUse"><path class="plate-hatch" ${m.i === 3 ? 'data-dot' : ''} d="${HATCHES[m.i]}"/></pattern>`).join('');
  const parts = m => (m.fill ? `<path class="plate-area" ${main(m.main)} style="--n:${m.i}" d="${m.fill}"/>` : '')
    + (m.d !== undefined ? `<path class="plate-line" data-i="${m.i}" ${main(m.main)} style="--n:${m.i}" d="${m.d}"/>` : '')
    + (m.rects ?? []).map((r, k) => `<rect class="plate-bar" data-i="${m.i}" ${main(r.main)} ${(across ? r.x + r.width <= base + .2 : r.y >= base - .2) ? 'data-down' : ''} ${hatch(m, pid, r.main) || 'style=""'} x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"/>`.replace('style="', `style="--n:${k};`)).join('')
    + (m.dots ?? []).map(([x, y], k) => `<path class="plate-dot" ${m.kind === 'points' ? '' : 'data-on-line'} ${main(m.main)} style="--n:${k}" transform="translate(${x} ${y})" d="${POINTS[m.kind === 'points' ? m.i : 0]}"/>`).join('');
  const inOrder = [...scene.marks].sort((a, b) => a.main - b.main);
  return `<svg class="plate-art" viewBox="0 0 ${scene.width} ${scene.height}" height="${scene.height}" aria-hidden="true" ${across ? 'data-across' : ''}>
    <defs>${hatches}<clipPath id="${pid}c"><path d="M${box.l - 4} ${box.t - 4}H${box.r + 4}V${box.b + 4}H${box.l - 4}Z"/></clipPath></defs>
    <rect class="plate-guide-band"/>
    ${scene.grid.map(y => `<path class="plate-grid" d="M${box.l} ${y}H${box.r}"/>`).join('')}
    ${scene.yTicks.map(t => `<text x="${box.l - 8}" y="${t.y + 4}" text-anchor="end">${esc(t.text)}</text>`).join('')}
    ${scene.xTicks.map(t => (t.lines ?? [t.text]).map((s, k) => `<text x="${t.x}" y="${across ? t.y + k * 16 : box.b + 18 + k * 16}" text-anchor="${t.anchor}">${esc(s)}</text>`).join('')).join('')}
    ${scene.labels.y ? `<text x="0" y="11">${esc(scene.labels.y)}</text>` : ''}${scene.labels.x ? `<text x="${(box.l + box.r) / 2}" y="${scene.height - 4}" text-anchor="middle">${esc(scene.labels.x)}</text>` : ''}
    <g ${across ? '' : `clip-path="url(#${pid}c)"`}><g class="plate-marks">${inOrder.map(m => `<g data-part="${esc(m.id)}">${parts(m)}</g>`).join('')}</g></g>
    <path class="plate-axis" d="${scene.axis}"/>
    ${scene.notes.map(n => `<text class="plate-note-text" ${n.quiet ? 'data-quiet' : ''} x="${n.x}" y="${n.y}" text-anchor="${n.anchor}">${esc(n.text)}</text>`).join('')}
    <path class="plate-guide"/>${scene.marks.map(() => '<circle class="plate-at" r="4"/>').join('')}
  </svg>`;
}
export const keyOf = (scene, pid) => scene.marks.length > 1 ? `<ul class="plate-key">${scene.marks.map(m => `<li ${main(m.main)}><svg viewBox="0 0 24 12" aria-hidden="true">${swatch(m, pid)}</svg>${esc(m.label)}</li>`).join('')}</ul>` : '';

export function fromLine(plate, sources, w, plain) {
  if (plate.origin !== 'paper') return w.example;
  const pages = [...new Set(plate.cites.map(i => sources[i].page))];
  return w.from.replace('{pages}', pages.map(p => plain ? 'p. ' + p : `<button type="button" class="page-cite" data-page="${p}">p. ${p}</button>`).join(plain ? ', ' : ' ')) + (plate.approximate ? ' · ' + w.approximate : '');
}

/**
 * options: { sources, words, print, tools (default on), editable, onMove(positions), onEdit(source), onImage(plate, positions), ghost }
 */
export function mountPlate(el, source, options) {
  const { sources = [], words: w, tools = true, editable, art = {} } = options, pid = 'p' + ++serial;
  let text = source, positions, scene, shown, width = 0, showing = false;
  const read = readPlate(source, sources), { plate, problems, later } = read;
  el.classList.add('plate');
  if (!plate) {
    el.innerHTML = later ? `<p class="plate-note">${later === 'version' ? w.newer : w.laterType}</p><pre class="plate-source" tabindex="0">${esc(pretty(source))}</pre>`
      : `<div class="plate-failed"><span data-art>${art.misprint ?? ''}</span><div><p>${w.failed}</p><button type="button" class="button secondary" data-tool="fix">${w.fix}</button></div></div>
         <details class="plate-more"><summary>${w.reasons}</summary><ul>${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul><pre class="plate-source" tabindex="0">${esc(pretty(source))}</pre></details>`;
    return { plate, problems, later };
  }
  el.setAttribute('role', 'figure'); el.setAttribute('aria-label', plate.title); el.dataset.type = plate.type;
  if (options.print && !still()) { el.dataset.print = ''; setTimeout(() => delete el.dataset.print, 4000); }
  const moved = () => plate.params?.some(p => positions[p.id] !== p.value);
  positions = Object.fromEntries((plate.params ?? []).map(p => [p.id, p.at]));

  el.innerHTML = `<h4 class="plate-title">${esc(plate.title)}</h4><div class="plate-body"></div>
    <div class="plate-foot"><span class="plate-from">${fromLine(plate, sources, w)}</span>${tools ? `<span class="plate-tools" role="group" aria-label="${w.tools}">
      ${plate.params?.length ? button(w.reset, 'rotate', 'reset', moved() ? '' : 'data-idle') : ''}${button(w.source, 'code', 'source')}${button(w.image, 'imageDown', 'image')}</span>` : ''}</div>`;
  const body = el.querySelector('.plate-body');

  function draw() {
    scene = layout({ ...plate, ...(plate.params && { params: plate.params.map(p => ({ ...p, at: positions[p.id] })) }) }, width, w);
    const k = scene.stops.length - 1;
    body.innerHTML = `${keyOf(scene, pid)}<div class="plate-stage">${drawing(scene, pid)}
        <input class="plate-probe" type="range" min="0" max="${k}" value="${Math.round(k / 2)}" step="${plate.type === 'function' ? 4 : 1}" aria-label="${w.read}">
      </div><p class="plate-reading" aria-hidden="true" style="--lines:${scene.readingLines}"></p>
      ${plate.caption ? `<p class="plate-caption">${esc(plate.caption)}</p>` : ''}
      ${plate.params?.length ? `<div class="plate-controls">${plate.params.map(p => `<label class="plate-control"><span>${esc(p.label)}</span><input type="range" data-param="${esc(p.id)}" min="${p.min}" max="${p.max}" step="${p.step}" value="${positions[p.id]}" style="--at:${at(p)}%"><output>${paramText(positions[p.id], p.step)}</output></label>`).join('')}</div>` : ''}
      <div class="visually-hidden plate-values"></div>`;
    values(); bind();
    // A new width keeps the value that was being read.
    if (shown !== undefined) read_(Math.min(shown, k));
  }
  const at = p => (positions[p.id] - p.min) / (p.max - p.min) * 100;
  function values() {
    const t = table(scene, positions);
    body.querySelector('.plate-values').innerHTML = `<table><caption>${esc(w.values.replace('{title}', plate.title))}${t.shown < t.total ? '. ' + w.some.replace('{shown}', t.shown).replace('{total}', t.total) : ''}</caption><thead><tr><th scope="col">${esc(plate.x.label ?? 'x')}</th>${scene.marks.map(m => `<th scope="col">${esc(m.label)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr><th scope="row">${esc(r.label)}</th>${r.cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function read_(k) {
    const stage = body.querySelector('.plate-stage'), guide = stage.querySelector('.plate-guide'), band = stage.querySelector('.plate-guide-band'), line = body.querySelector('.plate-reading');
    shown = k;
    if (k === undefined) { delete stage.dataset.reading; delete el.dataset.reading; line.textContent = ''; return; }
    const s = stopAt(scene, k, positions), { box } = scene;
    stage.dataset.reading = ''; el.dataset.reading = '';
    if (s.band || s.row) { const [x, y, wd, h] = s.band ? [s.band[0], box.t, s.band[1] - s.band[0], box.b - box.t] : [0, s.row[0] - 2, scene.width, s.row[1] - s.row[0]]; for (const [n, v] of Object.entries({ x, y, width: wd, height: h })) band.setAttribute(n, v); band.style.display = ''; guide.setAttribute('d', ''); }
    else { band.style.display = 'none'; guide.setAttribute('d', `M${s.x} ${box.t}V${box.b}`); }
    stage.querySelectorAll('.plate-at').forEach((c, i) => { const v = s.values.find(q => q.i === i); c.toggleAttribute('data-shown', v?.y !== undefined); if (v?.y !== undefined) { c.setAttribute('cx', s.x); c.setAttribute('cy', v.y); } });
    line.innerHTML = `${esc(s.axis ?? '')} <b>${esc(s.label)}</b>: ` + s.values.map(v => esc(v.label) + ` <b>${esc(v.text)}</b>`).join(' · ');
    const probe = stage.querySelector('.plate-probe'); probe.value = k; probe.setAttribute('aria-valuetext', readingText(s));
  }
  /** The one path a slider takes: `d` on the lines that are there, one number, one custom property. No layout, no React. */
  function move() {
    for (const m of scene.marks) body.querySelector(`[data-part="${m.id}"] .plate-line`).setAttribute('d', scene.curve(m.i, positions));
    for (const p of plate.params) { const input = body.querySelector(`[data-param="${p.id}"]`); input.value = positions[p.id]; input.style.setProperty('--at', at(p) + '%'); input.nextElementSibling.textContent = paramText(positions[p.id], p.step); }
    el.querySelector('[data-tool="reset"]')?.toggleAttribute('data-idle', !moved());
    if (shown !== undefined) read_(shown);
  }
  function bind() {
    const stage = body.querySelector('.plate-stage'), probe = stage.querySelector('.plate-probe'), svg = stage.querySelector('svg');
    const point = e => { const r = svg.getBoundingClientRect(), k = scene.width / r.width; read_(nearestStop(scene, (e.clientX - r.left) * k, (e.clientY - r.top) * k)); };
    stage.onpointermove = point; stage.onpointerdown = point;
    stage.onpointerleave = e => { if (e.pointerType === 'mouse' && document.activeElement !== probe) read_(); };
    probe.oninput = () => read_(+probe.value); probe.onfocus = () => { if (probe.matches(':focus-visible')) read_(+probe.value); }; probe.onblur = () => read_();
    probe.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); read_(); } };
    body.querySelectorAll('[data-param]').forEach(input => {
      input.oninput = () => { positions[input.dataset.param] = +input.value; move(); };
      input.onchange = () => { values(); options.onMove?.({ ...positions }); };
    });
  }
  function reset() {
    const from = { ...positions }, to = Object.fromEntries(plate.params.map(p => [p.id, p.value])), start = performance.now();
    const length = still() ? 0 : 240 * (document.documentElement.hasAttribute('data-slow') ? 4 : 1);
    const step = now => {
      const t = length ? Math.min(1, (now - start) / length) : 1, e = 1 - (1 - t) ** 3;
      for (const p of plate.params) positions[p.id] = t === 1 ? to[p.id] : from[p.id] + (to[p.id] - from[p.id]) * e;
      move(); if (t < 1) requestAnimationFrame(step); else { values(); options.onMove?.({ ...positions }); }
    };
    step(start);
  }
  function swap() {
    showing = !showing;
    const b = el.querySelector('[data-tool="source"]'), label = showing ? w.drawingBack : w.source;
    b.setAttribute('aria-pressed', showing); b.setAttribute('aria-label', label); b.title = label;
    if (!showing) { draw(); return; }
    body.innerHTML = editable ? `<textarea class="plate-source" aria-label="${w.sourceField}" spellcheck="false">${esc(pretty(text))}</textarea><ul class="plate-problems" role="status"></ul>`
      : `<pre class="plate-source" tabindex="0" aria-label="${w.sourceField}">${esc(pretty(text))}</pre>`;
    const field = body.querySelector('textarea');
    if (field) field.oninput = () => { const r = readPlate(field.value, sources); body.querySelector('.plate-problems').innerHTML = (r.problems ?? []).map(p => `<li>${esc(p)}</li>`).join(''); };
  }
  el.onclick = e => {
    const act = e.target.closest('[data-tool]')?.dataset.tool;
    if (act === 'reset') reset(); else if (act === 'source') swap(); else if (act === 'image') options.onImage?.(plate, { ...positions }, fromLine(plate, sources, w, true));
  };
  const fit = () => { const now = Math.round(body.clientWidth || 560); if (now === width) return; width = now; if (!showing) draw(); };
  fit(); new ResizeObserver(() => requestAnimationFrame(fit)).observe(el);
  if (options.ghost && !still()) {
    const old = readPlate(options.ghost, sources).plate;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.classList.add('plate-ghost');
    const before = layout(old, width, w); g.innerHTML = before.marks.map(m => m.d ? `<path class="plate-line" d="${m.d}"/>` : (m.rects ?? []).map(r => `<rect class="plate-bar" x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"/>`).join('')).join('');
    body.querySelector('.plate-marks').parentElement.prepend(g); g.ontransitionend = () => g.remove();
  }
  return { plate, get scene() { return scene; }, get positions() { return positions; } };
}
export const pretty = formatSource;
