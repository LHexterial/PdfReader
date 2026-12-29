// Phase 36 against the overview's completion list. Run after npm run build.
// PERF=1 SHEET=1 streams a 20,000-character sheet and times a slider, instead of the display cases.
// ZH=1 is Chinese, SHEET=1 a study sheet instead of the chat, NO_AI=1 a kept page with no service set up.
// node design/phase30/tools/make-papers.mjs /tmp/p35paper
// electron43 design/phase36/tools/review.cjs /tmp/screens [/tmp/p35paper/paper.pdf] [dist]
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
const PERF = process.env.PERF === '1', SHEET = process.env.SHEET === '1', OFF = process.env.NO_AI === '1';
const fn = { v: 1, type: 'function', title: L('More data, less overlap', '样本越多，重叠越少'), x: { min: -1, max: 2, label: L('estimated effect', '效应估计值') }, y: { min: 0 },
  params: [{ id: 'n', label: L('sample size', '样本量'), min: 4, max: 60, step: 1, value: 12 }],
  curves: [{ id: 'none', label: L('no effect', '无效应'), expr: 'sqrt(n/(2*pi))*exp(-n*x^2/2)' }, { id: 'treated', label: L('true effect', '真实效应'), expr: 'sqrt(n/(2*pi))*exp(-n*(x-0.6)^2/2)', main: true }] };
const line = { v: 1, type: 'chart', mark: 'line', title: L('Recall by delay', '不同间隔后的回忆率'), x: { label: L('days', '天') }, y: { label: L('recall, %', '回忆率（%）'), min: 0 },
  series: [{ id: 'pause', label: L('with pauses', '有停顿'), main: true, points: [[0, 82], [1, 71], [7, 64]] }, { id: 'plain', label: L('without', '无停顿'), points: [[0, 83], [1, 60], [7, null]] }] };
// The three samples of design/phase32/mockups/board.js, with the source this fixture really supplies.
const concept = { v: 1, type: 'concept', title: L('What power depends on', '功效取决于什么'), nodes: [{ id: 'p', label: L('Power', '检验功效'), main: true, cites: ['s1'] }, { id: 'n', label: L('Sample size', '样本量'), cites: ['s1'] },
  { id: 's', label: L('Spread', '离散程度'), cites: ['s1'] }, { id: 'e', label: L('Effect size', '效应量'), cites: ['s1'] }, { id: 'r', label: L('Reproducibility', '可重复性') }],
  edges: [{ from: 'n', to: 'p', label: L('raises', '提高'), cites: ['s1'] }, { from: 's', to: 'p', label: L('lowers', '降低'), cites: ['s1'] }, { from: 'e', to: 'p', label: L('raises', '提高'), cites: ['s1'] }, { from: 'p', to: 'r', label: L('supports', '支持') }] };
const timeline = { v: 1, type: 'timeline', title: L('How the study ran', '研究进程'), cites: ['s1'], origin: 'paper', events: [{ at: 1, when: L('Week 1', '第 1 周'), label: L('Pilot with twelve readers', '十二名读者的预实验') },
  { at: 3, when: L('Week 3', '第 3 周'), label: L('Sample size fixed, plan registered', '确定样本量并登记研究计划'), main: true }, { at: 4, when: L('Weeks 4–9', '第 4–9 周'), label: L('Main data collection', '正式收集数据') }, { at: 10, when: L('Week 10', '第 10 周'), label: L('Analysis', '数据分析') }] };
const compare = { v: 1, type: 'compare', title: L('Two ways to choose n', '确定 n 的两种方法'), columns: [L('Fixed in advance', '事先固定'), L('Sequential', '序贯')], rows: [{ label: L('Stops when', '何时停止'), cells: [L('n is reached', '达到 n'), L('a boundary is crossed', '越过边界')] },
  { label: L('Expected readers', '预期人数'), cells: ['64', { text: '41', cites: ['s1'] }] }, { label: L('Dropout handled', '脱落处理'), cells: [L('Yes', '有'), null] }] };
const words = L('The [true effect](#treated) stays put, and [recall with pauses](#pause) holds. [Sample size](#n) raises power after the [pilot](#t0). [Nothing](#gone) else.',
  '[真实效应](#treated)的位置不变，[有停顿的回忆率](#pause)保持稳定。[预实验](#t0)之后，[样本量](#n)会提高功效。[其余](#gone)不变。');
