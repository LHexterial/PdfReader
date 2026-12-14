/*
 * Phase 23 review board · one full screen. Strings come from ../copy/strings.md (the same table WP0 copies into the
 * app), icons from lucide-react's own icon data and ../icons/icons.mjs, art from ../export (the files WP0 ships).
 */
// python's http.server lets the browser cache stylesheets heuristically; reload the repo's CSS so the board always
// shows the files as they are on disk.
await Promise.all([...document.querySelectorAll('link[rel="stylesheet"]')].filter((link) => !link.href.includes('node_modules'))
  .map((link) => new Promise((resolve) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', resolve, { once: true });
    link.href = `${link.href.split('?')[0]}?v=${Date.now()}`;
  })));
const params = new URLSearchParams(location.search);
const scene = params.get('scene') ?? 'library';
const theme = params.get('theme') ?? 'light';
const locale = params.get('locale') === 'zh-CN' ? 'zh-CN' : 'en';
const zh = locale === 'zh-CN';
document.documentElement.lang = locale;
const shell = document.getElementById('shell');
shell.dataset.theme = theme;

/* ── Strings ─────────────────────────────────────────────────────────────────────────────────────────────── */
const table = await fetch('../copy/strings.md').then((r) => r.text());
const S = {};
for (const line of table.split('\n')) {
  const m = line.match(/^\| `([^`]+)`(?: \*\([^)]*\)\*)? \| (.*) \| (.*) \|$/);
  if (m) S[m[1]] = zh ? m[3] : m[2];
}
// Existing app keys the screens also show (values from src/i18n, v0.12).
Object.assign(S, zh ? {
  'welcome.recentHeading': '最近阅读', 'welcome.finished': '已读完', 'history.undo': '撤销', 'palette.groupBookmarks': '书签',
  greeting: '晚上好', open: '打开 PDF', palette: '命令面板', local: '文档只保存在这台设备上',
  composer: '搜索最近文档，或按 Ctrl + O 打开 PDF', actions: '操作', recents: '最近文档', commandsPh: '搜索操作、目录、书签与最近文档…',
} : {
  'welcome.recentHeading': 'Recent reading', 'welcome.finished': 'Finished', 'history.undo': 'Undo', 'palette.groupBookmarks': 'Bookmarks',
  greeting: 'Good evening', open: 'Open PDF', palette: 'Command palette', local: 'Documents stay on this device',
  composer: 'Search recent documents, or press Ctrl + O to open a PDF', actions: 'Actions', recents: 'Recent documents',
  commandsPh: 'Search actions, outline, bookmarks and recent documents…',
});
const t = (key, params = {}) => {
  if (!(key in S)) throw new Error(`No string ${key}`);
  return S[key].replace(/\{(\w+)\}/g, (_, name) => params[name] ?? `{${name}}`);
};

/* ── Icons ───────────────────────────────────────────────────────────────────────────────────────────────── */
const kebab = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const draw = (node) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${node
  .map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${kebab(k)}="${v}"`).join(' ')}/>`).join('')}</svg>`;
const kit = await import(URL.createObjectURL(new Blob([await fetch('../icons/icons.mjs').then((r) => r.text())], { type: 'text/javascript' })));
const LUCIDE = ['arrow-left', 'arrow-right', 'search', 'list', 'layout-grid', 'arrow-up-down', 'ellipsis', 'plus', 'check', 'x',
  'folder-open', 'history', 'columns-2', 'library-big', 'book-open', 'bookmark', 'list-tree', 'settings', 'database-backup', 'text-quote'];
async function lucideNode(name) {
  const source = await fetch(`../../../node_modules/lucide-react/dist/esm/icons/${name}.mjs`).then((r) => r.text());
  const alias = source.match(/from '\.\/([\w-]+)\.mjs'/);
  if (alias && !source.includes('node:')) return lucideNode(alias[1]);   // e.g. history → rotate-ccw-clock
  return new Function(`${source.match(/const __iconData = (\{[\s\S]*?\n\});/)[1].replace(/^/, 'return ')}`)().node;
}
const lucide = Object.fromEntries(await Promise.all(LUCIDE.map(async (name) => [name, draw(await lucideNode(name))])));
const I = (name) => kit.icons[name] ? draw(kit.icons[name].node) : lucide[name];

