/*
 * Phase 34: a plate as a picture for a slide or a note.
 * Always use the light palette for exported figures. Illustrations are rasterized
 * from the rebuilt React tree only. The input XML is never given to an image.
 */
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ComparePlate, TimelinePlate, GraphPlate, PlateData, Positions, SvgPlate } from './schema';
import { type Mark, layout, measure, paramText, wrap, LINE } from './geometry';
import { DASHES, HATCHES, MAIN, POINTS, TILE } from './marks';

interface Options { sources?: readonly { page: number }[]; positions?: Positions; foot: string; words: { missing: string; legend?: string } }
type Rectangle = Pick<NonNullable<Mark['rects']>[number], 'x' | 'y' | 'width' | 'height'>;
type Style = { size?: number; ink?: string; face?: string; weight?: number; anchor?: 'start' | 'middle' | 'end' };

export const IMAGE = { width: 720, pad: 32, scale: 2 };
const SERIF = '"Newsreader Variable", "Songti SC", "Noto Serif SC", Georgia, serif', SANS = '"DM Sans Variable", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';

/** The light tokens, read from the stylesheet, so no colour is written twice. */
export function lightInks() {
  const probe = document.createElement('div');
  probe.className = 'app-shell'; probe.dataset.theme = 'light'; probe.hidden = true;
  const swatch = probe.appendChild(document.createElement('i'));
  document.body.append(probe);
  const read = (name: string) => { swatch.style.color = `var(--${name})`; return getComputedStyle(swatch).color; };
  const inks = Object.fromEntries(['sheet', 'ink', 'muted', 'quiet', 'accent', 'line', 'strong-line'].map(n => [n, read(n)]));
  probe.remove();
  return inks;
}

