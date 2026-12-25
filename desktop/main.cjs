'use strict';

const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, screen, session, shell } = require('electron');
const {
  APP_ID,
  APP_ORIGIN,
  APP_SCHEME,
  APP_URL,
  DEFAULT_DEV_URL,
  applyCorsHeaders,
  headerValue,
  isAllowedNavigation,
  isExternalHttpUrl,
  isPdfPath,
  mimeTypeFor,
  normalizeWindowState,
  parseCliArgs,
  resolveDistFile,
  resolveUserDataDir,
  sanitizeThemeColor,
  shouldRelaxCorsForRequest,
} = require('./lib.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');
const PACKAGED_DIST_DIR = path.join(__dirname, 'dist');
const IS_PACKAGED_BUNDLE = fs.existsSync(path.join(PACKAGED_DIST_DIR, 'index.html'));
const DIST_DIR = IS_PACKAGED_BUNDLE ? PACKAGED_DIST_DIR : path.join(REPO_ROOT, 'dist');
const ICON_PATH = [
  path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
  path.join(DIST_DIR, 'icons', 'icon-512.png'),
  path.join(REPO_ROOT, 'public', 'icons', 'icon-512.png'),
].find((candidate) => fs.existsSync(candidate));

const cli = parseCliArgs(process.argv, process.cwd(), {
  isPackaged: IS_PACKAGED_BUNDLE,
  entryScriptPath: __filename,
});

const userDataDir = cli.userDataDir || resolveUserDataDir({
  platform: process.platform,
  env: process.env,
  homeDir: os.homedir(),
  dev: cli.dev,
});

app.setName(cli.dev ? 'LexiPDF-dev' : 'LexiPDF');
app.setPath('userData', userDataDir);
if (process.platform === 'win32') {
  app.setAppUserModelId(cli.dev ? `${APP_ID}.dev` : APP_ID);
}
if (process.platform === 'linux' && typeof app.setDesktopName === 'function') {
  app.setDesktopName('lexipdf.desktop');
}

// Register our custom scheme before app.whenReady() so IndexedDB, Workers, WASM and fetch behave as a secure origin.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

// Single-instance lock: launching again or opening a PDF from the file manager focuses this window and opens a tab.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

const STATE_FILE = path.join(userDataDir, 'window-state.json');
let mainWindow = null;
let viteChild = null;
let windowState = null;
let saveStateTimer = null;

/** Maps opaque IPC tokens to validated local PDF paths so the sandboxed renderer never reads arbitrary files. */
const launchTokens = new Map();
const pendingLaunchEntries = [];

function registerLaunchFiles(filePaths) {
  const entries = [];
  for (const filePath of filePaths) {
    if (!isPdfPath(filePath)) continue;
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    const token = crypto.randomUUID();
    const entry = {
      token,
      name: path.basename(filePath),
      lastModified: Math.round(stat.mtimeMs),
    };
    launchTokens.set(token, { filePath });
    entries.push(entry);
  }
  return entries;
}

function enqueueLaunchFiles(filePaths) {
  const entries = registerLaunchFiles(filePaths);
  if (entries.length === 0) return;
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoadingMainFrame()) {
    mainWindow.webContents.send('lexipdf:launch-files', entries);
  } else {
    pendingLaunchEntries.push(...entries);
  }
}

function readWindowState() {
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    raw = null;
  }
  const displays = screen.getAllDisplays().map((display) => display.workArea);
  return normalizeWindowState(raw, displays);
}

function writeWindowStateNow() {
  if (!windowState) return;
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(STATE_FILE, `${JSON.stringify(windowState, null, 2)}\n`, 'utf8');
  } catch {
    // Non-fatal: window bounds persistence should never block closing.
  }
}

function scheduleWindowStateSave() {
  clearTimeout(saveStateTimer);
  saveStateTimer = setTimeout(writeWindowStateNow, 250);
}

function captureWindowBounds(win) {
  if (!windowState || win.isDestroyed()) return;
  windowState.maximized = win.isMaximized();
  if (!win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) {
    const bounds = win.getBounds();
    windowState.x = bounds.x;
    windowState.y = bounds.y;
    windowState.width = bounds.width;
    windowState.height = bounds.height;
  }
  scheduleWindowStateSave();
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function probeUrl(targetUrl, timeoutMs = 800) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      resolve(false);
      return;
    }
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(parsed, { method: 'GET', timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

async function waitForUrl(targetUrl, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probeUrl(targetUrl)) return true;
    if (viteChild && viteChild.exitCode !== null) return false;
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

function stopViteChild() {
  if (!viteChild || viteChild.killed) return;
  const child = viteChild;
  viteChild = null;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      // Kill the process group started with detached: true so Vite and npm both exit cleanly.
      process.kill(-child.pid, 'SIGTERM');
    }
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // Already exited.
    }
  }
}

