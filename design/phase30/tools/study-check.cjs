// Phase 30 Wave B: how notes, words and a word's contexts go and come back. electron43 study-check.cjs paper.pdf <dist> [shots-dir]
// The paper carries nine highlights of its own: three on page 1, one on 2, two on 3, one on 4, two on 5. firefox-check.mjs runs the same check() in Firefox.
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
  // Slower motion: a jump then shows between two frames, and an ordinary step doesn't look like one.
  let slow = 1, started = 0;
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) { if (this.closest('.study-panel')) started++; return animate.call(this, frames, typeof options === 'object' ? { ...options, duration: options.duration * slow } : options); };
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'));
  await wait(700);
  const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  const button = (name, root = document) => [...root.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') || '') || name.test(b.textContent.trim()));
  const tab = (name) => [...document.querySelectorAll('[role=tab]')].find((el) => name.test(el.textContent)).click();
  const type = (input, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); };
  if (!document.querySelector('.right-inspector')) key('|', 'Backslash', { ctrlKey: true, shiftKey: true });
  await until(() => document.querySelector('.right-inspector'));
  tab(/^Notes/);
  (await until(() => button(/^Import PDF notes/))).click();
  await until(() => document.querySelectorAll('.note-card').length === 9 && !document.querySelector('.study-status'));
  await wait(300);
  let scroller = document.querySelector('.inspector-body');
  const list = () => [...document.querySelectorAll('.study-panel [data-row]')];
  const names = () => list().map((row) => row.dataset.row);
  const cards = () => [...document.querySelectorAll('.study-card[data-row]')];
  const undo = () => button(/^Undo$/).click();
  const view = () => scroller.getBoundingClientRect();
  const read = () => {
    const { top, bottom } = view(), at = {};
    for (const row of document.querySelectorAll('.study-panel [data-row], .study-panel [inert]')) {
      const box = row.getBoundingClientRect();
      if (box.bottom > top && box.top < bottom) at[row.dataset.row ?? `gone:${row.className}`] = { y: box.top, o: +getComputedStyle(row).opacity };
    }
    return at;
  };
  /** Every frame of a change: the largest step any row takes between two frames, and what the leaving row does. */
  const watch = async (act, span) => {
    const before = read(), frames = [before];
    started = 0;
    let live = true;
    const tick = () => { if (live) { frames.push(read()); requestAnimationFrame(tick); } };
    requestAnimationFrame(tick);
    await act();
    await wait(span * (reduced ? 1 : slow));
    live = false;
    let step = 0, total = 0;
    frames.forEach((frame, i) => { if (i) for (const id in frame) if (!id.startsWith('gone:') && frames[i - 1][id]) step = Math.max(step, Math.abs(frame[id].y - frames[i - 1][id].y)); });
    const after = frames.at(-1);
    for (const id in after) if (before[id]) total = Math.max(total, Math.abs(after[id].y - before[id].y));
    const gone = frames.map((frame) => Object.entries(frame).find(([id]) => id.startsWith('gone:'))?.[1]).filter(Boolean);
    const settled = list().every((row) => !row.getAnimations().length && getComputedStyle(row).opacity === '1') && !document.querySelector('.study-panel [inert]');
    return { step: +step.toFixed(1), total: +total.toFixed(1), frames: frames.length, animated: started, gone: gone.length ? `${gone[0].o.toFixed(2)}→${gone.at(-1).o.toFixed(2)}` : null, settled, rows: list().length };
  };
  const out = window.__out = {};
  window.__list = {};
  const pages = () => names().filter((id) => id.startsWith('page:')).join(' ');
  const removeNote = (n) => button(/^Delete /, cards()[n]).click();
  const settle = async (n) => { await until(() => cards().length === n); await wait(300 * slow); };
  out['note, full speed'] = await watch(() => removeNote(1), 450);
  await wait(200); undo(); await settle(9);
  slow = 6;
  const order = names().join();
  out['one of three on a page'] = await watch(() => removeNote(0), 260);
  out['undo'] = await watch(undo, 260);
  scroller.scrollTop = 0; await wait(100);
  scroller.scrollTop = cards()[3].getBoundingClientRect().top - view().top - 60; await wait(200);
  out['a page\'s only note'] = await watch(() => removeNote(3), 260);
  out['its heading went too'] = !names().includes('page:2');
  out['undo, heading returns'] = await watch(undo, 260);
  out['same order as before'] = names().join() === order;
  out['two, one after another'] = await watch(async () => { removeNote(3); await until(() => cards().length === 8); await wait(60 * slow); removeNote(4); }, 320);
  undo(); await settle(8);
  scroller.scrollTop = 0; await wait(100);
  out['filter by text'] = await watch(async () => { type(document.querySelector('.study-panel input[type=search]'), 'Note 5'); await wait(150); type(document.querySelector('.study-panel input[type=search]'), ''); await wait(100); }, 200);
  slow = 1;
  // Words: five, with three contexts each. "gamma" is the third most recent.
  // A highlight made with Notes open: select a line on page 1 and choose a colour.
  scroller.scrollTop = 0; document.querySelectorAll('.pdf-page')[0].scrollIntoView({ block: 'start' }); await wait(600);
  out['new highlight'] = await watch(async () => {
    const line = document.querySelectorAll('.pdf-page')[0].querySelectorAll('.textLayer span')[8];
    const press = line.getBoundingClientRect();
    line.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: press.left + 2, clientY: press.top + 4, button: 0, pointerId: 1 }));
    const range = document.createRange(); range.selectNodeContents(line);
    getSelection().removeAllRanges(); getSelection().addRange(range);
    const at = line.getBoundingClientRect(), up = { bubbles: true, clientX: at.right - 4, clientY: at.top + 4, button: 0, pointerId: 1 };
    line.dispatchEvent(new PointerEvent('pointerup', up)); line.dispatchEvent(new MouseEvent('mouseup', up));
    (await until(() => button(/^Highlight /, document.querySelector('.selection-note-tools') ?? document.createElement('i')))).click();
    const edge = await until(() => document.querySelector('.note-card[data-fresh]'));
    window.__edge = getComputedStyle(edge, '::before').animationName;
    const drawn = getComputedStyle(edge, '::before');
    window.__edge += `, ${drawn.width} wide at ${drawn.left} moved ${drawn.translate}, card border ${getComputedStyle(edge).borderInlineStartWidth}`;
    document.documentElement.dataset.delights = 'off';
    window.__plain = `${getComputedStyle(edge, '::before').animationName}, edge ${getComputedStyle(edge).borderInlineStartColor}`;
    delete document.documentElement.dataset.delights;
  }, 500);
  out['its edge is drawn by'] = window.__edge;
  out['with delightful touches off'] = window.__plain;
  tab(/^Vocab/);
  (await until(() => document.querySelectorAll('.vocab-scope button')[1])).click();
  await until(() => cards().length === 5);
  scroller = document.querySelector('.inspector-body');
  await wait(400);
  const word = (name) => cards().find((card) => card.querySelector('h3').textContent === name);
  const wordOrder = () => cards().map((card) => card.querySelector('h3').textContent).join(' ');
  const open = async (name) => { word(name).querySelector('.context-toggle').click(); await until(() => word(name).querySelector('.context-chip')); await wait(250); };
  const removeContext = async (name, n) => {
    word(name).querySelectorAll('.context-chip .popover-trigger')[n].click();
    (await until(() => [...document.querySelectorAll('.context-menu-panel button')].find((item) => /^Remove/.test(item.textContent)))).click();
  };
  const contexts = (name) => word(name).querySelectorAll('.context-chip').length;
  slow = 6;
  out['word'] = await watch(() => button(/^Delete/, word('beta')).click(), 260);
  out['undo word'] = await watch(undo, 260);
  await open('alpha');
  out['context of the top word'] = await watch(() => removeContext('alpha', 1), 320);
  out['contexts left (3 - 1)'] = contexts('alpha');
  out['undo context'] = await watch(undo, 320);
  word('alpha').querySelector('.context-toggle').click();
  await open('gamma');
  word('gamma').querySelectorAll('.context-chip')[1].scrollIntoView({ block: 'center' }); await wait(200);
  out['words before'] = wordOrder();
  out['context lower down'] = await watch(() => removeContext('gamma', 0), 320);
  out['words after'] = wordOrder();
  scroller.scrollTop = 0; await wait(200);
  out['word with open contexts'] = await watch(() => button(/^Delete/, word('gamma')).click(), 260);
  undo(); await settle(5);
  slow = 1;
  await open('alpha').catch(() => {});
  if (!contexts('alpha')) word('alpha').querySelector('.context-toggle').click();
  await until(() => contexts('alpha')); await wait(200);
  const had = contexts('alpha');
  await removeContext('alpha', 0); word('alpha').querySelector('.context-toggle').click(); await wait(700);
  word('alpha').querySelector('.context-toggle').click(); await until(() => contexts('alpha')); await wait(200);
  out['context, close at once'] = contexts('alpha') === had - 1 ? 'stays removed' : `CAME BACK: ${had} → ${contexts('alpha')}`;
  const sort = document.querySelector('.vocab-sort');
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sort, 'alpha'); 
  out['sort by letter'] = await watch(() => { sort.dispatchEvent(new Event('change', { bubbles: true })); }, 300);
  scroller = document.querySelector('.vocab-viewport');
  slow = 6;
  out['a letter\'s only word'] = await watch(() => button(/^Delete/, word('beta')).click(), 260);
  out['its letter went too'] = !names().includes('letter:B');
  out['undo, letter returns'] = await watch(undo, 260);
  slow = 1;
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
    // Part-way through: one of three notes going, then a context of a word lower down, in each theme.
    const js = (code) => win.webContents.executeJavaScript(code);
    win.setSize(1280, 1100);
    await js(`(${check.toString().replace("out['note, full speed']", "Object.assign(__list, { cards, button, removeNote, tab, undo, wait, until }); return 'ready'; out['note, full speed']")})()`);
    const pause = (at) => js(`(async () => { window.__m = document.getAnimations().filter((a) => a.effect?.target?.closest?.('.study-panel') && !a.animationName && !a.transitionProperty); for (const a of __m) { a.pause(); a.currentTime = ${at}; } await __list.wait(150); })()`);
    const go = () => js(`(async () => { for (const a of __m) a.play(); await __list.wait(700); })()`);
    const shoot = async (name) => writeFileSync(join(shots, `${name}.png`), (await win.webContents.capturePage({ x: 930, y: 40, width: 350, height: 760 })).toPNG());
    const theme = (name) => js(`(async () => { document.documentElement.dataset.theme = '${name}'; document.querySelector('.app-shell').dataset.theme = '${name}'; await __list.wait(600); })()`);
    for (const name of ['light', 'sepia', 'dark']) {
      await theme(name);
      await js(`(async () => { const n = __list.cards().length; __list.removeNote(1); while (__list.cards().length === n) await __list.wait(1); })()`);
      await pause(40); await shoot(`notes-${name}`); await go();
      await js(`(async () => { __list.undo(); await __list.wait(700); })()`);
    }
    await js(`(async () => { __list.tab(/^Vocab/); (await __list.until(() => document.querySelectorAll('.vocab-scope button')[1])).click(); await __list.until(() => __list.cards().length === 5); await __list.wait(400); for (const card of __list.cards().slice(0, 2)) card.querySelector('.context-toggle').click(); await __list.until(() => document.querySelectorAll('.context-chip').length === 6); await __list.wait(300); })()`);
    for (const [name, word] of [['light', 0], ['dark', 1]]) {
      await theme(name);
      await js(`(async () => { const n = document.querySelectorAll('.context-chip').length; __list.cards()[${word}].querySelectorAll('.context-chip .popover-trigger')[0].click(); await __list.wait(200); [...document.querySelectorAll('.context-menu-panel button')].find((b) => /^Remove/.test(b.textContent)).click(); while (document.querySelectorAll('.context-chip[data-row]').length === n) await __list.wait(1); })()`);
      await pause(40); await shoot(`contexts-${word ? 'lower' : 'top'}-${name}`); await go();
    }
  } else {
    const result = await win.webContents.executeJavaScript(`(${check})()`);
    for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(26), JSON.stringify(seen));
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
