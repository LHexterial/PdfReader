/* Prototype for Phases 32–37. The replies are scripted, but they go through the reference parser and validator. No network. */
import katex from '../../../node_modules/katex/dist/katex.mjs';
import { addIcons, ic } from '../../phase28/mockups/kit.js';
import { icons } from '../icons/icons.mjs';
import { icons as ask } from '../../phase31/icons/icons.mjs';
import { readPlate } from '../reference/plate.mjs';
import { createSheetStream, splitBlocks } from '../reference/sheet-stream.mjs';
import { fromMermaid } from '../reference/mermaid-lite.mjs';
import { draw, esc } from './plates.js';
const lucide = { minus: 'M5 12h14', rotate: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5', code: 'm16 18 6-6-6-6M8 6l-6 6 6 6', imageDown: 'M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.8 0L6 21M14 19l3 3 3-3M17 22v-7', up: 'M12 19V5M5 12l7-7 7 7', stop: 'M6 6h12v12H6z', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', play: 'M7 4l13 8-13 8z' };
addIcons({ ...icons, ...ask, ...Object.fromEntries(Object.entries(lucide).map(([k, d]) => [k, { node: [['path', { d }]] }])) });

const q = new URLSearchParams(location.search), app = document.getElementById('app'), root = document.documentElement;
let zh = q.get('locale') === 'zh-CN', theme = q.get('theme') ?? 'light';
const L = (en, cn) => zh ? cn : en;
const arts = {}; for (const n of ['spot-study-sheet', 'spot-unfinished', 'spot-experiment', 'loop-drafting']) arts[n] = await (await fetch('../assets/' + n + '.svg')).text();
const art = n => `<span data-art="${n}">${arts[n]}</span>`;
const reduced = () => root.dataset.motion === 'reduced' || (matchMedia('(prefers-reduced-motion: reduce)').matches && root.dataset.motion !== 'full');
const ms = n => reduced() ? 0 : n * (root.hasAttribute('data-slow') ? 4 : 1);
const btn = (label, icon, act) => `<button class="icon-button" data-act="${act}" aria-label="${label}" title="${label}">${ic(icon)}</button>`;

/* ── Scripted material: an invented methods paper. `given` is what the request supplied to the model: pages 6 and 7. ── */
const given = [{ id: 's6', documentId: 'paper', page: 6 }, { id: 's7', documentId: 'paper', page: 7 }];
const fn = extra => JSON.stringify({ v: 1, type: 'function', title: L('More data, less overlap', '样本越多，重叠越少'), cites: ['s6'],
  x: { min: -1, max: 2, label: L('estimated effect', '效应估计值') }, y: { min: 0, label: L('density', '密度') },
  params: [{ id: 'n', label: L('sample size', '样本量'), min: 4, max: 60, step: 1, value: 12 }, { id: 'd', label: L('true effect', '真实效应'), min: 0, max: 1.2, step: .05, value: .6 }],
  curves: [{ id: 'control', label: L('no effect', '无效应'), expr: 'sqrt(n/(2*pi))*exp(-n*x^2/2)' }, { id: 'treated', label: L('true effect', '真实效应'), expr: 'sqrt(n/(2*pi))*exp(-n*(x-d)^2/2)', main: true }, ...(extra ? [{ id: 'half', label: L('half the effect', '一半效应'), expr: 'sqrt(n/(2*pi))*exp(-n*(x-d/2)^2/2)' }] : [])] });
const flow = () => JSON.stringify({ v: 1, type: 'flow', title: L('Choosing a sample size', '如何确定样本量'), cites: ['s6', 's7'], origin: 'paper', nodes: [
  { id: 'a', label: L('State the smallest effect that matters', '确定有意义的最小效应'), cites: ['s6'] }, { id: 'b', label: L('Is the spread known?', '是否已知离散程度？'), kind: 'decision', cites: ['s6'] },
  { id: 'c', label: L('Run a small pilot', '先做小规模预实验'), cites: ['s7'] }, { id: 'd', label: L('Solve for n', '求解 n'), main: true, cites: ['s7'] }, { id: 'e', label: L('Collect data', '收集数据'), kind: 'end' }],
  edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: L('no', '否') }, { from: 'c', to: 'd' }, { from: 'b', to: 'd', label: L('yes', '是') }, { from: 'd', to: 'e' }] });
