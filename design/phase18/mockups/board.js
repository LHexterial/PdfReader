/* Phase 18 review board. Inlines the real asset files so currentColor and the theme variables apply. */
const THEMES = [['light', 'Paper'], ['sepia', 'Sepia'], ['dark', 'Dark']];
const A = '../assets/';
const cache = new Map();
const load = async (path) => {
  if (!cache.has(path)) cache.set(path, fetch(A + path).then((response) => response.text()));
  return cache.get(path);
};
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const shell = (theme, inner) => `<div class="app-shell theme" data-theme="${theme}">${inner}</div>`;
const board = document.querySelector('.board');

const PATTERNS = [
  ['endpaper-lattice', '48px 48px', 'field', 'Endpaper lattice', 'The inside cover of a bound book. Behind the welcome greeting, fading out downward; the empty reading desk.'],
  ['folded-corners', '64px 64px', 'field', 'Folded corners', 'The logo’s sheet, small and staggered. The empty Open documents list and the about box.'],
  ['guilloche', '96px 24px', 'field', 'Engraved waves', 'A certificate border. A thin band at the top of the session-end card and the What’s new card.'],
  ['ruled-lines', '24px 24px', 'strong', 'Ruled lines', 'Notebook paper. Under the note composer and empty notes, aligned to the 24px text rhythm.'],
  ['dot-grid', '16px 16px', 'strong', 'Margin dot grid', 'A cutting mat. The customize-toolbar tray while a tool is being dragged; split-window drop zones.'],
  ['hatch', '8px 8px', 'strong', 'Engraved hatch', 'Recessed or unavailable. The file drop zone, a disabled region, the unread part of a progress well.'],
  ['type-lines', '160px 52px', 'field', 'Lines of type', 'Greeked text. Page skeletons, placeholder thumbnails, the sample-document cover.'],
  ['deckle-edge', '96px 8px', 'strip', 'Deckle edge', 'The torn edge of handmade paper. The bottom of the session-end and finished cards only.'],
  ['leader-dots', '6px 4px', 'strip', 'Dot leaders', 'A book’s contents page. Between an outline entry and its page number.'],
  ['laid-paper', '96px 24px', 'field', 'Laid paper', 'Mould-made paper held to the light. The settings dialog background; the About box.', 'new'],
  ['bookcloth', '6px 6px', 'field', 'Bookcloth', 'The linen of a cloth binding. The frame (L0) as an alternative to grain, at half strength.', 'new'],
  ['scallop', '32px 32px', 'field', 'Scallop', 'A marbled shell endpaper. The welcome desk on wide windows, at the edges only.', 'new'],
  ['diaper', '24px 24px', 'field', 'Diaper', 'A manuscript background. Behind the chapter medallion on chapter cards.', 'new'],
  ['crosshatch', '10px 10px', 'strong', 'Crosshatch', 'Etched shading. Deep wells: the page-pill track in focus mode, a locked region.', 'new'],
  ['key-border', '20px 12px', 'strip', 'Key border', 'A running key. The top edge of the What’s new card and printed covers.', 'new'],
  ['vine-trail', '64px 16px', 'strip', 'Vine trail', 'A running vine. The reading-goal band and the end of the session card.', 'new'],
  ['bead-reel', '21px 8px', 'strip', 'Bead and reel', 'A classical moulding. The footer of the settings dialog; the seal’s rim.', 'new'],
  ['halftone-fade', '12px 48px', 'strip', 'Halftone fade', 'Printed dots shrinking away. A scroll shade under sticky headers; the top of a hero band.', 'new'],
];
const ORNAMENTS = [
  ['rule-lozenge', 'Lozenge rule', 'Section break: between the composer and Recent reading; between Settings groups.', 200],
  ['rule-leaves', 'Leaf colophon', 'The end: under the last page of a document, the end of a long list, the finished card.', 200],
  ['rule-oxford', 'Oxford rule', 'Thick over thin: under a Settings pane title and the inspector’s Document details heading.', 240],
  ['dinkus', 'Dinkus', 'A pause inside a passage: between AI answer turns, between translated paragraphs.', 60],
  ['corner-bookplate', 'Bookplate corner', 'Framing for cards that mark an occasion: session end, finished, What’s new.', 48],
  ['crop-marks', 'Crop marks', 'Printer’s registration: the drop zone, region capture, the export preview.', 40],
  ['margin-bracket', 'Margin bracket', 'A pencil bracket: next to a passage that has a note, in the inspector and margin map.', 18],
  ['index-tabs', 'Index tabs', 'The tabbed edge of a reference book: the sidebar header and the empty bookmarks state.', 110],
  ['page-mark', 'Page mark', 'The logo sheet as a 20px seal: list bullets, colophons, the about box.', 36],
  ['vine-tailpiece', 'Vine tailpiece', 'The grand ending: under the last page of a long document, and the session-end card.', 220, 'new'],
  ['corner-flourish', 'Corner flourish', 'A frame line curling into a scroll: the What’s new card, the About box.', 56, 'new'],
  ['ribbon-banner', 'Ribbon banner', 'A milestone: “Finished”, a reading goal met, a streak.', 180, 'new'],
  ['wax-seal', 'Wax seal', 'A completion stamp: a finished document, a verified backup.', 56, 'new'],
  ['chapter-medallion', 'Chapter medallion', 'Holds a chapter number on chapter cards and in the outline’s top level.', 48, 'new'],
  ['spine-label', 'Spine label', 'A book-spine label: the document title on the session card, collection names.', 150, 'new'],
  ['quote-mark', 'Quote mark', 'Pull quotes in AI answers and the copy-as-quote preview.', 40, 'new'],
  ['pilcrow', 'Pilcrow', 'Flags a paragraph that has a translation or a note, in parallel text.', 20, 'new'],
  ['thumb-index', 'Thumb index', 'A dictionary’s fore-edge cuts: jumping through the vocabulary A to Z.', 22, 'new'],
  ['ruler-scale', 'Ruler scale', 'A measuring edge with one clay mark: the zoom slider and reading-ruler settings.', 180, 'new'],
];
const SPOTS = [
  ['spot-lamp', 'Reading lamp'], ['spot-ruler', 'Reading ruler'], ['spot-parallel', 'Parallel text'],
  ['spot-sync', 'Sync'], ['spot-local', 'Local first'], ['spot-drop', 'Drop a PDF'],
  ['spot-finished', 'Finished'], ['spot-vocabulary', 'Vocabulary'], ['empty-recents', 'No recent documents'],
  ['spot-focus', 'Focus mode'], ['spot-autoscroll', 'Auto-scroll'], ['spot-split', 'Split view'],
  ['spot-backup', 'Backup'], ['spot-torn', 'Can’t open'], ['spot-eye-rest', 'Eye rest'],
  ['spot-hourglass', 'Reading time'],
];
const SCENES = [
  ['hero-library-shelf', 'Library shelf', 'The welcome desk when there are many recent documents; the library view.'],
  ['hero-night-reading', 'Night reading', 'The Dark theme’s welcome on wide windows; the evening-warmth setting.'],
];
const ONBOARDING = [['onboard-read', 'Read'], ['onboard-annotate', 'Annotate'], ['onboard-learn', 'Learn']];
const ANIMATED = [
  ['anim-sheet-draw', 'Sheet draws itself', 'First visit to the welcome desk; the empty Recent reading state.', ['once', '≈ 760ms', 'draw + grow + drop']],
  ['anim-ribbon-drop', 'Ribbon drop', 'Bookmark added (B). Pairs with the existing ribbon on the page.', ['once', '360ms', 'spring ≤ 3%']],
  ['anim-lamp-on', 'Lamp on', 'Reading lamp turned on; the lamp’s settings card.', ['once', '≈ 770ms', 'light fade']],
  ['anim-papers-settle', 'Papers settle', 'A document opened or restored; several PDFs dropped at once.', ['once', '≈ 680ms', 'settle']],
  ['anim-finished', 'Finished', 'The last page is reached; the Finished state of a recent row.', ['once', '≈ 680ms', 'drop + draw']],
  ['anim-drop-target', 'Drop target', 'A file is dragged over the window.', ['once per drag-enter', '≈ 560ms', 'converge']],
  ['anim-rule-unfurl', 'Rule unfurls', 'A section rule entering view for the first time.', ['once', '≈ 520ms', 'pop + grow'], 'wide'],
  ['anim-leaves-unfurl', 'Colophon unfurls', 'The end of the document scrolls into view.', ['once', '≈ 680ms', 'drop + grow'], 'wide'],
  ['anim-check', 'Check', 'Toasts that confirm (exported, synced, saved).', ['once', '≈ 600ms', '24 grid'], 'small'],
  ['loop-writing', 'Writing (loop)', 'Loading a document or a long translation. Only while loading.', ['loop', '2.4s cycle', 'permitted loop']],
  ['loop-sync', 'Syncing (loop)', 'Cloud sync in progress. Only while syncing.', ['loop', '1.6s cycle', 'permitted loop']],
  ['anim-desk-hero', 'Desk assembles', 'The welcome desk on a wide window, the first time the app opens.', ['once', '≈ 920ms', 'settle + draw + drop'], 'hero', 'new'],
  ['anim-shelf-arrange', 'Shelf arranges', 'The library view the first time it has several documents.', ['once', '≈ 1s', 'rise, clay last'], '', 'new'],
  ['anim-vine-grow', 'Vine grows', 'The tailpiece at the end of a long document comes into view.', ['once', '≈ 600ms', 'draw + pop'], '', 'new'],
  ['anim-key-border', 'Key border draws', 'The What’s new card opens.', ['once', '≈ 680ms', 'grow + draw'], '', 'new'],
  ['anim-banner-unfurl', 'Banner unfurls', 'A milestone: “Finished”, a goal met.', ['once', '≈ 600ms', 'grow + slide'], '', 'new'],
  ['anim-seal-press', 'Seal pressed', 'A document is finished; a backup is verified.', ['once', '≈ 920ms', 'press + draw'], 'small', 'new'],
  ['anim-medallion', 'Medallion', 'A chapter card appears.', ['once', '≈ 600ms', 'draw + pop'], 'small', 'new'],
  ['anim-highlight-sweep', 'Highlight sweep', 'Teaching highlights in onboarding; the empty Notes state.', ['once', '≈ 760ms', 'grow + draw'], '', 'new'],
  ['anim-search-sweep', 'Search sweep', 'Searching a long document (plays once, then the results list takes over).', ['once', '≈ 560ms', 'slide + fade'], '', 'new'],
  ['anim-split-open', 'Split opens', 'A second window opens beside the first.', ['once', '≈ 680ms', 'grow + slide'], '', 'new'],
];

