/* Phase 23 review board. Inlines the kit's icons, art and component CSS in three themes, embeds full screens from
 * frame.html, and replays every motion. Strings come from ../copy/strings.md (English). */

// Python's http.server lets the browser cache stylesheets: reload the repo's CSS so the board shows the files on disk.
await Promise.all([...document.querySelectorAll('link[rel="stylesheet"]')].filter((link) => !link.href.includes('node_modules'))
  .map((link) => new Promise((resolve) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', resolve, { once: true });
    link.href = `${link.href.split('?')[0]}?v=${Date.now()}`;
  })));

const S = {};
for (const line of (await fetch('../copy/strings.md').then((r) => r.text())).split('\n')) {
  const m = line.match(/^\| `([^`]+)`(?: \*\([^)]*\)\*)? \| (.*) \| (.*) \|$/);
  if (m) S[m[1]] = m[2];
}
const t = (key, params = {}) => S[key].replace(/\{(\w+)\}/g, (_, name) => params[name] ?? `{${name}}`);

const kebab = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const draw = (node) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${node
  .map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${kebab(k)}="${v}"`).join(' ')}/>`).join('')}</svg>`;
const { icons } = await import(URL.createObjectURL(new Blob([await fetch('../icons/icons.mjs').then((r) => r.text())], { type: 'text/javascript' })));
const I = (name) => draw(icons[name].node);
const text = (path) => fetch(path).then((r) => r.text());

const THEMES = [['light', 'Paper'], ['sepia', 'Sepia'], ['dark', 'Dark']];
const themes = (fn) => `<div class="themes">${THEMES.map(([theme, label]) => `<div class="app-shell theme" data-theme="${theme}"><span class="theme-label">${label}</span>${fn(theme)}</div>`).join('')}</div>`;
const section = (id, title, zh, intro, body) => `<section id="${id}"><div class="section-head"><h2>${title}<small>${zh}</small></h2><p>${intro}</p></div>${body}</section>`;
const spec = (rows) => `<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const board = document.querySelector('.board');

/* ── Screens ─────────────────────────────────────────────────────────────────────────────────────────────── */
const SCENES = [
  ['desk', 'Desk with the Library link', 'Recent reading keeps its rows (at most 5); “Library · 23 →” replaces the count once the library holds ≥ 4 documents. L opens the Library from the desk.'],
  ['library', 'Library · All', 'The hero shelf (Phase 18, unlocked) on the All tab only, ≥ 760px. Pinned cards carry the clay lozenge, the card’s one clay mark. Ghost cards are flat, at 55 %, with a hatched thumbnail.'],
  ['library-grid', 'Library · grid, a collection', 'No hero on collection tabs. Larger drawn thumbnails; the counts line is dropped; titles wrap to two lines.'],
  ['library-search', 'Library · searching', 'Cards that match by content show a one-line serif snippet (96px rows). Name matches show none.'],
  ['library-select', 'Selection and Collections…', 'Three selected: the selection bar takes the toolbar’s row (same 40px). Collections… shows mixed state where only some selected documents are in a collection.'],
  ['library-tabs', 'Collections: drop and add', 'A card dragged over “NLP course” lights the 2px clay drop rule. “+” unrolls an inline field in the tab row (Enter saves, Esc cancels).'],
  ['library-ghost', 'Not on this device', 'The filter is pressed (Phase 17 recessed state). A PDF dragged over a ghost card shows the desk’s drop signal: hatch and crop marks.'],
  ['library-log', 'Reading log', 'A popover from the card menu (bottom sheet on narrow windows). Device-local sessions, newest first, 20 at most before Show all.'],
  ['library-empty', 'An empty collection', 'The one drawing in this view: empty-collection (no hero on collection tabs).'],
  ['palette-commands', 'Palette · Commands', 'Opened with Ctrl/⌘ + K: today’s palette, plus the scope row. New actions: Search everything, Open library, Library › each collection.'],
  ['palette-everything', 'Palette · Everything', 'Ctrl/⌘ + Shift + F. 880px wide with a 320px preview on windows ≥ 1100px. Your words first: notes, then words, terms, bookmarks, headings, documents, full text.'],
  ['palette-expanded', 'Palette · Show all', 'Show all expands the group in place; the new rows rise in, six staggers at most.'],
  ['palette-ghost', 'Palette · a result not on this device', 'The preview shows the stored page text and the crosshatch strip; Enter offers to open the file.'],
  ['palette-empty', 'Palette · nothing found', 'Says why: full text is off, with a way to turn it on.'],
  ['palette-recent', 'Palette · recent searches', 'An empty query in a desk scope lists the last 8 searches (device-local) and a way to clear them.'],
];
const screens = `<form class="screen-controls" id="screen-controls">
  <fieldset><legend>Theme</legend>${THEMES.map(([v, l], i) => `<label><input type="radio" name="theme" value="${v}" ${i ? '' : 'checked'}>${l}</label>`).join('')}</fieldset>
  <fieldset><legend>Language</legend><label><input type="radio" name="locale" value="en" checked>English</label><label><input type="radio" name="locale" value="zh-CN">中文</label></fieldset>
  <fieldset><legend>Window</legend>${[1440, 1024, 760].map((w, i) => `<label><input type="radio" name="width" value="${w}" ${i ? '' : 'checked'}>${w}</label>`).join('')}</fieldset>
