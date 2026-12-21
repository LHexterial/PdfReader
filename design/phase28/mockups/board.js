/*
 * Phase 28 · Reading craft · review board. Every scene renders in Paper, Sepia and Dark with the real tokens and
 * the kit's ../components and ../motion CSS. Plan: plans/28-phase28-reading-craft.md (W1–W12 referenced per scene).
 */
import { L, addIcons, art, boot, ic, kbd, lines, replay, scene } from './kit.js';
import { icons } from '../icons/icons.mjs';

addIcons(icons);
const A = (name) => `../assets/${name}`;

/* A reusable paragraph of real text, so selection and highlights read as reading. */
const para1 = () => L(
  'Attention lets every position read from every other. <span data-s>We compute the weights from the similarity between a query and each key, so relevant tokens contribute more.</span> The output is a weighted sum of values.',
  '注意力让每个位置都能读取其他位置。<span data-s>我们根据查询与每个键之间的相似度计算权重，使相关的词元贡献更大。</span>输出是值的加权和。');
const para2 = () => L(
  'Scaling by the square root of the key dimension keeps the softmax away from regions with vanishing gradients, which matters most when the dimension is large.',
  '按键维度的平方根缩放，可以让 softmax 远离梯度消失的区域，维度较大时这一点尤其重要。');