/** `foot` is the source line in words, pages and all. `positions` are the sliders as the reader sees them. */
export function drawImage(plate: PlateData, { positions = {}, foot, words, inks, canvas = document.createElement('canvas') }:
  Options & { inks: Record<string, string>; canvas?: HTMLCanvasElement }) {
  const { width, pad, scale } = IMAGE, inner = width - 2 * pad;
  const params = plate.type === 'function' ? plate.params.map(p => ({ ...p, at: positions[p.id] ?? p.at })) : [];
  const scene = layout(plate.type === 'function' ? { ...plate, params } : plate, inner, words);
  const title = wrap(plate.title, inner, 3, 20 * .92).lines, caption = plate.caption ? wrap(plate.caption, inner, 3, 13).lines : [];
  const sliders = params.length ? wrap(params.map(p => p.label + ' ' + paramText(p.at, p.step)).join('  ·  '), inner, 3).lines : [];
  const feet = wrap(foot, inner, 3).lines;
  const entries = scene.marks.length > 1 ? scene.marks : [], rows: [Mark, number][][] = [[]];
  let used = 0;
  for (const m of entries) { const w = 32 + measure(m.label) + 16; if (used + w > inner && rows.at(-1)!.length) { rows.push([]); used = 0; } rows.at(-1)!.push([m, used]); used += w; }
  const keyHeight = entries.length ? rows.length * 20 + 4 : 0;
  const height = pad + 16 + title.length * 26 + 8 + keyHeight + scene.height + 12 + caption.length * 18 + sliders.length * LINE + (caption.length + sliders.length ? 10 : 0) + feet.length * LINE + 14 + pad - 8;
  canvas.width = width * scale; canvas.height = Math.ceil(height * scale);
  const c = canvas.getContext('2d');
  if (!c) throw new Error('No canvas');
  c.scale(scale, scale); c.fillStyle = inks.sheet; c.fillRect(0, 0, width, height); c.translate(pad, pad);
  const rule = (y: number, w: number, ink: string) => { c.fillStyle = ink; c.fillRect(0, y, inner, w); };
  const say = (text: string, x: number, y: number, { size = 12, ink = inks.muted, face = SANS, weight = 420, anchor = 'start' }: Style = {}) => { c.font = `${weight} ${size}px ${face}`; c.fillStyle = ink; c.textAlign = anchor === 'middle' ? 'center' : anchor; c.fillText(text, x, y); };
  const line = (d: string, i: number, main: boolean) => { const s = main ? MAIN : DASHES[i]; c.setLineDash(s.dash ? s.dash.split(' ').map(Number) : []); c.lineWidth = s.width; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = main ? inks.accent : inks.muted; c.stroke(new Path2D(d)); c.setLineDash([]); };
  const bar = (r: Rectangle, i: number, main: boolean) => {
    c.fillStyle = c.strokeStyle = main ? inks.accent : inks.quiet; c.lineWidth = 1;
    if (!i) c.fillRect(r.x, r.y, r.width, r.height);
    else if (HATCHES[i]) {
      c.save(); c.beginPath(); c.rect(r.x, r.y, r.width, r.height); c.clip(); c.lineWidth = i === 3 ? 2 : 1.25; c.lineCap = 'round';
      const tile = new Path2D(HATCHES[i]), x0 = Math.floor(r.x / TILE) * TILE, y0 = Math.floor(r.y / TILE) * TILE;
      for (let x = x0; x < r.x + r.width; x += TILE) for (let y = y0; y < r.y + r.height; y += TILE) { c.save(); c.translate(x, y); c.stroke(tile); c.restore(); }
      c.restore();
    }
    c.strokeRect(r.x, r.y, r.width, r.height);
  };
  const dot = ([x, y]: [number, number], i: number, main: boolean, small = false) => { c.save(); c.translate(x, y); const p = new Path2D(POINTS[small ? 0 : i]); c.lineWidth = 1.5; c.fillStyle = main ? inks.accent : small ? inks.muted : inks.sheet; c.strokeStyle = small ? inks.sheet : main ? inks.accent : inks.muted; c.fill(p); c.stroke(p); c.restore(); };

  rule(0, 1, inks['strong-line']); rule(3, 1, inks['strong-line']);
  let y = 16;
  for (const t of title) say(t, 0, (y += 26) - 6, { size: 20, ink: inks.ink, face: SERIF, weight: 500 });
  y += 8;
  for (const row of rows) for (const [m, x] of row) {
    const at = y + rows.indexOf(row) * 20;
    c.save(); c.translate(x, at);
    if (m.kind === 'bars') bar({ x: 2, y: 1, width: 20, height: 10 }, m.i, m.main); else if (m.kind === 'points') dot([12, 6], m.i, m.main); else line('M1 6H23', m.i, m.main);
    c.restore();
    say(m.label, x + 32, at + 10, { ink: m.main ? inks.ink : inks.muted, weight: m.main ? 560 : 420 });
  }
  y += keyHeight;
  c.save(); c.translate(0, y);
  const { box } = scene;
  c.lineWidth = 1; c.strokeStyle = inks.line; for (const g of scene.grid) c.stroke(new Path2D(`M${box.l} ${g}H${box.r}`));
  for (const t of scene.yTicks) say(t.text, box.l - 8, t.y + 4, { anchor: 'end' });
  for (const t of scene.xTicks) (t.lines ?? [t.text]).forEach((s, k) => say(s, t.x, scene.across ? t.y! + k * LINE : box.b + 18 + k * LINE, { anchor: t.anchor }));
  if (scene.labels.y) say(scene.labels.y, 0, 11);
  if (scene.labels.x) say(scene.labels.x, (box.l + box.r) / 2, scene.height - 4, { anchor: 'middle' });
  c.save(); if (!scene.across) { c.beginPath(); c.rect(box.l - 4, box.t - 4, box.r - box.l + 8, box.b - box.t + 8); c.clip(); }
  for (const m of scene.marks) if (m.fill) { c.globalAlpha = m.main ? .14 : .1; c.fillStyle = m.main ? inks.accent : inks.quiet; c.fill(new Path2D(m.fill)); c.globalAlpha = 1; }
  // The clay one last, so nothing crosses over it.
  for (const m of [...scene.marks].sort((a, b) => Number(a.main) - Number(b.main))) {
    if (m.rects) m.rects.forEach(r => bar(r, m.i, r.main));
    if (m.d) line(m.d, m.i, m.main);
    m.dots?.forEach(p => dot(p, m.i, m.main, m.kind !== 'points'));
  }
  c.restore();
  c.strokeStyle = inks.muted; c.lineWidth = 1; c.stroke(new Path2D(scene.axis));
  for (const n of scene.notes) say(n.text, n.x, n.y, { anchor: n.anchor, ink: n.quiet ? inks.quiet : inks.muted });
  c.restore();
  y += scene.height + 12;
  for (const t of caption) say(t, 0, (y += 18) - 5, { size: 13 });
  for (const t of sliders) say(t, 0, (y += LINE) - 4, { ink: inks.ink });
  if (caption.length + sliders.length) y += 10;
  for (const t of feet) say(t, 0, (y += LINE) - 4);
  rule(y + 6, 1, inks['strong-line']);
  return canvas;
}