</form><div class="screens">${SCENES.map(([id, title, note]) => `<article class="screen" data-scene="${id}">
  <div class="screen-viewport"><iframe title="${title}" loading="lazy"></iframe></div>
  <h3>${title}</h3><p>${note}</p><a target="_blank" rel="noopener">Open full size</a></article>`).join('')}</div>`;

/* ── Icons ───────────────────────────────────────────────────────────────────────────────────────────────── */
const iconCards = Object.entries(icons).map(([name, { zh, en, use }]) => `<article class="card">
  <div class="card-head"><h3>${en} · ${zh}</h3><code>icons/svg/${kebab(name)}.svg</code></div>
  ${themes(() => `<div class="icon-row"><span class="i14">${I(name)}</span><span class="i16">${I(name)}</span><span class="i24">${I(name)}</span><span class="i48">${I(name)}</span><span class="icon-chip">${I(name)} ${en}</span></div>`)}
  <p class="note"><b>Used in</b> ${use}. Import as <code>${name}</code>.</p></article>`).join('');

/* ── Art ─────────────────────────────────────────────────────────────────────────────────────────────────── */
const ART = [
  ['glyphs/pin-lozenge.svg', 'Pin lozenge', '10 × 10, --pin-ink. Beside a pinned card’s menu button (list) or at its top-left (grid). The card’s one clay mark. Exported to ornaments/art/pin-lozenge.svg.', 'x4'],
  ['glyphs/ghost-thumb.svg', 'Ghost thumbnail (reference)', 'The desk’s drawn thumbnail with its back sheet dashed and its front sheet hatched. Built in CSS (library-card.next.css); not exported.', 'x3'],
  ['artwork/empty-collection.svg', 'Empty collection', 'A shelf between bookends, the first book still to come, a clay label. 132 × 99 in the Library panel. Exported as EmptyCollectionIllustration.', ''],
  ['artwork/spot-text-index.svg', 'Full-text index', 'A card catalogue with one clay card raised. Settings › Reading › Search index, 120 × 90, above the switch. Exported to ornaments/art/spot-text-index.svg.', ''],
];
const artCards = (await Promise.all(ART.map(async ([path, title, note, scale]) => {
  const svg = (await text(`../assets/${path}`)).replace(/<title>.*?<\/title>/s, '');
  return `<article class="card"><div class="card-head"><h3>${title}</h3><code>assets/${path}</code></div>${themes(() => `<div class="art ${scale}">${svg}</div>`)}<p class="note">${note}</p></article>`;
}))).join('');
const shelfSvg = (await text('../export/ornaments/art/library-shelf.svg'));
const hero = `<article class="card wide" data-replay><div class="card-head"><h3>Library hero: the shelf fills (Phase 18 hero-library-shelf, animated)</h3><code>assets/animated/anim-library-shelf.svg → ornaments/art/library-shelf.svg</code></div>
  ${themes(() => `<div class="art replay-target"><span class="ornament" data-ornament="library-shelf">${shelfSvg}</span></div>`)}
  ${spec([['Plays', 'The first time the Library opens holding ≥ 3 documents (ornament memory id <code>library-shelf</code>); every later visit mounts it with <code>still</code>.'],
    ['Sequence', 'Shelf grows (--i 0), books rise left to right in five beats (--i 1–5), the stack lands, the leaning book settles, the clay volume drops in last (--i 6). ≈ 840 ms.'],
    ['Reduced', 'Finished drawing at once.'], ['Placement', '640 × 240 slot, reserved height, All tab only, hidden ≤ 760px. aria-hidden.']])}
  <button class="replay" type="button">Replay</button></article>`;

/* ── Motion ──────────────────────────────────────────────────────────────────────────────────────────────── */
const lozenge = (await text('../export/ornaments/art/pin-lozenge.svg')).trim();
const pin = (state) => lozenge.replace('<svg ', `<svg class="library-pin" ${state ? `data-state="${state}"` : ''} aria-hidden="true" `);
const miniCard = (name, { pinState, ghost, state, snippet } = {}) => `<div class="library-card" role="option" aria-selected="false" ${ghost ? 'data-ghost' : ''} ${state ? `data-state="${state}"` : ''} data-flip-key="${name}">
  <span class="recent-thumb" data-sheets="2" aria-hidden="true"><span class="recent-thumb-front"><i></i><i></i><i></i></span>${ghost ? '<span class="library-thumb-hatch"></span>' : ''}</span>
  <span class="library-card-text"><strong class="library-card-title">${name}</strong><span class="library-card-meta">${ghost ? t('library.notHere') : `${t('library.progress', { percent: '62%' })} · ${t('library.timeOnDevice', { time: t('library.durationMinutes', { minutes: 40 }) })}`}</span>${snippet ?? ''}</span>
  ${pinState !== undefined ? pin(pinState) : '<span></span>'}<span></span></div>`;
const tabsDemo = (opts = {}) => `<div class="collection-tabs-row"><div class="index-tabs collection-tabs" role="tablist">
  ${[['all', 'All', 23], ['thesis', 'Thesis', 8], ['nlp', 'NLP course', 5]].map(([id, label, n]) => `<button class="index-tab collection-tab" role="tab" aria-selected="${id === 'all'}" ${opts.drop === id ? 'data-drop="valid"' : ''}><span class="index-tab-label">${label}</span><span class="collection-tab-count">${n}</span><i class="collection-tab-drop"></i></button>`).join('')}
  ${opts.adding ? '<input class="collection-tab-new" data-state="entering" value="Survey papers" aria-label="New collection name">' : ''}</div></div>`;
const rows = (state) => ['…label smoothing improves calibration…', '…we employ label smoothing with ε = 0.1…', '…the temperature of label smoothing…']
  .map((s, i) => `<div class="palette-option desk-row" role="option" ${state ? `data-state="${state}" style="--row-index: ${i}"` : ''}><span class="desk-row-lead">${I('TextIndex')}</span><span class="desk-row-main"><span class="desk-row-snippet">${s.replace('label smoothing', '<mark>label smoothing</mark>')}</span></span><span class="desk-row-folio">Attention · p. ${8 + i}</span></div>`).join('');

const MOTION = [
  ['Desk ↔ Library', () => `<div class="demo library-view" data-state="entering"><strong class="library-card-title">${t('library.title')}</strong>${miniCard('Attention Is All You Need.pdf')}</div>`,
    [['Selector', '.library-view[data-state="entering"], .welcome-shell[data-state="entering"]'], ['Trigger', 'Library link, L on the desk, palette; ← Desk or Esc back'], ['Motion', 'fade in · --dur-3 · --ease-standard; the outgoing view is removed at once (no overlap, CLS 0)'], ['Reduced', 'Swaps at once']]],
  ['Pin', () => `<div class="demo">${miniCard('Attention Is All You Need.pdf', { pinState: 'setting' })}</div>`,
    [['Selector', '.library-pin[data-state="setting"]'], ['Trigger', 'P, menu Pin, selection bar Pin'], ['Motion', 'scale .4 → 1, rotate −45° → 0, fade · --dur-3 · --ease-enter. The card then moves to the pinned group by FLIP.'], ['Reduced', 'Appears']]],
  ['Unpin', () => `<div class="demo">${miniCard('Attention Is All You Need.pdf', { pinState: 'leaving' })}</div>`,
    [['Selector', '.library-pin[data-state="leaving"]'], ['Motion', 'scale → .6, fade · --dur-2 × exit · --ease-exit; remove on animationend'], ['Reduced', 'Gone at once']]],
  ['Drop rule on a tab', () => `<div class="demo" data-toggle-drop>${tabsDemo()}</div>`,
    [['Selector', '.collection-tab[data-drop="valid"] .collection-tab-drop'], ['Trigger', 'dragenter of a library card (not for All, not for Pinned, not when every dragged card is already in it)'], ['Motion', 'opacity transition · --dur-1 · --ease-standard'], ['Reduced', 'Same (an opacity step)']]],
  ['New collection', () => `<div class="demo">${tabsDemo({ adding: true })}</div>`,
    [['Selector', '.collection-tab-new[data-state="entering"]'], ['Trigger', '+ or the menu’s New collection'], ['Motion', 'clip-path unroll left → right · --dur-2 · --ease-enter'], ['Reduced', 'Appears']]],
  ['Card reflow (sort, filter, pin)', () => `<div class="demo" data-flip>${['A Survey of RAG.pdf', 'Attention Is All You Need.pdf', 'Thinking, Fast and Slow.pdf'].map((n) => miniCard(n)).join('')}</div>`,
    [['How', 'useFlipItems(listRef, order, 2, true) from src/utils/slidingIndicator.ts: cards that stay translate from their old place, new ones rise in'], ['Motion', '--dur-2 · tokens via animateMotion; only mounted (visible) cards move'], ['Leaving', 'Cards that leave a filtered list are removed at once (brief R9)'], ['Reduced', 'Jumps']]],
  ['Remove (Undo pending)', () => `<div class="demo">${miniCard('The Elements of Typographic Style.pdf', { state: 'leaving' })}</div>`,
    [['Selector', '.library-card[data-state="leaving"]'], ['Trigger', 'Delete, menu Remove from library: the card leaves, the toast offers Undo; the removal is written when the toast closes (brief R10)'], ['Motion', 'float-away · --dur-2 × exit · --ease-exit'], ['Reduced', 'Gone at once']]],
  ['A ghost gets its file back', () => `<div class="demo">${miniCard('Deep Residual Learning for Image Recognition.pdf', { ghost: true, state: 'reattached' })}</div>`,
    [['Selector', '.library-card[data-state="reattached"] .library-thumb-hatch'], ['Trigger', 'The dropped or opened file’s hash matches the card'], ['Motion', 'hatch fades · --dur-3 · --ease-exit; then the card re-renders as cached and the reader opens'], ['Reduced', 'Hatch gone at once']]],
  ['Reading log', () => `<div class="demo reading-log" style="width:auto;max-height:none"><ol class="reading-log-rows" data-state="entering">${['Fri 12 Dec · 21:40 · 38 min', 'Thu 11 Dec · 08:15 · 22 min', 'Tue 9 Dec · 22:05 · 17 min'].map((r) => `<li><time>${r}</time></li>`).join('')}</ol></div>`,
    [['Selector', '.reading-log-rows[data-state="entering"]'], ['Motion', 'The popover uses the app’s presence (float-rise); its rows unroll downwards · clip-path · --dur-3 · --ease-enter'], ['Reduced', 'Appears']]],
  ['Scope change', () => `<div class="demo"><div class="palette-results" data-scope-changed>${rows()}</div></div>`,
    [['Selector', '.palette-results[data-scope-changed]'], ['Trigger', 'Tab / Shift + Tab, or a click on a scope'], ['Motion', 'The width swaps at once; the indicator slides (useSlidingIndicator, duration 2); the list fades in · --dur-2'], ['Reduced', 'Swaps']]],
  ['Show all', () => `<div class="demo"><div class="palette-results">${rows('entering')}</div></div>`,
    [['Selector', '.desk-row[data-state="entering"]'], ['Motion', 'float-rise · --dur-2 · --ease-enter · delay --row-index × --stagger (index capped at 5)'], ['Reduced', 'Appears']]],
  ['Preview settles', () => `<div class="demo desk-preview" style="border:0"><div class="desk-preview-body" data-state="ready"><blockquote class="desk-preview-text">During training, we employed <mark>label smoothing</mark> of value 0.1.</blockquote></div></div>`,
    [['Selector', '.desk-preview-body[data-state="ready"]'], ['Trigger', 'The selected row has been still for 120 ms and its crop or text is ready'], ['Motion', 'fade · --dur-2 · --ease-standard'], ['Reduced', 'Appears']]],
];
const motionCards = MOTION.map(([title, demo, rowsSpec], i) => `<article class="card" data-replay data-demo="${i}">
  <div class="card-head"><h3>${title}</h3></div>${themes(() => `<div class="replay-target">${demo()}</div>`)}${spec(rowsSpec)}<button class="replay" type="button">Replay</button></article>`).join('');

/* ── Contrast ────────────────────────────────────────────────────────────────────────────────────────────── */
const contrast = await fetch('../tokens/contrast.json').then((r) => r.json());
const table = `<table><thead><tr><th>Where</th><th>Pair</th><th>Foreground</th><th>Background</th><th>Ratio</th><th>Target</th></tr></thead><tbody>${contrast.map((r) => `<tr>
  <td>${r.group}</td><td>${r.pair}</td><td class="sw"><i style="background:${r.fg}"></i>${r.fg}</td><td class="sw"><i style="background:${r.bg}"></i>${r.bg}</td>
  <td class="${r.pass ? '' : 'fail'}">${r.ratio.toFixed(2)}</td><td>${r.target}</td></tr>`).join('')}</tbody></table>`;

board.innerHTML = [
  section('screens', 'Screens', '界面', 'Each screen is frame.html, the real app.css plus this kit, at a real window width, so the kit’s media queries apply. Pick a theme, a language and a width.', screens),
  section('icons', 'Icons', '图标', '24 grid, stroke 1.75, round caps, no fills. Shown at 14 (--icon-sm), 16 (--icon-md), 24 and 48. Lucide supplies the rest: LibraryBig, LayoutGrid, List, ArrowUpDown, Ellipsis, Plus, Columns2.', `<div class="grid-cards">${iconCards}</div>`),
  section('art', 'Glyphs and art', '小图形与插画', 'Margin drawings: 160 × 120, 1.5px line, one clay touch, ground shadow. One drawing per view.', `<div class="grid-cards">${hero}${artCards}</div>`),
  section('motion', 'Motion', '动效', 'Every effect plays once, on a cause, on tokens only, with a reduced-motion fallback. Use Slow ×4 to judge the easing.', `<div class="grid-cards">${motionCards}</div>`),
  section('contrast', 'Contrast', '对比度', `${contrast.length} pairs from tools/contrast.py: text 4.5:1, meaningful marks 3:1. Every pair passes.`, table),
].join('');

/* ── Behaviour ───────────────────────────────────────────────────────────────────────────────────────────── */
const controls = document.getElementById('screen-controls');
function loadScreens() {
  const form = new FormData(controls);
  const width = Number(form.get('width'));
  const height = width === 760 ? 1000 : width === 1024 ? 768 : 900;
  for (const screen of document.querySelectorAll('.screen')) {
    const url = `frame.html?scene=${screen.dataset.scene}&theme=${form.get('theme')}&locale=${form.get('locale')}`;
    const viewport = screen.querySelector('.screen-viewport');
    const frame = screen.querySelector('iframe');
    const scale = viewport.clientWidth / width;
    viewport.style.height = `${Math.round(height * scale)}px`;
    Object.assign(frame.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` });
    frame.src = url;
    screen.querySelector('a').href = url;
  }
}
controls.addEventListener('change', loadScreens);
addEventListener('resize', () => requestAnimationFrame(loadScreens));
loadScreens();