const sectionHead = (id, title, zh, text) => `<div class="section-head" id="${id}"><h2>${title}<small>${zh}</small></h2><p>${text}</p></div>`;

async function patterns() {
  const section = el(`<section>${sectionHead('patterns', 'Patterns', '纹样',
    'Alpha-mask tiles. One tile serves every theme: the colour is the motif ink, the pattern is the mask. Field motifs use <code>--motif-ink</code> (7% in light), line motifs <code>--motif-ink-strong</code>. They should be felt, not seen; tick “Inspect motifs ×4” to see the geometry.')}<div class="grid-cards"></div></section>`);
  const grid = section.querySelector('.grid-cards');
  for (const [name, size, kind, title, note, fresh] of PATTERNS) {
    const ink = kind === 'field' ? '' : '--swatch-ink: var(--motif-ink-strong);';
    const strip = kind === 'strip' ? `data-kind="strip" style="--m: var(--motif-${name}); --s: ${size}; --h: ${size.split(' ')[1]}; ${ink}"` : `style="--m: var(--motif-${name}); --s: ${size}; ${ink}"`;
    grid.append(el(`<article class="card"><div class="card-head"><h3>${title}${fresh ? ' <em class="new">new</em>' : ''}</h3><code>--motif-${name} · ${size}</code></div>
      <div class="themes">${THEMES.map(([t]) => `<div class="app-shell" data-theme="${t}"><div class="swatch" ${strip}></div></div>`).join('')}</div>
      <p class="note">${note}</p></article>`));
  }
  board.append(section);
}

