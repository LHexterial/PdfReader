// Phase 30: how side panels leave and arrive in a real layout, frame by frame. electron43 panel-exit-check.cjs paper.pdf <dist> [shots-dir]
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
  const panel = (side) => document.querySelector(side === 'left' ? '.left-sidebar' : '.right-inspector');
  const read = (el) => {
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect(), style = getComputedStyle(el);
    return { left: r.left, width: r.width, top: r.top, height: r.height, opacity: +style.opacity };
  };
  /** The panel and the backdrop in every frame, against where the panel stood before. */
  const watch = async (side, act, span = 420) => {
    const before = read(panel(side)), frames = [], t0 = performance.now();
    let live = true;
    const tick = () => {
      if (!live) return;
      const at = read(panel(side)), rail = document.querySelector('.sidebar-rail'), back = document.querySelector('.drawer-backdrop');
      frames.push({ t: performance.now() - t0, at, rail: rail && +getComputedStyle(rail).opacity, back: back && +getComputedStyle(back).opacity });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await act();
    await wait(span);
    live = false;
    const seen = frames.filter((f) => f.at), gone = frames.find((f) => !f.at && f.t > 0 && seen.length && f.t > seen.at(-1).t);
    const round = (n) => +n.toFixed(1);
    return {
      from: before && [before.left, before.width, before.height].map(round), first: seen[0] && [seen[0].at.left, seen[0].at.width, seen[0].at.height].map(round),
      opacity: seen.map((f) => f.at.opacity.toFixed(2)).filter((v, k, all) => v !== all[k - 1]).join(' '),
      lefts: seen.map((f) => round(f.at.left)).filter((v, k, all) => v !== all[k - 1]).join(' '),
      widths: [...new Set(seen.map((f) => round(f.at.width)))], tops: [...new Set(seen.map((f) => round(f.at.top)))],
      goneAt: gone ? Math.round(gone.t) : null,
      rail: frames.map((f) => f.rail).filter((v) => v !== null).map((v) => v.toFixed(1)).filter((v, k, all) => v !== all[k - 1]).join(' ') || undefined,
      backdrop: frames.map((f) => f.back).filter((v) => v !== null).map((v) => v.toFixed(1)).filter((v, k, all) => v !== all[k - 1]).join(' ') || undefined,
    };
  };
  window.__watch = watch; window.__do = { sidebar, inspector, key, wait };
  const out = {};
  out['sidebar closes'] = await watch('left', sidebar);
  out['sidebar opens'] = await watch('left', sidebar);
  out['inspector closes'] = await watch('right', inspector);
  out['inspector opens'] = await watch('right', inspector);
  out['sidebar turned round'] = await watch('left', async () => { sidebar(); await wait(190); sidebar(); }, 600);
  const body = panel('right').querySelector('.sidebar-content');
  body.dataset.mine = '1';
  out['inspector turned round'] = await watch('right', async () => { inspector(); await wait(190); inspector(); }, 600);
  out['same inspector'] = panel('right').querySelector('.sidebar-content').dataset.mine === '1';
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
  const js = (code) => win.webContents.executeJavaScript(code);
  const shoot = async (name) => shots && writeFileSync(join(shots, name), (await win.webContents.capturePage()).toPNG());
  // Both panels held halfway through their exit, for the picture.
  await js(`(async () => { __do.sidebar(); __do.inspector(); for (let i = 0; i < 40; i++) { const all = document.getAnimations().filter((a) => a.effect.target.matches?.('.reader-sidebar')); if (all.length >= 4) { for (const a of all) { a.pause(); a.currentTime = 110; } break; } await new Promise(requestAnimationFrame); } await __do.wait(120); })()`);
  await shoot('panels-leaving.png');
  await js(`(async () => { for (const a of document.getAnimations()) a.play(); await __do.wait(500); __do.sidebar(); __do.inspector(); await __do.wait(600); })()`);
  win.setSize(800, 860);
  await js(`(async () => { await __do.wait(600); for (const act of [__do.sidebar, __do.inspector]) if (document.querySelector(act === __do.sidebar ? '.left-sidebar' : '.right-inspector')) { act(); await __do.wait(400); } })()`);
  result['narrow sidebar opens'] = await js(`__watch('left', __do.sidebar)`);
  result['narrow backdrop press'] = await js(`__watch('left', () => document.querySelector('.drawer-backdrop').click())`);
  result['narrow inspector opens'] = await js(`__watch('right', __do.inspector)`);
  result['narrow inspector closes'] = await js(`__watch('right', __do.inspector)`);
  for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(24), JSON.stringify(seen));
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
