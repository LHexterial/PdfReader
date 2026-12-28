interface LaunchParamsLike {
  files?: ReadonlyArray<{ getFile(): Promise<File> }>;
}

interface LaunchQueueLike {
  setConsumer(consumer: (params: LaunchParamsLike) => void): void;
}

export interface DesktopBridge extends LaunchQueueLike {
  checkSubscriptionProtocols?: () => Promise<{ responses: boolean; acp: boolean } | null>;
  beginProviderRequest?: (url: string, method: string) => Promise<() => void>;
  getZoomFactor?: () => Promise<number>;
  setZoomFactor?: (factor: number) => Promise<number>;
  stepZoomFactor?: (direction: number) => Promise<number>;
  onZoomChange?: (listener: (factor: number) => void) => () => void;
  zoomRange?: Readonly<{ min: number; max: number; step: number }>;
}

declare global {
  interface Window {
    launchQueue?: LaunchQueueLike;
    lexipdfDesktop?: DesktopBridge;
  }
}

export interface ServiceWorkerUpdateHandle {
  applyUpdate: () => void;
}

export function registerServiceWorker(
  onUpdateReady: (handle: ServiceWorkerUpdateHandle) => void,
  options: { enabled?: boolean; swUrl?: string } = {},
): () => void {
  const enabled = options.enabled ?? import.meta.env.PROD;
  if (!enabled || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return () => undefined;
  }
  const swUrl = options.swUrl ?? './sw.js';
  let active = true;
  let reloading = false;
  let registration: ServiceWorkerRegistration | undefined;

  const notify = (worker: ServiceWorker) => {
    if (!active) return;
    onUpdateReady({
      applyUpdate() {
        worker.postMessage({ type: 'SKIP_WAITING' });
      },
    });
  };

  let hadController = Boolean(navigator.serviceWorker.controller);
  const onControllerChange = () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

  const trackInstalling = (worker: ServiceWorker | null) => {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        notify(worker);
      }
    });
  };

  const onUpdateFound = () => {
    trackInstalling(registration?.installing ?? null);
  };

  void navigator.serviceWorker.register(swUrl).then((reg) => {
    if (!active) return;
    registration = reg;
    if (reg.waiting) notify(reg.waiting);
    if (reg.installing) trackInstalling(reg.installing);
    reg.addEventListener('updatefound', onUpdateFound);
  }).catch(() => undefined);

  return () => {
    active = false;
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    registration?.removeEventListener('updatefound', onUpdateFound);
  };
}

export function consumeLaunchQueue(onFiles: (files: File[]) => void, onFailure?: (count: number) => void): void {
  if (typeof window === 'undefined') return;
  const consume = (params: LaunchParamsLike) => {
    const handles = params?.files;
    if (!handles?.length) return;
    void Promise.allSettled(handles.map(async (handle) => handle.getFile())).then((results) => {
      const files = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
      if (files.length) onFiles(files);
      if (results.length > files.length) onFailure?.(results.length - files.length);
    });
  };
  window.launchQueue?.setConsumer?.(consume);
  window.lexipdfDesktop?.setConsumer?.(consume);
}
