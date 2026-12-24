// Phase 30 Wave B: what the other checks leave out: real touches, high contrast, two panes. Chromium only.
// electron43 access-check.cjs paper.pdf <dist> <shots-dir>, with the paper from make-link-paper.mjs
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'list-')));
app.disableHardwareAcceleration();

async function check() {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const until = async (seen) => { for (let i = 0; i < 100; i++) { const value = seen(); if (value) return value; await wait(50); } throw new Error(`never: ${seen} — so far: ${JSON.stringify(window.__out)}`); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'));
  await wait(700);
  const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  const button = (name, root = document) => [...root.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') || '') || name.test(b.textContent.trim()));
  const type = (input, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); };
  if (!document.querySelector('.right-inspector')) key('|', 'Backslash', { ctrlKey: true, shiftKey: true });
  await until(() => document.querySelector('.right-inspector .index-tabs'));
  const tab = (name) => [...document.querySelectorAll('.right-inspector [role=tab]')].find((el) => name.test(el.textContent)).click();
  tab(/^Notes/);
  (await until(() => button(/^Import PDF notes/))).click();
  await until(() => document.querySelectorAll('.note-card').length > 10 && !document.querySelector('.study-status'));
  await wait(600);
  const out = window.__out = {};
  const page = () => document.querySelector('.reader-scroll'), panel = () => document.querySelector('.inspector-body');
  const cards = () => [...document.querySelectorAll('.note-card')];
  const idOf = (card) => card.dataset.row.slice(5);
  const marks = (id) => [...document.querySelectorAll(`[data-annotation-id="${id}"], .annotation-marker[data-note-id="${id}"]`)];
  const lit = () => [...new Set([...document.querySelectorAll('.annotation-mark[data-linked]')].map((node) => node.dataset.annotationId))];
  const litCards = () => cards().filter((card) => card.dataset.linked).map((card) => cards().indexOf(card));
  const middle = (node) => { const { left, top, width, height } = node.getBoundingClientRect(); return [left + width / 2, top + height / 2]; };
  /** As a pointer would: events go to what is on top at that place. */
  const pointer = (type, x, y, extra) => (document.elementFromPoint(x, y) ?? document.body).dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1, ...extra }));
  const overCard = (card, extra) => { const [x, y] = middle(card); pointer('pointerover', x, y, extra); };
  const awayFromPanel = () => document.querySelector('.study-panel').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
  const overMark = (id, extra) => { const [x, y] = middle(marks(id)[0]); pointer('pointermove', x, y, extra); };
  const awayFromPage = () => { const node = document.querySelector('.pdf-page'); for (const p of document.querySelectorAll('.pdf-page')) p.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' })); return node; };
  const look = (node) => { const on = node.classList.contains('mark-area') || node.matches('.annotation-marker') ? getComputedStyle(node) : getComputedStyle(node, '::before'); return `${on.backgroundColor.replace(/\s/g, '')} scale ${on.scale}`; };
  const after = async (seen, limit = 1000) => { const from = performance.now(); while (performance.now() - from < limit) { if (seen()) return Math.round(performance.now() - from); await new Promise(requestAnimationFrame); } return 'never'; };
  const places = () => `${Math.round(page().scrollTop)} ${Math.round(panel().scrollTop)}`;
  const kinds = [...new Set(cards().map((card) => marks(idOf(card))[0]?.className.match(/mark-(\w+)/)?.[1]).filter(Boolean))];
  out['kinds on the page'] = kinds.join(' ');
  window.__link = { wait, cards, overCard, overMark, idOf, awayFromPanel, awayFromPage, marks, middle, pointer };
  if (window.__shots) return;

  let before = places();
  for (const card of cards().slice(0, 5)) {
    const id = idOf(card), nodes = marks(id), rest = nodes.map(look);
    card.scrollIntoView({ block: 'nearest' }); await wait(120);
    overCard(card);
    const ms = await after(() => lit()[0] === id);
    await wait(200);
    const now = nodes.map(look);
    awayFromPanel();
    await 0; // React draws it right after the event.
    const dark = lit().length === 0;
    await wait(200);
    out[`card: ${nodes[0].className.replace(/annotation-mark(er)?|icon-button/g, '').trim()}`] = { lit: `${ms}ms`, look: rest.map((at, i) => at === now[i] ? 'same' : `${at} → ${now[i]}`), 'dark at once': dark, back: nodes.map(look).join() === rest.join() };
  }
  panel().scrollTop = 0; await wait(100); before = places();
  for (const card of cards().slice(0, 5)) {
    const id = idOf(card), marker = marks(id).find((node) => node.matches('.annotation-marker'));
    if (card.querySelector('.study-card-head').textContent.startsWith('Sticky')) { const [x, y] = middle(marker); pointer('pointermove', x, y); } else overMark(id);
    const ms = await after(() => litCards().length);
    out[`passage ${cards().indexOf(card)}`] = { lit: `${ms}ms`, card: litCards().join(), 'its own': litCards()[0] === cards().indexOf(card) };
    awayFromPage();
    await 0;
    out[`passage ${cards().indexOf(card)}`]['dark at once'] = litCards().length === 0;
    await wait(60);
  }
  out['nothing scrolled'] = places() === before;

  // The margin's own notes, or their ticks where the page leaves less room.
  const item = document.querySelector('.margin-item');
  if (item) {
    const id = item.dataset.marginId, [x, y] = middle(item.querySelector('article, .margin-tick'));
    pointer('pointerover', x, y); await wait(60);
    const from = { mode: item.closest('.page-row').dataset.marginalia, passage: lit()[0] === id, card: idOf(cards()[litCards()[0]] ?? cards()[1]) === id };
    item.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: document.body })); await wait(20);
    from['dark again'] = !lit().length && !litCards().length;
    overCard(cards()[0]); await wait(200); from['a card lights it'] = Boolean(document.querySelector(`.margin-item[data-linked][data-margin-id="${idOf(cards()[0])}"]`));
    awayFromPanel(); await wait(20);
    overMark(id); await wait(200); from['its passage lights it'] = Boolean(document.querySelector(`.margin-item[data-linked][data-margin-id="${id}"]`));
    awayFromPage(); await wait(20);
    out['in the margin'] = from;
  }

  // How often something lights while the pointer only crosses, a card or a passage every 30 ms.
  const crossing = async (act, count, pause) => { let times = 0; const seen = new MutationObserver((list) => { times += list.filter(({ target }) => target.dataset.linked && target.matches('.annotation-mark, .note-card')).length; }); seen.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-linked'] }); for (let i = 0; i < count; i++) { act(i); await wait(pause); } seen.disconnect(); awayFromPanel(); awayFromPage(); await wait(150); return times; };
  const seenCards = () => cards().filter((card) => { const [, y] = middle(card), { top, bottom } = panel().getBoundingClientRect(); return y > top && y < bottom; });
  const visible = seenCards();
  out['crossing Notes, 30ms a card'] = await crossing((i) => overCard(visible[i % visible.length]), 24, 30);
  out['crossing slowly, 300ms a card'] = `${await crossing((i) => overCard(visible[i % visible.length]), 4, 300)} of 4 light`;
  const near = cards().slice(0, 4).map(idOf);
  out['crossing the page, 30ms a mark'] = await crossing((i) => overMark(near[i % 4]), 24, 30);

  // A passage far away.
  const far = cards().at(-1);
  far.scrollIntoView({ block: 'center' }); await wait(200);
  const there = places();
  overCard(far); const ms = await after(() => document.querySelector('.margin-linked')); await wait(200);
  const tick = document.querySelector('.margin-linked')?.getBoundingClientRect(), rail = document.querySelector('.margin-map').getBoundingClientRect();
  const own = [...document.querySelectorAll('.margin-mark[data-kind=annotation]')].at(-1).getBoundingClientRect();
  out['far away: a tick'] = { lit: `${ms}ms`, 'from its mark': tick && +Math.abs(tick.top + tick.height / 2 - own.top - own.height / 2).toFixed(1), size: tick && `${tick.width}×${tick.height}`, 'past the rail': tick && Math.round(rail.left - tick.left), stayed: places() === there };
  awayFromPanel(); out['far away: tick goes at once'] = !document.querySelector('.margin-linked') || (await after(() => !document.querySelector('.margin-linked')));
  panel().scrollTop = 0; await wait(200);

  // When it must not.
  const first = cards()[0], id = idOf(first);
  const dark = async () => { overCard(cards()[0]); await wait(200); const a = lit().length; awayFromPanel(); overMark(id); await wait(200); const b = litCards().length; awayFromPage(); await wait(50); return a + b === 0; };
  overCard(first, { buttons: 1 }); await wait(200); out['dark: a button held'] = !lit().length;
  overCard(first, { pointerType: 'touch' }); await wait(200); out['dark: touch'] = !lit().length;
  const range = document.createRange(); range.selectNodeContents(document.querySelector('.study-panel h3')); getSelection().addRange(range);
  out['dark: text selected'] = await dark(); getSelection().removeAllRanges();
  key('H', 'KeyH', { shiftKey: true }); await wait(500); out['dark: second pass'] = [Boolean(document.querySelector('.margin-map[data-pass]')), await dark()]; key('Escape', 'Escape'); await wait(400);
  tab(/^Vocab/); await wait(300);
  overMark(id); await wait(200); out['dark: Notes closed'] = !lit().length;
  awayFromPage(); tab(/^Notes/); await wait(400);

  // Cost: long tasks while lighting one after another.
  let long = 0, longest = 0;
  const watcher = globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask') && new PerformanceObserver((list) => { for (const { duration } of list.getEntries()) { long++; longest = Math.max(longest, duration); } });
  if (watcher) watcher.observe({ entryTypes: ['longtask'] });
  let gap = 0, last = performance.now(), live = true;
  const beat = () => { if (!live) return; const now = performance.now(); gap = Math.max(gap, now - last); last = now; requestAnimationFrame(beat); }; requestAnimationFrame(beat);
  for (let i = 0; i < 24; i++) { overCard(cards()[i % 6]); await wait(120); }
  live = false; await wait(50);
  awayFromPanel();
  out['24 lit one after another'] = { cards: cards().length, 'long tasks': watcher ? long : 'unknown', longest: Math.round(longest), 'longest frame': `${Math.round(gap)}ms` };
  out['reduced motion'] = reduced;
  return out;
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const base = resolve(dist);
  const server = createServer((req, res) => {
    if (req.url === '/fixture') return res.end(readFileSync(file));
    const url = req.url.split('?')[0];
    const path = resolve(base, `.${url === '/' ? '/index.html' : url}`);
    if (!path.startsWith(base + sep)) return res.writeHead(403).end();
    res.setHeader('Content-Type', { '.mjs': 'text/javascript', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }[extname(path)] ?? 'application/octet-stream');
    createReadStream(path).on('error', () => res.writeHead(404).end()).pipe(res);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const win = new BrowserWindow({ width: 1280, height: 860, show: false, webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'check' } });
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', (details) => { if (details.level === 'error') console.error('page:', details.message); });
  await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
  if (shots) {
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(`window.__shots = true; (${check.toString()})()`);
    const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
    const at = (code) => js(`(() => { const [x, y] = __link.middle(${code}); return { x: Math.round(x), y: Math.round(y) }; })()`);
    const state = () => js(`(() => ({ passages: document.querySelectorAll('.annotation-mark[data-linked]').length, card: [...document.querySelectorAll('.note-card')].findIndex((c) => c.dataset.linked), ticks: document.querySelectorAll('.margin-linked').length }))()`);
    const say = (name, value) => console.log(name.padEnd(44), JSON.stringify(value));
    const shoot = async (name, rect) => writeFileSync(join(shots, `${name}.png`), (await win.webContents.capturePage(rect)).toPNG());
    const press = (key, code, more) => js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', code: '${code}', bubbles: true, cancelable: true, ...${JSON.stringify(more ?? {})} }))`);
    const move = async (to) => { win.webContents.sendInputEvent({ type: 'mouseMove', ...to }); await wait(300); };
    const cdp = win.webContents.debugger;
    cdp.attach('1.3');
    const first = '__link.marks(__link.idOf(__link.cards()[0]))[0]';

    // High contrast.
    await cdp.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: 'dark' }] });
    await wait(400);
    say('high contrast is on', await js(`matchMedia('(forced-colors: active)').matches`));
    await move({ x: 600, y: 700 }); await shoot('contrast-rest');
    await move(await at('__link.cards()[0]')); await shoot('contrast-card');
    await move(await at(first)); await shoot('contrast-passage');
    await js(`__link.cards().at(-1).scrollIntoView({ block: 'center' })`); await wait(200);
    await move(await at('__link.cards().at(-1)')); await shoot('contrast-far'); say('high contrast: a card far away', await state());
    await js(`document.querySelector('.inspector-body').scrollTop = 0`);
    await cdp.sendCommand('Emulation.setEmulatedMedia', { features: [] });

    // Two panes of one paper.
    await move({ x: 600, y: 700 });
    await press('w', 'KeyW', { altKey: true }); await press('v', 'KeyV'); await wait(1500);
    say('split: panes', await js(`document.querySelectorAll('.window-pane').length`));
    const places = () => js(`[...document.querySelectorAll('.reader-scroll')].map((n) => Math.round(n.scrollTop)).join()`);
    const before = await places();
    await move(await at('__link.cards()[0]')); say('split: on a card', await state()); await shoot('split-card');
    await move(await at(`[...document.querySelectorAll('.annotation-mark.mark-highlight')].at(-1)`)); say('split: on a passage', await state());
    await js(`__link.cards().at(-1).scrollIntoView({ block: 'center' })`); await wait(200);
    await move(await at('__link.cards().at(-1)')); say('split: on a card far away', await state());
    await js(`(async () => { const row = document.querySelector('.reader-scroll'); row.scrollTop = row.scrollHeight * .875; await __link.wait(900); })()`);
    await move({ x: 600, y: 30 }); await move(await at('__link.cards().at(-1)')); say('  and in view in one pane', { ...await state(), 'pane, passage': await js(`(() => { const id = __link.idOf(__link.cards().at(-1)); return [...document.querySelectorAll('.reader-scroll')].map((pane) => { const v = pane.getBoundingClientRect(), m = pane.querySelector('[data-annotation-id="' + id + '"]')?.getBoundingClientRect(); return [Math.round(v.top), Math.round(v.bottom), m ? Math.round(m.top) : null]; }); })()`) });
    say('split: scrolled by pointing', [before, await places()]);

    // Real touches: drag down the list from a card, tap a passage.
    await move({ x: 600, y: 30 });
    await cdp.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await js(`document.querySelectorAll('.inspector-body').forEach((n) => { n.scrollTop = 0; })`); await wait(300);
    const touch = (type, points) => cdp.sendCommand('Input.dispatchTouchEvent', { type, touchPoints: points });
    await js(`window.__types = []; addEventListener('pointerdown', (e) => __types.push(e.pointerType), true); window.__lit = 0; new MutationObserver((l) => { __lit += l.filter(({ target }) => target.dataset.linked && target.matches('.annotation-mark, .note-card')).length; }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-linked'] })`);
    const card = await at(`__link.cards()[1].querySelector('.study-quote')`);
    await touch('touchStart', [card]);
    for (let y = 0; y < 90; y += 15) { await touch('touchMove', [{ x: card.x, y: card.y - y }]); await wait(40); }
    await touch('touchEnd', []); await wait(500);
    say('touch: list dragged by', await js(`Math.round(document.querySelector('.inspector-body').scrollTop)`));
    const mark = await at(first);
    await touch('touchStart', [mark]); await wait(60); await touch('touchEnd', []); await wait(400);
    say('touch: pointer types, times anything lit', [await js('__types.join()'), await js('__lit')]);
    await press('Escape', 'Escape');
    await cdp.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false });
    await js(`document.querySelector('.inspector-body').scrollTop = 0`); await wait(300);
  } else {
    const result = await win.webContents.executeJavaScript(`(${check})()`);
    for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(36), JSON.stringify(seen));
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