const five = { ...fn, params: [{ id: 's', label: 'speed', min: 0.1, max: 1, step: 0.05, value: 0.3 }], x: { min: 0, max: 30 }, y: { min: 0, max: 1 },
  curves: ['exp(-s*x)', '1/(1+s*x)', '(1+x)^(-s)', '1-s*log(1+x)/4', 'exp(-(s*x)^0.5)'].map((expr, i) => ({ id: 'none treated c d e'.split(' ')[i], label: 'Way ' + (i + 1), expr, main: i === 1 || undefined })) };
const long = PERF ? Array.from({ length: 100 }, (_, i) => (i % 10 ? '' : `## Part ${i / 10 + 1}\n\n`) + 'The [true effect](#treated) stays put while the reader follows the argument, and [sample size](#n) changes how sure anyone can be of it. The rest is plain text.') : [];
const text = [words, ...long, ...[PERF ? five : fn, line, concept, timeline, compare].map(p => '```plate\n' + JSON.stringify(p) + '\n```')].join('\n\n');
const reply = SHEET ? L('Here is a sheet.', '这是一份研习稿。') + '\n@@sheet Study\n@@add\n' + text + '\n@@end' : text;
const scope = OFF ? '.notebook' : SHEET ? '.sheet-dock' : '.chat-list';
setTimeout(() => { console.error('Timed out'); app.exit(1); }, 110000);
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
      ai: { enabled: window.__ai, baseUrl: window.__ai ? baseUrl : '', apiKey: '', model: 'mock', visionModel: '', streaming: true } }, 'translation');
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
  await run(`window.locale='${zh?"zh-CN":"en"}';window.__ai = ${!OFF}; window.__db = (await indexedDB.databases())[0].name; await (${seed})('${page}v1');`);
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
  const locale = zh ? 'zh-CN' : 'en', place = OFF ? 'no-ai' : SHEET ? 'sheet' : 'chat';
  if (out) mkdirSync(out, { recursive: true });
  const shot = async name => { if (out) writeFileSync(join(out, `${locale}-${place}-${name}.png`), (await wc.capturePage()).toPNG()); };
  let failed = 0;
  const ok = (cond, what) => { if (!cond) failed++; console.log((cond ? 'ok   ' : 'FAIL ') + what); };
  const at = (type) => `document.querySelector('${scope} .plate[data-type=${type}]')`;
  const click = async (expr) => {
    const p = await run(`const el = ${expr}; if (!el) throw Error(${JSON.stringify('Nothing at ' + expr)}); el.scrollIntoView({ block: 'center' }); await wait(120); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`);
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: Math.round(p[0]), y: Math.round(p[1]), button: 'left', clickCount: 1 });
    await later(250);
  };
  // Everything in the plates and their words that takes the focus, reached by Tab alone.
  const walk = async (label) => {
    await run(`document.querySelectorAll('${scope} [data-word]')[0].focus()`);
    const seen = new Set();
    const now = () => run(`window.__ids ??= new WeakMap(); window.__n ??= 0; const el = document.activeElement; if (!el.closest('${scope}')) return; if (!__ids.has(el)) __ids.set(el, ++__n); return [__ids.get(el), !!el.closest('.plate')]`);
    for (let i = 0; i < 90; i++) { const here = await now(); if (here) seen.add(here[0]); else if (seen.size > 20) break; for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Tab' }); await later(25); }
    const missed = await run(`return [...document.querySelectorAll('${scope} :is(.plate, p) :is(button, input, textarea, [tabindex="0"])')].filter(el => el.closest('.plate') || el.dataset.word).filter(el => !el.disabled && el.checkVisibility({ visibilityProperty: true }) && !(window.__ids.has(el))).map(el => el.getAttribute('aria-label') || el.textContent || el.className)`);
    ok(!missed.length, `${label}: Tab reaches every control (${seen.size})` + (missed.length ? ', but not ' + missed.join(', ') : ''));
  };
  const prepare = () => run(`
    if (!document.querySelector('${scope} .plate')) { named('AI')?.click(); await wait(650); }
    const tool = await until(() => ${at('function')}?.querySelector('[data-tool=guess]'), 'the plates');
    if (tool.getAttribute('aria-pressed') !== 'true') tool.click();
    const node = await until(() => ${at('concept')}?.querySelector('.plate-node[data-part=p]'), 'the map');
    if (!${at('concept')}.querySelector('.plate-concept')) node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await wait(120);`);
  const measure = `
    const plates = [...document.querySelectorAll('${scope} .plate')], bad = [];
    const box = el => el.getBoundingClientRect(), pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = c => { pixel.clearRect(0, 0, 1, 1); pixel.fillStyle = c; pixel.fillRect(0, 0, 1, 1); return [...pixel.getImageData(0, 0, 1, 1).data]; };
    const light = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const paper = el => { for (; el; el = el.parentElement) { const c = rgb(getComputedStyle(el).backgroundColor); if (c[3] === 255) return c; } return [255, 255, 255, 255]; };
    const contrast = (el, prop = 'color') => { const a = light(rgb(getComputedStyle(el)[prop])), b = light(paper(el)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
    for (const p of plates) {
      const type = p.dataset.type, from = box(p.querySelector('.plate-from')), tools = box(p.querySelector('.plate-tools'));
      if (from.right > tools.left + 1 && from.bottom > tools.top + 1 && from.top < tools.bottom - 1) bad.push(type + ': footer overlaps');
      if (tools.right > innerWidth + 1 || tools.left < 0) bad.push(type + ': tools outside');
      const edge = box(p).right + 1;
      for (const el of p.querySelectorAll('.plate-title, .plate-key li, .plate-guess, .plate-guess button, .plate-tools button, .plate-control input, .plate-concept button, .plate-time li, .plate-scroll, .plate-flow, .plate-concept, .plate-concept li, .plate-caption, .plate-foot, .plate-control'))
        if (box(el).right > edge + 8) bad.push(type + ': ' + el.className + ' ' + el.tagName + ' sticks out ' + Math.round(box(el).right - edge));
    }
    const least = (sel, prop, min) => { for (const el of document.querySelectorAll('${scope} ' + sel)) { const c = contrast(el, prop); if (c < min) { bad.push(sel + ' contrast ' + c.toFixed(2)); break; } } };
    least('.plate :is(.plate-from, .plate-caption, .plate-guess p, .plate-time span, td, th, .plate-concept, .plate-quote, .page-cite)', 'color', 4.5);
    least('.plate-word', 'color', 4.5); least('.plate-word', 'borderBottomColor', 3); least('.plate-line[data-guess]', 'stroke', 3); least('.plate-edge', 'stroke', 3);
    const guessLine = document.querySelector('${scope} .plate-art .plate-line[data-guess]'), ends = [guessLine.getPointAtLength(0), guessLine.getPointAtLength(guessLine.getTotalLength())].map(q => q.matrixTransform(guessLine.getScreenCTM()));
    const grips = [...document.querySelectorAll('${scope} .plate-grip')].map(box), row = box(document.querySelector('${scope} .plate-guess p')), button = box(document.querySelector('${scope} .plate-guess button'));
    if (row.right > button.left + 1 && row.bottom > button.top + 1 && row.top < button.bottom - 1) bad.push('guess row overlaps');
    [grips[0], grips.at(-1)].forEach((g, i) => { const off = Math.hypot(g.x + g.width / 2 - ends[i].x, g.y + g.height / 2 - ends[i].y); if (off > 1.5) bad.push('guess point off its line by ' + off.toFixed(1)); });
    const map = ${at('concept')}, table = ${at('compare')};
    return { viewport: innerWidth, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, bad, sideways: document.documentElement.scrollWidth - innerWidth,
      types: plates.map(p => p.dataset.type).join(), words: document.querySelectorAll('${scope} [data-word]').length, grips: grips.length,
      hidden: !${at('function')}.querySelector('.plate-marks [data-main]'), solid: map.querySelectorAll('.plate-edge:not([data-dashed])').length, dashed: map.querySelectorAll('.plate-edge[data-dashed]').length,
      legend: /Solid: stated|实线为原文/.test(map.textContent), links: map.querySelectorAll('.plate-concept li').length, scale: /Not to scale|未按比例/.test(${at('timeline')}.textContent),
      events: ${at('timeline')}.querySelectorAll('li').length, missing: table.querySelectorAll('[data-missing]').length, moves: [...document.querySelectorAll('${scope} .plate [data-part]')].filter(el => parseFloat(getComputedStyle(el).transitionDuration)).length,
      fits: Math.min(...grips.slice(1).map((g, i) => g.x - grips[i].x)) };`;
  if (OFF) {
    // A page kept earlier, put where the notebook reads it. The app is loaded again with no service set up.
    const before = await run(`return [...document.querySelectorAll('button')].filter(b => b.checkVisibility()).map(b => b.getAttribute('aria-label') || b.textContent.trim())`);
    ok(!before.some(b => /guess|cite selection|plate|先猜|引用选区|图版/i.test(b)), 'nothing new on the page (' + before.length + ' buttons)');
    await run(`const [{ name }] = await indexedDB.databases(); const db = await new Promise(d => { const o = indexedDB.open(name); o.onsuccess = () => d(o.result); });
      const doc = await new Promise(d => { const q = db.transaction('documents').objectStore('documents').getAll(); q.onsuccess = () => d(q.result[0]); });
      const tx = db.transaction('notebookPages', 'readwrite'), t = Date.now();
      tx.objectStore('notebookPages').put({ id: 'kept', title: 'Kept', documentId: doc.id, titleAt: t, updatedAt: t, blocks: [{ id: 'b', kind: 'answer', order: 1, updatedAt: t, deleted: false, text: ${JSON.stringify(text)},
        anchors: [{ documentId: doc.id, name: doc.name, page: 1, quote: 'reader while every again' }] }] });
      await new Promise(d => { tx.oncomplete = d; }); db.close();`);
    await win.loadURL(page); await later(1500);
    await run(`await (${setup})();`);
    await run(`named('AI').click(); (await until(() => named('${L('Notebook', '笔记本')}'), 'the notebook')).click(); await wait(900);`);
    await shot('open');
    ok(await run(`return !!(await until(() => ${at('compare')} && ${at('concept')}?.querySelector('.plate-node'), 'the kept plates', 200))`), 'kept plates draw');
    const inside = await run(`return [...document.querySelectorAll('${scope} .plate button')].map(b => b.getAttribute('aria-label') || b.textContent.trim())`);
    ok(!inside.some(b => /ask for|请求修正/i.test(b)), 'none of their ' + inside.length + ' buttons needs a service');
    await prepare();
    await walk('kept');
    ok(!requests.length, 'no request');
    await shot('kept');
  } else {
    await run(`document.querySelector('.app-shell').style.setProperty('--right-resize-width', '480px'); await ask('Draw a concept map of page 1 of this paper'); (await until(() => named('${L('Allow and send', '允许并发送')}'), 'the permission')).click();`);
    if (SHEET) await run(`(await until(() => document.querySelector('.sheet-card'), 'the card')).click();`);
    if (PERF) {
      await run(`window.__from = performance.now(); window.__shifts = []; window.__draws = []; window.__readingTrace = (event, page) => { if (/^(full|draft|upgrade)$/.test(event)) __draws.push(Math.round(performance.now() - __from)); };
        new PerformanceObserver(list => { for (const e of list.getEntries()) for (const s of e.sources) if (s.node && !(s.node.closest ? s.node : s.node.parentElement)?.closest('.sheet-dock, .chat-list')) __shifts.push(Math.round(e.startTime - __from)); }).observe({ type: 'layout-shift' });`);
      await run(`await until(() => ${at('compare')}, 'the end of the sheet', 1200); await wait(500);`);
      const r = await run(`const end = Math.round(performance.now() - __from), late = list => list.filter(t => t > 2000).length, streamed = [late(__draws), late(__shifts)], input = ${at('function')}.querySelector('.plate-control input'), t = [];
        input.scrollIntoView({ block: 'center' }); await wait(500); const before = __draws.length;
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        for (let i = 0; i < 60; i++) { set.call(input, .1 + .05 * (i % 19)); const a = performance.now(); input.dispatchEvent(new Event('input', { bubbles: true })); t.push(performance.now() - a); await wait(16); }
        t.sort((a, b) => a - b); return { streamed, end, draws: __draws, shifts: __shifts, drawn: __draws.length - before, median: t[30], p95: t[57], max: t[59], letters: document.querySelector('.sheet-dock').textContent.length }`);
      console.log(JSON.stringify(r));
      // The first two seconds hold the sheet's own opening, which narrows the reader once.
      ok(r.end > 6000, 'the sheet went on streaming after that');
      ok(r.streamed[0] === 0 && r.drawn === 0, 'no PDF page is drawn again'); ok(!r.streamed[1], 'nothing outside the sheet moves'); ok(r.p95 <= 4, 'slider p95 within 4 ms');
      console.log(failed ? failed + ' failed' : 'all passed');
      return app.exit(failed ? 1 : 0);
    }
    await run(`await until(() => ${at('compare')} && ${at('concept')}?.querySelector('.plate-node'), 'every plate'); await wait(900);`);
    const asked = requests.length;
    await prepare();
    await walk('1440');
    let cases = 0;
    const wrong = [];
    for (const zoom of [1, 2]) for (const width of [1440, 1024, 390]) {
      win.setContentSize(width, 900); wc.setZoomFactor(zoom); await later(450);
      await prepare();
      for (const reduced of [false, true]) {
        await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
        for (const theme of ['light', 'sepia', 'dark']) {
          const r = await run(`document.querySelector('.app-shell').dataset.theme = '${theme}'; await wait(${reduced ? 40 : 260}); ${measure}`);
          cases++;
          const name = `${width} ×${zoom} ${theme}${reduced ? ' reduced' : ''}`;
          if (r.viewport !== width / zoom) r.bad.push('viewport ' + r.viewport);
          if (r.reduced !== reduced || (reduced && r.moves)) r.bad.push('motion ' + r.moves);
          if (r.sideways > 0) r.bad.push('page scrolls sideways ' + r.sideways);
          for (const [k, v] of Object.entries({ types: 'function,chart,concept,timeline,compare', words: 4, grips: 5, hidden: true, solid: 3, dashed: 1, legend: true, links: 4, scale: true, events: 4, missing: 1 })) if (r[k] !== v) r.bad.push(k + ' ' + r[k]);
          if (r.bad.length) wrong.push(name + ': ' + r.bad.join('; '));
          if (reduced) for (const type of theme === 'light' ? ['function', 'concept', 'compare'] : theme === 'sepia' ? ['timeline'] : ['concept']) {
            await run(`${at(type)}.scrollIntoView({ block: 'center', behavior: 'instant' }); await wait(80)`); await shot(`${width}-${zoom}-${theme}-${type}`);
          }
        }
      }
    }
    for (const w of wrong) console.log('  ' + w);
    ok(!wrong.length, `${cases} cases of theme, width, zoom and motion`);
    await walk('390 ×2');
    await run(`document.querySelector('.app-shell').dataset.theme = 'light'`);
    win.setContentSize(1440, 900); wc.setZoomFactor(1); await later(500); await prepare();
    // Acceptance: each solid line opens its passage, the dashed one opens nothing.
    const pageNo = () => run(`return document.querySelector('.app-shell input[inputmode=numeric], .app-shell input[type=number]')?.value ?? [...document.querySelectorAll('.app-shell input')].map(i => i.value).find(v => /^\\d+$/.test(v))`);
    const away = async () => { await run(`document.activeElement.blur(); const c = [...document.querySelectorAll('canvas')][0]; let s = c; while (s && !(s.scrollHeight > s.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; s.scrollTop = 6000; await wait(500)`); return pageNo(); };
    for (let i = 0; i < 4; i++) {
      const from = await away();
      const p = await run(`const g = ${at('concept')}.querySelectorAll('.plate-flow-edge')[${i}], l = g.querySelector('.plate-edge'); l.scrollIntoView({ block: 'center' }); await wait(120); const q = l.getPointAtLength(l.getTotalLength() * .2).matrixTransform(l.getScreenCTM()); return [q.x, q.y, g.querySelector('[data-dashed]') !== null]`);
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: Math.round(p[0]), y: Math.round(p[1]), button: 'left', clickCount: 1 });
      await later(900);
      const to = await pageNo();
      ok(from !== '1' && (p[2] ? to === from : to === '1'), `link ${i + 1}, ${p[2] ? 'dashed' : 'solid'}: page ${from} to ${to}`);
    }
    ok(await run(`return !!${at('concept')}.querySelector('.plate-quote')?.textContent.length`), 'the passage can be read under the map');
    await click(`${at('function')}.querySelector('.plate-guess button')`);
    ok(await run(`return !!${at('function')}.querySelector('.plate-marks [data-main]') && !!${at('function')}.querySelector('.plate-line[data-guess]')`), 'guess and answer both stand');
    await click(`${at('chart')}.querySelector('[data-tool=guess]')`);
    ok(await run(`return ${at('chart')}.querySelectorAll('.plate-grip').length >= 2 && !${at('chart')}.querySelector('.plate-marks [data-main]')`), 'a line chart can be guessed too');
    await shot('chart-guess');
    ok(requests.length === asked, 'no request from reading');
  }
  console.log(failed ? failed + ' failed' : 'all passed');
  app.exit(failed ? 1 : 0);
}).catch(async (error) => {
  console.error(error);
  if (out) writeFileSync(join(out, 'stopped-' + process.pid + '.png'), (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG());
  app.exit(1);
});
