// Phase 30 Wave B: no stray lines at the edges of moving rows. Chromium only. electron43 edge-check.cjs paper.pdf <dist> <list|glossary|study>
// After a change of theme Chromium once drew the edges of square, opaque rows in the old theme's colours, for the whole of the first removal.
// Every drawn frame of three removals after the change is compared with the list at rest. HW=1 uses hardware drawing.
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'list-')));
if (!process.env.HW) app.disableHardwareAcceleration();


const source = readFileSync(join(__dirname, `${shots}-check.cjs`), 'utf8');
const check = source.slice(source.indexOf('async function check()'), source.indexOf("app.on('window-all-closed'"));
const lists = {
  list: ['delete, full speed', '', `__list.slow(1); const n = __list.list().length; __list.remove(__list.list()[2]); while (__list.list().length === n) await __list.wait(1);`, 0],
  glossary: ['remove, full speed', '', `await __list.remove('Cedar'); while (__list.has('Cedar')) await __list.wait(1);`, 0],
  study: ['note, full speed', 'Object.assign(__list, { cards, removeNote, undo, wait, until });', `const n = __list.cards().length; __list.removeNote(3); while (__list.cards().length === n) await __list.wait(1);`, 950],
};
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
  const js = (code) => win.webContents.executeJavaScript(code);
  const [first, more, remove, left] = lists[shots];
  await js(`(${check.trim().replace(`out['${first}']`, `${more} return 'ready'; out['${first}']`)})()`);
  const seen = {};
  for (const theme of ['dark', 'light', 'sepia']) {
    await js(`(async () => { document.documentElement.dataset.theme = '${theme}'; document.querySelector('.app-shell').dataset.theme = '${theme}'; await __list.wait(800); })()`);
    seen[theme] = [];
    for (let i = 0; i < 3; i++) {
      const frames = [];
      const paint = (_event, _dirty, image) => frames.push(image);
      // The rows' own time only: menus are gone by then.
      await js(`(async () => { ${remove} })()`);
      win.webContents.on('paint', paint);
      await js('__list.wait(300)');
      win.webContents.off('paint', paint);
      const lines = frames.map((image) => {
        const bitmap = image.toBitmap(), { width, height } = image.getSize();
        const at = (x, y) => bitmap[(y * width + x) * 4 + 1];
        const columns = left ? [1000, 1060, 1120, 1180] : [30, 90, 150, 200];
        let count = 0;
        for (let y = 240; y < height - 60; y++) if (columns.every((x) => Math.min(Math.abs(at(x, y) - at(x, y - 2)), Math.abs(at(x, y) - at(x, y + 2))) >= 8)) count++;
        return count;
      });
      seen[theme].push(`${Math.max(...lines)} (at rest ${lines.at(-1)}, ${lines.length} frames)`);
      await js(`(async () => { __list.undo(); await __list.wait(500); })()`);
    }
  }
  console.log(shots.padEnd(9), process.env.HW ? 'hardware' : 'software', 'most lines in a frame, per removal'); for (const theme in seen) console.log('  ', theme.padEnd(6), seen[theme].join(' | '));
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
