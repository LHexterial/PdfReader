/* Phase 16 review board. Screens are plain functions returning HTML; each is rendered into a light (or sepia) and a dark frame. */
(() => {
  const state = { lang: 'zh', paper: 'light' };
  try { Object.assign(state, JSON.parse(localStorage.getItem('p16-board') || '{}')); } catch {}
  const L = (zh, en) => (state.lang === 'zh' ? zh : en);
  const I = (name, size) => `<svg class="i" viewBox="0 0 24 24"${size ? ` style="--is:${size}px"` : ''}>${window.ICONS[name] ?? ''}</svg>`;
  window.ICON = (name, size) => I(name, size);
  const ib = (name, cls = '', label = '') => `<span class="icon-btn ${cls}" title="${label}">${I(name)}</span>`;

  /* ── Copy (also listed in design/phase16/copy.md) ── */
  const GREETINGS = {
    // <wbr> marks the phrase boundaries where Chinese may break (with word-break: keep-all on .greeting).
    morning: ['早上好，<wbr>今天<wbr>读点什么？', 'Good morning. What shall we read?'],
    afternoon: ['下午好，<wbr>接着<wbr>读下去吧。', 'Good afternoon. Shall we pick up where you left off?'],
    evening: ['晚上好，<wbr>读几页<wbr>安静的书。', 'Good evening. A few quiet pages?'],
    night: ['夜深了，<wbr>慢慢读。', 'It’s late. Read slowly.'],
  };
  const g = (k) => L(...GREETINGS[k]);

  /* ── PDF page (content, never themed) ── */
  const page = ({ selection = false, marks = true } = {}) => `
    <div class="page">
      <h4>Margins of Attention: How Readers Annotate Dense Technical Text</h4>
      <div class="authors">A. Lindqvist · M. Okafor · R. Tan</div>
      <div class="abstract"><b>Abstract</b>We study how readers of technical papers move between the running text, figures and their own notes. Across 48 reading sessions, annotation density rose sharply near definitions and fell in proof-heavy sections, while lookups clustered around unfamiliar terminology rather than long sentences.</div>
      <h5>1&nbsp;&nbsp;Introduction</h5>
      <p>Reading a research paper is rarely linear. Readers skim the abstract, jump to a figure, return to a definition, and leave ${marks ? '<span class="hl-amber">small traces of that path in the margins</span>' : 'small traces of that path in the margins'}. Those traces are the most ${selection ? '<span class="sel">salient</span>' : 'salient'} record we have of where understanding was built and where it broke down.</p>
      <p>Prior tools treat annotation as storage: a highlight is saved, exported and forgotten. We argue instead that annotation is part of comprehension itself, and that a reading interface should make the ${marks ? '<span class="ul">cost of returning to a passage</span>' : 'cost of returning to a passage'} as low as the cost of marking it.</p>
      <p>This paper makes three contributions. First, we describe a logging setup that records reading position, lookups and annotations without interrupting the reader. Second, we report how these signals co-occur in dense sections. Third, we propose ${marks ? '<span class="hl-sky">margin maps</span>' : 'margin maps'}, a compact overview of where a reader has been.</p>
      <h5>2&nbsp;&nbsp;Related work</h5>
      <p>Studies of active reading go back to early work on paper notebooks, where readers were observed folding corners, writing in margins and keeping a finger on a page while consulting another. Digital readers inherited the highlight but lost most of the rest.</p>
      <p>Spatial memory plays a large role: readers recall that a figure was “near the top of a left page” long after they forget its caption. Interfaces that preserve page geometry tend to support this recall better than reflowed text.</p>
      <p>Finally, lookups during reading have been studied mostly for language learners. We find similar patterns among expert readers when a paper crosses into an adjacent field.</p>
    </div>`;

  const marginMap = `<div class="margin-map">${[[8, 10], [15, 6], [22, 14], [31, 0], [44, 8], [58, 6], [71, 10], [84, 6]]
    .map(([t, h], i) => (h === 0 ? `<i class="here" style="top:${t}%"></i>` : `<i class="${i % 3 === 0 ? 'a' : ''}" style="top:${t}%;height:${h}px"></i>`)).join('')}</div>`;

  const floatTools = (hidden = false) => hidden ? '' : `
    <div class="float-tools">
      ${ib('mouse-pointer-2', 'active', L('选择', 'Select'))}${ib('highlighter', '', L('高亮', 'Highlight'))}${ib('underline', '', L('下划线', 'Underline'))}
      ${ib('square-dashed', '', L('区域', 'Area'))}${ib('sticky-note', '', L('便签', 'Note'))}<span class="sep"></span>${ib('lexi-region-recognize', '', L('区域识别', 'Region recognition'))}
    </div>`;

  /* ── Reader shell ── */
  const sidebar = () => `
    <aside class="sidebar">
      <div class="head">${ib('panel-left', 'hover', L('收起侧栏', 'Collapse sidebar'))}<span style="flex:1"></span>${ib('search')}${ib('plus')}</div>
      <div class="tabs"><span class="on">${L('目录', 'Contents')}</span><span>${L('页面', 'Pages')}</span><span>${L('书签', 'Bookmarks')}</span></div>
      <div class="group">${L('自动目录 · 由标题识别', 'Auto outline · from headings')}</div>
      <div class="toc-row">Abstract<span class="pg">1</span></div>
      <div class="toc-row on">1 Introduction<span class="pg">1</span></div>
      <div class="toc-row hover">2 Related work<span class="pg">2</span></div>
      <div class="toc-row sub">2.1 Active reading<span class="pg">2</span></div>
      <div class="toc-row sub">2.2 Spatial memory<span class="pg">3</span></div>
      <div class="toc-row">3 Logging setup<span class="pg">4</span></div>
      <div class="toc-row">4 Findings<span class="pg">6</span></div>
      <div class="toc-row sub">4.1 Annotation density<span class="pg">6</span></div>
      <div class="toc-row sub">4.2 Lookups<span class="pg">8</span></div>
      <div class="toc-row">5 Margin maps<span class="pg">10</span></div>
      <div class="toc-row">References<span class="pg">13</span></div>
      <div class="group" style="margin-top:auto">${L('阅读进度', 'Progress')} · 34%</div>
      <div style="padding:4px 18px 18px"><div class="progress"><i style="width:34%"></i></div></div>
    </aside>`;
  const rail = () => `
    <nav class="rail">
      ${ib('panel-left', '', L('展开侧栏', 'Expand sidebar'))}<span class="sep"></span>
      ${ib('list', 'active', L('目录', 'Contents'))}${ib('layers', '', L('页面', 'Pages'))}${ib('bookmark', '', L('书签', 'Bookmarks'))}${ib('search', '', L('搜索', 'Search'))}
      <span class="bottom">${ib('folder-open', '', L('打开', 'Open'))}</span>
    </nav>`;
  const topbar = ({ inspector, menu }) => `
    <div class="topbar">
      <span class="title">Margins of Attention</span>
      <span class="mid"><span class="page-pill"><span><b>2</b> / 14</span><span class="div"></span><span>125%</span>${I('chevron-down', 14)}</span></span>
      <span class="right">${ib('panel-right', inspector ? 'active' : '', L('学习面板', 'Inspector'))}${ib('ellipsis', menu ? 'hover' : '', L('更多', 'More'))}</span>
    </div>`;
  const tabs = () => `<div class="doc-tabs"><span class="on">Margins of Attention ${I('x', 13)}</span><span>Spatial Memory in Reading</span><span>${I('plus', 14)}</span></div>`;

  const inspector = () => `
    <aside class="inspector">
      <div class="ihead"><span class="segmented"><span class="on">${L('翻译', 'Translate')}</span><span>${L('笔记', 'Notes')}</span><span>${L('生词', 'Vocabulary')}</span></span><span style="flex:1"></span>${ib('x')}</div>
      <div class="body fade-edges">
        <div class="word">salient</div>
        <div class="phon">adj. /ˈseɪ.li.ənt/ · ${L('已加入生词本', 'In vocabulary')}</div>
        <div class="answer">
          <p>${L('<em>显著的；突出的</em>，指在一群事物中最容易被注意到的那一个。', '<em>Most noticeable or important</em>; the thing in a group that stands out first.')}</p>
          <span class="lab">${L('在本句中', 'In this sentence')}</span>
          <p class="hang">${L('“页边留下的痕迹，是理解在哪里建立、又在哪里中断的<em>最显著</em>的记录。”', '“Those traces are the most <em>salient</em> record of where understanding was built.”')}</p>
        </div>
        <div class="actions">${ib('copy', '', L('复制', 'Copy'))}${ib('pin', '', L('固定', 'Pin'))}${ib('rotate-ccw', '', L('重试', 'Retry'))}</div>
        <div class="query"><span>${L('作者为什么说标注是理解的一部分？', 'Why do the authors call annotation part of comprehension?')}</span></div>
        <div class="answer"><p>${L('作者认为，标注不只是把内容存起来：在标注时，读者被迫判断哪些地方重要、哪些地方没读懂，这个判断本身就是理解的过程。', 'They argue a highlight is not just storage: marking forces the reader to decide what matters and what they have not understood yet, and that decision is comprehension at work.')}</p></div>
        <span class="breath"><i></i><i></i><i></i></span>
      </div>
      <div class="composer">
        <div class="field">${L('追问，或输入要查的词…', 'Ask a follow-up, or look up a word…')}</div>
        <div class="row"><span class="chip on">${L('解释', 'Explain')}</span><span class="chip">${L('语法', 'Grammar')}</span><span class="chip">${L('表达', 'Phrasing')}</span><span class="spacer"></span><span class="send stop" title="${L('停止生成', 'Stop')}">${I('arrow-up')}</span></div>
      </div>
    </aside>`;

  const kb = (...keys) => keys.map((k) => `<span class="kbd">${k}</span>`).join('');
  const moreMenu = () => `
    <div class="menu" style="right:10px;top:44px" role="menu">
      <div class="menu-item">${I('search')}${L('在文档中查找', 'Find in document')}<span class="sc">Ctrl F</span></div>
      <div class="menu-item">${I('chevron-right')}${L('跳到页…', 'Go to page…')}<span class="sc">Ctrl G</span></div>
      <hr><div class="mh">${L('阅读', 'Reading')}</div>
      <div class="menu-item hover">${I('lexi-reading-lamp')}${L('阅读灯', 'Reading lamp')}<span class="check">${I('check', 15)}</span></div>
      <div class="menu-item">${I('lexi-focus-mode')}${L('专注模式', 'Focus mode')}<span class="sc">F</span></div>
      <div class="menu-item">${I('lexi-auto-scroll')}${L('自动滚动', 'Auto-scroll')}<span class="sc">${I('chevron-right', 14)}</span></div>
      <div class="menu-item">${I('lexi-fit-column')}${L('栏宽适配', 'Fit column')}<span class="sc">W</span></div>
      <hr>
      <div class="menu-item">${I('file-text')}${L('导出标注…', 'Export annotations…')}</div>
      <div class="menu-item" aria-disabled="true">${I('lexi-parallel-text')}${L('逐段对照（需先翻译）', 'Parallel text (translate first)')}</div>
      <div class="foot"><span>${L('所有操作', 'Every action')}</span>${kb('Ctrl', 'K')}</div>
    </div>`;
  const toast = () => `<div class="toast" style="left:24px;bottom:22px" role="status">${L('已删除 1 条高亮', 'Highlight deleted')}<span class="undo">${L('撤销', 'Undo')}</span><span class="timer"></span></div>`;
  const tooltipOnTools = () => `<div class="tip" style="left:50%;bottom:72px;transform:translateX(-62px)">${L('高亮', 'Highlight')}<span class="k">H</span></div>`;
  const palette = () => {
    const zh = state.lang === 'zh';
    const rows = zh
      ? [['actions', 'lexi-reading-lamp', '<mark>阅</mark><mark>读</mark>灯', '', ['L'], true, true], ['actions', 'lexi-reading-ruler', '<mark>阅</mark><mark>读</mark>标尺', '', ['⇧', 'R']], ['actions', 'lexi-parallel-text', '逐段对照<span class="sub"> · 需先翻译</span>', '', []],
         ['settings', 'settings', '设置 › <mark>阅</mark><mark>读</mark>', '纸张、阅读灯、自动滚动', []], ['docs', 'file-text', 'Spatial Memory in Reading', '<mark>阅</mark><mark>读</mark>中的空间记忆 · 昨天', []]]
      : [['actions', 'lexi-reading-lamp', '<mark>Rea</mark>ding lamp', '', ['L'], true, true], ['actions', 'lexi-reading-ruler', '<mark>Rea</mark>ding ruler', '', ['⇧', 'R']], ['actions', 'rotate-ccw', '<mark>Re</mark>try <mark>a</mark>nswer', '', []],
         ['settings', 'settings', 'Settings › <mark>Rea</mark>ding', 'Paper, reading lamp, auto-scroll', []], ['toc', 'list', '2.1 Active <mark>rea</mark>ding', 'Page 2', []]];
    const groups = { actions: L('操作', 'Actions'), settings: L('设置', 'Settings'), docs: L('最近文档', 'Recent documents'), toc: L('本文目录', 'In this document') };
    let last = '';
    return `<div class="palette-scrim"></div>
      <div class="palette" role="dialog" aria-label="${L('命令面板', 'Command palette')}">
        <div class="q">${I('search')}<span class="typed">${zh ? 'yd' : 'rea'}</span><span class="caret"></span><span class="scope">${kb('Esc')}</span></div>
        <div class="results">${rows.map(([g, ic, label, sub, keys, on, recent]) => {
          const h = g !== last ? `<div class="gh">${groups[g]}</div>` : ''; last = g;
          return `${h}<div class="r ${on ? 'on' : ''}">${I(ic)}<span>${label}${sub ? `<span class="sub"> · ${sub}</span>` : ''}</span>${recent ? `<span class="tag-recent">${L('最近使用', 'Recent')}</span>` : ''}<span class="sc">${kb(...keys)}</span></div>`;
        }).join('')}</div>
        <div class="pf"><span>${kb('↑', '↓')}${L('选择', 'Move')}</span><span>${kb('↵')}${L('执行', 'Run')}</span><span>${kb('Tab')}${L('只看操作', 'Actions only')}</span><span class="right">${L('支持拼音首字母，如 “ydd” → 阅读灯', 'Matches words and initials')}</span></div>
      </div>`;
  };

  const reader = ({ side = 'open', insp = false, popover = false, peek = false, dialog = false, tools = true, menu = false, toastOn = false, tip = false, pal = false } = {}) => `
    <div class="reader">
      ${side === 'open' ? sidebar() : rail()}
      <section class="center">
        ${topbar({ inspector: insp, menu })}
        ${menu ? moreMenu() : ''}
        ${side === 'open' ? tabs() : ''}
        <div class="stage">
          <div class="read-progress"><i></i></div>
          <div style="position:relative">${page({ selection: popover })}
            ${popover ? `<div class="sel-pop">
                <span class="dots">${['240 184 71', '99 191 150', '92 171 219', '224 122 150', '166 133 214'].map((c, i) => `<i class="${i === 0 ? 'on' : ''}" style="background:rgb(${c})"></i>`).join('')}</span><span class="sep"></span>
                <span class="btn-ghost hover">${I('languages')}${L('翻译', 'Translate')}</span><span class="btn-ghost">${I('message-square')}${L('提问', 'Ask')}</span><span class="btn-ghost">${I('sticky-note')}${L('笔记', 'Note')}</span><span class="btn-ghost">${I('copy')}</span>
              </div>` : ''}
            ${peek ? `<div class="peek level-2" style="left:300px;top:470px"><div class="k">${I('lexi-link-peek', 14)} ${L('原位预览 · 第 10 页', 'Peek · page 10')}</div><div class="t"><b>5 Margin maps.</b> A margin map compresses a reader’s path through the document into a thin strip beside the scrollbar…</div></div>` : ''}
          </div>
          ${marginMap}
          ${floatTools(!tools)}
          ${tip ? tooltipOnTools() : ''}
          ${toastOn ? toast() : ''}
        </div>
      </section>
      ${insp ? inspector() : ''}
      ${dialog ? settings() : ''}
      ${pal ? palette() : ''}
    </div>`;

  /* ── Settings ── */
  const settings = () => `
    <div class="scrim"><div class="dialog">
      <nav><h3>${L('设置', 'Settings')}</h3>
        ${[['settings', '通用', 'General'], ['book-open', '阅读', 'Reading', 1], ['palette', '氛围', 'Ambience'], ['graduation-cap', '论文阅读', 'Papers'], ['languages', '翻译与 AI', 'Translation & AI'], ['cloud', '备份与同步', 'Backup & sync'], ['keyboard', '快捷键', 'Shortcuts']]
          .map(([ic, zh, en, on]) => `<span class="${on ? 'on' : ''}">${I(ic)}${L(zh, en)}</span>`).join('')}
      </nav>
      <div class="content"><span class="close">${ib('x')}</span>
        <h2>${L('阅读', 'Reading')}</h2><div class="quiet sm">${L('这些设置对所有文档生效。', 'These apply to every document.')}</div>
        <div class="set-group"><div class="gl">${L('纸张', 'Paper')}</div>
          <div class="radio-cards"><span class="on"><i style="background:#fff"></i>${L('白纸', 'White')}</span><span><i style="background:#f9f2df"></i>${L('护眼纸', 'Sepia')}</span><span><i style="background:#d8d4ca"></i>${L('暗纸', 'Dim')}</span><span><i style="background:#1a1a1a"></i>${L('夜间', 'Night')}</span></div>
        </div>
        <div class="set-group"><div class="gl">${L('辅助', 'Aids')}</div>
          <div class="set-row"><span style="color:var(--muted)">${I('lexi-reading-lamp', 20)}</span><div class="lbl"><div>${L('阅读灯', 'Reading lamp')}</div><div>${L('压暗当前段落以外的内容', 'Dim everything outside the current block')}</div></div><span class="switch on"></span></div>
          <div class="set-row"><span style="color:var(--muted)">${I('lexi-reading-ruler', 20)}</span><div class="lbl"><div>${L('阅读标尺', 'Reading ruler')}</div><div>${L('跟随指针的一条横向标尺', 'A horizontal band that follows the pointer')}</div></div><span class="switch"></span></div>
          <div class="set-row"><span style="color:var(--muted)">${I('lexi-auto-scroll', 20)}</span><div class="lbl"><div>${L('自动滚动速度', 'Auto-scroll speed')}</div><div>${L('每分钟约 180 词', 'About 180 words a minute')}</div></div><span class="slider" style="--v:42%"><i></i><b></b></span></div>
          <div class="set-row"><span style="color:var(--muted)">${I('lexi-margin-map', 20)}</span><div class="lbl"><div>${L('边缘地图', 'Margin map')}</div><div>${L('在滚动条旁显示标注与阅读位置', 'Show annotations and position beside the scrollbar')}</div></div><span class="switch on"></span></div>
        </div>
      </div>
    </div></div>`;

  /* ── Welcome ── */
  const recentRows = [
    ['Margins of Attention', '14 页 · 34%', '14 pages · 34%', 34, '2 小时前', '2 hours ago'],
    ['Spatial Memory in Reading', '22 页 · 81%', '22 pages · 81%', 81, '昨天', 'Yesterday'],
    ['A Field Guide to Proof Sketches', '9 页 · 12%', '9 pages · 12%', 12, '3 天前', '3 days ago'],
    ['Proceedings of the Workshop on Rea…Long Paper Track.pdf', '48 页 · 100%', '48 pages · 100%', 100, '12 月 1 日', 'Dec 1'],
  ];
  const FULL_DATES = ['2026年12月8日 09:12', '2026年12月7日 22:40', '2026年12月5日 14:03', '2026年12月1日 18:27'];
  const welcome = ({ recents = true, drop = false, greet = 'morning' } = {}) => `
    <div class="w-brand">${window.LOGO_GLYPH.replace('<svg', '<svg style="width:26px;height:26px"')}LexiPDF</div>
    <div class="w-corner">${ib('sun', '', L('主题', 'Theme'))}${ib('settings', '', L('设置', 'Settings'))}</div>
    <div class="welcome"><div class="col">
      <h1 class="greeting"><span class="mark"></span>${g(greet)}</h1>
      <div class="composer ${drop ? 'drop' : ''}">
        <div class="field">${drop ? `${I('file-text', 20)}${L('松开以打开 “Spatial Memory in Reading.pdf”', 'Drop to open “Spatial Memory in Reading.pdf”')}` : `${I('search', 18)}${L('拖入 PDF，或按 Ctrl + O 打开；输入以搜索最近文档', 'Drop a PDF or press Ctrl + O; type to search recent documents')}`}</div>
        <div class="row"><span class="pill">${I('folder-open', 15)}${L('打开 PDF', 'Open PDF')}</span><span class="pill">${I('book-open', 15)}${L('示例文档', 'Sample')}</span><span class="pill">${I('cloud', 15)}${L('备份与同步', 'Backup & sync')}</span><span class="spacer"></span><span class="kbd">Ctrl K</span></div>
      </div>
      ${recents ? `
        <div class="recent-head"><h3>${L('最近阅读', 'Recent reading')}</h3><span class="quiet xs">${L('全部 12 篇', 'All 12')}</span></div>
        ${recentRows.map(([n, mz, me, p, wz, we], i) => `
          <div class="row-doc ${i === 1 ? 'hover' : ''}"><span class="thumb"></span>
            <span><div class="name" title="${n.replace('…', ' … ')}">${n}</div><div class="meta">${L(mz, me)}</div></span>
            ${p >= 100 ? `<span class="done">${I('check')}${L('已读完', 'Finished')}</span>` : `<span class="progress" title="${p}%"><i style="width:${p}%"></i></span>`}<span class="when" title="${FULL_DATES[i]}">${L(wz, we)}</span><span class="x">${I('x', 15)}</span></div>`).join('')}`
      : `
        <div class="recent-head"><h3>${L('从这里开始', 'Start here')}</h3></div>
        <div class="row-doc hover"><span class="thumb"></span><span><div class="name">${L('LexiPDF 使用示例', 'A short tour of LexiPDF')}</div><div class="meta">${L('示例文档 · 6 页', 'Sample · 6 pages')}</div></span><span></span><span class="when">${L('打开', 'Open')}</span><span></span></div>
        <p class="empty-hint">${L('所有文档只保存在这台设备上。', 'Documents stay on this device.')}</p>`}
    </div></div>`;

  /* ── Mobile ── */
  const mobile = ({ drawer = false } = {}) => `
    <div class="mobile-read">
      <div class="mpage"><h5>1&nbsp;&nbsp;Introduction</h5>
        <p>Reading a research paper is rarely linear. Readers skim the abstract, jump to a figure, return to a definition, and leave <span style="background:rgb(240 184 71 / .38)">small traces of that path in the margins</span>.</p>
        <p>Those traces are the most <span style="background:var(--selection)">salient</span> record we have of where understanding was built and where it broke down.</p>
        <p>Prior tools treat annotation as storage: a highlight is saved, exported and forgotten. We argue instead that annotation is part of comprehension itself.</p>
        <p>This paper makes three contributions. First, we describe a logging setup that records reading position, lookups and annotations without interrupting the reader.</p>
        <p>Second, we report how these signals co-occur in dense sections. Third, we propose margin maps, a compact overview of where a reader has been.</p><h5 style="margin-top:12px">2&nbsp;&nbsp;Related work</h5><p>Studies of active reading go back to early work on paper notebooks, where readers were observed folding corners, writing in margins and keeping a finger on a page while consulting another.</p><p>Spatial memory plays a large role: readers recall that a figure was “near the top of a left page” long after they forget its caption.</p><p>Interfaces that preserve page geometry tend to support this recall better than reflowed text.</p></div>
      ${drawer ? `
        <div class="drawer"><div class="grab"></div>
          <div class="word" style="font-size:24px;line-height:30px">salient</div><div class="phon">adj. /ˈseɪ.li.ənt/</div>
          <div class="answer" style="font-size:15px;line-height:24px"><p>${L('<em>显著的；突出的</em>，指在一群事物中最容易被注意到的那一个。', '<em>Most noticeable or important</em>; the thing in a group that stands out first.')}</p></div>
          <div class="actions">${ib('copy')}${ib('pin')}${ib('bookmark')}</div>
          <div class="composer" style="box-shadow:none;padding:8px 8px 8px 14px"><div class="field" style="min-height:28px;font-size:14px">${L('追问…', 'Ask a follow-up…')}</div><div class="row"><span class="chip on">${L('解释', 'Explain')}</span><span class="chip">${L('语法', 'Grammar')}</span><span class="spacer"></span><span class="send">${I('arrow-up')}</span></div></div>
        </div>`
      : `<div class="m-bar">${ib('list')}${ib('highlighter')}${ib('lexi-reading-lamp', 'active')}${ib('languages')}${ib('ellipsis')}</div>`}
    </div>`;

  /* ── Foundations ── */
  const SEM = ['--desk', '--sidebar', '--surface', '--raised', '--inset', '--ink', '--muted', '--quiet', '--line', '--strong-line', '--accent', '--accent-ink', '--accent-fill', '--primary', '--selection', '--danger'];
  const swatches = () => `<div class="swatches">${SEM.map((v) => `<div class="sw"><i style="background:var(${v})"></i><div>${v.slice(2)}<br><code data-var="${v}"></code></div></div>`).join('')}</div>`;
  const ramps = () => `
    <div class="sm muted">warm-0 … warm-100</div><div class="ramp">${[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => `<i style="background:var(--warm-${n})"><span style="color:${n < 50 ? '#1f1d1a' : '#ece9e2'}">${n}</span></i>`).join('')}</div>
    <div class="sm muted" style="margin-top:10px">clay-10 … clay-90</div><div class="ramp">${[10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) => `<i style="background:var(--clay-${n})"><span style="color:${n < 50 ? '#1f1d1a' : '#fff'}">${n}</span></i>`).join('')}</div>`;
  const typeScale = () => [
    ['--text-display', 'serif', L('早上好，今天读点什么？', 'Good morning. What shall we read?')],
    ['--text-2xl', 'serif', L('设置 · 结束卡标题', 'Dialog title')],
    ['--text-xl', 'serif', 'Margins of Attention'],
    ['--text-lg', 'serif', L('译文与 AI 回答使用 16/26 的衬线正文，行宽不超过 62ch。', 'Translations and answers use 16/26 serif, at most 62ch wide.')],
    ['--text-md', 'sans', L('界面默认：按钮、菜单、列表', 'Interface default: buttons, menus, lists')],
    ['--text-sm', 'sans', L('次要标签、菜单说明', 'Secondary labels, menu hints')],
    ['--text-xs', 'sans', L('角标、快捷键提示 · Ctrl K', 'Badges, shortcut hints · Ctrl K')],
  ].map(([v, f, s]) => `<div class="type-row"><code>${v.slice(2)}<br><span data-type="${v}"></span></code><div class="${f === 'serif' ? 'serif' : ''}" style="font-size:var(${v});line-height:var(${v.replace('text', 'leading')});${f === 'sans' ? 'font-weight:var(--weight-sans)' : ''}">${s}</div></div>`).join('');
  const shapes = () => `
    <div class="shape-row">${['xs', 'sm', 'md', 'lg', 'xl'].map((r) => `<div><i style="border-radius:var(--radius-${r})"></i>${r} · <span data-var="--radius-${r}"></span></div>`).join('')}<div><i style="border-radius:var(--radius-full);width:96px;height:32px"></i>full</div></div>
    <div class="elev" style="margin-top:16px">
      <div style="background:transparent">${L('第 0 层<br>底色', 'Level 0<br>desk')}</div>
      <div style="background:var(--surface);box-shadow:0 0 0 1px var(--line)">${L('第 1 层<br>面板 · 细线', 'Level 1<br>panel · hairline')}</div>
      <div style="background:var(--raised);box-shadow:var(--shadow-2)">${L('第 2 层<br>菜单 · 弹层', 'Level 2<br>menus · popovers')}</div>
      <div style="background:var(--raised);box-shadow:var(--shadow-3)">${L('第 3 层<br>对话框', 'Level 3<br>dialogs')}</div>
    </div>
    <div style="display:flex;gap:10px;align-items:center;margin-top:16px;flex-wrap:wrap">
      <span class="btn-primary">${L('打开 PDF', 'Open PDF')}</span><span class="btn-ghost hover">${L('幽灵按钮', 'Ghost')}</span><span class="pill">${L('胶囊', 'Pill')}</span>
      <span class="chip on">${L('已选', 'Selected')}</span><span class="switch on"></span><span class="switch"></span>${ib('bookmark')}${ib('bookmark', 'hover')}${ib('bookmark', 'active')}<span class="icon-btn focus-ring">${I('search')}</span>
    </div>`;
  const ICON_LABELS = Object.fromEntries(
    [['reading-lamp', '阅读灯', 'Reading lamp'], ['reading-ruler', '阅读标尺', 'Reading ruler'], ['inline-gloss', '页内注音', 'Inline gloss'], ['link-peek', '原位预览', 'Link peek'], ['margin-map', '边缘地图', 'Margin map'], ['auto-scroll', '自动滚动', 'Auto-scroll'], ['focus-mode', '专注模式', 'Focus mode'], ['parallel-text', '逐段对照', 'Parallel text'], ['region-recognize', '区域识别', 'Region recognition'], ['fit-column', '栏宽适配', 'Fit column'], ['trim-margins', '裁边', 'Trim margins'], ['auto-outline', '自动目录', 'Auto outline']]
      .map(([k, zh, en]) => [k, [zh, en]]));
  const MORPHS = [['bookmark', ['off', 'on'], '书签', 'Bookmark', true], ['play-pause', ['play', 'pause'], '播放 / 暂停', 'Play / pause'], ['sidebar-toggle', ['closed', 'open'], '侧栏开关', 'Sidebar'], ['theme', ['light', 'sepia', 'dark'], '主题三态', 'Theme']];
  const iconSheet = () => `
    <div class="icon-grid">${Object.entries(ICON_LABELS).map(([k, [zh, en]]) => `<div class="icon-cell"><span class="sizes">${I(`lexi-${k}`, 16)}${I(`lexi-${k}`, 20)}${I(`lexi-${k}`, 24)}</span>${L(zh, en)}</div>`).join('')}</div>
    <div class="sm muted" style="margin:16px 0 8px">${L('状态变形图标 · 点击切换（减少动效时直接切换）', 'State-morph icons · click to cycle (instant with reduced motion)')}</div>
    <div class="icon-grid">${MORPHS.map(([k, states, zh, en, drop]) => `<div class="icon-cell morph" data-morph="${k}" data-states="${states.join(' ')}"><span class="morph-stack ${drop ? 'drop' : ''}">${states.map((s, i) => `<svg viewBox="0 0 24 24" class="i ${i === 0 ? 'on' : ''}" data-s="${s}">${window.ICONS[`morph-${k}-${s}`]}</svg>`).join('')}</span>${L(zh, en)}<span class="quiet xs" data-label>${states[0]}</span></div>`).join('')}</div>`;
  const logos = () => `
    <div class="lockup">${window.LOGO_GLYPH.replace('<svg', '<svg style="width:44px;height:44px"')}LexiPDF</div>
    <div class="logo-row" style="margin-top:18px">
      <figure><img src="../brand/out/public/icons/icon-512.png" width="96" height="96" alt="">${L('应用图标', 'App icon')}</figure>
      <figure><img src="../brand/src/mark-dark.svg" width="96" height="96" alt="">${L('深色底', 'On dark')}</figure>
      <figure><img src="../brand/out/public/icons/icon-maskable-512.png" width="96" height="96" style="border-radius:50%" alt="">maskable</figure>
      <figure><img src="../brand/out/public/icons/favicon-32.png" width="32" height="32" alt="">32</figure>
      <figure><img src="../brand/out/public/icons/favicon-16.png" width="16" height="16" alt="">16</figure>
    </div>
    <p class="dont">${L('一页带折角的纸 + 右侧页边的陶土色标记，表达“读 + 注”。不使用星芒、放射线或任何近似其他品牌标志的造型；陶土色只出现在标记上。', 'A page with a folded corner and a clay mark in its right margin: reading plus annotating. No starbursts, rays or shapes that echo another brand’s mark; clay appears only on the mark.')}</p>`;

  /* ── Board layout ── */
  const SCREENS = [
    { id: 'found', kind: 'found' },
    { id: 'details', kind: 'details' },
    { id: 'welcome', title: ['欢迎页 · 有最近文档', 'Welcome · with recents'], tag: 'PR C', note: ['居中单栏 720px，衬线问候语按本地时间变化；输入区同时是拖放区与最近文档搜索框。悬停行显示移除按钮。', 'Single 720px column; the serif greeting follows local time. The input is both drop zone and recent-document search. Hovered rows reveal remove.'], render: () => welcome({ greet: 'morning' }) },
    { id: 'welcome-empty', title: ['欢迎页 · 无最近文档 + 拖入中', 'Welcome · empty, file dragged over'], tag: 'PR C', note: ['示例文档改为与最近文档同样的行样式。拖入时输入区抬起 3px、虚线陶土色边框（brainstorm B6）。', 'The sample is a normal row. While a file is dragged over, the input lifts 3px with a dashed clay border (brainstorm B6).'], render: () => welcome({ recents: false, drop: true, greet: 'evening' }) },
    { id: 'reader-open', title: ['阅读器 · 侧栏展开', 'Reader · sidebar expanded'], tag: 'PR D', note: ['顶栏 48px 无分隔线：文档名 · 页码缩放胶囊 · 检查器与「⋯」。标注工具移到底部浮动胶囊（待评审，备选为顶栏幽灵按钮）。右侧是边缘地图，阅读区顶部 2px 进度线。另示原位预览卡。', '48px top bar without a divider: title · page/zoom pill · inspector and “⋯”. Annotation tools move to a floating pill at the bottom (for review; the fallback is ghost buttons in the top bar). Margin map on the right, 2px progress line on top. Also shows a link-peek card.'], render: () => reader({ side: 'open', peek: true }) },
    { id: 'reader-rail', title: ['阅读器 · 图标栏 + 选区弹层', 'Reader · icon rail + selection popover'], tag: 'PR D · F', note: ['侧栏收起为 52px 图标栏。选区弹层为第 2 层样式：五个标注色点保持原色，操作改为幽灵按钮。', 'Collapsed sidebar is a 52px rail. The selection popover is level 2: the five annotation dots keep their colors, actions are ghost buttons.'], render: () => reader({ side: 'rail', popover: true }) },
    { id: 'menu', title: ['「⋯」菜单 · 提示 · 撤销提示', '“⋯” menu · tooltip · undo toast'], tag: 'PR D · F', note: ['顶栏移走的操作进入「⋯」菜单：分组标题、右对齐快捷键、开关项用对勾、不可用项写明原因；底部提示命令面板。工具提示带快捷键；撤销提示带 5 秒倒计时细线，悬停时暂停。', 'Actions removed from the top bar live in “⋯”: group labels, right-aligned shortcuts, a check for toggles, and disabled items that say why. The footer points to the palette. Tooltips carry the shortcut; the undo toast has a 5-second hairline that pauses on hover.'], render: () => reader({ side: 'open', menu: true, toastOn: true, tip: true }) },
    { id: 'palette', title: ['命令面板（Ctrl K）', 'Command palette (Ctrl K)'], tag: 'PR H', note: ['与欢迎页输入区同一形状。匹配字符用强调色加细下划线，不靠颜色单独区分；拼音首字母可匹配中文。最近使用的操作排在最前并标注。底部列出键盘操作。', 'Same shape as the welcome input. Matched characters get accent ink plus a thin underline, so the match never relies on color alone; pinyin initials match Chinese. Recently used actions lead and are labelled. Keyboard help sits in the footer.'], render: () => reader({ side: 'rail', pal: true, tools: false }) },
    { id: 'inspector', title: ['检查器 · 查词与 AI 回答', 'Inspector · lookup and AI answer'], tag: 'PR E', note: ['检查器离边缘 8px，像书桌上的一张卡片。回答以衬线 16/26 直接排版，无卡片边框；复制、固定、重试在悬停时出现。等待状态为三个缓慢呼吸的圆点。输入区底部为胶囊选项与圆形发送按钮。浮动工具条在检查器打开时依然居中于阅读区。', 'The inspector floats 8px from the edge like a card on the desk. Answers are set in 16/26 serif with no card border; copy, pin and retry appear on hover. Waiting is three slowly breathing dots. Chips and a round send button sit at the bottom of the input.'], render: () => reader({ side: 'rail', insp: true, tools: false }) },
    { id: 'settings', title: ['统一设置对话框', 'Unified settings dialog'], tag: 'PR F', note: ['原「翻译设置」「阅读氛围」「备份与同步」「快捷键」等入口合并为一个 880px 对话框，原入口直接打开对应分类。开关开启为陶土色，滑块轨道为细线。', 'Former separate dialogs become one 880px dialog; old entry points open the matching category. Switches turn clay when on; slider tracks are hairlines.'], render: () => reader({ side: 'rail', dialog: true, tools: false }) },
    { id: 'mobile', kind: 'mobile', title: ['移动端 375 × 812', 'Mobile 375 × 812'], tag: 'PR F', note: ['阅读时底部为距底边 12px 的浮动胶囊；查词打开 24px 圆角底部抽屉，带抓手。', 'While reading, a floating pill sits 12px above the bottom edge; lookups open a bottom drawer with 24px top corners and a grabber.'] },
  ];

  function frame(html, theme, w, h, label) {
    return `<div class="frame-wrap"><div class="label"><span class="dot" style="background:${theme === 'dark' ? '#1f1e1c' : theme === 'sepia' ? '#ece4d3' : '#f6f4ee'}"></span>${label}</div>
      <div class="frame-box" data-w="${w}" data-h="${h}"><div class="app-shell" data-design="next" data-theme="${theme}" style="--fw:${w}px;--fh:${h}px">${html}</div></div></div>`;
  }
  const themeName = (t) => ({ light: L('浅色 · 象牙', 'Light · ivory'), sepia: L('护眼纸', 'Sepia'), dark: L('深色 · 暖炭', 'Dark · warm charcoal') })[t];

  /* ?screen=<id>&theme=<light|sepia|dark>[&lang=en][&variant=drawer] renders one frame at native size (for screenshots and review links). */
  const params = new URLSearchParams(location.search);
  if (params.get('lang')) state.lang = params.get('lang');
  function renderSingle(id) {
    const s = SCREENS.find((x) => x.id === id);
    const theme = params.get('theme') || 'light';
    const mobileScreen = s?.kind === 'mobile';
    const html = !s ? `Unknown screen “${id}”` : mobileScreen ? mobile({ drawer: params.get('variant') === 'drawer' }) : s.render();
    document.querySelector('.board-head')?.remove();
    document.body.style.background = 'none';
    document.querySelector('main.board').outerHTML = `<div class="app-shell" data-design="next" data-theme="${theme}" style="--fw:${mobileScreen ? 375 : 1280}px;--fh:${mobileScreen ? 812 : 800}px">${html}</div>`;
  }
  if (params.get('screen')) {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    renderSingle(params.get('screen'));
    anchorPopovers();
    document.fonts?.ready.then(() => anchorPopovers());
    return;
  }

  function render() {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    const first = state.paper;
    const out = SCREENS.map((s) => {
      if (s.kind === 'found') {
        const block = (t) => `<div class="app-shell" data-design="next" data-theme="${t}">
            <h3 class="serif" style="font-size:var(--text-xl);margin-bottom:12px">${themeName(t)}</h3>${swatches()}
            <h3 class="serif" style="font-size:var(--text-xl);margin:22px 0 4px">${L('形状、层级与控件', 'Shape, elevation, controls')}</h3>${shapes()}</div>`;
        return `<section class="section" id="found"><header><h2>${L('基础：令牌', 'Foundations: tokens')}</h2><span class="tag">PR A · B</span></header>
          <p class="note">${L('所有色值来自 <b>tokens/tokens.next.css</b>，并由 <b>tools/contrast.mjs</b> 校验（221 组对比度全部通过，含高对比度模式）。色板下方的数值从运行时 CSS 读取。', 'Every value comes from <b>tokens/tokens.next.css</b> and is checked by <b>tools/contrast.mjs</b> (all 221 contrast pairs pass, including high-contrast mode). Values under each swatch are read from the live CSS.')}</p>
          <div class="found">${block(first)}${block('dark')}</div>
          <div class="found" style="margin-top:24px">
            <div class="app-shell" data-design="next" data-theme="light"><h3 class="serif" style="font-size:var(--text-xl);margin-bottom:4px">${L('原始色阶', 'Primitive ramps')}</h3>${ramps()}
              <h3 class="serif" style="font-size:var(--text-xl);margin:22px 0 4px">${L('字号阶梯', 'Type scale')}</h3>${typeScale()}</div>
            <div class="app-shell" data-design="next" data-theme="light"><h3 class="serif" style="font-size:var(--text-xl);margin-bottom:12px">${L('自有图标 · lucide 24 网格 · 1.75 描边', 'LexiPDF icons · lucide 24 grid · 1.75 stroke')}</h3>${iconSheet()}
              <h3 class="serif" style="font-size:var(--text-xl);margin:24px 0 12px">${L('应用标志', 'App mark')}</h3>${logos()}</div>
          </div></section>`;
      }
      if (s.kind === 'details') return window.P16Details.section({ L, I, ib, kb, theme: first });
      const head = `<header><h2>${L(...s.title)}</h2><span class="tag">${s.tag}</span></header><p class="note">${L(...s.note)}</p>`;
      if (s.kind === 'mobile') {
        return `<section class="section" id="${s.id}">${head}<div class="pair mobile">
          ${frame(mobile(), first, 375, 812, `${themeName(first)} · ${L('阅读', 'Reading')}`)}${frame(mobile({ drawer: true }), first, 375, 812, `${themeName(first)} · ${L('查词抽屉', 'Lookup drawer')}`)}
          ${frame(mobile(), 'dark', 375, 812, `${themeName('dark')} · ${L('阅读', 'Reading')}`)}${frame(mobile({ drawer: true }), 'dark', 375, 812, `${themeName('dark')} · ${L('查词抽屉', 'Lookup drawer')}`)}</div></section>`;
      }
      return `<section class="section" id="${s.id}">${head}<div class="pair">${frame(s.render(), first, 1280, 800, themeName(first))}${frame(s.render(), 'dark', 1280, 800, themeName('dark'))}</div></section>`;
    }).join('');
    document.querySelector('main.board').innerHTML = out;
    fit();
    anchorPopovers();
    fillValues();
    wireMorphs();
    window.P16Details.wire({ L });
    document.querySelectorAll('[data-set]').forEach((b) => b.setAttribute('aria-pressed', String(state[b.dataset.set] === b.dataset.val)));
  }

  /* Centre each selection popover 10px above the selected word, in unscaled layout coordinates. */
  function anchorPopovers(root = document) {
    root.querySelectorAll('.sel-pop').forEach((pop) => {
      const host = pop.parentElement, sel = host.querySelector('.sel');
      if (!sel) return;
      let x = 0, y = 0;
      for (let el = sel; el && el !== host; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
      pop.style.left = `${Math.max(8, x + sel.offsetWidth / 2 - pop.offsetWidth / 2)}px`;
      pop.style.top = `${y - pop.offsetHeight - 10}px`;
    });
  }

  function fit() {
    document.querySelectorAll('.frame-box').forEach((box) => {
      const w = +box.dataset.w, h = +box.dataset.h, s = box.clientWidth / w;
      box.style.height = `${h * s}px`;
      box.firstElementChild.style.transform = `scale(${s})`;
    });
  }
  function fillValues() {
    document.querySelectorAll('[data-var]').forEach((el) => {
      const scope = el.closest('.app-shell');
      el.textContent = getComputedStyle(scope).getPropertyValue(el.dataset.var).trim();
    });
    document.querySelectorAll('[data-type]').forEach((el) => {
      const cs = getComputedStyle(el.closest('.app-shell'));
      el.textContent = `${cs.getPropertyValue(el.dataset.type).trim()} / ${cs.getPropertyValue(el.dataset.type.replace('text', 'leading')).trim()}`;
    });
  }
  function wireMorphs() {
    document.querySelectorAll('[data-morph]').forEach((cell) => {
      cell.tabIndex = 0;
      cell.setAttribute('role', 'button');
      const cycle = () => {
        const svgs = [...cell.querySelectorAll('svg[data-s]')];
        const i = svgs.findIndex((s) => s.classList.contains('on'));
        svgs[i].classList.remove('on');
        const next = svgs[(i + 1) % svgs.length];
        next.classList.add('on');
        cell.querySelector('[data-label]').textContent = next.dataset.s;
      };
      cell.onclick = cycle;
      cell.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycle(); } };
    });
  }

  document.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => {
    state[b.dataset.set] = b.dataset.val;
    try { localStorage.setItem('p16-board', JSON.stringify(state)); } catch {}
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    render();
  }));
  new ResizeObserver(fit).observe(document.body);
  document.fonts?.ready.then(() => { fit(); anchorPopovers(); });
  render();
})();
