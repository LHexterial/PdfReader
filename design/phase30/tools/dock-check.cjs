// Phase 33 WP5: the dock (notebook and study sheet) in a real layout, frame by frame.
//   electron43 dock-check.cjs paper.pdf <dist> [shots-dir]
// For each move: how far the held line strays from its place on screen (`line`), the biggest step of the page in one
// frame (`step`), frames painted with the new pane and the old page (`flash`), and canvas draws per page (`draws`).
// `held` is the same for the line that was being read at the last scroll, which the viewer keeps until the next one.
// PART=fit-width|100|fit-page|rest|papers runs one part, so that all five can run side by side.
// The AI service it needs is a dummy on a dead port; nothing is ever sent.
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'dock-')));
app.disableHardwareAcceleration();

const seed = () => new Promise((done, fail) => {
  const open = indexedDB.open(window.__db);
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({
      targetLang: 'zh-CN', autoPopupOnSelect: true, enableOnlineFallback: false,
      ai: { enabled: true, baseUrl: 'http://127.0.0.1:9/v1', apiKey: '', model: 'none', visionModel: '', streaming: true },
    }, 'translation');
    tx.oncomplete = () => { open.result.close(); done(); };
  };
});

async function check(part) {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const draws = [];
  window.__readingTrace = (event, page) => { if (event === 'full' || event === 'draft' || event === 'upgrade') draws.push(page); };
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  for (let i = 0; i < 100 && !document.querySelector('[data-painted]'); i++) await wait(100);
  await wait(1200);
  const key = (k, code, more) => (document.activeElement?.matches('.app-shell *') ? document.activeElement : document.body)
    .dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  const until = async (read, what) => {
    for (let i = 0; i < 100; i++) { const found = read(); if (found) return found; await wait(30); }
    throw Error('Nothing for ' + what);
  };
  const button = (at) => document.querySelector(at);
  const root = () => document.querySelector('.window-pane[data-active] .reader-scroll, .workspace > .reader-scroll');
  const openSheet = async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
    const box = await until(() => document.querySelector('dialog[open] input, [role=dialog] input'), 'the palette');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'study sheet');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    const row = await until(() => [...document.querySelectorAll('[role=option]')].find((el) => /Study sheet/.test(el.textContent)), 'the row');
    row.click();
    await until(() => document.querySelector('.notebook'), 'the dock');
  };
  const close = async () => { button('.notebook .nb-head > .icon-button:last-child').click(); };
  const turn = async () => { button('.notebook .nb-controls .icon-button').click(); };
  const tab = (name) => async () => { [...document.querySelectorAll('.notebook [role=tab]')].find((el) => el.textContent.includes(name) || el.getAttribute('aria-label')?.includes(name)).click(); };
  let kept;
  const watch = async (act, span = 700, fitted = true) => {
    const node = root();
    const pane = node.getBoundingClientRect();
    const y = pane.top + node.clientHeight * .38;
    const page = [...node.querySelectorAll('.pdf-page')].find((el) => { const r = el.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
    if (!page) throw Error('No page on the line');
    const r = page.getBoundingClientRect();
    const f = (y - r.top) / r.height;
    const size = `${node.clientWidth}x${node.clientHeight}`;
    if (kept?.scroll !== node) kept = { scroll: node, page, f, y };
    const own = kept;
    const frames = [];
    draws.length = 0;
    let live = true, slid = '';
    const tick = () => {
      if (!live) return;
      const q = page.getBoundingClientRect();
      const now = `${node.clientWidth}x${node.clientHeight}`;
      const dock = document.querySelector('.notebook');
      const { translate } = dock ? getComputedStyle(dock) : {};
      if (translate && translate !== 'none' && !slid) slid = translate;
      frames.push({
        held: (() => { const k = own.page.getBoundingClientRect(); return k.top + k.height * own.f - own.y; })(),
        t: performance.now(), line: q.top + q.height * f - y, left: q.left, width: q.width, now,
        styled: parseFloat(page.style.width), room: node.clientWidth,
        rows: document.getAnimations().filter((a) => a.effect?.target?.matches?.('.page-row')).length, drawn: draws.length,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await act();
    await wait(span);
    live = false;
    const last = frames.at(-1);
    const seen = [{ left: r.left }, ...frames];
    const gliding = frames.filter((x) => x.rows);
    const perPage = {};
    for (const number of draws) perPage[number] = (perPage[number] ?? 0) + 1;
    return {
      pane: `${size}>${last.now}`, page: `${r.width.toFixed(0)}>${last.width.toFixed(0)}`, across: +(last.left - r.left).toFixed(0),
      line: +Math.max(...frames.map((x) => Math.abs(x.line))).toFixed(1), end: +last.line.toFixed(1), held: +Math.max(...frames.map((x) => Math.abs(x.held))).toFixed(1),
      step: +Math.max(...frames.map((x, i) => Math.abs(x.left - seen[i].left))).toFixed(0),
      // A page is never drawn below 25% (153 of 612px), which two papers and the dock come down to.
      flash: fitted ? frames.filter((x) => Math.abs(x.styled - Math.max(153, x.room - 48)) > 1.5).length : null,
      glide: gliding.length ? Math.round(gliding.at(-1).t - gliding[0].t) : 0, rows: Math.max(...frames.map((x) => x.rows)),
      drawnWhileGliding: gliding.length ? gliding.at(-1).drawn - gliding[0].drawn : 0, draws: JSON.stringify(perPage), slid,
    };
  };
  const out = {};
  const at = async (share) => { const node = root(); node.scrollTop = (node.scrollHeight - node.clientHeight) * share; kept = undefined; await wait(700); };
  const round = async (name, fitted) => {
    await at(.5);
    out[`${name}: sheet opens beside`] = await watch(openSheet, 900, fitted);
    out[`${name}: to below`] = await watch(turn, 700, fitted);
    out[`${name}: back beside`] = await watch(turn, 700, fitted);
    out[`${name}: to the notebook`] = await watch(tab('Notebook'), 700, fitted);
    out[`${name}: notebook closes`] = await watch(close, 700, fitted);
    out[`${name}: sheet opens again`] = await watch(openSheet, 900, fitted);
    out[`${name}: sheet closes`] = await watch(close, 700, fitted);
  };
  window.__shoot = async (step) => {
    if (step === 'open') { void openSheet(); await until(() => document.querySelector('[data-notebook-dock]'), 'room'); await wait(70); }
    if (step === 'rest') await wait(600);
    if (step === 'close') { void close(); await wait(70); }
    if (step === 'done') await wait(500);
  };
  for (const [id, name, k, code] of [['fit-width', 'fit width', 'w', 'KeyW'], ['100', '100%', '0', 'Digit0'], ['fit-page', 'fit page', 'f', 'KeyF']]) {
    if (part && part !== id) continue;
    root().focus();
    key(k, code);
    await wait(700);
    await round(name, name === 'fit width');
  }
  if (!part || part === 'papers') {
    // One paper with its sheet open, one without: the dock comes and goes with the paper.
    root().focus();
    key('w', 'KeyW');
    await at(.5);
    await openSheet();
    await wait(700);
    const second = new DataTransfer();
    second.items.add(new File([await (await fetch('/fixture')).blob(), '\n% second'], 'second.pdf', { type: 'application/pdf' }));
    input.files = second.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const tabs = () => [...document.querySelectorAll('.document-tabs-list [role=tab]')];
    await until(() => tabs().length === 2, 'the second paper');
    await wait(1500);
    for (const [name, index] of [['first paper, sheet returns', 0], ['second paper, sheet leaves', 1], ['first paper again', 0], ['second paper again', 1]]) {
      const frames = [];
      draws.length = 0;
      let live = true;
      const tick = () => {
        if (!live) return;
        const node = root();
        const page = node?.querySelector('.pdf-page');
        frames.push({
          off: Boolean(page && node.clientWidth && getComputedStyle(page).visibility !== 'hidden' && Math.abs(parseFloat(page.style.width) - (node.clientWidth - 48)) > 1.5),
          rows: document.getAnimations().filter((a) => a.effect?.target?.matches?.('.page-row')).length, room: node?.clientWidth, dock: Boolean(document.querySelector('.notebook')),
        });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      tabs()[index].click();
      await wait(1100);
      live = false;
      const perPage = {};
      for (const number of draws) perPage[number] = (perPage[number] ?? 0) + 1;
      const last = frames.at(-1);
      out[`papers: ${name}`] = { rooms: [...new Set(frames.map((x) => x.room))].join('>'), dock: last.dock, flash: frames.filter((x) => x.off).length, rows: Math.max(...frames.map((x) => x.rows)), draws: JSON.stringify(perPage) };
    }
    if (part) return out;
  }
  if (part && part !== 'rest') return out;
  root().focus();
  key('w', 'KeyW');
  await wait(600);
  await at(.5);
  await openSheet(); await wait(700); await turn(); await wait(600); await close(); await wait(700); await at(.5);
  out['below: sheet opens'] = await watch(openSheet, 900);
  out['below: sheet closes'] = await watch(close);
  await openSheet(); await wait(700); await turn(); await wait(600);
  out['opened and closed quickly'] = await watch(async () => { await close(); await wait(90); await openSheet(); await wait(90); await close(); });
  window.__split = async () => {
    key('w', 'KeyW', { altKey: true });
    await wait(50);
    key('v', 'KeyV');
    for (let i = 0; i < 80 && document.querySelectorAll('.window-pane [data-painted]').length < 2; i++) await wait(100);
    await wait(1200);
    root().focus();
    key('w', 'KeyW');
    await wait(600);
    await at(.5);
    return { 'split: sheet opens': await watch(openSheet, 900), 'split: sheet closes': await watch(close) };
  };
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
    res.setHeader('Content-Type', { '.mjs': 'text/javascript', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }[extname(path)] || 'application/octet-stream');
    createReadStream(path).on('error', () => res.writeHead(404).end()).pipe(res);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const win = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'check' } });
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', (details) => { if (details.level === 'error' || /flushSync/.test(details.message)) console.error('page:', details.message); });
  const page = `http://127.0.0.1:${server.address().port}/`;
  const run = (code) => win.webContents.executeJavaScript(code);
  await win.loadURL(page);
  await new Promise((done) => { setTimeout(done, 1200); });
  await run(`(async () => { window.__db = (await indexedDB.databases())[0].name; await (${seed})(); })()`);
  await win.loadURL(page);
  await new Promise((done) => { setTimeout(done, 800); });
  const show = (result) => { for (const [name, row] of Object.entries(result)) console.log(name.padEnd(28), JSON.stringify(row)); };
  show(await run(`(${check})('${process.env.PART ?? ''}')`));
  if (shots) for (const step of ['open', 'rest', 'close', 'done']) {
    await run(`window.__shoot('${step}')`);
    writeFileSync(join(shots, `dock-${step}.png`), (await win.webContents.capturePage()).toPNG());
  }
  if (!process.env.PART || process.env.PART === 'rest') show(await run('window.__split()'));
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