/* ── Art (the exported app files) ────────────────────────────────────────────────────────────────────────── */
const art = async (path) => (await fetch(`../export/${path}`).then((r) => r.text())).trim();
const shelf = await art('ornaments/art/library-shelf.svg');
const lozenge = (await art('ornaments/art/pin-lozenge.svg')).replace('<svg ', '<svg class="library-pin" aria-hidden="true" ');
const cropMarks = await fetch('../../../src/components/ornaments/art/crop-marks.svg').then((r) => r.text());
const loopWriting = await fetch('../../../src/components/ornaments/art/loop-writing.svg').then((r) => r.text());
const emptyCollection = await fetch('../assets/artwork/empty-collection.svg').then((r) => r.text());

/* ── Mock library ────────────────────────────────────────────────────────────────────────────────────────── */
const DOCS = [
  { id: 'a', name: 'Attention Is All You Need.pdf', progress: '62%', time: ['1', '40'], when: zh ? '2 天前' : '2 days ago', notes: 14, words: 9, due: 3, level: zh ? '适中' : 'Comfortable', pinned: true, sheets: 2 },
  { id: 'b', name: 'Deep Residual Learning for Image Recognition.pdf', ghost: true, notes: 6, words: 2, sheets: 2 },
  { id: 'c', name: 'When Does Label Smoothing Help?.pdf', finished: true, time: [null, '52'], when: zh ? '12 月 3 日' : '3 Dec', notes: 8, words: 4, level: zh ? '轻松' : 'Easy', kept: true, sheets: 2 },
  { id: 'd', name: '计量经济学导论：现代观点（第七版）.pdf', progress: '18%', time: ['3', '05'], when: zh ? '昨天' : 'Yesterday', notes: 22, words: 0, sheets: 3 },
  { id: 'e', name: 'A Survey of Retrieval-Augmented Generation for Large Language Models.pdf', progress: '34%', time: [null, '25'], when: zh ? '1 小时前' : '1 hr ago', notes: 3, words: 11, due: 5, level: zh ? '适中' : 'Comfortable', sheets: 3 },
  { id: 'f', name: 'The Elements of Typographic Style.pdf', progress: '7%', time: [null, '8'], when: zh ? '2 周前' : '2 weeks ago', notes: 1, words: 1, sheets: 3 },
  { id: 'g', name: 'Thinking, Fast and Slow.pdf', progress: '88%', time: ['6', '12'], when: zh ? '3 周前' : '3 weeks ago', notes: 41, words: 17, due: 2, level: zh ? '适中' : 'Comfortable', pinned: true, sheets: 3 },
  { id: 'h', name: 'Neural Machine Translation by Jointly Learning to Align and Translate.pdf', ghost: true, notes: 0, words: 3, sheets: 2 },
];
const COLLECTIONS = [['thesis', zh ? '毕业论文' : 'Thesis', 8], ['nlp', zh ? 'NLP 课程' : 'NLP course', 5], ['typography', zh ? '排版' : 'Typography', 3]];
const plural = (key, n) => n === 1 ? t(`${key}One`) : t(key, { count: n });