/* ── W1 · Tooltips ─────────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'tooltips', nav: L('Tooltips', '提示框'), ref: 'W1 · D1', height: 360,
  title: L('Tooltips with keycaps', '带按键提示的提示框'),
  note: L('One host for the whole app. 500ms the first time, then instant while you sweep (600ms warm window). Keys are platform-true keycaps; a disabled control explains itself on a second line. Hovering a commented highlight previews its first two lines.',
    '整个应用只有一个提示框宿主。首次悬停 500ms 后出现，之后 600ms 内移到相邻按钮立即出现。按键用与平台一致的键帽显示；禁用的按钮在第二行说明原因。悬停带评论的划线会预览评论前两行。'),
  render: () => `
    <div class="m-topbar">
      <button class="m-ib" data-hover>${ic('panelLeft', 20)}</button>
      <span class="title">Attention Is All You Need</span><span class="spacer"></span>
      <span class="m-pagepill">${ic('chevronLeft', 14)}<span class="field">3</span>/ 15${ic('chevronRight', 14)}</span><span class="spacer"></span>
      <button class="m-ib">${ic('sun', 20)}</button><button class="m-ib" aria-disabled="true">${ic('panelRight', 20)}</button><button class="m-ib">${ic('ellipsis', 20)}</button>
    </div>
    <div class="tip" data-side="bottom" data-state="entering" style="position:absolute;left:10px;top:58px;--tail-x:22px">
      <div class="tip-row">${L('Hide navigation', '隐藏导航栏')}<span class="tip-keys">${kbd('Ctrl', '\\')}</span></div></div>
    <div class="tip" data-side="bottom" data-state="entering" data-warm style="position:absolute;right:8px;top:58px;--tail-x:calc(100% - 56px)">
      <div class="tip-row">${L('Show inspector', '显示检查器')}<span class="tip-keys">${kbd('Ctrl', 'Alt', 'I')}</span></div>
      <div class="tip-detail">${L('Open a document first', '请先打开文档')}</div></div>
    <div class="m-desk" style="padding-top:64px">
      <div class="m-page" style="padding:16px 22px 64px">
        <p style="margin:0 0 8px">${L('The', '这')} <span class="hl" data-color="rose">${L('key dimension is chosen per head', '每个头单独选择键维度')}</span> ${L('to keep the cost constant.', '以保持计算量不变。')}</p>${lines([92, 88])}</div>
      <div class="tip" data-side="bottom" style="position:absolute;left:52px;top:112px;max-width:250px;--tail-x:60px">
        <div class="tip-note">${L('Why not share it across heads? Compare with the multi-query variant in §5.', '为什么不在各头之间共享？与第 5 节的多查询变体比较。')}</div>
        <div class="tip-detail">${L('Open note', '打开笔记')} ${kbd('Enter')}</div></div>
      <div style="display:flex;justify-content:center;margin-top:40px;position:relative">
        <div class="tip" data-side="top" style="position:absolute;top:-36px;--tail-x:22px;left:calc(50% - 98px)"><div class="tip-row">${L('Amber · Claim', '琥珀 · 观点')}<span class="tip-keys">${kbd('1')}</span></div></div>
        <span class="m-pill"><span class="m-dot" data-color="amber" style="box-shadow:0 0 0 2px var(--focus-ring)"></span><span class="m-dot" data-color="mint"></span><span class="m-dot" data-color="sky"></span><span class="m-dot" data-color="rose"></span><span class="m-dot" data-color="violet"></span></span>
      </div>
    </div>`,
});

/* ── W2 · Selection ────────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'selection', nav: L('Sentence selection', '整句选择'), ref: 'W2 · D2', height: 360,
  title: L('Triple-click: a sentence · four clicks: the paragraph', '三击选整句 · 四击选整段'),
  note: L('The sentence crosses the line break but never the column. The popover header names the unit for 1.2s, then fades. Alt + Shift + → / ← grows or shrinks the unit.',
    '选中的句子可以跨行，但不会跨栏。弹出框标题显示选择单位 1.2 秒后淡出。Alt + Shift + → / ← 扩大或缩小单位。'),
  actions: [['unit', L('Replay unit label', '重播单位标签')]],
  play: (shell, act) => { if (act === 'unit') shell.querySelectorAll('.selection-unit').forEach((n) => replay(n, 'data-fresh')); },
  render: () => `
    <div class="m-desk duo" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px">
      <div class="m-page" style="padding:72px 16px 16px;font-size:12px;line-height:18px">
        <div class="m-popover" style="top:10px;left:10px;right:10px;display:flex;align-items:center;gap:8px;padding:6px 8px">
          <span class="selection-unit" data-fresh>${L('Sentence', '句子')}</span><span class="m-sep"></span>
          ${['amber', 'mint', 'sky', 'rose', 'violet'].map((c) => `<span class="m-dot" data-color="${c}" style="width:14px;height:14px"></span>`).join('')}
          <span class="m-sep"></span>${ic('copy', 14)}${ic('quote', 14)}</div>
        <p>${para1().replace('<span data-s>', '<span class="sel">')}</p>${lines([90, 72])}
      </div>
      <div class="m-page" style="padding:72px 16px 16px;font-size:12px;line-height:18px">
        <div class="m-popover" style="top:10px;left:10px;right:10px;display:flex;align-items:center;gap:8px;padding:6px 8px">
          <span class="selection-unit" data-fresh>${L('Paragraph', '段落')}</span><span class="m-sep"></span>
          ${['amber', 'mint', 'sky', 'rose', 'violet'].map((c) => `<span class="m-dot" data-color="${c}" style="width:14px;height:14px"></span>`).join('')}
          <span class="m-sep"></span>${ic('copy', 14)}${ic('quote', 14)}</div>
        <p><span class="sel">${para2()}</span></p>${lines([94, 90, 60])}
      </div>
    </div>
    <p class="spec">${L('Sentence: reconstructed layer text → <code>sentenceSteps</code> → DOM range; ≤ 4ms on 1,500 spans. Paragraph: <code>PageTextLayout</code> rect under the click.', '句子：重建文本层 → <code>sentenceSteps</code> → DOM 范围；1,500 个文本片段内 ≤ 4ms。段落：点击处的 <code>PageTextLayout</code> 段落框。')}</p>`,
});

/* ── W3 · Margin-map scrub ─────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'scrub', nav: L('Margin-map scrub', '边缘地图拖动预览'), ref: 'W3', height: 380,
  title: L('Drag the margin map to preview where you will land', '拖动边缘地图，预览将要到达的位置'),
  note: L('The card follows the pointer 12px left of the rail. Until the low-priority thumbnail arrives the band shows lines of type, the motif Pages uses (left card); one render in flight, never a page redraw. Release jumps with Back; Esc cancels.',
    '预览卡跟随指针，位于地图左侧 12px。低优先级缩略图到达前，预览区显示与页面缩略图相同的排字线（左侧卡片）；同时最多一个渲染，不重绘页面。松开即跳转并可返回；Esc 取消。'),
  actions: [['in', L('Replay card', '重播预览卡')]],
  play: (shell) => shell.querySelectorAll('.scrub-card').forEach((n) => replay(n, 'data-state', 'entering')),
  render: () => `
    <div class="m-desk" style="height:340px;padding:16px 40px 16px 16px">
      <div class="m-page" style="height:300px;padding:18px">${lines([40], 'ln-head')}${lines([95, 90, 93, 70])}<div class="m-figure"></div>${lines([92, 96, 60])}</div>
      <div class="m-rail" style="right:10px">
        <i class="mk" data-kind="section" style="top:12%"></i><i class="mk" data-kind="section" style="top:38%"></i><i class="mk" data-kind="section" style="top:71%"></i>
        <i class="mk" data-color="amber" style="top:20%"></i><i class="mk" data-color="rose" style="top:44%"></i><i class="mk" data-color="sky" style="top:47%"></i>
        <i class="mk" data-color="amber" style="top:52%"></i><i class="mk" data-kind="search" style="top:30%"></i><i class="mk" data-kind="search" style="top:62%"></i>
        <i class="margin-placeholder" style="top:58%"></i>
        <span class="vp" style="top:44%;height:9%;box-shadow:inset 0 0 0 1.5px var(--accent)"></span>
      </div>
      <div class="scrub-card" data-state="entering" style="left:28px;top:118px">
        <div class="scrub-band"><span class="scrub-type-lines" aria-hidden="true"></span></div>
        <div class="scrub-meta"><span><b>p. 112</b> / 212</span><span>cxii</span></div>
        <div class="scrub-section">${L('7 Generalization', '7 泛化')}</div>
      </div>
      <div class="scrub-card" data-state="entering" style="right:30px;top:118px">
        <div class="scrub-band"><div style="padding:10px 12px;background:var(--mock-paper);height:100%;box-sizing:border-box">${lines([45], 'ln-head')}${lines([94, 90, 88])}<div class="m-figure" style="height:34px"></div>${lines([80])}</div></div>
        <div class="scrub-meta"><span><b>p. 47</b> / 212</span><span>xlvii</span></div>
        <div class="scrub-section">${L('4.2 Attention as retrieval', '4.2 作为检索的注意力')}</div>
        <ul class="scrub-marks">
          <li><i data-color="rose"></i><em>${L('Question', '疑问')}</em> ${L('why per head?', '为什么按头？')}</li>
          <li><i data-color="sky"></i><em>${L('Method', '方法')}</em> ${L('scaled dot product', '缩放点积')}</li>
          <li>${ic('placeholder', 12)} ${L('Placeholder 2', '夹页条 2')}</li>
        </ul>
      </div>
    </div>`,
});

/* ── W4 · Second pass ─────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'second-pass', nav: L('Second pass', '回看批注'), ref: 'W4 · D3', height: 400,
  title: L('Second pass: only your marks stay lit', '回看批注：只有你的标注保持明亮'),
  note: L('Skim’s mask, with holes at your highlights. Space steps through them in reading order; the current one has a 2px ring in its colour. The chip filters by meaning and shows the comment of the current stop.',
    '沿用速读的遮罩，在你的划线处留出亮区。空格键按阅读顺序逐条前进；当前划线有 2px 同色描边。顶部小条可按含义筛选，并显示当前划线的评论。'),
  render: () => `
    <div class="m-desk" style="padding:64px 16px 16px">
      <div style="position:absolute;top:12px;left:0;right:0;display:flex;justify-content:center;z-index:3">
        <div class="pass-chip">
          <span class="count">${L('Second pass', '回看批注')} · <b>4</b> ${L('of', '/')} 23</span>
          <button class="chip-menu-button"><span class="dot" data-color="amber"></span>${L('Claim', '观点')}${ic('chevronDown', 14)}</button>
          <button class="chip-text-button">${L('Read', '继续阅读')} ${kbd('Esc')}</button>
          <span class="note">${L('This is the central claim; check Table 3 for the evidence.', '这是核心观点；证据见表 3。')}</span>
        </div>
      </div>
      <div class="m-page" style="padding:18px 22px;position:relative;font-size:12px;line-height:18px">
        <p>${L('Recurrent models compute along symbol positions.', '循环模型沿符号位置依次计算。')} <span class="hl" data-color="amber" style="position:relative;z-index:2">${L('This inherently sequential nature precludes parallelization within training examples.', '这种固有的顺序性使训练样本内部无法并行。')}</span> ${L('Memory constraints limit batching across examples.', '内存限制了跨样本的批处理。')}</p>
        <p>${L('In this work we propose the Transformer,', '本文提出 Transformer，')} <span class="hl" data-color="sky" style="position:relative;z-index:2">${L('relying entirely on attention to draw global dependencies', '完全依靠注意力建立全局依赖')}</span>.</p>
        ${lines([92, 88])}
        <span class="pass-current-ring" style="left:auto"></span>
        <div style="position:absolute;inset:0;background:rgb(var(--lamp-shade) / .38);z-index:1;pointer-events:none;
             -webkit-mask: linear-gradient(#000 0 0);"></div>
      </div>
    </div>
    <p class="spec">${L('Holes = annotation rects + 2px, feathered (stdDeviation 3). Shift + H · Space / Shift + Space · Enter opens the note · Esc leaves here. Lamp suspended, never rewritten.', '亮区 = 标注矩形外扩 2px，边缘羽化（stdDeviation 3）。Shift + H · 空格 / Shift + 空格 · Enter 打开笔记 · Esc 在此处退出。阅读灯暂停，偏好不被改写。')}</p>`,
  after: (shell) => {
    // Put the current-stop ring around the first highlight.
    const hl = shell.querySelector('.hl'); const page = shell.querySelector('.m-page'); const ring = shell.querySelector('.pass-current-ring');
    const a = hl.getBoundingClientRect(); const b = page.getBoundingClientRect();
    Object.assign(ring.style, { left: `${a.left - b.left - 2}px`, top: `${a.top - b.top - 2}px`, width: `${Math.min(a.width, b.width - 30) + 4}px`, height: `${a.height + 4}px`, zIndex: 2 });
    ring.dataset.color = 'amber';
  },
});

/* ── W5 · Colour meanings ─────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'meanings', nav: L('Colour meanings', '颜色含义'), ref: 'W5 · D4 · D5', height: 400,
  title: L('Give the five colours your own meanings', '为五种颜色设定你自己的含义'),
  note: L('Settings › Papers › Highlight colours, also from “Edit meanings…” in the colour menu. Empty by default; one click fills the suggested set. Meanings show in tooltips, the popover hint, Notes filters and rows, Markdown export (Group by meaning) and as /Subj in exported PDFs.',
    '设置 › 论文 › 划线颜色，也可从颜色菜单的“编辑颜色含义…”进入。默认留空；一键填入建议。含义会出现在提示框、弹出框提示、笔记筛选与条目、Markdown 导出（按含义分组），并作为 /Subj 写入导出的 PDF。'),
  render: () => {
    const names = [L('Claim', '观点'), L('Method', '方法'), L('Result', '结果'), '', ''];
    const colors = ['amber', 'mint', 'sky', 'rose', 'violet'];
    return `<div class="duo" style="display:grid;grid-template-columns:1.1fr 1fr;gap:12px;padding:16px">
      <div class="m-inspector" style="padding:12px 14px">
        <div class="serif" style="font-size:var(--text-xl);line-height:28px">${L('Highlight colours', '划线颜色')}</div>
        <div style="height:4px;border-top:2px solid var(--line);border-bottom:1px solid var(--line);margin:6px 0 12px;opacity:.8"></div>
        <ul class="meanings-list">${colors.map((c, i) => `<li class="meaning-row"><span class="swatch" data-color="${c}"></span>
          <input value="${names[i]}" placeholder="${L('Add a meaning', '添加含义')}" aria-label="${c}"><kbd>${i + 1}</kbd></li>`).join('')}</ul>
        <div class="cap" style="margin-top:8px">${L('Used in tooltips, Notes, exports and second pass.', '用于提示框、笔记、导出与回看批注。')}</div>
      </div>
      <div style="position:relative">
        <div class="m-popover m-menu" style="position:relative">
          <div class="cap" style="padding:2px 8px 4px">${L('Filter', '筛选')}</div>
          ${colors.map((c, i) => `<div class="row" ${i === 0 ? 'data-hover' : ''}><span class="m-dot" data-color="${c}" style="width:10px;height:10px"></span>${names[i] || `<span style="color:var(--muted)">${[L('Amber', '琥珀'), L('Mint', '薄荷'), L('Sky', '天蓝'), L('Rose', '玫瑰'), L('Violet', '紫罗兰')][i]}</span>`}<span class="end">${i === 0 ? ic('check', 14) : ''}</span></div>`).join('')}
          <hr><div class="row">${ic('colorMeanings', 14)}${L('Edit meanings…', '编辑颜色含义…')}</div>
        </div>
        <div class="m-popover" style="position:relative;margin-top:10px;font-size:var(--text-xs)">
          <div class="cap">${L('Export notes', '导出笔记')}</div>
          <label style="display:flex;gap:8px;align-items:center;margin-top:4px"><span style="width:14px;height:14px;border-radius:4px;background:var(--primary);display:grid;place-items:center;color:var(--primary-text)">${ic('check', 10)}</span>${L('Group by meaning', '按含义分组')}</label>
        </div>
      </div></div>`;
  },
});

/* ── W6 · Lookup history ──────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'lookups', nav: L('Lookup history', '查词记录'), ref: 'W6 · D6 · D7', height: 470,
  title: L('Recent lookups that survive a reload', '刷新后仍保留的最近查词'),
  note: L('Translate › Lookup at rest. Words and short terms only (≤ 4 words); passages stay in the session list below. Device-local, 500 entries / 180 days. The third lookup of an unsaved word quietly raises Save — once.',
    '翻译 › 查词的静止状态。只记录单词与短语（≤ 4 个词）；整段文字仍在下方的本次会话列表中。仅保存在本机，最多 500 条或 180 天。第三次查同一个未收藏的词时，“收藏”会被轻轻突出——只提示一次。'),
  render: () => `<div class="duo" style="display:grid;grid-template-columns:1.2fr 1fr;gap:12px;padding:16px">
    <div class="m-inspector">
      <div class="m-tabs"><span aria-current="page">${L('Translate', '翻译')}</span><span>${L('Notes', '笔记')}</span><span>${L('Words', '生词')}</span></div>
      <div class="m-switcher"><span aria-current="true">${L('Lookup', '查词')}</span><span>${L('Page bilingual', '整页对照')}</span></div>
      <div class="lookups-group" style="padding:0 4px">
        <div style="display:flex;align-items:center"><h3 class="serif" style="margin:4px 4px;font-size:var(--text-md);font-weight:500">${L('Recent lookups', '最近查词')}</h3><span style="margin-left:auto" class="m-ib">${ic('ellipsis', 16)}</span></div>
        <h4>${L('Today', '今天')}</h4>
        <div class="lookup-row" style="background:var(--hover)"><div><div class="lookup-term">heteroscedastic<span class="times">×3</span></div><div class="lookup-gloss">${L('adj. having unequal variance', 'adj. 异方差的')}</div><div class="lookup-source">Uncertainty in Deep Learning · p. 14</div></div>
          <div class="lookup-actions" style="opacity:1"><span class="m-ib">${ic('bookmark', 16)}</span><span class="m-ib">${ic('external', 16)}</span><span class="m-ib">${ic('x', 16)}</span></div></div>
        <div class="lookup-row"><div><div class="lookup-term">ablation</div><div class="lookup-gloss">${L('n. removal of a component to test its effect', 'n. 消融（移除组件以检验其作用）')}</div><div class="lookup-source">Attention Is All You Need · p. 9</div></div><div class="lookup-actions"></div></div>
        <h4>${L('Yesterday', '昨天')}</h4>
        <div class="lookup-row"><div><div class="lookup-term">amortized<span class="times">×2</span></div><div class="lookup-gloss">${L('adj. spread over many operations', 'adj. 均摊的')}</div><div class="lookup-source">VAE Tutorial · p. 3</div></div><div class="lookup-actions"></div></div>
      </div>
    </div>
    <div style="position:relative">
      <div class="m-popover" style="position:relative;width:100%;box-sizing:border-box;padding:12px">
        <div class="serif" style="font-size:var(--text-lg);line-height:24px">heteroscedastic</div>
        <div class="cap">/ˌhetərəʊskəˈdæstɪk/</div>
        <div class="serif" style="margin:6px 0 10px;font-size:var(--text-md)">${L('adj. having unequal variance across observations', 'adj. 异方差的；各观测方差不等的')}</div>
        <div style="display:flex;align-items:center;gap:8px;border-top:var(--hairline) solid var(--line);padding-top:8px">
          <span class="popover-times">${L('Looked up 3 times', '已查过 3 次')}</span><span style="flex:1"></span>
          <span class="m-btn text">${L('I know this', '我认识')} ${kbd('K')}</span><span class="m-btn primary">${ic('bookmark', 14)}${L('Save', '收藏')} ${kbd('S')}</span></div>
      </div>
      <div class="art" style="width:120px;margin:14px auto 0" data-art="${A('artwork/spot-lookup-history.svg')}"></div>
      <div class="cap" style="text-align:center">${L('Before the first lookup', '第一次查词之前')}</div>
    </div></div>`,
  after: inlineArt,
});

/* ── W7 · Placeholders ────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'placeholders', nav: L('Placeholders', '夹页条'), ref: 'W7 · D8', height: 380,
  title: L('Placeholders: a finger kept in the book', '夹页条：像手指夹在书里'),
  note: L('M drops one at the reading line (or lifts the one there); \' and Shift + \' move between them. Up to three, numbered, on the desk at the page’s outer edge — never on the paper. A notch on the margin map; cleared when the tab closes.',
    'M 在阅读线处放置（或取下那里的夹页条）；\' 与 Shift + \' 在它们之间移动。最多三个，带编号，位于页面外侧的书桌上——不在纸面上。边缘地图上有对应刻痕；关闭标签页时清除。'),
  actions: [['drop', L('Replay drop', '重播放置')], ['lift', L('Replay lift', '重播取下')]],
  play: (shell, act) => shell.querySelectorAll('.placeholder-slip[data-n="2"]').forEach((n) => replay(n, 'data-state', act === 'drop' ? 'entering' : 'leaving')),
  render: () => `
    <div class="m-desk" style="height:340px;padding:16px 60px 16px 24px">
      <div class="m-page" style="height:290px;padding:18px;overflow:visible">${lines([40], 'ln-head')}${lines([95, 90, 93, 70, 92, 88, 94])}<div class="m-figure"></div>${lines([92, 96])}
        <span class="placeholder-slip" data-n="1" style="top:34px">1</span>
        <span class="placeholder-slip" data-n="2" data-state="entering" style="top:150px">2</span>
        <div class="tip" data-side="left" style="position:absolute;left:calc(100% + 28px);top:154px;white-space:nowrap;--tail-y:50%;transform:translateY(-25%)"><div class="tip-row">${L('Placeholder 2 · p. 14', '夹页条 2 · 第 14 页')}<span class="tip-keys">${kbd('\'')}</span></div><div class="tip-detail">${L('Lift', '取下')} ${kbd('M')}</div></div>
      </div>
      <div class="m-rail" style="right:10px"><i class="mk" data-kind="section" style="top:20%"></i><i class="mk" data-color="amber" style="top:35%"></i><i class="margin-placeholder" style="top:12%"></i><i class="margin-placeholder" style="top:51%"></i><span class="vp" style="top:8%;height:12%"></span></div>
      <div class="m-toast" style="left:50%;bottom:14px;transform:translateX(-50%)">${ic('placeholder', 16)}${L('Placeholder 1 moved here', '夹页条 1 已移到这里')}<span class="act">${L('Undo', '撤销')}</span></div>
    </div>`,
});

/* ── W8 · Page finder ─────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'page-finder', nav: L('Smart page input', '智能页码输入'), ref: 'W8 · D9', height: 360,
  title: L('Type a page, a printed label, a section or a figure', '输入页码、印刷页码、章节或图表'),
  note: L('The pill keeps its width; the finder floats under it. “3” offers both the printed page 3 and the file’s page 3 when labels differ, then §3, Figure 3, Table 3 and Equation (3). Enter takes the first. The wheel over the hovered number steps pages.',
    '页码胶囊宽度不变，查找框浮在下方。页签与文件页码不同时，“3”同时给出印刷第 3 页和文件第 3 页，再列出第 3 节、图 3、表 3 和式 (3)。Enter 选第一项。鼠标悬停在页码上滚动滚轮即可逐页翻动。'),
  actions: [['in', L('Replay finder', '重播查找框')]],
  play: (shell) => shell.querySelectorAll('.page-finder').forEach((n) => replay(n, 'data-state', 'entering')),
  render: () => `
    <div class="m-topbar"><button class="m-ib">${ic('panelLeft', 20)}</button><span class="title">Deep Learning (Goodfellow et al.)</span><span class="spacer"></span>
      <span class="m-pagepill" style="position:relative">${ic('chevronLeft', 14)}<span class="field" data-focus>3</span>/ 802${ic('chevronRight', 14)}</span><span class="spacer"></span><button class="m-ib">${ic('ellipsis', 20)}</button></div>
    <div class="page-finder" data-state="entering" style="left:50%;top:58px;transform:translateX(-30%)" role="listbox">
      <div class="page-finder-input">${ic('search', 14)}<span>3</span><i class="caret"></i></div>
      <ol>
        <li class="finder-option" aria-selected="true">${ic('fileText')}<span><mark>p. 3</mark> <span class="detail">${L('(printed)', '（印刷页码）')}</span></span><span class="page">${L('page 21', '第 21 页')}</span></li>
        <li class="finder-option">${ic('fileText')}<span>${L('Page 3 of the file', '文件第 3 页')} <span class="detail">· iii</span></span><span class="page">3</span></li>
        <li class="finder-option">${ic('hash')}<span class="finder-label"><span>§<mark>3</mark> ${L('Probability and Information Theory', '概率与信息论')}</span><span class="outline-leader"></span></span><span class="page">51</span></li>
        <li class="finder-option">${ic('images')}<span class="finder-label"><span>${L('Figure', '图')} <mark>3</mark>.1</span><span class="outline-leader"></span></span><span class="page">58</span></li>
        <li class="finder-option">${ic('table')}<span class="finder-label"><span>${L('Table', '表')} <mark>3</mark>.1</span><span class="outline-leader"></span></span><span class="page">70</span></li>
        <li class="finder-option">${ic('sigma')}<span class="finder-label"><span>${L('Equation', '式')} (<mark>3</mark>.1)</span><span class="outline-leader"></span></span><span class="page">56</span></li>
      </ol>
    </div>
    <p class="spec" style="position:absolute;bottom:4px">${L('Also: xii · A-3 · +5 · −3 · 60% · end · fig 3 · 图 3 · 式 (5) · §3.2 · heading words · 第 12 页.', '也可输入：xii · A-3 · +5 · −3 · 60% · end · fig 3 · 图 3 · 式 (5) · §3.2 · 标题关键词 · 第 12 页。'.replace('。', ''))}</p>`,
});

/* ── W9 · Drag out ────────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'drag-out', nav: L('Drag out as quote', '拖出为引文'), ref: 'W9 · D10', height: 330,
  title: L('Drag a passage into your notes app as a formatted quote', '把段落拖进笔记应用，自动成为带出处的引文'),
  note: L('From a selection, a Notes row or a margin note. text/plain follows the Quote format setting; text/html is a blockquote with the source; an in-app type carries page and rects. The drag image is a small L4 card.',
    '可从选区、笔记条目或页边笔记拖出。text/plain 遵循“引文格式”设置；text/html 是带出处的引用块；应用内类型携带页码与矩形。拖动图像是一张小的 L4 卡片。'),
  render: () => `<div class="duo" style="display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:16px;position:relative">
    <div class="m-page" style="padding:18px;font-size:12px;line-height:18px"><p>${para1().replace('<span data-s>', '<span class="sel">')}</p>${lines([90, 70])}</div>
    <div style="border-radius:var(--radius-md);background:var(--surface);box-shadow:var(--elev-1);padding:12px;font:var(--text-sm)/20px var(--sans)">
      <div class="cap" style="margin-bottom:6px">${L('Another app (a plain notes field)', '另一个应用（普通笔记输入框）')}</div>
      <div style="padding:8px 10px;border-radius:8px;background:var(--inset);min-height:120px;color:var(--muted)">
        <div style="color:var(--ink)">${L('Reading notes — week 3', '阅读笔记——第 3 周')}</div><div style="height:2px;width:120px;background:var(--focus-ring);margin:22px 0 0"></div>
      </div>
      <pre style="margin:10px 0 0;white-space:pre-wrap;color:var(--muted);font:12px/16px ui-monospace,monospace">&gt; ${L('We compute the weights from the similarity between a query and each key, so relevant tokens contribute more.', '我们根据查询与每个键之间的相似度计算权重，使相关的词元贡献更大。')}
&gt; — Vaswani et al., 2017, *Attention Is All You Need*, p. 4</pre>
    </div>
    <div class="drag-quote" data-color="amber" style="position:absolute;left:38%;top:96px;transform:rotate(-1.5deg)">
      <q>${L('We compute the weights from the similarity between a query and each key, so relevant tokens contribute more.', '我们根据查询与每个键之间的相似度计算权重，使相关的词元贡献更大。')}</q><cite>Vaswani et al., 2017 · p. 4</cite></div>
  </div>`,
});

/* ── W10 · Ink removal and recolour ───────────────────────────────────────────────────────────────────────── */
scene({
  id: 'ink', nav: L('Ink removal & recolour', '墨迹擦除与换色'), ref: 'W10 · D11', height: 230,
  title: L('Ink comes off the way it went on', '墨迹怎样画上，就怎样擦去'),
  note: L('Delete erases in reading direction (clip-path) over 240ms with --ease-exit; Undo inks it back. Recolour cross-fades the previous colour away above the new one. DOM overlays only — no canvas redraw. Instant under reduced motion or with Small touches off.',
    '删除时沿阅读方向擦除（clip-path），240ms，--ease-exit；撤销时重新画上。换色时旧颜色在新颜色上方淡出。只用 DOM 叠层，不重绘画布。减少动态效果或关闭“小细节”时即时完成。'),
  actions: [['delete', L('Delete', '删除')], ['undo', L('Undo', '撤销')], ['recolour', L('Amber → Sky', '琥珀 → 天蓝')]],
  play: (shell, act) => {
    shell.querySelectorAll('.annotation-mark').forEach((mark) => {
      if (act === 'delete') { mark.removeAttribute('data-fresh'); replay(mark, 'data-leaving'); }
      if (act === 'undo') { mark.removeAttribute('data-leaving'); replay(mark, 'data-fresh'); }
      if (act === 'recolour') {
        const next = mark.dataset.color === 'amber' ? 'sky' : 'amber';
        const prev = getComputedStyle(mark).getPropertyValue('--annotation-rgb').trim();
        mark.style.setProperty('--prev-rgb', prev); mark.dataset.color = next; replay(mark, 'data-prev-color');
      }
    });
  },
  render: () => `<div class="m-desk"><div class="m-page" style="padding:22px;font-size:13px;line-height:22px">
    <p style="position:relative">${L('Self-attention, sometimes called intra-attention, ', '自注意力，有时也称内部注意力，')}<span style="position:relative;display:inline-block">
      <span class="annotation-mark" data-color="amber" data-fresh style="position:absolute;inset:-1px -2px;border-radius:2px;--highlight-opacity:.38;--stroke-index:0"></span>
      <span style="position:relative">${L('relates different positions of a single sequence', '关联同一序列中的不同位置')}</span></span>${L(' to compute a representation of the sequence.', '，以计算该序列的表示。')}</p>${lines([93, 80])}
  </div></div>
  <style>
    .app-shell .annotation-mark::before { content: ""; position: absolute; inset: 0; border-radius: inherit; background: rgb(var(--annotation-rgb) / var(--highlight-opacity)); }
    .app-shell .annotation-mark[data-fresh]::before { animation: var(--dur-2) var(--ease-enter) both ink-stroke-b; }
    @keyframes ink-stroke-b { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
    .app-shell .annotation-mark[data-leaving]::before { animation-fill-mode: both; }
    .app-shell .annotation-mark[data-leaving] { }
  </style>`,
});

