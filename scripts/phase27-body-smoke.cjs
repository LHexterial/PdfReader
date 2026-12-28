// Run with an empty temporary HOME and a local Vite server. No reader profile or accounts.
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const samples = require('../reports/phase27/body/verification.json');

const home = process.env.HOME;
if (!/^\/tmp\/lexi-body-lab\.[a-zA-Z0-9]+$/.test(home)) throw new Error('Use a fresh temporary HOME.');
app.setPath('userData', home);
app.setPath('sessionData', home);
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1100, height: 810, show: true,
    webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  const web = win.webContents;
  const run = code => web.executeJavaScript(code);
  web.on('console-message', details => {
    if (details.level === 'error') console.error(details.message);
  });
  web.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, done) =>
    done({ cancel: new URL(details.url).origin !== 'http://127.0.0.1:5297' }));
  async function until(condition) {
    for (let i = 0; i < 120; i++) {
      if (await run(condition)) return;
      await pause(100);
    }
    throw new Error(await run('document.body.innerText.slice(-300)'));
  }
  await win.loadURL('http://127.0.0.1:5297/scripts/phase27-body.html');
  for (const key of ['mixed', 'cid', 'zh', 'en']) {
    if (key !== 'mixed') await run(`document.querySelector('select').value='${key}';document.querySelector('select').dispatchEvent(new Event('change'))`);
    await until("!document.querySelector('#save').disabled");
    assert.equal(await run('document.querySelectorAll("canvas").length'), 2);
    if (key === 'mixed') {
      win.setContentSize(1120, 860);
      await until('innerWidth >= 1000');
      await pause(300);
      const capture = await web.capturePage();
      assert.ok(capture.getSize().width >= 1000);
      writeFileSync(join(home, 'preview.png'), capture.toPNG());
    }
    const file = join(home, key + '.pdf');
    const download = new Promise(resolve => {
      web.session.once('will-download', (_, item) => {
        item.setSavePath(file);
        item.once('done', (_, state) => resolve([state, item.getFilename()]));
      });
    });
    await run("document.querySelector('#save').click()");
    assert.deepEqual(await download, ['completed', 'LexiPDF-' + key + '-revised.pdf']);
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), samples[key].outputHash);
    console.log(key, 'download verified');
  }
  await run("document.querySelector('#replacement').value='星';document.querySelector('#replacement').dispatchEvent(new Event('input'))");
  assert.equal(await run("document.querySelector('#save').disabled"), true);
  await until("document.querySelector('#status').textContent.includes('字形')");
  assert.equal(await run("document.querySelector('#after canvas')"), null);
  await run(`document.querySelector('select').value='mixed';document.querySelector('select').dispatchEvent(new Event('change'))`);
  await until("!document.querySelector('#replacement').disabled");
  await run(`for (const value of ['星', '样区A覆盖三个站点。']) {
    const input = document.querySelector('#replacement');
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }`);
  await until("!document.querySelector('#save').disabled");
  win.setContentSize(360, 800);
  await pause(200);
  assert.equal(await run('document.documentElement.scrollWidth <= innerWidth && innerWidth <= 360'), true);
  writeFileSync(join(home, 'narrow.png'), (await web.capturePage()).toPNG());
  console.log('Rejected unsupported input. Custom revision verified. Narrow layout fits.');
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
setTimeout(() => app.exit(2), 40000);