function duration([hours, minutes]) {
  return hours ? t('library.durationHours', { hours, minutes }) : t('library.durationMinutes', { minutes });
}
function card(doc, { selected = false, snippet, state, drop, dragging } = {}) {
  const meta = doc.ghost ? t('library.notHere') : [
    doc.finished ? `<span class="library-finished">${I('check')} ${t('welcome.finished')}</span>` : t('library.progress', { percent: doc.progress }),
    doc.time ? t('library.timeOnDevice', { time: duration(doc.time) }) : t('library.timeNone'),
    doc.when,
  ].join(' · ');
  const counts = [doc.notes ? plural('library.notes', doc.notes) : '', doc.words ? plural('library.words', doc.words) : '',
    doc.due ? t('library.due', { count: doc.due }) : '', doc.level ?? ''].filter(Boolean);
  if (doc.kept) counts.push(`${I('KeepOnDevice')} ${t('library.kept')}`);
  const crops = drop ? `<span class="library-card-crops" aria-hidden="true"><span class="drop-hatch"></span>${[['tl', -1, -1], ['tr', 1, -1], ['bl', -1, 1], ['br', 1, 1]]
    .map(([c, dx, dy]) => `<span class="ornament drop-crop m-converge" data-ornament="crop-marks" data-c="${c}" style="--dx: ${dx}; --dy: ${dy}">${cropMarks}</span>`).join('')}</span>` : '';
  return `<div class="library-card" role="option" aria-selected="${selected}" tabindex="-1" data-flip-key="${doc.id}"
      ${doc.ghost ? 'data-ghost' : ''} ${doc.pinned ? 'data-pinned' : ''} ${state ? `data-state="${state}"` : ''} ${dragging ? 'data-dragging' : ''}
      aria-label="${doc.pinned ? t('library.pinnedAria', { name: doc.name }) : doc.name}">
    <span class="recent-thumb" data-document-id="${doc.id}" data-sheets="${doc.sheets}" aria-hidden="true">
      <span class="recent-thumb-front"><i></i><i></i><i></i></span>${doc.ghost ? '<span class="library-thumb-hatch"></span>' : ''}
    </span>
    <span class="library-card-text">
      <strong class="library-card-title">${doc.name}</strong>
      <span class="library-card-meta">${meta}</span>
      ${counts.length ? `<span class="library-card-counts">${counts.join(' · ')}</span>` : ''}
      ${snippet ? `<span class="library-card-snippet">${snippet}</span>` : ''}
    </span>
    ${doc.pinned ? lozenge : '<span></span>'}
    <button class="icon-button library-card-menu" tabindex="-1" aria-label="${t('library.menuAria', { name: doc.name })}">${I('ellipsis')}</button>
    ${crops}
  </div>`;
}

function tabs({ active = 'all', drop, adding } = {}) {
  const all = [['all', t('library.tab.all'), 23], ['pinned', t('library.tab.pinned'), 2], ...COLLECTIONS];
  return `<div class="collection-tabs-row">
    <div class="index-tabs collection-tabs" role="tablist" aria-label="${t('library.collections.label')}">
      ${all.map(([id, label, count]) => `<button class="index-tab collection-tab" role="tab" aria-selected="${id === active}"
        ${drop === id ? 'data-drop="valid"' : ''} aria-label="${t('library.tab.aria', { name: label, count })}">
        <span class="index-tab-label">${label}</span><span class="collection-tab-count">${count}</span>
        <i class="collection-tab-drop" aria-hidden="true"></i></button>`).join('')}
      ${adding ? `<input class="collection-tab-new" data-state="entering" aria-label="${t('library.collections.newName')}" value="${zh ? '综述' : 'Survey pap'}">` : ''}
    </div>
    <button class="icon-button collection-tab-add" aria-label="${t('library.collections.new')}">${I('plus')}</button>
  </div>`;
}

function toolbar({ filters = [], selection } = {}) {
  if (selection) {
    return `<div class="library-selection-bar" data-state="entering">
      <span class="library-selection-count">${t('library.selected', { count: selection })}</span>
      <button class="chip-button">${I('PinMark')} ${t('library.menu.pin')}</button>
      <button class="chip-button" aria-expanded="true">${I('Collections')} ${t('library.menu.collections')}</button>
      <button class="chip-button">${t('library.menu.remove')}</button>
      <button class="chip-button library-selection-clear">${I('x')} ${t('library.selection.clear')}</button>
    </div>`;
  }
  const f = (key, icon) => `<button class="library-filter" aria-pressed="${filters.includes(key)}" ${key === 'notHere' ? `title="${t('library.cacheUse', { used: '186 MB', total: '250 MB' })}"` : ''}>${icon ? I(icon) : ''}${t(`library.filter.${key}`)}</button>`;
  return `<div class="library-toolbar">
    <button class="chip-button library-sort">${I('arrow-up-down')} ${t('library.sortButton', { sort: `<b>${t('library.sort.recent')}</b>` })}</button>
    <div class="library-filters" role="group" aria-label="${t('library.filtersLabel')}">${f('inProgress')}${f('finished')}${f('notHere', 'NotOnDevice')}</div>
    <span class="library-status">${t('library.count', { count: 23 })}</span>
  </div>`;
}

