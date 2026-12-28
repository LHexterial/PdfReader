/* Phase 34 review board. Every plate goes through the reference checker and geometry. No network, no model: replies are scripted. */
import { addIcons, art, boot, ic, scene, L, isZh } from '../../phase28/mockups/kit.js';
import { icons } from '../../phase32/icons/icons.mjs';
import { icons as ask } from '../../phase31/icons/icons.mjs';
import { good, broken, sources } from '../reference/fixtures.mjs';
import { plateImage } from '../reference/image.mjs';
import { mountPlate, esc } from './plate.js';

const lucide = { rotate: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5', code: 'm16 18 6-6-6-6M8 6l-6 6 6 6', imageDown: 'M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.8 0L6 21M14 19l3 3 3-3M17 22v-5.5M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4' };
addIcons({ ...icons, ...ask, ...Object.fromEntries(Object.entries(lucide).map(([k, d]) => [k, { node: [['path', { d }]] }])) });

// The words come from the strings file itself, so the board can't show a wording that isn't there.
const rows = (await (await fetch('../copy/strings.md')).text()).matchAll(/^\| `(\w+)` \| (.+?) \| (.+?) \|/gm);
const table = [...rows].map(m => [m[1], m[2], m[3]]);
export const words = () => ({ zh: isZh(), ...Object.fromEntries(table.map(([k, en, zh]) => [k, isZh() ? zh : en])) });
const arts = { misprint: await art('../assets/artwork/spot-misprint.svg'), drafting: await art('../assets/artwork/loop-drafting.svg') };

/* Chinese versions of the plates shown in prose. The others stay as they are: they test shapes, not words. */
const zhText = { 'More data, less overlap': '样本越多，重叠越少', 'estimated effect': '效应估计值', density: '密度', 'sample size': '样本量', 'true effect': '真实效应', 'no effect': '无效应', 'half the effect': '一半效应', 'Recall by delay': '回忆率随时间的变化', days: '天', 'recall, %': '回忆率，%', 'with pauses': '有停顿', without: '无停顿',
  'Readers needed per group': '每组所需读者', readers: '人数', Large: '大', Medium: '中', Small: '小', Unknown: '未知', 'Speed and understanding': '阅读速度与理解', 'words per minute': '每分钟词数', score: '得分', 'first language': '母语', 'second language': '第二语言', aloud: '朗读', 'Pages still to read': '剩余页数', week: '周', pages: '页', left: '剩余', planned: '计划' };
const swap = v => typeof v === 'string' ? zhText[v] ?? v : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'expr' || k === 'id' ? x : swap(x)])) : v;
const src = p => JSON.stringify(isZh() ? swap(p) : p);
const slot = (name, extra = '') => `<div data-plate="${name}" ${extra}></div>`;
const mount = (shell, extra = {}) => shell.querySelectorAll('[data-plate]').forEach(el => { const name = el.dataset.plate; el.mounted = mountPlate(el, src(good[name]), { sources, words: words(), art: arts, onImage: save, ...extra }); });
async function save(plate, positions, foot) {
  const blob = await plateImage(plate, { positions, foot, words: words() }), a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: plate.title + '.png' });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const wait = text => `<div class="plate"><div class="plate-wait" role="status"><span data-art>${arts.drafting}</span>${text}</div></div>`;
const cap = text => `<p class="small">${text}</p>`;

scene({ id: 'function', title: 'Function plate', ref: 'WP3 · WP4', note: 'Drag a slider: the curves move and the axes hold still. Point at the drawing, or Tab to it and use the arrow keys, to read values. Reset glides back.',
  actions: [['print', 'Print it']], render: () => `<div class="paper"><p>${L('The curve for the true effect only gets narrower. It doesn’t move.', '真实效应的曲线只会变窄，位置不变')}</p>${slot('function')}</div>`,
  after: shell => mount(shell), play: shell => shell.querySelectorAll('[data-plate]').forEach(el => { const next = el.cloneNode(false); next.removeAttribute('class'); el.replaceWith(next); mountPlate(next, src(good.function), { sources, words: words(), art: arts, onImage: save, print: true }); }) });

scene({ id: 'charts', title: 'Charts', ref: 'WP3', note: 'Line with a missing value, picked-out bar, scatter, area. Greys and one clay mark.', actions: [['print', 'Print them']],
  render: () => `<div class="paper pair">${['line', 'bar', 'scatter', 'area'].map(n => slot(n)).join('')}</div>`, after: shell => mount(shell),
  play: shell => shell.querySelectorAll('[data-plate]').forEach(el => { const next = el.cloneNode(false); next.removeAttribute('class'); el.replaceWith(next); mountPlate(next, src(good[next.dataset.plate]), { sources, words: words(), art: arts, onImage: save, print: true }); }) });

scene({ id: 'edges', title: 'Awkward data', ref: 'WP3 · golden scenes', note: 'Six series told apart by hatching, names too long to stand, gaps, a log axis, one point, equal values, signs, a pole.',
  render: () => `<div class="paper pair">${['groups', 'names', 'gaps', 'log', 'one', 'equal', 'signs', 'pole', 'logs', 'five', 'read'].map(n => slot(n)).join('')}</div>`, after: shell => mount(shell) });

