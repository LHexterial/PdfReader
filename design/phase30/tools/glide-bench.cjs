// Phase 30 WP0 benchmark. Prints one JSON line per run.
//   RUNS=5 MODE=zoom|burst|jump|fits|wheel|panel|focus DPR=2 electron43 glide-bench.cjs paper.pdf <dist> off stack pages
// A version can name its own build, to compare two production builds: today=<dist-a> glide=<dist-b> (pass - as <dist>).
// `zoom` presses one zoom key at a time; `burst` presses ten, 60ms apart; `wheel` is today's Ctrl + wheel zoom, the
// yardstick; `panel` toggles the inspector and `focus` Focus mode. Frames are counted two ways: rAF intervals (the main thread) and the
// frames the compositor really delivered (`paint` events of the off-screen window).
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const [file, dist, ...variants] = process.argv.slice(2);
const bytes = readFileSync(file);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'glide-')));
if (!process.env.GPU) app.disableHardwareAcceleration();

async function measure(mode, dpr, fixture) {
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const events = [], long = [], glides = [];
  window.__readingTrace = (event, page) => events.push([performance.now(), event, page]);
  window.__glideTrace = (event) => glides.push([performance.now(), event]);
  Object.defineProperty(window, 'devicePixelRatio', { value: dpr });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) long.push([e.startTime, e.duration]);
  }).observe({ type: 'longtask' });
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch(fixture)).blob()], 'fixture.pdf', { type: 'application/pdf' }));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  const opened = performance.now();
  while (!document.querySelector('[data-painted]')) {
    if (performance.now() - opened > 20000) throw Error(`No first paint: ${document.body.innerText.slice(0, 300)}`);
    await wait(10);
  }
  await wait(1200);
  const root = document.querySelector('.reader-scroll');
  root.scrollTop = root.scrollHeight * .5;
  await wait(1500);
  const LINE = .38;
  const key = (value, code) => document.body.dispatchEvent(new KeyboardEvent('keydown', {
    key: value, code, bubbles: true, cancelable: true,
  }));
  const pages = [...root.querySelectorAll('.pdf-page')];
  const linePoint = () => {
    const view = root.getBoundingClientRect();
    const y = view.top + root.clientHeight * LINE;
    const page = pages.find((el) => { const r = el.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
    if (!page) return undefined;
    const r = page.getBoundingClientRect();
    return { page, y: (y - r.top) / r.height, at: y };
  };
  const wheel = (deltaY) => {
    const r = root.getBoundingClientRect();
    root.dispatchEvent(new WheelEvent('wheel', {
      deltaY, ctrlKey: true, bubbles: true, cancelable: true,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
    }));
  };
  const steps = [];
  const observe = async (act, span) => {
    const point = linePoint();
    const frames = [];
    const begin = performance.now();
    const from = { scale: pages[0].getBoundingClientRect().width, scrollTop: root.scrollTop };
    let live = true, last;
    const tick = (now) => {
      if (!live) return;
      const r = point?.page.getBoundingClientRect();
      frames.push({
        t: now - begin, gap: last === undefined ? 0 : now - last, width: r && r.width,
        drift: r ? r.top + r.height * point.y - point.at : null,
        desk: root.clientWidth, sh: root.scrollHeight, bar: root.offsetHeight - root.clientHeight,
      });
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await act();
    const acted = performance.now();
    await wait(span);
    live = false;
    const end = performance.now();
    steps.push({
      begin, acted, end, frames, from, to: { scale: pages[0].getBoundingClientRect().width, scrollTop: root.scrollTop },
      long: long.filter(([t]) => t >= begin - 5 && t < end), glides: glides.filter(([t]) => t >= begin && t < end),
      events: events.filter(([t]) => t >= begin && t < end),
    });
  };
  if (mode === 'zoom') {
    for (const up of [1, 1, 1, 0, 0, 0, 1, 1, 0, 0]) await observe(() => key(up ? '=' : '-', up ? 'Equal' : 'Minus'), 480);
  } else if (mode === 'burst') {
    for (const up of [1, 0, 1, 0]) {
      await observe(async () => {
        for (let i = 0; i < 10; i++) { key(up ? '=' : '-', up ? 'Equal' : 'Minus'); await wait(60); }
      }, 600);
    }
  } else if (mode === 'wheel') {
    for (const up of [1, 0, 1, 0, 1, 0]) {
      await observe(async () => { for (let i = 0; i < 4; i++) { wheel(up ? -100 : 100); await wait(40); } }, 500);
    }
  } else if (mode === 'jump') {
    // Fit width and back to 100%: the largest changes one key can make.
    for (const fit of [1, 0, 1, 0, 1, 0]) await observe(() => key(fit ? 'w' : '0', fit ? 'KeyW' : 'Digit0'), 560);
  } else if (mode === 'fits') {
    // Fit width, Fit page, Fit column and out again.
    const shift = () => document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'W', code: 'KeyW', shiftKey: true, bubbles: true, cancelable: true,
    }));
    for (let i = 0; i < 2; i++) {
      for (const act of [() => key('w', 'KeyW'), shift, shift, () => key('f', 'KeyF'), () => key('0', 'Digit0')]) await observe(act, 620);
    }
  } else {
    // Under Fit width a panel toggle resizes the page too.
    key('w', 'KeyW');
    await wait(700);
    for (let i = 0; i < 6; i++) {
      await observe(() => document.body.dispatchEvent(new KeyboardEvent('keydown', {
        ...(mode === 'focus' ? { key: 'F', code: 'KeyF' } : { key: '|', code: 'Backslash', ctrlKey: true }),
        shiftKey: true, bubbles: true, cancelable: true,
      })), mode === 'focus' ? 650 : 480);
    }
  }
  return { origin: performance.timeOrigin, pages: pages.length, stackHeight: root.scrollHeight, steps };
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  if (process.env.GPU) {
    // The status is only right once the GPU process has reported in.
    await app.getGPUInfo('complete').catch(() => undefined);
    console.error('gpu', JSON.stringify(app.getGPUFeatureStatus()));
  }
  const mode = process.env.MODE || 'zoom';
  const dpr = Number(process.env.DPR || 2);
  for (let run = 0; run < Number(process.env.RUNS || 1); run++) {
    const offset = run % variants.length;
    for (const variant of [...variants.slice(offset), ...variants.slice(0, offset)]) {
      const [name, own] = variant.split('=');
      const base = resolve(own ?? dist);
      const fixture = `/${randomUUID()}`;
      const server = createServer((req, res) => {
        if (req.url === fixture) return res.end(bytes);
        const url = req.url.split('?')[0];
        const path = resolve(base, `.${url === '/' ? '/index.html' : url}`);
        if (!path.startsWith(base + sep)) return res.writeHead(403).end();
        res.setHeader('Content-Type', {
          '.mjs': 'text/javascript', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
          '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
        }[extname(path)] || 'application/octet-stream');
        createReadStream(path).on('error', () => res.writeHead(404).end()).pipe(res);
      });
      await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
      const win = new BrowserWindow({
        width: 1440, height: 900, show: false,
        webPreferences: { offscreen: true, backgroundThrottling: false, partition: randomUUID() },
      });
      win.webContents.setFrameRate(60);
      const paints = [];
      win.webContents.on('paint', () => paints.push(performance.timeOrigin + performance.now()));
      win.webContents.on('console-message', (details) => { if (details.level === 'error') console.error(details.message); });
      const [glide, hold = 'line'] = name.split(':');
      await win.loadURL(`http://127.0.0.1:${server.address().port}/?glide=${glide}&hold=${hold}&ms=${process.env.MS || 160}`);
      const result = await win.webContents.executeJavaScript(`(${measure})(...${JSON.stringify([mode, dpr, fixture])})`);
      for (const step of result.steps) {
        step.paints = paints.map((t) => t - result.origin).filter((t) => t >= step.begin && t < step.end).map((t) => t - step.begin);
      }
      console.log(JSON.stringify({
        run, variant: name, mode, dpr, gpu: Boolean(process.env.GPU), file: file.split(sep).pop(),
        electron: process.versions.electron, ...result,
      }));
      win.destroy();
      server.close();
    }
  }
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