function library({ view = 'list', active = 'all', hero = true, cards, toolbarOptions, tabOptions, extra = '', empty, search = '' } = {}) {
  return `<main class="welcome-scroll scroll-area"><div class="library-view" data-view="${view}" aria-labelledby="library-title">
    <header class="library-head">
      <button class="chip-button library-back" aria-label="${t('library.backAria')}">${I('arrow-left')} ${t('library.back')}</button>
      <h1 id="library-title" class="library-title">${t('library.title')}</h1>
      <form role="search" class="library-search">${I('search')}<input type="search" aria-label="${t('library.search')}" placeholder="${t('library.search')}" value="${search}"><kbd>/</kbd></form>
      <div class="library-view-toggle" role="radiogroup" aria-label="${t('library.viewLabel')}">
        <button role="radio" aria-checked="${view === 'list'}" aria-label="${t('library.viewList')}">${I('list')}</button>
        <button role="radio" aria-checked="${view === 'grid'}" aria-label="${t('library.viewGrid')}">${I('layout-grid')}</button>
      </div>
    </header>
    ${hero && active === 'all' ? `<div class="library-hero" aria-hidden="true"><span class="ornament" data-ornament="library-shelf" ${params.get('play') ? '' : 'data-still'}>${shelf}</span></div>` : ''}
    ${tabs({ active, ...tabOptions })}
    <div class="library-panel" role="tabpanel">
      ${toolbar(toolbarOptions)}
      ${empty ?? `<div class="library-list" role="listbox" aria-multiselectable="true" aria-label="${t('library.listLabel')}">${cards ?? DOCS.map((d) => card(d)).join('')}</div>`}
    </div>
  </div></main>${extra}`;
}

/* ── The desk ────────────────────────────────────────────────────────────────────────────────────────────── */
function desk() {
  const rows = DOCS.filter((d) => !d.ghost).slice(0, 5).map((d) => `<li class="recent-row"><button class="recent-open" type="button">
      <span class="recent-thumb" data-sheets="${d.sheets}" aria-hidden="true"><span class="recent-thumb-front"><i></i><i></i><i></i></span></span>
      <span class="recent-text"><strong>${d.name}</strong><small>${zh ? `第 12 / 40 页` : 'Page 12 of 40'}</small></span>
      ${d.finished ? `<span class="recent-finished">${I('check')}${t('welcome.finished')}</span>` : `<span class="recent-meter" aria-hidden="true"><i style="transform: scaleX(${parseInt(d.progress) / 100})"></i></span>`}
      <span class="recent-when">${d.when}</span></button></li>`).join('');
  return `<main class="welcome-scroll scroll-area"><div class="welcome-shell">
    <h1 class="welcome-greeting">${S.greeting}</h1>
    <form role="search" class="welcome-composer"><div class="welcome-composer-field">${I('search')}<input type="search" placeholder="${S.composer}"></div>
      <div class="welcome-composer-actions"><button type="button" class="chip-button">${I('folder-open')} ${S.open}</button>
      <button type="button" class="chip-button">${I('database-backup')} ${zh ? '备份与同步' : 'Backup and sync'}</button>
      <button type="button" class="chip-button welcome-palette">${S.palette} <kbd class="welcome-kbd">Ctrl + K</kbd></button></div></form>
    <section class="recents" aria-labelledby="recents-title">
      <div class="section-heading"><h2 id="recents-title">${t('welcome.recentHeading')}</h2>
        <button type="button" class="library-link" aria-keyshortcuts="L" aria-label="${t('library.linkAria', { count: 23 })}">${t('library.link', { count: 23 })}<span class="library-link-arrow">${I('arrow-right')}</span></button></div>
      <ul class="recent-list">${rows}</ul>
      ${params.get('query') ? `<button type="button" class="recent-more">${t('library.moreInLibrary', { count: 12 })}${I('arrow-right')}</button>` : ''}
      <p class="welcome-local">${S.local}</p>
    </section></div></main>`;
}

