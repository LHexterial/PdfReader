// electron43 scripts/reading-bench.cjs sample.pdf dist [other-build ...]
const { app, BrowserWindow } = require('electron');
const { readFileSync, createReadStream, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, extname, sep } = require('node:path');
const { createServer } = require('node:http');
const { createHash, randomUUID } = require('node:crypto');
const [file, ...builds] = process.argv.slice(2);
const profiles = new Map();
if (process.env.PROFILE_BUILD) {
  const names = process.env.PROFILE_BUILD.split(',');
  const sizes = process.env.PROFILE_CHUNKS?.split(',').map(Number);
  if (['soak','split-fling'].includes(process.env.MODE) || names.some(name=>!builds.includes(name))
    || (sizes && sizes.length!==names.length)) {
    throw Error('Expected one profile size per named single-pane build');
  }
  names.forEach((name,i)=>profiles.set(name,require('./reading-worker-probes.cjs')(sizes?.[i])));
} else if (process.env.PROFILE_CHUNKS) throw Error('PROFILE_CHUNKS requires PROFILE_BUILD');
const bytes = readFileSync(file);
const hash = createHash('sha256').update(bytes).digest('hex');
app.setPath('userData', mkdtempSync(join(tmpdir(), 'reading-')));
app.disableHardwareAcceleration();

