/*
 * node design/phase34/tools/build-specimens.mjs
 * Writes two drawings for people from the reference code, so they always show what the code does:
 *   assets/patterns/marks.svg         every dash, hatch and point, by position
 *   assets/glyphs/plate-anatomy.svg   a plate with its measures
 */
import { writeFileSync } from 'node:fs';
import { DASHES, HATCHES, MAIN, POINTS, TILE } from '../reference/marks.mjs';
import { layout } from '../reference/geometry.mjs';
import { readPlate } from '../reference/schema.mjs';
import { good, sources } from '../reference/fixtures.mjs';

const ink = { sheet: '#fdfcf9', ink: '#1f1d1a', muted: '#5c5852', quiet: '#736e67', accent: '#c0603c', line: '#e5e0d6', rule: '#d5cfc4' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const say = (x, y, t, o = '') => `<text x="${x}" y="${y}" ${o}>${esc(t)}</text>`;
const page = (w, h, title, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="DM Sans Variable, DM Sans, Noto Sans SC, sans-serif" font-size="12" fill="${ink.muted}">\n<title>${title}</title><rect width="${w}" height="${h}" fill="${ink.sheet}"/>\n${body}\n</svg>\n`;

const col = i => 96 + i * 76;
let marks = `<defs>${HATCHES.map((d, i) => d ? `<pattern id="h${i}" width="${TILE}" height="${TILE}" patternUnits="userSpaceOnUse"><path d="${d}" fill="none" stroke="${ink.quiet}" stroke-width="${i === 3 ? 2 : 1.25}" stroke-linecap="round"/></pattern>` : '').join('')}</defs>`;
marks += ['Place', 'Line', 'Bar', 'Point'].map((t, k) => say(16, [28, 64, 116, 172][k], t)).join('');
for (let i = 0; i < 7; i++) {
  const main = i === 6, x = col(i), s = main ? MAIN : DASHES[i], c = main ? ink.accent : ink.muted;
  marks += say(x + 28, 28, main ? 'main' : i, 'text-anchor="middle"')
    + `<path d="M${x} 60h56" stroke="${c}" stroke-width="${s.width}" stroke-dasharray="${s.dash}" stroke-linecap="round" fill="none"/>`
    + `<rect x="${x + 14}" y="88" width="28" height="48" stroke="${main ? c : ink.quiet}" fill="${main ? c : !i ? ink.quiet : HATCHES[i] ? `url(#h${i})` : ink.sheet}"/>`
    + `<path transform="translate(${x + 28} 168)" d="${POINTS[main ? 0 : i]}" stroke="${c}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" fill="${main ? c : ink.sheet}"/>`;
}
writeFileSync(new URL('../assets/patterns/marks.svg', import.meta.url), page(640, 196, 'How marks are told apart', marks));

const { plate } = readPlate(JSON.stringify(good.function), sources), s = layout(plate, 440), X = 40, top = 100;
const call = (y, text, sub, from = X + 440) => `<path d="M${from + 8} ${y}H${X + 476}" stroke="${ink.quiet}"/><circle cx="${from + 8}" cy="${y}" r="2" fill="${ink.quiet}"/>` + say(X + 484, y + 4, text, `fill="${ink.ink}"`) + (sub ? say(X + 484, y + 20, sub) : '');
let a = `<path d="M${X} 25h440M${X} 28h440" stroke="${ink.rule}"/>` + say(X, 58, plate.title, `font-family="Newsreader Variable, Newsreader, serif" font-size="16" font-weight="500" fill="${ink.ink}"`);
s.marks.forEach((m, i) => { a += `<path d="M${X + 1 + i * 100} 80h22" stroke="${m.main ? ink.accent : ink.muted}" stroke-width="${m.main ? 2.25 : 1.75}"/>` + say(X + 32 + i * 100, 84, m.label, m.main ? `fill="${ink.ink}" font-weight="560"` : ''); });
a += `<g transform="translate(${X} ${top})">` + s.grid.map(y => `<path d="M${s.box.l} ${y}H${s.box.r}" stroke="${ink.line}"/>`).join('') + s.yTicks.map(t => say(s.box.l - 8, t.y + 4, t.text, 'text-anchor="end"')).join('') + s.xTicks.map(t => say(t.x, s.box.b + 18, t.text, `text-anchor="${t.anchor}"`)).join('')
  + say(0, 11, s.labels.y) + say((s.box.l + s.box.r) / 2, s.height - 4, s.labels.x, 'text-anchor="middle"') + s.marks.map(m => `<path d="${m.d}" fill="none" stroke="${m.main ? ink.accent : ink.muted}" stroke-width="${m.main ? 2.25 : 1.75}"/>`).join('') + `<path d="${s.axis}" stroke="${ink.muted}"/></g>`;
let y = top + s.height + 12;
a += say(X, y, 'estimated effect 0.85: no effect 0.0181 · true effect 0.95') ;
const slider = y + 6;
plate.params.forEach((p, i) => { const at = slider + 16 + 32 * i, x = X + 144, w = 220, k = (p.value - p.min) / (p.max - p.min) * w; a += say(X, at + 4, p.label) + `<path d="M${x} ${at}h${w}" stroke="${ink.line}" stroke-width="4" stroke-linecap="round"/><path d="M${x} ${at}h${k}" stroke="${ink.quiet}" stroke-width="4" stroke-linecap="round"/><circle cx="${x + k}" cy="${at}" r="7.25" fill="${ink.sheet}" stroke="${ink.muted}" stroke-width="1.5"/>` + say(X + 440, at + 4, p.value, `text-anchor="end" font-size="13" fill="${ink.ink}"`); });
const foot = slider + 64 + 20;
a += say(X, foot, 'Illustration by AI, with example values') + `<path d="M${X} ${foot + 16}h440" stroke="${ink.rule}"/>`;
a += call(26, 'Double rule, 3px, --strong-line') + call(54, 'Title: serif 16 / 500, balanced', 'Then the key, only for two marks or more') + call(top + 60, 'Drawing: width × 0.5, 176 to 300px', '1 unit = 1px. Text is always 12px')
  + call(top + s.base, 'Zero line --muted, grid --line', 'Axis fixed from every slider’s ends') + call(y - 4, 'Reading line: room kept, 1 to 3 lines', 'Empty until pointed at or focused') + call(slider + 32, 'Sliders: 32px rows, 44px on touch', 'Graphite. Clay belongs to the main line') + call(foot - 4, 'Source line: always there', 'Tools at the end: reset, source, image') ;
writeFileSync(new URL('../assets/glyphs/plate-anatomy.svg', import.meta.url), page(780, foot + 36, 'Anatomy of a plate', a));
