/*
 * Phase 29 · Research desk · review board. Reuses the Phase 28 board kit (../../phase28/mockups/kit.js and
 * board.css). Plan: plans/29-phase29-research-desk.md (W1–W7 referenced per scene).
 */
import { L, addIcons, art, boot, ic, kbd, lines, replay, scene } from '../../phase28/mockups/kit.js';
import { icons } from '../icons/icons.mjs';

addIcons(icons);
const A = (name) => `../assets/${name}`;
async function inlineArt(shell) {
  for (const node of shell.querySelectorAll('[data-art]')) node.innerHTML = await art(node.dataset.art);
}

/* ── Spine model (plan W5, revised): width from pages on the 4px grid, height from the thumbnail's 40-page rule ─── */
const width = (pages) => Math.round(Math.min(44, Math.max(28, 14 + 2.4 * Math.sqrt(pages))) / 4) * 4;
const height = (pages) => (pages > 40 ? 176 : 152);
/* Paper stocks (third pass): a hash of the document id picks one of four warm papers; ivory is the card's own. */
const STOCKS = ['ivory', 'cream', 'buff', 'stone'];
const fnv1a = (t) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const stockOf = (b) => b.stock ?? STOCKS[fnv1a(String(b.id ?? b.t)) % 4];
/* Page flags: the reader's highlight colours (core/pdf/annotationStyles.ts), most-used first, at most three. */
const HL = { amber: '240 184 71', mint: '99 191 150', sky: '92 171 219', rose: '224 122 150', violet: '166 133 214' };
const flagStep = (n) => (n >= 20 ? 3 : n >= 5 ? 2 : 1);
const hlCount = (b) => (b.hl ?? []).reduce((n, [, c]) => n + c, 0);
const books = () => [
  { t: 'Attention Is All You Need', p: 15, prog: .45, author: 'Vaswani', year: '2017', hl: [['amber', 23], ['sky', 4]] },
  { t: 'BERT: Pre-training of Deep Bidirectional Transformers', p: 16, prog: 1, author: 'Devlin', year: '2019', hl: [['amber', 9]] },
  { t: 'Deep Learning', p: 802, prog: .22, author: 'Goodfellow', pinned: true, hl: [['mint', 31], ['amber', 12], ['rose', 2]] },
  { t: L('Pattern Recognition and Machine Learning', '模式识别与机器学习'), p: 738, prog: .08, author: 'Bishop', year: '2006' },
  { t: 'Auto-Encoding Variational Bayes', p: 14, prog: .7, author: 'Kingma', year: '2013', hover: true, hl: [['amber', 12], ['mint', 3]] },
  { t: L('Uncertainty in Deep Learning', '深度学习中的不确定性'), p: 174, prog: .3, author: 'Gal', year: '2016' },
  { t: L('Thesis notes · chapter 3', '论文笔记 · 第三章'), p: 42, prog: .9, author: '', pinned: true },
  { t: 'Scaling Laws for Neural Language Models', p: 30, prog: 0, author: 'Kaplan', year: '2020' },
  { t: L('Lecture slides', '讲义'), p: 60, ghost: true, author: '', hl: [['violet', 6]] },
  { t: 'The Elements of Statistical Learning', p: 745, prog: .55, author: 'Hastie', year: '2009', hl: [['sky', 18], ['amber', 7]] },
  { t: L('Reading list', '阅读清单'), p: 4, prog: 0, author: '' },
  { t: 'Denoising Diffusion Probabilistic Models', p: 25, prog: .12, author: 'Ho', year: '2020', hl: [['rose', 3]] },
].map((b, i) => ({ id: `doc-${i + 1}`, ...b }));
const spine = (b, i = 0, extra = '') => {
  const w = width(b.p); const done = b.prog === 1;
  return `<button class="spine" style="--w:${w}px;--h:${height(b.p)}px;--i:${i};--progress:${b.prog ?? 0}"
    ${b.ghost ? 'data-ghost' : ''} ${w >= 40 ? 'data-two-line' : ''} ${b.hover ? 'data-hover' : ''} ${done ? 'data-finished' : ''}
    ${b.selected ? 'aria-selected="true"' : ''} ${stockOf(b) === 'ivory' ? '' : `data-stock="${stockOf(b)}"`}
    aria-label="${b.t}${hlCount(b) ? ` · ${hlCount(b)} ${L('highlights', '处划线')}` : ''}" ${extra}>
    ${b.hl?.length ? `<span class="spine-flags">${b.hl.slice(0, 3).map(([c, n]) => `<i style="--annotation-rgb:${HL[c]}" data-step="${flagStep(n)}"></i>`).join('')}</span>` : ''}
    <span class="spine-body"><span class="spine-title">${b.t}</span>${b.ghost ? '' : '<i class="spine-gauge"></i>'}</span>
    <span class="spine-plate">${b.pinned ? '<i class="spine-pin"></i>' : ''}<span class="spine-author">${b.year ?? `${b.p} p`}</span>
      ${done ? `<span class="spine-finished">${ic('check', 12)}</span>` : ''}</span>
  </button>`;
};
/* A Library list card, as it ships (library.css), to show the spine is the same object edge-on. */
const card = (b) => `<div style="display:grid;grid-template-columns:40px minmax(0,1fr) 16px;align-items:center;gap:12px;height:76px;padding:0 12px;border-radius:var(--radius-sm);background:var(--library-card-bg);box-shadow:var(--elev-1)">
  <span style="position:relative;justify-self:center;width:26px;height:34px">
    <i style="position:absolute;inset:0;translate:4px -3px;border-radius:4px;background:var(--sheet);box-shadow:var(--elev-1);border:var(--hairline) solid var(--sample-page-border)"></i>
    <i style="position:absolute;inset:0;display:grid;align-content:start;gap:4px;padding:8px 4px;border-radius:4px;background:var(--sample-front-bg);box-shadow:var(--elev-2);border:var(--hairline) solid var(--sample-page-border)">${'<b style="height:2px;border-radius:2px;background:var(--sample-line)"></b>'.repeat(3)}</i></span>
  <span style="min-width:0"><span style="display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:var(--weight-serif) var(--text-lg)/var(--leading-md) var(--serif);color:var(--library-title-ink)">${b.t}</span>
    <span style="display:block;color:var(--library-meta-ink);font-size:var(--text-sm)">${L('45% read', '已读 45%')} · ${L('2 h on this device', '本机 2 小时')}</span></span>
  <i style="justify-self:center;width:8px;height:8px;rotate:45deg;border-radius:1px;background:var(--pin-ink)"></i></div>`;

