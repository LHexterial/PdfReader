// Phase 30: entering and leaving Focus mode in a real layout, frame by frame. electron43 focus-check.cjs paper.pdf <dist> [shots-dir]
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
  let root = document.querySelector('.reader-scroll');
  const focus = () => key('F', 'KeyF', { shiftKey: true });
  const watch = async (act, span = 700) => {
    const pane = root.getBoundingClientRect(), y = pane.top + root.clientHeight * .38;
    const page = [...root.querySelectorAll('.pdf-page')].find((el) => { const r = el.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
    const r = page.getBoundingClientRect(), f = (y - r.top) / r.height;
    const frames = [], t0 = performance.now();
    const round = (n) => Math.round(n * 10) / 10;
    let live = true;
    const tick = () => {
      if (!live) return;
      const q = page.getBoundingClientRect(), p = root.getBoundingClientRect(), side = document.querySelector('.left-sidebar'), s = side && getComputedStyle(side);
      const bar = document.querySelector('.top-bar'), rect = side && side.getBoundingClientRect();
      frames.push({
        t: Math.round(performance.now() - t0), pane: [p.left, p.top, root.clientWidth, root.clientHeight].map(round).join(','),
        left: round(q.left), width: round(q.width), lineAt: round(q.top + q.height * f), styled: round(parseFloat(page.style.width)),
        rows: document.getAnimations().filter((a) => a.effect?.target?.matches?.('.page-row')).length,
        side: side && s.display !== 'none' ? `${(+s.opacity).toFixed(2)}@${round(rect.left)}w${round(rect.width)}` : '-', bar: bar ? (+getComputedStyle(bar).opacity).toFixed(1) : '-',
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await act();
    await wait(span);
    live = false;
    const steps = frames.slice(1).map((v, k) => ({ t: v.t, left: Math.abs(v.left - frames[k].left), line: Math.abs(v.lineAt - frames[k].lineAt), width: v.width - frames[k].width }));
    const signs = steps.map((v) => Math.sign(Math.round(v.width))).filter(Boolean);
    return {
      line: [round(y), frames.at(-1).lineAt], page: [round(r.left), round(r.width), frames.at(-1).left, frames.at(-1).width],
      panes: frames.map((v) => `${v.t}:${v.pane}`).filter((v, k, all) => !k || v.split(':')[1] !== all[k - 1].split(':')[1]),
      sizes: frames.map((v) => `${v.t}:${v.styled}`).filter((v, k, all) => !k || v.split(':')[1] !== all[k - 1].split(':')[1]),
      unfit: frames.filter((v) => Math.abs(v.styled - (+v.pane.split(',')[2] - 48)) > 1.5).length,
      biggest: { left: round(Math.max(...steps.map((v) => v.left))), line: round(Math.max(...steps.map((v) => v.line))), width: round(Math.max(...steps.map((v) => Math.abs(v.width)))) },
      turns: signs.filter((v, k) => k && v !== signs[k - 1]).length, moving: [frames.find((v) => v.rows)?.t ?? null, frames.findLast((v) => v.rows)?.t ?? null],
      widths: frames.map((v) => Math.round(v.width)).filter((v, k, all) => v !== all[k - 1]).join(' '),
      lineOverTime: frames.map((v) => Math.round(v.lineAt)).filter((v, k, all) => v !== all[k - 1]).join(' '),
      side: frames.map((v) => v.side).filter((v, k, all) => v !== all[k - 1]).join(' '), bar: frames.map((v) => v.bar).filter((v, k, all) => v !== all[k - 1]).join(' '),
    };
  };
  const at = async (fraction) => { root.scrollTop = (root.scrollHeight - root.clientHeight) * fraction; await wait(600); };
  const out = {};
  for (const [name, k, code] of [['fit width', 'w', 'KeyW'], ['100%', '0', 'Digit0'], ['fit page', 'f', 'KeyF']]) {
    key(k, code);
    await wait(600);
    await at(.5037);
    out[`${name} enter`] = await watch(focus);
    out[`${name} leave`] = await watch(focus);
  }
  key('w', 'KeyW');
  await wait(500);
  await at(.5037);
  out['turned round'] = await watch(async () => { focus(); await wait(210); focus(); }, 900);
  sidebar(); inspector();
  await wait(600);
  out['no panels enter'] = await watch(focus);
  out['no panels leave'] = await watch(focus);
  sidebar(); inspector();
  await wait(500);
  key('w', 'KeyW', { altKey: true });
  await wait(50);
  key('v', 'KeyV');
  const panes = () => [...document.querySelectorAll('.reader-scroll')].filter((el) => el.clientWidth);
  for (let i = 0; i < 60 && (panes().length < 2 || !panes().every((el) => el.querySelector('[data-painted]'))); i++) await wait(100);
  await wait(500);
  key('w', 'KeyW');
  await wait(500);
  for (const [n, name] of [[1, 'right pane'], [0, 'left pane']]) {
    root = panes()[n];
    if (!root) { out[`split ${name}`] = { missing: panes().length }; continue; }
    await at(.5037);
    out[`split ${name} enter`] = await watch(focus);
    out[`split ${name} leave`] = await watch(focus);
  }
  window.__focus = focus;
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
  for (const [name, seen] of Object.entries(result)) { console.log(name); for (const [field, value] of Object.entries(seen)) console.log('   ', field.padEnd(13), JSON.stringify(value)); }
  if (shots) {
    // Held partway into Focus mode, for the picture.
    await win.webContents.executeJavaScript(`(async () => {
      __focus();
      for (let i = 0; i < 40; i++) {
        const all = document.getAnimations().filter((a) => a.effect.target?.matches?.('.page-row, .reader-sidebar, .top-bar, .reader-scroll, .split-workspace'));
        if (all.some((a) => a.effect.target.matches('.page-row'))) { for (const a of all) { a.pause(); a.currentTime = a.effect.target.matches('.page-row') ? 40 : 110; } break; }
        await new Promise(requestAnimationFrame);
      }
      await new Promise((done) => setTimeout(done, 120));
    })()`);
    writeFileSync(join(shots, 'focus-entering.png'), (await win.webContents.capturePage()).toPNG());
  }
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