/* ── The palette ─────────────────────────────────────────────────────────────────────────────────────────── */
const SCOPES = ['commands', 'everything', 'document', 'notes', 'words', 'fullText'];
function palette({ scope = 'everything', query = 'label smoothing', body, preview = true }) {
  const wide = scope !== 'commands';
  const placeholder = scope === 'commands' ? S.commandsPh : t(`search.placeholder.${scope}`);
  return `<div class="frame-scrim"></div><div class="command-palette frame-palette" open data-scope="${scope}" ${wide ? 'data-wide' : ''}>
    <div class="palette-input">${scope === 'commands' ? I('search') : I('DeskSearch')}<input role="combobox" aria-expanded="true" placeholder="${placeholder}" value="${query}"></div>
    <div class="palette-scopes" role="radiogroup" aria-label="${t('search.scopesLabel')}">
      ${SCOPES.map((s) => `<button class="palette-scope" role="radio" tabindex="-1" aria-checked="${s === scope}">${t(`search.scope.${s}`)}</button>`).join('')}
      <span class="palette-scope-indicator" aria-hidden="true"></span>
    </div>
    <div class="desk-search-body"><div class="palette-results" role="listbox">${body}</div>
      ${wide && preview ? `<aside class="desk-preview" aria-label="${t('search.previewLabel')}">${preview === true ? previewOpen() : preview}</aside>` : ''}</div>
  </div>`;
}
const mark = (s) => s.replace(/label smoothing|标签平滑/g, (m) => `<mark>${m}</mark>`);
const row = ({ lead, snippet, second, folio, selected, ghost, state, index }) => `<div class="palette-option desk-row" role="option" aria-selected="${Boolean(selected)}"
  ${ghost ? 'data-ghost' : ''} ${state ? `data-state="${state}" style="--row-index: ${index}"` : ''}>
  <span class="desk-row-lead">${lead}</span>
  <span class="desk-row-main"><span class="desk-row-snippet">${mark(snippet)}</span>${second ? `<span class="desk-row-second">${second}</span>` : ''}</span>
  <span class="desk-row-folio">${folio}</span></div>`;
const group = (label, count, rows, extra = '') => `<div class="desk-group" role="group"><div class="desk-group-head">${label} <small>${count}</small>${extra}</div>${rows}</div>`;
const folio = (title, page) => t('search.folio', { title, page });
const dot = (c) => `<span class="desk-row-dot" style="--dot: ${c}"></span>`;
const status = (done, total) => `<span class="desk-index-status"><span class="ornament" data-ornament="loop-writing">${loopWriting}</span>${t('search.indexing', { done, total })}</span>`;

function everything({ indexing = true, expanded = false } = {}) {
  const fullRows = [
    row({ lead: I('TextIndex'), snippet: zh ? '……标签平滑提高了模型的校准性，但会削弱知识蒸馏……' : '…label smoothing improves calibration but hurts knowledge distillation…', folio: folio('When Does LS Help', 2) }),
    row({ lead: I('TextIndex'), snippet: zh ? '……我们使用 ε = 0.1 的标签平滑……' : '…we employ label smoothing with ε = 0.1 during training…', folio: folio('Attention', 8) }),
    row({ lead: I('TextIndex'), snippet: zh ? '……与标签平滑类似，置信惩罚……' : '…similar to label smoothing, the confidence penalty…', folio: folio('Deep Residual Learning', 6), ghost: true }),
  ];
  if (expanded) fullRows.push(...[0, 1].map((i) => row({ lead: I('TextIndex'), snippet: zh ? '……标签平滑的温度……' : '…the temperature of label smoothing interacts with…', folio: folio('Thinking, Fast', 30 + i), state: 'entering', index: i })));
  return group(t('search.group.notes'), 2,
    row({ lead: dot('rgb(240 184 71)'), selected: true, snippet: zh ? '“……我们使用 0.1 的标签平滑，这会损害困惑度……”' : '“…we apply label smoothing of value 0.1, which hurts perplexity…”',
      second: `<b>${t('search.yourNote')}</b> ${zh ? '与 Müller 等人的结论比较' : 'compare with Müller et al.'}`, folio: folio('Attention', 8) })
    + row({ lead: dot('rgb(99 191 150)'), snippet: zh ? '“……标签平滑让倒数第二层的表示聚集成簇……”' : '“…label smoothing encourages representations to group in tight clusters…”', folio: folio('When Does LS Help', 4) }))
    + group(t('search.group.words'), 1, row({ lead: I('book-open'), snippet: zh ? 'smoothing · 平滑 — “……标签平滑……”' : 'smoothing · 平滑 — “…label smoothing of value…”', second: `<span class="desk-row-meaning">${zh ? '2 个语境' : 'Seen in 2 places'}</span>`, folio: folio('Attention', 8) }))
    + group(t('search.group.fullText'), t('search.fullTextCount', { count: 5, documents: 3 }), fullRows.join('')
      + (expanded ? '' : `<div class="palette-option desk-show-all" role="option">${t('search.showAll', { count: 5 })}</div>`),
      indexing ? status(4, 23) : '');
}
function previewOpen() {
  return `<header><strong class="desk-preview-title">Attention Is All You Need</strong><span class="desk-preview-where">${zh ? '第 8 页 · 5.4 正则化' : 'p. 8 · 5.4 Regularization'}</span></header>
    <div class="desk-preview-body" data-state="ready"><div class="frame-crop desk-preview-crop"><h5>Label Smoothing</h5>During training, we employed ${'<mark>label smoothing</mark>'} of value ε<sub>ls</sub> = 0.1. This hurts perplexity, as the model learns to be more unsure, but improves accuracy and BLEU score.</div></div>
    <footer class="desk-preview-keys"><span><kbd>Enter</kbd> ${t('search.keys.open')}</span><span><kbd>⇧ Enter</kbd> ${t('search.keys.split')}</span><span><kbd>Alt Enter</kbd> ${zh ? '复制为引文' : 'Copy as quote'}</span></footer>`;
}
function previewGhost() {
  return `<header><strong class="desk-preview-title">Deep Residual Learning for Image Recognition</strong><span class="desk-preview-where">${zh ? '第 6 页' : 'p. 6'}</span></header>
    <div class="desk-preview-body" data-state="ready"><blockquote class="desk-preview-text">…${mark(zh ? '与标签平滑类似' : 'similar to label smoothing')}, the confidence penalty discourages peaked distributions…</blockquote>
      <div class="desk-preview-ghost"><i></i>${I('NotOnDevice')}<span>${t('search.notHere')}</span></div></div>
    <footer class="desk-preview-keys"><span><kbd>Enter</kbd> ${t('search.openFileToGo')}</span></footer>`;
}