/* ── W5 · Shelf ─────────────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'shelf', nav: L('Shelf', '书脊视图'), ref: 'W5 · D7–D10 (revised)', height: 560,
  title: L('The shelf: the Library’s own drawing, made real', '书脊视图：把书架页自己的插画变成界面'),
  note: L('The spines and shelf are the Library hero drawing (library-shelf.svg) rendered live: paper spines with head and tail bands on a double-rule shelf with brackets. Each spine is a Library card edge-on — same paper, ink and shadow, lit from above — on laid paper, the shelf’s one motif. A double-ruled label (the About pane’s spine label) carries the year like a volume number, or the page count; a pin sets its clay lozenge into the label’s top rule. Shelf marks name where each shelf sits in the current sort. Two quiet colour accents break the row: each spine is one of four warm paper stocks (labels stay ivory, so they read as pasted on), and small page flags at the head show the reader’s own highlight colours, taller where a colour is used more. A spine without texture is a file that isn’t on this device.',
    '书脊视图就是书架首页插画（library-shelf.svg）的实时版本：带头尾带线的纸质书脊，立在带托架的双线书架上。每个书脊都是侧立的书架卡片——同样的纸、墨色和阴影，光从上方来——纸面是这个视图唯一的纹样：帘纹纸。双线标签（取自“关于”页的书脊标签）像卷号一样写着年份或页数；置顶时，陶土色菱形嵌在标签上沿。书架标记写明每层在当前排序中的位置。两处克制的色彩打破单调：每个书脊取四种暖色纸之一（标签保持象牙白，像贴上去的一样）；书头的小书签旗显示读者自己的划线颜色，用得越多越高。没有纸纹的书脊表示文件不在本机。'),
  actions: [['settle', L('Replay first visit', '重播首次落定')]],
  play: (shell) => replay(shell.querySelector('.shelf'), 'data-settle'),
  render: () => {
    const all = books();
    return `<div style="display:flex;align-items:center;gap:8px;padding:12px 16px 0">
        <span class="m-switcher" style="margin:0"><span>${ic('list', 14)}</span><span>${ic('grid', 14)}</span><span aria-current="true">${ic('libraryBig', 14)}</span></span>
        <span class="m-tabs" style="border:0;padding:0"><span aria-current="page">${L('All', '全部')} 12</span><span>Transformers 3</span><span>${L('Textbooks', '教材')} 4</span><span>${L('Bayesian', '贝叶斯')} 2</span></span>
        <span class="cap" style="margin-left:auto;white-space:nowrap">${L('Last read', '最近阅读')} ${ic('chevronDown', 12, 'style="display:inline;vertical-align:-2px"')}</span></div>
      <div class="shelf" style="padding-top:56px">
        <div class="shelf-row">${all.slice(0, 8).map((b, i) => spine(b, i)).join('')}</div>
        <div class="shelf-mark">${L('This week', '本周')}</div>
        <div class="shelf-row">${all.slice(8).map((b, i) => spine(b, i + 8)).join('')}</div>
        <div class="shelf-mark">${L('Earlier in December', '十二月早些时候')}</div>
      </div>
      <div class="tip shelf-tip" data-side="top" style="position:absolute;left:0;top:0;max-width:240px;--tail-x:16px">
        <div class="tip-note" style="font-size:var(--text-md)">Auto-Encoding Variational Bayes</div>
        <div class="tip-detail">Kingma, Welling · 2013</div>
        <div class="tip-detail">p. 10 / 14 · 70% · ${L('Bayesian', '贝叶斯')} · ${ic('arrows', 12, 'style="display:inline;vertical-align:-2px"')} 2</div>
        <div class="tip-detail">${L('15 highlights', '15 处划线')}</div></div>`;
  },
  after: (shell) => {
    // Tooltip above the hovered book's head, tail pointing down at it.
    const tip = shell.querySelector('.shelf-tip'); const book = shell.querySelector('.spine[data-hover]');
    const a = book.getBoundingClientRect(); const s = shell.getBoundingClientRect();
    Object.assign(tip.style, { left: `${a.left - s.left - 8}px`, top: `${a.top - s.top - tip.offsetHeight - 12}px` });
    tip.style.setProperty('--tail-x', `${a.width / 2 + 8}px`);
  },
});

/* ── Spine anatomy and states ─────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'anatomy', nav: L('Spine anatomy & states', '书脊结构与状态'), ref: 'W5 · D8 · D10 (revised)', height: 680,
  title: L('One object, two views: the card and its spine', '同一个对象的两种视图：卡片与书脊'),
  note: L('Every spine state maps to a card state that already ships: pinned, finished, selected, focused, not on this device. Chinese titles stand upright; Latin runs sideways; the year keeps tabular figures. Below: the four paper stocks, and page flags at their three heights (1–4, 5–19, 20+ highlights in that colour). No collection colours: collections stay index tabs, and a spine’s collections are in its tooltip and accessible name, as on cards.',
    '书脊的每种状态都对应一个已有的卡片状态：置顶、读完、选中、聚焦、不在本机。中文书名竖排直立，拉丁文字侧转；年份使用等宽数字。下方：四种纸张，以及书签旗的三种高度（该颜色划线 1–4、5–19、20 处以上）。不使用合集颜色：合集仍是索引标签，书脊所属合集写在提示框和无障碍名称中，与卡片一致。'),
  render: () => {
    const base = { t: 'Attention Is All You Need', p: 15, prog: .45, author: 'Vaswani', year: '2017', stock: 'ivory' };
    const states = [
      [L('Rest', '静止'), base], [L('Hover', '悬停'), { ...base, hover: true }], [L('Pinned', '置顶'), { ...base, pinned: true }],
      [L('Finished', '读完'), { ...base, prog: 1 }], [L('Selected', '选中'), { ...base, selected: true }],
      [L('Focus', '聚焦'), base, 'data-focus'], [L('Not here', '不在本机'), { ...base, ghost: true, author: '' }],
      [L('Chinese', '中文'), { t: '注意力机制综述', p: 48, prog: .3, author: '王', year: '2021' }], [L('Wide', '宽'), { t: 'The Elements of Statistical Learning', p: 745, prog: .55, author: 'Hastie', year: '2009' }],
    ];
    const stockRow = [
      [L('Ivory', '象牙白'), { stock: 'ivory' }], [L('Cream', '奶油'), { stock: 'cream', hl: [['amber', 3]] }],
      [L('Buff', '浅黄褐'), { stock: 'buff', hl: [['amber', 23], ['sky', 6]] }],
      [L('Stone', '石灰'), { stock: 'stone', hl: [['mint', 31], ['rose', 8], ['violet', 2]] }],
    ];
    return `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:16px;padding:16px">
      ${card(base)}
      <div style="display:flex;gap:12px;align-items:flex-end;overflow-x:auto;padding:16px 4px 8px;border-bottom:var(--hairline) solid var(--line)">
        ${states.map(([cap, b, extra = '']) => `<figure style="margin:0;display:grid;justify-items:center;gap:6px">${spine(b, 0, extra)}<figcaption class="cap">${cap}</figcaption></figure>`).join('')}
      </div>
      <div style="display:flex;gap:12px;align-items:flex-end;overflow-x:auto;padding:16px 4px 8px;border-bottom:var(--hairline) solid var(--line)">
        ${stockRow.map(([cap, b]) => `<figure style="margin:0;display:grid;justify-items:center;gap:6px">${spine({ ...base, ...b })}<figcaption class="cap">${cap}</figcaption></figure>`).join('')}
      </div>
      <div class="art" style="max-width:360px" data-art="${A('glyphs/spine-anatomy.svg')}"></div>
    </div>`;
  },
  after: async (shell) => {
    await inlineArt(shell);
    // --focus-ring-shadow only resolves on a real :focus-visible element, so draw its layers here.
    shell.querySelectorAll('.spine[data-focus]').forEach((s) => { s.style.boxShadow = 'var(--elev-1), 0 0 0 var(--focus-ring-gap) var(--library-card-bg), 0 0 0 calc(var(--focus-ring-gap) + var(--focus-ring-width)) var(--focus-ring)'; });
  },
});

/* ── W2 · Peek row, bibliography marks ───────────────────────────────────────────────────────────────────── */
scene({
  id: 'on-desk', nav: L('On your desk', '已在书桌上'), ref: 'W2 · D3', height: 360,
  title: L('A reference you already have', '你已经有的参考文献'),
  note: L('The reference peek gains a row when the entry matches a Library paper: open it where you left off, or beside the current one. Bibliography entries that match get a small mark in the outer gutter. “Matched by title” is shown when the match isn’t exact.',
    '当参考文献条目与书架中的论文匹配时，预览卡多出一行：从上次的位置打开，或在当前文档旁打开。匹配的参考文献条目在页面外侧留白处有小标记。非精确匹配时注明“按标题匹配”。'),
  render: () => `<div class="duo" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px">
    <div class="m-popover" style="position:relative;width:100%;box-sizing:border-box;padding:12px">
      <div class="cap">[23]</div>
      <div class="serif" style="font-size:var(--text-md);line-height:20px">Kingma, D. P. &amp; Welling, M. Auto-Encoding Variational Bayes. <i>ICLR</i>, 2014.</div>
      <div class="desk-row">
        ${ic('onDesk', 14)}<span class="label">${L('On your desk', '已在书桌上')}</span><span></span>
        <span></span><span class="title">Auto-Encoding Variational Bayes</span>
        <span class="meta">p. 10 / 14</span>
        <span class="actions"><span class="m-btn text">${L('Open', '打开')}</span><span class="m-btn text">${ic('columns', 14)}${L('Open beside', '在旁边打开')}</span></span>
      </div>
      <div class="desk-row">
        ${ic('onDesk', 14)}<span class="label">${L('On your desk', '已在书桌上')}</span><span></span>
        <span></span><span class="title">Scaling Laws for Neural Language Models</span>
        <span class="meta">${L('Not on this device', '不在本机')} · <i>${L('matched by title', '按标题匹配')}</i></span>
        <span class="actions"><span class="m-btn text">${L('Show in Library', '在书架中显示')}</span></span>
      </div>
    </div>
    <div class="m-page" style="padding:16px 40px 16px 18px;font-size:11px;line-height:15px;overflow:visible">
      <h5>${L('References', '参考文献')}</h5>
      ${[['[22]', 'Hinton, G. et al. Distilling the knowledge in a neural network. 2015.', false], ['[23]', 'Kingma, D. P. & Welling, M. Auto-Encoding Variational Bayes. ICLR, 2014.', true], ['[24]', 'Kaplan, J. et al. Scaling laws for neural language models. 2020.', true], ['[25]', 'LeCun, Y. et al. Gradient-based learning applied to document recognition. 1998.', false]]
        .map(([n, t, m]) => `<p style="position:relative;margin:0 0 8px;padding-left:26px"><span style="position:absolute;left:0">${n}</span>${t}${m ? `<span class="desk-ref-mark" style="right:-40px;top:-8px">${ic('onDesk', 12)}</span>` : ''}</p>`).join('')}
      <div class="tip" data-side="left" style="position:absolute;left:calc(100% + 8px);top:60px;white-space:nowrap;display:none"></div>
    </div></div>`,
});

