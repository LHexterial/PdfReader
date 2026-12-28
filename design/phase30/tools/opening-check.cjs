// Phase 33 WP7: when a study sheet opens by itself, in a real layout against a mock service on this machine.
//   electron43 opening-check.cjs paper.pdf <dist> [shots-dir]
// `pane` is the PDF before, `pdf` after. It keeps 480px or the sheet doesn't open and only the slip appears.
// Nothing leaves the machine: the page talks to this script's own server only.
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'reply-')));
app.disableHardwareAcceleration();

const later = (ms) => new Promise((done) => { setTimeout(done, ms); });
const requests = [];
async function answer(req, res) {
  let raw = '';
  for await (const part of req) raw += part;
  requests.push(JSON.parse(raw));
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  await later(700);
  send({ content: 'Here is a sheet.\n@@sheet Power and sample size\n@@add\n## The idea\n\nPower is the chance to see an effect that is there.\n@@end' });
  send({}, 'stop');
  res.end('data: [DONE]\n\n');
}

const seed = (baseUrl) => new Promise((done, fail) => {
  const open = indexedDB.open(window.__db);
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({ targetLang: 'zh-CN', autoPopupOnSelect: true, enableOnlineFallback: false,
      ai: { enabled: true, baseUrl, apiKey: '', model: 'mock', visionModel: '', streaming: true } }, 'translation');
    tx.oncomplete = () => { open.result.close(); done(); };
  };
});

async function setup() {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const until = async (read, what, tries = 400) => {
    for (let i = 0; i < tries; i++) { const found = read(); if (found) return found; await wait(20); }
    throw Error('Nothing for ' + what);
  };
  const named = (name, at = document) => [...at.querySelectorAll('button, [role=tab]')].find((el) => !el.disabled && (el.textContent.trim() === name || el.getAttribute('aria-label') === name));
  const draws = [];
  window.__readingTrace = (event, page) => { if (event === 'full' || event === 'draft' || event === 'upgrade') draws.push(page); };
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'), 'the paper');
  await wait(1000);
  const scroller = () => document.querySelector('.reader-scroll');
  const ask = async (text) => {
    (await until(() => named('AI'), 'the AI tab')).click();
    const box = await until(() => document.querySelector('textarea[aria-label="Ask anything"]'), 'the composer');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(50);
    box.closest('form').requestSubmit();
  };
  const watch = async (done) => {
    const node = scroller();
    const page = node.querySelector('.pdf-page');
    const start = page.getBoundingClientRect().top;
    draws.length = 0;
    const gaps = [], long = [];
    const observer = new PerformanceObserver((list) => { for (const entry of list.getEntries()) long.push(entry.duration); });
    observer.observe({ entryTypes: ['longtask'] });
    let last = performance.now(), live = true, moved = 0, most = 0;
    const began = last;
    const tick = (now) => {
      gaps.push(now - last); last = now;
      moved = Math.max(moved, Math.abs(page.getBoundingClientRect().top - start));
      most = document.querySelectorAll('.sheet-page [data-block]').length;
      if (live) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await done();
    live = false;
    observer.disconnect();
    gaps.shift();
    gaps.sort((a, b) => a - b);
    return { seconds: +((performance.now() - began) / 1000).toFixed(1), blocks: most, draws: draws.length, line: +moved.toFixed(2),
      frames: { median: +gaps[gaps.length >> 1].toFixed(1), p95: +gaps[Math.floor(gaps.length * .95)].toFixed(1), worst: +gaps.at(-1).toFixed(1) }, longTasks: long.map(Math.round) };
  };
  window.__t = { wait, until, named, ask, watch, draws, scroller, dock: () => document.querySelector('.sheet-dock'),
    // Without the field behind each block, which holds its source.
    shown: () => [...document.querySelectorAll('.sheet-page .nb-set')].map((el) => { const copy = el.cloneNode(true); copy.querySelectorAll('annotation').forEach((a) => a.remove()); return copy.textContent; }).join('\n'), body: () => document.querySelector('.sheet-dock .nb-body') };
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const base = resolve(dist);
  const server = createServer((req, res) => {
    if (req.method === 'POST') return void answer(req, res).catch(() => res.destroy());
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
  win.webContents.on('console-message', (details) => { if (details.level === 'error') console.error('page:', details.message); });
  const page = `http://127.0.0.1:${server.address().port}/`;
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const { wait, until, named, ask, watch, draws, scroller, dock, body, shown } = window.__t ?? {}; ${code} })()`);
  const shoot = async (name) => { if (shots) writeFileSync(join(shots, `opening-${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const show = (name, row) => console.log(name.padEnd(26), JSON.stringify(row));
  await win.loadURL(page);
  await later(1200);
  await run(`window.__db = (await indexedDB.databases())[0].name; await (${seed})('${page}v1');`);
  await win.loadURL(page);
  await later(800);
  await run(`await (${setup})();`);

  const close = "dock()?.querySelector('.nb-head > .icon-button:last-child').click(); await wait(700);";
  const go = (before = '', during = '') => run(`${before} const pane = scroller().offsetWidth; const slips = document.querySelectorAll('.sheet-card').length; await ask('Explain power on a study sheet'); await wait(250); ${during} await until(() => document.querySelectorAll('.sheet-card').length > slips, 'the slip'); await wait(900);
    const out = { pane, share: Math.round(pane - Math.max(Math.min(240, pane * .55), Math.min(pane * .42, pane * .75))), opened: !!dock(), pdf: scroller().offsetWidth }; ${close} return out;`);
  for (const width of [1440, 1430, 1420, 1366, 1700]) {
    win.setContentSize(width, 900);
    await later(500);
    show('window ' + width, await go());
  }
  show('selected, then asked', await go(`const span = [...document.querySelectorAll('.reader-scroll .textLayer span')].find((el) => el.textContent.length > 10); getSelection().selectAllChildren(span); await wait(200); const was = getSelection().toString().length; if (!was) throw Error('nothing selected');`));
  show('selecting while it waits', await go('', `document.activeElement.blur(); const span = [...document.querySelectorAll('.reader-scroll .textLayer span')].find((el) => el.textContent.length > 10); getSelection().selectAllChildren(span);`));
  await run(`getSelection().removeAllRanges(); const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more })); document.activeElement.blur(); scroller().focus(); key('w', 'KeyW', { altKey: true }); await wait(50); key('v', 'KeyV'); await wait(1500);`);
  for (const width of [2100, 2700]) {
    win.setContentSize(width, 900);
    await later(700);
    show('split, window ' + width, await run(`const panes = [...document.querySelectorAll('.window-pane .reader-scroll')]; const at = document.querySelector('.window-pane[data-active] .reader-scroll') ?? panes[0]; const pane = at.offsetWidth; const slips = document.querySelectorAll('.sheet-card').length; await ask('Explain power on a study sheet'); await until(() => document.querySelectorAll('.sheet-card').length > slips, 'the slip'); await wait(900); const out = { panes: panes.length, pane, opened: !!dock(), pdf: at.offsetWidth }; ${close} return out;`));
  }
  await run(`named('New chat').click(); await wait(500);`);
  await shoot('new-chat');
  await run(`await ask('What is power?'); await wait(1800); ${close}`);
  await run(`document.querySelector('.chat-list').scrollTop = 0; await wait(200);`);
  await shoot('new-chat-turn');
  await run(`document.querySelector('.chat-model').click(); await until(() => document.querySelector('#open-sheets-hint'), 'the setting'); document.querySelector('#open-sheets-hint').scrollIntoView({ block: 'center' }); await wait(500);`);
  await shoot('setting');
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