/* ── W11 · Review stack ───────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'review', nav: L('Review stack', '复习卡片堆'), ref: 'W11 · D12', height: 400,
  title: L('The pile you are working through', '你正在复习的那一叠卡片'),
  note: L('Two sheets under the card show what is left. Again sinks the card back into the pile; Hard, Good and Easy move it onto the done side; the next rises out of the stack. Undo returns it from the left. No 3D flips.',
    '卡片下方的两张纸表示剩余的卡。“重来”让卡片沉回卡堆；“困难”“良好”“简单”把它移到已完成一侧；下一张从卡堆中升起。撤销时从左侧回来。不使用 3D 翻转。'),
  actions: [['again', L('Again', '重来')], ['good', L('Good', '良好')], ['undo', L('Undo', '撤销')]],
  play: (shell, act) => {
    const card = shell.querySelector('.review-card-sheet');
    card.removeAttribute('data-enter'); card.removeAttribute('data-exit');
    if (act === 'undo') { replay(card, 'data-enter', 'undo'); return; }
    replay(card, 'data-exit', act === 'again' ? 'again' : 'done');
    const ms = parseFloat(getComputedStyle(shell).getPropertyValue('--dur-3')) * (act === 'again' ? 1 : .7);
    setTimeout(() => { card.removeAttribute('data-exit'); replay(card, 'data-enter', 'pile'); }, ms + 20);
  },
  render: () => `<div style="display:grid;place-items:center;padding:20px 16px">
    <div style="width:min(100%,380px);border-radius:var(--radius-lg);background:var(--raised);box-shadow:var(--elev-4);overflow:hidden">
      <div style="height:2px;background:var(--line)"><div style="height:2px;width:38%;background:var(--accent)"></div></div>
      <div style="padding:16px 18px 18px">
        <div class="cap" style="display:flex;justify-content:space-between"><span>${L('Review words', '复习生词')}</span><span>8 / 21</span></div>
        <div class="review-stack" style="margin:14px 0 26px">
          <i></i><i></i>
          <div class="review-card-sheet" style="padding:20px 18px;min-height:130px">
            <div class="serif" style="font-size:var(--text-2xl);line-height:34px">heteroscedastic</div>
            <div style="height:1px;background:var(--line);margin:12px 0"></div>
            <div class="serif" style="font-size:var(--text-md)">${L('having unequal variance', '异方差的')}</div>
            <div class="cap" style="margin-top:6px">Uncertainty in Deep Learning · p. 14</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:2px;padding:2px;border-radius:var(--radius-sm);background:var(--inset)">
          ${[[L('Again', '重来'), '1m'], [L('Hard', '困难'), '6m'], [L('Good', '良好'), '2d'], [L('Easy', '简单'), '6d']].map(([g, t], i) => `<span style="display:grid;place-items:center;height:44px;border-radius:6px;${i === 2 ? 'background:var(--sheet);box-shadow:var(--elev-1)' : ''}"><span>${g}</span><span class="cap review-interval">${t}</span></span>`).join('')}
        </div>
      </div>
    </div></div>`,
});

/* ── W12 · Search ticks ───────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'search-ticks', nav: L('Search ticks', '搜索刻痕'), ref: 'W12', height: 300,
  title: L('Search ticks settle in; the current match glides', '搜索刻痕依次落定；当前匹配平滑移动'),
  note: L('New ticks grow from the rail’s outer edge, top to bottom, 16ms apart, never more than 360ms in total. The current match is 3px tall with a clay outline (a size cue, not only colour) and glides to the next.',
    '新的刻痕从地图外缘长出，自上而下每条间隔 16ms，总时长不超过 360ms。当前匹配高 3px、带陶土色描边（以尺寸区分，不只靠颜色），并平滑移到下一处。'),
  actions: [['run', L('Run search', '执行搜索')], ['next', L('Next match', '下一处')]],
  play: (shell, act) => {
    const rail = shell.querySelector('.m-rail');
    if (act === 'run') rail.querySelectorAll('[data-kind="search"]').forEach((t) => replay(t, 'data-settle'));
    if (act === 'next') {
      const ticks = [...rail.querySelectorAll('[data-kind="search"]')];
      const cur = rail.querySelector('.margin-current');
      const i = (Number(cur.dataset.i) + 1) % ticks.length; cur.dataset.i = i;
      cur.style.transform = `translateY(${ticks[i].offsetTop}px)`;
    }
  },
  render: () => {
    const tops = [8, 15, 22, 23, 31, 46, 52, 60, 61, 75, 83, 90];
    return `<div class="m-desk" style="height:260px;padding:16px 48px 16px 16px">
      <div class="m-page" style="height:228px;padding:16px">${lines([40], 'ln-head')}${lines([95, 90, 93, 70, 92, 88, 94, 60, 90])}</div>
      <div class="m-rail margin-map" style="right:14px">
        ${tops.map((t, i) => `<i class="mk margin-mark" data-kind="search" data-settle style="top:${t}%;--i:${i}"></i>`).join('')}
        <i class="margin-current" data-i="0" style="position:absolute;right:0;top:0;width:8px;height:3px;border-radius:1px;box-shadow:0 0 0 1px var(--accent);background:var(--pdf-match-active);transform:translateY(0)"></i>
        <span class="vp" style="top:4%;height:10%"></span>
      </div></div>`;
  },
  after: (shell) => {
    const rail = shell.querySelector('.m-rail'); const first = rail.querySelector('[data-kind="search"]');
    requestAnimationFrame(() => { rail.querySelector('.margin-current').style.transform = `translateY(${first.offsetTop}px)`; });
  },
});

/* ── Icons and art ────────────────────────────────────────────────────────────────────────────────────────── */
scene({
  id: 'icons-art', nav: L('Icons & art', '图标与插画'), ref: '§5',
  title: L('Icons (12 · 16 · 20) and spot drawings', '图标（12 · 16 · 20）与点缀插画'),
  note: L('Four new icons on the lucide grid; three 160 × 120 spots; six reference drawings with measurements and two motion references (not shipped). Art takes colour only from its container. ASSETS.md catalogues them all.', '四个新图标遵循 lucide 网格；三张 160 × 120 点缀插画；六张带尺寸的参考图和两张动效参考（不随应用发布）。插画只从容器继承颜色。全部清单见 ASSETS.md。'),
  render: () => `<div class="specimens">
    ${Object.entries(icons).map(([name, { en, zh }]) => `<figure><div class="icon-row">${ic(name, 12)}${ic(name, 16)}${ic(name, 20)}<span style="color:var(--ink)">${ic(name, 20)}</span></div><figcaption>${L(en, zh)}</figcaption></figure>`).join('')}
  </div>
  <div class="specimens" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">
    ${[['artwork/empty-second-pass.svg', L('No highlights yet', '还没有划线')], ['artwork/spot-lookup-history.svg', L('Lookup history', '查词记录')], ['artwork/spot-color-meanings.svg', L('Colour meanings', '颜色含义')], ['glyphs/placeholder-slip.svg', L('Slip (reference)', '夹页条（参考）')], ['glyphs/tooltip-anatomy.svg', L('Tooltip (reference)', '提示框（参考）')], ['glyphs/scrub-card-anatomy.svg', L('Scrub card (reference)', '拖动预览卡（参考）')], ['glyphs/page-finder-anatomy.svg', L('Page finder (reference)', '页码查找（参考）')], ['glyphs/drag-quote-anatomy.svg', L('Drag card (reference)', '拖出卡片（参考）')], ['glyphs/review-stack-anatomy.svg', L('Review stack (reference)', '复习卡片堆（参考）')], ['animated/anim-second-pass.svg', L('Second pass (motion)', '回看批注（动效）')], ['animated/anim-ink-lift.svg', L('Ink lift (motion)', '墨迹擦除（动效）')]]
      .map(([f, c]) => `<figure><div class="art" data-art="${A(f)}"></div><figcaption>${c}</figcaption></figure>`).join('')}
  </div>`,
  after: inlineArt,
});

async function inlineArt(shell) {
  for (const node of shell.querySelectorAll('[data-art]')) node.innerHTML = await art(node.dataset.art);
}

await boot({
  title: 'Phase 28 · Reading craft',
  intro: 'Review board for plans/28-phase28-reading-craft.md. Real tokens.css and motion.css; the kit’s components/ and motion/ CSS. Use Replay buttons with Slow ×4 to judge easing.',
});