/* ── W3 · Connections ─────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'connections', nav: L('Connections', '文献关联'), ref: 'W3', height: 470,
  title: L('Which of your papers cite this one, and which it cites', '你的哪些论文引用了这篇，它又引用了哪些'),
  note: L('One line in Document details; each count opens the Connections float. The thread draws once from the centre outwards (≤ 600ms) — papers citing it on the left, papers it cites on the right, each paper drawn as a small sheet, dashed for title matches.',
    '文档详情中多出一行；点击任一计数打开“论文关联”浮窗。关联图从中心向外绘制一次（≤ 600ms）——左边是引用它的论文，右边是它引用的论文，每篇论文画成一张小纸，虚线表示按标题匹配。'),
  actions: [['draw', L('Replay thread', '重播关联图')]],
  play: (shell) => shell.querySelectorAll('.thread').forEach((t) => replay(t, 'data-drawing')),
  render: () => `<div class="duo" style="display:grid;grid-template-columns:.8fr 1.2fr;gap:12px;padding:16px">
    <div class="m-inspector" style="padding:12px">
      <div class="cap">${L('Document details', '文档详情')}</div>
      <div class="serif" style="margin:4px 0;font-size:var(--text-md)">Attention Is All You Need</div>
      <div class="cap">15 ${L('pages', '页')} · 23 ${L('highlights', '划线')} · 4 ${L('notes', '笔记')}</div>
      <div class="connections-line" style="margin-top:6px">${ic('onDesk', 12, 'style="display:inline;color:var(--accent-ink)"')}<span>${L('On your desk', '书桌上')}</span><button>${L('Cites 3', '引用 3 篇')}</button><button>${L('Cited by 2', '被 2 篇引用')}</button></div>
      <div class="art" style="width:130px;margin:18px auto 0" data-art="${A('artwork/spot-connections.svg')}"></div>
      <div class="cap" style="text-align:center">${L('None of your papers cite this one yet', '你的论文中还没有引用这篇的')}</div>
    </div>
    <div class="m-popover" style="position:relative;width:100%;box-sizing:border-box;padding:12px 14px">
      <div class="serif" style="font-size:var(--text-lg)">${L('Connections', '论文关联')}</div>
      <div class="thread-wrap" data-art="${A('animated/anim-thread.svg')}" style="color:var(--strong-line);margin:6px 0"></div>
      <div class="m-tabs" style="padding-left:0"><span>${L('Cited by (2)', '被引用 (2)')}</span><span aria-current="page">${L('Cites (3)', '引用 (3)')}</span></div>
      <div class="conn-row" data-hover style="--progress:.7"><span class="title">Auto-Encoding Variational Bayes</span><span class="actions"><span class="m-ib">${ic('external', 16)}</span><span class="m-ib">${ic('columns', 16)}</span></span><span class="meta">Kingma · 2013 · <span class="where">p. 11</span></span><i class="bar"></i></div>
      <div class="conn-row" style="--progress:.08"><span class="title">Pattern Recognition and Machine Learning</span><span class="actions"></span><span class="meta">Bishop · 2006 · <span class="where">p. 12</span></span><i class="bar"></i></div>
      <div class="conn-row" style="--progress:0"><span class="title">Scaling Laws for Neural Language Models</span><span class="actions"></span><span class="meta">Kaplan · 2020 · <i>${L('matched by title', '按标题匹配')}</i></span><i class="bar"></i></div>
    </div></div>`,
  after: async (shell) => {
    await inlineArt(shell);
    const svg = shell.querySelector('.thread-wrap svg');
    if (svg) { svg.classList.add('thread'); svg.setAttribute('data-drawing', ''); }
  },
});

/* ── W4 · Layouts ─────────────────────────────────────────────────────────────────────────────────────────── */
const diagram = (small, panes) => `<div class="layout-diagram${small ? ' small' : ''}" style="grid-template:${panes.template}">
  ${panes.sheets.map(([t, area, flags = '']) => `<div class="layout-sheet" style="grid-area:${area}" ${flags}><span>${t}</span></div>`).join('')}</div>`;
