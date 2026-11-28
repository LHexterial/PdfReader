import { Capacitor } from '@capacitor/core';

export function installServiceWorkerGuard(): void {
  if (!Capacitor.isNativePlatform()) return;
  const serviceWorker = navigator.serviceWorker;
  if (!serviceWorker) return;

  Object.defineProperty(serviceWorker, 'register', {
    configurable: true,
    writable: true,
    value: () => Promise.resolve(Object.assign(new EventTarget(), {
      installing: null,
      waiting: null,
      active: null,
      unregister: async () => false,
    })),
  });

  // The guard is active before the app starts. Old registrations can be cleared in the background.
  void (async () => {
    try {
      const registrations = await serviceWorker.getRegistrations();
      await Promise.allSettled(registrations.map(async (registration) => registration.unregister()));
    } catch {
      // Some WebViews disallow access to registrations.
    }
  })();
}
