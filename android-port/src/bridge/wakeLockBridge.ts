import { Capacitor } from '@capacitor/core';
import { isReaderControlsAvailable, ReaderControls } from './readerControls';
import { SystemBars } from './statusBarSync';

export interface WakeLockSentinelLike {
  readonly released: boolean;
  readonly type: 'screen';
  onrelease: ((event: Event) => void) | null;
  release(): Promise<void>;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

export interface WakeLockLike {
  request(type?: 'screen'): Promise<WakeLockSentinelLike>;
}

export interface WakeLockBridgeOptions {
  setKeepScreenOn?: (enabled: boolean) => Promise<void>;
  targetNavigator?: Navigator;
  targetDocument?: Document;
}

function defaultSetKeepScreenOn(enabled: boolean): Promise<void> {
  if (isReaderControlsAvailable()) {
    return ReaderControls.setKeepScreenOn({ enabled });
  }
  if (Capacitor.isPluginAvailable('LexiPDFSystemBars')) {
    return SystemBars.setKeepScreenOn({ enabled });
  }
  return Promise.resolve();
}

export function installWakeLockBridge(options: WakeLockBridgeOptions = {}): () => void {
  const nav = options.targetNavigator ?? navigator;
  const doc = options.targetDocument ?? document;
  const setNativeKeepScreenOn = options.setKeepScreenOn ?? defaultSetKeepScreenOn;
  const originalDescriptor = Object.getOwnPropertyDescriptor(nav, 'wakeLock');

  interface InternalSentinel {
    sentinel: WakeLockSentinelLike;
    markReleased(): void;
  }

  const active = new Set<InternalSentinel>();
  let desiredEnabled = false;
  let appliedEnabled = false;
  let pendingSync: Promise<void> | undefined;

  function flushNativeState(): Promise<void> {
    if (pendingSync) return pendingSync;
    const run = async () => {
      while (appliedEnabled !== desiredEnabled) {
        const next = desiredEnabled;
        await setNativeKeepScreenOn(next);
        appliedEnabled = next;
      }
    };
    pendingSync = run().finally(() => {
      pendingSync = undefined;
      if (appliedEnabled !== desiredEnabled) {
        void flushNativeState().catch((error: unknown) => {
          console.warn('LexiPDF could not sync Android wake lock state.', error);
        });
      }
    });
    return pendingSync;
  }

  function syncDesired(): Promise<void> {
    desiredEnabled = active.size > 0;
    return flushNativeState();
  }

  function createSentinel(): InternalSentinel {
    let released = false;
    let onrelease: ((event: Event) => void) | null = null;
    const listeners = new Map<EventListenerOrEventListenerObject, boolean>();

    const dispatchRelease = () => {
      const event = new Event('release');
      try {
        onrelease?.(event);
      } catch (error) {
        console.warn('LexiPDF wakeLock onrelease handler failed.', error);
      }
      for (const [listener, once] of Array.from(listeners.entries())) {
        if (once) listeners.delete(listener);
        try {
          if (typeof listener === 'function') listener.call(sentinel, event);
          else listener.handleEvent(event);
        } catch (error) {
          console.warn('LexiPDF wakeLock release listener failed.', error);
        }
      }
    };

    const internal: InternalSentinel = {
      sentinel: null as unknown as WakeLockSentinelLike,
      markReleased() {
        if (released) return;
        released = true;
        active.delete(internal);
        dispatchRelease();
      },
    };

    const sentinel: WakeLockSentinelLike = {
      get released() {
        return released;
      },
      type: 'screen',
      get onrelease() {
        return onrelease;
      },
      set onrelease(handler) {
        onrelease = typeof handler === 'function' ? handler : null;
      },
      async release() {
        if (released) return;
        internal.markReleased();
        await syncDesired().catch((error: unknown) => {
          console.warn('LexiPDF could not release Android wake lock.', error);
        });
      },
      addEventListener(type, listener, listenerOptions) {
        if (type !== 'release' || !listener) return;
        const once = typeof listenerOptions === 'object' && listenerOptions !== null && Boolean(listenerOptions.once);
        if (!listeners.has(listener)) listeners.set(listener, once);
      },
      removeEventListener(type, listener) {
        if (type !== 'release' || !listener) return;
        listeners.delete(listener);
      },
    };

    internal.sentinel = sentinel;
    return internal;
  }

  const onVisibilityChange = () => {
    if (doc.visibilityState === 'visible' || active.size === 0) return;
    const current = Array.from(active);
    active.clear();
    desiredEnabled = false;
    void flushNativeState().catch((error: unknown) => {
      console.warn('LexiPDF could not release Android wake lock on hide.', error);
    });
    for (const item of current) {
      item.markReleased();
    }
  };

  doc.addEventListener('visibilitychange', onVisibilityChange);

  const wakeLock: WakeLockLike = {
    async request(type: 'screen' = 'screen') {
      if (type !== 'screen') {
        throw new TypeError(`Unsupported wake lock type: ${String(type)}`);
      }
      if (doc.visibilityState !== 'visible') {
        throw new DOMException('The requesting page is not visible.', 'NotAllowedError');
      }

      const item = createSentinel();
      active.add(item);
      try {
        await syncDesired();
      } catch (error) {
        active.delete(item);
        desiredEnabled = active.size > 0;
        if (appliedEnabled !== desiredEnabled) {
          void flushNativeState().catch(() => undefined);
        }
        throw error;
      }

      if (item.sentinel.released || doc.visibilityState !== 'visible') {
        item.markReleased();
        await syncDesired().catch(() => undefined);
        throw new DOMException('The requesting page is not visible.', 'NotAllowedError');
      }

      return item.sentinel;
    },
  };

  Object.defineProperty(nav, 'wakeLock', {
    configurable: true,
    writable: true,
    value: wakeLock,
  });

  return () => {
    doc.removeEventListener('visibilitychange', onVisibilityChange);
    if (active.size > 0) {
      const current = Array.from(active);
      active.clear();
      desiredEnabled = false;
      void flushNativeState().catch(() => undefined);
      for (const item of current) item.markReleased();
    }
    if (originalDescriptor) {
      Object.defineProperty(nav, 'wakeLock', originalDescriptor);
    } else {
      Reflect.deleteProperty(nav as unknown as Record<string, unknown>, 'wakeLock');
    }
  };
}
