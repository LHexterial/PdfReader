import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumeLaunchQueue } from '../src/platform/pwa';

const lib = createRequire(import.meta.url)('../desktop/lib.cjs');
afterEach(() => vi.unstubAllGlobals());

describe('desktop regressions', () => {
  it.each(['launchQueue', 'lexipdfDesktop'])('keeps readable files and reports failures for %s', async (key) => {
    const setConsumer = vi.fn();
    vi.stubGlobal('window', { [key]: { setConsumer } });
    const opened = vi.fn(), failed = vi.fn();
    consumeLaunchQueue(opened, failed);
    const consume = setConsumer.mock.calls[0][0];
    const first = new File([], 'one.pdf'), last = new File([], 'three.pdf');
    const bad = { getFile: async () => { throw new Error('unavailable'); } };
    consume({ files: [{ getFile: async () => first }, bad, { getFile: async () => last }] });
    await vi.waitFor(() => expect(opened).toHaveBeenCalledWith([first, last]));
    expect(failed).toHaveBeenCalledWith(1);
    consume({ files: [bad, bad] });
    await vi.waitFor(() => expect(failed).toHaveBeenLastCalledWith(2));
    expect(opened).toHaveBeenCalledTimes(1);
    consume({ files: [{ getFile: async () => last }] });
    await vi.waitFor(() => expect(opened).toHaveBeenLastCalledWith([last]));
  });

  it('checks visibility after resizing and keeps valid secondary display bounds', () => {
    const primary = { x: 0, y: 0, width: 1280, height: 800 };
    const left = { x: -3000, y: 0, width: 3000, height: 1200 };
    const saved = { x: -2000, y: 0, width: 3000, height: 900 };
    expect(lib.normalizeWindowState(saved, [primary])).not.toHaveProperty('x');
    expect(lib.normalizeWindowState(saved, [primary, left])).toMatchObject(saved);
  });

  it('discards throttled wheel input on reversal and preserves PDF zoom', () => {
    let now = 100;
    const invoke = vi.fn();
    const addEventListener = vi.fn();
    const schedule = vi.fn();
    class Element { closest() { return true; } }
    runInNewContext(readFileSync('desktop/preload.cjs', 'utf8'), {
      require: () => ({ contextBridge: { exposeInMainWorld: vi.fn() }, ipcRenderer: { on: vi.fn(), invoke } }),
      document: { readyState: 'loading' }, window: { addEventListener }, Element,
      performance: { now: () => now }, clearTimeout: vi.fn(), setTimeout: schedule,
    });
    const wheel = addEventListener.mock.calls.find(([name]) => name === 'wheel')![1];
    const send = (deltaY: number, target = {}, altKey = false) =>
      wheel({ ctrlKey: true, altKey, target, deltaY, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    send(-100, new Element());
    expect(invoke).not.toHaveBeenCalled();
    send(-100, new Element(), true);
    now += 79;
    send(-100);
    now += 1;
    send(100);
    now += 100;
    send(20);
    const [reset, delay] = schedule.mock.calls.at(-1)!;
    expect(delay).toBe(180);
    now += delay;
    reset();
    send(20);
    expect(invoke.mock.calls).toEqual([['lexipdf:step-zoom-factor', 1], ['lexipdf:step-zoom-factor', -1]]);
  });
});

describe('desktop trust boundaries', () => {
  it('accepts only a local LexiPDF development page', () => {
    expect(lib.isDevTarget('http://127.0.0.1:5173')).toBe(true);
    expect(lib.isDevTarget('https://example.org')).toBe(false);
    expect(lib.isDevTarget('file:///tmp/index.html')).toBe(false);
    const page = readFileSync('index.html', 'utf8');
    expect(lib.isDevPage(200, page)).toBe(true);
    expect(lib.isDevPage(404, page)).toBe(false);
    expect(lib.isDevPage(200, '<title>Other</title>')).toBe(false);
  });

  it('requires the trusted main frame for IPC', () => {
    const mainFrame = { url: lib.APP_URL };
    const sender = { mainFrame };
    const check = (senderFrame: unknown) => lib.isTrustedFrame({ sender, senderFrame }, sender, lib.APP_ORIGIN);
    expect(check(mainFrame)).toBe(true);
    expect(check({ ...mainFrame })).toBe(false);
    expect(check(null)).toBe(false);
    mainFrame.url = 'https://example.org/';
    expect(check(mainFrame)).toBe(false);
  });

  it('scopes provider exceptions to the exact method and destination', () => {
    const url = 'https://dav.example.org/backup';
    expect(lib.providerKey(url, 'PUT')).toBeTruthy();
    expect(lib.providerKey(url, 'GET')).not.toBe(lib.providerKey(url, 'PUT'));
    expect(lib.providerKey(url + '/redirect', 'PUT')).not.toBe(lib.providerKey(url, 'PUT'));
    expect(lib.providerKey(url, 'POST')).toBeNull();
    expect(lib.providerKey('http://127.0.0.1:11434/v1/chat/completions', 'POST')).toBeTruthy();
    expect(lib.providerKey('https://api.github.com/gists/1', 'PATCH')).toBeTruthy();
    expect(lib.providerKey('file:///tmp/test', 'GET')).toBeNull();
  });

  it('releases the permission when a provider fails', async () => {
    const { providerFetch } = await import('../src/platform/providerFetch');
    const release = vi.fn();
    const beginProviderRequest = vi.fn(async () => release);
    vi.stubGlobal('window', { lexipdfDesktop: { beginProviderRequest } });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const url = 'https://dav.example.org/backup';
    await expect(providerFetch(url, { method: 'PUT' })).rejects.toThrow('offline');
    expect(beginProviderRequest).toHaveBeenCalledWith(url, 'PUT');
    expect(release).toHaveBeenCalledOnce();
  });
});