const thesis = { template: "'a b' 1fr 'a c' 1fr / 1.4fr 1fr", sheets: [['Thesis ch. 3', 'a', 'data-active'], ['Attention Is All You Need', 'b'], ['Deep Learning', 'c']] };
scene({
  id: 'layouts', nav: L('Desk layouts', '书桌布局'), ref: 'W4 · D4–D6', height: 400,
  title: L('Save the desk, open it again tomorrow', '保存书桌，明天原样打开'),
  note: L('The diagram is drawn true to the split ratios; the clay top edge is the active pane; a dashed sheet is a file that isn’t on this device. Opening a layout keeps your tabs and can be undone. Reloading the app restores splits too.',
    '布局图按真实分屏比例绘制；陶土色上边表示活动窗格；虚线纸张表示文件不在本机。打开布局会保留现有标签页，并可撤销。刷新应用也会恢复分屏。'),
  render: () => `<div class="duo" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px">
    <div style="border-radius:var(--radius-lg);background:var(--raised);box-shadow:var(--elev-4);padding:16px;max-width:390px">
      <div class="serif" style="font-size:var(--text-xl)">${L('Save desk layout', '保存书桌布局')}</div>
      <div class="cap" style="margin:10px 0 4px">${L('Name', '名称')}</div><div class="m-field">Thesis ch. 3</div>
      <div style="display:flex;justify-content:center;margin:14px 0">${diagram(false, thesis)}</div>
      <label style="display:flex;gap:8px;align-items:center;font-size:var(--text-sm)"><span style="width:14px;height:14px;border-radius:4px;background:var(--primary);display:grid;place-items:center;color:var(--primary-text)">${ic('check', 10)}</span>${L('Remember reading positions', '记住阅读位置')}</label>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><span class="m-btn">${L('Save as new', '另存为新布局')}</span><span class="m-btn primary">${L('Update “Thesis ch. 3”', '更新“Thesis ch. 3”')}</span></div>
    </div>
    <div class="m-popover" style="position:relative;width:100%;box-sizing:border-box;padding:10px">
      <div style="display:flex;align-items:center;padding:2px 6px 8px"><span class="serif" style="flex:1;font-size:var(--text-lg)">${L('Layouts', '布局')}</span><span class="cap">${kbd('Ctrl', 'Alt', 'S')}</span></div>
      <div class="layouts-list">
        <div class="layout-item" data-hover>${diagram(true, thesis)}<div style="min-width:0"><div class="name">Thesis ch. 3</div><div class="docs">Thesis ch. 3 · Attention · Deep Learning</div></div><span class="when">${L('Today', '今天')}</span></div>
        <div class="layout-item">${diagram(true, { template: "'a b' 1fr / 1fr 1fr", sheets: [['VAE', 'a', 'data-active'], ['Lecture slides', 'b', 'data-missing']] })}<div style="min-width:0"><div class="name">${L('Exam revision', '考前复习')}</div><div class="docs">VAE · Lecture slides <span style="color:var(--quiet)">(${L('1 not on this device', '1 个不在本机')})</span></div></div><span class="when">${L('Mon', '周一')}</span></div>
        <div class="layout-item">${diagram(true, { template: "'a' 1fr / 1fr", sheets: [['ESL', 'a', 'data-active']] })}<div style="min-width:0"><div class="name">${L('Evening reading', '晚间阅读')}</div><div class="docs">The Elements of Statistical Learning</div></div><span class="when">12 Dec</span></div>
      </div>
    </div>
    <div class="m-toast" style="position:relative;justify-self:start;grid-column:1 / -1">${ic('deskLayout', 16)}${L('Opened Thesis ch. 3', '已打开 Thesis ch. 3')}<span class="act">${L('Undo', '撤销')}</span></div>
  </div>`,
});