async function ensureDevServer(targetUrl) {
  if (cli.devUrl) {
    const ready = await waitForUrl(targetUrl, 8_000);
    if (!ready) {
      throw new Error(`Could not connect to dev server at ${targetUrl}.`);
    }
    return targetUrl;
  }

  if (await probeUrl(targetUrl)) return targetUrl;

  const parsed = new URL(targetUrl);
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  let output = '';
  viteChild = spawn(
    npmBin,
    ['run', 'dev', '--', '--host', parsed.hostname, '--port', parsed.port || '5173', '--strictPort'],
    {
      cwd: REPO_ROOT,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  const collect = (chunk) => {
    output = (output + chunk.toString()).slice(-2000);
  };
  viteChild.stdout?.on('data', collect);
  viteChild.stderr?.on('data', collect);

  const ready = await waitForUrl(targetUrl, 25_000);
  if (!ready) {
    stopViteChild();
    throw new Error(`Failed to start Vite dev server at ${targetUrl}.\n\n${output.trim()}`);
  }
  return targetUrl;
}

function ensureDistBuilt() {
  const indexFile = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexFile)) return;
  if (IS_PACKAGED_BUNDLE) {
    throw new Error(`Application bundle is missing: ${indexFile}`);
  }
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npmBin, ['run', 'build'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0 || !fs.existsSync(indexFile)) {
    const detail = (result.stderr || result.stdout || result.error?.message || 'Unknown build error').trim();
    throw new Error(`dist/index.html was missing and "npm run build" failed.\n\n${detail.slice(-1500)}`);
  }
}

function installProtocolHandler() {
  session.defaultSession.protocol.handle(APP_SCHEME, async (request) => {
    const filePath = resolveDistFile(DIST_DIR, request.url);
    if (!filePath) {
      return new Response('Forbidden', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    let stat;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (!stat.isFile()) {
      return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    const headers = {
      'Content-Type': mimeTypeFor(filePath),
      'Content-Length': String(stat.size),
      'Cache-Control': 'no-cache',
    };
    if (request.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }
    return new Response(Readable.toWeb(fs.createReadStream(filePath)), { status: 200, headers });
  });
}

function installCorsBridge(appOrigin) {
  const trackedRequests = new Map();
  const filter = { urls: ['http://*/*', 'https://*/*'] };

  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    if (!shouldRelaxCorsForRequest(details, appOrigin)) {
      callback({});
      return;
    }
    const preflightMethod = headerValue(details.requestHeaders, 'access-control-request-method');
    const preflightHeaders = headerValue(details.requestHeaders, 'access-control-request-headers');
    trackedRequests.set(details.id, {
      isPreflight: details.method === 'OPTIONS' && Boolean(preflightMethod),
      preflightHeaders,
    });
    // Strip the custom Origin header on outbound API/WebDAV calls so local/strict servers (e.g. Ollama, WebDAV) accept them.
    const requestHeaders = { ...details.requestHeaders };
    for (const key of Object.keys(requestHeaders)) {
      if (key.toLowerCase() === 'origin') delete requestHeaders[key];
    }
    callback({ requestHeaders });
  });

  session.defaultSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    const tracked = trackedRequests.get(details.id);
    if (!tracked && !shouldRelaxCorsForRequest(details, appOrigin)) {
      callback({});
      return;
    }
    const responseHeaders = applyCorsHeaders(details.responseHeaders, appOrigin, tracked?.preflightHeaders);
    // Allow CORS preflights to succeed even when a WebDAV/API server rejects unauthenticated OPTIONS with 401/403/405.
    if (tracked?.isPreflight && details.statusCode >= 400 && details.statusCode < 500) {
      callback({ responseHeaders, statusLine: 'HTTP/1.1 204 No Content' });
      return;
    }
    callback({ responseHeaders });
  });

  const cleanup = (details) => { trackedRequests.delete(details.id); };
  session.defaultSession.webRequest.onCompleted(filter, cleanup);
  session.defaultSession.webRequest.onErrorOccurred(filter, cleanup);
}

function installDownloadHandler() {
  session.defaultSession.on('will-download', (_event, item) => {
    const baseDir = windowState?.lastSaveDir && fs.existsSync(windowState.lastSaveDir)
      ? windowState.lastSaveDir
      : app.getPath('downloads');
    const filename = path.basename(item.getFilename() || 'document.pdf');
    item.setSaveDialogOptions({
      defaultPath: path.join(baseDir, filename),
    });
    item.once('done', (_doneEvent, state) => {
      if (state !== 'completed') return;
      const savedPath = item.getSavePath();
      if (savedPath && windowState) {
        windowState.lastSaveDir = path.dirname(savedPath);
        scheduleWindowStateSave();
      }
    });
  });
}

