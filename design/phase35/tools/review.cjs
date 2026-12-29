// Run against npm run build. Set ZH=1 to use Chinese.
// node design/phase30/tools/make-papers.mjs /tmp/p35paper
// electron43 design/phase35/tools/review.cjs /tmp/screens [/tmp/p35paper/paper.pdf] [dist]
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, mkdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [out, file = "/tmp/p35paper/paper.pdf", dist = "dist"] = process.argv.slice(2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'reply-')));
app.disableHardwareAcceleration();

const later = (ms) => new Promise((done) => { setTimeout(done, ms); });
const zh = process.env.ZH === '1', L = (a, b) => zh ? b : a;
const flow = () => JSON.stringify({ v: 1, type: 'flow', title: L('Choosing a sample size', '如何确定样本量'), cites: ['s6', 's7'], origin: 'paper', nodes: [
  { id: 'a', label: L('State the smallest effect that matters', '确定有意义的最小效应'), cites: ['s6'] }, { id: 'b', label: L('Is the spread known?', '是否已知离散程度？'), kind: 'decision', cites: ['s6'] },
  { id: 'c', label: L('Run a small pilot', '先做小规模预实验'), cites: ['s7'] }, { id: 'd', label: L('Solve for n', '求解 n'), main: true, cites: ['s7'] }, { id: 'e', label: L('Collect data', '收集数据'), kind: 'end' }],
  edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: L('no', '否') }, { from: 'c', to: 'd' }, { from: 'b', to: 'd', label: L('yes', '是') }, { from: 'd', to: 'e' }] });
const mermaid = `flowchart TD\n A[${L('Read the abstract', '阅读摘要')}] --> B{${L('Relevant?', '是否相关？')}}\n B -->|${L('yes', '是')}| C[${L('Read the methods', '阅读方法')}]\n B -->|${L('no', '否')}| D([${L('Set aside', '搁置')}])\n C --> E([${L('Take notes', '记笔记')}])`;
const svg={v:1,type:'svg',title:L('Radius','半径'),svg:"<svg viewBox='0 0 320 160'><circle cx='160' cy='80' r='64' stroke='ink' fill='none'/><line x1='160' y1='80' x2='224' y2='80' stroke='accent' stroke-width='2'/><text x='190' y='72'>r</text></svg>"};
const reply=['```plate',flow(),'```','','```mermaid',mermaid,'```','','```plate',JSON.stringify(svg),'```'].join('\n');
setTimeout(() => { console.error('Timed out'); app.exit(1); }, 150000);
const requests = [];
async function answer(req, res) {
  let raw = '';
  for await (const part of req) raw += part;
  const body = JSON.parse(raw);
  requests.push(body);
  const text = requests.length === 1 && reply;
  if (!text) return res.writeHead(400).end();
  if (!body.stream) return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
    choices: [{ message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
  }));
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  const say = async (text, size = 24, ms = 14) => { for (let i = 0; i < text.length && !res.destroyed; i += size) { send({ content: text.slice(i, i + size) }); await later(ms); } };
  await say(text);
  send({}, 'stop');
  res.end('data: [DONE]\n\n');
}

