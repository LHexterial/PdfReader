// node design/phase30/tools/make-papers.mjs /tmp/p34-paper
// electron43 design/phase34/tools/plate-check.cjs draws [/tmp/p34-paper/paper.pdf] [dist]
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [scenario = "draws", file = "/tmp/p34-paper/paper.pdf", dist = "dist"] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'reply-')));
app.disableHardwareAcceleration();

const later = (ms) => new Promise((done) => { setTimeout(done, ms); });
const { plateExamples } = require('../reference/instructions.mjs');
const fence = body => '```plate\n' + body + '\n```';
const source = JSON.stringify(plateExamples.function);
const good = fence(source), broken = fence(source.slice(0, -1));
const replies = {
  draws: ['Here is the effect.\n\n' + good],
  broken: [broken, good],
  'broken twice': [broken, broken],
  'cut off': [good.slice(0, -20)],
  sheet: ['Here is a sheet.\n@@sheet Power\n@@add\nBefore.\n\n' + good + '\n\nAfter.\n@@end'],
}[scenario];
if (!Array.isArray(replies)) throw Error('Unknown scenario');
setTimeout(() => { console.error('Timed out'); app.exit(1); }, 60000);
const requests = [];
async function answer(req, res) {
  let raw = '';
  for await (const part of req) raw += part;
  const body = JSON.parse(raw);
  requests.push(body);
  const text = replies[requests.length - 1];
  if (!text) return res.writeHead(400).end();
  if (!body.stream) return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
    choices: [{ message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
  }));
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  const say = async (text, size = 24, ms = 14) => { for (let i = 0; i < text.length && !res.destroyed; i += size) { send({ content: text.slice(i, i + size) }); await later(ms); } };
  await say(text);
  send({}, scenario === 'cut off' ? 'length' : 'stop');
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

  const ask = async (text) => {
    (await until(() => named('AI'), 'the AI tab')).click();
    const box = await until(() => document.querySelector('textarea[aria-label="Ask anything"]'), 'the composer');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(50);
    box.closest('form').requestSubmit();
  };
  window.__t = { wait, until, named, ask, draws };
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
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const { wait, until, named, ask, draws } = window.__t ?? {}; ${code} })()`);
  await win.loadURL(page);
  await later(1200);
  await run(`window.__db = (await indexedDB.databases())[0].name; await (${seed})('${page}v1');`);
  await win.loadURL(page);
  await later(800);
  await run(`await (${setup})();`);

  const result = await run(`
    draws.length = 0;
    await ask('Show the sample size effect as a figure');
    await until(() => document.querySelector('.chat-send svg.lucide-square') || named('Stop'), 'reply start');
    await until(() => !document.querySelector('.chat-send svg.lucide-square') && !named('Stop'), 'reply end');
    await wait(500);
    return { redraws: draws.length, blocks: document.querySelectorAll('.sheet-page [data-block]').length,
      plates: [...document.querySelectorAll('.plate')].map(el => ({
        state: el.dataset.type || el.className, title: el.getAttribute('aria-label'), status: el.querySelector('[role=status]')?.textContent,
      })) };
  `);
  console.log(JSON.stringify({ scenario, requests: requests.length, ...result }));
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
