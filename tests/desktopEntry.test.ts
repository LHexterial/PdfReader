import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { consumeLaunchQueue } from '../src/platform/pwa';

const require = createRequire(import.meta.url);
const lib = require('../desktop/lib.cjs');

const ROOT = resolve(import.meta.dirname, '..');
const DESKTOP = join(ROOT, 'desktop');

describe('desktop/lib.cjs', () => {
  it('parses CLI args for unpackaged, packaged, second-instance and file:// inputs', () => {
    const entry = join(DESKTOP, 'main.cjs');
    const unpackaged = lib.parseCliArgs(
      ['/usr/bin/electron43', '--ozone-platform-hint=auto', entry, 'notes/a.pdf', 'file:///tmp/b.PDF', 'ignore.txt', 'notes/a.pdf'],
      '/workspace',
      { isPackaged: false, entryScriptPath: entry },
    );
    expect(unpackaged).toEqual({
      dev: false,
      devUrl: undefined,
      userDataDir: undefined,
      files: ['/workspace/notes/a.pdf', '/tmp/b.PDF'],
    });

    const packaged = lib.parseCliArgs(
      ['LexiPDF.exe', '--dev=http://127.0.0.1:4173', '--user-data-dir=profile', '--', '-dash-name.pdf'],
      '/cwd',
      { isPackaged: true },
    );
    expect(packaged).toEqual({
      dev: true,
      devUrl: 'http://127.0.0.1:4173',
      userDataDir: '/cwd/profile',
      files: ['/cwd/-dash-name.pdf'],
    });

    const devBare = lib.parseCliArgs(['/usr/bin/electron43', entry, '--dev'], '/cwd', { isPackaged: false, entryScriptPath: entry });
    expect(devBare.dev).toBe(true);
    expect(devBare.devUrl).toBeUndefined();
    expect(devBare.files).toEqual([]);
  });

  it('resolves lexipdf://app/ paths strictly inside distDir and blocks traversal', () => {
    const dist = '/srv/lexipdf/dist';
    expect(lib.resolveDistFile(dist, 'lexipdf://app/')).toBe('/srv/lexipdf/dist/index.html');
    expect(lib.resolveDistFile(dist, 'lexipdf://app/assets/index.js?v=1')).toBe('/srv/lexipdf/dist/assets/index.js');
    expect(lib.resolveDistFile(dist, 'lexipdf://app/pdf-assets/wasm/openjpeg.wasm')).toBe('/srv/lexipdf/dist/pdf-assets/wasm/openjpeg.wasm');
    expect(lib.resolveDistFile(dist, 'lexipdf://app/sub%20dir/file.js')).toBe('/srv/lexipdf/dist/sub dir/file.js');

    // Escapes, wrong origins, backslashes, null bytes and malformed encoding are rejected.
    expect(lib.resolveDistFile(dist, 'lexipdf://app/../../etc/passwd')).toBeNull();
    expect(lib.resolveDistFile(dist, 'lexipdf://app/%2e%2e/%2e%2e/etc/passwd')).toBeNull();
    expect(lib.resolveDistFile(dist, 'lexipdf://other/index.html')).toBeNull();
    expect(lib.resolveDistFile(dist, 'https://example.com/index.html')).toBeNull();
    expect(lib.resolveDistFile(dist, 'lexipdf://app/a\\b.js')).toBeNull();
    expect(lib.resolveDistFile(dist, 'lexipdf://app/a%00b.js')).toBeNull();
    expect(lib.resolveDistFile(dist, 'lexipdf://app/%E0%A4%A')).toBeNull();
  });

  it('maps MIME types for JS, WASM, SVG, fonts and PDF.js assets', () => {
    expect(lib.mimeTypeFor('index.html')).toBe('text/html; charset=utf-8');
    expect(lib.mimeTypeFor('pdf.worker.mjs')).toBe('text/javascript; charset=utf-8');
    expect(lib.mimeTypeFor('openjpeg.wasm')).toBe('application/wasm');
    expect(lib.mimeTypeFor('favicon.svg')).toBe('image/svg+xml');
    expect(lib.mimeTypeFor('dm-sans.woff2')).toBe('font/woff2');
    expect(lib.mimeTypeFor('manifest.webmanifest')).toBe('application/manifest+json; charset=utf-8');
    expect(lib.mimeTypeFor('unknown.xyz')).toBe('application/octet-stream');
  });

  it('guards navigation origins and external link protocols', () => {
    expect(lib.isAllowedNavigation('lexipdf://app/', 'lexipdf://app')).toBe(true);
    expect(lib.isAllowedNavigation('lexipdf://app/index.html#page=3', 'lexipdf://app')).toBe(true);
    expect(lib.isAllowedNavigation('https://example.com/', 'lexipdf://app')).toBe(false);
    expect(lib.isAllowedNavigation('file:///etc/passwd', 'lexipdf://app')).toBe(false);

    expect(lib.isExternalHttpUrl('https://arxiv.org/abs/1706.03762')).toBe(true);
    expect(lib.isExternalHttpUrl('http://127.0.0.1:11434/api/chat')).toBe(true);
    expect(lib.isExternalHttpUrl('mailto:user@example.com')).toBe(true);
    expect(lib.isExternalHttpUrl('file:///etc/passwd')).toBe(false);
    expect(lib.isExternalHttpUrl('javascript:alert(1)')).toBe(false);
  });

  it('computes platform-native userData directories with separate --dev profiles', () => {
    expect(lib.resolveUserDataDir({ platform: 'linux', env: {}, homeDir: '/home/u', dev: false }))
      .toBe('/home/u/.local/share/lexipdf');
    expect(lib.resolveUserDataDir({ platform: 'linux', env: { XDG_DATA_HOME: '/data' }, homeDir: '/home/u', dev: true }))
      .toBe('/data/lexipdf-dev');
    expect(lib.resolveUserDataDir({ platform: 'win32', env: { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, homeDir: 'C:\\Users\\u', dev: false }))
      .toContain('LexiPDF');
    expect(lib.resolveUserDataDir({ platform: 'win32', env: { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, homeDir: 'C:\\Users\\u', dev: true }))
      .toContain('LexiPDF-dev');
  });

  it('restores visible window bounds, resets disconnected display positions, sanitizes theme color and clamps zoomFactor', () => {
    const displays = [{ x: 0, y: 0, width: 1920, height: 1080 }];
    expect(lib.normalizeWindowState({ x: 100, y: 80, width: 1200, height: 800, maximized: false, backgroundColor: '#1F1E1C', zoomFactor: 1.2 }, displays))
      .toEqual({ x: 100, y: 80, width: 1200, height: 800, maximized: false, backgroundColor: '#1f1e1c', zoomFactor: 1.2 });

    // Window previously on a disconnected second monitor drops x/y so Electron centers on the active display.
    const rescued = lib.normalizeWindowState({ x: 2400, y: 100, width: 3000, height: 2000, backgroundColor: 'javascript:bad', zoomFactor: 9 }, displays);
    expect(rescued.x).toBeUndefined();
    expect(rescued.y).toBeUndefined();
    expect(rescued.width).toBe(1920);
    expect(rescued.height).toBe(1080);
    expect(rescued.backgroundColor).toBe(lib.DEFAULT_THEME_BG);
    expect(rescued.zoomFactor).toBe(lib.MAX_ZOOM_FACTOR);
  });

  it('clamps and steps UI zoom cleanly along 10% stops between 75% and 150%', () => {
    expect(lib.clampZoomFactor(undefined)).toBe(1);
    expect(lib.clampZoomFactor(0.1)).toBe(0.75);
    expect(lib.clampZoomFactor(2.5)).toBe(1.5);
    expect(lib.clampZoomFactor(1.149)).toBe(1.15);

    // Stepping up from 75% hits every 10% stop including 100% and caps at 150%.
    const up: number[] = [];
    let current = 0.75;
    for (let i = 0; i < 9; i += 1) {
      current = lib.stepZoomFactor(current, 1);
      up.push(current);
    }
    expect(up).toEqual([0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.5]);

    // Stepping down from 150% returns cleanly through 100% down to 75%.
    const down: number[] = [];
    for (let i = 0; i < 9; i += 1) {
      current = lib.stepZoomFactor(current, -1);
      down.push(current);
    }
    expect(down).toEqual([1.4, 1.3, 1.2, 1.1, 1, 0.9, 0.8, 0.75, 0.75]);

    // Fine 5% slider positions snap cleanly to the next 10% stop in either direction.
    expect(lib.stepZoomFactor(1.05, 1)).toBe(1.1);
    expect(lib.stepZoomFactor(1.05, -1)).toBe(1);
  });

  it('relaxes CORS only for external HTTP requests initiated by the app origin', () => {
    expect(lib.shouldRelaxCorsForRequest({ url: 'https://dav.example.com/lexipdf.json', initiator: 'lexipdf://app' }, 'lexipdf://app')).toBe(true);
    expect(lib.shouldRelaxCorsForRequest({ url: 'http://127.0.0.1:11434/v1/chat', requestHeaders: { Origin: 'lexipdf://app' } }, 'lexipdf://app')).toBe(true);
    expect(lib.shouldRelaxCorsForRequest({ url: 'lexipdf://app/index.html', initiator: 'lexipdf://app' }, 'lexipdf://app')).toBe(false);
    expect(lib.shouldRelaxCorsForRequest({ url: 'http://127.0.0.1:5173/src/main.tsx', initiator: 'http://127.0.0.1:5173' }, 'http://127.0.0.1:5173')).toBe(false);
    expect(lib.shouldRelaxCorsForRequest({ url: 'https://api.example.com/v1', initiator: 'https://evil.example' }, 'lexipdf://app')).toBe(false);

    const headers = lib.applyCorsHeaders(
      { 'content-type': ['application/json'], 'Access-Control-Allow-Origin': ['https://wrong.example'] },
      'lexipdf://app',
      'authorization, content-type',
    );
    expect(headers['content-type']).toEqual(['application/json']);
    expect(headers['Access-Control-Allow-Origin']).toEqual(['lexipdf://app']);
    expect(headers['Access-Control-Allow-Credentials']).toEqual(['true']);
    expect(headers['Access-Control-Allow-Headers']).toEqual(['authorization, content-type']);
    expect(headers['Access-Control-Allow-Methods'][0]).toContain('PROPFIND');
    expect(headers['Access-Control-Allow-Methods'][0]).toContain('PUT');
  });

  it('ships valid Windows packaging config, multi-size icon.ico and syntax-checked shell scripts', () => {
    const pkg = JSON.parse(readFileSync(join(DESKTOP, 'package.json'), 'utf8'));
    expect(pkg.main).toBe('main.cjs');
    expect(pkg.build.appId).toBe(lib.APP_ID);
    expect(pkg.build.fileAssociations[0].ext).toBe('pdf');
    expect(pkg.build.win.target.map((t: { target: string }) => t.target)).toEqual(['nsis', 'portable']);

    const icoPath = join(DESKTOP, 'icon.ico');
    expect(existsSync(icoPath)).toBe(true);
    const ico = readFileSync(icoPath);
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(4);

    for (const script of ['lexipdf', 'install.sh', 'uninstall.sh']) {
      execFileSync('bash', ['-n', join(DESKTOP, script)]);
    }
  });

  it('delivers desktop launch files through window.lexipdfDesktop without colliding with native launchQueue', async () => {
    const file = new File([new Uint8Array([37, 80, 68, 70])], 'cli.pdf', { type: 'application/pdf' });
    let registered: ((params: { files?: ReadonlyArray<{ getFile(): Promise<File> }> }) => void) | undefined;
    vi.stubGlobal('window', {
      launchQueue: { setConsumer: vi.fn() },
      lexipdfDesktop: {
        setConsumer(cb: typeof registered) { registered = cb; },
      },
    });
    try {
      const received: File[][] = [];
      consumeLaunchQueue((files) => received.push(files));
      expect(registered).toBeTypeOf('function');
      registered!({ files: [{ getFile: async () => file }] });
      await new Promise((done) => setTimeout(done, 0));
      expect(received).toEqual([[file]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