function flip(container) {
  const cards = [...container.querySelectorAll('.library-card')];
  const before = new Map(cards.map((c) => [c, c.getBoundingClientRect().top]));
  container.append(cards[0]);
  const dur = parseFloat(getComputedStyle(container).getPropertyValue('--dur-2')) || 160;
  const reduced = document.documentElement.dataset.motion === 'reduced';
  for (const c of cards) {
    const dy = before.get(c) - c.getBoundingClientRect().top;
    if (dy && !reduced) c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: dur, easing: getComputedStyle(container).getPropertyValue('--ease-standard').trim() });
  }
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('.replay');
  if (!button) return;
  const card = button.closest('[data-replay]');
  for (const target of card.querySelectorAll('.replay-target')) {
    if (target.querySelector('[data-flip]')) { flip(target.querySelector('[data-flip]')); continue; }
    const drop = target.querySelector('[data-toggle-drop] .collection-tab:nth-child(3)');
    if (drop) { drop.toggleAttribute('data-drop'); if (drop.hasAttribute('data-drop')) drop.dataset.drop = 'valid'; continue; }
    target.innerHTML = target.innerHTML;
  }
});
document.getElementById('slow').addEventListener('change', (e) => document.body.classList.toggle('slow', e.target.checked));
document.getElementById('reduced').addEventListener('change', (e) => {
  if (e.target.checked) document.documentElement.dataset.motion = 'reduced';
  else delete document.documentElement.dataset.motion;
});