const seed = (baseUrl) => new Promise((done, fail) => {
  const open = indexedDB.open(window.__db);
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({locale:window.locale,theme:window.locale==='en'?'light':'dark'}, 'reader');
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
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'paper.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'), 'the paper');
  await wait(1000);

  const ask = async (text) => {
    (await until(() => named('AI'), 'the AI tab')).click();
    const box = await until(() => document.querySelector('.chat-composer textarea'), 'the composer');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(50);
    box.closest('form').requestSubmit();
  };
  window.__t = { wait, until, named, ask };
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
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const { wait, until, named, ask } = window.__t ?? {}; ${code} })()`);
  await win.loadURL(page);
  await later(1200);
  await run(`window.locale='${zh?"zh-CN":"en"}';window.__db = (await indexedDB.databases())[0].name; await (${seed})('${page}v1');`);
  await win.loadURL(page);
  await later(800);
  await run(`await (${setup})();`);
  const wc = win.webContents;
  wc.debugger.attach('1.3');
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  const press = async keyCode => {
    const events = keyCode === 'Enter' ? ['keyDown', 'char', 'keyUp'] : ['keyDown', 'keyUp'];
    for (const type of events) wc.sendInputEvent({ type, keyCode });
    await later(120);
  };
  await run(`
    document.querySelector('.app-shell').style.setProperty('--right-resize-width', '480px');
    await ask('Draw the steps');
    await until(() => document.querySelector('.plate-illustration'), 'SVG');
    await wait(550);
  `);
  const locale = zh ? 'zh-CN' : 'en';
  if (out) mkdirSync(out, { recursive: true });
  const opener = '.chat-list .plate [aria-haspopup="dialog"]';
  const checkKeyboard = async label => {
    await run(`document.querySelector('${opener}').focus()`);
    await press('Enter');
    await later(350);
    await press('Tab');
    await run(`if (document.activeElement.dataset.part !== 'a') throw Error('Tab missed the first node')`);
    await press('Down');
    await run(`if (document.activeElement.dataset.part !== 'b') throw Error('Down missed the decision')`);
    if (out) writeFileSync(join(out, `${locale}-${label}.png`), (await wc.capturePage()).toPNG());
    await press('Escape');
    await later(400);
    await run(`if (document.activeElement !== document.querySelector('${opener}')) throw Error('Lost focus')`);
  };
  await checkKeyboard('desktop');
  for (const zoom of [1, 2]) {
    for (const width of [1440, 1024, 390]) {
      win.setContentSize(width, 900);
      wc.setZoomFactor(zoom);
      await later(400);
      await run(`if(!document.querySelector(".chat-list .plate")) {named("AI").click(); await wait(650)}`);
      for (const reduced of [false,true]) {
        await wc.debugger.sendCommand('Emulation.setEmulatedMedia', {
          features: [{name:'prefers-reduced-motion',value: reduced?'reduce':'no-preference'}],
        });
        for (const theme of ['light','sepia','dark']) {
          const result = await run(`
            document.querySelector('.app-shell').dataset.theme='${theme}';
            await wait(120);
            const plates=[...document.querySelectorAll('.chat-list .plate')];
            const sizes=plates.map(p=>{
              const body=p.querySelector('.plate-body');
              const art=body?.querySelector('.plate-flow, .plate-illustration');
              const from=p.querySelector('.plate-from').getBoundingClientRect();
              const tools=p.querySelector('.plate-tools').getBoundingClientRect();
              if (!art?.clientWidth || (from.right > tools.left && from.bottom > tools.top))
                throw Error('Drawing missing or overlapping footer');
              if (tools.right > innerWidth + 1 || tools.left < 0) throw Error('Tools outside viewport');
              return [art.clientWidth, art.scrollWidth];
            });
            plates[0].scrollIntoView({block:'center', behavior:'instant'});
            await wait(60);
            return {ink:getComputedStyle(plates[0]).color, viewport:innerWidth, reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
              nodes:document.querySelectorAll('.chat-list .plate-node').length, outlines:document.querySelectorAll('.chat-list .plate-outline li').length,
              edges:document.querySelectorAll('.chat-list .plate-edge').length, sizes};
          `);
          console.log(JSON.stringify({locale,width,zoom,theme,...result}));
          if (result.viewport !== width / zoom || result.reduced !== reduced || result.nodes !== 10 ||
              result.outlines !== 10 || result.edges !== 9 || result.sizes.length !== 3)
            throw Error('Incomplete review case');
          if (out && reduced) {
            const shot = await wc.capturePage();
            writeFileSync(join(out, `${locale}-${width}-${zoom}-${theme}.png`), shot.toPNG());
          }
        }
      }
    }
  }
  await checkKeyboard('compact');
  if (requests.length !== 1) throw Error('Unexpected request count');
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