async function ornaments() {
  const section = el(`<section>${sectionHead('ornaments', 'Ornaments', '装饰',
    'Typographic ornaments from the book trade, drawn to the icon spec (1–1.5 line, round caps, currentColor) with at most one clay touch via <code>--ornament-accent</code>. Never stars, asterisks or sparkles: those mean AI here.')}<div class="grid-cards"></div></section>`);
  const grid = section.querySelector('.grid-cards');
  for (const [name, title, note, width, fresh] of ORNAMENTS) {
    const svg = await load(`ornaments/${name}.svg`);
    const sized = svg.replace('<svg ', `<svg style="width:${width}px;height:auto" `);
    grid.append(el(`<article class="card"><div class="card-head"><h3>${title}${fresh ? ' <em class="new">new</em>' : ''}</h3><code>ornaments/${name}.svg</code></div>
      <div class="themes">${THEMES.map(([t]) => `<div class="app-shell" data-theme="${t}"><div class="theme" style="padding:8px"><div class="orn">${sized}</div></div></div>`).join('')}</div>
      <p class="note">${note}</p></article>`));
  }
  board.append(section);
}

async function artwork() {
  const section = el(`<section>${sectionHead('artwork', 'Artwork', '插画',
    'Margin drawings (style guide §9.1): one line weight, paper fills, one clay touch, a soft ground. The hero is 640 × 320 at a 2px line for large surfaces (welcome desk on wide windows, docs, store art); the spots are 160 × 120 at 1.5px for empty states, settings panes and onboarding.')}</section>`);
  const hero = await load('artwork/hero-reading-desk.svg');
  section.append(el(`<div class="themes">${THEMES.map(([t, label]) => shell(t, `<span class="theme-label">${label}</span><div class="art">${hero}</div>`)).join('')}</div>`));
  const spots = await Promise.all(SPOTS.map(([name]) => load(`artwork/${name}.svg`)));
  section.append(el(`<div class="themes" style="margin-top:12px">${THEMES.map(([t, label]) => shell(t, `<span class="theme-label">${label}</span><div class="spots">${
    SPOTS.map(([, title], index) => `<div class="spot art">${spots[index].replace('<svg ', '<svg style="width:120px;height:auto" ')}<span>${title}</span></div>`).join('')}</div>`)).join('')}</div>`));
  board.append(section);
  const scenes = el(`<section>${sectionHead('scenes', 'Scenes and onboarding', '场景与引导',
    'Larger compositions for the moments with room to breathe: two more heroes, and a three-step onboarding strip (read, annotate, learn) for the first visit or the sample document’s cover.')}<div class="grid-cards wide"></div></section>`);
  for (const [name, title, note] of SCENES) {
    const art = await load(`artwork/${name}.svg`);
    scenes.querySelector('.grid-cards').append(el(`<article class="card"><div class="card-head"><h3>${title} <em class="new">new</em></h3><code>artwork/${name}.svg</code></div>
      <div class="themes">${THEMES.map(([t]) => `<div class="app-shell" data-theme="${t}"><div class="theme"><div class="art">${art}</div></div></div>`).join('')}</div><p class="note">${note}</p></article>`));
  }
  const trio = await Promise.all(ONBOARDING.map(([name]) => load(`artwork/${name}.svg`)));
  scenes.append(el(`<div class="themes" style="margin-top:16px">${THEMES.map(([t, label]) => shell(t, `<span class="theme-label">${label} · onboarding</span><div class="trio">${
    ONBOARDING.map(([, title], index) => `<div class="spot art">${trio[index]}<span>${title}</span></div>`).join('')}</div>`)).join('')}</div>`));
  board.append(scenes);
}

