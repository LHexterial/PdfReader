'use strict';

const path = require('node:path');
const { fileURLToPath } = require('node:url');

const APP_SCHEME = 'lexipdf';
const APP_HOST = 'app';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const APP_URL = `${APP_ORIGIN}/`;
const APP_ID = 'app.lexipdf.desktop';
const DEFAULT_DEV_URL = 'http://127.0.0.1:5173';
const DEFAULT_THEME_BG = '#f6f4ee';
const DEFAULT_WINDOW = { width: 1320, height: 860 };

const MIME_TYPES = Object.freeze({
  '.bcmap': 'application/octet-stream',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.icc': 'application/vnd.iccprofile',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.pfb': 'application/octet-stream',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
});

const CORS_RESPONSE_HEADERS = new Set([
  'access-control-allow-origin',
  'access-control-allow-methods',
  'access-control-allow-headers',
  'access-control-allow-credentials',
  'access-control-expose-headers',
]);

const DEFAULT_ALLOW_METHODS = 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS, PROPFIND, MKCOL, MOVE, COPY';
const DEFAULT_ALLOW_HEADERS = [
  'Authorization',
  'Content-Type',
  'Accept',
  'Depth',
  'If-Match',
  'If-None-Match',
  'X-Requested-With',
  'X-API-Key',
  'api-key',
  'anthropic-version',
  'anthropic-dangerous-direct-browser-access',
].join(', ');
const DEFAULT_EXPOSE_HEADERS = 'ETag, Last-Modified, Content-Length, Content-Type, Location';

function mimeTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function isPdfPath(filePath) {
  return typeof filePath === 'string' && /\.pdf$/i.test(filePath);
}

function toLocalPath(arg, cwd) {
  if (!arg || typeof arg !== 'string') return null;
  if (/^file:\/\//i.test(arg)) {
    try {
      return fileURLToPath(arg);
    } catch {
      return null;
    }
  }
  return path.isAbsolute(arg) ? path.normalize(arg) : path.resolve(cwd, arg);
}

function isEntryScript(arg, cwd, entryScriptPath) {
  if (!entryScriptPath || !arg || arg.startsWith('-')) return false;
  const resolved = toLocalPath(arg, cwd);
  if (!resolved) return false;
  const entry = path.resolve(entryScriptPath);
  return resolved === entry || resolved === path.dirname(entry);
}

/**
 * Parses argv from initial launch or Electron's `second-instance` event.
 * Works for both unpackaged (`electron desktop/main.cjs ...`) and packaged (`LexiPDF.exe ...`) runs.
 */
function parseCliArgs(argv, cwd = process.cwd(), options = {}) {
  const { isPackaged = false, entryScriptPath = '' } = options;
  const startIndex = isPackaged ? 1 : 1;
  const files = [];
  const seen = new Set();
  let dev = false;
  let devUrl;
  let userDataDir;
  let afterDoubleDash = false;
  let skippedEntry = isPackaged;

  for (let i = startIndex; i < argv.length; i += 1) {
    const arg = argv[i];
    if (typeof arg !== 'string' || !arg) continue;
    if (!afterDoubleDash && arg === '--') {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && arg === '--dev') {
      dev = true;
      continue;
    }
    if (!afterDoubleDash && arg.startsWith('--dev=')) {
      dev = true;
      const value = arg.slice('--dev='.length).trim();
      if (value) devUrl = value;
      continue;
    }
    if (!afterDoubleDash && arg.startsWith('--user-data-dir=')) {
      const value = arg.slice('--user-data-dir='.length).trim();
      if (value) userDataDir = path.isAbsolute(value) ? value : path.resolve(cwd, value);
      continue;
    }
    if (!afterDoubleDash && arg.startsWith('-')) {
      continue;
    }
    if (!afterDoubleDash && !skippedEntry && (arg === '.' || isEntryScript(arg, cwd, entryScriptPath))) {
      skippedEntry = true;
      continue;
    }
    const localPath = toLocalPath(arg, cwd);
    if (localPath && isPdfPath(localPath) && !seen.has(localPath)) {
      seen.add(localPath);
      files.push(localPath);
    }
  }

  return { dev, devUrl, files, userDataDir };
}

function originOf(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin && parsed.origin !== 'null') return parsed.origin;
    if (parsed.protocol === `${APP_SCHEME}:` && parsed.host) return `${parsed.protocol}//${parsed.host}`;
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves a `lexipdf://app/...` URL to a file strictly inside `distDir`, or null if invalid / escaping.
 */
