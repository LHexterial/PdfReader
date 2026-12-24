// Phase 30 Wave B: how the clay markers move between tabs, switchers and outline headings.
// electron43 marker-check.cjs paper.pdf <dist> [shots-dir]   The paper needs eight chapters of four sections, one page each. firefox-check.mjs runs the same check() in Firefox.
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
  const until = async (seen) => { for (let i = 0; i < 100; i++) { const value = seen(); if (value) return value; await wait(50); } throw new Error(`never: ${seen} — so far: ${JSON.stringify(window.__out)}`); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let slow = 1, started = [];
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    if (this.matches('.sliding-indicator')) started.push('opacity' in frames[0] ? 'fade' : 'slide');
    return animate.call(this, frames, { ...options, duration: options.duration * slow });
  };
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'));
  await wait(700);
  const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  const button = (name, root = document) => [...root.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') || '') || name.test(b.textContent.trim()));
  const type = (input, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); };
  if (!document.querySelector('.left-sidebar')) key('\\', 'Backslash', { ctrlKey: true });
  if (!document.querySelector('.right-inspector')) key('|', 'Backslash', { ctrlKey: true, shiftKey: true });
  await until(() => document.querySelector('.left-sidebar .index-tabs') && document.querySelector('.right-inspector .index-tabs'));
  await wait(500);
  const tab = (name) => [...document.querySelectorAll('[role=tab]')].find((el) => name.test(el.getAttribute('aria-label') || el.textContent));
  /** Follows one marker every frame: its largest step, how far it went, how faint it got, and how far from its option it rests. */
  const watch = async (track, option, act, span = 260) => {
    const marker = () => document.querySelector(`${track} > .sliding-indicator`);
    const place = () => { const node = marker(); if (!node || !node.dataset.ready) return null; const { x, y, width } = node.getBoundingClientRect(); return { t: performance.now(), x, y, width, o: +getComputedStyle(node).opacity }; };
    const before = place(), frames = [before];
    started = [];
    let live = true;
    const tick = () => { if (live) { frames.push(place()); requestAnimationFrame(tick); } };
    requestAnimationFrame(tick);
    await act();
    await wait(span * (reduced ? 1 : slow));
    live = false;
    const seen = frames.filter(Boolean), last = place();
    let step = 0, gap = 0;
    seen.forEach((at, i) => { const by = i ? Math.hypot(at.x - seen[i - 1].x, at.y - seen[i - 1].y) : 0; if (by > step) { step = by; gap = at.t - seen[i - 1].t; } });
    const target = document.querySelector(`${track} ${option}`)?.getBoundingClientRect();
    const off = last && target ? Math.max(Math.abs(last.x - target.x), Math.abs(last.y - target.y), Math.abs(last.width - target.width)) : null;
    return { step: +step.toFixed(1), in: `${Math.round(gap)}ms`, went: before && last ? +Math.hypot(last.x - before.x, last.y - before.y).toFixed(1) : null, faintest: +Math.min(...seen.map(({ o }) => o)).toFixed(2), motion: started.join(' ') || 'none', off: off === null ? 'no marker' : +off.toFixed(2) };
  };
  const left = '.left-sidebar .index-tabs', right = '.right-inspector .index-tabs', outline = '.outline-panel';
  const on = '[aria-selected="true"]', chosen = '[aria-checked="true"]', row = '.outline-row[data-current="true"]';
  const out = window.__out = {};
  window.__mark = { tab, wait, until, key, button };
  tab(/^Outline/).click(); await until(() => document.querySelector(outline)); await wait(300);
  if (window.__shots) return;
  out['tab, full speed'] = await watch(left, on, () => tab(/^Bookmarks/).click());
  slow = 6;
  out['tab, back'] = await watch(left, on, () => tab(/^Outline/).click());
  out['tab, there and back at once'] = await watch(left, on, async () => { tab(/^Search/).click(); await wait(80 * slow); tab(/^Outline/).click(); }, 340);
  out['inspector tab'] = await watch(right, on, () => tab(/^Vocab/).click());
  out['inspector tab, back'] = await watch(right, on, () => tab(/^Translate/).click());
  await until(() => document.querySelector('.right-inspector .text-switcher'));
  await wait(200);
  out['Translate switcher'] = await watch('.right-inspector .text-switcher', chosen, () => document.querySelector('.right-inspector .text-switcher button[aria-checked="false"]').click());
  document.querySelector('.right-inspector .text-switcher button').click();
  tab(/^Pages/).click(); await until(() => document.querySelector('.left-sidebar .text-switcher')); await wait(300);
  out['Pages switcher'] = await watch('.left-sidebar .text-switcher', chosen, () => document.querySelector('.left-sidebar .text-switcher button[aria-checked="false"]').click());
  document.querySelector('.left-sidebar .text-switcher button').click();
  tab(/^Outline/).click(); await until(() => document.querySelector(outline)); await wait(400);
  const heading = (name) => [...document.querySelectorAll('.outline-link')].find((el) => el.querySelector('.outline-label').textContent === name);
  const scroller = () => document.querySelector(outline).closest('.scroll-area');
  const go = (name) => heading(name).click();
  // Reading on: the page's own scrolling changes the heading.
  const read = (page) => document.querySelector(`.pdf-page[data-page-number="${page}"]`).scrollIntoView({ block: 'start' });
  go('Section 1.1'); await wait(1200);
  out['outline, next section'] = await watch(outline, row, () => read(3), 300);
  out['outline, into the next chapter'] = await watch(outline, row, async () => { go('Section 1.4'); await wait(1500); started = []; read(6); }, 300);
  out['  heading now'] = document.querySelector(`${row} .outline-label`).textContent;
  slow = 1; go('Section 1.1'); await wait(1200); slow = 6;
  out['outline, two chapters on, in view'] = await watch(outline, row, () => go('Section 3.1'), 300);
  out['outline, far out of view'] = await watch(outline, row, () => { type(document.querySelector('input[aria-label="Page number"]'), '37'); document.querySelector('input[aria-label="Page number"]').closest('form').requestSubmit(); }, 400);
  slow = 1; go('Section 7.1'); await wait(900); scroller().scrollTop = 0; go('Section 1.2'); await wait(1200); slow = 6;
  const folder = (name) => heading(name).closest('.outline-row').querySelector('.icon-button');
  out['close its branch by hand'] = await watch(outline, row, () => folder('Chapter 1').click(), 80);
  out['open it again'] = await watch(outline, row, () => folder('Chapter 1').click(), 80);
  go('Section 2.1'); await wait(1500);
  out['close a branch above it'] = await watch(outline, row, () => folder('Chapter 1').click(), 80);
  out['read into a closed branch'] = await watch(outline, row, () => read(3), 300);
  const search = document.querySelector('.outline-toolbar input');
  out['filter, and clear it'] = await watch(outline, row, async () => { type(search, 'Section 1'); await wait(250); type(search, ''); await wait(100); }, 80);
  slow = 1;
  key('\\', 'Backslash', { ctrlKey: true }); await until(() => !document.querySelector('.left-sidebar')); await wait(300);
  key('\\', 'Backslash', { ctrlKey: true }); await until(() => document.querySelector(outline)); await wait(500);
  out['panel closed and opened: tabs'] = await watch(left, on, () => {}, 60);
  out['panel closed and opened: outline'] = await watch(outline, row, () => {}, 60);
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
    // At rest, in each theme: to compare with an earlier build, where every option drew its own line.
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(`window.__shots = true; (${check.toString()})()`);
    const shoot = async (name) => writeFileSync(join(shots, `${name}.png`), (await win.webContents.capturePage()).toPNG());
    for (const theme of ['light', 'sepia', 'dark']) {
      await js(`(async () => { document.documentElement.dataset.theme = '${theme}'; document.querySelector('.app-shell').dataset.theme = '${theme}';
        __mark.tab(/^Outline/).click(); __mark.tab(/^Translate/).click(); await __mark.wait(900); })()`);
      await shoot(`outline-${theme}`);
      await js(`(async () => { __mark.tab(/^Pages/).click(); __mark.tab(/^Vocab/).click(); await __mark.wait(1200); })()`);
      await shoot(`pages-${theme}`);
      // Part-way between two headings of different depth, and between two tabs.
      await js(`(async () => { __mark.tab(/^Outline/).click(); await __mark.wait(700);
        const go = (name) => [...document.querySelectorAll('.outline-link')].find((el) => el.querySelector('.outline-label').textContent === name).click();
        const moving = () => document.getAnimations().filter((a) => a.effect?.target?.matches?.('.sliding-indicator'));
        go('Chapter 2'); await __mark.wait(1200); go('Section 2.2'); __mark.tab(/^Notes/).click();
        const all = await __mark.until(() => moving().length >= 2 && moving()); for (const a of all) { a.pause(); a.currentTime = 45; } await __mark.wait(200); window.__all = all; })()`);
      await shoot(`moving-${theme}`);
      await js(`(async () => { for (const a of __all) a.play(); await __mark.wait(500); })()`);
      await js(`(async () => { __mark.key('k', 'KeyK', { ctrlKey: true }); const input = await __mark.until(() => document.querySelector('dialog[open] input, [role=dialog] input'));
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'cite'); input.dispatchEvent(new Event('input', { bubbles: true }));
        (await __mark.until(() => [...document.querySelectorAll('[role=option]')].find((el) => /cit/i.test(el.textContent)))).click();
        await __mark.until(() => document.querySelector('.cite-dialog .text-switcher')); await __mark.wait(900); })()`);
      await shoot(`cite-${theme}`);
      await js(`(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); document.querySelector('.cite-dialog')?.closest('dialog')?.close(); await __mark.wait(500); })()`);
    }
  } else {
    const result = await win.webContents.executeJavaScript(`(${check})()`);
    for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(34), JSON.stringify(seen));
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
