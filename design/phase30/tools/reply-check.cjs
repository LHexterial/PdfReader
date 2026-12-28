// Phase 33 WP6: a reply written on the study sheet, in a real layout against a mock service on this machine.
//   electron43 reply-check.cjs paper.pdf <dist> [shots-dir]
// `draws`: PDF pages redrawn while text arrives. `line`: how far the PDF moves meanwhile. `frames`: time between frames.
// Nothing leaves the machine: the page talks to this script's own server only.
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'reply-')));
app.disableHardwareAcceleration();

const later = (ms) => new Promise((done) => { setTimeout(done, ms); });
const section = (i) => `## Step ${i}\n\nThe scatter shrinks with the square root of the sample size, so four times the readers halve it [s1]. **Power** is the chance to see an effect that is there.\n\n$$\nn_{${i}} = \\frac{2\\sigma^2 (z_{\\alpha} + z_{\\beta})^2}{\\delta^2}\n$$\n\n| Group | Readers | Recall |\n| --- | --- | --- |\n| Pauses | ${40 + i} | 64% |\n| None | ${38 + i} | 51% |\n\n- Pick the smallest effect worth finding.\n- Look up the scatter in earlier work.\n\n`;
const requests = [];
async function answer(req, res) {
  let raw = '';
  for await (const part of req) raw += part;
  const body = JSON.parse(raw);
  requests.push(body);
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  const say = async (text, size = 24, ms = 14) => { for (let i = 0; i < text.length && !res.destroyed; i += size) { send({ content: text.slice(i, i + size) }); await later(ms); } };
  const call = (name, args) => { send({ tool_calls: [{ index: 0, id: name + requests.length, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }); send({}, 'tool_calls'); res.end('data: [DONE]\n\n'); };
  const names = (body.tools ?? []).map((tool) => tool.function.name);
  const asked = JSON.stringify(body.messages.filter((m) => m.role === 'user').at(-1));
  const heard = body.messages.filter((m) => m.role === 'tool').length;
  if (names.includes('request_pdf_access')) return call('request_pdf_access', {});
  if (!heard && !/Continue/.test(asked)) {
    await say('@@sheet Power and sample size\n@@add\n## A first guess\n\nThis is from memory, until the page has been read.\n');
    await later(500);
    call('read_page', { page: 6 });
    return;
  }
  if (heard && names.length) await later(1200);
  if (/Continue/.test(asked)) await say('@@add\n## At last\n\nThat is all [s1].\n@@end');
  else await say('Here is a sheet.\n@@sheet Power and sample size\n@@add\n' + Array.from({ length: 55 }, (_, i) => section(i + 1)).join('') + '@@end');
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
  const until = async (read, what, tries = 400) => {
    for (let i = 0; i < tries; i++) { const found = read(); if (found) return found; await wait(20); }
    throw Error('Nothing for ' + what);
  };
  const named = (name, at = document) => [...at.querySelectorAll('button, [role=tab]')].find((el) => !el.disabled && (el.textContent.trim() === name || el.getAttribute('aria-label') === name));
  const draws = [];
  window.__readingTrace = (event, page) => { if (event === 'full' || event === 'draft' || event === 'upgrade') draws.push(page); };
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'), 'the paper');
  await wait(1000);
  const scroller = () => document.querySelector('.reader-scroll');
  const ask = async (text) => {
    (await until(() => named('AI'), 'the AI tab')).click();
    const box = await until(() => document.querySelector('textarea[aria-label="Ask anything"]'), 'the composer');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(50);
    box.closest('form').requestSubmit();
  };
  const watch = async (done) => {
    const node = scroller();
    const page = node.querySelector('.pdf-page');
    const start = page.getBoundingClientRect().top;
    draws.length = 0;
    const gaps = [], long = [];
    const observer = new PerformanceObserver((list) => { for (const entry of list.getEntries()) long.push(entry.duration); });
    observer.observe({ entryTypes: ['longtask'] });
    let last = performance.now(), live = true, moved = 0, most = 0;
    const began = last;
    const tick = (now) => {
      gaps.push(now - last); last = now;
      moved = Math.max(moved, Math.abs(page.getBoundingClientRect().top - start));
      most = document.querySelectorAll('.sheet-page [data-block]').length;
      if (live) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await done();
    live = false;
    observer.disconnect();
    gaps.shift();
    gaps.sort((a, b) => a - b);
    return { seconds: +((performance.now() - began) / 1000).toFixed(1), blocks: most, draws: draws.length, line: +moved.toFixed(2),
      frames: { median: +gaps[gaps.length >> 1].toFixed(1), p95: +gaps[Math.floor(gaps.length * .95)].toFixed(1), worst: +gaps.at(-1).toFixed(1) }, longTasks: long.map(Math.round) };
  };
  window.__t = { wait, until, named, ask, watch, draws, scroller, dock: () => document.querySelector('.sheet-dock'),
    // Without the field behind each block, which holds its source.
    shown: () => [...document.querySelectorAll('.sheet-page .nb-set')].map((el) => { const copy = el.cloneNode(true); copy.querySelectorAll('annotation').forEach((a) => a.remove()); return copy.textContent; }).join('\n'), body: () => document.querySelector('.sheet-dock .nb-body') };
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
  const win = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'check' } });
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', (details) => { if (details.level === 'error') console.error('page:', details.message); });
  const page = `http://127.0.0.1:${server.address().port}/`;
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const { wait, until, named, ask, watch, draws, scroller, dock, body, shown } = window.__t ?? {}; ${code} })()`);
  const shoot = async (name) => { if (shots) writeFileSync(join(shots, `reply-${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const show = (name, row) => console.log(name.padEnd(26), JSON.stringify(row));
  await win.loadURL(page);
  await later(1200);
  await run(`window.__db = (await indexedDB.databases())[0].name; await (${seed})('${page}v1');`);
  await win.loadURL(page);
  await later(800);
  await run(`await (${setup})();`);

  await run(`await ask('Explain power and sample size from this paper on a study sheet'); (await until(() => named('Allow and send'), 'the access question')).click();`);
  await run(`await until(() => /first guess/.test(dock()?.textContent ?? ''), 'the draft'); await wait(150);`);
  await shoot('draft');
  await run(`await until(() => dock().querySelector('[data-state=draft]'), 'the dimmed draft'); await wait(350);`);
  show('draft', await run(`return { dim: getComputedStyle(dock().querySelector('[data-state=draft]')).opacity, foot: dock().querySelector('.sheet-foot > span').textContent };`));
  await shoot('lookup');
  show('while text arrives', await run(`await until(() => /Step 2/.test(dock().textContent), 'the second round'); await wait(700);
    return watch(async () => { await wait(4500); });`));
  show('follows', await run(`const el = body(); return { fromEnd: Math.round(el.scrollHeight - el.clientHeight - el.scrollTop) };`));
  await shoot('writing');
  show('reader scrolls the sheet up', await run(`body().scrollTop = 200; await wait(600); return { stays: Math.round(body().scrollTop) };`));
  show('reader scrolls the PDF', await run(`const before = scroller().scrollTop; for (let i = 0; i < 20; i++) { scroller().scrollTop += 60; await wait(16); }
    await wait(300); return { moved: Math.round(scroller().scrollTop - before), sheet: Math.round(body().scrollTop) };`));
  await run(`named('Stop', dock()).click(); await until(() => dock().querySelector('.sheet-break'), 'the break'); for (let i = 0; i < 6; i++) { body().scrollTop = 1e6; await wait(80); }`);
  show('stopped', await run(`const t = shown(); return { raw: t.match(/.{0,20}(@@|\\[s\\d|\\$\\$|\\*\\*).{0,20}/)?.[0] ?? null, bars: [...dock().querySelectorAll('.math-block')].filter((el) => el.scrollHeight > el.clientHeight).length, note: dock().querySelector('.sheet-break').innerText };`));
  for (const theme of ['light', 'sepia', 'dark']) { await run(`document.querySelector('.app-shell[data-theme], [data-theme]').dataset.theme = '${theme}'; await wait(350);`); await shoot('stopped-' + theme); }
  await run(`document.querySelector('.app-shell[data-theme], [data-theme]').dataset.theme = 'light'; named('Continue', dock()).click(); await until(() => !dock().querySelector('.sheet-break') && /That is all/.test(dock().textContent) && !dock().querySelector('.sheet-pen'), 'the end'); await wait(400);`);
  show('continued', await run(`const all = [...dock().querySelectorAll('.sheet-page [data-block] textarea')].map((el) => el.value).filter((text) => /^(#+ )?(Step \\d+|At last)$/.test(text)); return { headings: all.length, twice: all.length - new Set(all).size, slip: [...document.querySelectorAll('.sheet-card')].map((el) => el.innerText.replace(/\\n/g, ' / ')) };`));
  await shoot('done');
  show('citation', await run(`const cite = dock().querySelector('.page-cite'); const text = cite.textContent; cite.click(); await wait(1200); return { text, page: document.querySelector('input[aria-label="Page number"]')?.value };`));
  await shoot('citation');
  show('requests', { count: requests.length, resent: requests.at(-1).messages[0].content.includes('OPEN SHEET') });
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
