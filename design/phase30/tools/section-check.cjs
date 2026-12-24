// Phase 30 Wave B: how sections unfold and close. electron43 section-check.cjs paper.pdf <dist> [shots-dir]
// The paper needs an abstract, and eight chapters of four sections with two parts under each first one. firefox-check.mjs runs the same check() in Firefox.
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'list-')));
app.disableHardwareAcceleration();

async function seed() {
  const db = await new Promise((done, fail) => { const open = indexedDB.open('lexipdf-db'); open.onsuccess = () => done(open.result); open.onerror = () => fail(open.error); });
  const store = db.transaction('vocab', 'readwrite').objectStore('vocab');
  ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].forEach((word, i) => {
    const now = Date.now() - i * 60_000;
    const contexts = ['One', 'Two', 'Three'].map((name, n) => ({ id: `${word}-${n}`, documentName: `${name}.pdf`, pageNumber: n + 1, sentence: `The ${word} is here.`, wordStart: 4, wordLength: word.length, source: 'saved', addedAt: now, primary: n === 0 }));
    store.put({ id: word, word, normalized: word, summaryZh: `Meaning of ${word}`, createdAt: now, updatedAt: now, contexts }, word);
  });
  await new Promise((done) => { store.transaction.oncomplete = done; });
  db.close();
}

