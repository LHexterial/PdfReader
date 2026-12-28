// Drives the built app under the security policy. See policy.mjs for the modes and how to run it.
// Everything outside the app is mocked here. No reader profile, account or real service is used.
const electron = require('electron');
const { app, BrowserWindow, session } = electron;
const http = require('node:http');
const { readFileSync, existsSync, statSync } = require('node:fs');
const { extname, join, resolve } = require('node:path');
const { CONTENT_SECURITY_POLICY, mimeTypeFor } = require('../../../desktop/lib.cjs');

const { POLICY_SHELL: shell, POLICY_MODE: mode, POLICY_TEMP: temp } = process.env;
const DIST = resolve(__dirname, '../../../dist');
const fixture = join(temp, 'policy.pdf');
app.setPath('userData', join(temp, 'profile'));
app.commandLine.appendSwitch('lang', 'en-US');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const passed = [], failed = [], violations = [], served = new Set(), requests = [];
let stage = 'start', servicePort, appPort, appServer;
const pause = ms => new Promise(done => setTimeout(done, ms));
const check = (name, ok, detail) => { (ok ? passed : failed).push(ok ? name : name + (detail ? ': ' + detail : '')); };

// ---- Mock services -------------------------------------------------------------------------------------------
const wav = Buffer.alloc(44 + 800);
wav.write('RIFF', 0); wav.writeUInt32LE(836, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(800, 40); wav.fill(128, 44);
const answer = 'A set answer.\n\n| Site | Count |\n| --- | --- |\n| North | 12 |\n\n$$E = mc^2$$\n\nDone.';
const stored = {};
/** Answers for one external request: [status, type, body]. */
function service(method, url, body) {
  const { hostname, pathname } = new URL(url);
  if (method === 'OPTIONS') return [204, 'text/plain', ''];
  if (pathname.endsWith('/chat/completions')) {
    const request = JSON.parse(body);
    const content = /set answer/.test(body) || request.tools ? answer
      : /Reply with just OK/.test(body) ? 'OK' : '{"summaryZh":"模拟译文","meanings":[]}';
    if (!request.stream) return [200, 'application/json', JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] })];
    const events = content.match(/[\s\S]{1,12}/g).map(text => ({ choices: [{ delta: { content: text } }] }));
    events.push({ choices: [{ delta: {}, finish_reason: 'stop' }] });
    return [200, 'text/event-stream', events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n'];
  }
  if (hostname === 'api.dictionaryapi.dev') {
    const word = decodeURIComponent(pathname.split('/').pop());
    const audio = `${word === 'harbor' ? 'http' : 'https'}://audio.example/${word}.wav`;
    return [200, 'application/json', JSON.stringify([{ word, phonetic: '/x/', phonetics: [{ audio }],
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: `Mock definition of ${word}.` }] }] }])];
  }
  if (hostname === 'api.mymemory.translated.net') return [200, 'application/json', '{"responseData":{"translatedText":"机器译文"},"responseStatus":200}'];
  if (pathname.endsWith('.wav')) return [200, 'audio/wav', wav];
  if (hostname === 'api.github.com') {
    if (method !== 'GET') stored.gist = Object.values(JSON.parse(body).files)[0].content;
    return [200, 'application/json', JSON.stringify({ id: 'mock1', public: false, files: stored.gist ? { 'lexipdf-sync.json': { content: stored.gist } } : {} })];
  }
  if (pathname === '/dav/sync.json') {
    if (method === 'PUT') { stored.dav = body; return [201, 'text/plain', '']; }
    return stored.dav ? [200, 'application/json', stored.dav] : [404, 'text/plain', ''];
  }
  return [404, 'text/plain', 'No mock'];
}
const corsFor = headers => ({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': headers || '*', 'Access-Control-Expose-Headers': '*' });
const read = async stream => { const parts = []; for await (const part of stream) parts.push(part); return Buffer.concat(parts).toString(); };

const listen = handler => new Promise(done => {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1', () => done(server));
});

// ---- Policy per mode -----------------------------------------------------------------------------------------
// report:  only watches. enforce: the app exactly as shipped, plus a watching copy so that workers report too.
const watching = () => `${CONTENT_SECURITY_POLICY}; report-uri http://127.0.0.1:${servicePort}/report`;
const withoutMeta = html => html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '');

const started = (async () => {
  const services = await listen(async (request, response) => {
    const body = await read(request);
    if (request.url === '/report') {
      const report = JSON.parse(body)['csp-report'];
      violations.push({ stage, directive: report['effective-directive'], blocked: report['blocked-uri'], source: report['source-file'] || report['document-uri'] });
      return response.writeHead(204, corsFor()).end();
    }
    requests.push({ stage, method: request.method, url: `http://127.0.0.1:${servicePort}${request.url}`, body });
    const [status, type, out] = service(request.method, `http://127.0.0.1${request.url}`, body);
    response.writeHead(status, { 'Content-Type': type, ...corsFor(request.headers['access-control-request-headers']) }).end(out);
  });
  servicePort = services.address().port;
  appServer = await listen((request, response) => {
    const path = new URL(request.url, 'http://x').pathname;
    const file = join(DIST, path === '/' ? 'index.html' : path);
    if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
    served.add(path);
    const html = extname(file) === '.html';
    const headers = { 'Content-Type': mimeTypeFor(file), 'Cache-Control': 'no-cache',
      'Content-Security-Policy-Report-Only': watching() };
    const bytes = readFileSync(file);
    response.writeHead(200, headers).end(html && mode === 'report' ? withoutMeta(bytes.toString()) : bytes);
  });
  appPort = appServer.address().port;
})();

function mockHttps() {
  session.defaultSession.protocol.handle('https', async request => {
    const body = request.body ? await request.text() : '';
    requests.push({ stage, method: request.method, url: request.url, body });
    const [status, type, out] = service(request.method, request.url, body);
    return new Response(status === 204 ? null : out, { status, headers: { 'Content-Type': type,
      ...corsFor(request.headers.get('access-control-request-headers')) } });
  });
  session.defaultSession.prependListener('will-download', (_event, item) => {
    const file = join(temp, 'export.pdf');
    item.setSavePath(file);
    item.once('done', (_done, state) => { if (state === 'completed') downloads.push(file); });
  });
}
const downloads = [];

async function openWeb() {
  await Promise.all([started, app.whenReady()]);
  mockHttps();
  const win = new BrowserWindow({ width: 1320, height: 860, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  await win.loadURL(`http://127.0.0.1:${appPort}/`);
  return win;
}

/** The real desktop entry, loaded before Electron is ready. Only its app-protocol responses are watched, and in report mode relaxed. */
async function openDesktop() {
  // Registered first, so it runs before the entry installs its own protocol.
  app.whenReady().then(() => {
    const target = session.defaultSession.protocol, handle = target.handle.bind(target);
    target.handle = (scheme, handler) => handle(scheme, scheme !== 'lexipdf' ? handler : async request => {
      await started;
      const response = await handler(request);
      served.add(new URL(request.url).pathname);
      const headers = new Headers(response.headers);
      if (response.ok && headers.get('content-security-policy') !== CONTENT_SECURITY_POLICY) failed.push('desktop header missing on ' + request.url);
      headers.set('Content-Security-Policy-Report-Only', watching());
      if (mode === 'enforce') return new Response(response.body, { status: response.status, headers });
      headers.delete('content-security-policy');
      const html = headers.get('content-type').includes('html');
      if (html) headers.delete('content-length');
      return new Response(html ? withoutMeta(await response.text()) : response.body, { status: response.status, headers });
    });
    mockHttps();
  });
  const created = new Promise(done => app.once('browser-window-created', (_event, win) => done(win)));
  process.argv.push(`--user-data-dir=${join(temp, 'profile')}`, fixture);
  require('../../../desktop/main.cjs');
  const win = await created;
  if (!win.webContents.getURL() || win.webContents.isLoadingMainFrame()) await new Promise(done => win.webContents.once('did-finish-load', done));
  return win;
}

// ---- Page helpers, run inside the app ------------------------------------------------------------------------
const helpers = `window.H = {
  visible: node => node.getClientRects().length > 0,
  button: (name, root = document) => [...root.querySelectorAll('button,[role=tab],[role=menuitem],[role=option]')].filter(H.visible)
    .find(node => (node.getAttribute('aria-label') || node.textContent).trim() === name),
  click(name, root) { const node = H.button(name, root); if (!node) throw Error('No button ' + name); node.click(); return true; },
  set(node, value) {
    const proto = node instanceof HTMLSelectElement ? HTMLSelectElement : node instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(node, value);
    node.dispatchEvent(new Event(node instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true;
  },
  field: name => [...document.querySelectorAll('label')].filter(H.visible).find(node => node.textContent.trim().startsWith(name))?.querySelector('input,select'),
  text: () => document.body.innerText,
};
window.refused = [];
document.addEventListener('securitypolicyviolation', event => refused.push(event.effectiveDirective + ' ' + event.disposition));
window.sounds = [];
const NativeAudio = window.Audio;
window.Audio = function (source) {
  const audio = new NativeAudio(source);
  for (const type of ['playing', 'error']) audio.addEventListener(type, () => sounds.push(type + ' ' + source));
  return audio;
};
true`;

async function drive(win) {
  const web = win.webContents;
  const run = code => web.executeJavaScript(code, true).catch(error => { throw Error(`${stage}: ${error.message || error} in ${code.slice(0, 90)}`); });
  const until = async (code, label = code, ms = 6000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await run(code)) return true; await pause(60); }
    throw Error(`${stage}: timed out on ${label}\n${(await run('document.body.innerText')).slice(-900)}`);
  };
  const step = async (name, work) => {
    stage = name;
    try { await work(); passed.push(name); } catch (error) { failed.push(`${name}: ${error.message}`); }
  };
  const palette = async command => {
    web.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] });
    await until(`!!document.querySelector('dialog[open] input,[role=dialog] input,[role=combobox]')`, 'palette');
    await run(`H.set(document.querySelector('dialog[open] input,[role=dialog] input,[role=combobox]'), ${JSON.stringify(command)})`);
    await until(`[...document.querySelectorAll('[role=option]')].some(node => node.textContent.includes(${JSON.stringify(command)}))`, 'palette ' + command);
    await run(`[...document.querySelectorAll('[role=option]')].find(node => node.textContent.includes(${JSON.stringify(command)})).click()`);
  };
  await run(helpers);

  await step('open a PDF with JPEG 2000, JBIG2, ICC and CJK text', async () => {
    if (shell === 'web') await run(`(() => {
      const bytes = Uint8Array.from(atob(${JSON.stringify(readFileSync(fixture).toString('base64'))}), c => c.charCodeAt(0));
      const transfer = new DataTransfer(); transfer.items.add(new File([bytes], 'policy.pdf', { type: 'application/pdf' }));
      const input = document.querySelector('input[type=file][accept*=".pdf"]'); input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await until(`!!document.querySelector('.pdf-canvas') && document.querySelector('.textLayer')?.textContent.includes('pilot')`, 'page text');
    // Sample the middle of each painted patch, in PDF points.
    const patch = (x, y) => `(() => { const c = document.querySelector('.pdf-canvas'); const k = c.width / 600;
      return [...c.getContext('2d').getImageData(${x} * k, (800 - ${y}) * k, 1, 1).data].slice(0, 3); })()`;
    const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 30);
    // A canvas that isn't painted yet reads as black, so wait for the red patch and for the last one drawn.
    await until(`(${patch(90, 640)})[0] > 150 && (${patch(90, 640)})[1] < 120 && Math.max(...${patch(450, 640)}) > 60 && Math.min(...${patch(450, 640)}) < 200`, 'painted page');
    const jpx = await run(patch(90, 640)), jbig2 = await run(patch(210, 640)), icc = await run(patch(330, 640));
    check('JPEG 2000 pixels', near(jpx, [200, 40, 40]), jpx.join());
    check('JBIG2 pixels', near(jbig2, [0, 0, 0]), jbig2.join());
    check('ICC pixels', icc[0] < 140 && icc[2] > 90, icc.join());
    // pdf.js drops its ICC decoder on any address that isn't http(s), so the desktop paints with the fallback conversion.
    for (const file of ['openjpeg.wasm', 'jbig2.wasm', '.bcmap', ...(shell === 'web' ? ['qcms_bg.wasm', '.icc'] : [])]) {
      check('fetched ' + file, [...served].some(path => path.endsWith(file)), [...served].filter(path => path.includes('pdf-assets')).join(' '));
    }
    check('no decoder fallback', ![...served].some(path => path.includes('nowasm')));
    check('workers ran', [...served].some(path => /pdf\.worker/.test(path)));
  });

  await step('online dictionary and pronunciation', async () => {
    if (!await run(`!!document.querySelector('#manual-translation')`)) {
      if (!await run(`!!H.button('Lookup')`)) await palette('Inspector');
      await until(`!!H.button('Lookup') || !!document.querySelector('#manual-translation')`, 'inspector');
      if (!await run(`!!document.querySelector('#manual-translation')`)) await run(`H.click('Lookup')`);
    }
    for (const word of ['lantern', 'harbor']) {
      await until(`!!document.querySelector('#manual-translation')`);
      await run(`H.set(document.querySelector('#manual-translation'), '${word}')`);
      await run(`H.click('Translate text')`);
      await until(`H.text().includes('Mock definition of ${word}')`);
      await run(`sounds.length = 0; H.click('Play English pronunciation')`);
      await until('sounds.length > 0', 'audio event');
      const sound = await run('sounds[0]');
      check(`recording plays for ${word}`, sound === `playing https://audio.example/${word}.wav`, sound);
    }
  });

  await step('machine translation', async () => {
    await run(`H.set(document.querySelector('#manual-translation'), 'The pilot covered three quiet sites.')`);
    await run(`H.click('Translate text')`);
    await until(`H.text().includes('机器译文')`);
  });

  await step('AI services and connection tests', async () => {
    await run(`window.dispatchEvent(new CustomEvent('lexipdf:open-settings', { detail: 'translation' }))`);
    await until(`!!H.field('Base URL')`, 'translation settings');
    const local = `http://127.0.0.1:${servicePort}/v1`;
    for (const base of ['https://api.openai.com/v1', 'https://api.deepseek.com', 'https://openrouter.ai/api/v1', local]) {
      await run(`H.set(H.field('Base URL'), ${JSON.stringify(base)}) && H.set(H.field('Model'), 'mock')`);
      // A new address clears the key, so it goes in last.
      await pause(60);
      await run(`H.set(document.querySelector('.provider-fields .secret-input input'), 'mock-key')`);
      await pause(60);
      const before = requests.length;
      await run(`H.click('Test connection')`);
      await until(`H.text().includes('Connection successful.')`, base);
      check('connection ' + base.replace(local, 'http loopback'), requests.slice(before).some(entry => entry.url.startsWith(base)));
    }
    await run(`(() => { const box = document.querySelector('[aria-labelledby=ai-settings-heading] input[type=checkbox]'); if (!box.checked) box.click(); return true; })()`);
    await pause(80);
    await run(`H.click('Save settings')`);
    await until(`!document.querySelector('dialog[open]')`, 'settings closed');
    await run(`H.set(document.querySelector('#manual-translation'), 'A second quiet sentence for the model.')`);
    await run(`H.click('Translate text')`);
    await until(`H.text().includes('模拟译文')`);
  });

  await step('assistant answer with a table, KaTeX and an area crop', async () => {
    await run(`H.click('AI')`);
    await until(`!!document.querySelector('.chat-composer textarea')`, 'composer');
    await run(`H.click('Attach')`);
    await until(`!!H.button('Capture area')`);
    await run(`H.click('Capture area')`);
    await pause(400);
    const box = await run(`(() => { const r = document.querySelector('.pdf-canvas').getBoundingClientRect(); return [r.x, r.y, r.width / 600]; })()`);
    const zoom = web.getZoomFactor();
    const at = (x, y) => ({ x: Math.round((box[0] + x * box[2]) * zoom), y: Math.round((box[1] + (800 - y) * box[2]) * zoom) });
    const [a, b] = [at(50, 700), at(390, 590)];
    web.sendInputEvent({ type: 'mouseMove', ...a });
    web.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...a });
    for (let i = 1; i <= 6; i++) { web.sendInputEvent({ type: 'mouseMove', button: 'left', modifiers: ['leftButtonDown'], x: Math.round(a.x + (b.x - a.x) * i / 6), y: Math.round(a.y + (b.y - a.y) * i / 6) }); await pause(20); }
    web.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...b });
    await until(`document.querySelector('.chat-slip img')?.naturalWidth > 10`, 'crop preview');
    await run(`H.set(document.querySelector('.chat-composer textarea'), 'Give me the set answer.')`);
    await pause(60);
    await run(`document.querySelector('.chat-composer').requestSubmit()`);
    await pause(200);
    if (await run(`!!H.button('Allow and send')`)) await run(`H.click('Allow and send')`);
    await until(`!!document.querySelector('.ai-chat .katex') && !!document.querySelector('.ai-chat table')`, 'set answer');
    await until(`[...document.fonts].some(font => /KaTeX/.test(font.family) && font.status === 'loaded')`, 'KaTeX font');
    check('crop sent as an image', requests.some(entry => entry.stage === stage && entry.body.includes('data:image/')));
  });

  await step('export an annotated PDF', async () => {
    await palette('Export annotated PDF');
    const end = Date.now() + 9000;
    while (!downloads.length && Date.now() < end) await pause(60);
    if (!downloads.length) throw Error('nothing downloaded: ' + (await run('H.text()')).slice(-300));
    check('exported bytes are a PDF', readFileSync(downloads[0]).subarray(0, 5).toString() === '%PDF-');
  });

  await step('WebDAV and Gist sync', async () => {
    await run(`window.dispatchEvent(new CustomEvent('lexipdf:open-settings', { detail: 'backup' }))`);
    await until(`!!H.field('Sync provider')`, 'sync settings');
    const setups = {
      webdav: { 'WebDAV file URL': `http://127.0.0.1:${servicePort}/dav/sync.json`, 'WebDAV username': 'reader' },
      'github-gist': { 'GitHub personal access token': 'mock-token' },
    };
    for (const [backend, fields] of Object.entries(setups)) {
      await run(`H.set(H.field('Sync provider'), '${backend}')`);
      await pause(100);
      for (const [name, value] of Object.entries(fields)) {
        await run(`H.set(H.field(${JSON.stringify(name)}) || [...document.querySelectorAll('input')].filter(H.visible).find(i => i.type === 'password'), ${JSON.stringify(value)})`);
      }
      await pause(80);
      if (backend === 'webdav') {
        await run(`H.click('Test connection')`);
        await until(`H.text().includes('Connection successful.')`);
      }
      await run(`[...document.querySelectorAll('.sync-action')].find(H.visible).click()`);
      await until(`H.text().includes('Sync completed.')`, backend + ' sync');
      check(backend + ' wrote a snapshot', !!stored[backend === 'webdav' ? 'dav' : 'gist']);
    }
    await run(`H.click('Close settings') `).catch(() => run(`document.querySelector('dialog[open]')?.dispatchEvent(new Event('cancel', { cancelable: true }))`));
  });

  await step('blob image and data font', async () => {
    check('blob image', await run(`(async () => { const u = URL.createObjectURL(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'], { type: 'image/svg+xml' }));
      const i = new Image(); i.src = u; await i.decode(); return i.width === 4; })()`));
    const font = [...served].find(path => /KaTeX_Main-Regular.*woff2$/.test(path));
    check('data font', !!font && await run(`(async () => { const blob = await (await fetch('.${font}')).blob();
      const url = await new Promise(done => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.readAsDataURL(blob); });
      return (await new FontFace('Probe', 'url(' + url + ')').load()).status === 'loaded'; })()`));
  });

  if (shell === 'web') await step('service worker, then a reload with the server gone', async () => {
    await until(`navigator.serviceWorker.getRegistration().then(r => !!r?.active)`, 'service worker');
    // The first visit isn't controlled. One online reload fills the cache, as for a returning reader.
    const reload = async () => { const loaded = new Promise(done => web.once('did-finish-load', done)); web.reload(); await loaded; await run(helpers); };
    await reload();
    await until(`!!navigator.serviceWorker.controller && !!document.querySelector('#root > *')`);
    await pause(500);
    appServer.closeAllConnections(); await new Promise(done => appServer.close(done));
    await reload();
    await until(`!!document.querySelector('#root > *')`, 'offline shell');
    check('offline page keeps the policy', mode === 'report' || await run(`!!document.querySelector('meta[http-equiv="Content-Security-Policy"]')`));
  });

  // Everything above must be silent. Everything below must not be.
  const quiet = violations.slice();
  stage = 'injection';
  await run('refused.length = 0; true');
  const injected = await run(`(async () => {
    const script = document.createElement('script'); script.textContent = 'window.injectedScript = true'; document.head.append(script);
    const holder = document.createElement('div'); holder.innerHTML = '<img src="x:" onerror="window.injectedHandler = true">'; document.body.append(holder);
    const remote = document.createElement('script'); remote.src = 'https://scripts.example/x.js'; document.head.append(remote);
    const srcdoc = document.createElement('iframe'); srcdoc.src = 'https://frames.example/'; document.body.append(srcdoc);
    const object = document.createElement('object'); object.data = 'https://frames.example/o'; document.body.append(object);
    const base = document.createElement('base'); base.href = 'https://frames.example/'; document.head.append(base);
    const worker = new Worker(URL.createObjectURL(new Blob(['let ran = false; try { ran = (0, eval)("true"); } catch {} postMessage(ran);'], { type: 'text/javascript' })));
    const workerEvaluated = await new Promise(done => { worker.onmessage = event => done(event.data); worker.onerror = () => done('error'); });
    let evaluated = false; try { evaluated = (0, eval)('true'); } catch {}
    await new Promise(done => setTimeout(done, 600));
    const based = document.baseURI.startsWith('https://frames.example'); base.remove();
    return { script: !!window.injectedScript, handler: !!window.injectedHandler, evaluated, workerEvaluated, based, refused: [...new Set(refused)].sort() };
  })()`);
  const reached = requests.filter(entry => entry.stage === stage).map(entry => entry.url);
  if (mode === 'enforce') {
    check('inline script refused', !injected.script);
    check('inline handler refused', !injected.handler);
    check('eval refused', !injected.evaluated);
    check('eval in a worker refused', injected.workerEvaluated === false, String(injected.workerEvaluated));
    check('base address refused', !injected.based);
    check('remote script, frame and object never requested', reached.length === 0, reached.join(' '));
  } else check('report-only lets the injected script run', injected.script);
  for (const directive of ['script-src-elem', 'script-src-attr', 'script-src', 'frame-src', 'object-src', 'base-uri']) {
    check(`${directive} violation seen`, injected.refused.some(entry => entry.startsWith(directive + ' ')), injected.refused.join(', '));
  }
  await pause(200);
  const late = violations.slice(quiet.length);
  check('page reports reach the collector', late.some(entry => entry.directive === 'frame-src'));
  check('worker reports reach the collector', late.some(entry => entry.directive === 'script-src' && entry.source.startsWith('blob')), JSON.stringify(late));
  return { quiet, injected };
}

(async () => {
  const result = await drive(await (shell === 'web' ? openWeb() : openDesktop()));
  check('zero violations while reading', result.quiet.length === 0, JSON.stringify(result.quiet));
  console.log('RESULT ' + JSON.stringify({ shell, mode, chromium: process.versions.chrome, passed, failed, violations: result.quiet, injected: result.injected.refused }));
  app.exit(failed.length ? 1 : 0);
})().catch(error => { console.error(error); console.log('RESULT ' + JSON.stringify({ shell, mode, passed, failed: [...failed, String(error)] })); app.exit(1); });
setTimeout(() => { console.log('RESULT ' + JSON.stringify({ shell, mode, passed, failed: [...failed, 'timed out in ' + stage] })); app.exit(2); }, 75_000);