async function animated() {
  const section = el(`<section>${sectionHead('animated', 'Animated', '动态图形',
    'Self-contained SVGs with the shared motion vocabulary (<code>motion/ornaments.next.css</code>) embedded. Each plays once, on a cause, from tokens; every keyframe starts from the hidden state, so with motion reduced the art is simply complete. Only the two loops repeat, and only while work is in progress. Tick “Reduced motion” to check the fallback.')}<div class="grid-cards anim"></div></section>`);
  const grid = section.querySelector('.grid-cards');
  for (const [name, title, note, meta, size, fresh] of ANIMATED) {
    const svg = await load(`animated/${name}.svg`);
    const card = el(`<article class="card${size === 'hero' ? ' span' : ''}"><div class="card-head"><h3>${title}${fresh ? ' <em class="new">new</em>' : ''}</h3><code>animated/${name}.svg</code></div>
      <div class="themes">${THEMES.map(([t]) => `<div class="app-shell" data-theme="${t}"><div class="anim-stage" ${size ? `data-${size}` : ''}>${svg}</div></div>`).join('')}</div>
      <div class="meta">${meta.map((m) => `<span>${m}</span>`).join('')}</div>
      <p class="note">${note}</p><button type="button" class="replay">Replay</button></article>`);
    card.querySelector('.replay').addEventListener('click', () => replay(card));
    grid.append(card);
  }
  board.append(section);
}