async function illustration(plate: SvgPlate, inks: Record<string, string>) {
  const base = IMAGE.width - IMAGE.pad * 2;
  const minWidth = Math.min(2048, plate.width * 12 / 14);
  const maxWidth = Math.min(2048, Math.max(1, Math.round(plate.width * 16 / 14)));
  const width = Math.max(1, Math.round(Math.max(minWidth, Math.min(base, maxWidth))));
  const height = Math.min(2048, Math.max(1, width * plate.height / plate.width));
  const host = document.createElement('div');
  const root = createRoot(host);
  let xml: string;
  try {
    flushSync(() => root.render(plate.drawing));
    const svg = host.querySelector('svg')!;
    svg.setAttribute('width', String(width * IMAGE.scale));
    svg.setAttribute('height', String(Math.ceil(height * IMAGE.scale)));
    svg.setAttribute('font-size', '14');
    svg.setAttribute('font-family', 'sans-serif');
    // Standalone SVG images cannot inherit the reader's theme or web fonts.
    for (const name of ['ink', 'muted', 'line', 'paper', 'accent'])
      svg.style.setProperty('--' + name, inks[name === 'paper' ? 'sheet' : name]);
    xml = new XMLSerializer().serializeToString(svg);
  } finally { root.unmount(); }
  const image = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  try {
    image.src = url;
    await image.decode();
    return { width, height, image };
  } finally { URL.revokeObjectURL(url); }
}

function studyScene(plate: ComparePlate | TimelinePlate, { sources, words }: Options, inks: Record<string, string>) {
  const label = (s: string, refs: number[]) => s + refs.map(i => sources?.[i] ? ' p. ' + sources[i].page : '').join('');
  const table = plate.type === 'compare';
  const rows = table ? [['', ...plate.columns], ...plate.rows.map(row => [label(row.label, row.cites),
    ...row.cells.map(cell => label(cell.text ?? words.missing, cell.cites))])]
    : plate.events.map(e => [e.when, label(e.label, e.cites)]);
  const width = Math.max(IMAGE.width - 2 * IMAGE.pad, rows[0].length * 160);
  const col = table ? width / rows[0].length : 160;
  let height = 0;
  const lines = rows.map(row => {
    const cells = row.map((text, j) => wrap(text, (table || !j ? col : width - col) - 32, 80, 14).lines);
    const y = height + 20;
    height += 16 + 18 * Math.max(...cells.map(cell => cell.length));
    return { cells, y, bottom: height };
  });
  return { width, height, paint(c: CanvasRenderingContext2D) {
    if (!table) {
      c.fillStyle = inks['strong-line'];
      c.fillRect(col, 16, 1, lines.at(-1)!.y - 20);
    }
    lines.forEach(({ cells, y, bottom }, i) => {
      if (table) {
        c.fillStyle = i ? inks.line : inks['strong-line'];
        c.fillRect(0, bottom, width, 1);
      } else {
        c.beginPath();
        c.arc(col, y - 4, 4, 0, 2 * Math.PI);
        c.fillStyle = plate.events[i].main ? inks.accent : inks.sheet;
        c.strokeStyle = plate.events[i].main ? inks.accent : inks.muted;
        c.fill();
        c.stroke();
      }
      cells.forEach((cell, j) => {
        c.font = (table && (!i || !j) ? '560' : '420') + ' 13px ' + SANS;
        c.fillStyle = (table ? !i || (j && plate.rows[i - 1].cells[j - 1].text === null) : !j) ? inks.muted : inks.ink;
        c.textAlign = !table && !j ? 'right' : 'left';
        cell.forEach((line, k) => c.fillText(line, table ? col * j + 8 : col + (j ? 16 : -16), y + k * 18));
      });
    });
  } };
}

