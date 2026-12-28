// Phase 33 WP9: how fast a full study sheet (300 blocks) opens, takes typing and scrolls, with real clicks and keys.
//   electron43 sheet-speed.cjs paper.pdf <dist>
// `click`: from the click to the next paint, as the browser times it. `script`: the longest stretch of work after it.
// STREAM=1 instead: main-thread work per frame while text arrives at the end of a 20,000-character reply.
// Drawn by the processor, not a graphics card. CPU=4 slows it four times. Nothing leaves the machine.
const { app, BrowserWindow, contentTracing } = require('electron');
const { readFileSync, createReadStream, mkdtempSync, writeFileSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const [file, dist, shots] = process.argv.slice(2);
const { LANG_UI = 'en', SIZE = '1440x900', ZOOM = '1', TOUCH, MEDIA = '', THEMES = 'light,sepia,dark' } = process.env;
const [width, height] = SIZE.split('x').map(Number);
const tag = [LANG_UI, SIZE, ZOOM !== '1' && 'z' + ZOOM, TOUCH && 'touch', MEDIA].filter(Boolean).join('-');
app.setPath('userData', mkdtempSync(join(tmpdir(), 'review-')));
app.disableHardwareAcceleration();
if (shots) mkdirSync(shots, { recursive: true });

const root = resolve(__dirname, '../../..');
const labels = eval('(' + readFileSync(join(root, 'src/components/sheet/labels.ts'), 'utf8').replace(/^[\s\S]*?sheetLabels = /, '').replace(/;\s*$/, '') + ')')[LANG_UI];
const zh = LANG_UI === 'zh-CN';
const later = (ms) => new Promise((done) => { setTimeout(done, ms); });
const RICH = zh
  ? '好的，我写在研习稿上。\n@@sheet 统计功效与样本量：四倍的读者只能让误差减半\n@@add\n## 基本想法\n\n**功效**是在效应确实存在时能够发现它的概率，误差随样本量的平方根缩小 [s1]。\n\n$$\nn = \\frac{2\\sigma^2 (z_{\\alpha} + z_{\\beta})^2}{\\delta^2}\n$$\n\n| 组别 | 读者人数 | 回忆率 |\n| --- | --- | --- |\n| 有停顿 | 40 | 64% |\n| 无停顿 | 38 | 51% |\n\n- 先确定值得发现的最小效应。\n- 再从以往研究中查找离散程度。\n\n> 样本太小的研究即使结果显著，也往往高估效应。\n\n```\nn = power(delta, sigma)\n```\n\n最后一段说明为什么这些数字不能直接照搬。\n@@end'
  : 'Here is a sheet.\n@@sheet Power and sample size: four times the readers only halve the scatter\n@@add\n## The idea\n\n**Power** is the chance to see an effect that is there. The scatter shrinks with the square root of the sample [s1].\n\n$$\nn = \\frac{2\\sigma^2 (z_{\\alpha} + z_{\\beta})^2}{\\delta^2}\n$$\n\n| Group | Readers | Recall |\n| --- | --- | --- |\n| Pauses | 40 | 64% |\n| None | 38 | 51% |\n\n- Pick the smallest effect worth finding.\n- Look up the scatter in earlier work.\n\n> A small study that finds something usually overstates it.\n\n```\nn = power(delta, sigma)\n```\n\nThe last paragraph says why these numbers can’t simply be copied.\n@@end';
const FULL = 'Here.\n@@sheet A full sheet\n@@add\n' + Array.from({ length: 60 }, (_, i) => `## Step ${i + 1}\n\n**Power** is the chance to see an effect that is there. The scatter shrinks with the square root of the sample, so four times the readers halve it.\n\n$$\nn_{${i}} = \\frac{2\\sigma^2 (z_{\\alpha} + z_{\\beta})^2}{\\delta^2}\n$$\n\n| Group | Readers | Recall |\n| --- | --- | --- |\n| Pauses | 40 | 64% |\n| None | 38 | 51% |\n\n- Pick the smallest effect worth finding.\n- Look up the scatter in earlier work.\n\n`).join('') + '@@end';
let mode = 'full', release = () => {};
async function answer(req, res) {
  for await (const _ of req);
  if (mode === 'fail') return res.writeHead(500).end('no');
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  const text = { full: FULL, rich: RICH, slow: '@@add\n' + (zh ? '还在写的一段' : 'A paragraph that is still being'), proof: '@@replace b2\n' + (zh ? '功效就是发现真实效应的概率。' : 'Power is the chance to see a real effect.') + '\n@@end' }[mode];
  await later(80);
  if (process.env.STREAM) {
    send({ content: FULL.slice(0, 20000) });
    await later(3000);
    // About 500 characters a second, as a quick model writes.
    for (let i = 20000; i < 24000 && !res.destroyed; i += 8) { send({ content: FULL.slice(i, i + 8) }); await later(16); }
    send({}, 'stop');
    return res.end('data: [DONE]\n\n');
  }
  send({ content: text });
  if (mode === 'slow') await new Promise((done) => { release = done; });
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

async function setup(labels) {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const until = async (read, what, tries = 250) => {
    for (let i = 0; i < tries; i++) { const found = read(); if (found) return found; await wait(20); }
    throw Error('Nothing for ' + what);
  };
  const named = (name, at = document) => [...(at ?? document).querySelectorAll('button, [role=tab]')].find((el) => !el.disabled && (el.textContent.trim() === name || el.getAttribute('aria-label') === name));
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch('/fixture')).blob()], 'A rather long file name for a paper about reading.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('[data-painted]'), 'the paper');
  await wait(700);
  const dock = () => document.querySelector('.sheet-dock:not([data-leaving])');
  const palette = async (label) => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
    const box = await until(() => document.querySelector('dialog[open] input, [role=dialog] input'), 'the palette');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, label);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    (await until(() => [...document.querySelectorAll('[role=option]')].find((el) => el.textContent.trim().startsWith(label)), label)).click();
    await wait(300);
  };
  const composer = async () => {
    if (!document.querySelector('.chat-composer textarea')) {
      if (innerWidth > 760 && !document.querySelector('.right-inspector')) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '|', code: 'Backslash', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      (await until(() => [...document.querySelectorAll(innerWidth > 760 ? '.right-inspector [role=tab]' : 'nav button')].find((el) => el.textContent.trim() === 'AI'), 'the AI tab')).click();
    }
    return until(() => document.querySelector('.chat-composer textarea'), 'the composer');
  };
  const send = async (text) => {
    const box = await composer();
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(60);
    box.closest('form').requestSubmit();
  };
  const field = (at, text) => {
    const el = document.querySelectorAll('.sheet-page [data-block]')[at].querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (color) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
  const lum = (v) => v.map((n) => ((n /= 255) <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)).reduce((s, n, i) => s + n * [.2126, .7152, .0722][i], 0);
  /** What is behind an element, and what it is painted with, counting the opacity of everything around it. */
  const contrast = (el) => {
    const chain = [];
    for (let at = el; at; at = at.parentElement) chain.unshift(at);
    let back = [255, 255, 255], fade = 1;
    for (const at of chain) {
      const s = getComputedStyle(at);
      fade *= +s.opacity;
      const painted = /gradient/.test(s.backgroundImage) && !at.matches('html, body, .app-shell') && s.backgroundImage.match(/(?:rgba?|oklch|oklab|color|hsla?)\([^()]*\)/)?.[0];
      const c = rgba(painted || s.backgroundColor);
      if (c[3]) back = over([c[0], c[1], c[2], c[3] * fade], back);
    }
    const s = getComputedStyle(el), c = rgba(s.color), front = over([c[0], c[1], c[2], c[3] * fade], back);
    const [x, y] = [lum(front), lum(back)].sort((m, n) => n - m);
    const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
    return { ratio: (x + .05) / (y + .05), need: large ? 3 : 4.5 };
  };
  const about = (el) => (el.getAttribute('aria-label') || el.textContent.trim() || el.className?.baseVal || el.className || el.tagName).toString().slice(0, 40);
  const onScreen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
  window.__audit = (coarse) => {
    const roots = ['.sheet-dock:not([data-leaving])', '.sheet-slip', '.sheet-card', '.chat-composer .chat-slip', '.chat-share, .chat-withheld'].flatMap((at) => [...document.querySelectorAll(at)]).filter(onScreen);
    const bad = new Set();
    for (const top of roots) {
      const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      while (walk.nextNode()) {
        const el = walk.currentNode.parentElement;
        if (!walk.currentNode.data.trim() || seen.has(el) || !onScreen(el) || el.closest('.visually-hidden, annotation, .katex-mathml, [data-state=draft], :disabled')) continue;
        seen.add(el);
        const { ratio, need } = contrast(el);
        if (ratio < need - .02) bad.add(`contrast ${ratio.toFixed(2)}: ${about(el)}`);
        const s = getComputedStyle(el);
        if (!el.closest('[data-tip]') && ((el.scrollWidth > el.clientWidth + 1 && s.overflowX !== 'visible' && s.overflowX !== 'auto' && el.clientWidth) || (el.scrollHeight > el.clientHeight + 3 && s.overflowY === 'hidden' && el.clientHeight))) bad.add(`cut off: ${about(el)}`);
      }
      const box = top.getBoundingClientRect();
      const body = top.querySelector('.nb-body');
      if (body && body.scrollWidth > body.clientWidth + 1) bad.add('the sheet scrolls sideways');
      const controls = [...top.querySelectorAll('button, select, [role=separator]'), ...(top.matches('button') ? [top] : [])].filter(onScreen);
      for (const el of controls) {
        const r = el.getBoundingClientRect(), near = el.closest('.nb-body') ? null : box;
        if (near && (r.right > near.right + 1 || r.left < near.left - 6 || r.bottom > near.bottom + 1)) bad.add(`past the edge: ${about(el)}`);
        if (!el.getAttribute('aria-label') && !el.textContent.trim()) bad.add(`no name: ${el.className}`);
        const least = coarse ? 44 : 24;
        const hit = getComputedStyle(el, '::before');
        const w = Math.max(r.width, parseFloat(hit.width) || 0), h = Math.max(r.height, parseFloat(hit.height) || 0);
        if (!el.matches('.page-cite, .nb-divider, .nb-link, .nb-handle, a') && (w < least - .5 || h < least - .5)) bad.add(`small ${Math.round(w)}x${Math.round(h)}: ${about(el)}`);
      }
      for (const [i, a] of controls.entries()) for (const b of controls.slice(i + 1)) {
        if (a.contains(b) || b.contains(a) || a.matches('.nb-divider') || b.matches('.nb-divider')) continue;
        const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
        // A row scrolled under the header is covered, not in the way.
        if (!!a.closest('.nb-body') !== !!b.closest('.nb-body')) continue;
        const across = Math.min(p.right, q.right) - Math.max(p.left, q.left), down = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        if (across > 1 && down > 1) bad.add(`overlap: ${about(a)} / ${about(b)}`);
      }
    }
    const side = document.documentElement.scrollWidth - innerWidth;
    if (side > 0) bad.add(`the window scrolls sideways by ${side}`);
    if (!roots.length) bad.add('nothing to look at');
    return [...bad];
  };
  window.__t = { wait, until, named, dock, palette, composer, send, field, labels,
    side: (open) => { for (const at of ['.right-inspector', '.left-sidebar']) { const panel = document.querySelector(at); if (panel && !open) panel.querySelector('.panel-close, [aria-label^="Close"], [aria-label^="关闭"]')?.click(); } } };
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
  const win = new BrowserWindow({ width, height, useContentSize: true, show: false, webPreferences: { offscreen: true, backgroundThrottling: false, partition: 'check' } });
  const web = win.webContents;
  web.on('console-message', (details) => { if (details.level === 'error' && !/500/.test(details.message)) console.error('page:', details.message); });
  const page = `http://127.0.0.1:${server.address().port}/`;
  const run = (code) => web.executeJavaScript(`(async () => { const { wait, until, named, dock, palette, composer, send, field, labels, side } = window.__t ?? {}; ${code} })()`);
  await win.loadURL(page);
  web.setZoomFactor(+ZOOM);
  web.debugger.attach('1.3');
  const cdp = (method, params) => web.debugger.sendCommand(method, params);
  await cdp('Emulation.setUserAgentOverride', { userAgent: web.getUserAgent(), acceptLanguage: LANG_UI });
  if (TOUCH) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const features = { reduce: [{ name: 'prefers-reduced-motion', value: 'reduce' }], forced: [{ name: 'forced-colors', value: 'active' }], contrast: [{ name: 'prefers-contrast', value: 'more' }] }[MEDIA];
  if (features) await cdp('Emulation.setEmulatedMedia', { features });
  await later(900);
  await run(`window.__db = (await indexedDB.databases())[0].name; await (${seed})('${page}v1');`);
  await win.loadURL(page);
  await later(600);
  await run(`await (${setup})(${JSON.stringify(labels)});`);
  console.log(tag, JSON.stringify(await run(`return { lang: document.documentElement.lang, css: innerWidth, coarse: matchMedia('(pointer: coarse)').matches, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, forced: matchMedia('(forced-colors: active)').matches }`)));

  win.focusOnWebView();
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  const show = (name, value) => console.log(name.padEnd(26), JSON.stringify(value));
  if (process.env.STREAM) {
    await run(`await send('Explain power on a study sheet'); await until(() => document.querySelectorAll('.sheet-page [data-block]').length > 100, 'the first 20,000', 500); await wait(1200); ${process.env.STREAM === 'sheet' ? 'side(false);' : ''} await wait(400);`);
    await later(1600);
    await contentTracing.startRecording({ included_categories: ['toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline'] });
    const from = await run('return document.querySelector(".sheet-page").textContent.length;');
    await later(5000);
    const to = await run('return document.querySelector(".sheet-page").textContent.length;');
    const { traceEvents } = JSON.parse(readFileSync(await contentTracing.stopRecording(), 'utf8'));
    const pid = web.getOSProcessId();
    const main = traceEvents.find((e) => e.name === 'thread_name' && e.pid === pid && e.args.name === 'CrRendererMain')?.tid;
    const on = traceEvents.filter((e) => e.pid === pid && e.tid === main && e.ph === 'X');
    let end = 0; // Outermost tasks only; the ones inside them would count twice.
    const tasks = on.filter((e) => /RunTask/.test(e.name)).sort((x, y) => x.ts - y.ts || y.dur - x.dur).filter((e) => e.ts >= end && (end = e.ts + e.dur));
    const start = Math.min(...tasks.map((e) => e.ts)), frames = new Map();
    for (const e of tasks) { const n = Math.floor((e.ts - start) / 16667); frames.set(n, (frames.get(n) ?? 0) + e.dur / 1000); }
    const work = Array.from({ length: Math.max(...frames.keys()) + 1 }, (_, i) => frames.get(i) ?? 0).sort((a, b) => a - b);
    // The page's own share: script, style and layout, without the browser's drawing, tracing and messages.
    const own = new Map();
    let past = 0;
    for (const e of on.filter((e) => /^(FunctionCall|FireAnimationFrame|RunMicrotasks|EvaluateScript|UpdateLayoutTree|Layout|MinorGC|MajorGC)$/.test(e.name)).sort((x, y) => x.ts - y.ts || y.dur - x.dur)) {
      if (e.ts < past) continue;
      past = e.ts + e.dur;
      const n = Math.floor((e.ts - start) / 16667); own.set(n, (own.get(n) ?? 0) + e.dur / 1000);
    }
    const mine = Array.from({ length: work.length }, (_, i) => own.get(i) ?? 0).sort((a, b) => a - b);
    const part = {};
    for (const e of on) if (/^(FunctionCall|FireAnimationFrame|UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|Commit|MajorGC|MinorGC|HitTest|IntersectionObserverController::computeIntersections)$/.test(e.name)) part[e.name] = (part[e.name] ?? 0) + e.dur / 1000;
    show('text arriving', { from, to, frames: work.length, median: +work[work.length >> 1].toFixed(1), p95: +work[Math.floor(work.length * .95)].toFixed(1), worst: +work.at(-1).toFixed(1), page: { median: +mine[mine.length >> 1].toFixed(1), p95: +mine[Math.floor(mine.length * .95)].toFixed(1), worst: +mine.at(-1).toFixed(1) }, perFrame: Object.fromEntries(Object.entries(part).map(([k, v]) => [k, +(v / work.length).toFixed(2)])) });
    return app.quit();
  }
  await run(`await send('Explain power on a study sheet'); await until(() => document.querySelectorAll('.sheet-page [data-block]').length === 300, '300 blocks', 900); await wait(2500); side(false); await wait(500);
    window.__events = []; new PerformanceObserver((list) => { for (const e of list.getEntries()) __events.push({ name: e.name, ms: Math.round(e.duration), work: Math.round(e.processingEnd - e.processingStart), wait: Math.round(e.processingStart - e.startTime) }); }).observe({ type: 'event', durationThreshold: 16 });
    window.__long = []; new PerformanceObserver((list) => { for (const e of list.getEntries()) __long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });`);
  if (process.env.CPU) await cdp('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU });
  const click = async (find) => {
    const [x, y] = await run(`const el = ${find}; const r = el.getBoundingClientRect(); __events.length = __long.length = 0; return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];`);
    web.sendInputEvent({ type: 'mouseMove', x, y });
    web.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    web.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    await later(1100);
    return run(`return { click: Math.max(0, ...__events.filter((e) => e.name === 'click').map((e) => e.ms)), script: Math.max(0, ...__long), long: __long.length };`);
  };
  const opens = [], leaves = [], tabs = [];
  for (let i = 0; i < 5; i++) {
    leaves.push(await click('named(labels.aside, dock())'));
    opens.push(await click("document.querySelector('.sheet-slip')"));
  }
  show('put aside', leaves);
  show('opened from the slip', opens);
  for (let i = 0; i < 3; i++) {
    await click("[...document.querySelectorAll('.notebook [role=tab]')][1]");
    tabs.push(await click("[...document.querySelectorAll('.notebook [role=tab]')][0]"));
  }
  show('back from the notebook tab', tabs);
  await run(`const el = document.querySelectorAll('.sheet-page [data-block]')[151].querySelector('textarea'); el.scrollIntoView({ block: 'center' }); el.focus(); await wait(400); __events.length = __long.length = 0;`);
  for (const c of 'typing in the middle of a full sheet') { web.sendInputEvent({ type: 'keyDown', keyCode: c === ' ' ? 'Space' : c.toUpperCase() }); web.sendInputEvent({ type: 'char', keyCode: c }); web.sendInputEvent({ type: 'keyUp', keyCode: c === ' ' ? 'Space' : c.toUpperCase() }); await later(60); }
  await later(700);
  show('typing', await run(`const all = __events.filter((e) => e.name === 'keypress' || e.name === 'keydown' || e.name === 'input').map((e) => e.ms).sort((a, b) => a - b); return { over16: all.length, worst: all.at(-1) ?? 0, long: __long, text: document.activeElement.value.length };`));
  show('scrolling', await run(`document.activeElement.blur(); const body = dock().querySelector('.nb-body'); body.scrollTop = 0; await wait(300); __long.length = 0; const gaps = []; let last = performance.now(); for (let i = 0; i < 90; i++) { body.scrollTop += 180; await new Promise(requestAnimationFrame); const now = performance.now(); gaps.push(now - last); last = now; } gaps.sort((a, b) => a - b); return { median: Math.round(gaps[45]), p95: Math.round(gaps[85]), worst: Math.round(gaps[89]), long: __long };`));
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
