// Phase 30 Wave B: how rows close up and make room in a real layout. electron43 list-check.cjs paper.pdf <dist> [shots-dir]
// The paper needs at least 30 pages. firefox-check.mjs runs the same check() in Firefox.
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'list-')));
app.disableHardwareAcceleration();

async function check() {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const until = async (seen) => { for (let i = 0; i < 100; i++) { const value = seen(); if (value) return value; await wait(50); } throw new Error(`never: ${seen}`); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Slower motion: a jump then shows between two frames, and an ordinary step doesn't look like one.
  let slow = 1, started = 0;
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) { if (this.closest('.bookmarks-panel')) started++; return animate.call(this, frames, typeof options === 'object' ? { ...options, duration: options.duration * slow } : options); };
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'));
  await wait(700);
  const button = (name, root = document) => [...root.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') || '') || name.test(b.textContent.trim()));
  [...document.querySelectorAll('[role=tab]')].find((tab) => /^Bookmarks/.test(tab.textContent)).click();
  const panel = await until(() => document.querySelector('.bookmarks-panel'));
  const list = () => [...document.querySelectorAll('.bookmarks-list > [data-row]')];
  const scroller = document.querySelector('.left-sidebar .sidebar-content');
  const count = async (n) => { await until(() => list().length === n); await wait(330 * slow); };
  for (let i = 0; i < 28; i++) {
    document.querySelectorAll('.pdf-page')[i].scrollIntoView({ block: 'start' });
    (await until(() => button(new RegExp(`^Bookmark page ${i + 1}$`), document.querySelector('.bookmarks-panel')))).click();
    await until(() => list().length === i + 1);
  }
  await wait(400);
  const remove = (row) => button(/^Delete bookmark$/, row).click();
  const undo = () => button(/^Undo$/).click();
  const view = () => scroller.getBoundingClientRect();
  const read = () => {
    const { top, bottom } = view(), at = {};
    for (const row of document.querySelectorAll('.bookmarks-list > li')) {
      const box = row.getBoundingClientRect();
      if (box.bottom > top && box.top < bottom) at[row.dataset.row ?? `gone:${row.textContent.trim()}`] = { y: box.top, o: +getComputedStyle(row).opacity };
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
    const settled = list().every((row) => !row.getAnimations().length && getComputedStyle(row).opacity === '1') && !document.querySelector('.bookmarks-list > [inert]');
    return { step: +step.toFixed(1), total: +total.toFixed(1), frames: frames.length, animated: started, gone: gone.length ? `${gone[0].o.toFixed(2)}→${gone.at(-1).o.toFixed(2)}` : null, settled, rows: list().length };
  };
  const out = {};
  window.__list = { list, remove, undo, wait, slow: (n) => { slow = n; } };
  out['delete, full speed'] = await watch(() => remove(list()[1]), 420);
  await wait(300); undo(); await count(28);
  slow = 6;
  const names = list().map((row) => row.textContent);
  out['delete the second'] = await watch(() => remove(list()[1]), 260);
  out['undo'] = await watch(undo, 260);
  out['same order as before'] = list().map((row) => row.textContent).join() === names.join();
  out['two, 60 ms apart'] = await watch(async () => { remove(list()[3]); await until(() => list().length === 27); await wait(60 * slow); remove(list()[5]); }, 300);
  undo(); await count(27);
  document.body.focus();
  out['delete, undo half-way'] = await watch(async () => { remove(list()[2]); await until(() => list().length === 26); await until(() => button(/^Undo$/)); await wait(50 * slow); undo(); }, 340);
  scroller.scrollTop = 1e6; await wait(200);
  out['delete at the very end'] = await watch(() => remove(list().at(-3)), 260);
  undo(); await count(27);
  scroller.scrollTop = 0; await wait(100);
  scroller.scrollTop = list()[2].getBoundingClientRect().top - view().top + 12; await wait(200);
  out['delete a half-hidden row'] = await watch(() => remove(list()[2]), 260);
  undo(); await count(27);
  scroller.scrollTop = 0; await wait(100); remove(list()[0]); await count(26);
  scroller.scrollTop = 150; await wait(200);
  out['undo above the view'] = await watch(undo, 260);
  slow = 1;
  scroller.scrollTop = 0; await wait(100);
  // A click where the row was, as soon as the change has reached the list: it's the next row's by then.
  const spot = list()[1].getBoundingClientRect();
  remove(list()[1]);
  await until(() => list().length === 26); await wait(70);
  out['pressed 70 ms later, hits'] = document.elementFromPoint(spot.left + 60, spot.top + 16)?.closest('[data-row]') === list()[1];
  await count(26);
  while (list().length > 1) { const n = list().length; remove(list()[0]); await until(() => list().length === n - 1); }
  await wait(300);
  out['the last one'] = { ...await watch(() => remove(list()[0]), 300), empty: Boolean(document.querySelector('.bookmarks-panel [class*=empty]')) };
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
  if (shots) {
    // Half-way through a deletion, in each theme.
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(`(${check.toString().replace("out['delete, full speed']", "return 'ready'; out['delete, full speed']")})()`);
    const moving = `document.getAnimations().filter((a) => a.effect?.target?.closest?.('.bookmarks-list') && !a.animationName)`;
    for (const [name, theme, width] of [['light', 'light', 1280], ['sepia', 'sepia', 1280], ['dark', 'dark', 1280], ['narrow', 'light', 800]]) {
      win.setSize(width, 860);
      const colours = await js(`(async () => { document.documentElement.dataset.theme = '${theme}'; document.querySelector('.app-shell').dataset.theme = '${theme}'; __list.slow(1); await __list.wait(700);
        const n = __list.list().length; __list.remove(__list.list()[2]); while (__list.list().length === n) await __list.wait(1);
        for (const a of ${moving}) { a.pause(); a.currentTime = 40; } await __list.wait(120);
        const colour = (el) => getComputedStyle(el).backgroundColor;
        return [colour(__list.list()[0]), colour(document.querySelector('.left-sidebar .sidebar-content')), ${moving}.length]; })()`);
      console.log(name.padEnd(8), 'row, panel, moving:', colours.join(' | '));
      writeFileSync(join(shots, `delete-${name}.png`), (await win.webContents.capturePage({ x: 0, y: 40, width: 330, height: 300 })).toPNG());
      await js(`(async () => { for (const a of ${moving}) a.play(); await __list.wait(400); })()`);
    }
  } else {
    const result = await win.webContents.executeJavaScript(`(${check})()`);
    for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(26), JSON.stringify(seen));
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