const sheetReply = () => L(
`I’ve put the longer explanation on a study sheet.
@@sheet Power and sample size
The paper asks how many readers a study needs before a real effect stands out from chance [p. 6].

## Why more data helps

Each estimate has a standard error that shrinks with the square root of *n*:

$$
\\mathrm{SE} = \\frac{\\sigma}{\\sqrt{n}}
$$

The [true effect](#treated) doesn't move. Its curve only gets narrower, so it overlaps less with [no effect](#control).

\`\`\`plate
${fn()}
\`\`\`

## How the authors chose *n*

\`\`\`plate
${flow()}
\`\`\`

| Effect | Readers per group | Power |
| --- | --- | --- |
| Small | 394 | 0.80 |
| Medium | 64 | 0.80 |
| Large | 26 | 0.80 |

**Worth checking:** the pilot in section 3 has only 12 readers, so its spread is itself uncertain [p. 7].
@@end
`, `较长的解释已写在研习稿中
@@sheet 检验功效与样本量
论文想回答的是：需要多少名读者，真实效应才能从偶然波动中显现出来 [p. 6]。

## 为什么数据越多越好

每个估计值都有标准误，它随 *n* 的平方根缩小：

$$
\\mathrm{SE} = \\frac{\\sigma}{\\sqrt{n}}
$$

[真实效应](#treated)的位置不变，只是曲线变窄，因此与[无效应](#control)的重叠越来越少。

\`\`\`plate
${fn()}
\`\`\`

## 作者如何确定 *n*

\`\`\`plate
${flow()}
\`\`\`

| 效应 | 每组人数 | 功效 |
| --- | --- | --- |
| 小 | 394 | 0.80 |
| 中 | 64 | 0.80 |
| 大 | 26 | 0.80 |

**值得核对：**第 3 节的预实验只有 12 名读者，它估计的离散程度本身就不确定 [p. 7]。
@@end
`);

