// Phase 30: side panels in a real layout, frame by frame. electron43 panel-check.cjs paper.pdf <dist> [shots-dir]
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'glide-')));
app.disableHardwareAcceleration();

async function check() {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  for (let i = 0; i < 100 && !document.querySelector('[data-painted]'); i++) await wait(100);
  await wait(900);
  const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  const sidebar = () => key('\\', 'Backslash', { ctrlKey: true });
  const inspector = () => key('|', 'Backslash', { ctrlKey: true, shiftKey: true });
  const panes = () => [...document.querySelectorAll('.reader-scroll')].filter((root) => root.clientWidth);
  const moving = (root) => document.getAnimations().filter((a) => a.effect?.target?.matches?.('.page-row') && root.contains(a.effect.target)).length;
  const scrollTo = async (at) => { for (const root of panes()) root.scrollTop = (root.scrollHeight - root.clientHeight) * at; await wait(500); };
  /** Samples every pane each frame. `flash` counts frames where the page does not fit the pane it is in (Fit width only). */
  const watch = async (act, span = 480, fitted = true) => {
    const seen = panes().map((root) => {
      const pane = root.getBoundingClientRect();
      const y = pane.top + root.clientHeight * .38;
      const page = [...root.querySelectorAll('.pdf-page')].find((el) => { const r = el.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
      const r = page.getBoundingClientRect();
      return { root, page, y, f: (y - r.top) / r.height, from: r, desk: root.clientWidth, frames: [] };
    });
    let live = true;
    const tick = () => {
      if (!live) return;
      for (const s of seen) {
        const q = s.page.getBoundingClientRect();
        s.frames.push({
          line: Math.abs(q.top + q.height * s.f - s.y), left: q.left, width: q.width, styled: parseFloat(s.page.style.width),
          desk: s.root.clientWidth, rows: moving(s.root), bar: s.root.offsetHeight - s.root.clientHeight,
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await act();
    await wait(span);
    live = false;
    return seen.map(({ root, from, desk, frames }) => {
      const last = frames.at(-1);
      const changed = frames.filter((f) => f.desk !== desk);
      const lefts = [from.left, ...frames.map((f) => f.left)];
      return {
        desk: `${desk}>${last.desk}`, page: `${from.width.toFixed(0)}>${last.width.toFixed(0)}`,
        flash: fitted ? frames.filter((f) => Math.abs(f.styled - (f.desk - 48)) > 1.5).length : null, line: +Math.max(...frames.map((f) => f.line)).toFixed(1),
        rows: Math.max(...frames.map((f) => f.rows)), first: +(changed[0] ? changed[0].left - from.left : 0).toFixed(1),
        biggestStep: +Math.max(...lefts.slice(1).map((left, i) => Math.abs(left - lefts[i]))).toFixed(0), across: +(last.left - from.left).toFixed(0),
        bar: frames.some((f) => f.bar > Math.max(last.bar, frames[0].bar)), top: +root.scrollTop.toFixed(0), after: moving(root),
      };
    });
  };
  const out = {};
  const toggles = async (name) => {
    const fitted = name === 'fit width';
    out[`${name} sidebar closes`] = await watch(sidebar, 480, fitted);
    out[`${name} sidebar opens`] = await watch(sidebar, 480, fitted);
    out[`${name} inspector closes`] = await watch(inspector, 480, fitted);
    out[`${name} inspector opens`] = await watch(inspector, 480, fitted);
  };
  for (const [name, k, code] of [['fit width', 'w', 'KeyW'], ['100%', '0', 'Digit0'], ['fit page', 'f', 'KeyF']]) {
    key(k, code);
    await wait(500);
    await scrollTo(.5);
    await toggles(name);
  }
  key('w', 'KeyW');
  await wait(500);
  await scrollTo(.5);
  out['reversed midway'] = await watch(async () => { sidebar(); await wait(90); sidebar(); });
  out['four quick'] = await watch(async () => { for (const act of [sidebar, inspector, sidebar, inspector]) { act(); await wait(70); } });
  window.__split = async () => {
    key('w', 'KeyW', { altKey: true });
    await wait(50);
    key('v', 'KeyV');
    for (let i = 0; i < 80 && (panes().length < 2 || !panes().every((root) => root.querySelector('[data-painted]'))); i++) await wait(100);
    await wait(800);
    key('w', 'KeyW');
    await wait(500);
    await scrollTo(.5);
    const result = {};
    result['split sidebar closes'] = await watch(sidebar);
    result['split sidebar opens'] = await watch(sidebar);
    return result;
  };
  window.__resize = async () => { const seen = await watch(() => wait(0), 700); return { 'window resize': seen }; };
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
  const win = new BrowserWindow({ width: 1280, height: 860, show: false, webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'check' } });
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', (details) => { if (details.level === 'error') console.error('page:', details.message); });
  await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
  const result = await win.webContents.executeJavaScript(`(${check})()`);
  const resizing = win.webContents.executeJavaScript('window.__resize()');
  setTimeout(() => win.setSize(1180, 860), 120);
  Object.assign(result, await resizing);
  win.setSize(1440, 860);
  await new Promise((done) => { setTimeout(done, 500); });
  Object.assign(result, await win.webContents.executeJavaScript('window.__split()'));
  for (const [name, seen] of Object.entries(result)) for (const row of seen) console.log(name.padEnd(26), JSON.stringify(row));
  if (shots) writeFileSync(join(shots, 'panels-split.png'), (await win.webContents.capturePage()).toPNG());
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