function resolveDistFile(distDir, requestUrl) {
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.hostname !== APP_HOST) return null;

  const afterAuthority = requestUrl.slice(requestUrl.indexOf(`${APP_SCHEME}://${APP_HOST}`) + `${APP_SCHEME}://${APP_HOST}`.length);
  const rawPath = afterAuthority.split(/[?#]/, 1)[0];
  let decodedRaw;
  try {
    decodedRaw = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (decodedRaw.includes('\0') || decodedRaw.includes('\\') || decodedRaw.split('/').includes('..')) return null;

  let pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').includes('..')) return null;

  const trimmed = pathname.replace(/^\/+/, '');
  const relativePath = !trimmed || pathname.endsWith('/') ? `${trimmed}index.html` : trimmed;
  const base = path.resolve(distDir);
  const target = path.resolve(base, relativePath);
  if (target !== base && !target.startsWith(base + path.sep)) return null;
  return target;
}

function isAllowedNavigation(targetUrl, appOrigin) {
  const origin = originOf(targetUrl);
  return origin !== null && origin === appOrigin;
}

function isExternalHttpUrl(targetUrl) {
  try {
    const { protocol } = new URL(targetUrl);
    return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:';
  } catch {
    return false;
  }
}

function resolveUserDataDir({ platform = process.platform, env = process.env, homeDir = '', dev = false } = {}) {
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    return path.join(appData, dev ? 'LexiPDF-dev' : 'LexiPDF');
  }
  if (platform === 'darwin') {
    return path.join(homeDir, 'Library', 'Application Support', dev ? 'LexiPDF-dev' : 'LexiPDF');
  }
  const xdgData = env.XDG_DATA_HOME || path.join(homeDir, '.local', 'share');
  return path.join(xdgData, dev ? 'lexipdf-dev' : 'lexipdf');
}

function sanitizeThemeColor(color) {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color.trim())
    ? color.trim().toLowerCase()
    : DEFAULT_THEME_BG;
}

/**
 * Validates and clamps persisted window bounds against active displays so windows never open off-screen.
 */
function normalizeWindowState(saved, displays = []) {
  const input = saved && typeof saved === 'object' ? saved : {};
  const width = Number.isFinite(input.width) ? Math.max(480, Math.round(input.width)) : DEFAULT_WINDOW.width;
  const height = Number.isFinite(input.height) ? Math.max(400, Math.round(input.height)) : DEFAULT_WINDOW.height;
  const maximized = Boolean(input.maximized);
  const backgroundColor = sanitizeThemeColor(input.backgroundColor);
  const lastSaveDir = typeof input.lastSaveDir === 'string' && input.lastSaveDir.trim() ? input.lastSaveDir : undefined;

  let x = Number.isFinite(input.x) ? Math.round(input.x) : undefined;
  let y = Number.isFinite(input.y) ? Math.round(input.y) : undefined;

  if (x !== undefined && y !== undefined && displays.length > 0) {
    const visible = displays.some((area) => {
      const overlapX = Math.min(x + width, area.x + area.width) - Math.max(x, area.x);
      const overlapY = Math.min(y + height, area.y + area.height) - Math.max(y, area.y);
      return overlapX >= 80 && overlapY >= 60;
    });
    if (!visible) {
      x = undefined;
      y = undefined;
    }
  }

  const primary = displays[0];
  const clampedWidth = primary ? Math.min(width, primary.width) : width;
  const clampedHeight = primary ? Math.min(height, primary.height) : height;

  return {
    width: clampedWidth,
    height: clampedHeight,
    ...(x !== undefined && y !== undefined ? { x, y } : {}),
    maximized,
    backgroundColor,
    ...(lastSaveDir ? { lastSaveDir } : {}),
  };
}

function headerValue(headers, name) {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) continue;
    return Array.isArray(value) ? value.join(', ') : value;
  }
  return undefined;
}

/**
 * Rewrites response headers for cross-origin external API/WebDAV requests initiated by LexiPDF.
 */
function applyCorsHeaders(responseHeaders, appOrigin, preflightHeaders) {
  const next = {};
  for (const [key, value] of Object.entries(responseHeaders || {})) {
    if (!CORS_RESPONSE_HEADERS.has(key.toLowerCase())) {
      next[key] = value;
    }
  }
  next['Access-Control-Allow-Origin'] = [appOrigin];
  next['Access-Control-Allow-Credentials'] = ['true'];
  next['Access-Control-Allow-Methods'] = [DEFAULT_ALLOW_METHODS];
  next['Access-Control-Allow-Headers'] = [preflightHeaders || DEFAULT_ALLOW_HEADERS];
  next['Access-Control-Expose-Headers'] = [DEFAULT_EXPOSE_HEADERS];
  return next;
}

function shouldRelaxCorsForRequest(details, appOrigin) {
  if (!details || !details.url) return false;
  if (!isExternalHttpUrl(details.url)) return false;
  const targetOrigin = originOf(details.url);
  if (!targetOrigin || targetOrigin === appOrigin) return false;

  const initiator = details.initiator || headerValue(details.requestHeaders, 'origin');
  const initiatorOrigin = originOf(initiator);
  return initiatorOrigin !== null && initiatorOrigin === appOrigin;
}

module.exports = {
  APP_HOST,
  APP_ID,
  APP_ORIGIN,
  APP_SCHEME,
  APP_URL,
  DEFAULT_DEV_URL,
  DEFAULT_THEME_BG,
  DEFAULT_WINDOW,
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
};
