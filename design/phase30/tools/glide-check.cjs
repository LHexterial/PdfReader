// Phase 30: behaviour checks of the zoom glide in a real layout. electron43 glide-check.cjs paper.pdf <dist> [shots-dir]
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
  const frame = () => new Promise(requestAnimationFrame);
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  for (let i = 0; i < 100 && !document.querySelector('[data-painted]'); i++) await wait(100);
  await wait(900);
  const root = document.querySelector('.reader-scroll');
  const pages = [...root.querySelectorAll('.pdf-page')];
  const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  const bigger = () => key('=', 'Equal'), smaller = () => key('-', 'Minus'), hundred = () => key('0', 'Digit0'), fit = () => key('w', 'KeyW');
  const moving = () => document.getAnimations().filter((a) => a.effect?.target?.matches?.('.page-row')).length;
  const reset = async (at) => { hundred(); await wait(350); root.scrollTop = (root.scrollHeight - root.clientHeight) * at; await wait(400); };
  const watch = async (act, span = 380) => {
    const y = root.getBoundingClientRect().top + root.clientHeight * .38;
    const page = pages.find((el) => { const r = el.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
    const r = page.getBoundingClientRect();
    const f = (y - r.top) / r.height;
    const seen = { line: 0, widths: [], rows: 0, bars: new Set(), left: new Set() };
    let live = true;
    const tick = () => {
      if (!live) return;
      const q = page.getBoundingClientRect();
      seen.line = Math.max(seen.line, Math.abs(q.top + q.height * f - y));
      seen.widths.push(Math.round(q.width));
      seen.rows = Math.max(seen.rows, moving());
      seen.bars.add(root.offsetHeight - root.clientHeight);
      seen.left.add(Math.round(root.scrollLeft));
      requestAnimationFrame(tick);
    };
    await act();
    requestAnimationFrame(tick);
    await wait(span);
    live = false;
    return { line: +seen.line.toFixed(1), widths: [...new Set(seen.widths)].join(' '), rows: seen.rows, bars: [...seen.bars], left: [...seen.left], after: moving() };
  };
  const out = {};
  await reset(.5);
  out.in = await watch(bigger);
  out.out = await watch(smaller);
  out.heldKey = await watch(async () => { for (let i = 0; i < 12; i++) { bigger(); await wait(35); } });
  await reset(.5);
  out.fitWidth = await watch(fit);
  out.fitTo100 = await watch(hundred);
  fit();
  await wait(300);
  for (let i = 0; i < 6; i++) { bigger(); await wait(60); }
  await wait(300);
  out.wideIn = await watch(bigger);
  out.wideTo100 = await watch(hundred);
  await reset(1);
  const mark = root.querySelector('.end-colophon');
  const gaps = new Set();
  smaller();
  for (let i = 0; i < 18; i++) { await frame(); gaps.add(+(mark.getBoundingClientRect().top - pages.at(-1).getBoundingClientRect().bottom).toFixed(1)); }
  out.endGap = [...gaps];
  await reset(.5);
  bigger();
  await wait(50);
  const mid = moving();
  root.dispatchEvent(new WheelEvent('wheel', { deltaY: 10, bubbles: true, cancelable: true }));
  out.wheel = [mid, moving()];
  // Where Fit page and Fit column land must match the build before Phase 30: run this on both and compare.
  const place = () => {
    const width = pages[0].getBoundingClientRect().width;
    return `${width.toFixed(1)} @ ${root.scrollLeft.toFixed(0)},${root.scrollTop.toFixed(0)}`;
  };
  const column = () => key('W', 'KeyW', { shiftKey: true });
  const fitPage = () => key('f', 'KeyF');
  out.landing = {};
  for (const at of [0, .2, .5037, 1]) {
    const seen = [];
    for (const act of [fitPage, hundred, column, column]) {
      if (act === fitPage || seen.length === 2) { await reset(at); }
      act();
      await wait(700);
      seen.push(place());
    }
    out.landing[at] = { fitPage: seen[0], column: seen[2], out: seen[3] };
  }
  await reset(.5);
  out.fitPage = await watch(fitPage, 450);
  await reset(.5);
  out.columnFrom100 = await watch(column, 700);
  out.columnOut = await watch(column, 700);
  fit();
  await wait(500);
  out.columnFromFit = await watch(column, 700);
  column();
  await wait(600);
  // The lamp and the ruler, following the reading line, must match the final page.
  await reset(.5);
  key('l', 'KeyL');
  await wait(200);
  key('L', 'KeyL', { shiftKey: true });
  for (let i = 0; i < 60 && !root.querySelector('.reading-lamp'); i++) await wait(100);
  await wait(500);
  out.lampOn = [document.querySelector('.app-shell').dataset.lamp ?? null, Boolean(root.querySelector('.reading-lamp'))];
  const lamp = () => {
    const lit = root.querySelector('.reading-lamp');
    if (!lit) return null;
    const box = lit.getBoundingClientRect();
    const page = pages[Number(lit.dataset.lampPage) - 1].getBoundingClientRect();
    return { page: lit.dataset.lampPage, top: +((box.top - page.top) / page.height).toFixed(3), width: +(box.width / page.width).toFixed(3), band: lit.dataset.band };
  };
  const before = lamp();
  for (let i = 0; i < 5; i++) { bigger(); await wait(40); }
  await wait(900);
  out.lamp = { before, after: lamp(), ruler: Boolean(document.querySelector('.reading-ruler')) };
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
  for (const [name, value] of Object.entries(result)) console.log(name.padEnd(10), JSON.stringify(value));
  if (shots) {
    // Fit column halfway through its glide, held still for the picture.
    await win.webContents.executeJavaScript(`(async () => {
      const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
      const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
      key('l', 'KeyL'); await wait(200); key('L', 'KeyL', { shiftKey: true }); await wait(200); key('w', 'KeyW'); await wait(700);
      key('W', 'KeyW', { shiftKey: true });
      const rows = () => document.getAnimations().filter((a) => a.effect?.target?.matches?.('.page-row'));
      for (let i = 0; i < 60 && !rows().length; i++) await new Promise(requestAnimationFrame);
      for (const a of rows()) { a.pause(); a.currentTime = 40; }
      await wait(150);
    })()`);
    writeFileSync(join(shots, 'column-midway.png'), (await win.webContents.capturePage()).toPNG());
  }
  if (shots) writeFileSync(join(shots, 'lamp-after-zoom.png'), (await win.webContents.capturePage()).toPNG());
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