scene({ id: 'states', title: 'States', ref: 'WP2 · brief §4.4', note: 'Being drawn, being corrected, damaged, from a newer version, a kind that comes later, and the source view.',
  render: () => { const w = words(); return `<div class="paper pair"><div>${cap('Drawing')}${wait(w.drawing)}</div><div>${cap('Correcting')}${wait(w.correcting)}</div><div>${cap('Damaged')}<div data-raw="4"></div></div><div>${cap('Newer version')}<div data-raw="v2"></div></div><div>${cap('Later type')}<div data-raw="flow"></div></div><div>${cap('Source, editable')}<div data-src></div></div></div>`; },
  after: shell => { const o = { sources, words: words(), art: arts, onImage: save };
    shell.querySelectorAll('[data-raw]').forEach(el => mountPlate(el, el.dataset.raw === '4' ? src(broken[4][1]) : JSON.stringify(el.dataset.raw === 'v2' ? { v: 2, type: 'chart', title: 'From the future' } : { v: 1, type: 'flow', title: 'Steps', nodes: [{ id: 'a', label: 'Read' }] }), o));
    shell.querySelectorAll('[data-src]').forEach(el => { mountPlate(el, src(good.line), { ...o, editable: true }); el.querySelector('[data-tool="source"]').click(); }); } });

const half = p => ({ ...p, curves: [...p.curves, { id: 'half', label: 'half the effect', expr: 'sqrt(n/(2*pi))*exp(-n*(x-d/2)^2/2)' }] });
scene({ id: 'revise', title: 'Revised', ref: 'WP6 · motion row 5', note: '“Add a curve for half the effect.” The old lines stay in pencil while the new ones are plotted. A plate the reader has edited waits on a proof sheet instead, both drawings in full.', actions: [['revise', 'Revise it']],
  render: () => `<div class="paper"><div data-rev></div></div><p></p><div class="proof"><h4 class="head">${L('You edited this block, so check the change first.', '你编辑过此内容，请先核对修改')}</h4><h5>${L('Before', '修改前')}</h5><div class="plate-proof"><div data-a></div></div><h5>${L('After', '修改后')}</h5><div class="plate-proof"><div data-b></div></div><footer><button class="button">${L('Cancel', '取消')}</button><button class="button primary">${L('Apply', '应用')}</button></footer></div>`,
  after: shell => { const o = { sources, words: words(), art: arts, tools: false }; mountPlate(shell.querySelector('[data-rev]'), src(good.function), { ...o, tools: true, onImage: save }); mountPlate(shell.querySelector('[data-a]'), src(good.line), o); mountPlate(shell.querySelector('[data-b]'), src({ ...good.line, mark: 'bar', series: good.line.series.map(s => ({ ...s, points: s.points.map(([x, y]) => [String(x), y]) })) }), o); },
  play: shell => { const el = shell.querySelector('[data-rev]'), next = el.cloneNode(false); next.removeAttribute('class'); el.replaceWith(next); mountPlate(next, src(half(good.function)), { sources, words: words(), art: arts, print: true, ghost: src(good.function), onImage: save }); } });

scene({ id: 'places', title: 'Where it stands', ref: 'WP5 · WP6 · WP7', note: 'Show me in the selection popover, the answer in the chat, the composer slip while revising, and a plate kept in the notebook with its folio in the margin.',
  render: () => { const w = words(); return `<div class="pair"><div>${cap('Selection popover')}<div class="pop"><button class="icon-button" title="${L('Ask about this', '就此提问')}">${ic('AskPage')}</button><button class="icon-button" title="${w.showMe}">${ic('Plate')}</button></div>
    ${cap('Chat')}<div class="paper"><div class="ask-line">${w.showQuestion}</div><p>${L('Recall falls fastest on the first day <button class="page-cite">p. 7</button>.', '回忆率在第一天下降最快 <button class="page-cite">p. 7</button>')}</p>${slot('line')}</div></div>
    <div>${cap('Composer, revising')}<div class="slip">${ic('Plate')}<div><strong>${w.revising}</strong><span>${isZh() ? '回忆率随时间的变化' : 'Recall by delay'}</span></div></div>
    ${cap('Notebook')}<div class="paper kept"><i>p. 7</i><div>${slot('bar')}</div></div></div></div>`; }, after: shell => mount(shell) });

scene({ id: 'image', title: 'Saved image', ref: 'WP7 · reference/image.mjs', note: 'Drawn on a canvas from the same scene: 720px wide at 2×, always the light palette, title and source line included.',
  render: () => `<div class="pair">${['function', 'line', 'groups', 'names'].map(n => `<canvas class="shot" data-shot="${n}"></canvas>`).join('')}</div>`,
  after: async shell => { const { drawImage, lightInks } = await import('../reference/image.mjs'), { readPlate } = await import('../reference/schema.mjs'), { fromLine } = await import('./plate.js'); await document.fonts.load('500 20px "Newsreader Variable"'); await document.fonts.load('420 12px "DM Sans Variable"');
    shell.querySelectorAll('[data-shot]').forEach(canvas => { const { plate } = readPlate(src(good[canvas.dataset.shot]), sources); drawImage(plate, { canvas, words: words(), inks: lightInks(), foot: fromLine(plate, sources, words(), true) }); }); } });

scene({ id: 'art', title: 'Icons and art', ref: 'ASSETS.md', note: 'One new drawing. The icons were drawn in Phase 32 or come from lucide.',
  render: () => { const w = words(); return `<div class="paper"><div class="arts"><div data-art>${arts.drafting}<p class="small">loop-drafting</p></div><div data-art>${arts.misprint}<p class="small">spot-misprint</p></div></div>
    <div class="icons">${[['Plate', w.showMe], ['rotate', w.reset], ['code', w.source], ['imageDown', w.image], ['Revise', L('Revise with AI', '用 AI 修改')]].map(([n, t]) => `<span><b style="display:flex;gap:8px;align-items:end">${ic(n, 12)}${ic(n, 16)}${ic(n, 20)}</b>${esc(t)}</span>`).join('')}</div></div>`; } });

await boot({ title: 'Phase 34 · Plates', intro: 'Charts, functions and sliders. The reference code in <code>design/phase34/reference</code> draws everything here.' });
if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
document.documentElement.dataset.ready = '';
