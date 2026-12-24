// Phase 30 Wave B: how Glossary terms and their letters go and come back. electron43 glossary-check.cjs paper.pdf <dist> [shots-dir]
// Any paper with a text layer will do. firefox-check.mjs runs the same check() in Firefox.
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
  Element.prototype.animate = function (frames, options) { if (this.closest('.glossary-panel')) started++; return animate.call(this, frames, typeof options === 'object' ? { ...options, duration: options.duration * slow } : options); };
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'));
  await wait(700);
  const key = (k, code, more) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  const button = (name, root = document) => [...root.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') || '') || name.test(b.textContent.trim()));
  const tab = (name) => [...document.querySelectorAll('[role=tab]')].find((el) => name.test(el.textContent)).click();
  const type = (input, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); };
  tab(/^Outline/);
  await wait(300);
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true }));
  type(await until(() => document.querySelector('[role=combobox]')), 'open glossary');
  (await until(() => [...document.querySelectorAll('[role=option]')].find((o) => /^Open glossary/.test(o.textContent)))).click();
  await until(() => document.querySelector('.glossary-panel'));
  await wait(500);
  const list = () => [...document.querySelectorAll('.glossary-list > [data-row]')];
  const terms = () => list().map((row) => row.querySelector('.glossary-term')?.textContent).filter(Boolean);
  const scroller = document.querySelector('.left-sidebar .sidebar-content');
  const has = (word) => terms().includes(word);
  const add = async (word) => {
    (await until(() => button(/^Add term$/))).click();
    type(await until(() => document.querySelector('.glossary-field.term')), word);
    await wait(40);
    document.querySelector('.glossary-edit-form').requestSubmit();
    await until(() => has(word));
  };
  const words = ['Alpha', 'Beta', 'Bravo', 'Cedar', 'Delta', 'Echo', 'Fable', 'Gamma', 'Hotel', 'India', 'Juliet', 'Kilo'];
  for (const word of words) await add(word);
  await wait(500);
  const remove = async (word) => {
    button(new RegExp(`^More for “${word}”`)).click();
    (await until(() => [...document.querySelectorAll('.glossary-menu-panel [role=menuitem]')].find((item) => /Remove/.test(item.textContent)))).click();
  };
  const undo = () => button(/^Undo$/).click();
  const view = () => scroller.getBoundingClientRect();
  const read = () => {
    const { top, bottom } = view(), at = {};
    for (const row of document.querySelectorAll('.glossary-list > li')) {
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
    const settled = list().every((row) => !row.getAnimations().length && getComputedStyle(row).opacity === '1') && !document.querySelector('.glossary-list > [inert]');
    return { step: +step.toFixed(1), total: +total.toFixed(1), frames: frames.length, animated: started, gone: gone.length ? `${gone[0].o.toFixed(2)}→${gone.at(-1).o.toFixed(2)}` : null, settled, rows: list().length };
  };
  const out = {};
  window.__list = { list, remove, undo, wait, until, has, slow: (n) => { slow = n; } };
  const back = async (word) => { undo(); await until(() => has(word)); await wait(300 * slow); };
  out['remove, full speed'] = await watch(() => remove('Bravo'), 450);
  await back('Bravo');
  slow = 6;
  out['remove one of two'] = await watch(() => remove('Beta'), 260);
  out['undo'] = await watch(undo, 260);
  out['remove the only C'] = await watch(() => remove('Cedar'), 260);
  out['letter gone with it'] = !list().some((row) => row.dataset.row === 'letter:C');
  out['undo, letter returns'] = await watch(undo, 260);
  out['order'] = terms().join() === words.join();
  out['two, one after another'] = await watch(async () => { await remove('Beta'); await until(() => !has('Beta')); await wait(20 * slow); await remove('Delta'); }, 320);
  await back('Delta'); await add('Beta'); await wait(400 * slow);
  scroller.scrollTop = 0; await remove('Alpha'); await until(() => !has('Alpha')); await wait(200 * slow);
  scroller.scrollTop = 400; await wait(200);
  out['undo above the view'] = await watch(undo, 200);
  slow = 1; scroller.scrollTop = 0; await wait(200);
  // Renaming moves a term to another letter, and filtering hides terms: neither is a row coming or going.
  out['rename to another letter'] = await watch(async () => {
    button(/^Edit “Beta”/).click();
    type(await until(() => document.querySelector('.glossary-field.term')), 'Zebra'); await wait(40);
    document.querySelector('.glossary-edit-form').requestSubmit(); await until(() => has('Zebra'));
  }, 300);
  out['filter'] = await watch(async () => { type(document.querySelector('.glossary-toolbar input'), 'a'); await wait(100); type(document.querySelector('.glossary-toolbar input'), ''); }, 300);
  for (const [name, leave, come] of [
    ['remove, then change tab', () => tab(/^Bookmarks/), () => tab(/^Outline/)],
    ['remove, then close panel', () => key('\\', 'Backslash', { ctrlKey: true }), () => key('\\', 'Backslash', { ctrlKey: true })],
  ]) {
    const word = terms()[0];
    await remove(word); leave(); await wait(700); come(); await until(() => document.querySelector('.glossary-row')); await wait(400);
    out[name] = has(word) ? `${word} CAME BACK` : 'stays removed';
  }
  while (terms().length > 1) { const word = terms()[0]; await remove(word); await until(() => !has(word)); }
  await wait(300);
  const last = terms()[0];
  await remove(last); await wait(400);
  out['the last one'] = { empty: Boolean(document.querySelector('.glossary-panel [class*=empty]')), left: document.querySelectorAll('.glossary-list, [inert].glossary-row').length };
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
    // Part-way through removing a letter's only term, in each theme.
    const js = (code) => win.webContents.executeJavaScript(code);
    await js(`(${check.toString().replace("out['remove, full speed']", "return 'ready'; out['remove, full speed']")})()`);
    const moving = `document.getAnimations().filter((a) => a.effect?.target?.closest?.('.glossary-list') && !a.animationName && !a.transitionProperty)`;
    for (const [name, theme, width] of [['light', 'light', 1280], ['sepia', 'sepia', 1280], ['dark', 'dark', 1280], ['narrow', 'light', 800]]) {
      win.setSize(width, 860);
      const seen = await js(`(async () => { document.documentElement.dataset.theme = '${theme}'; document.querySelector('.app-shell').dataset.theme = '${theme}'; await __list.wait(700);
        await __list.remove('Cedar'); while (__list.has('Cedar')) await __list.wait(1);
        for (const a of ${moving}) { a.pause(); a.currentTime = 40; } await __list.wait(150);
        const colour = (el) => getComputedStyle(el).backgroundColor;
        return [colour(__list.list()[0]), colour(document.querySelector('.left-sidebar .sidebar-content')), ${moving}.length]; })()`);
      console.log(name.padEnd(8), 'row, panel, moving:', seen.join(' | '));
      writeFileSync(join(shots, `glossary-${name}.png`), (await win.webContents.capturePage({ x: 0, y: 40, width: 330, height: 520 })).toPNG());
      await js(`(async () => { for (const a of ${moving}) a.play(); await __list.wait(300); __list.undo(); await __list.until(() => __list.has('Cedar')); await __list.wait(300); })()`);
    }
  } else {
    const result = await win.webContents.executeJavaScript(`(${check})()`);
    for (const [name, seen] of Object.entries(result)) console.log(name.padEnd(26), JSON.stringify(seen));
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