function createEditableContextMenu(webContents, params) {
  const { editFlags } = params;
  const template = [];
  if (editFlags.canUndo) template.push({ role: 'undo' });
  if (editFlags.canRedo) template.push({ role: 'redo' });
  if (template.length > 0) template.push({ type: 'separator' });
  template.push(
    { role: 'cut', enabled: editFlags.canCut },
    { role: 'copy', enabled: editFlags.canCopy },
    { role: 'paste', enabled: editFlags.canPaste },
    { type: 'separator' },
    { role: 'selectAll', enabled: editFlags.canSelectAll },
  );
  Menu.buildFromTemplate(template).popup({ window: BrowserWindow.fromWebContents(webContents) || undefined });
}

function createMainWindow(startUrl, appOrigin) {
  windowState = readWindowState();

  const win = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    ...(windowState.x !== undefined && windowState.y !== undefined ? { x: windowState.x, y: windowState.y } : {}),
    minWidth: 480,
    minHeight: 400,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: windowState.backgroundColor,
    title: 'LexiPDF',
    ...(ICON_PATH ? { icon: ICON_PATH } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.webContents.setVisualZoomLevelLimits(1, 1);

  win.once('ready-to-show', () => {
    if (windowState?.maximized) win.maximize();
    win.show();
  });

  win.on('resize', () => captureWindowBounds(win));
  win.on('move', () => captureWindowBounds(win));
  win.on('maximize', () => captureWindowBounds(win));
  win.on('unmaximize', () => captureWindowBounds(win));
  win.on('close', () => {
    captureWindowBounds(win);
    clearTimeout(saveStateTimer);
    writeWindowStateNow();
  });
  win.on('closed', () => {
    mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalHttpUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (isAllowedNavigation(url, appOrigin)) return;
    event.preventDefault();
    if (isExternalHttpUrl(url)) void shell.openExternal(url);
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = input.key.toLowerCase();
    const accel = process.platform === 'darwin' ? input.meta : input.control;

    if (input.key === 'F11' && !input.control && !input.alt && !input.meta) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
      return;
    }
    if (accel && !input.alt && !input.shift && key === 'q') {
      event.preventDefault();
      app.quit();
      return;
    }
    if (input.key === 'F12' || (accel && input.shift && !input.alt && key === 'i')) {
      event.preventDefault();
      win.webContents.toggleDevTools();
      return;
    }
    // Prevent accidental full-page reload in daily mode; keep F5/Ctrl+R available in --dev.
    if (!cli.dev && (input.key === 'F5' || (accel && !input.alt && key === 'r'))) {
      event.preventDefault();
    }
  });

  win.webContents.on('context-menu', (_event, params) => {
    if (params.isEditable) createEditableContextMenu(win.webContents, params);
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    dialog.showErrorBox('LexiPDF 加载失败', `无法加载 ${validatedURL}：${errorDescription} (${errorCode})`);
    app.quit();
  });

  mainWindow = win;
  void win.loadURL(startUrl);
  return win;
}

const isMainSender = (event) => Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);

ipcMain.handle('lexipdf:take-launch-files', (event) => (isMainSender(event) ? pendingLaunchEntries.splice(0) : []));

ipcMain.handle('lexipdf:read-launch-file', async (event, token) => {
  if (!isMainSender(event) || typeof token !== 'string') return null;
  const record = launchTokens.get(token);
  if (!record) return null;
  launchTokens.delete(token);
  try {
    const buffer = await fs.promises.readFile(record.filePath);
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  } catch {
    return null;
  }
});

ipcMain.on('lexipdf:theme-color', (event, color) => {
  if (!isMainSender(event)) return;
  const safe = sanitizeThemeColor(color);
  if (windowState && windowState.backgroundColor !== safe) {
    windowState.backgroundColor = safe;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setBackgroundColor(safe);
    scheduleWindowStateSave();
  }
});

if (gotLock) {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    const incoming = parseCliArgs(argv, workingDirectory || process.cwd(), {
      isPackaged: IS_PACKAGED_BUNDLE,
      entryScriptPath: __filename,
    });
    focusMainWindow();
    enqueueLaunchFiles(incoming.files);
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    focusMainWindow();
    enqueueLaunchFiles([filePath]);
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('will-quit', () => {
    clearTimeout(saveStateTimer);
    writeWindowStateNow();
    stopViteChild();
  });

  enqueueLaunchFiles(cli.files);

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    let startUrl = APP_URL;
    let appOrigin = APP_ORIGIN;

    if (cli.dev) {
      const devTarget = cli.devUrl || DEFAULT_DEV_URL;
      startUrl = await ensureDevServer(devTarget);
      appOrigin = new URL(startUrl).origin;
    } else {
      ensureDistBuilt();
      installProtocolHandler();
    }

    installCorsBridge(appOrigin);
    installDownloadHandler();
    createMainWindow(startUrl, appOrigin);
  }).catch((error) => {
    stopViteChild();
    const message = error instanceof Error ? error.message : String(error);
    console.error('[LexiPDF desktop]', message);
    if (app.isReady()) {
      dialog.showErrorBox('LexiPDF 启动失败', message);
    }
    app.exit(1);
  });
}