/* ── State ── */
const S = { dock: 'closed', tab: 'sheet', blocks: [], title: '', turns: [], running: false, stopped: false, kept: false, target: null, next: 1, auto: true, readOnly: false };
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/\[p\. (\d+)\]/g, '<button class="page-cite" data-goto="$1">p. $1</button>').replace(/\[([^\]]+)\]\(#(\w+)\)/g, '<button class="plate-word" data-word="$2" aria-pressed="false">$1</button>');
const words = () => ({ missing: L('Not reported', '未报告') });
function plateHtml(source, width) {
  let { plate, problems } = readPlate(source, given);
  if (!plate) return { html: `<figure class="plate"><div class="plate-failed"><p>${L('This plate can’t be drawn. The description from the AI is incomplete.', '无法绘制此图版，AI 给出的描述不完整')}</p><pre>${esc(problems.join('\n'))}</pre><div><button class="button secondary">${L('Ask for a corrected plate', '请求修正图版')}</button></div></div></figure>` };
  const d = draw(plate, width, words(), given);
  const origin = plate.origin === 'paper' ? L('Drawn by AI from ', '由 AI 根据以下页面绘制：') + plate.cites.map(id => given.find(s => s.id === id).page).map(p => `<button class="page-cite" data-goto="${p}">p. ${p}</button>`).join(' ') : ['function', 'chart'].includes(plate.type) ? L('Illustration by AI, with example values', 'AI 绘制的示意图，使用示例数值') : L('Illustration by AI', 'AI 绘制的示意图');
  return { bind: d.bind, html: `<figure class="plate" data-type="${plate.type}"><h4 class="plate-title">${esc(plate.title)}</h4><div class="plate-body">${d.html}</div><figcaption class="plate-foot"><span>${origin}</span>${plate.type === 'function' ? btn(L('Reset values', '还原数值'), 'rotate', 'reset') : ''}${btn(L('Show source', '查看源码'), 'code', 'source')}${btn(L('Save as image', '保存为图片'), 'imageDown', 'image')}</figcaption></figure>` };
}
const waiting = () => `<figure class="plate"><div class="plate-wait" role="status">${art('loop-drafting')}<span>${L('Drawing a plate…', '正在绘制图版…')}</span></div></figure>`;
function blockHtml(text, width, open) {
  const fence = /^`{3,}(\w*)\n([\s\S]*?)(?:\n`{3,})?$/.exec(text);
  if (/^`{3}/.test(text)) { if (open) return { html: waiting() }; if (fence?.[1] === 'plate') return plateHtml(fence[2], width); if (fence?.[1] === 'mermaid') { const p = fromMermaid(fence[2]); if (p) return plateHtml(JSON.stringify(p), width); } return { html: `<pre>${esc(fence?.[2] ?? text)}</pre>` }; }
  if (/^\$\$/.test(text)) return { html: open ? '' : `<div class="math">${katex.renderToString(text.replace(/\$\$/g, ''), { displayMode: true, throwOnError: false, trust: false })}</div>` };
  if (/^## /.test(text)) return { html: `<h2>${inline(text.slice(3))}</h2>` };
  if (/^\|/.test(text)) { const rows = text.split('\n').filter(r => !/^\|[\s:|-]+\|?$/.test(r)).map(r => r.replace(/^\||\|\s*$/g, '').split('|').map(c => c.trim())); return { html: `<div class="plate-scroll"><table class="plate-table"><thead><tr>${rows[0].map(c => `<th scope="col">${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map((c, i) => i ? `<td>${inline(c)}</td>` : `<th scope="row">${inline(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>` }; }
  return { html: `<p>${inline(text)}</p>` };
}
const page = () => `<article class="page" id="page"><h1>${L('How many readers are enough? A note on power in reading studies', '需要多少读者？阅读研究中的检验功效')}</h1>
<p>${L('Small studies of reading behaviour are common, and many report effects that later work can’t reproduce. We ask how much of this follows from sample size alone.', '小规模阅读行为研究十分常见，其中不少报告的效应难以在后续工作中重现。本文考察样本量本身在其中的作用。')}</p><h2>2.1 ${L('Sampling error', '抽样误差')}</h2>
<p><span data-passage="6">${L('When each group is small, estimates of the same effect scatter widely. As the groups grow, the estimates gather around the true value, and a real difference becomes easier to tell from none.', '各组人数较少时，对同一效应的估计会大幅分散；随着人数增加，估计值逐渐聚集在真实值附近，真实差异也更容易与零差异区分。')}</span></p>
<p>${L('We therefore fix the smallest effect worth detecting first, and choose the sample size from it. The spread of reading times is taken from earlier work where it exists.', '因此，我们先确定值得检测的最小效应，再据此选择样本量。阅读时间的离散程度尽可能取自已有研究。')}</p><h2>2.2 ${L('Procedure', '研究步骤')}</h2><p>${L('Where no earlier estimate was available, a pilot with twelve readers was run. Its result was used only to estimate spread, not to test the effect.', '若无既有估计，则先进行十二名读者的预实验，其结果仅用于估计离散程度，不用于检验效应。')}</p><p>${L('Data collection stopped at the planned number of readers in every case.', '所有研究均在达到计划人数后停止收集数据。')}</p><p class="page-num">6</p></article>`;

function shell() {
  app.dataset.theme = theme; root.lang = zh ? 'zh-CN' : 'en';
  app.innerHTML = `<div class="board-bar"><strong>${L('Study sheet and plates', '研习稿与图版')}</strong>
    <button class="button primary" data-act="story">${L('Play the story', '播放完整流程')}</button><button class="button secondary" data-act="interrupt">${L('Interrupt it', '演示中断')}</button>
    <label class="board-check"><input type="checkbox" data-toggle="auto" ${S.auto ? 'checked' : ''}>${L('Open by itself', '自动打开')}</label><label class="board-check"><input type="checkbox" data-toggle="readOnly" ${S.readOnly ? 'checked' : ''}>${L('Read only', '只读')}</label>
    <select data-set="theme" aria-label="Theme">${['light', 'sepia', 'dark'].map(t => `<option ${t === theme ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <button class="button secondary" data-act="lang">${zh ? 'English' : '中文'}</button><button class="button secondary" data-act="slow" aria-pressed="${root.hasAttribute('data-slow')}">${L('Slow ×4', '慢放 ×4')}</button><button class="button secondary" data-act="motion">${reduced() ? L('Motion: reduced', '动效：减弱') : L('Motion: full', '动效：完整')}</button></div>
  <div class="stage"><section class="desk"><div class="reader-area">${page()}</div><div id="dock" style="display:contents"></div></section>
  <aside class="ask"><div class="ask-tabs"><span>${L('Lookup', '查词')}</span><span>${L('Notes', '批注')}</span><span>${L('Vocabulary', '生词')}</span><b>AI</b></div><section class="ai-chat"><div class="chat-list" id="turns"></div><form class="chat-composer"><div id="target"></div><textarea aria-label="${L('Ask anything', '输入问题')}" placeholder="${L('Ask anything', '输入问题')}"></textarea><div class="composer-row"><button type="submit" class="icon-button" id="send" aria-label="${L('Send', '发送')}">${ic('up')}</button></div></form></section></aside></div>
  <div class="gallery" id="gallery"></div>`;
  turns(); dock(false); gallery();
}
function turns() {
  document.getElementById('turns').innerHTML = S.turns.map((t, i) => `<article>${i ? '<hr style="width:40px;border:0;border-top:1px solid var(--strong-line)">' : ''}<p class="chat-question" style="border-inline-start:1.5px solid var(--quiet)">${esc(t.question)}</p>${t.answer ? `<div class="study-response"><p>${inline(t.answer)}</p></div>` : S.running && i === S.turns.length - 1 ? `<p class="chat-aside">${L('Writing…', '正在撰写…')}</p>` : ''}${t.sheet ? `<button class="sheet-card" data-act="restore">${ic('studySheet', 20)}<span><strong>${esc(S.title)}</strong><small>${S.running && i === S.turns.length - 1 ? L('Writing…', '正在撰写…') : S.stopped ? L('Unfinished', '未完成') : L(`Study sheet · ${S.blocks.length} blocks`, `研习稿 · ${S.blocks.length} 个内容块`)}</small></span>${S.dock === 'open' ? '' : `<b>${L('Open', '打开')}</b>`}</button>` : ''}</article>`).join('') || `<div class="chat-empty"><h3>${L('Ask about this paper', '就这篇论文提问')}</h3><p>${L('Press “Play the story” to see an answer grow into a study sheet.', '点击「播放完整流程」，查看回答如何展开为研习稿')}</p></div>`;
  const list = document.getElementById('turns'); list.scrollTop = list.scrollHeight;
  document.getElementById('target').innerHTML = S.target ? `<div class="chat-slip"><div><p class="chat-slip-note">${L('Revise this plate', '修改此图版')}</p><span>${esc(S.target.name)}</span></div><button type="button" class="icon-button" data-act="untarget" aria-label="${L('Remove', '移除')}">${ic('x')}</button></div>` : '';
  document.getElementById('send').innerHTML = ic(S.running ? 'stop' : 'up');
}
/* The layout changes once; the page then glides from where it was. Its pixels are never redrawn on the way. */
function relay(change) {
  const p = document.getElementById('page'), a = p.getBoundingClientRect(); change(); const b = p.getBoundingClientRect();
  if (ms(1) && a.width && Math.abs(a.width - b.width) > 1) p.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top - b.top}px) scale(${a.width / b.width})` }, { transform: 'none' }], { duration: ms(240), easing: 'cubic-bezier(.2,0,0,1)' });
}
function dock(glide = true) {
  const host = document.getElementById('dock'); const change = () => {
    if (S.dock === 'closed') { host.innerHTML = ''; return; }
    if (S.dock === 'min') { host.innerHTML = `<button class="sheet-slip" data-act="restore" aria-label="${L('Bring back the study sheet: ', '恢复研习稿：') + esc(S.title)}">${ic('studySheet')}<span>${esc(S.title)}</span></button>`; return; }
    host.innerHTML = `<section class="notebook sheet-dock" aria-label="${L('Study sheet', '研习稿')}"><header class="nb-head"><div class="dock-tabs" role="tablist"><button class="dock-tab" role="tab" data-act="tab-sheet" aria-selected="${S.tab === 'sheet'}">${ic('studySheet')}${L('Study sheet', '研习稿')}</button><button class="dock-tab" role="tab" data-act="tab-book" aria-selected="${S.tab === 'book'}">${ic('commonplace')}${L('Notebook', '笔记本')}</button></div>${btn(L('Put aside', '收起'), 'minus', 'min')}${btn(L('Close study sheet', '关闭研习稿'), 'x', 'close')}</header><div class="nb-body" id="body"></div><footer class="sheet-foot" id="foot"></footer></section>`;
    body();
  }; glide ? relay(change) : change();
}
const bodyWidth = () => Math.max(260, Math.min(576, document.getElementById('body').clientWidth - 40));
function fill(el, block, fresh) {
  const r = blockHtml(block.text, bodyWidth(), block.open); el.className = 'sheet-block'; el.dataset.id = block.id;
  el.innerHTML = r.html + (/plate/.test(r.html) && !block.open ? `<div class="sheet-tools">${btn(L('Revise with AI', '用 AI 修改'), 'revise', 'revise')}${btn(L('Add to notebook', '加入笔记本'), 'commonplaceAdd', 'keep-one')}</div>` : '');
  if (fresh) { el.dataset.new = ''; const p = el.querySelector('.plate'); if (p && !block.open) print(p); }
  r.bind?.(el);
}
function print(p) { p.querySelectorAll('.plate-line').forEach(l => l.setAttribute('pathLength', 1)); p.dataset.print = ''; setTimeout(() => { delete p.dataset.print; p.querySelectorAll('.plate-line').forEach(l => l.removeAttribute('pathLength')); }, ms(900) + 50); }
function body() {
  const el = document.getElementById('body'); if (!el) return;
  if (S.tab === 'book') { el.innerHTML = S.kept ? `<div class="kept-page"><div class="nb-li"><span></span><h3 class="sheet-title">${esc(S.title)}</h3></div>${S.blocks.map(b => `<div class="nb-li">${/\[p\. (\d+)\]/.exec(b.text) ? `<span class="chat-folio">p. ${/\[p\. (\d+)\]/.exec(b.text)[1]}</span>` : '<span></span>'}<div data-b="${b.id}"></div></div>`).join('')}</div>` : `<div class="sheet-empty"><h3>${L('A page of your own', '属于你的一页')}</h3><p>${L('Keep a study sheet and it becomes a notebook page.', '保留研习稿后，它会成为笔记本中的一页')}</p></div>`; S.kept && S.blocks.forEach(b => fill(el.querySelector(`[data-b="${b.id}"]`), b)); }
  else { el.innerHTML = `<div class="sheet-page"><h3 class="sheet-title">${esc(S.title)}</h3><div id="blocks"></div><div id="tail"></div></div>`; const host = document.getElementById('blocks'); for (const b of S.blocks) { const d = document.createElement('div'); fill(d, b); host.append(d); } tail(); }
  foot();
}
function tail() { const t = document.getElementById('tail'); if (t) t.innerHTML = S.running ? '<span class="sheet-pen" aria-hidden="true"></span>' : S.stopped ? `<div class="sheet-break" role="status"><span>${L('Writing stopped here. What’s above is kept.', '撰写在此中断，以上内容已保留')}</span><button class="button secondary" data-act="continue">${L('Continue', '继续撰写')}</button></div>` : ''; }
function foot() { const f = document.getElementById('foot'); if (f) f.innerHTML = S.running ? `<span role="status">${L('Writing…', '正在撰写…')}</span><button class="button secondary" data-act="stop">${L('Stop', '停止')}</button>` : S.kept ? `<span class="kept-mark" role="status">✓ ${L('Kept in your notebook', '已保留到笔记本')}</span><button class="button secondary" data-act="tab-book">${L('Show in notebook', '在笔记本中查看')}</button>` : `<span>${L('Temporary. Only on this device.', '临时内容，仅保存在本机')}</span><button class="button secondary" data-act="keep">${L('Keep in notebook', '保留到笔记本')}</button>`; }

/* ── Streaming: only the block being written is touched ── */
let run = 0;
async function send(question, reply, { stopAt = Infinity } = {}) {
  const id = ++run; S.turns.push({ question }); S.running = true; S.stopped = false; turns(); tail(); foot();
  const known = new Set(S.blocks.map(b => b.id)), stream = createSheetStream({ has: b => known.has(b) }); const made = []; let ghost;
  await new Promise(r => setTimeout(r, 500));
  const chunks = reply.match(/[\s\S]{1,7}/g); let n = 0;
  for (const c of chunks) {
    if (id !== run) return; if (!S.running || n / chunks.length > stopAt) { S.running = false; S.stopped = true; break; }
    stream.push(c); if (++n % 2) continue; apply(stream.read()); await new Promise(r => setTimeout(r, q.has('fast') ? 1 : 16));
  }
  stream.end(!S.stopped); apply(stream.read()); S.running = false;
  // A plate that never finished isn't a plate. The break line says where the writing stopped.
  if (S.stopped && S.blocks.some(b => b.open)) { S.blocks = S.blocks.filter(b => !b.open); body(); }
  turns(); tail(); foot();
  function apply({ ops, chat }) {
    const t = S.turns.at(-1); if (t.answer !== chat) { t.answer = chat; turns(); }
    for (const [k, op] of ops.entries()) {
      if (op.op === 'open' && !t.sheet) { S.title = op.title; S.blocks = []; S.kept = false; t.sheet = true; S.tab = 'sheet'; if (S.auto && !S.readOnly) { S.dock = 'open'; dock(); } turns(); }
      if (op.op === 'add') { const { blocks, open } = splitBlocks(op.text); const host = document.getElementById('blocks');
        blocks.forEach((text, i) => { const key = k + ':' + i, isOpen = open && i === blocks.length - 1 && !op.done; let b = made.find(m => m.key === key);
          if (!b) { b = { key, id: 'b' + S.next++, text: '' }; made.push(b); S.blocks.push(b); const d = document.createElement('div'); host?.append(d); b.fresh = true; }
          if (b.text === text && b.open === isOpen) return; const was = b.open; b.text = text; if (was && isOpen) return; b.open = isOpen; const d = host?.querySelector(`[data-id="${b.id}"]`) ?? host?.lastElementChild; if (d) fill(d, b, b.fresh || was); b.fresh = false; }); stick(); }
      if (op.op === 'replace' && op.done && !op.used && !t['r' + k]) { t['r' + k] = true; const b = S.blocks.find(x => x.id === op.id), d = document.querySelector(`#blocks [data-id="${op.id}"]`); if (!b) continue; const old = d?.querySelector('.plate-art'); b.text = op.text.trim(); if (d) replace(d, b, old); }
    }
  }
}
function stick() { const el = document.getElementById('body'); if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 260) el.scrollTop = el.scrollHeight; }
/* The new drawing is laid over a pencil ghost of the old one, and what's below moves once. */
function replace(d, b, old) {
  const after = [...d.parentElement.children].slice([...d.parentElement.children].indexOf(d) + 1).map(e => [e, e.getBoundingClientRect().top]); fill(d, b); const p = d.querySelector('.plate'), now = p?.querySelector('.plate-art');
  if (old && now && ms(1)) { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'plate-ghost'); g.innerHTML = [...old.querySelectorAll('.plate-line')].map(l => { const c = l.cloneNode(); c.removeAttribute('data-main'); c.removeAttribute('data-part'); return c.outerHTML; }).join(''); now.prepend(g); setTimeout(() => g.remove(), ms(760)); print(p); }
  for (const [e, top] of after) { const dy = top - e.getBoundingClientRect().top; if (dy && ms(1)) e.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: ms(160), easing: 'cubic-bezier(.2,0,0,1)' }); }
}
const pause = n => new Promise(r => setTimeout(r, n * (root.hasAttribute('data-slow') ? 2 : 1)));
const ask1 = () => L('Explain power and sample size in depth. Make me a study sheet.', '请深入解释检验功效与样本量，做成一份研习稿');
const reviseReply = () => { const b = S.blocks.find(x => /"function"/.test(x.text)); return L('I added a curve for half the effect.', '已添加「一半效应」的曲线') + `\n@@replace ${b?.id}\n\`\`\`plate\n${fn(true)}\n\`\`\`\n@@end\n`; };
function reset() { run++; Object.assign(S, { dock: 'closed', tab: 'sheet', blocks: [], title: '', turns: [], running: false, stopped: false, kept: false, target: null }); }
const act = {
  async story() { reset(); shell(); await send(ask1(), sheetReply()); if (S.stopped) return; const mine = run; await pause(900); if (mine !== run) return; const p = document.querySelector('[data-type="function"]'); p?.scrollIntoView({ block: 'center' }); S.target = { name: L('More data, less overlap', '样本越多，重叠越少') }; turns(); await pause(900); if (mine !== run) return; S.target = null; await send(L('Add a curve for half the effect', '再加一条「一半效应」的曲线'), reviseReply()); },
  async interrupt() { reset(); shell(); await send(ask1(), sheetReply(), { stopAt: .62 }); },
  stop() { S.running = false; }, continue() { S.stopped = false; const whole = sheetReply(), at = whole.indexOf(L('## How', '## 作者')); S.blocks = S.blocks.filter(b => !b.open); if (S.blocks.at(-1)?.text.startsWith(L('## How', '## 作者'))) S.blocks.pop(); body(); send(L('Continue', '继续撰写'), '@@add\n' + whole.slice(at)); },
  lang() { zh = !zh; reset(); shell(); }, slow() { root.toggleAttribute('data-slow'); shell(); }, motion() { root.dataset.motion = reduced() ? 'full' : 'reduced'; shell(); },
  min() { S.dock = 'min'; dock(); turns(); }, restore() { S.dock = 'open'; S.tab = 'sheet'; dock(); turns(); }, 'tab-sheet'() { S.tab = 'sheet'; dock(false); }, 'tab-book'() { S.tab = 'book'; dock(false); },
  close() { S.dock = 'closed'; dock(); turns(); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.innerHTML = `<span>${L('Study sheet closed', '研习稿已关闭')}</span><button class="button" data-act="unclose">${L('Undo', '撤销')}</button>`; document.querySelector('.desk').append(t); setTimeout(() => t.remove(), 5000); },
  unclose() { document.querySelector('.toast')?.remove(); act.restore(); }, keep() { S.kept = true; foot(); }, 'keep-one'(e) { e.innerHTML = ic('commonplaceKept'); },
  untarget() { S.target = null; turns(); }, revise(e) { S.target = { name: e.closest('.sheet-block').querySelector('.plate-title')?.textContent ?? '' }; turns(); document.querySelector('.chat-composer textarea').focus(); },
  reset(e) { const b = S.blocks.find(x => x.id === e.closest('.sheet-block')?.dataset.id); if (b) fill(e.closest('.sheet-block'), b); },
  source(e) { const p = e.closest('.plate').querySelector('.plate-body'), b = S.blocks.find(x => x.id === e.closest('.sheet-block')?.dataset.id); if (!b) return; if (p.dataset.source) fill(e.closest('.sheet-block'), b); else { p.dataset.source = '1'; p.innerHTML = `<div class="plate-failed"><pre>${esc(JSON.stringify(JSON.parse(b.text.split('\n').slice(1, -1).join('\n')), null, 1))}</pre></div>`; } },
};
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (a && act[a.dataset.act]) return void act[a.dataset.act](a);
  const g = e.target.closest('[data-goto], [data-page]'); if (g) { const el = document.querySelector('[data-passage]'); el.scrollIntoView({ block: 'center' }); el.dataset.lit = ''; setTimeout(() => delete el.dataset.lit, 1800); }
  const w = e.target.closest('[data-word]'); if (w) { const on = w.getAttribute('aria-pressed') !== 'true'; document.querySelectorAll('[data-word]').forEach(x => x.setAttribute('aria-pressed', 'false')); w.setAttribute('aria-pressed', on); light(on ? w.dataset.word : null); }
});
function light(part) { document.querySelectorAll('#blocks .plate').forEach(p => { const hit = part && p.querySelector(`[data-part="${part}"]`); hit ? p.dataset.lit = '' : delete p.dataset.lit; p.querySelectorAll('[data-part]').forEach(x => x.toggleAttribute('data-on', x.dataset.part === part)); }); }
for (const [type, on] of [['pointerover', true], ['pointerout', false]]) document.addEventListener(type, e => { const w = e.target.closest?.('[data-word]'); if (w && !document.querySelector('[data-word][aria-pressed="true"]')) light(on ? w.dataset.word : null); });
document.addEventListener('change', e => { const flag = e.target.dataset.toggle; if (flag) { S[flag] = e.target.checked; return; } if (e.target.dataset.set === 'theme') { theme = e.target.value; app.dataset.theme = theme; } });
document.addEventListener('submit', e => { e.preventDefault(); if (S.running) { S.running = false; return; } const t = e.target.querySelector('textarea'), v = t.value.trim(); if (!v) return; t.value = ''; const revise = S.target; S.target = null; revise ? send(v, reviseReply()) : (S.blocks = [], send(v, sheetReply())); });