function replay(root) {
  for (const stage of root.querySelectorAll('.anim-stage, [data-replay]')) {
    const html = stage.innerHTML;
    stage.innerHTML = '';
    void stage.offsetWidth;
    stage.innerHTML = html;
  }
}

async function applied() {
  const [lozenge, leaves, oxford, crop, corner, bracket, tabs, empty, sheetDraw, drop] = await Promise.all([
    load('animated/anim-rule-unfurl.svg'), load('animated/anim-leaves-unfurl.svg'), load('ornaments/rule-oxford.svg'),
    load('ornaments/crop-marks.svg'), load('ornaments/corner-bookplate.svg'), load('ornaments/margin-bracket.svg'),
    load('ornaments/index-tabs.svg'), load('artwork/empty-recents.svg'), load('animated/anim-sheet-draw.svg'),
    load('artwork/spot-drop.svg'),
  ]);
  const corners = (svg) => ['tl', 'tr', 'bl', 'br'].map((c) => `<span class="corner" data-c="${c}">${svg}</span>`).join('');
  const crops = ['tl', 'tr', 'bl', 'br'].map((c) => `<span class="crop" data-c="${c}">${crop.replace('<svg ', '<svg class="m-converge" ')}</span>`).join('');
  const compositions = [
    ['Welcome desk, first visit', `<div class="w-endpaper"></div><div class="w-greeting">Good evening. What shall we read?</div>
      <div class="w-composer">Drop a PDF or press Ctrl + O</div>
      <div class="w-rule" data-replay>${lozenge}</div>
      <div class="w-empty" data-replay>${sheetDraw.replace('<svg ', '<svg style="width:132px;height:auto" ')}<b>Nothing open yet</b><small>Open a PDF or try the sample</small></div>`],
    ['Outline with dot leaders and index tabs', `<div class="toc"><div class="toc-tabs">${tabs}</div>
      ${[['A document is a system', 1, 0, true], ['Reading order', 1, 1], ['From pixels to structure', 2, 0], ['Layout analysis', 2, 1], ['Retrieval and context', 3, 0], ['A reader in the loop', 4, 0]]
        .map(([label, page, depth, current]) => `<div class="toc-row" data-depth="${depth}" ${current ? 'data-current' : ''}><span>${label}</span><span class="leader"></span><span class="pg">${page}</span></div>`).join('')}</div>`],
    ['End of the document', `<div class="end-page"><i style="width:90%"></i><i style="width:80%"></i><i style="width:86%"></i><i style="width:40%"></i></div>
      <div class="colophon" data-replay>${leaves}<span>End of document · 4 pages</span></div>`],
    ['Dragging a file over the window', `<div class="drop" data-replay>${crops}<div data-replay class="art">${drop.replace('<svg ', '<svg style="width:132px;height:auto" ')}</div><b>Drop to open</b></div>`],
    ['Session-end card: bookplate corners, deckle edge', `<div class="plate">${corners(corner)}<h3>A good session</h3><div class="stat">42 min</div><p>12 pages · 3 notes · 8 new words</p></div>`],
    ['Settings: Oxford rule and margin bracket', `<div class="settings-mock"><div><h3>Reading</h3><div class="oxford">${oxford}</div></div>
      <div class="row"><span>Open documents bar</span><small>Always</small></div><div class="row"><span>Reading lamp</span><small>Follow reading line</small></div>
      <div class="margin-note">${bracket}<span>Whitespace often carries more information than a border.</span></div>
      <div class="ruled">A note on lined paper, aligned to the 24px rhythm…<br>second line</div></div>`],
  ];
  const [medal, vine, banner, seal, spine, thumbs, quote, pilcrow, ruler, shelf, flourish, pageMark] = await Promise.all([
    load('animated/anim-medallion.svg'), load('animated/anim-vine-grow.svg'), load('animated/anim-banner-unfurl.svg'),
    load('animated/anim-seal-press.svg'), load('ornaments/spine-label.svg'), load('ornaments/thumb-index.svg'),
    load('ornaments/quote-mark.svg'), load('ornaments/pilcrow.svg'), load('ornaments/ruler-scale.svg'),
    load('animated/anim-shelf-arrange.svg'), load('ornaments/corner-flourish.svg'), load('ornaments/page-mark.svg'),
  ]);
  compositions.push(
    ['Chapter card: diaper, medallion, vine tailpiece', `<div class="chapter-card" data-replay><div class="medal">${medal}<b>2</b></div>
      <small>Chapter 2</small><h3>From pixels to structure</h3><div class="tail">${vine}</div></div>`],
    ['Finished: ribbon banner, wax seal, vine trail', `<div class="milestone" data-replay><div class="banner">${banner}<b>Finished</b></div>
      <div class="seal">${seal}</div><p>The Architecture of Modern Document Intelligence · 4 pages</p><div class="vine"></div></div>`],
    ['Vocabulary: spine label and thumb index', `<div class="vocab"><div class="cards"><div class="label">${spine}<b>Words · 28</b></div>
      ${[['inference', 'n.', '推断；推理'], ['gutter', 'n.', '（版面）栏间距'], ['provenance', 'n.', '出处；来源']]
        .map(([w, pos, zh]) => `<div class="word"><b>${w}</b><em>${pos}</em><span lang="zh-CN">${zh}</span></div>`).join('')}</div>
      <div class="thumbs">${thumbs}</div></div>`],
    ['Inspector: quote mark, pilcrows, ruler scale', `<div class="parallel"><div class="pq">${quote}Reading order is an inference, not a property of the file.</div>
      <div class="para">${pilcrow}<span>A document is more than the sum of its words.</span></div>
      <div class="para">${pilcrow}<span lang="zh-CN">文档不只是词语的总和。</span></div>
      <div class="rule-ruler">${ruler}</div></div>`],
    ['Library welcome: halftone band and the shelf', `<div class="shelf-band" data-replay><h3>Your shelf</h3>${shelf}</div>`],
    ['About box: laid paper, corner flourishes, bead and reel', `<div class="about">${['tl', 'tr', 'bl', 'br'].map((c) => `<span class="corner" data-c="${c}">${flourish}</span>`).join('')}
      <div class="mark">${pageMark}</div><h3>LexiPDF</h3><p>Version 0.9 · documents stay on this device</p><div class="bead"></div></div>`],
  );
  const section = el(`<section>${sectionHead('applied', 'Applied', '应用示意',
    'Where the motifs go. Each is one small move on a surface that already exists; nothing here adds a panel or a control. Theme:')}
    <div class="applied-switch">${THEMES.map(([t, label], index) => `<button type="button" data-t="${t}" aria-pressed="${index === 0}">${label}</button>`).join('')}
    <button type="button" class="replay" data-replay-all>Replay</button></div>
    <div class="applied">${compositions.map(([title, inner]) => `<div><div class="theme-label" style="margin-bottom:6px;color:#736e67">${title}</div>${shell('light', inner)}</div>`).join('')}</div></section>`);
  section.querySelectorAll('[data-t]').forEach((button) => button.addEventListener('click', () => {
    section.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    section.querySelectorAll('.applied .app-shell').forEach((s) => { s.dataset.theme = button.dataset.t; });
  }));
  section.querySelector('[data-replay-all]').addEventListener('click', () => {
    replay(section);
  });
  board.append(section);
}

