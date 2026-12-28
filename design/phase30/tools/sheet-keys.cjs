// Phase 33 WP9: the study sheet by keyboard alone, with real key presses, and what a screen reader is given.
//   electron43 sheet-keys.cjs paper.pdf <dist>
// `stops`: each Tab stop and whether its focus ring shows. `->`: where focus is after a control that goes away is
// pressed; "nowhere" means it was lost. `said`: what the status lines read out. Nothing leaves the machine.
const { app, BrowserWindow } = require('electron');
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
let mode = 'rich', release = () => {};
async function answer(req, res) {
  for await (const _ of req);
  if (mode === 'fail') return res.writeHead(500).end('no');
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\n');
  const text = { rich: RICH, slow: '@@add\n' + (zh ? '还在写的一段' : 'A paragraph that is still being'), proof: '@@replace b2\n' + (zh ? '功效就是发现真实效应的概率。' : 'Power is the chance to see a real effect.') + '\n@@end' }[mode];
  await later(80);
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
        if ((el.scrollWidth > el.clientWidth + 1 && s.overflowX !== 'visible' && s.overflowX !== 'auto' && el.clientWidth) || (el.scrollHeight > el.clientHeight + 3 && s.overflowY === 'hidden' && el.clientHeight)) bad.add(`cut off: ${about(el)}`);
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
  web.focus();
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  const key = async (keyCode, modifiers = [], wait = 60) => {
    web.sendInputEvent({ type: 'rawKeyDown', keyCode, modifiers });
    if (keyCode === 'Enter' || keyCode === 'Space') web.sendInputEvent({ type: 'char', keyCode: keyCode === 'Enter' ? '\r' : ' ', modifiers });
    web.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    await later(wait);
  };
  const type = async (text) => { for (const c of text) { web.sendInputEvent({ type: 'char', keyCode: c }); await later(4); } await later(120); };
  await run(`window.__at = () => { const el = document.activeElement; if (!el || el === document.body) return 'nowhere'; const s = getComputedStyle(el), b = getComputedStyle(el, '::before'); const r = el.getBoundingClientRect(); const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' || (b.content !== 'none' && b.boxShadow !== 'none') || !!el.closest('.chat-composer'); const host = el.closest('.sheet-proof') ? 'proof' : el.closest('.sheet-recent') ? 'recent' : el.closest('.sheet-dock') ? 'sheet' : el.closest('.notebook') ? 'notebook' : el.matches('.sheet-slip') ? 'slip' : el.matches('.reader-scroll') ? 'page' : el.closest('.chat-composer') ? 'chat' : 'elsewhere'; return host + ': ' + (el.getAttribute('aria-label') || el.textContent.trim() || el.tagName).slice(0, 34) + (ring || el.matches('textarea, section, .reader-scroll') ? '' : ' NO RING') + (r.bottom < 0 || r.top > innerHeight ? ' OFF SCREEN' : ''); };`);
  const at = () => run('return window.__at();');
  const show = (name, value) => console.log(name.padEnd(30), typeof value === 'string' ? value : JSON.stringify(value));
  /** Tabs until the wanted control has focus. */
  const reach = async (name, limit = 60, back) => {
    for (let i = 0; i < limit; i++) { if ((await at()).includes(name)) return i; await key('Tab', back ? ['shift'] : [], 25); }
    throw Error(`Tab never reached ${name}; at ${await at()}`);
  };
  const press = async (name, wait = 500, back) => { await reach(name, 60, back); await key('Enter', [], wait); };
  const front = async () => { await run(`dock().querySelector('[role=tab][aria-selected=true]').focus();`); };

  await run(`side(false); await wait(300); document.querySelector('.reader-scroll').focus(); window.__said = []; const heard = new Map(); setInterval(() => { for (const el of document.querySelectorAll('[role=status], [role=alert], [aria-live]')) { if (!el.closest('.sheet-dock, .right-inspector')) continue; const text = el.textContent.trim(); if (text && heard.get(el) !== text) { heard.set(el, text); __said.push(text.slice(0, 90)); } } }, 40);`);
  await key('K', ['control'], 400); await type('Study sheet'); await key('Enter', [], 900);
  show('palette -> ', await at());
  await key('Right', [], 700); show('arrow to the other tab -> ', await at());
  await key('Left', [], 700); show('arrow back -> ', await at());
  mode = 'rich';
  await run(`await send('Explain power on a study sheet'); await until(() => document.querySelectorAll('.sheet-page [data-block]').length > 6, 'the blocks', 400); await wait(700); side(false); await wait(400);`);
  show('said while writing', await run('return window.__said.splice(0);'));
  await front();
  const stops = [];
  for (let i = 0; i < 80; i++) { const now = await at(); if (!now.startsWith('sheet') || (i && now === stops[0])) { stops.push('OUT: ' + now); break; } stops.push(now.replace('sheet: ', '')); await key('Tab', [], 25); }
  show('stops', stops);

  await front();
  await reach('Paragraph', 60).catch(() => {});
  await run(`document.querySelectorAll('.sheet-page [data-block]')[2].querySelector('textarea').focus(); await wait(80);`);
  await key('Down', ['alt', 'shift'], 250); show('move a block down -> ', [await at(), await run(`return [...document.querySelectorAll('.sheet-page [data-block]')].indexOf(document.activeElement.closest('[data-block]'));`)]);
  await key('Z', ['control'], 200); show('undo -> ', await at());
  await key('Escape', [], 100); show('Esc from the text -> ', await at());
  await key('Escape', [], 100); show('Esc again -> ', await at());

  await front(); await run(`document.querySelectorAll('.sheet-page [data-block]')[7].querySelector('textarea').focus();`);
  await press('Delete block', 250); show('delete a block -> ', await at());
  await key('Z', ['control'], 200); show('undo that -> ', [await at(), await run(`return document.querySelectorAll('.sheet-page [data-block]').length;`)]);

  await front(); await run(`document.querySelectorAll('.sheet-page [data-block]')[1].querySelector('textarea').focus();`);
  await press(labels.keepBlock, 700); show('add to notebook -> ', await at());
  await run(`document.querySelectorAll('.sheet-page [data-block]')[1].querySelector('textarea').focus();`);
  await press(labels.revise, 700); show('revise with AI -> ', await at());
  await run(`document.querySelector('.chat-composer .chat-slip .icon-button').click(); field(1, 'In my own words.'); await wait(200);`);
  mode = 'proof';
  await run(`await send('Shorten the first paragraph'); await until(() => document.querySelector('.sheet-proof'), 'the proof', 400); await wait(400);`);
  show('said with a proof', await run('return window.__said.splice(0);'));
  await front(); await press(labels.check, 300, true); show('n changes to check -> ', await at());
  await key('Enter', [], 400); show('apply -> ', await at());
  await key('Z', ['control'], 200);

  mode = 'slow';
  await run(`await send('Add a paragraph'); await until(() => document.querySelector('.sheet-pen'), 'the pen', 400); await wait(200); side(false); await wait(200);`);
  await front(); await press(labels.stop, 500, true); release(); show('stop -> ', await at());
  await front(); await press(labels.undo, 400, true); show('undo change -> ', await at());

  await front(); await press(labels.recent, 500); show('recent -> ', await at());
  await key('Tab', [], 50); await key('Tab', [], 50); await key('Tab', [], 50); await reach('Power', 12); show('in the list', await at());
  await key('Escape', [], 400); show('Esc from the list -> ', await at());
  await front(); await press(labels.recent, 500); await reach('Power', 12); await key('Enter', [], 600); show('open from the list -> ', await at());

  await front(); await press(labels.aside, 600); show('put aside -> ', await at());
  await key('Enter', [], 700); show('bring back -> ', await at());
  await front(); await press(labels.close, 600); show('close -> ', await at());
  await run(`(await until(() => named('Undo'), 'undo')).focus();`); await key('Enter', [], 700); show('undo close -> ', await at());
  await front(); await press(labels.recent, 500); await reach(labels.discard, 14); await key('Enter', [], 700); show('discard -> ', await at());
  await run(`(await until(() => named('Undo'), 'undo')).focus();`); await key('Enter', [], 700); show('undo discard -> ', await at());
  await run(`await until(() => document.querySelector('.sheet-recent li .nb-row'), 'the row'); document.querySelector('.sheet-recent li .nb-row').click(); await wait(600);`);
  await front(); await press(labels.keep, 900, true); show('keep -> ', await at());
  show('said at the end', await run('return window.__said.splice(0);'));
  await front(); await press(labels.show, 900, true); show('show in notebook -> ', await at());

  // What a screen reader is given.
  await run(`(await until(() => [...document.querySelectorAll('.notebook [role=tab]')].find((el) => el.getAttribute('aria-label') === labels.name), 'the tab')).click(); await wait(500);`);
  mode = 'rich';
  await run(`await send('Explain power on a study sheet'); await until(() => document.querySelectorAll('.sheet-page [data-block]').length > 6, 'the blocks', 400); await wait(500);`);
  await cdp('Accessibility.enable');
  const { nodes } = await cdp('Accessibility.getFullAXTree');
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const start = nodes.find((n) => n.role?.value === 'region' && /^Power|^Study sheet/.test(n.name?.value ?? ''));
  const lines = [];
  const walk = (n, depth) => {
    if (!n) return;
    const role = n.role?.value, prop = (name) => n.properties?.find((p) => p.name === name)?.value.value;
    if (!n.ignored && !['generic', 'none', 'InlineTextBox', 'StaticText', 'LineBreak'].includes(role)) lines.push('  '.repeat(depth) + role + (n.name?.value ? ` "${n.name.value.slice(0, 60)}"` : '') + (prop('readonly') ? ' readonly' : '') + (n.value?.value && role === 'textbox' ? ` = "${String(n.value.value).slice(0, 30)}"` : ''));
    for (const id of n.childIds ?? []) walk(byId.get(id), depth + (n.ignored || role === 'generic' ? 0 : 1));
  };
  walk(start, 0);
  console.log(lines.slice(0, 75).join('\n'));
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
