// Phase 30 Wave B: how a document tab closes. electron43 tab-check.cjs paper.pdf <dist> [shots-dir]
// firefox-check.mjs runs the same check() in Firefox.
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
    started.push(this);
    return animate.call(this, frames, { ...options, duration: options.duration * slow });
  };
  const bytes = await (await fetch('/fixture')).arrayBuffer();
  const input = () => document.querySelector('input[multiple][type=file][accept*="pdf"]');
  /** Opens copies of the paper that differ by a trailing byte or two, so each is a document of its own. */
  const add = async (names) => {
    const data = new DataTransfer();
    for (const name of names) data.items.add(new File([bytes, `\n%${name}`], `${name}.pdf`, { type: 'application/pdf' }));
    const count = document.querySelectorAll('.document-tab').length;
    input().files = data.files;
    input().dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => document.querySelectorAll('.document-tab').length === count + names.length && document.querySelector('[data-painted]'));
    await wait(600);
  };
  const row = () => document.querySelector('.document-tabs-list');
  const tabs = () => [...document.querySelectorAll('.document-tab')].filter((node) => !node.closest('.document-tab-leaving'));
  const name = (node) => node.querySelector('.document-tab-label').dataset.text.replace('.pdf', '');
  const tab = (which) => tabs().find((node) => name(node) === which);
  const close = (which) => tab(which).querySelector('.document-tab-close').click();
  const select = async (which) => { tab(which).querySelector('[role=tab]').click(); await until(() => tab(which).dataset.active === 'true' && document.querySelector('[data-painted]')); await wait(600 * slow); };
  window.__tabs = { wait, until, add, row, tabs, name, tab, close, select };
  /** `step`: a tab's largest move between two frames on screen; `caps`: the most clay caps seen at once; `rides`: how far the row's scrolling range went beyond its end. */
  const watch = async (act, span = 260) => {
    const read = () => ({ t: performance.now(), at: Object.fromEntries(tabs().map((node) => [name(node), node.getBoundingClientRect().left])), going: [...document.querySelectorAll('.document-tab-leaving > *')].map((node) => [name(node), node.getBoundingClientRect().left, +getComputedStyle(node).opacity]), caps: [...document.querySelectorAll('.document-tab-cap')].filter((cap) => cap.offsetWidth).length, range: row()?.scrollWidth, scroll: row()?.scrollLeft });
    const frames = [read()];
    let live = true;
    const tick = () => { if (live) setTimeout(() => { if (live) frames.push(read()); requestAnimationFrame(tick); }); };
    requestAnimationFrame(tick);
    await act();
    await wait(span * (reduced ? 1 : slow));
    live = false;
    frames.push(read());
    const last = frames.at(-1);
    let step = 0, gap = 0, who = '', went = 0;
    for (const id in last.at) {
      const path = frames.filter(({ at }) => id in at);
      went = Math.max(went, Math.abs(path[0].at[id] - last.at[id]));
      path.forEach((frame, i) => { const by = i && Math.abs(frame.at[id] - path[i - 1].at[id]); if (by > step) { step = by; gap = frame.t - path[i - 1].t; who = id; } });
    }
    const going = frames.flatMap((frame) => frame.going), first = going[0];
    return { step: +step.toFixed(1), of: who, in: `${Math.round(gap)}ms`, went: +went.toFixed(1), going: Math.max(...frames.map((frame) => frame.going.length)), fade: first && `${first[2].toFixed(2)}→${going.at(-1)[2].toFixed(2)}`, off: first && first[0] in frames[0].at ? +Math.abs(first[1] - frames[0].at[first[0]]).toFixed(1) : undefined, caps: Math.max(...frames.map(({ caps }) => caps)), range: Math.max(...frames.slice(1).map(({ range }) => range)) - last.range, scroll: `${Math.round(frames[0].scroll)}→${Math.round(last.scroll)}`, left: document.querySelectorAll('.document-tab-leaving').length, ...(row() && (row().dataset.overflowRight === 'true') !== (row().scrollLeft + row().clientWidth < row().scrollWidth - 1.5) && { fadedEdge: `${row().dataset.overflowRight} at ${row().scrollLeft}+${row().clientWidth} of ${row().scrollWidth}, last ends ${row().lastElementChild.offsetLeft + row().lastElementChild.offsetWidth}, ${row().lastElementChild.getBoundingClientRect().right - row().getBoundingClientRect().left}` }) };
  };
  const out = window.__out = {};
  await until(input);
  // The first paper opens without a row.
  const one = new DataTransfer(); one.items.add(new File([bytes, '\n%one'], 'one.pdf', { type: 'application/pdf' }));
  input().files = one.files; input().dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]')); await wait(600);
  await add(['two', 'three', 'four', 'five', 'six']);
  if (window.__shots) return;
  const names = () => tabs().map(name).join(' ');
  await select('six');
  out['a tab in the middle, full speed'] = await watch(() => close('two'), 400);
  await add(['two']); await select('six');
  slow = 6;
  out['a tab in the middle'] = await watch(() => close('three'));
  await add(['three']); await select('one');
  out['the current one, first'] = await watch(() => close('one'));
  await select('three');
  out['the current one, last'] = await watch(() => close('three'));
  out['row now'] = names();
  slow = 1; await add(['one', 'three', 'seven']); await select('five'); slow = 6;
  out['three at once, one current'] = await watch(async () => { close('four'); await wait(50 * slow); close('five'); await wait(50 * slow); close('six'); }, 280);
  out['row then'] = names();
  slow = 1;
  await add(['a tab with a rather long name', 'b tab with a rather long name', 'c tab with a rather long name', 'd tab with a rather long name', 'e tab with a rather long name', 'f tab with a rather long name', 'g tab with a rather long name', 'h tab with a rather long name', 'i tab with a rather long name', 'j tab with a rather long name']);
  out['a full row: scrolls'] = `${row().clientWidth} of ${row().scrollWidth}`;
  slow = 6;
  await select('j tab with a rather long name'); row().scrollLeft = 1e6; await wait(200);
  out['full row, at the end, not current'] = await watch(() => close('h tab with a rather long name'));
  row().scrollLeft = 1e6; await wait(200);
  out['full row, at the end, current'] = await watch(() => close('j tab with a rather long name'));
  await select('one'); row().scrollLeft = 0; await wait(200);
  out['full row, at the start'] = await watch(() => close('two'));
  let guard = 0;
  slow = 1;
  while (row().scrollWidth > row().clientWidth + 0.5 && guard++ < 12) {
    slow = 6;
    out[`full row, one fewer (${tabs().length - 1})`] = await watch(() => close(name(tabs()[2])));
    slow = 1;
  }
  while (tabs().length > 2) { close(name(tabs()[1])); await wait(350); }
  slow = 6;
  out['down to one'] = await watch(() => close(name(tabs()[1])));
  slow = 1;
  out['the last one: into the Library'] = await (async () => { close(name(tabs()[0])); let most = 0; for (let i = 0; i < 40; i++) { most = Math.max(most, document.querySelectorAll('.document-tab-leaving').length); await wait(20); } return { row: Boolean(row()), going: most }; })();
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
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(`window.__shots = true; (${check.toString()})()`);
    for (const theme of ['light', 'sepia', 'dark']) for (const [what, which] of [['middle', 'two'], ['current', 'four'], ['last', 'six']]) {
      await js(`(async () => { document.documentElement.dataset.theme = '${theme}'; document.querySelector('.app-shell').dataset.theme = '${theme}'; await __tabs.wait(300); await __tabs.select('${what === 'middle' ? 'five' : which}'); __tabs.close('${which}'); await new Promise((done) => requestAnimationFrame(() => setTimeout(done))); window.__all = document.getAnimations().filter((a) => a.effect?.target?.closest?.('.document-tabs-list') && !a.animationName && !a.transitionProperty); for (const a of __all) { a.pause(); a.currentTime = 45; } await __tabs.wait(180); })()`);
      writeFileSync(join(shots, `tabs-${what}-${theme}.png`), (await win.webContents.capturePage({ x: 260, y: 36, width: 800, height: 80 })).toPNG());
      await js(`(async () => { for (const a of __all) a.play(); await __tabs.wait(400); await __tabs.add(['${which}']); })()`);
    }
  } else {
    const result = await win.webContents.executeJavaScript(`(${check})()`);
    for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(36), JSON.stringify(seen));
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