function hitTargets() {
  const x = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  const plus = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  const note = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/></svg>';
  const box = (w, h, glyph, g, extra = '') => `<span class="hit-box" style="width:${w}px;height:${h}px;--g:${g}px;${extra}">${glyph}</span>`;
  const cases = [
    ['1 · Tab close', '18 × 18 → 24 visual, 32 hit', box(18, 18, x, 11, '--r:999px'), box(24, 24, x, 14, '--r:999px')],
    ['2 · Tab-bar actions', '24 × 24 → 28 visual, 32 hit', box(24, 24, plus, 14), box(28, 28, plus, 14)],
    ['3 · Selection popover tools', '21 × 26 → 28 visual, 32 hit', box(21, 26, note, 14), box(28, 28, note, 14)],
    ['4 · Settings segments', '25 tall → 32', '<span class="seg-mock" style="--h:25px"><span>Auto</span><span>中文</span><span>EN</span></span>',
      '<span class="seg-mock" style="--h:32px"><span>Auto</span><span>中文</span><span>EN</span></span>'],
    ['5 · Checkbox', '13 → 16, label is the target', '<span class="check-mock" style="--c:13px;--h:16px"><b></b>Sync on launch</span>',
      '<span class="check-mock" data-hit style="--c:16px;--h:32px"><b></b>Sync on launch</span>'],
  ];
  const section = el(`<section>${sectionHead('hit', 'Hit targets', '点击区域',
    'Proposed rule: every control is at least 32 × 32 to the pointer (44 on touch). Where a smaller look is right, keep the look and extend the hit area invisibly (<code>.hit</code>); where the control is cramped, make it bigger. 21 findings with priorities and code locations are in <code>hit-targets/audit.md</code>; these are the five P1s, at 3× (segments and checkbox at 2×).')}
    <div class="hit-legend"><span><i class="bad"></i>Current box</span><span><i></i>Proposed 32px hit area</span></div>
    <div class="hit-grid"></div></section>`);
  const grid = section.querySelector('.hit-grid');
  for (const [title, change, before, after] of cases) {
    const withHit = after.replace('class="hit-box"', 'class="hit-box" data-hit');
    const bad = before.replace(/class="(hit-box|seg-mock|check-mock)"/, 'class="$1" data-bad');
    const scale = /seg-mock|check-mock/.test(before) ? 2 : 3;
    grid.append(el(`<article class="card hit-case"><div class="card-head"><h3>${title}</h3><code>${change}</code></div>
      <div class="hit-pair app-shell" data-theme="light">
        <div class="hit-stage"><div class="scale" style="transform: scale(${scale})">${bad}</div><span class="cap">Now</span></div>
        <div class="hit-stage"><div class="scale" style="transform: scale(${scale})">${withHit}</div><span class="cap">Proposed</span></div></div></article>`));
  }
  board.append(section);
}

document.getElementById('inspect').addEventListener('change', (event) => document.body.classList.toggle('inspect', event.target.checked));
document.getElementById('reduced').addEventListener('change', (event) => {
  if (event.target.checked) document.documentElement.dataset.motion = 'reduced';
  else delete document.documentElement.dataset.motion;
  replay(document);
});

(async () => {
  await patterns();
  await ornaments();
  await artwork();
  await animated();
  await applied();
  hitTargets();
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
})();
