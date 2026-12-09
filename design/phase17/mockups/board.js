/* Phase 17 review board. Renders every frame from templates so the three themes and two languages stay in step. */
(async function board() {
  'use strict';

  // ── Icons: Phase 16 bundle (window.ICONS), a few lucide shapes it lacks, and the Phase 17 asset SVGs. ──
  const EXTRA = {
    'undo-2': '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    'redo-2': '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    'scan-text': '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/>',
    house: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    'grid-2x2': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    'corner-down-left': '<path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/>',
    'arrow-up-down': '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
    'columns-2': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18"/>',
  };
  const P17 = ['buffers', 'mini-page', 'mini-page-active', 'toolbar-customize', 'drag-grip', 'toolbar-add', 'resize-handle',
    'toggle-on', 'toggle-off'];
  const ILLUS = ['empty-outline', 'empty-bookmarks', 'empty-search', 'empty-notes', 'empty-buffers'];
  const RAW = {};
  await Promise.all([...P17.map((n) => [n, `../assets/icons/${n}.svg`]), ...ILLUS.map((n) => [n, `../assets/illustrations/${n}.svg`])]
    .map(async ([n, url]) => { RAW[n] = await (await fetch(url)).text(); }));
  const inner = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<!--[\s\S]*?-->/g, '');
  const ic = (name, size, cls = '') => {
    const body = (window.ICONS || {})[name] ?? EXTRA[name] ?? (RAW[name] && inner(RAW[name]));
    if (body == null) return `<b title="missing ${name}">?</b>`;
    return `<svg class="i ${cls}" viewBox="0 0 24 24" ${size ? `style="--is:${size}px"` : ''} aria-hidden="true">${body}</svg>`;
  };

  // ── Copy ──
  const L = {
    sub: ['层叠书桌 · 设计评审稿（第 2 版）', 'Layered desk · design review board (v2)'],
    navDepth: ['深度', 'Depth'], navToggle: ['开关', 'Toggles'], navBuffers: ['缓冲区', 'Buffers'], navScreens: ['画面', 'Screens'],
    navToolbar: ['工具条', 'Toolbar'], navDetails: ['细节', 'Details'], navAssets: ['资产', 'Assets'],
    s1: ['1 · 深度模型', '1 · Depth model'],
    s1n: ['<b>窗口是桌框，阅读区是嵌在桌框里的桌面，纸放在桌面上，工具浮在纸上。</b>光从上方略偏前：凸起的东西上沿亮、阴影向下；凹进的东西（井）上沿暗。越高的层阴影越宽越软。深色主题靠“每层亮一级 + 轮廓光”表达深度。',
      '<b>The window is the desk frame; the reading area is a desk surface set into it; paper sits on the desk; tools float above.</b> One light, from above and slightly in front: raised things have a light top edge and cast shadows down; recessed wells are dark along the top. Higher layers cast wider, softer shadows. In dark mode each layer is one step lighter and catches a faint rim light.'],
    rules: ['<li><b>L0 桌框</b>：顶部搁板、缓冲区标签、图标栏、侧栏——同一种材质与纸纹，彼此之间没有分隔线</li><li><b>L1 桌面</b>：阅读区与检查器；圆角卡片，顶边最亮</li><li><b>L2 纸张</b>：PDF 页面、当前标签、选中行、滑块、键帽</li><li><b>L3 浮层</b>：工具条、菜单、Toast，磨砂玻璃</li><li><b>L4 模态</b>：设置、命令面板、拖动中的工具</li><li><b>井</b>：页码胶囊、搜索框、分段轨道、开启的开关</li>',
      '<li><b>L0 Frame</b>: top shelf, buffer tabs, rail, sidebar. One material and one grain, with no dividers between them</li><li><b>L1 Desk</b>: reading area and inspector. Rounded cards, lightest along the top edge</li><li><b>L2 Sheet</b>: PDF pages, the active tab, selected rows, segment thumbs, keycaps</li><li><b>L3 Float</b>: toolbar pill, menus, toasts, in frosted glass</li><li><b>L4 Modal</b>: settings, command palette, tools being dragged</li><li><b>Wells</b>: page pill, search fields, segment tracks, pressed toggles</li>'],
    ladder: ['阴影阶梯', 'Elevation ladder'], well: ['井', 'Well'], desk: ['L1 桌面', 'L1 Desk'], sheet: ['L2 纸张', 'L2 Sheet'],
    page: ['PDF 页面', 'PDF page'], float: ['L3 浮层', 'L3 Float'], modal: ['L4 模态', 'L4 Modal'],
    light: ['浅色', 'Light'], sepia: ['护眼', 'Sepia'], dark: ['深色', 'Dark'],
    mats: ['材质', 'Materials'], mFrame: ['桌框 + 纸纹', 'Frame + grain'], mDesk: ['桌面 + 顶光 + 暗角', 'Desk + top light + vignette'],
    mGlass: ['磨砂玻璃', 'Frosted glass'], mAccent: ['陶土材质', 'Clay material'], mKey: ['键帽', 'Keycap'], mEngrave: ['刻线', 'Engraved rule'],
    mWell: ['井', 'Well'], mSheet: ['纸张', 'Sheet'],
    s2: ['2 · 开关状态：“按下去”', '2 · Toggle states: pressed in'],
    s2n: ['开关“开”就是被按进表面：陶土色的井 + 内阴影 + 底部 3 × 12px 陶土短横（非颜色线索，对底色 ≥ 3:1）。「⋯」菜单里开关类行用小拨动开关，单选类用对勾；悬停不再兼任“开”。',
      'A toggle that is on is pressed into the surface: a clay well with an inner shadow and a 3 × 12px clay bar at the bottom (a cue that is not color alone, ≥ 3:1 against its fill). In the ⋯ menu, toggles get a small switch and one-of-several choices get a checkmark. Hover no longer doubles as "on".'],
    off: ['关', 'Off'], hover: ['悬停', 'Hover'], down: ['按下', 'Pressing'], on: ['开', 'On'], onHover: ['开 + 悬停', 'On + hover'], disabled: ['禁用', 'Disabled'],
    focus: ['键盘焦点', 'Keyboard focus'], menuRows: ['菜单行', 'Menu rows'], palRows: ['命令面板', 'Palette rows'],
    lamp: ['阅读灯', 'Reading lamp'], ruler: ['阅读尺', 'Reading ruler'], autoscroll: ['自动滚动', 'Auto-scroll'], fitWidth: ['适配宽度', 'Fit width'],
    fitPage: ['适配页面', 'Fit page'], gloss: ['行内释义', 'Inline word gloss'], stateOn: ['已开', 'On'], stateOff: ['已关', 'Off'],
    s3: ['3 · 缓冲区：连体标签', '3 · Buffers: connected tabs'],
    s3n: ['<b>推荐 A：</b>当前标签与桌面是同一块材质（同色 <code>--desk-top</code>、底部内凹圆角流进桌面），像文件夹的索引标签——当前文档与阅读区是一个物体。非当前标签是桌框上的浅井，悬停时抬起成纸片。只开一个文档时也显示。B、C 是备选。',
      '<b>Recommended A:</b> the active tab is the same material as the desk (the same <code>--desk-top</code> color, concave feet flowing into the desk), like a folder\'s index tab, so the current document and the reading area read as one object. Inactive tabs are shallow wells in the frame that lift into sheets on hover. The bar shows even with one document. B and C are the alternatives.'],
    aOne: ['A · 只开一个文档', 'A · one document open'], aMany: ['A · 四个文档，悬停第三个', 'A · four documents, hovering the third'],
    aOverflow: ['A · 九个文档：溢出「全部 9 个」+ 缓冲区列表', 'A · nine documents: "All 9" overflow and the buffer list'],
    aDark: ['A · 深色', 'A · dark'], bTop: ['B · 并入顶栏', 'B · merged into the top bar'], cRail: ['C · 纸堆（竖排，图标栏顶部）', 'C · paper stack in the rail'],
    pick: ['推荐', 'Recommended'],
    s4: ['4 · 完整画面', '4 · Full screens'],
    s4n: ['1280 × 800。浅色：侧栏展开、检查器打开（检查器的分页也是连体标签）、选择工具与行内释义开启。护眼：收起为图标栏、「⋯」菜单打开（拨动开关 + 键帽）、可撤销 Toast。深色：命令面板的“打开的文档”分组与开关状态标签。',
      '1280 × 800. Light: sidebar open, inspector open (its panes use connected tabs too), Select and Inline gloss on. Sepia: collapsed to the rail, ⋯ menu open (switches and keycaps), an undo toast. Dark: the command palette with the new "Open documents" group and on/off tags.'],
    s5: ['5 · 工具条编辑模式', '5 · Toolbar edit mode'],
    s5n: ['右键工具条 →「自定义工具条…」。阅读区盖上淡遮罩，工具条升到 L4，上方展开工具托盘（L3 磨砂）。从托盘拖到工具条即添加（虚线井是落点），拖出即移除；已在工具条上的工具在托盘中显示为井。键盘：复选框、Alt + ←/→、Delete。',
      'Right-click the toolbar and choose "Customize toolbar…". The reading area dims, the toolbar rises to L4 and a tool tray (L3 glass) opens above it. Drag from the tray to add (the dashed well is the drop target); drag off the bar to remove. Tools already on the bar show as wells in the tray. Keyboard: checkboxes, Alt + ←/→, Delete.'],
    s6: ['6 · 细节', '6 · Details'], s6n: ['§4 细节清单的样张。编号与 Phase 17 文档一致。', 'Specimens for the details list in §4. Numbers match the Phase 17 document.'],
    s7: ['7 · 空状态插画与图标', '7 · Empty-state illustrations and icons'],
    s7n: ['插画用 <code>currentColor</code> 与 <code>--illus-*</code> 变量，随主题变色；图标与 Phase 16 同一规范（24 网格、1.75 线宽）。', 'Illustrations use <code>currentColor</code> and <code>--illus-*</code> variables, so they follow the theme. Icons follow the Phase 16 spec (24 grid, 1.75 stroke).'],
    eOutline: ['还没有目录', 'No outline yet'], eOutlineS: ['这份 PDF 没有书签，可以让 LexiPDF 从标题推断', 'This PDF has no bookmarks. LexiPDF can infer one from headings'], eOutlineB: ['生成目录', 'Build outline'],
    eBook: ['还没有书签', 'No bookmarks'], eBookS: ['按 B 收藏当前页', 'Press B to bookmark this page'], eBookB: ['收藏此页', 'Bookmark page'],
    eSearch: ['没有找到', 'No matches'], eSearchS: ['试试更短的词，或关闭“区分大小写”', 'Try a shorter word, or turn off Match case'], eSearchB: ['清除搜索', 'Clear search'],
    eNotes: ['还没有笔记', 'No notes yet'], eNotesS: ['选中文字后按 N 写下想法', 'Select text and press N to write a note'], eNotesB: ['新建便签', 'New note'],
    eBuf: ['没有打开的文档', 'No open documents'], eBufS: ['拖入 PDF，或从最近阅读中打开', 'Drop a PDF here, or open one from recent reading'], eBufB: ['打开 PDF', 'Open PDF'],
    docTitle: ['现代文档智能的架构', 'The Architecture of Modern Document Intelligence'],
    outline: ['目录', 'Outline'], pages: ['页面', 'Pages'], marks: ['书签', 'Marks'], search: ['搜索', 'Search'],
    contents: ['目录', 'Contents'],
    o1: ['文档是一个系统', 'A document is a system'], o2: ['版面与阅读顺序', 'Layout and reading order'], o3: ['表格与图', 'Tables and figures'],
    o4: ['引用与脚注', 'Citations and footnotes'], o5: ['结论', 'Conclusion'], o21: ['段落', 'Paragraphs'], o22: ['多栏', 'Columns'],
    lookup: ['查词', 'Lookup'], ask: ['提问', 'Ask'], notes: ['笔记', 'Notes'],
    word: ['inference', 'inference'], ipa: ['/ˈɪn.fər.əns/ · 名词', '/ˈɪn.fər.əns/ · noun'],
    def: ['推断；推理。根据已知的证据或前提得出结论的过程。文中指模型从版面线索推出阅读顺序。', 'A conclusion reached on the basis of evidence and reasoning. Here: the model works out reading order from layout cues.'],
    grammar: ['语法', 'Grammar'], explain: ['解释', 'Explain'], phrase: ['表达', 'Phrasing'],
    ctx: ['原文', 'In context'], ctxQ: ['“Reading order is an inference, not a property of the file.”', '“Reading order is an inference, not a property of the file.”'],
    undo: ['撤销', 'Undo'], redo: ['重做', 'Redo'], select: ['选择', 'Select'], area: ['区域', 'Area'], areaAI: ['区域 AI', 'Area AI'], note: ['便签', 'Note'],
    color: ['颜色', 'Color'], exportPdf: ['导出', 'Export'], bookmarkPage: ['书签此页', 'Bookmark'], find: ['查找', 'Find'], focusMode: ['专注', 'Focus'],
    twoPage: ['双页', 'Two-page'], palette: ['命令面板', 'Palette'], split: ['分屏', 'Split'], divider: ['分隔线', 'Divider'],
    trayTitle: ['自定义工具条', 'Customize toolbar'], catAnnot: ['标注', 'Annotate'], catRead: ['阅读', 'Read'], catTools: ['工具', 'Tools'],
    trayHint: ['拖到工具条上添加 · 拖出即移除', 'Drag onto the toolbar to add · drag off to remove'], reset: ['恢复默认', 'Restore default'], done: ['完成', 'Done'],
    jumpBack: ['跳回', 'Jump back'], showNav: ['显示导航', 'Show navigation'], openPdf: ['打开本地 PDF', 'Open local PDF'], settings: ['设置', 'Settings'],
    shortcuts: ['快捷键', 'Keyboard shortcuts'], switchBuf: ['切换缓冲区…', 'Switch buffer…'], focusEnter: ['进入专注模式', 'Enter focus mode'],
    toastUndo: ['已删除高亮', 'Highlight deleted'], undoBtn: ['撤销', 'Undo'],
    palQuery: ['ar', 'ar'], openDocs: ['打开的文档', 'Open documents'], actions: ['操作', 'Actions'], recents: ['最近文档', 'Recent'],
    current: ['当前', 'Current'], pageOf: ['第 {p} / {n} 页', 'Page {p} of {n}'], navigate: ['选择', 'Navigate'], run: ['打开', 'Open'], close: ['关闭', 'Close'],
    all: ['全部 {n} 个', 'All {n}'], filter: ['筛选打开的文档', 'Filter open documents'], inWindow: ['在另一个窗口中', 'In another window'],
    lede: ['机器如何读懂页面的实用指南', 'A field guide to how machines make sense of pages'],
    h1: ['文档是一个系统', 'A document is a system'],
    p1: ['文档并不只是页面上的文字之和。它是语言、版式与空间安排之间关系的系统。标题告诉你接下来会出现什么，页边批注提供另一层权威，表格把一页的规律压缩成一个模式。',
      'A document is more than the sum of its words. It is a system of relationships between language, typography and spatial arrangement. A heading tells you what follows. A marginal note offers a different level of authority. A table compresses a pattern that a paragraph would take a page to describe.'],
    p2: ['文档智能始于保留这些关系。系统抽取每一段文字却丢失阅读顺序，就只捕获了表面，丢掉了论证。理解的工作从页面本身开始。',
      'Document intelligence begins by preserving those relationships. If a system extracts every glyph but loses reading order, it has captured the surface and discarded the argument. The work of interpretation starts with the page itself.'],
    h2: ['阅读顺序是推断出来的', 'Reading order is inferred'],
    p3: ['多栏排版、浮动图和脚注让“下一句在哪里”变成一个需要推断的问题。', 'Columns, floating figures and footnotes turn "where does the next sentence go?" into a question that has to be inferred.'],
    d1: ['U1 刻线分隔', 'U1 Engraved rule'], d1s: ['一暗一亮两条细线', 'A dark line over a light one'],
    d2: ['U2 键帽', 'U2 Keycaps'], d2s: ['菜单、快捷键、命令面板', 'Menus, shortcuts, palette'],
    d3: ['U3 页码胶囊是井', 'U3 The page pill is a well'], d3s: ['页码框抬起成纸片', 'The page field lifts out as a sheet'],
    d4: ['U4 分段控件', 'U4 Segmented control'], d4s: ['井轨道 + 纸片滑块', 'Well track, sheet thumb'],
    d5: ['U5 页面接触影', 'U5 Page contact shadow'], d5s: ['左：Phase 16 · 右：Phase 17', 'Left: Phase 16 · right: Phase 17'],
    d6: ['U6 页码签', 'U6 Folio chip'], d6s: ['滚动与悬停时淡入', 'Fades in while scrolling or hovering'],
    d7: ['U7 侧栏选中行与目录引导线', 'U7 Selected row and tree guides'], d7s: ['纸片 + 陶土竖线', 'A sheet with a clay rail'],
    d8: ['U8 滚动阴影', 'U8 Scroll shade'], d8s: ['内容从标题下滚过时出现', 'Appears once content passes under a header'],
    d9: ['U9 滚动条', 'U9 Scrollbar'], d9s: ['井中的细胶囊，悬停变宽', 'A thin pill in a faint well, wider on hover'],
    d11: ['U11 Toast', 'U11 Toast'], d11s: ['磨砂卡片 + 撤销时间线', 'Glass card with an undo timeline'],
    d12: ['U12 焦点光晕', 'U12 Focus glow'], d12s: ['焦点环外一圈淡陶土光', 'A faint clay halo outside the ring'],
    d13: ['U13 强调按钮', 'U13 Accent button'], d13s: ['自上而下的陶土渐变 + 顶部亮边', 'Top-down clay gradient, light top edge'],
    d14: ['U14 角标', 'U14 Badge'], d14s: ['缓冲区数量', 'Open document count'],
    d15: ['U15 拖动幽灵', 'U15 Drag ghost'], d15s: ['抬到 L4、倾斜 2°，原位留下虚线井', 'Lifted to L4 and tilted 2°, leaving a dashed well'],
    d16: ['U16 调整宽度把手', 'U16 Resize handle'], d16s: ['面板边缘悬停时出现', 'Appears on panel edges on hover'],
    d17: ['U17 检查器头部', 'U17 Inspector header'], d17s: ['固定、磨砂、滚动阴影', 'Sticky, frosted, with a scroll shade'],
    d19: ['U19 迷你纸页', 'U19 Mini page'], d19s: ['当前文档的折角是陶土色', 'The current document has a clay corner'],
    d20: ['U20 最近阅读纸堆', 'U20 Recent paper stack'], d20s: ['文档越长纸越多（最多 3 张）', 'Longer documents stack more sheets (up to 3)'],
    d21: ['U21 弹层小尾巴', 'U21 Popover tail'], d21s: ['与卡片同材质同阴影', 'Same material and shadow as the card'],
    d22: ['U22 区段标签', 'U22 Section label'], d22s: ['小号、加字距、柔和色', 'Small, tracked, soft ink'],
    iconsT: ['新图标', 'New icons'],
    nBuffers: ['缓冲区', 'Buffers'], nMini: ['迷你纸页', 'Mini page'], nMiniA: ['当前纸页', 'Current page'], nCust: ['自定义工具条', 'Customize toolbar'],
    nGrip: ['握把', 'Drag grip'], nAdd: ['加入工具条', 'Add to toolbar'], nResize: ['调整宽度', 'Resize'], nOn: ['开关 · 开', 'Switch · on'], nOff: ['开关 · 关', 'Switch · off'],
    insp: ['检查器', 'Inspector'], more: ['更多', 'More'], theme: ['阅读主题', 'Reading theme'],
  };
  let lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh';
  const t = (k, vars = {}) => (L[k] ? L[k][lang === 'zh' ? 0 : 1] : k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');

  // ── Building blocks ──
  const docs = () => [
    { name: t('docTitle'), p: 38, cur: true, pages: [3, 12] },
    { name: 'Sparse Retrieval Notes.pdf', p: 64, pages: [21, 33] },
    { name: lang === 'zh' ? '城市热岛效应综述.pdf' : 'Urban Heat Islands — A Review.pdf', p: 12, pages: [4, 41], window: true },
    { name: 'Lecture 07 · Spectral Methods.pdf', p: 90, pages: [27, 30] },
    { name: lang === 'zh' ? '论文第三章草稿.pdf' : 'Thesis draft, chapter 3.pdf', p: 5, pages: [2, 58] },
    { name: 'Reading list 2026.pdf', p: 100, pages: [6, 6] },
    { name: 'Graph Neural Networks, a Primer.pdf', p: 44, pages: [19, 44] },
    { name: lang === 'zh' ? '组会纪要.pdf' : 'Group meeting minutes.pdf', p: 70, pages: [7, 10] },
    { name: 'Appendix B — Proofs.pdf', p: 22, pages: [5, 23] },
  ];
  const btn = (name, cls = '', label = '') => `<span class="m-btn ${cls}" title="${label}">${ic(name)}</span>`;
  const tab = (d, { active, hover } = {}) => `<span class="m-tab ${active ? 'is-active' : ''} ${hover ? 'is-hover' : ''}" ${d.window && !active ? 'data-window' : ''} style="--p:${d.p}%"
      title="${d.window ? t('inWindow') : ''}">${active ? '<i class="u"></i>' : ''}<span class="page-ic" style="display:contents">${ic(active ? 'mini-page-active' : 'mini-page', 13)}</span>
      <span>${d.name}</span>${ic('x', 12, 'x')}<span class="prog"><i></i></span></span>`;
  const tabs = (list, { hover = -1, overflow = 0 } = {}) => `<div class="m-tabs">
      ${list.map((d, i) => tab(d, { active: d.cur, hover: i === hover })).join('')}
      <div class="m-tabs-end">${overflow ? `<span class="m-more-tabs">${ic('buffers', 14)}${t('all', { n: overflow })}</span>` : ''}
        ${btn('plus')}${btn('house')}</div></div>`;
  const shelf = ({ title = true, sideOn = false, inspOn = false, center = true, startExtra = '' } = {}) => `<div class="m-shelf">
      <div class="m-shelf-start">${btn(sideOn ? 'morph-sidebar-toggle-open' : 'morph-sidebar-toggle-closed', sideOn ? 'is-on' : '', t('showNav'))}
        ${startExtra}${title ? `<span class="m-title">${t('docTitle')}</span>` : ''}</div>
      ${center ? `<div class="m-pill">${btn('chevron-left')}<span class="m-pagefield"><b>3</b>/ 12</span>${btn('bookmark')}<span class="m-engrave"></span>${btn('minus')}<span class="m-zoom">110%</span>${btn('plus')}${btn('chevron-right')}</div>` : '<div></div>'}
      <div class="m-shelf-end">${btn('morph-theme-light', '', t('theme'))}${btn('panel-right', inspOn ? 'is-on' : '', t('insp'))}${btn('ellipsis', '', t('more'))}</div></div>`;
  const sidebar = () => `<div class="m-side">
      <div class="m-seg"><span class="on">${t('outline')}</span><span>${t('pages')}</span><span>${t('marks')}</span><span>${t('search')}</span></div>
      <div class="m-label" lang="${lang}">${t('contents')}</div>
      <div class="m-tree">
        <div class="m-row on">${t('o1')}<small>1</small></div>
        <div class="m-row">${t('o2')}<small>3</small></div>
        <div class="m-row" data-depth="1">${t('o21')}<small>3</small></div>
        <div class="m-row hover" data-depth="1">${t('o22')}<small>4</small></div>
        <div class="m-row">${t('o3')}<small>6</small></div>
        <div class="m-row">${t('o4')}<small>9</small></div>
        <div class="m-row">${t('o5')}<small>11</small></div>
      </div></div>`;
  const rail = ({ sel = '', badge = 0 } = {}) => `<div class="m-rail">
      ${badge ? `<span class="badge-wrap">${btn('buffers', sel === 'buffers' ? 'is-sel' : '')}<span class="m-badge">${badge}</span></span>` : ''}
      ${btn('list', sel === 'outline' ? 'is-sel' : '')}${btn('grid-2x2')}${btn('bookmark')}${btn('search')}<span class="sp"></span>${btn('folder-open')}<span style="height:10px"></span></div>`;
  const page = (extra = '') => `<div class="m-page"><div class="kicker">LexiPDF / Reader edition</div><h3>${t('docTitle')}</h3>
      <div class="lede">${t('lede')}</div><div class="fig"></div><h4>${t('h1')}</h4><p>${t('p1').replace(/(spatial arrangement|空间安排)/, '<mark>$1</mark>')}</p>
      <p>${t('p2')}</p><h4>${t('h2')}</h4><p>${t('p3')}</p>${extra}<span class="m-folio">3</span></div>`;
  const toolpill = ({ editing = false, gloss = true } = {}) => `<div class="m-toolpill m-float ${editing ? 'editing' : ''}">
      ${editing ? ic('drag-grip', 12, 'm-grip') : ''}
      ${btn('undo-2', '', t('undo'))}${btn('redo-2', 'is-off-disabled', t('redo'))}<span class="m-engrave"></span>
      ${btn('mouse-pointer-2', 'is-on', t('select'))}${btn('square-dashed', '', t('area'))}${btn('scan-text', '', t('areaAI'))}${btn('sticky-note', '', t('note'))}
      <span class="m-btn"><span class="m-dot"></span></span><span class="m-engrave"></span>
      ${btn('lexi-inline-gloss', gloss ? 'is-on' : '', t('gloss'))}${editing ? '<span class="slot"></span>' : ''}${btn('download', '', t('exportPdf'))}</div>`;
  const inspector = () => `<div class="m-insp-tabs">${[['lookup', true], ['ask'], ['notes']].map(([k, a]) => `<span class="m-tab ${a ? 'is-active' : ''}" style="min-width:0;--p:0">${a ? '<i class="u"></i>' : ''}<span>${t(k)}</span></span>`).join('')}</div>
      <div class="m-insp"><div class="m-field">${ic('search', 15)}<b>inference</b></div><span class="m-shade" style="top:62px;opacity:.0"></span>
      <div><div class="m-word">${t('word')}</div><div class="m-ipa">${t('ipa')}</div></div>
      <div class="m-chips"><span class="m-chip on">${t('explain')}</span><span class="m-chip">${t('grammar')}</span><span class="m-chip">${t('phrase')}</span></div>
      <div class="m-answer">${t('def')}</div>
      <div class="m-card"><small>${t('ctx')}</small><span style="font:italic 14px/21px var(--serif)">${t('ctxQ')}</span></div></div>`;
  const win = ({ theme = 'light', w = 1280, h = 800, left = 260, right = 0, body = '', tabsMode = 'tabs', extra = '' } = {}) =>
    `<div class="app-shell" data-theme="${theme}" data-depth="next" lang="${lang === 'zh' ? 'zh-CN' : 'en'}" data-w="${w}" data-h="${h}">
      <div class="m-win" style="--w:${w}px;--h:${h}px;--left:${left}px;--right:${right}px" data-tabs="${tabsMode}" ${right ? 'data-right' : ''}>${body}${extra}</div></div>`;
  const deskWith = (inner, more = '') => `<div class="m-desk"><div class="m-desk-inner">${inner}</div>${more}</div>`;
  const box = (caption, html, pick = false) => `<div><div class="cap"><b>${caption}</b>${pick ? `<span class="pick">${t('pick')}</span>` : ''}</div><div class="scale-box">${html}</div></div>`;

  // ── Sections ──
  const themes = ['light', 'sepia', 'dark'];
  const section = (id, title, note, body) => `<section class="section" id="${id}"><header><h2>${title}</h2></header>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;

  const depthSection = () => section('depth', t('s1'), t('s1n'), `
    <div class="two"><img class="diagram" src="../assets/layers-diagram.svg" alt=""><ul style="font-size:14px;line-height:24px;color:#5c5852;padding-left:18px">${t('rules')}</ul></div>
    <h3 style="font:500 18px/24px var(--serif, Georgia);margin:28px 0 12px">${t('ladder')}</h3>
    <div class="grid">${themes.map((th) => `<div><div class="cap"><b>${t(th)}</b></div><div class="app-shell" data-theme="${th}" data-depth="next"><div class="spec"><div class="desk-swatch"><div class="ladder">
      ${[['well', 'well'], ['e1', 'desk'], ['e2', 'sheet'], ['ep', 'page'], ['e3', 'float'], ['e4', 'modal']].map(([c, k]) => `<div class="lv"><div class="box ${c}"></div><b>${t(k)}</b></div>`).join('')}
    </div></div></div></div></div>`).join('')}</div>
    <h3 style="font:500 18px/24px var(--serif, Georgia);margin:28px 0 12px">${t('mats')}</h3>
    <div class="grid" style="--cols:2">${['light', 'dark'].map((th) => `<div class="app-shell" data-theme="${th}" data-depth="next"><div class="spec"><div class="mat">
      <div class="sw" style="background:var(--frame-grain),var(--frame);background-size:180px;box-shadow:inset 0 0 0 1px var(--line)"><b>L0</b>${t('mFrame')}</div>
      <div class="sw" style="background:var(--desk-vignette),var(--desk-light),var(--desk);box-shadow:var(--elev-1),var(--desk-inner)"><b>L1</b>${t('mDesk')}</div>
      <div class="sw" style="background:var(--sheet);box-shadow:var(--elev-2),var(--edge-light)"><b>L2</b>${t('mSheet')}</div>
      <div class="sw glass-bg" style="padding:0;overflow:hidden"><div style="position:absolute;inset:14px 14px 14px 30%;border-radius:10px;background:var(--float);backdrop-filter:var(--glass-filter);box-shadow:var(--elev-3),var(--edge-light);display:flex;align-items:flex-end;padding:8px;font-size:11px;color:var(--muted)"><b style="color:var(--ink);margin-right:6px">L3</b>${t('mGlass')}</div></div>
      <div class="sw" style="background:var(--well-on-desk);box-shadow:var(--well-shadow)"><b>L-1</b>${t('mWell')}</div>
      <div class="sw" style="background:var(--desk);box-shadow:inset 0 0 0 1px var(--line);align-items:center;justify-content:center;gap:10px"><span class="m-button primary">${t('openPdf')}</span></div>
      <div class="sw" style="background:var(--desk);box-shadow:inset 0 0 0 1px var(--line);align-items:center;justify-content:center;gap:6px"><span class="m-kbd">Ctrl</span><span class="m-kbd">Shift</span><span class="m-kbd">L</span></div>
      <div class="sw" style="background:var(--frame);box-shadow:inset 0 0 0 1px var(--line);flex-direction:column;justify-content:center;align-items:stretch;gap:10px"><span class="m-engrave" style="width:100%;height:1px;margin:0;box-shadow:0 1px 0 var(--engrave-light)"></span><span style="text-align:center">${t('mEngrave')}</span></div>
    </div></div></div>`).join('')}</div>`);

  const toggleSection = () => section('toggles', t('s2'), t('s2n'), `<div class="grid">${themes.map((th) => `<div><div class="cap"><b>${t(th)}</b></div>
    <div class="app-shell" data-theme="${th}" data-depth="next"><div class="spec" style="display:grid;gap:16px">
      <div class="desk-swatch"><div class="states">
        ${['off', 'hover', 'down', 'on', 'onHover', 'disabled'].map((k) => `<span class="h">${t(k)}</span>`).join('')}
        ${btn('lexi-reading-lamp')}${btn('lexi-reading-lamp', 'is-hover')}${btn('lexi-reading-lamp', 'is-down')}${btn('lexi-reading-lamp', 'is-on')}${btn('lexi-reading-lamp', 'is-on is-hover')}${btn('lexi-reading-lamp', 'is-off-disabled')}
        ${btn('panel-right')}${btn('panel-right', 'is-hover')}${btn('panel-right', 'is-down')}${btn('panel-right', 'is-on')}${btn('panel-right', 'is-on is-hover')}${btn('panel-right', 'is-off-disabled')}
      </div>
      <div style="display:flex;align-items:center;gap:14px;margin-top:16px;font-size:11px;color:var(--muted)">${btn('lexi-reading-ruler', 'is-on is-focus')}<span>${t('focus')}</span></div></div>
      <div class="m-menu m-float" style="position:relative;width:auto"><div class="grp">
        <div class="m-mrow">${ic('lexi-reading-lamp')}${t('lamp')}<span class="end"><span class="m-kbd">L</span><span class="m-switch on"></span></span></div>
        <div class="m-mrow hover">${ic('lexi-reading-ruler')}${t('ruler')}<span class="end"><span class="m-kbd">⇧</span><span class="m-kbd">L</span><span class="m-switch"></span></span></div>
        <div class="m-mrow">${ic('lexi-auto-scroll')}${t('autoscroll')}<span class="end"><span class="m-kbd">⇧</span><span class="m-kbd">A</span><span class="m-switch"></span></span></div></div>
        <div class="grp"><div class="m-mrow">${ic('arrow-up-down')}${t('fitWidth')}<span class="end"><span class="m-kbd">W</span>${ic('check', 15, 'chk')}</span></div>
        <div class="m-mrow">${ic('square-dashed')}${t('fitPage')}<span class="end"><span class="m-kbd">F</span><span style="width:15px"></span></span></div></div></div>
      <div class="m-palette" style="position:relative;width:auto"><div class="res" style="padding:6px">
        <div class="m-prow sel">${ic('lexi-reading-lamp')}${t('lamp')}<span class="end"><span class="m-state on">${t('stateOn')}</span><span class="m-kbd">L</span></span></div>
        <div class="m-prow">${ic('lexi-inline-gloss')}${t('gloss')}<span class="end"><span class="m-state">${t('stateOff')}</span><span class="m-kbd">G</span></span></div></div></div>
    </div></div></div>`).join('')}</div>`);

  const bufferSection = () => {
    const d = docs();
    const four = d.slice(0, 4);
    const crop = (theme, list, opts = {}) => win({ theme, h: opts.h ?? 210, left: opts.left ?? 52,
      body: shelf() + tabs(list, opts) + (opts.left === 260 ? sidebar() : rail({ badge: list.length > 1 ? list.length : 0 })) + deskWith(page()), extra: opts.extra ?? '' });
    const list = `<div class="m-blist m-float" style="right:46px;top:84px"><div class="filter">${ic('search', 14)}${t('filter')}</div>
      ${d.slice(0, 6).map((x, i) => `<div class="m-brow ${x.cur ? 'cur' : ''} ${i === 2 ? 'sel' : ''}"><span class="thumb"><i></i><i></i><i></i></span>
        <span><b>${x.name}</b><small>${t('pageOf', { p: x.pages[0], n: x.pages[1] })}${x.window ? ' · ' + t('inWindow') : ''}</small><div class="bar" style="--p:${x.p}%"><i></i></div></span>${ic('x', 13)}</div>`).join('')}</div>`;
    const bShelf = `<div class="m-shelf" style="grid-template-columns:auto 1fr auto auto">
        <div class="m-shelf-start">${btn('morph-sidebar-toggle-closed')}</div>
        <div style="display:flex;gap:4px;align-items:center;min-width:0;overflow:hidden">${four.map((x) => `<span class="m-tab ${x.cur ? 'is-hover' : ''}" style="margin:0;${x.cur ? 'font-weight:560' : ''}">${ic(x.cur ? 'mini-page-active' : 'mini-page', 13)}<span>${x.name}</span></span>`).join('')}</div>
        <div class="m-pill">${btn('chevron-left')}<span class="m-pagefield"><b>3</b>/ 12</span><span class="m-engrave"></span><span class="m-zoom">110%</span>${btn('chevron-right')}</div>
        <div class="m-shelf-end">${btn('panel-right')}${btn('ellipsis')}</div></div>`;
    const cRail = `<div class="m-rail" style="gap:8px">${four.map((x) => `<span class="m-btn ${x.cur ? 'is-sel' : ''}" style="width:34px;height:40px">${ic(x.cur ? 'mini-page-active' : 'mini-page', 20)}</span>`).join('')}
        ${btn('plus')}<span class="sp"></span>${btn('list')}${btn('search')}<span style="height:10px"></span></div>
      <div class="m-blist m-float" style="left:60px;top:52px;width:280px">${four.map((x, i) => `<div class="m-brow ${x.cur ? 'cur' : ''} ${i === 1 ? 'sel' : ''}"><span class="thumb"><i></i><i></i><i></i></span><span><b>${x.name}</b><small>${t('pageOf', { p: x.pages[0], n: x.pages[1] })}</small></span><span></span></div>`).join('')}</div>`;
    return section('buffers', t('s3'), t('s3n'), `<div class="grid" style="--cols:1;gap:28px">
      ${box(t('aMany'), crop('light', four, { hover: 2 }), true)}
      <div class="grid" style="--cols:2">${box(t('aOne'), crop('light', d.slice(0, 1)))}${box(t('aDark'), crop('dark', four, { hover: 1 }))}</div>
      ${box(t('aOverflow'), crop('sepia', d.slice(0, 5), { h: 470, left: 260, overflow: 9, extra: list }))}
      <div class="grid" style="--cols:2">
        ${box(t('bTop'), win({ theme: 'light', h: 210, left: 52, tabsMode: 'none', body: bShelf + rail() + deskWith(page()) }))}
        ${box(t('cRail'), win({ theme: 'light', h: 330, left: 56, tabsMode: 'none', body: shelf() + cRail + deskWith(page()) }))}</div></div>`);
  };

  const screensSection = () => {
    const d = docs();
    const moreMenu = `<div class="m-menu m-float" style="right:12px;top:46px"><div class="grp">
        <div class="m-mrow">${ic('arrow-left')}${t('jumpBack')}<span class="end"><span class="m-kbd">Alt</span><span class="m-kbd">←</span></span></div>
        <div class="m-mrow">${ic('buffers')}${t('switchBuf')}<span class="end"><span class="m-badge">4</span></span></div></div>
        <div class="grp"><div class="m-mrow">${ic('arrow-up-down')}${t('fitWidth')}<span class="end"><span class="m-kbd">W</span>${ic('check', 15, 'chk')}</span></div>
        <div class="m-mrow">${ic('columns-2')}${t('twoPage')}<span class="end"><span style="width:15px"></span></span></div></div>
        <div class="grp"><div class="m-mrow">${ic('lexi-reading-lamp')}${t('lamp')}<span class="end"><span class="m-kbd">L</span><span class="m-switch"></span></span></div>
        <div class="m-mrow hover">${ic('lexi-reading-ruler')}${t('ruler')}<span class="end"><span class="m-kbd">⇧</span><span class="m-kbd">L</span><span class="m-switch on"></span></span></div>
        <div class="m-mrow">${ic('lexi-auto-scroll')}${t('autoscroll')}<span class="end"><span class="m-kbd">⇧</span><span class="m-kbd">A</span><span class="m-switch"></span></span></div>
        <div class="m-mrow">${ic('lexi-inline-gloss')}${t('gloss')}<span class="end"><span class="m-kbd">G</span><span class="m-switch on"></span></span></div>
        <div class="m-mrow">${ic('lexi-focus-mode')}${t('focusEnter')}<span class="end"><span class="m-kbd">⇧</span><span class="m-kbd">F</span></span></div></div>
        <div class="grp"><div class="m-mrow">${ic('settings')}${t('settings')}<span class="end"><span class="m-kbd">Ctrl</span><span class="m-kbd">,</span></span></div>
        <div class="m-mrow">${ic('keyboard')}${t('shortcuts')}<span class="end"><span class="m-kbd">?</span></span></div></div></div>`;
    const toast = `<div class="m-toast m-float" style="left:50%;bottom:76px;translate:-50% 0"><span class="ic">${ic('check')}</span>${t('toastUndo')}<span class="undo">${t('undoBtn')}</span><i class="t"></i></div>`;
    const palette = `<div class="m-scrim"></div><div class="m-palette" style="left:50%;top:112px;translate:-50% 0">
        <div class="in">${ic('search', 18)}<span>${t('palQuery')}</span><span class="caret"></span></div><div class="res">
        <div class="ph" lang="${lang}">${t('openDocs')}</div>
        ${d.slice(0, 3).map((x, i) => `<div class="m-prow ${i === 0 ? 'sel' : ''}">${ic(x.cur ? 'mini-page-active' : 'mini-page')}<span>${x.name.replace(/(Ar|ar)/, '<mark style="background:none;color:var(--match-ink);font-weight:560;text-decoration:underline">$1</mark>')}</span><span class="meta">${t('pageOf', { p: x.pages[0], n: x.pages[1] })}</span><span class="end">${x.cur ? `<span class="m-state on">${t('current')}</span>` : ''}</span></div>`).join('')}
        <div class="ph" lang="${lang}">${t('actions')}</div>
        <div class="m-prow">${ic('lexi-reading-ruler')}${t('ruler')}<span class="end"><span class="m-state on">${t('stateOn')}</span><span class="m-kbd">⇧</span><span class="m-kbd">L</span></span></div>
        <div class="m-prow">${ic('lexi-auto-scroll')}${t('autoscroll')}<span class="end"><span class="m-state">${t('stateOff')}</span><span class="m-kbd">⇧</span><span class="m-kbd">A</span></span></div>
        </div><div class="foot"><span>${ic('arrow-up-down', 13)}${t('navigate')}</span><span>${ic('corner-down-left', 13)}${t('run')}</span><span><span class="m-kbd">Esc</span>${t('close')}</span></div></div>`;
    return section('screens', t('s4'), t('s4n'), `<div class="grid" style="--cols:1;gap:32px">
      ${box(t('light'), win({ theme: 'light', left: 260, right: 340, body: shelf({ sideOn: true, inspOn: true }) + tabs(d.slice(0, 4)) + sidebar() + deskWith(page(), toolpill()) + inspector() }))}
      ${box(t('sepia'), win({ theme: 'sepia', left: 52, body: shelf() + tabs(d.slice(0, 4), { hover: 1 }) + rail({ badge: 4 }) + deskWith(page(), toolpill() + toast), extra: moreMenu }))}
      ${box(t('dark'), win({ theme: 'dark', left: 52, body: shelf() + tabs(d.slice(0, 4)) + rail({ badge: 4 }) + deskWith(page(), toolpill()), extra: palette }))}
    </div>`);
  };

  const toolbarSection = () => {
    const cell = (i, k, inBar = false) => `<span class="m-cell ${inBar ? 'in-bar' : ''}">${ic(i)}${t(k)}</span>`;
    const tray = `<div class="m-tray m-float"><h5>${ic('toolbar-customize', 18)}${t('trayTitle')}</h5>
      <div class="cat" lang="${lang}">${t('catAnnot')}</div><div class="cells">${cell('mouse-pointer-2', 'select', true)}${cell('square-dashed', 'area', true)}${cell('scan-text', 'areaAI', true)}${cell('sticky-note', 'note', true)}${cell('download', 'exportPdf', true)}${cell('undo-2', 'undo', true)}</div>
      <div class="cat" lang="${lang}">${t('catRead')}</div><div class="cells">${cell('lexi-reading-lamp', 'lamp')}${cell('lexi-reading-ruler', 'ruler')}${cell('lexi-auto-scroll', 'autoscroll')}${cell('lexi-inline-gloss', 'gloss', true)}${cell('lexi-focus-mode', 'focusMode')}${cell('bookmark', 'bookmarkPage')}</div>
      <div class="cat" lang="${lang}">${t('catTools')}</div><div class="cells">${cell('command', 'palette')}${cell('search', 'find')}${cell('buffers', 'nBuffers')}${cell('columns-2', 'split')}${cell('lexi-fit-column', 'fitWidth')}${cell('minus', 'divider')}</div>
      <div class="foot"><span>${t('trayHint')}</span><span class="btns"><span class="m-button">${t('reset')}</span><span class="m-button primary">${t('done')}</span></span></div></div>`;
    const ghost = `<div class="m-ghost" style="left:calc(50% + 118px);bottom:40px">${ic('lexi-reading-lamp')}${t('lamp')}</div>`;
    return section('toolbar', t('s5'), t('s5n'), box(t('light'), win({ theme: 'light', left: 52, body: shelf() + tabs(docs().slice(0, 3)) + rail({ badge: 3 })
      + deskWith(page(), `<div class="m-dim"></div>${tray}${toolpill({ editing: true })}${ghost}`) })));
  };

  const detailsSection = () => {
    const d = (k, stage, frame = false) => `<div class="detail"><div class="stage ${frame ? 'frame' : ''}">${stage}</div><div class="k">${t(k)}<small>${t(k + 's')}</small></div></div>`;
    const group = (th) => `<div class="app-shell" data-theme="${th}" data-depth="next" lang="${lang === 'zh' ? 'zh-CN' : 'en'}"><div class="details">
      ${d('d1', `<div style="width:80%;display:grid;gap:12px;color:var(--muted);font-size:12px"><span>${t('outline')}</span><span class="m-engrave" style="width:100%;height:1px;margin:0;box-shadow:0 1px 0 var(--engrave-light)"></span><span>${t('marks')}</span></div>`, true)}
      ${d('d2', `<div style="display:flex;gap:6px;align-items:center;color:var(--muted);font-size:12px"><span class="m-kbd">Ctrl</span>+<span class="m-kbd">K</span><span style="width:10px"></span><span class="m-kbd">⇧</span><span class="m-kbd">F</span></div>`)}
      ${d('d3', `<div class="m-pill">${btn('chevron-left')}<span class="m-pagefield"><b>128</b>/ 412</span><span class="m-engrave"></span><span class="m-zoom">110%</span>${btn('chevron-right')}</div>`, true)}
      ${d('d4', `<div class="m-seg" style="width:240px"><span>${t('outline')}</span><span class="on">${t('pages')}</span><span>${t('marks')}</span><span>${t('search')}</span></div>`, true)}
      ${d('d5', `<div style="display:flex;gap:28px"><div style="width:70px;height:92px;background:var(--paper);box-shadow:var(--page-shadow)"></div><div style="width:70px;height:92px;background:var(--paper);box-shadow:var(--elev-page)"></div></div>`)}
      ${d('d6', `<div style="position:relative;width:110px;height:100px;background:var(--paper);box-shadow:var(--elev-page)"><span class="m-folio" style="right:-34px;bottom:8px">37</span></div>`)}
      ${d('d7', `<div class="m-tree" style="width:90%"><div class="m-row on">${t('o2')}<small>3</small></div><div class="m-row" data-depth="1">${t('o21')}<small>3</small></div><div class="m-row" data-depth="1">${t('o22')}<small>4</small></div></div>`, true)}
      ${d('d8', `<div style="position:relative;width:90%;height:110px;overflow:hidden;border-radius:12px;background:var(--desk);box-shadow:var(--elev-1)"><div style="height:34px;display:flex;align-items:center;padding:0 12px;font-weight:560;font-size:12px">${t('lookup')}</div><span class="m-shade" style="top:34px"></span><div style="padding:6px 12px;display:grid;gap:8px">${'<i style="display:block;height:6px;border-radius:3px;background:var(--line)"></i>'.repeat(5)}</div></div>`)}
      ${d('d9', `<div style="display:flex;gap:18px;align-items:center;height:100px"><span style="width:6px;height:96px;border-radius:3px;background:var(--well-on-desk);box-shadow:var(--well-shadow);position:relative"><i style="position:absolute;left:1px;right:1px;top:20px;height:30px;border-radius:2px;background:var(--strong-line)"></i></span><span style="width:10px;height:96px;border-radius:5px;background:var(--well-on-desk);box-shadow:var(--well-shadow);position:relative"><i style="position:absolute;left:2px;right:2px;top:20px;height:30px;border-radius:3px;background:var(--muted);opacity:.6"></i></span></div>`)}
      ${d('d11', `<div class="m-toast m-float" style="position:relative;width:260px"><span class="ic">${ic('check')}</span>${t('toastUndo')}<span class="undo">${t('undoBtn')}</span><i class="t"></i></div>`)}
      ${d('d12', `<div style="display:flex;gap:18px">${btn('lexi-reading-lamp', 'is-focus')}<span class="m-button is-focus" style="box-shadow:var(--elev-2),0 0 0 2px var(--desk),0 0 0 4px var(--focus-ring),var(--accent-glow)">${t('openPdf')}</span></div>`)}
      ${d('d13', `<span class="m-button primary" style="height:36px;padding:0 18px">${ic('folder-open')}&nbsp;&nbsp;${t('openPdf')}</span>`)}
      ${d('d14', `<span class="badge-wrap" style="position:relative">${btn('buffers')}<span class="m-badge" style="position:absolute;right:-4px;top:-4px">4</span></span>`, true)}
      ${d('d15', `<div style="display:flex;gap:26px;align-items:center"><span class="slot" style="display:block;width:34px;height:34px;border-radius:10px;border:1.5px dashed var(--strong-line);background:var(--well-on-desk)"></span><span class="m-ghost" style="position:relative">${ic('lexi-reading-lamp')}${t('lamp')}</span></div>`)}
      ${d('d16', `<div style="display:flex;height:100px;width:80%"><div style="flex:1;background:var(--frame);border-radius:10px 0 0 10px"></div><div style="width:12px;display:grid;place-items:center;color:var(--quiet)">${ic('resize-handle', 14)}</div><div style="flex:2;border-radius:12px;background:var(--desk);box-shadow:var(--elev-1),var(--desk-inner)"></div></div>`, true)}
      ${d('d17', `<div style="position:relative;width:90%;height:110px;overflow:hidden;border-radius:12px;background:var(--desk);box-shadow:var(--elev-1)"><div style="position:absolute;inset:0;padding:40px 12px 0;display:grid;gap:8px">${'<i style="display:block;height:6px;border-radius:3px;background:var(--accent-fill)"></i>'.repeat(6)}</div><div class="m-float" style="position:absolute;left:0;right:0;top:0;height:36px;display:flex;align-items:center;gap:6px;padding:0 10px;border-radius:0;box-shadow:none"><span class="m-chip on">${t('lookup')}</span><span class="m-chip" style="box-shadow:none;background:none">${t('ask')}</span></div><span class="m-shade" style="top:36px"></span></div>`)}
      ${d('d19', `<div style="display:flex;gap:18px;color:var(--muted);--icon-accent:var(--accent)">${ic('mini-page', 24)}${ic('mini-page-active', 24)}</div>`)}
      ${d('d20', `<span class="m-brow" style="padding:0"><span class="thumb" style="width:40px;height:52px"><i></i><i></i><i></i></span></span>`)}
      ${d('d21', `<div style="position:relative;padding:8px 12px;border-radius:10px;font-size:12px" class="m-float">${t('lookup')} · ${t('ask')} · ${t('note')}<i style="position:absolute;left:50%;bottom:-6px;width:12px;height:12px;translate:-50% 0;rotate:45deg;background:var(--float-solid);box-shadow:2px 2px 2px -1px rgb(0 0 0 / .08);border-radius:0 0 3px 0"></i></div>`)}
      ${d('d22', `<div style="width:80%"><div class="m-label" lang="${lang}">${t('contents')}</div><div class="m-row">${t('o1')}</div></div>`, true)}
    </div></div>`;
    return section('details', t('s6'), t('s6n'), `<div class="grid" style="--cols:1;gap:28px">${['light', 'dark'].map((th) => `<div><div class="cap"><b>${t(th)}</b></div>${group(th)}</div>`).join('')}</div>`);
  };

  const assetsSection = () => {
    const e = [['empty-outline', 'eOutline'], ['empty-bookmarks', 'eBook'], ['empty-search', 'eSearch'], ['empty-notes', 'eNotes'], ['empty-buffers', 'eBuf']];
    const icons = [['buffers', 'nBuffers'], ['mini-page', 'nMini'], ['mini-page-active', 'nMiniA'], ['toolbar-customize', 'nCust'], ['drag-grip', 'nGrip'],
      ['toolbar-add', 'nAdd'], ['resize-handle', 'nResize']];
    return section('assets', t('s7'), t('s7n'), `<div class="grid" style="--cols:1;gap:20px">${themes.map((th) => `<div><div class="cap"><b>${t(th)}</b></div>
      <div class="app-shell" data-theme="${th}" data-depth="next"><div class="spec"><div class="illus">${e.map(([f, k]) => `<div class="stage">${inner(RAW[f]) ? RAW[f].replace(/<title>[^<]*<\/title>/, '') : ''}<b>${t(k)}</b><small>${t(k + 'S')}</small><span class="m-button">${t(k + 'B')}</span></div>`).join('')}</div></div></div></div>`).join('')}
      <div><div class="cap"><b>${t('iconsT')}</b></div><div class="app-shell" data-theme="light" data-depth="next"><div class="spec"><div class="icons">
        ${icons.map(([n, k]) => `<figure>${ic(n, 28)}<figcaption>${t(k)}</figcaption></figure>`).join('')}
        <figure><span class="m-switch on" style="margin:6px 0"></span><figcaption>${t('nOn')}</figcaption></figure>
        <figure><span class="m-switch" style="margin:6px 0"></span><figcaption>${t('nOff')}</figcaption></figure>
      </div></div></div></div></div>`);
  };

  // ── Render and fit ──
  const main = document.querySelector('main.board');
  function render() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    document.querySelector('.board-head nav').innerHTML = [['depth', 'navDepth'], ['toggles', 'navToggle'], ['buffers', 'navBuffers'], ['screens', 'navScreens'],
      ['toolbar', 'navToolbar'], ['details', 'navDetails'], ['assets', 'navAssets']].map(([id, k]) => `<a href="#${id}">${t(k)}</a>`).join('');
    document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    main.innerHTML = depthSection() + toggleSection() + bufferSection() + screensSection() + toolbarSection() + detailsSection() + assetsSection();
    if (solo != null) isolate();
    fit();
  }
  // ?frame=N shows the Nth window frame alone (0-based, in page order) at ?scale=S (default 1), for close inspection.
  const params = new URLSearchParams(location.search);
  const solo = params.has('frame') ? Number(params.get('frame')) : null;
  const soloScale = Number(params.get('scale') || 1);
  function isolate() {
    const boxes = [...document.querySelectorAll('.scale-box')];
    const pick = boxes[solo];
    if (!pick) return;
    const caption = pick.previousElementSibling?.outerHTML ?? '';
    main.innerHTML = `${caption}<div class="scale-box solo"></div>`;
    const holder = main.querySelector('.solo');
    const shell = pick.firstElementChild;
    holder.append(shell);
    holder.style.width = `${Number(shell.dataset.w) * soloScale}px`;
    holder.style.height = `${Number(shell.dataset.h) * soloScale}px`;
    shell.style.transform = `scale(${soloScale})`;
  }
  function fit() {
    if (solo != null) return;
    document.querySelectorAll('.scale-box').forEach((boxEl) => {
      const shell = boxEl.firstElementChild;
      const w = Number(shell.dataset.w); const h = Number(shell.dataset.h);
      const scale = Math.min(1, boxEl.clientWidth / w);
      shell.style.transform = `scale(${scale})`;
      boxEl.style.height = `${h * scale}px`;
    });
  }
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    const url = new URL(location.href); url.searchParams.set('lang', lang); history.replaceState(null, '', url);
    render();
  }));
  new ResizeObserver(fit).observe(main);
  render();
}());
