import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installServiceWorkerGuard } from '../src/bridge/swGuard';

const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

function mockServiceWorker(native: boolean) {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(native);
  const register = vi.fn();
  const getRegistrations = vi.fn<() => Promise<Pick<ServiceWorkerRegistration, 'unregister'>[]>>();
  const serviceWorker = { register, getRegistrations };
  Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true });
  return { register, getRegistrations, serviceWorker };
}

afterEach(() => {
  if (original) Object.defineProperty(navigator, 'serviceWorker', original);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
  vi.restoreAllMocks();
});

describe('installServiceWorkerGuard', () => {
  it('intercepts register synchronously and unregisters all previous workers silently', async () => {
    const { register, getRegistrations, serviceWorker } = mockServiceWorker(true);
    const broken = { unregister: vi.fn().mockRejectedValue(new Error('registration lost')) };
    const old = { unregister: vi.fn().mockResolvedValue(true) };
    getRegistrations.mockResolvedValue([broken, old]);

    installServiceWorkerGuard();

    const placeholder = await serviceWorker.register('./sw.js');
    const updateFound = vi.fn();
    placeholder.addEventListener('updatefound', updateFound);
    placeholder.removeEventListener('updatefound', updateFound);
    expect(placeholder).toMatchObject({ installing: null, waiting: null, active: null });
    expect(await placeholder.unregister()).toBe(false);
    expect(register).not.toHaveBeenCalled();
    expect(getRegistrations).toHaveBeenCalledOnce();
    expect(broken.unregister).toHaveBeenCalledOnce();
    expect(old.unregister).toHaveBeenCalledOnce();
  });

  it('leaves browser registrations alone', () => {
    const { register, getRegistrations, serviceWorker } = mockServiceWorker(false);
    installServiceWorkerGuard();
    expect(serviceWorker.register).toBe(register);
    expect(getRegistrations).not.toHaveBeenCalled();
  });

  it('handles unavailable Service Workers and rejected registration enumeration', async () => {
    const { getRegistrations, serviceWorker } = mockServiceWorker(true);
    getRegistrations.mockRejectedValue(new Error('access denied'));
    installServiceWorkerGuard();
    await expect(serviceWorker.register()).resolves.toHaveProperty('unregister');
    Reflect.deleteProperty(navigator, 'serviceWorker');
    expect(installServiceWorkerGuard).not.toThrow();
  });
});