/* ── Scenes ──────────────────────────────────────────────────────────────────────────────────────────────── */
const SCENES = {
  desk: () => desk(),
  library: () => library(),
  'library-grid': () => library({ view: 'grid', active: 'thesis', cards: DOCS.slice(0, 6).map((d) => card(d)).join('') }),
  'library-ghost': () => library({ active: 'all', hero: false, toolbarOptions: { filters: ['notHere'] },
    cards: card(DOCS[1], { drop: true }) + card(DOCS[7]),
    extra: '' }),
  'library-search': () => library({ hero: true, search: zh ? '标签平滑' : 'label smoothing', cards:
    card(DOCS[2], { snippet: `…${mark(zh ? '标签平滑让表示聚集' : 'label smoothing encourages tight clusters')}…` })
    + card(DOCS[0], { snippet: `${zh ? '你的笔记：' : 'your note:'} …${mark(zh ? '标签平滑' : 'label smoothing')} of 0.1…` }) }),
  'library-select': () => library({ toolbarOptions: { selection: 3 }, cards: DOCS.map((d, i) => card(d, { selected: [0, 2, 4].includes(i) })).join(''),
    extra: `<div class="collections-popover frame-pop" style="top: 512px; left: calc(50% - 160px)" role="dialog" aria-label="${t('library.collections.popoverMany', { count: 3 })}">
      <ul class="collections-options">${COLLECTIONS.map(([id, name, n], i) => `<li><label><input type="checkbox" ${i === 0 ? 'checked' : ''} data-mixed="${i === 1}"> ${name} <small>${n}</small></label></li>`).join('')}</ul>
      <button class="text-button collections-new">${I('plus')} ${t('library.collections.new')}</button></div>` }),
  'library-log': () => library({ hero: false, extra: `<div class="reading-log frame-pop" style="top: 300px; right: calc(50% - 470px)" role="dialog" aria-labelledby="log-title">
      <h3 id="log-title">${I('ReadingLog')} ${t('library.log.title')}</h3>
      <ol class="reading-log-rows" data-state="entering">${[
        [zh ? '12 月 12 日 周五' : 'Fri 12 Dec', '21:40', 38, 12], [zh ? '12 月 11 日 周四' : 'Thu 11 Dec', '08:15', 22, 6], [zh ? '12 月 9 日 周二' : 'Tue 9 Dec', '22:05', 17, 4],
        [zh ? '12 月 6 日 周六' : 'Sat 6 Dec', '14:30', 23, 9],
      ].map(([d, s, m, p]) => `<li><time>${d}</time><span>${s}</span><span>${t('library.durationMinutes', { minutes: m })}</span><span>${plural('library.log.pages', p)}</span></li>`).join('')}</ol>
      <button class="text-button">${t('library.log.showAll', { count: 9 })}</button>
      <p class="reading-log-note">${t('library.log.note')}</p></div>` }),
  'library-tabs': () => library({ hero: false, tabOptions: { drop: 'nlp', adding: true },
    cards: DOCS.slice(0, 5).map((d, i) => card(d, { dragging: i === 4 })).join(''),
    extra: `<div class="frame-drag frame-pop" style="top: 168px; left: calc(50% - 40px)">${card(DOCS[4])}</div>` }),
  'library-empty': () => library({ active: 'typography', empty: `<div class="library-empty">${emptyCollection.replace('<svg ', '<svg class="empty-illustration" aria-hidden="true" ')}<p>${t('library.empty.collection')}</p></div>` }),
  'palette-commands': () => desk() + palette({ scope: 'commands', query: '', preview: false, body: `
    <div class="palette-group-heading">${S.actions}</div>
    <div class="palette-option" role="option" aria-selected="true">${I('DeskSearch')}<span class="palette-label">${t('palette.searchEverything')}</span><kbd>Ctrl + Shift + F</kbd></div>
    <div class="palette-option" role="option">${I('library-big')}<span class="palette-label">${t('palette.openLibrary')}</span></div>
    <div class="palette-option" role="option">${I('Collections')}<span class="palette-label">${t('palette.libraryCollection', { name: COLLECTIONS[0][1] })}</span></div>
    <div class="palette-option" role="option">${I('settings')}<span class="palette-label">${zh ? '设置…' : 'Settings…'}</span><kbd>Ctrl + ,</kbd></div>
    <div class="palette-group-heading">${S.recents}</div>
    ${DOCS.slice(0, 3).map((d) => `<div class="palette-option" role="option">${I('history')}<span class="palette-label">${d.name}</span></div>`).join('')}` }),
  'palette-everything': () => desk() + palette({ body: everything() }),
  'palette-expanded': () => desk() + palette({ body: everything({ expanded: true, indexing: false }) }),
  'palette-ghost': () => desk() + palette({ scope: 'fullText', preview: previewGhost(), body: group(t('search.group.fullText'), t('search.fullTextCount', { count: 3, documents: 3 }),
    row({ lead: I('TextIndex'), snippet: zh ? '……标签平滑提高了模型的校准性……' : '…label smoothing improves calibration…', folio: folio('When Does LS Help', 2) })
    + row({ lead: I('TextIndex'), selected: true, ghost: true, snippet: zh ? '……与标签平滑类似，置信惩罚……' : '…similar to label smoothing, the confidence penalty…', folio: folio('Deep Residual Learning', 6) })
    + row({ lead: I('TextIndex'), snippet: zh ? '……我们使用标签平滑……' : '…we employ label smoothing with ε = 0.1…', folio: folio('Attention', 8) }), status(4, 23)) }),
  'palette-empty': () => desk() + palette({ query: 'contrastive decoding', preview: false, body: `<div class="desk-empty"><p>${t('search.nothingFound', { query: 'contrastive decoding' })}</p><p>${t('search.whyOff')} · <button class="text-button">${t('search.turnOn')}</button></p></div>` }),
  'palette-recent': () => desk() + palette({ query: '', preview: false, body: group(t('search.group.recent'), '',
    ['label smoothing', 'Müller', '“attention heads”', '计量 回归'].map((q, i) => `<div class="palette-option desk-row" role="option" aria-selected="${i === 0}"><span class="desk-row-lead">${I('history')}</span><span class="desk-row-main"><span class="desk-row-snippet">${q}</span></span><span></span></div>`).join('')
    + `<div class="palette-option desk-show-all" role="option">${t('search.clearRecent')}</div>`) }),
};
shell.innerHTML = (SCENES[scene] ?? SCENES.library)();
for (const node of shell.querySelectorAll('input[data-mixed="true"]')) node.indeterminate = true;

// Place the scope indicator under the current chip (useSlidingIndicator does this in the app).
const current = shell.querySelector('.palette-scope[aria-checked="true"]');
const indicator = shell.querySelector('.palette-scope-indicator');
if (current && indicator) Object.assign(indicator.style, { width: `${current.offsetWidth - 8}px`, transform: `translateX(${current.offsetLeft + 4}px)` });
document.body.dataset.ready = 'true';
