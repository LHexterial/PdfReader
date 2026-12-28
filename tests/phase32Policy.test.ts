import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { audioAddress } from '../src/core/translation/providerHttp';

const load = createRequire(resolve('desktop/main.cjs'));
const { CONTENT_SECURITY_POLICY: policy } = load('./lib.cjs') as { CONTENT_SECURITY_POLICY: string };
const directives = new Map(policy.split('; ').map(entry => {
  const [name, ...sources] = entry.split(' ');
  return [name, sources] as const;
}));

let folder: string | undefined;
afterEach(() => { if (folder) rmSync(folder, { recursive: true, force: true }); folder = undefined; });

it('admits only the app\'s own scripts, WebAssembly and no frames', () => {
  expect(directives.get('default-src')).toEqual(["'self'"]);
  expect(directives.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
  for (const closed of ['frame-src', 'object-src', 'base-uri', 'form-action']) expect(directives.get(closed)).toEqual(["'none'"]);
  // Readers enter their own service addresses, a server on this computer included.
  expect(directives.get('connect-src')).toEqual(expect.arrayContaining(["'self'", 'https:', 'http:']));
});

it('sends the policy with every file the desktop shell serves, workers included', async () => {
  folder = mkdtempSync(join(tmpdir(), 'lexi-policy-test-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html>');
  writeFileSync(join(folder, 'worker.js'), 'postMessage(1)');
  const handle = vi.fn();
  const electron = {
    app: { setName: vi.fn(), setPath: vi.fn(), setAppUserModelId: vi.fn(), setDesktopName: vi.fn(), quit: vi.fn(),
      requestSingleInstanceLock: () => false },
    protocol: { registerSchemesAsPrivileged: vi.fn() }, ipcMain: { handle: vi.fn(), on: vi.fn() },
    session: { defaultSession: { protocol: { handle } } },
  };
  // Without the instance lock the entry only defines its functions.
  runInNewContext(readFileSync('desktop/main.cjs', 'utf8').replace(/^const DIST_DIR = .*$/m, 'const DIST_DIR = TEST_DIST;')
    + '\ninstallProtocolHandler();', {
    require: (id: string) => id === 'electron' ? electron : load(id),
    __dirname: resolve('desktop'), __filename: resolve('desktop/main.cjs'), TEST_DIST: folder,
    process: { argv: ['electron', '.'], cwd: () => folder, env: {}, platform: 'linux' }, Response, URL, console, setTimeout, clearTimeout,
  });
  const [scheme, serve] = handle.mock.calls[0] as [string, (request: { url: string; method: string }) => Promise<Response>];
  expect(scheme).toBe('lexipdf');
  for (const path of ['', 'worker.js']) {
    const response = await serve({ url: 'lexipdf://app/' + path, method: 'GET' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toBe(policy);
    await response.body?.cancel();
  }
});

it('leaves the development page without a policy, since hot reload needs an inline script', () => {
  expect(readFileSync('index.html', 'utf8')).not.toMatch(/content-security-policy/i);
});

it('asks for recordings over https, the only remote media the policy plays', () => {
  expect(directives.get('media-src')).toEqual(["'self'", 'https:', 'blob:']);
  expect(audioAddress('http://media.example/word.mp3')).toBe('https://media.example/word.mp3');
  expect(audioAddress('//media.example/word.mp3')).toBe('https://media.example/word.mp3');
  expect(audioAddress('https://media.example/word.mp3')).toBe('https://media.example/word.mp3');
  expect(audioAddress('javascript:alert(1)')).toBeUndefined();
  expect(audioAddress('')).toBeUndefined();
});
