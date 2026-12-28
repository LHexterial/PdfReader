const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('disable-gpu');
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 800, height: 900,
    webPreferences: { offscreen: true, backgroundThrottling: false, sandbox: true, contextIsolation: true } });
  window.webContents.session.webRequest.onBeforeRequest((details, done) =>
    done({ cancel: !details.url.startsWith('file:') && !details.url.startsWith('data:') }));
  await window.loadFile(process.env.BENCH_FILE);
  const result = await window.webContents.executeJavaScript('window.runBench()');
  console.log(JSON.stringify({ chromium: process.versions.chrome, ...result }));
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
