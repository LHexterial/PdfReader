// Phase 30: pictures of the panels leaving and of Focus mode entering, held partway, in one theme and window size.
// electron43 theme-shots.cjs paper.pdf <dist> <light|sepia|dark> <width> <out-dir>
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, theme, width, out] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'shots-')));
app.disableHardwareAcceleration();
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
  const win = new BrowserWindow({ width: +width, height: 860, show: false, webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'shots' } });
  win.webContents.on('console-message', (details) => { if (details.level === 'error') console.error('page:', details.message); });
  await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
  const js = (code) => win.webContents.executeJavaScript(`(async () => { const wait = (ms) => new Promise((done) => setTimeout(done, ms)); ${code} })()`);
  await js(`
    const data = new DataTransfer();
    data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
    const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 100 && !document.querySelector('[data-painted]'); i++) await wait(100);
    await wait(900);
    window.press = (key, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...more }));
    press('w', 'KeyW');
    await wait(500);
    const root = document.querySelector('.reader-scroll');
    root.scrollTop = (root.scrollHeight - root.clientHeight) * .5037;
    window.hold = async () => {
      for (let i = 0; i < 60; i++) {
        const all = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime < 2000);
        if (all.some((a) => a.effect.target?.matches?.('.page-row, .reader-sidebar'))) { for (const a of all) { a.pause(); a.currentTime = a.effect.target?.matches?.('.page-row') ? 45 : 105; } break; }
        await new Promise(requestAnimationFrame);
      }
      await wait(150);
    };
    window.go = async () => { for (const a of document.getAnimations()) if (a.playState === 'paused') a.play(); await wait(700); };`);
  // Through the app's own theme menu.
  await js(`
    const shell = document.querySelector('.app-shell');
    if (shell.dataset.theme !== ${JSON.stringify(theme)}) {
      const label = { light: /light/i, sepia: /sepia/i, dark: /dark/i }[${JSON.stringify(theme)}];
      const open = [...document.querySelectorAll('.top-bar button')].find((el) => /theme/i.test(el.getAttribute('aria-label') ?? ''))
        ?? [...document.querySelectorAll('.top-bar button')].find((el) => /more/i.test(el.getAttribute('aria-label') ?? ''));
      open.click();
      await wait(500);
      [...document.querySelectorAll('.theme-options button')].find((el) => label.test(el.textContent + (el.getAttribute('aria-label') ?? ''))).click();
      await wait(900);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      if (document.querySelector('.theme-options')) open.click();
      await wait(700);
    }`);
  const shoot = async (name) => writeFileSync(join(out, `${theme}-${width}-${name}.png`), (await win.webContents.capturePage()).toPNG());
  console.log(theme, width, await js(`return document.querySelector('.app-shell').dataset.theme`));
  await shoot('rest');
  await js(`press('\\\\', 'Backslash', { ctrlKey: true }); press('|', 'Backslash', { ctrlKey: true, shiftKey: true }); await hold();`);
  await shoot('panels');
  await js(`await go(); press('\\\\', 'Backslash', { ctrlKey: true }); press('|', 'Backslash', { ctrlKey: true, shiftKey: true }); await wait(700); press('F', 'KeyF', { shiftKey: true }); await hold();`);
  await shoot('focus');
  await js(`await go();`);
  await shoot('focus-rest');
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