async function diagramImage(plate: GraphPlate | SvgPlate | TimelinePlate | ComparePlate, options: Options, inks: Record<string, string>) {
  const { foot } = options;
  const scene = plate.type === 'svg' ? await illustration(plate, inks)
    : plate.type === 'timeline' || plate.type === 'compare' ? studyScene(plate, options, inks)
    : (await import('./flow')).flowLayout(plate, IMAGE.width - IMAGE.pad * 2);
  const inner = Math.max(IMAGE.width - IMAGE.pad * 2, scene.width);
  const title = wrap(plate.title, inner, 3, 20).lines;
  const caption = plate.caption ? wrap(plate.caption, inner, 24).lines : [];
  const legend = plate.type === 'concept' && plate.edges.length ? options.words.legend : undefined;
  const feet = [legend, foot].flatMap(line => line ? wrap(line, inner, 4).lines : []);
  const gap = caption.length && feet.length ? 8 : 0;
  const top = 24 + title.length * 26;
  const width = inner + IMAGE.pad * 2, height = IMAGE.pad * 2 + top + scene.height + (caption.length + feet.length) * 18 + gap + 20;
  // Large disconnected graphs can exceed browser canvas limits at 2x.
  const scale = Math.min(IMAGE.scale, 8192 / width, 8192 / height, Math.sqrt(16_000_000 / (width * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const c = canvas.getContext('2d');
  if (!c) throw new Error('No canvas');
  c.scale(scale, scale);
  c.fillStyle = inks.sheet;
  c.fillRect(0, 0, width, height);
  c.translate(IMAGE.pad, IMAGE.pad);
  c.fillStyle = inks['strong-line'];
  for (const y of [0, 3, height - IMAGE.pad * 2]) c.fillRect(0, y, inner, 1);
  c.fillStyle = inks.ink;
  c.font = `500 20px ${SERIF}`;
  title.forEach((s, i) => c.fillText(s, 0, 32 + i * 26));
  c.font = `420 12px ${SANS}`;
  c.fillStyle = inks.muted;
  let y = top + scene.height + 22;
  caption.forEach((s, i) => c.fillText(s, 0, y + i * 18));
  y += caption.length * 18 + gap;
  feet.forEach((s, i) => c.fillText(s, 0, y + i * 18));
  c.translate((inner - scene.width) / 2, top);
  if ('paint' in scene) { scene.paint(c); return canvas; }
  if ('image' in scene) {
    c.drawImage(scene.image, 0, 0, scene.width, scene.height);
    return canvas;
  }
  c.textAlign = 'center';
  for (const e of scene.edges) {
    c.save();
    c.strokeStyle = inks.muted;
    c.lineWidth = 1.25;
    if (e.dashed) c.setLineDash([4, 4]);
    c.stroke(new Path2D(e.path));
    c.setLineDash([]);
    c.strokeStyle = inks.sheet;
    c.lineWidth = 5;
    e.lines.forEach((s, i) => {
      const y = e.y + 4 + (i - (e.lines.length - 1) / 2) * 18;
      c.strokeText(s, e.x, y);
      c.fillText(s, e.x, y);
    });
    c.translate(e.tip.x, e.tip.y);
    c.rotate(e.angle);
    c.fill(new Path2D('M0 0L-8 -4V4Z'));
    c.restore();
  }
  c.font = `420 13px ${SANS}`;
  for (const n of scene.nodes) {
    c.save();
    c.translate(n.x, n.y);
    const path = new Path2D(n.path);
    c.fillStyle = inks.sheet;
    c.fill(path);
    c.strokeStyle = n.main ? inks.accent : inks.muted;
    c.lineWidth = n.main ? 2 : 1.25;
    c.stroke(path);
    c.fillStyle = inks.ink;
    n.lines.forEach((s, i) => c.fillText(s, 0, 4.5 + (i - (n.lines.length - 1) / 2) * 18));
    c.restore();
  }
  return canvas;
}

/** Waits for the app's fonts, 1.5 s at most, as the session image does. */
export async function plateImage(plate: PlateData, options: Options) {
  const text = (plate.type === 'svg' ? plate.title + (plate.caption ?? '') : JSON.stringify(plate)) + options.foot;
  const fonts = Promise.all([document.fonts.load(`500 20px ${SERIF}`, text), document.fonts.load(`420 12px ${SANS}`, text), document.fonts.load(`560 12px ${SANS}`, text)]).catch(() => {});
  await Promise.race([fonts, new Promise(done => setTimeout(done, 1500))]);
  const inks = lightInks();
  const canvas = plate.type !== 'chart' && plate.type !== 'function' ? await diagramImage(plate, options, inks) : drawImage(plate, { ...options, inks });
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('No image');
  return blob;
}
