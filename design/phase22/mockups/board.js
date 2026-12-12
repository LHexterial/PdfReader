/* Phase 22 review board. Inlines the real asset files and icon data so currentColor and the theme variables apply. */
// Load the icon data as a module from a blob URL: python's http.server serves .mjs with a MIME type browsers refuse.
const iconSource = await fetch('../icons/icons.mjs').then((r) => r.text());
const { icons } = await import(URL.createObjectURL(new Blob([iconSource], { type: 'text/javascript' })));

const THEMES = [['light', 'Paper', 'white'], ['sepia', 'Sepia', 'sepia'], ['dark', 'Dark', 'night']];
const cache = new Map();
const load = (path) => {
  if (!cache.has(path)) cache.set(path, fetch('../assets/' + path).then((r) => r.text()));
  return cache.get(path);
};
const kebab = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name].node
  .map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${kebab(k)}="${v}"`).join(' ')}/>`).join('')}</svg>`;
const shell = (theme, inner, label) => `<div class="app-shell theme" data-theme="${theme}"><span class="theme-label">${label}</span>${inner}</div>`;
const themes = (fn) => `<div class="themes">${THEMES.map(([t, label, paper]) => shell(t, fn(t, paper), label)).join('')}</div>`;
const section = (id, title, zh, intro, body) =>
  `<section id="${id}"><div class="section-head"><h2>${title}<small>${zh}</small></h2><p>${intro}</p></div>${body}</section>`;
const board = document.querySelector('.board');

// Inline glyph SVGs are fetched once and reused; strip the XML title so the board doesn't repeat tooltips.
const glyphs = {};
for (const g of ['context-primary', 'known-tick', 'thumb-cut', 'level-rule']) glyphs[g] = (await load(`glyphs/${g}.svg`)).replace(/<title>.*?<\/title>/s, '');
const tick = (cls = 'known-tick') => glyphs['known-tick'].replace('<svg ', `<svg class="${cls}" aria-hidden="true" `).replace('<path ', '<path pathLength="1" ');
const ribbon = glyphs['context-primary'].replace('<svg ', '<svg class="context-primary" aria-hidden="true" ');

/* ── Icons ───────────────────────────────────────────────────────────────────────────────────────────────── */
const iconCards = Object.entries(icons).map(([name, { zh, en, use }]) => `
  <article class="card">
    <div class="card-head"><h3>${en} · ${zh}</h3><code>icons/svg/${kebab(name)}.svg</code></div>
    ${themes(() => `<div class="icon-row"><span class="i16">${icon(name)}</span><span class="i20">${icon(name)}</span><span class="i24">${icon(name)}</span><span class="icon-chip">${icon(name)} ${en}</span></div>`)}
    <p class="note"><b>Used in</b> ${use}. Import as <code>${name}</code> from <code>LexiIconsPhase22.tsx</code>.</p>
  </article>`).join('');

/* ── Glyphs ──────────────────────────────────────────────────────────────────────────────────────────────── */
const GLYPHS = [
  ['context-primary', 'Main-context ribbon', 'Replaces the star in card detail: a 10 × 14 ribbon notch before the chip text of the sentence chosen as the word’s main context. Colour --context-primary-ink.', 'x3'],
  ['known-tick', 'Pencil tick', 'Drawn beside a word for ~650 ms after “I know this” (K), then fades with the word’s suggested gloss. 16 × 12, --known-tick-ink. Animated twin: animated/anim-known-tick.svg.', 'x3'],
  ['thumb-cut', 'Thumb cut', 'One fore-edge cut, 20 × 28. The A–Z jump bar is built in CSS from the same geometry (components/thumb-index.next.css); this file is the reference and the source for exports.', 'x3'],
  ['level-rule', 'Reading-level rule', 'Reference drawing at 97 %: hairline from 85 % to 100 %, band ticks at 95 and 98, clay marker. Built in CSS in the app (components/level-rule.next.css).', ''],
];
const glyphCards = GLYPHS.map(([file, title, note, scale]) => `
  <article class="card">
    <div class="card-head"><h3>${title}</h3><code>assets/glyphs/${file}.svg</code></div>
    ${themes(() => `<div class="art ${scale}" style="min-height:100px">${glyphs[file]}</div>`)}
    <p class="note">${note}</p>
  </article>`).join('');

/* ── Artwork ─────────────────────────────────────────────────────────────────────────────────────────────── */
const ART = [
  ['empty-glossary', 'Empty glossary', 'Outline › Glossary with no terms. 120 × 90 in the panel; one line “Terms you add or that the document defines appear here.” and a quiet “Add a term” button.'],
  ['spot-known-words', 'Known words', 'Settings › Vocabulary › Known words, above the import controls, and in the import summary dialog. 160 × 120.'],
  ['spot-words-first', 'Words to know first', 'Preview mode (W5): the intro and end cards. The end card uses the animated twin, once.'],
];
const artCards = await Promise.all(ART.map(async ([file, title, note]) => {
  const svg = await load(`artwork/${file}.svg`);
  return `<article class="card"><div class="card-head"><h3>${title}</h3><code>assets/artwork/${file}.svg</code></div>
    ${themes(() => `<div class="art">${svg}</div>`)}<p class="note">${note}</p></article>`;
}));

/* ── Animated ────────────────────────────────────────────────────────────────────────────────────────────── */
const ANIM = [
  ['anim-known-tick', 'Known tick, drawn', 'm-draw over --dur-3 (240 ms), --ease-enter. Plays once when K or “I know this” is pressed.', 'x3'],
  ['anim-words-first', 'Words to know first, drawn', 'Page fades (--i 0), lines grow in three staggers, underlines, the link, then the slip slides in from the left (--i 6). ≈ 840 ms. Plays once on the preview end card.', ''],
];
const animCards = await Promise.all(ANIM.map(async ([file, title, note, scale]) => {
  const svg = await load(`animated/${file}.svg`);
  return `<article class="card" data-replay><div class="card-head"><h3>${title}</h3><code>assets/animated/${file}.svg</code></div>
    ${themes(() => `<div class="art ${scale} replay-target">${svg}</div>`)}<p class="note">${note}</p><button class="replay" type="button">Replay</button></article>`;
}));

/* ── Components ──────────────────────────────────────────────────────────────────────────────────────────── */
const SENT = 'The committee questioned the <span class="cloze-gap" role="img" aria-label="Blank, 10 letters, starts with p"><span class="cloze-fill">provenance</span></span> of the letters before it agreed to publish them.';
const SENT_REVEALED = SENT.replace('class="cloze-gap" role="img" aria-label="Blank, 10 letters, starts with p"', 'class="cloze-gap" data-revealed');
const grades = (verdict) => `<div class="review-grades">${[['1', 'Again', '1m'], ['2', 'Hard', '6m'], ['3', 'Good', '1d'], ['4', 'Easy', '4d']]
  .map(([g, l, t]) => `<button class="review-grade${g === verdict ? ' cloze-verdict' : ''}" data-grade="${g}"><span>${l}</span><small>${t}</small></button>`).join('')}</div>`;
const clozeFront = () => `<div class="review-card"><p class="cloze-hint">p · 10 letters</p><p class="cloze-sentence">${SENT}</p></div>
  <button class="button review-show" type="button">Show answer <kbd>Space</kbd></button>`;
const clozeBack = () => `<div class="review-card"><p class="cloze-hint">p · 10 letters</p><p class="cloze-sentence">${SENT_REVEALED}</p>
  <div class="cloze-meaning"><p class="review-meaning">来源；出处</p><p class="review-note">the place of origin or earliest known history of something</p></div>
  <div class="context-chips"><span class="context-chip">${ribbon}<span>Letters of a Lost Decade · p. 14</span></span><span class="context-chip"><span>Museum Ethics · p. 3</span></span></div></div>${grades()}`;
const clozeTyped = () => `<div class="review-card"><p class="cloze-hint">p · 10 letters</p><p class="cloze-sentence">${SENT_REVEALED}</p>
  <input class="cloze-field" value="provenence" aria-label="Your answer">
  <p class="cloze-typed">provenen<del>c</del>e → proven<b>a</b>nce · one letter off</p></div>${grades('2')}`;

const page = (paper) => `<div class="page" data-paper="${paper}" data-terms="on">
  Questions of <span class="w">provenance<span class="gloss-chip">出处</span></span> are rarely settled by a single document. The
  archive’s <span class="w">ledgers<span class="word-mark" data-kind="suggest"></span><span class="gloss-chip gloss-suggest">账簿</span></span> record
  each <span class="w">accession<span class="term-mark"></span></span> by date, but the earlier
  <span class="w">inventories<span class="word-mark" data-kind="suggest"></span><span class="gloss-chip gloss-suggest">清单</span></span> were often
  copied by hand, and a careless clerk could <span class="w">conflate<span class="word-mark" data-kind="suggest"></span><span class="gloss-chip gloss-suggest">混为一谈</span></span> two
  <span class="w">accessions<span class="term-mark"></span></span> made in the same week.</div>`;

const popover = () => `<div class="popover"><div class="word">conflate</div><div class="meaning">v. 合并；混为一谈 — combine two or more texts, ideas into one</div>
  <footer><button class="button quiet" type="button">Save <kbd>S</kbd></button><button class="button quiet" type="button">${icon('WordKnown')} I know this <kbd>K</kbd></button></footer></div>`;

const WORDS = ['abeyance', 'accession', 'archive', 'blandish', 'cadastral', 'codex', 'conflate', 'curate', 'demesne', 'deed', 'entail', 'escheat', 'folio', 'gloss'];
const GROUPS = ['A–C', 'D–F', 'G–I', 'J–L', 'M–O', 'P–R', 'S–U', 'V–Z'];
const thumbIndex = (current = 1) => `<div class="vlist"><ul>${WORDS.map((w, n) => `<li>${w}<small>${n % 3 ? 'learning' : 'new'}</small></li>`).join('')}</ul>
  <nav class="thumb-index" aria-label="Jump to letter"><span class="thumb-index-current" style="--cut-y: ${current}; --cuts-offset: 18px"></span>
  ${GROUPS.map((g, n) => `<button class="thumb-cut" type="button" aria-label="${g}" ${n === current ? 'aria-current="true"' : ''} ${n === 3 ? 'disabled' : ''}>${g[0]}</button>`).join('')}</nav></div>`;

const level = (pct, band, animate = false) => {
  const x = (Math.min(100, Math.max(85, pct)) - 85) / 15 * 120;
  return `<div class="level-row"><span class="level-band">${band}<small>${pct}% of words known</small></span>
    <div class="level-rule" role="meter" aria-valuemin="85" aria-valuemax="100" aria-valuenow="${Math.max(85, pct)}" aria-valuetext="${band}, ${pct} percent of words known"><span class="level-tick" style="--at: 95"></span><span class="level-tick" style="--at: 98"></span>
    <span class="level-marker" style="--level-x: ${x}px" ${animate ? 'data-animate' : ''}></span></div></div>`;
};

const glossaryRows = `<div class="tabs"><span>Contents</span><span aria-selected="true">Glossary</span></div><ul class="glossary-list">
  <li class="glossary-letter">A</li>
  <li class="glossary-row"><p class="glossary-term">accession</p><span class="glossary-pages">p. 2, 7, 14</span><p class="glossary-def">An object formally added to a collection, with its record.</p><span class="glossary-source">from p. 2</span></li>
  <li class="glossary-row" data-editing><input class="glossary-field term" value="appraisal" aria-label="Term"><span class="glossary-pages">p. 9</span>
    <textarea class="glossary-field" aria-label="Definition" style="grid-column: 1 / -1">Deciding which records are worth keeping.</textarea></li>
  <li class="glossary-letter">P</li>
  <li class="glossary-row"><p class="glossary-term">provenance</p><span class="glossary-pages">p. 1, 14</span><p class="glossary-def">The chain of ownership of an object since its making.</p>
    <span class="glossary-outdated">The passage this came from has changed.</span></li></ul>`;
const glossaryEmpty = async () => `<div class="tabs"><span>Contents</span><span aria-selected="true">Glossary</span></div>
  <div class="illustrated-empty">${(await load('artwork/empty-glossary.svg')).replace('<svg ', '<svg class="empty-illustration" ')}<p>Terms you add or that the document defines appear here.</p>
  <div class="illustrated-empty-actions"><button class="button" type="button">${icon('Glossary')} Add a term</button></div></div>`;
const termPeek = () => `<div style="position: relative; height: 150px"><div class="term-peek" style="top: 0; left: 0"><p class="glossary-term">accession</p>
  <p class="glossary-def">An object formally added to a collection, with its record.</p><footer><span>Defined on p. 2</span><span>3 uses</span></footer></div></div>`;
const emptyGlossary = await glossaryEmpty();

const components = `
  <h3 class="sub-head">Cloze card · front, back, typed answer (W2)</h3>
  ${themes(() => `<div class="raised" style="padding:0; background: none; box-shadow: none; display: grid; gap: 12px">${clozeFront()}</div>`)}
  ${themes(() => `<div style="display:grid; gap:12px">${clozeBack()}</div>`)}
  ${themes(() => `<div style="display:grid; gap:12px">${clozeTyped()}</div>`)}
  <h3 class="sub-head">Word marks on the page · saved, suggested, glossary term with G on (W3, W4)</h3>
  ${themes((t, paper) => page(paper) + `<div class="page-legend"><span><b>出处</b> saved</span><span><b>账簿</b> suggested</span><span><b>accession</b> term (dashed)</span></div>`)}
  <h3 class="sub-head">Lookup popover footer · I know this (W3)</h3>
  ${themes(popover)}
  <h3 class="sub-head">Vocabulary list with the thumb index (W2)</h3>
  ${themes(() => thumbIndex(1))}
  <h3 class="sub-head">Document details · reading level (W3)</h3>
  ${themes(() => `<div class="surface">${level(97, 'Comfortable')}${level(91, 'Stretching')}${level(99, 'Easy')}
    <div class="level-row"><span class="level-band">Not enough text yet</span><div class="level-rule" data-empty></div></div></div>`)}
  <h3 class="sub-head">Glossary panel · rows and inline edit, empty state, term peek (W4)</h3>
  ${themes(() => `<div class="panel">${glossaryRows}</div>`)}
  ${themes(() => `<div class="panel">${emptyGlossary}</div>`)}
  ${themes(termPeek)}`;

/* ── Motion specs: each card replays its own demo ─────────────────────────────────────────────────────────── */
const MOTION = [
  { id: 'cloze-reveal', title: 'Cloze reveal', cls: '.cloze-fill, .cloze-meaning', trigger: 'Show answer (Space)',
    timing: 'word: ink-stroke --dur-3 --ease-enter · meaning: rise 6px --dur-3 --ease-enter, delay --stagger × 2', reduced: 'Word and meaning appear at once',
    demo: () => clozeBack() },
  { id: 'cloze-verdict', title: 'Typed-answer verdict', cls: '.cloze-verdict::after', trigger: 'Enter in the answer field',
    timing: 'scaleX 0 → 1 from the left, --dur-2 --ease-enter', reduced: 'Underline shown at once', demo: () => grades('3') },
  { id: 'chip-out', title: 'Context chip removed', cls: '.context-chip[data-state="leaving"]', trigger: 'Remove (×) on a context',
    timing: 'float-away --dur-2 × --exit-factor (112 ms) --ease-exit; remove node on animationend', reduced: 'Removed at once',
    demo: () => `<div class="context-chips"><span class="context-chip">${ribbon}<span>Letters of a Lost Decade · p. 14</span></span><span class="context-chip" data-leave><span>Museum Ethics · p. 3</span></span></div>`,
    play: (root) => { const c = root.querySelector('[data-leave]');
      const reduced = document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) { c.remove(); return; }
      c.addEventListener('animationend', () => c.remove(), { once: true }); requestAnimationFrame(() => c.setAttribute('data-state', 'leaving')); } },
  { id: 'thumb-slide', title: 'Thumb cut follows scroll', cls: '.thumb-index-current', trigger: 'List scroll crosses a letter group',
    timing: 'transition transform --dur-2 --ease-standard (retargets mid-way)', reduced: 'Jumps', demo: () => thumbIndex(0),
    play: (root) => { const cur = root.querySelector('.thumb-index-current'); [2, 5, 7, 1].forEach((y, n) => setTimeout(() => cur.style.setProperty('--cut-y', y), 120 + n * 500)); } },
  { id: 'suggest-in', title: 'Suggested glosses appear', cls: '.gloss-suggest[data-state="entering"]', trigger: 'Page marks ready (after text layer)',
    timing: 'opacity --dur-3 --ease-standard, all at once (no stagger)', reduced: 'Shown at once',
    demo: (paper) => page(paper).replaceAll('gloss-chip gloss-suggest"', 'gloss-chip gloss-suggest" data-state="entering"') },
  { id: 'known', title: 'I know this', cls: '.gloss-suggest[data-state="known"], .known-tick', trigger: 'K, or “I know this” in the popover',
    timing: 'tick m-draw --dur-3 --ease-enter · hold --dur-3 · tick and gloss fade --dur-3 × exit, --ease-exit (≈ 650 ms)', reduced: 'Gloss and tick removed at once',
    demo: (paper) => `<div class="page" data-paper="${paper}" style="padding-top: 32px">A careless clerk could <span class="w">conflate<span class="word-mark" data-kind="suggest"></span><span class="gloss-chip gloss-suggest">混为一谈</span></span> two accessions.</div>`,
    play: (root) => { const w = root.querySelector('.w'); requestAnimationFrame(() => {
      w.querySelector('.gloss-chip').setAttribute('data-state', 'known');
      w.querySelector('.word-mark').setAttribute('data-state', 'known');
      w.insertAdjacentHTML('beforeend', tick());
      Object.assign(w.lastElementChild.style, { left: 'calc(100% + 2px)', top: '50%', marginTop: '-6px' });
    }); } },
  { id: 'level-in', title: 'Reading-level marker', cls: '.level-marker[data-animate]', trigger: 'Document details opens, once per document per session',
    timing: 'translateX 0 → estimate, --dur-4 --ease-enter', reduced: 'Marker shown at its place', demo: () => `<div class="surface">${level(97, 'Comfortable', true)}</div>` },
  { id: 'peek', title: 'Term peek', cls: '.term-peek', trigger: 'Hover a term for 300 ms, or Enter in the glossary',
    timing: 'float-rise --dur-2 --ease-enter; leaves with float-away --dur-2 × exit', reduced: 'Appears at once', demo: termPeek },
  { id: 'sentence-swap', title: 'Another sentence', cls: '.cloze-sentence[data-state]', trigger: 'C on a cloze card with ≥ 2 contexts',
    timing: 'out: opacity --dur-2 × exit --ease-exit · in: opacity --dur-2 --ease-standard; the gap does not move', reduced: 'Swaps at once',
    demo: () => `<div class="review-card"><p class="cloze-hint">p · 10 letters</p><p class="cloze-sentence">${SENT}</p></div>`,
    play: (root) => { const s = root.querySelector('.cloze-sentence');
      const swap = () => { s.innerHTML = 'Its <span class="cloze-gap" role="img" aria-label="Blank, 10 letters, starts with p"><span class="cloze-fill">provenance</span></span> was traced through three dealers’ ledgers.'; s.setAttribute('data-state', 'entering'); };
      // The app swaps on animationend, or at once when motion is reduced (no animation runs).
      if (document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
      s.addEventListener('animationend', swap, { once: true }); requestAnimationFrame(() => s.setAttribute('data-state', 'leaving')); } },
];
const motionCards = MOTION.map((m) => `
  <article class="card" data-motion-id="${m.id}">
    <div class="card-head"><h3>${m.title}</h3><code>${m.cls}</code></div>
    <div class="motion-stage">${themes((t, paper) => `<div class="motion-demo" data-paper-mode="${paper}">${m.demo(paper)}</div>`)}</div>
    <div class="motion-spec"><dl><dt>Trigger</dt><dd>${m.trigger}</dd><dt>Timing</dt><dd>${m.timing}</dd><dt>Reduced</dt><dd>${m.reduced}</dd></dl>
    <button class="replay" type="button">Replay</button></div>
  </article>`).join('');

/* ── Contrast ────────────────────────────────────────────────────────────────────────────────────────────── */
const contrastRows = await fetch('../tokens/contrast.json').then((r) => r.json());
const swatch = (c) => `<i style="background:${c}"></i><code>${c}</code>`;
const contrast = `<table><thead><tr><th>Where</th><th>Pair</th><th>Foreground</th><th>Background</th><th>Ratio</th><th>Target</th></tr></thead><tbody>
  ${contrastRows.map((r) => `<tr><td>${r.group}</td><td>${r.pair}</td><td class="sw">${swatch(r.fg)}</td><td class="sw">${swatch(r.bg)}</td>
  <td class="${r.pass ? '' : 'fail'}">${r.ratio.toFixed(2)}</td><td>${r.target}:1</td></tr>`).join('')}</tbody></table>`;

board.innerHTML = [
  section('icons', 'Icons', '图标', 'Six concept icons on the lucide grid (24, stroke 1.75, round). Shown at 16, 20 and 24 px and in a quiet button. Sparkles stays reserved for AI content.', `<div class="grid-cards">${iconCards}</div>`),
  section('glyphs', 'Glyphs', '小符号', 'Small marks that live inside components. They take currentColor or a named Phase 22 token; none is a decoration on its own.', `<div class="grid-cards">${glyphCards}</div>`),
  section('artwork', 'Artwork', '插图', 'Margin drawings, 160 × 120, 1.5px line, one clay touch, ground shadow. Same family as the Phase 17 empty states and Phase 18 spots.', `<div class="grid-cards">${artCards.join('')}</div>`),
  section('animated', 'Animated', '动画插图', 'Drawn once, on a cause, from the hidden state. Embedded Phase 18 motion CSS; reduced motion shows the finished drawing.', `<div class="grid-cards">${animCards.join('')}</div>`),
  section('components', 'Components', '组件', 'Phase 22 surfaces built from the component stylesheets with the real tokens. The page excerpt uses the paper mode that matches each theme.', components),
  section('motion', 'Motion', '动效', 'Every Phase 22 motion with its trigger, timing and reduced-motion fallback. Use Slow ×4 to inspect easing; Reduced motion to check fallbacks.', `<div class="grid-cards motion-grid">${motionCards}</div>`),
  section('contrast', 'Contrast', '对比度', 'Generated by tools/contrast.py from the values in tokens/phase22.next.css. Text 4.5:1, meaningful marks 3:1.', contrast),
].join('');

/* Replay: re-render the demo (restarts CSS animations), then run its scripted part if any. */
board.addEventListener('click', (event) => {
  const button = event.target.closest('.replay');
  if (!button) return;
  const card = button.closest('.card');
  const m = MOTION.find((x) => x.id === card.dataset.motionId);
  if (m) {
    card.querySelectorAll('.motion-demo').forEach((demo) => { demo.innerHTML = m.demo(demo.dataset.paperMode); m.play?.(demo); });
  } else {
    card.querySelectorAll('.replay-target').forEach((target) => { const svg = target.firstElementChild; target.replaceChildren(svg.cloneNode(true)); });
  }
});
// Scripted demos play once on load too.
document.querySelectorAll('[data-motion-id]').forEach((card) => {
  const m = MOTION.find((x) => x.id === card.dataset.motionId);
  if (m.play) card.querySelectorAll('.motion-demo').forEach((demo) => m.play(demo));
});

document.getElementById('reduced').addEventListener('change', (e) => { document.documentElement.dataset.motion = e.target.checked ? 'reduced' : 'full'; });
document.getElementById('slow').addEventListener('change', (e) => document.body.classList.toggle('slow', e.target.checked));
document.querySelectorAll('.page-legend b').forEach((b) => b.setAttribute('lang', 'zh'));
