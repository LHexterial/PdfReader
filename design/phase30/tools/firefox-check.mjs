// Runs the in-page part of a phase 30 check in the installed Firefox, headless, with a throwaway profile (WebDriver BiDi).
// node firefox-check.mjs <check.cjs> paper.pdf <dist> [width] [reduced] [shot.png]
import { spawn } from 'node:child_process';
import { createReadStream, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const [script, file, dist, width = '1280', reduced = '', shot] = process.argv.slice(2);
const source = readFileSync(script, 'utf8');
const check = source.slice(source.indexOf('async function check()'), source.indexOf("app.on('window-all-closed'"));
const types = { '.mjs': 'text/javascript', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const base = resolve(dist);
const server = createServer((req, res) => {
  if (req.url === '/fixture') return res.end(readFileSync(file));
  const url = req.url.split('?')[0];
  const path = resolve(base, `.${url === '/' ? '/index.html' : url}`);
  if (!path.startsWith(base + sep)) return res.writeHead(403).end();
  res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
  createReadStream(path).on('error', () => res.writeHead(404).end()).pipe(res);
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const profile = mkdtempSync(join(tmpdir(), 'ff-check-'));
writeFileSync(join(profile, 'user.js'), [
  ['ui.prefersReducedMotion', reduced === 'reduced' ? 1 : 0], ['browser.shell.checkDefaultBrowser', false], ['datareporting.policy.dataSubmissionEnabled', false],
  ['toolkit.telemetry.enabled', false], ['app.update.enabled', false], ['browser.startup.homepage_override.mstone', 'ignore'], ['network.captive-portal-service.enabled', false],
].map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});`).join('\n'));
const firefox = spawn('firefox', ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', '--width', width, '--height', '860', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
// A profile is about 120 MB, so it goes with the browser.
const quit = (code) => {
  const leave = () => { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); process.exit(code); };
  server.close();
  firefox.once('exit', leave);
  firefox.kill();
  setTimeout(() => { firefox.kill('SIGKILL'); setTimeout(leave, 500); }, 4000);
};
setTimeout(() => { console.error('timed out'); quit(1); }, 75_000).unref();
const address = await new Promise((done) => {
  let text = '';
  firefox.stderr.on('data', (chunk) => { text += chunk; const at = /WebDriver BiDi listening on (ws:\/\/\S+)/.exec(text); if (at) done(at[1]); });
});
const socket = new WebSocket(`${address}/session`);
await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
let id = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.method === 'log.entryAdded' && message.params.level === 'error') console.log('page error:', message.params.text?.slice(0, 200));
  waiting.get(message.id)?.(message);
};
const send = (method, params = {}) => new Promise((done, fail) => {
  const call = ++id;
  waiting.set(call, (message) => { waiting.delete(call); if (message.type === 'error') fail(new Error(message.message)); else done(message.result); });
  socket.send(JSON.stringify({ id: call, method, params }));
});
try {
  const { capabilities } = await send('session.new', { capabilities: {} });
  await send('session.subscribe', { events: ['log.entryAdded'] });
  const context = (await send('browsingContext.getTree')).contexts[0].context;
  await send('browsingContext.setViewport', { context, viewport: { width: +width, height: 860 } });
  await send('browsingContext.navigate', { context, url: `http://127.0.0.1:${server.address().port}/`, wait: 'complete' });
  const run = async (code) => {
    const { result, exceptionDetails } = await send('script.evaluate', { expression: `(async () => JSON.stringify(await (${code})()))()`, awaitPromise: true, target: { context } });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value && JSON.parse(result.value);
  };
  console.log('Firefox', capabilities.browserVersion, reduced);
  // A check may put records in the app's storage first; the app then starts with them.
  const seed = source.includes('async function seed()') && source.slice(source.indexOf('async function seed()'), source.indexOf('async function check()'));
  if (seed) {
    await run(seed);
    await send('browsingContext.reload', { context, wait: 'complete' });
  }
  const result = await run(check);
  for (const [name, seen] of Object.entries(result)) {
    if (Array.isArray(seen)) for (const row of seen) console.log(name.padEnd(26), JSON.stringify(row));
    else if (seen?.line) { console.log(name); for (const [field, value] of Object.entries(seen)) console.log('   ', field.padEnd(13), JSON.stringify(value)); } else console.log(name.padEnd(24), JSON.stringify(seen));
  }
  if (script.includes('panel-exit')) {
    await send('browsingContext.setViewport', { context, viewport: { width: 800, height: 860 } });
    await run(`async () => { await __do.wait(600); for (const [act, name] of [[__do.sidebar, '.left-sidebar'], [__do.inspector, '.right-inspector']]) if (document.querySelector(name)) { act(); await __do.wait(400); } }`);
    for (const [name, code] of [
      ['narrow sidebar opens', `() => __watch('left', __do.sidebar)`], ['narrow backdrop press', `() => __watch('left', () => document.querySelector('.drawer-backdrop').click())`],
      ['narrow inspector opens', `() => __watch('right', __do.inspector)`], ['narrow inspector closes', `() => __watch('right', __do.inspector)`],
    ]) console.log(name.padEnd(24), JSON.stringify(await run(code)));
  }
  if (shot) {
    await run(`async () => { window.__focus?.(); await new Promise((done) => setTimeout(done, 110)); for (const a of document.getAnimations()) a.pause(); }`);
    writeFileSync(shot, Buffer.from((await send('browsingContext.captureScreenshot', { context })).data, 'base64'));
  }
  quit(0);
} catch (error) { console.error(error.message); quit(1); }
