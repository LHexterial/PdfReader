// Phase 33 WP8: put aside, close, recent sheets, the proof, revising and keeping, in a real layout against a mock service on this machine.
//   electron43 keep-check.cjs paper.pdf <dist> [shots-dir]
// Nothing leaves the machine: the page talks to this script's own server only.
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'keep-')));
app.disableHardwareAcceleration();

const later = (ms) => new Promise((done) => { setTimeout(done, ms); });
const FIRST = 'Here is a sheet.\n@@sheet Power and sample size\n@@add\n## The idea\n\nPower is the chance to see an effect that is there.\n\nIt grows with the size of the sample and with the size of the effect.\n\n'
  + Array.from({ length: 14 }, (_, i) => `Note ${i + 1}. A longer paragraph, so that the sheet is taller than the window and has a place to come back to.`).join('\n\n') + '\n@@end';
const replies = [FIRST, 'Shorter now.\n@@replace b2\nPower is the chance to see a real effect.\n@@end', 'One change to check.\n@@replace b3\nIt grows with the sample and the effect.\n@@end', 'More.\n@@add\nSlow words.\n'];
let turn = 0, hold = 0;
async function answer(req, res) {
  for await (const _ of req);
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  const text = replies[Math.min(turn++, 3)];
  await later(150);
  send({ content: text });
  if (turn > 3) await later(hold = 4000);
  send({}, 'stop');
  res.end('data: [DONE]\n\n');
}
const seed = (baseUrl) => new Promise((done, fail) => {
  const open = indexedDB.open(window.__db);
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({ targetLang: 'zh-CN', autoPopupOnSelect: true, enableOnlineFallback: false,
      ai: { enabled: true, baseUrl, apiKey: '', model: 'mock', visionModel: '', streaming: true } }, 'translation');
    tx.oncomplete = () => { open.result.close(); done(); };
  };
});
async function setup() {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const until = async (read, what, tries = 300) => {
    for (let i = 0; i < tries; i++) { const found = read(); if (found) return found; await wait(20); }
    throw Error('Nothing for ' + what);
  };
  const named = (name, at = document) => [...at.querySelectorAll('button, [role=tab]')].find((el) => !el.disabled && (el.textContent.trim() === name || el.getAttribute('aria-label') === name));
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'), 'the paper');
  await wait(800);
  const dock = () => document.querySelector('.sheet-dock:not([data-leaving])');
  const send = async (text) => {
    const box = await until(() => document.querySelector('.chat-composer textarea'), 'the composer');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(50);
    box.closest('form').requestSubmit();
  };
  const ask = async (text) => { (await until(() => named('AI'), 'the AI tab')).click(); await send(text); };
  const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
  // What a slip touches: other controls, or the scrollbar of the page.
  const slip = () => {
    const el = document.querySelector('.sheet-slip');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const under = [...document.querySelectorAll('button, input, [role=slider], [role=separator]')].filter((o) => o !== el && !el.contains(o) && o.offsetWidth && over(r, o.getBoundingClientRect()) && o.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const pane = document.querySelector('.reader-scroll');
    return { box: box(el), pane: box(pane), bar: pane.offsetWidth - pane.clientWidth, onTop: !!at && el.contains(at), touches: under.map((o) => o.getAttribute('aria-label') || o.className || o.textContent) };
  };
  // Every frame of a leaving dock, until it has gone.
  const leaving = async () => {
    const frames = [];
    const began = performance.now();
    let seen = false;
    while (performance.now() - began < 900) {
      await new Promise(requestAnimationFrame);
      const el = document.querySelector('.notebook[data-leaving]');
      if (el) { seen = true; frames.push([Math.round(el.getBoundingClientRect().left), +(+getComputedStyle(el).opacity).toFixed(2), Math.round(el.querySelector('.nb-body').scrollTop)]); }
      else if (seen) break;
    }
    return { frames: frames.length, first: frames[0], last: frames.at(-1), ms: Math.round(performance.now() - began), left: document.querySelectorAll('.notebook[data-leaving]').length };
  };
  const clipped = (root) => [...root.querySelectorAll('button, h3, h4, p, small, span')].filter((el) => el.offsetWidth && !el.closest('.dock-tab') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible').map((el) => el.className || el.textContent.slice(0, 30));
  window.__t = { wait, until, named, ask, send, dock, slip, leaving, box, clipped, lines: () => [...document.querySelectorAll('.sheet-page [data-block]')].map((el) => el.querySelector('.nb-set')?.textContent ?? el.querySelector('textarea').value) };
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const base = resolve(dist);
  const server = createServer((req, res) => {
    if (req.method === 'POST') return void answer(req, res).catch(() => res.destroy());
    if (req.url === '/fixture') return res.end(readFileSync(file));
    const url = req.url.split('?')[0];
    const path = resolve(base, `.${url === '/' ? '/index.html' : url}`);
    if (!path.startsWith(base + sep)) return res.writeHead(403).end();
    res.setHeader('Content-Type', { '.mjs': 'text/javascript', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }[extname(path)] || 'application/octet-stream');
    createReadStream(path).on('error', () => res.writeHead(404).end()).pipe(res);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const win = new BrowserWindow({ width: 1700, height: 900, show: false, webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'check' } });
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', (details) => { if (details.level === 'error') console.error('page:', details.message); });
  const page = `http://127.0.0.1:${server.address().port}/`;
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const { wait, until, named, ask, send, dock, slip, leaving, box, clipped, lines } = window.__t ?? {}; ${code} })()`);
  const shoot = async (name) => { await later(150); if (shots) writeFileSync(join(shots, `keep-${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const show = (name, row) => console.log(name.padEnd(24), JSON.stringify(row));
  const press = (name) => `(await until(() => named(${JSON.stringify(name)}, dock()), ${JSON.stringify(name)})).click();`;
  const theme = (name) => run(`const v = ${JSON.stringify(name)}; if (v) document.querySelector('.app-shell').dataset.theme = v; else delete document.querySelector('.app-shell').dataset.theme; await wait(300);`);
  await win.loadURL(page);
  await later(1000);
  await run(`window.__db = (await indexedDB.databases())[0].name; await (${seed})('${page}v1');`);
  await win.loadURL(page);
  await later(700);
  await run(`await (${setup})();`);
  const themes = await run(`return [document.querySelector('.app-shell').dataset.theme, ...new Set([...document.styleSheets].flatMap((s) => [...s.cssRules]).flatMap((r) => [...(r.selectorText ?? '').matchAll(/data-theme="?([a-z]+)/g)].map((m) => m[1])))]`);
  show('themes', themes);

  await run(`await ask('Explain power on a study sheet'); await until(() => lines().length > 16, 'the sheet'); await wait(900);`);
  show('made', await run(`return { head: [...dock().querySelectorAll('.nb-head button')].map((b) => b.getAttribute('aria-label') || b.textContent), foot: dock().querySelector('.sheet-foot').innerText, clipped: clipped(dock()) }`));
  await shoot('made');

  // Put aside from the middle of the sheet, and back.
  show('aside: leaving', await run(`dock().querySelector('.nb-body').scrollTop = 420; await wait(200); window.__top = dock().querySelector('.nb-body').scrollTop; ${press('Put aside')} return { was: window.__top, ...await leaving() };`));
  show('slip', await run('await wait(500); return slip();'));
  await shoot('slip'); for (const name of new Set(themes.filter(Boolean))) { await theme(name); await shoot('slip-' + name); }
  await theme(themes[0]);
  show('back', await run(`document.querySelector('.sheet-slip').click(); await until(dock, 'the dock'); await wait(700); return { was: window.__top, now: dock().querySelector('.nb-body').scrollTop, slip: slip() };`));

  // Revise a block from the sheet.
  await run(`dock().querySelector('.nb-body').scrollTop = 0; const row = document.querySelectorAll('.sheet-page [data-block]')[1]; named('Revise with AI', row).click(); await until(() => document.querySelector('.chat-composer .chat-slip'), 'the clip'); await wait(300);`);
  await shoot('clip');
  show('revised', await run(`const before = lines(); await send('Say it shorter'); await until(() => lines()[1] !== before[1], 'the change'); await wait(700); const after = lines(); return { changed: after.map((t, i) => t !== before[i] ? i : -1).filter((i) => i >= 0), undo: !!named('Undo change', dock()), clipped: clipped(dock()) };`));
  await shoot('revised');

  // The reader's own words.
  await run(`const field = document.querySelectorAll('.sheet-page [data-block]')[2].querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, 'My words: it grows with the sample and with the effect.'); field.dispatchEvent(new Event('input', { bubbles: true })); await wait(200);`);
  show('proof', await run(`await send('Shorten the second paragraph'); await until(() => document.querySelector('.sheet-proof'), 'the proof'); await wait(700); const p = document.querySelector('.sheet-proof'); return { box: box(p), dock: box(dock()), foot: dock().querySelector('.sheet-foot').innerText, words: lines()[2], clipped: clipped(p) };`));
  for (const name of new Set(themes.filter(Boolean))) { await theme(name); await shoot('proof-' + name); }
  await theme(themes[0]);
  show('approved', await run(`named('Apply revision', document.querySelector('.sheet-proof')).click(); await wait(300); return { words: lines()[2], proof: !!document.querySelector('.sheet-proof') };`));

  // Writing goes on under the slip.
  show('slip while writing', await run(`await send('Add more to the sheet'); await until(() => named('Stop', dock()), 'writing'); ${press('Put aside')} await wait(600); const during = document.querySelector('.sheet-slip').hasAttribute('data-writing'); return { during, opened: !!dock() };`));
  await shoot('slip-writing');
  show('after it', await run(`await wait(4500); const el = document.querySelector('.sheet-slip'); const out = { writing: el.hasAttribute('data-writing'), opened: !!dock() }; el.click(); await until(dock, 'the dock'); await wait(700); return { ...out, last: lines().at(-1) };`));

  // Below the PDF.
  await run(`const move = [...dock().querySelectorAll('.nb-head button')].find((b) => /below/i.test(b.getAttribute('aria-label') ?? '')); move.click(); await wait(800);`);
  show('below: leaving', await run(`${press('Put aside')} return leaving();`));
  show('below: slip', await run('await wait(500); return slip();'));
  await shoot('slip-below');
  await run(`document.querySelector('.sheet-slip').click(); await until(dock, 'the dock'); await wait(600); [...dock().querySelectorAll('.nb-head button')].find((b) => /beside/i.test(b.getAttribute('aria-label') ?? '')).click(); await wait(800);`);

  // Close, undo, recent.
  show('close: leaving', await run(`${press('Close study sheet')} const out = await leaving(); await wait(300); return { ...out, toast: document.body.innerText.includes('Study sheet closed'), slip: slip() };`));
  await shoot('closed');
  show('undo', await run(`(await until(() => named('Undo'), 'undo')).click(); await until(dock, 'the dock'); await wait(600); return lines().length;`));
  await run(`${press('Recent study sheets')} await until(() => document.querySelector('.sheet-recent li'), 'the list'); await wait(400);`);
  await shoot('recent');
  show('recent', await run(`return { text: document.querySelector('.sheet-recent').innerText, clipped: clipped(dock()) };`));
  await run(`${press('Recent study sheets')} await wait(300);`);

  // Narrow dock and a phone.
  win.setContentSize(900, 800);
  await later(800);
  show('900px', await run(`return { dock: box(dock()), head: dock().querySelector('.nb-head').scrollWidth - dock().querySelector('.nb-head').clientWidth, foot: dock().querySelector('.sheet-foot').scrollWidth - dock().querySelector('.sheet-foot').clientWidth, side: document.documentElement.scrollWidth - innerWidth };`));
  await shoot('narrow');
  win.setContentSize(390, 780);
  await later(900);
  show('phone', await run(`const d = dock(); return { dock: d && box(d), head: d && [...d.querySelectorAll('.nb-head button')].map((b) => [b.getAttribute('aria-label') || b.textContent, ...box(b).slice(2)]), side: document.documentElement.scrollWidth - innerWidth };`));
  await shoot('phone');
  show('phone: slip', await run(`if (dock()) named('Put aside', dock()).click(); await wait(400); document.querySelector('.right-inspector .icon-button[aria-label^="Close"], .right-inspector [aria-label*="lose"]')?.click(); await wait(600); return slip();`));
  await shoot('phone-slip');
  await run(`document.querySelector('.sheet-slip').click(); await wait(600);`);
  win.setContentSize(1700, 900);
  await later(900);

  // Keep it.
  show('kept', await run(`${press('Keep in notebook')} await until(() => document.querySelector('.kept-mark'), 'the mark'); await wait(500); return { foot: dock().querySelector('.sheet-foot').innerText, tools: dock().querySelectorAll('.nb-tools, .nb-handle').length };`));
  await shoot('kept');
  show('page', await run(`${press('Show in notebook')} await wait(900); const at = document.querySelector('.notebook:not([data-leaving])'); return { sheet: !!dock(), title: at.querySelector('.nb-title').value, blocks: at.querySelectorAll('[data-block]').length, leaving: document.querySelectorAll('[data-leaving]').length };`));
  await shoot('page');
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
