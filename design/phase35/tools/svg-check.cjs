// From the repository root: electron43 design/phase35/tools/svg-check.cjs
const { app, BrowserWindow } = require('electron');
const { join } = require('node:path');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
app.setPath('userData', mkdtempSync(join(tmpdir(), 'svg-check-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const { build } = await import('vite');
  const output = await build({ configFile: false, logLevel: 'error',
    build: {
      write: false, lib: { entry: join(__dirname, 'svg-browser.ts'), formats: ['iife'], name: 'SvgCheck' },
    }, define: { 'process.env.NODE_ENV': '"production"' } });
  const code = [output].flat()[0].output[0].code;
  const win = new BrowserWindow({ show: false, webPreferences: {
    sandbox: true, nodeIntegration: false, contextIsolation: true, backgroundThrottling: false,
  } });
  const wc = win.webContents;
  const requests = [], diagnostics = [];
  wc.session.webRequest.onBeforeRequest(({ url }, reply) => {
    requests.push(new URL(url).protocol);
    reply({ cancel: true });
  });
  wc.on('console-message', details => {
    if (details.level === 'error') diagnostics.push(details.message.slice(0, 140));
  });
  await win.loadURL('about:blank');
  const result = await wc.executeJavaScript(code + '\nSvgCheck.check()');
  console.log(JSON.stringify({ chromium: process.versions.chrome, requests, diagnostics, ...result }));
  app.exit(Number(Boolean(requests.length || diagnostics.length || result.errors.length || result.scripts)));
}).catch(error => { console.error(error); app.exit(1); });
