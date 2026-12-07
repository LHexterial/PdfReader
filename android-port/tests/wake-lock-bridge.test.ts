import { afterEach, describe, expect, it, vi } from 'vitest';
import { installWakeLockBridge } from '../src/bridge/wakeLockBridge';
import type { WakeLockLike } from '../src/bridge/wakeLockBridge';

type NavWithWakeLock = Navigator & { wakeLock?: WakeLockLike };

let uninstall: (() => void) | undefined;

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  });
}

afterEach(() => {
  uninstall?.();
  uninstall = undefined;
  setVisibility('visible');
});

describe('installWakeLockBridge', () => {
  it('overrides any pre-existing WebView wakeLock stub and restores it on cleanup', async () => {
    const previous = { request: vi.fn() };
    const nav = navigator as NavWithWakeLock;
    Object.defineProperty(nav, 'wakeLock', { configurable: true, writable: true, value: previous });
    const setKeepScreenOn = vi.fn().mockResolvedValue(undefined);

    uninstall = installWakeLockBridge({ setKeepScreenOn });
    expect(nav.wakeLock).not.toBe(previous);

    const sentinel = await nav.wakeLock!.request('screen');
    expect(sentinel.type).toBe('screen');
    expect(sentinel.released).toBe(false);
    expect(setKeepScreenOn).toHaveBeenCalledExactlyOnceWith(true);

    uninstall();
    uninstall = undefined;
    expect(sentinel.released).toBe(true);
    expect(setKeepScreenOn).toHaveBeenLastCalledWith(false);
    expect(nav.wakeLock).toBe(previous);
    Reflect.deleteProperty(nav as unknown as Record<string, unknown>, 'wakeLock');
  });

  it('reference-counts overlapping sentinels and notifies release listeners once', async () => {
    const setKeepScreenOn = vi.fn().mockResolvedValue(undefined);
    uninstall = installWakeLockBridge({ setKeepScreenOn });
    const wakeLock = (navigator as NavWithWakeLock).wakeLock!;

    const first = await wakeLock.request('screen');
    const second = await wakeLock.request('screen');
    expect(setKeepScreenOn).toHaveBeenCalledExactlyOnceWith(true);

    const onrelease = vi.fn();
    const listener = vi.fn();
    const removed = vi.fn();
    first.onrelease = onrelease;
    first.addEventListener('release', listener, { once: true });
    first.addEventListener('release', removed);
    first.removeEventListener('release', removed);

    await first.release();
    await first.release();
    expect(first.released).toBe(true);
    expect(onrelease).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledOnce();
    expect(removed).not.toHaveBeenCalled();
    expect(setKeepScreenOn).toHaveBeenCalledTimes(1);

    await second.release();
    expect(second.released).toBe(true);
    expect(setKeepScreenOn).toHaveBeenCalledTimes(2);
    expect(setKeepScreenOn).toHaveBeenLastCalledWith(false);
  });

  it('rejects unsupported types and hidden documents', async () => {
    const setKeepScreenOn = vi.fn().mockResolvedValue(undefined);
    uninstall = installWakeLockBridge({ setKeepScreenOn });
    const wakeLock = (navigator as NavWithWakeLock).wakeLock!;

    await expect(wakeLock.request('system' as 'screen')).rejects.toThrow(TypeError);

    setVisibility('hidden');
    await expect(wakeLock.request('screen')).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(setKeepScreenOn).not.toHaveBeenCalled();
  });

  it('releases active sentinels and clears native flag when the document hides', async () => {
    const setKeepScreenOn = vi.fn().mockResolvedValue(undefined);
    uninstall = installWakeLockBridge({ setKeepScreenOn });
    const wakeLock = (navigator as NavWithWakeLock).wakeLock!;

    const sentinel = await wakeLock.request('screen');
    const onRelease = vi.fn();
    sentinel.addEventListener('release', onRelease);

    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();

    expect(sentinel.released).toBe(true);
    expect(onRelease).toHaveBeenCalledOnce();
    expect(setKeepScreenOn).toHaveBeenLastCalledWith(false);
  });

  it('turns keep-screen-on back off if the page hides while native acquisition is pending', async () => {
    let resolveEnable: (() => void) | undefined;
    const setKeepScreenOn = vi.fn((enabled: boolean) => {
      if (enabled) {
        return new Promise<void>((resolve) => {
          resolveEnable = resolve;
        });
      }
      return Promise.resolve();
    });
    uninstall = installWakeLockBridge({ setKeepScreenOn });
    const wakeLock = (navigator as NavWithWakeLock).wakeLock!;

    const pending = wakeLock.request('screen');
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    resolveEnable?.();

    await expect(pending).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(setKeepScreenOn.mock.calls).toEqual([[true], [false]]);
  });
});