async function measure(mode, steps, dpr, fixture, verifyPixels, profile, path) {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const events = [], frames = [], long = [], samples = [];
  const workers = [];
  const channel = profile ? new BroadcastChannel('pdf-reading-profile') : null;
  if (channel) channel.onmessage = ({data}) => {
    for (const field of ['start','ready','first','frame','end']) {
      if (data[field]!=null) data[field] -= performance.timeOrigin;
    }
    workers.push(data);
  };
  window.__readingTrace = (...args) => events.push([performance.now(), ...args]);
  Object.defineProperty(window, 'devicePixelRatio', { value: dpr });
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) long.push([e.startTime, e.duration]);
  }).observe({ type: 'longtask' });
  const data = new DataTransfer();
  data.items.add(new File([await (await fetch(fixture)).blob()], 'fixture.pdf', {type:'application/pdf'}));
  const input = document.querySelector('input[multiple][type=file][accept*="pdf"]');
  input.files = data.files;
  const t = performance.now();
  input.dispatchEvent(new Event('change', { bubbles: true }));
  while (!document.querySelector('[data-painted]')) {
    if (performance.now() - t > 15000) throw Error('First paint timed out '+document.body.innerText.slice(0,500)+JSON.stringify(events.slice(-5)));
    await wait(5);
  }
  const first = performance.now() - t;
  const root = document.querySelector('.reader-scroll');
  const box = root.getBoundingClientRect();
  const canvas = root.querySelector('[data-painted] canvas');
  const density = canvas.width / canvas.getBoundingClientRect().width;
  await wait(1100 - first);
  const splitSoak = mode === 'soak' && path === 'split';
  if (mode === 'split-fling' || splitSoak) {
    // The same document is open twice. Measure each DOM viewport directly,
    // since the two panes can have jobs with identical page numbers.
    for (const key of ['w','v']) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', {
        key, code:'Key'+key.toUpperCase(), altKey:key==='w', bubbles:true, cancelable:true,
      }));
      await wait(50);
    }
    await wait(900);
    const roots = [...document.querySelectorAll('.reader-scroll')];
    if (roots.length !== 2) throw Error('Expected two PDF panes');
    roots[1].scrollTop = roots[1].scrollHeight;
    await wait(1100);
    if (splitSoak) return setupSoak(roots);
    const panes = roots.map(()=>({blank:0, valid:0, recovery:null}));
    const visible = node => {
      const box = node.getBoundingClientRect();
      return [...node.querySelectorAll('[data-page-number]')].filter(page=>{
        const r = page.getBoundingClientRect();
        return r.top < box.bottom && r.bottom > box.top && r.left < box.right && r.right > box.left;
      });
    };
    const begin = performance.now();
    for (let i=0; i<steps; i++) {
      roots.forEach((node,index)=>{
        const top = node.scrollTop;
        node.scrollTop += index ? -850 : 850;
        if (node.scrollTop !== top) panes[index].moved = performance.now();
      });
      if (i === steps-1) break;
      await wait(32);
      roots.forEach((node,index)=>{
        const box = node.getBoundingClientRect();
        const page = document.elementFromPoint(box.x+box.width/2, box.y+box.height/2)?.closest('[data-page-number]');
        if (!page || !node.contains(page)) return;
        panes[index].valid++;
        if (!page.querySelector('[data-painted]')) panes[index].blank++;
      });
    }
    const targets = roots.map(visible);
    const end = performance.now();
    while (performance.now()-end < 1400) {
      targets.forEach((pages,index)=>{
        const pane = panes[index];
        if (pages.length && pages.every(p=>p.querySelector('[data-painted]:not([data-preview])'))) {
          pane.recovery ??= performance.now()-pane.moved;
        } else pane.recovery = null;
      });
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    panes.forEach((pane,index)=>{
      if (!pane.valid || !pane.moved) throw Error('Missing split samples or movement');
      pane.landing = targets[index].map(page=>+page.dataset.pageNumber);
    });
    return {mode, steps, dpr, first, begin, end, panes, events};
  }
  if (mode === 'soak') return setupSoak([root]);

  function setupSoak(roots) {
    if (!['standard','split','deep'].includes(path)) throw Error('Unknown SOAK_PATH');
    const resources = {cache:0, scratch:0, pending:0};
    let errors = 0, peakWork = 0, draws = 0, blits = 0;
    const trace = (key, page, value) => {
      if (Object.hasOwn(resources, key)) resources[key] = value;
      if (key === 'error') errors++;
      if (key === 'finish') draws++;
      if (key === 'blit') blits++;
      peakWork = Math.max(peakWork, resources.pending + resources.scratch);
    };
    // Preserve the initial cache counters without retaining a growing event log.
    for (const [,key,page,value] of events) trace(key,page,value);
    events.length = 0;
    window.__readingTrace = trace;
    const limits = roots.map(node=>node.scrollHeight-node.clientHeight);
    if (limits.some(n=>n<=0)) throw Error('Expected scrollable panes');
    function snapshot(node) {
      const box = node.getBoundingClientRect();
      const pages = [...node.querySelectorAll('[data-page-number]')].filter(page=>{
        const r = page.getBoundingClientRect();
        return r.top < box.bottom && r.bottom > box.top && r.left < box.right && r.right > box.left;
      });
      const bytes = selector => [...node.querySelectorAll(selector)].reduce((n,c)=>n+c.width*c.height*4,0);
      return {front:bytes('.pdf-canvas'), back:bytes('.pdf-canvas-preview'), y:node.scrollTop,
        pages:pages.map(page=>+page.dataset.pageNumber),
        painted:pages.length>0 && pages.every(page=>!!page.querySelector('[data-painted]:not([data-preview]) .pdf-canvas'))};
    }
    window.readingCycle = async () => {
      const checkpoints = [];
      for (const sign of [1,-1]) {
        for (let i=1; i<=35; i++) {
          roots.forEach((node,index)=>{
            if (path === 'standard') node.scrollTop += sign*450;
            else {
              const step = sign>0 ? i : 35-i;
              node.scrollTop = limits[index]*(index ? 35-step : step)/35;
            }
          });
          await wait(65);
        }
        await wait(1000);
        checkpoints.push(roots.map(snapshot));
      }
      const [home] = checkpoints[1];
      const result = {...resources, front:home.front, back:home.back, y:home.y,
        painted:checkpoints.flat().every(p=>p.painted), checkpoints, errors, draws, blits, peakWork};
      draws = blits = errors = 0;
      peakWork = resources.pending + resources.scratch;
      return result;
    };
    return {mode, path, limits, dpr, density, first};
  }
  if (mode === 'fling-up') {
    root.scrollTop = root.scrollHeight;
    await wait(1100);
  }
  const visiblePages = new Set();
  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const page = entry.target;
      if (entry.isIntersecting) {
        visiblePages.add(page);
        window.__readingTrace('visible', +page.dataset.pageNumber, +!!page.querySelector('[data-painted]'));
      } else visiblePages.delete(page);
    }
  }, {root});
  for (const page of root.querySelectorAll('[data-page-number]')) visibility.observe(page);
  let ready, last, peak = 0, moved = performance.now(), top = root.scrollTop;
  const begin = moved;
  const tick = now => {
    if (last) frames.push(now-last);
    last = now;
    if (top !== root.scrollTop) {
      ready = undefined;
      moved = performance.now();
      top = root.scrollTop;
    }
    if (visiblePages.size && [...visiblePages].every(el=>el.querySelector('[data-painted]:not([data-preview])'))) {
      ready ??= performance.now();
    } else ready = undefined;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  for (let i=0; i<steps; i++) {
    if (mode === 'wheel' || mode === 'reverse') {
      root.dispatchEvent(new WheelEvent('wheel', {deltaY: mode === 'reverse' && i>=steps/2 ? -450 : 450,
        bubbles:true, cancelable:true, clientX:box.x+box.width/2, clientY:box.y+box.height/2}));
      await wait(40);
    } else {
      const rapid = ['fling','fling-up','fling-reverse'].includes(mode);
      const up = mode === 'fling-up' || (mode === 'fling-reverse' && i >= steps/2);
      root.scrollTop += rapid ? (up ? -850 : 850) : 320;
      await wait(rapid ? 32 : 65);
    }
    const y = box.y + box.height/2;
    const page = [...root.querySelectorAll('[data-page-number]')].find(el => {
      const r = el.getBoundingClientRect();
      return r.top <= y && r.bottom > y;
    });
    if (page) samples.push([performance.now(), root.scrollTop, +page.dataset.pageNumber, !!page.querySelector('[data-painted]')]);
    peak = Math.max(peak, [...root.querySelectorAll('canvas')].reduce((n,c)=>n+c.width*c.height*4,0));
  }
  const end = performance.now();
  const scrollFrames = frames.length;
  const intervals = frames.slice().sort((a,b)=>a-b);
  await wait(700);
  const visible = [...root.querySelectorAll('[data-page-number]')].filter(el=>{
    const r = el.getBoundingClientRect();
    return r.bottom > box.top && r.top < box.bottom;
  });
  const result = { mode, steps, dpr, density, first, begin, end, moved, peak, frames, scrollFrames, long, samples, events,
    landing: visible.map(el=>+el.dataset.pageNumber),
    recovery: ready === undefined ? null : ready - moved,
    settled: visible.length > 0 && visible.every(el=>el.querySelector('[data-painted]:not([data-preview])')),
    p95: intervals[Math.ceil(intervals.length*.95)-1], blank:samples.filter(s=>!s[3]).length, valid:samples.length };
  if (channel) {
    channel.close();
    if (!workers.some(row=>row.type==='render') || !workers.some(row=>row.type==='parse')) {
      throw Error('Missing PDF.js worker telemetry');
    }
    result.workers = workers;
  }
  if (verifyPixels && result.settled) {
    // Freeze the trace before pixel readback. Never store the page pixels.
    const snapshot = structuredClone(result);
    snapshot.pixels = await Promise.all(visible.map(async el=>{
      const canvas = el.querySelector('[data-painted] canvas.pdf-canvas');
      const {width,height} = canvas;
      const pixels = canvas.getContext('2d').getImageData(0,0,width,height).data;
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels));
      const hash = Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
      return {page:+el.dataset.pageNumber,width,height,hash};
    }));
    return snapshot;
  }
  return result;
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  if (!builds.length) throw Error('Pass a production build directory');
  for (let run=0; run<Number(process.env.RUNS || 1); run++) {
    const offset = run % builds.length;
    for (const build of [...builds.slice(offset), ...builds.slice(0,offset)]) {
      const base = resolve(build);
      const probes = profiles.get(build);
      const fixture = '/' + randomUUID();
      const server = createServer((req,res)=>{
        if (req.url === fixture) return res.end(bytes);
        const path = resolve(base, '.' + (req.url === '/' ? '/index.html' : req.url.split('?')[0]));
        if (!path.startsWith(base+sep)) return res.writeHead(403).end();
        res.setHeader('Content-Type', ({'.mjs':'text/javascript','.html':'text/html','.js':'text/javascript','.css':'text/css',
          '.wasm':'application/wasm','.svg':'image/svg+xml'})[extname(path)] || 'application/octet-stream');
        const worker = /\/pdf\.(worker|renderer)\.min-[\w-]+\.mjs$/.exec(path);
        if (worker && probes) return res.end(probes[worker[1]]);
        createReadStream(path).on('error',()=>res.writeHead(404).end()).pipe(res);
      });
      await new Promise(done=>server.listen(0,'127.0.0.1',done));
      const win = new BrowserWindow({width:1440,height:900, show:false,
        webPreferences:{offscreen:true,backgroundThrottling:false, partition:randomUUID()}});
      win.webContents.on("console-message", (details)=>{if(details.level==="error") console.error(details.message)});
      await win.loadURL('http://127.0.0.1:'+server.address().port);
      const opts = [process.env.MODE || 'wheel', Number(process.env.STEPS ?? 35), Number(process.env.DPR || 2), fixture, process.env.VERIFY_PIXELS === '1', Boolean(probes), process.env.SOAK_PATH || 'standard'];
      const execute = () => win.webContents.executeJavaScript('('+measure+')(...'+JSON.stringify(opts)+')');
      let peakKiB = 0;
      const pid = win.webContents.getOSProcessId();
      const timer = process.env.SAMPLE_MEMORY === '1' && setInterval(()=>{
        const memory = app.getAppMetrics().find(m=>m.pid===pid)?.memory;
        if (memory) peakKiB = Math.max(peakKiB, memory.workingSetSize);
      },100);
      const result = await execute().finally(()=>clearInterval(timer));
      if (timer) {
        if (!peakKiB) throw Error('Missing renderer memory samples');
        result.peakKiB = peakKiB;
      }
      console.log(JSON.stringify({run, build, hash, chunkSize:probes?.chunkSize, electron:process.versions.electron, ...result}));
      if (process.env.WARM && !opts[1] && result.mode !== 'soak') {
        // Isolated benchmark partition only. Keep IndexedDB and browser caches,
        // but prevent session restore from racing the manual file selection.
        await win.webContents.executeJavaScript("localStorage.removeItem('lexipdf:session-tabs')");
        await win.loadURL('http://127.0.0.1:'+server.address().port);
        const warm = await execute();
        console.log(JSON.stringify({run, build, hash, chunkSize:probes?.chunkSize, electron:process.versions.electron, warm:true, ...warm}));
      }
      if (result.mode === 'soak') {
        if (process.env.PRINT_RENDERER_PID === '1') console.error(win.webContents.getOSProcessId());
        const start = Date.now();
        while (Date.now()-start < Number(process.env.MINUTES || 30)*60000) {
          const sample = await win.webContents.executeJavaScript('window.readingCycle()');
          const pid = win.webContents.getOSProcessId();
          const memory = app.getAppMetrics().find(m=>m.pid === pid)?.memory;
          console.log(JSON.stringify({ms:Date.now()-start, memory, ...sample}));
        }
      }
      win.destroy();
      server.close();
    }
  }
  app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