/* ── W6 · Calendar ────────────────────────────────────────────────────────────────────────────────────────── */
const minutes = { 1: 12, 2: 48, 3: 25, 5: 90, 6: 140, 8: 35, 9: 60, 10: 8, 12: 75, 13: 110, 15: 30, 16: 55, 17: 38, 18: 20, 19: 64 };
const step = (m) => (m ? (m < 20 ? 1 : m < 50 ? 2 : m < 100 ? 3 : 4) : 0);
function month(year, m) {
  const first = new Date(year, m, 1); const days = new Date(year, m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="cal-cell" data-outside></span>');
  for (let d = 1; d <= days; d++) {
    const flags = [d === 19 ? 'data-today' : '', d === 17 ? 'aria-selected="true"' : '', d > 19 ? 'data-future' : ''].join(' ');
    cells.push(`<button class="cal-cell" ${flags} aria-label="${d}"><span class="n">${d}</span><i class="cal-dot" style="--step:${step(minutes[d])}"></i></button>`);
  }
  return cells.join('');
}
scene({
  id: 'calendar', nav: L('Reading calendar', '阅读日历'), ref: 'W6 · D11', height: 560,
  title: L('A reading almanac — no streaks', '阅读历：没有连续打卡'),
  note: L('A dot per day, sized by time read (four steps), in ink, never clay. Today is a clay ring; the selected day becomes a sheet. Facts only: no streak counts, no missed days, no year view. Month changes slide 12px in the direction of travel.',
    '每天一个圆点，大小按阅读时长分四档，用墨色，不用陶土色。今天用陶土色圆环；选中的日期变成一张纸。只陈述事实：没有连续天数、没有“错过”的标记、没有年视图。切换月份时向行进方向滑动 12px。'),
  actions: [['next', L('Next month', '下个月')], ['prev', L('Previous month', '上个月')]],
  play: (shell, act) => replay(shell.querySelector('.cal-grid[role="grid"]'), 'data-enter', act),
  render: () => `<div class="duo" style="display:grid;grid-template-columns:auto 1fr;gap:16px;padding:16px;justify-items:center">
    <div class="m-popover" style="position:relative;padding:14px 16px">
      <div class="calendar">
        <div class="cal-head"><h3>${L('December 2026', '2026 年 12 月')}</h3><span class="m-ib">${ic('chevronLeft', 16)}</span><span class="m-ib">${ic('chevronRight', 16)}</span></div>
        <div class="cal-rule"></div>
        <div class="cal-grid" style="margin-bottom:0">${(L('M T W T F S S', '一 二 三 四 五 六 日')).split(' ').map((d) => `<span class="cal-dow">${d}</span>`).join('')}</div>
        <div class="cal-grid" role="grid">${month(2026, 11)}</div>
        <div class="cal-month-line">${L('12 h 40 min · 9 documents', '12 小时 40 分钟 · 9 篇文档')}</div>
        <div class="cal-detail">
          <h4>${L('Thursday 17 December', '12 月 17 日 星期四')}</h4>
          <div class="cal-day-row"><span class="title">Attention Is All You Need</span><span class="meta">14:05–14:48 · 38 min · 12 ${L('pages', '页')}</span></div>
          <div class="cal-day-row"><span class="title">${L('Thesis notes · chapter 3', '论文笔记 · 第三章')}</span><span class="meta">21:10–21:22 · 12 min · 3 ${L('pages', '页')}</span></div>
        </div>
      </div>
    </div>
    <div style="align-self:center;text-align:center">
      <div class="art" style="width:160px;margin:0 auto" data-art="${A('artwork/spot-almanac.svg')}"></div>
      <div class="cap">${L('Reading time appears here as you read', '阅读时间会随着你的阅读出现在这里')}</div>
    </div></div>`,
  after: inlineArt,
});

/* ── W7 · Transitions ─────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'transition', nav: L('Library → reader', '书架 → 阅读器'), ref: 'W7 · D12', height: 330,
  title: L('From the shelf to the page, and back', '从书架到书页，再回到书架'),
  note: L('A refinement of the existing hero transition. From a spine: a 120ms pull (8px up, 2px out), then the box morphs into the page while the spine fades out over the first 40% and the page fades in from 30%. Card titles travel with the top-bar title. Closing returns the page to its book if the book is visible.',
    '在现有的主元素过渡上细化。从书脊打开：先用 120ms 抽出（上移 8px、外移 2px），再把书脊的框变形为页面；书脊在前 40% 淡出，页面从 30% 开始淡入。卡片标题与顶栏标题一同移动。关闭时，如果书仍可见，页面会回到那本书上。'),
  actions: [['pull', L('Replay pull', '重播抽出')], ['land', L('Replay landing', '重播归位')]],
  play: (shell, act) => replay(shell.querySelector('.spine[data-demo]'), act === 'pull' ? 'data-pulling' : 'data-landing'),
  render: () => `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:16px;align-items:end;height:260px;box-sizing:border-box">
    ${[[L('1 · Rest', '1 · 静止'), ''], [L('2 · Pull, 120ms', '2 · 抽出，120ms'), 'pull'], [L('3 · Morph, 360ms', '3 · 变形，360ms'), 'morph'], [L('4 · Page', '4 · 书页'), 'page']].map(([cap, mode], i) => `<figure style="margin:0;display:grid;justify-items:center;gap:8px">
      <div style="height:190px;display:flex;align-items:flex-end;justify-content:center;width:100%;border-bottom:1px solid var(--line);position:relative">
        ${mode === 'page' ? `<div class="m-page" style="width:120px;height:170px;padding:12px;box-sizing:border-box">${lines([60], 'ln-head')}${lines([90, 94, 80, 92, 70, 88, 90])}</div>`
          : mode === 'morph' ? `<div style="position:relative;width:80px;height:170px"><div class="spine" style="--w:28px;--h:152px;position:absolute;left:0;bottom:0;opacity:.35"></div><div class="m-page" style="position:absolute;inset:0;opacity:.55;padding:8px">${lines([60], 'ln-head')}${lines([90, 80, 94])}</div></div>`
          : `<div style="${i === 1 ? 'transform:translate(2px,-8px)' : ''}">${spine({ t: 'Auto-Encoding Variational Bayes', p: 14, prog: .7, author: 'Kingma', year: '2013' }, 0, i === 0 ? 'data-demo' : '')}</div>`}
      </div><figcaption class="cap">${cap}</figcaption></figure>`).join('')}
  </div>`,
});

/* ── Contrast ─────────────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'contrast', nav: L('Contrast', '对比度'), ref: 'tokens/contrast.md',
  title: L('Shelf and calendar contrast, every theme (generated)', '各主题书脊视图与日历对比度（自动生成）'),
  note: L('Generated by tools/contrast.py. Spines reuse the Library’s own token pairs, re-checked where the shelf uses them: text ≥ 4.5:1, gauge, pin and calendar dot ≥ 3:1.', '由 tools/contrast.py 生成。书脊沿用书架已有的颜色组合，并在书架的用法下重新检查：文字 ≥ 4.5:1，进度线、置顶标记与日历圆点 ≥ 3:1。'),
  render: async ({ theme }) => {
    const md = await art('../tokens/contrast.md');
    const rows = md.split('\n').filter((r) => r.startsWith(`| ${theme} |`)).map((r) => r.split('|').slice(1, -1).map((c) => c.trim()));
    return `<div style="padding:12px 16px">
      <table style="width:100%;border-collapse:collapse;font-size:var(--text-xs);font-variant-numeric:tabular-nums">
        ${rows.map(([, pair, , , ratio, target, ok]) => `<tr style="border-top:var(--hairline) solid var(--line)"><td style="padding:3px 0">${pair}</td><td style="text-align:right">${ratio}</td><td style="text-align:right;color:var(--quiet)">≥ ${target}</td><td style="text-align:right;width:20px">${ok}</td></tr>`).join('')}
      </table></div>`;
  },
});

/* ── Icons and art ────────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'icons-art', nav: L('Icons & art', '图标与插画'), ref: '§5',
  title: L('Icons (12 · 16 · 20) and spot drawings', '图标（12 · 16 · 20）与点缀插画'),
  note: L('ShelfView is a fallback: lucide LibraryBig ships.', 'ShelfView 仅作备选：实际使用 lucide 的 LibraryBig。'),
  render: () => `<div class="specimens">
    ${Object.entries(icons).map(([name, { en, zh }]) => `<figure><div class="icon-row">${ic(name, 12)}${ic(name, 16)}${ic(name, 20)}<span style="color:var(--ink)">${ic(name, 20)}</span></div><figcaption>${L(en, zh)}</figcaption></figure>`).join('')}
  </div>
  <div class="specimens" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">
    ${[['artwork/spot-almanac.svg', L('Empty calendar', '空日历')], ['artwork/spot-connections.svg', L('No connections', '暂无关联')], ['artwork/spot-layouts.svg', L('No layouts', '暂无布局')], ['animated/anim-thread.svg', L('Thread (motion reference)', '关联图（动效参考）')], ['glyphs/spine-anatomy.svg', L('Spine (reference)', '书脊（参考）')]]
      .map(([f, c]) => `<figure ${f.includes('thread') ? 'style="grid-column:span 2"' : ''}><div class="art" data-art="${A(f)}"></div><figcaption>${c}</figcaption></figure>`).join('')}
  </div
  <div class="specimens" style="grid-template-columns:repeat(auto-fill,minmax(420px,1fr))">
    ${[['glyphs/desk-row-anatomy.svg', L('On your desk (reference)', '书桌上（参考）')], ['glyphs/layout-diagram-anatomy.svg', L('Layout diagram (reference)', '布局示意（参考）')], ['glyphs/calendar-anatomy.svg', L('Calendar cell and day (reference)', '日历格与当日（参考）')]]
      .map(([f, c]) => `<figure><div class="art" data-art="${A(f)}"></div><figcaption>${c}</figcaption></figure>`).join('')}
  </div>`,
  after: inlineArt,
});

await boot({
  title: 'Phase 29 · Research desk',
  intro: 'Review board for plans/29-phase29-research-desk.md. Real tokens.css, motion.css and ornaments.css; this kit’s tokens/, components/ and motion/ CSS. Replay buttons with Slow ×4 to judge easing.',
});