async function check() {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const until = async (seen) => { for (let i = 0; i < 100; i++) { const value = seen(); if (value) return value; await wait(50); } throw new Error(`never: ${seen} — so far: ${JSON.stringify(window.__out)}`); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let slow = 1, started = [];
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    started.push(this);
    return animate.call(this, frames, { ...options, duration: options.duration * slow });
  };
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
  if (!document.querySelector('.left-sidebar')) key('\\', 'Backslash', { ctrlKey: true });
  if (!document.querySelector('.right-inspector')) key('|', 'Backslash', { ctrlKey: true, shiftKey: true });
  await until(() => document.querySelector('.left-sidebar .index-tabs') && document.querySelector('.right-inspector .index-tabs'));
  await wait(500);
  const tab = (name) => [...document.querySelectorAll('[role=tab]')].find((el) => name.test(el.getAttribute('aria-label') || el.textContent));
  /**
   * Follows things by name every frame. `first`: how far any was from its old place in the first frame that shows the change.
   * `step`: the largest move between two frames, and how long those were apart. `back`: how far anything went against its own direction.
   */
  const watch = async (things, act, span = 230) => {
    const read = () => { const at = { t: performance.now(), tops: {} }; for (const [name, top] of Object.entries(things())) if (top !== null) at.tops[name] = top; return at; };
    const before = read(), frames = [before];
    started = [];
    let live = true;
    // After the paint: a size watcher may still correct a frame between its animation callbacks and its paint.
    const tick = () => { if (live) setTimeout(() => { if (live) frames.push(read()); requestAnimationFrame(tick); }); };
    requestAnimationFrame(tick);
    await act();
    await wait(span * (reduced ? 1 : slow));
    live = false;
    const last = read();
    let step = 0, gap = 0, back = 0, went = 0;
    for (const name in last.tops) {
      const path = frames.concat(last).filter(({ tops }) => name in tops).map(({ t, tops }) => ({ t, y: tops[name] }));
      if (!(name in before.tops)) continue;
      const whole = path.at(-1).y - path[0].y;
      went = Math.max(went, Math.abs(whole));
      path.forEach((at, i) => { if (!i) return; const by = at.y - path[i - 1].y; if (Math.abs(by) > step) { step = Math.abs(by); gap = at.t - path[i - 1].t; } if (by * Math.sign(whole) < 0) back = Math.max(back, Math.abs(by)); });
    }
    return { step: +step.toFixed(1), in: `${Math.round(gap)}ms`, went: +went.toFixed(1), back: +back.toFixed(1), animated: started.length, left: document.querySelector('.reader-sidebar').parentElement.getAnimations({ subtree: true }).filter((a) => a.effect?.target?.closest('.reader-sidebar') && !a.animationName && a.playState === 'running').length };
  };
  const within = (selector, name) => () => {
    const box = document.querySelector(selector)?.closest('.scroll-area')?.getBoundingClientRect();
    return Object.fromEntries([...document.querySelectorAll(selector)].flatMap((node) => { const { top, bottom, height } = node.getBoundingClientRect(); return height && bottom > box.top && top < box.bottom ? [[name(node), top]] : []; }));
  };
  const out = window.__out = {};
  tab(/^Outline/).click(); await until(() => document.querySelector('.outline-panel')); await wait(400);
  const label = (node) => node.querySelector('.outline-label').textContent;
  const row = (name) => [...document.querySelectorAll('.outline-row')].find((node) => label(node) === name);
  const rows = () => { const at = within('.outline-row', label)(); const mark = document.querySelector('.outline-marker'); if (mark.dataset.ready) at.marker = mark.getBoundingClientRect().top; return at; };
  const fold = (name) => row(name).querySelector('.icon-button').click();
  const scroller = (node) => document.querySelector(node).closest('.scroll-area');
  // A hidden window sends no focus events, so the pointer's are sent by hand.
  const reach = (node) => node.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerId: 1 }));
  window.__sect = { reach, tab, wait, until, key, button, row, fold, slow: (n) => { slow = n; } };
  if (window.__shots) return;
  /** The marker stays on its row in every frame. */
  const marked = () => { const mark = document.querySelector('.outline-marker'), on = document.querySelector('.outline-row[data-current="true"]'); return mark.dataset.ready && on ? Math.abs(mark.getBoundingClientRect().top - on.getBoundingClientRect().top) : 0; };
  let apart = 0;
  const together = (things) => () => { apart = Math.max(apart, marked()); return things(); };
  row('Chapter 3').querySelector('.outline-link').click(); await wait(1500);
  scroller('.outline-panel').scrollTop = 0; await wait(200);
  out['close a branch, full speed'] = await watch(rows, () => fold('Chapter 1'), 400);
  fold('Chapter 1'); await wait(500);
  slow = 6;
  out['close a branch'] = await watch(together(rows), () => fold('Chapter 1'));
  out['open it'] = await watch(together(rows), () => fold('Chapter 1'));
  out['a branch in a branch, close'] = await watch(together(rows), () => fold('Section 1.1'));
  out['a branch in a branch, open'] = await watch(together(rows), () => fold('Section 1.1'));
  out['close, open again half-way'] = await watch(together(rows), async () => { fold('Chapter 1'); await wait(70 * slow); fold('Chapter 1'); }, 260);
  out['open, close again half-way'] = await watch(together(rows), async () => { fold('Chapter 1'); await wait(200 * slow); fold('Chapter 1'); await wait(70 * slow); fold('Chapter 1'); }, 260);
  fold('Chapter 1'); await wait(250 * slow);
  out['two branches, one after another'] = await watch(together(rows), async () => { fold('Chapter 1'); await wait(60 * slow); fold('Chapter 2'); }, 260);
  out['  marker off its row by, at most'] = +apart.toFixed(1);
  fold('Chapter 2'); fold('Chapter 1'); await wait(250 * slow);
  scroller('.outline-panel').scrollTop = 1e6; await wait(200);
  out['close the last branch, at the end'] = await watch(rows, () => fold('Chapter 8'));
  out['open it, at the end'] = await watch(rows, () => fold('Chapter 8'));

  // Words: the first word has contexts and more words below; the last has nothing below.
  if (window.__words !== false) {
    tab(/^Vocab/).click();
    (await until(() => document.querySelectorAll('.vocab-scope button')[1])).click();
    await until(() => document.querySelectorAll('.vocab-card').length === 5); await wait(400);
    const word = (card) => card.querySelector('h3').textContent;
    const cards = within('.vocab-card', word);
    const card = (name) => [...document.querySelectorAll('.vocab-card')].find((node) => word(node) === name);
    const contexts = (name) => card(name).querySelector('.context-toggle').click();
    // As with a pointer: it reaches the button a little before the press.
    reach(card('alpha').querySelector('.context-toggle')); await wait(300);
    let empty = 0;
    out['contexts, first time'] = await watch(() => { if (card('alpha').querySelector('.contexts-pending')) empty++; return cards(); }, () => contexts('alpha'));
    out['  frames without contents'] = empty;
    out['contexts, close'] = await watch(cards, () => contexts('alpha'));
    out['contexts, open and close at once'] = await watch(cards, async () => { contexts('alpha'); await wait(70 * slow); contexts('alpha'); }, 260);
    scroller('.vocab-card').scrollTop = 1e6; await wait(200);
    out['contexts of the last word'] = await watch(cards, () => contexts('epsilon'));
    scroller('.vocab-card').scrollTop = 1e6; await wait(200);
    out['close them, at the end'] = await watch(cards, () => contexts('epsilon'));
  }

  // Document details: the first press comes without the pointer having been there, so its overview loads late.
  tab(/^Notes/).click(); await wait(400);
  const toggle = () => document.querySelector('.details-toggle');
  const foot = () => ({ header: toggle().getBoundingClientRect().top });
  const size = () => document.querySelector('.document-details').offsetHeight;
  out['details, first time'] = await watch(foot, async () => { toggle().click(); await until(() => document.querySelector('.paper-overview')); }, 420);
  out['  its size'] = size();
  const parts = () => ({ ...foot(), ...within('.paper-overview > *', (node) => node.className || node.tagName)() });
  const abstract = () => document.querySelector('.overview-disclosure').click();
  if (document.querySelector('.overview-disclosure')) {
    out['abstract, open'] = await watch(foot, abstract);
    out['abstract, close'] = await watch(foot, abstract);
  } else out['abstract, open'] = 'NONE FOUND';
  out['details, close'] = await watch(foot, () => toggle().click());
  out['  picture left behind'] = document.querySelectorAll('.document-details > [inert]').length;
  out['details, open again'] = await watch(foot, () => toggle().click());
  out['details, close and open half-way'] = await watch(foot, async () => { toggle().click(); await wait(70 * slow); toggle().click(); }, 260);
  slow = 1;
  started = [];
  document.querySelector('.right-inspector').style.width = '260px'; await wait(300);
  out['panel resized: animations'] = started.length;
  document.querySelector('.right-inspector').style.width = '';
  out['room above is given back'] = document.querySelector('.inspector-body').style.marginBottom || 'yes';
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
  await win.webContents.executeJavaScript(`(${seed})()`);
  await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
  if (shots) {
    // Part-way, in each theme.
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(`window.__shots = true; (${check.toString()})()`);
    const shoot = async (name, x) => writeFileSync(join(shots, `${name}.png`), (await win.webContents.capturePage({ x, y: 30, width: 370, height: 820 })).toPNG());
    const pause = (at, act = '') => js(`(async () => { ${act} window.__all = document.getAnimations().filter((a) => a.effect?.target?.closest?.('.reader-sidebar') && !a.animationName && !a.transitionProperty); for (const a of __all) { a.pause(); a.currentTime = ${at}; } await __sect.wait(180); return __all.length; })()`);
    const press = "document.querySelector('.details-toggle').click(); await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));";
    const go = () => js(`(async () => { for (const a of __all) a.play(); await __sect.wait(500); })()`);
    await js(`(async () => { __sect.tab(/^Vocab/).click(); (await __sect.until(() => document.querySelectorAll('.vocab-scope button')[1])).click(); await __sect.until(() => document.querySelectorAll('.vocab-card').length === 5); await __sect.wait(400); })()`);
    for (const theme of ['light', 'sepia', 'dark']) {
      await js(`(async () => { document.documentElement.dataset.theme = '${theme}'; document.querySelector('.app-shell').dataset.theme = '${theme}'; await __sect.wait(600); __sect.fold('Section 1.1'); await __sect.wait(500); __sect.reach(document.querySelector('.context-toggle')); await __sect.wait(300); __sect.fold('Section 1.1'); document.querySelector('.context-toggle').click(); })()`);
      await pause(45); await shoot(`branch-${theme}`, 0); await shoot(`contexts-${theme}`, 910); await go();
      await js(`document.querySelector('.context-toggle').click()`);
      await pause(45); await shoot(`contexts-close-${theme}`, 910); await go();
      await js(`(async () => { __sect.reach(document.querySelector('.details-toggle')); await __sect.wait(900); })()`);
      await pause(45, press); await shoot(`details-${theme}`, 910); await go(); await shoot(`details-open-${theme}`, 910);
      await pause(45, press); await shoot(`details-close-${theme}`, 910); await go();
    }
  } else {
    const result = await win.webContents.executeJavaScript(`(${check})()`);
    for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(36), JSON.stringify(seen));
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
