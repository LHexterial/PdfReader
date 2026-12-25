interface LaunchParamsLike {
  files?: ReadonlyArray<{ getFile(): Promise<File> }>;
}

interface LaunchQueueLike {
  setConsumer(consumer: (params: LaunchParamsLike) => void): void;
}

declare global {
  interface Window {
    launchQueue?: LaunchQueueLike;
    lexipdfDesktop?: LaunchQueueLike;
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

export function consumeLaunchQueue(onFiles: (files: File[]) => void): void {
  if (typeof window === 'undefined') return;
  const consume = (params: LaunchParamsLike) => {
    const handles = params?.files;
    if (!handles?.length) return;
    void Promise.all(handles.map((handle) => handle.getFile())).then((files) => {
      const valid = files.filter(Boolean);
      if (valid.length) onFiles(valid);
    }).catch(() => undefined);
  };
  window.launchQueue?.setConsumer?.(consume);
  window.lexipdfDesktop?.setConsumer?.(consume);
}