/* ── Every other plate and state ── */
function gallery() {
  const host = document.getElementById('gallery'), W = 340; const items = [];
  const add = (name, html, bind) => items.push([name, html, bind]), plate = (name, spec) => { const r = plateHtml(typeof spec === 'string' ? spec : JSON.stringify(spec), W); add(name, r.html, r.bind); };
  add(L('Empty sheet', '空白研习稿'), `<div class="sheet-empty">${art('spot-study-sheet')}<h3>${L('Room to work it out', '留出思考的空间')}</h3><p>${L('Ask for a study sheet, or start writing.', '让 AI 撰写研习稿，或自己动笔')}</p></div>`);
  add(L('Plate being drawn', '正在绘制图版'), waiting());
  add(L('Plate that failed its check', '未通过校验的图版'), plateHtml('{"v":1,"type":"function","title":"Growth","x":{"min":0,"max":5},"curves":[{"id":"f","label":"growth","expr":"fetch(x)"}]}', W).html);
  add(L('Nothing arrived', '没有收到内容'), `<div class="sheet-empty">${art('spot-unfinished')}<h3>${L('The sheet couldn’t be started', '未能开始撰写')}</h3><p>${L('The AI service didn’t respond. Your question is still in the chat.', 'AI 服务没有响应，你的问题仍保留在对话中')}</p><button class="button secondary">${L('Try again', '重试')}</button></div>`);
  plate(L('Chart with a missing value', '含缺失值的图表'), { v: 1, type: 'chart', mark: 'line', title: L('Power rises, then levels off', '功效先升后平'), x: { label: L('readers per group', '每组人数') }, y: { label: L('power', '功效'), min: 0, max: 1 }, series: [{ id: 'm', label: L('medium effect', '中等效应'), main: true, points: [[10, .18], [20, .33], [40, .6], [64, .8], [90, .92], [120, .97]] }, { id: 's', label: L('small effect', '小效应'), points: [[10, .07], [20, .09], [40, .14], [64, null], [90, .26], [120, .34]] }] });
  plate(L('Bars', '柱状图'), { v: 1, type: 'chart', mark: 'bar', title: L('Readers needed per group', '每组所需人数'), highlight: L('Small', '小'), y: { label: L('readers', '人数') }, series: [{ id: 'r', label: 'n', main: true, points: [[L('Large', '大'), 26], [L('Medium', '中'), 64], [L('Small', '小'), 394]] }] });
  { const p = fromMermaid(`flowchart TD\n A[${L('Read the abstract', '阅读摘要')}] --> B{${L('Relevant?', '是否相关？')}}\n B -->|${L('yes', '是')}| C[${L('Read the methods', '阅读方法')}]\n B -->|${L('no', '否')}| D([${L('Set aside', '搁置')}])\n C --> E([${L('Take notes', '记笔记')}])`, L('From Mermaid text', '由 Mermaid 文本绘制')); plate(L('Mermaid, drawn by LexiPDF', 'Mermaid，由 LexiPDF 绘制'), p); }
  plate(L('Concept map: solid is stated, dashed is inferred', '概念图：实线为原文所述，虚线为推断'), { v: 1, type: 'concept', title: L('What power depends on', '功效取决于什么'), cites: ['s6'], nodes: [{ id: 'p', label: L('Power', '检验功效'), main: true, cites: ['s6'] }, { id: 'n', label: L('Sample size', '样本量'), cites: ['s6'] }, { id: 's', label: L('Spread', '离散程度'), cites: ['s6'] }, { id: 'e', label: L('Effect size', '效应量'), cites: ['s6'] }, { id: 'r', label: L('Reproducibility', '可重复性') }], edges: [{ from: 'n', to: 'p', label: L('raises', '提高'), cites: ['s6'] }, { from: 's', to: 'p', label: L('lowers', '降低'), cites: ['s6'] }, { from: 'e', to: 'p', label: L('raises', '提高'), cites: ['s6'] }, { from: 'p', to: 'r', label: L('supports', '支持') }] });
  plate(L('Timeline', '时间线'), { v: 1, type: 'timeline', title: L('How the study ran', '研究进程'), cites: ['s7'], origin: 'paper', events: [{ at: 1, when: L('Week 1', '第 1 周'), label: L('Pilot with twelve readers', '十二名读者的预实验') }, { at: 3, when: L('Week 3', '第 3 周'), label: L('Sample size fixed, plan registered', '确定样本量并登记研究计划'), main: true }, { at: 4, when: L('Weeks 4–9', '第 4–9 周'), label: L('Main data collection', '正式收集数据') }, { at: 10, when: L('Week 10', '第 10 周'), label: L('Analysis', '数据分析') }] });
  plate(L('Comparison', '对比'), { v: 1, type: 'compare', title: L('Two ways to choose n', '确定 n 的两种方法'), columns: [L('Fixed in advance', '事先固定'), L('Sequential', '序贯')], rows: [{ label: L('Stops when', '何时停止'), cells: [L('n is reached', '达到 n'), L('a boundary is crossed', '越过边界')] }, { label: L('Expected readers', '预期人数'), cells: ['64', '41'] }, { label: L('Dropout handled', '脱落处理'), cells: [L('Yes', '有'), null] }] });
  add(L('Experiment, before it runs (Phase 37)', '实验，运行之前（阶段 37）'), `<figure class="plate"><h4 class="plate-title">${L('Pendulum with friction', '有摩擦的单摆')}</h4><div class="experiment-gate">${art('spot-experiment')}<p>${L('This experiment is code written by AI. It runs in a sealed frame, with no access to your documents or the network.', '此实验由 AI 编写的代码构成，在隔离框架中运行，无法访问你的文档或网络')}</p><button class="button secondary">${L('Run experiment', '运行实验')}</button></div></figure>`);
  add(L('Icons at 12, 16, 20 and 32px', '图标：12、16、20、32 px'), ['studySheet', 'plate', 'guessFirst'].map(n => `<div class="icon-row">${[12, 16, 20, 32].map(s => ic(n, s)).join('')}<span>${L(icons[n[0].toUpperCase() + n.slice(1)].en, icons[n[0].toUpperCase() + n.slice(1)].zh)}</span></div>`).join(''));
  host.innerHTML = items.map(([n, h]) => `<figure><figcaption>${n}</figcaption><div class="card">${h}</div></figure>`).join(''); items.forEach(([, , bind], i) => bind?.(host.children[i]));
}
shell();
window.board = { S, act };
if (q.has('play')) act[q.get('play')]();
