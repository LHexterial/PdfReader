import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export interface IncomingPdfItem {
  uri: string;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface LexiPdfIntentPluginLike {
  consumePendingFiles(): Promise<{ files?: IncomingPdfItem[] }>;
  clearIncomingFile(options: { uri: string }): Promise<void>;
  addListener(
    eventName: 'pdfIntentReceived',
    listenerFunc: (item: IncomingPdfItem) => void,
  ): Promise<PluginListenerHandle>;
}

interface LaunchParamsLike {
  files?: ReadonlyArray<{ getFile(): Promise<File> }>;
}

type LaunchConsumer = (params: LaunchParamsLike) => void;

interface LaunchQueueWindow extends Window {
  launchQueue?: { setConsumer(consumer: LaunchConsumer): void };
}

const DefaultIntentPlugin = registerPlugin<LexiPdfIntentPluginLike>('LexiPdfIntent');

export function sanitizeIncomingFileName(rawName: string): string {
  const leaf = rawName.trim().split(/[\\/]/).pop() ?? '';
  const cleaned = leaf
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .trim();
  const base = cleaned || 'document.pdf';
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

export interface LaunchQueueBridgeOptions {
  plugin?: LexiPdfIntentPluginLike;
  convertFileSrc?: (filePath: string) => string;
  fetchImpl?: typeof fetch;
  targetWindow?: LaunchQueueWindow;
}

export function installLaunchQueueBridge(options: LaunchQueueBridgeOptions = {}): () => Promise<void> {
  const plugin = options.plugin ?? DefaultIntentPlugin;
  const convertFileSrc = options.convertFileSrc ?? ((uri: string) => Capacitor.convertFileSrc(uri));
  const fetchImpl = options.fetchImpl ?? ((input, init) => window.fetch(input, init));
  const targetWindow = options.targetWindow ?? (window as LaunchQueueWindow);

  let consumer: LaunchConsumer | undefined;
  const queued: IncomingPdfItem[] = [];
  let listener: PluginListenerHandle | undefined;
  let disposed = false;

  const toHandle = (item: IncomingPdfItem) => ({
    async getFile(): Promise<File> {
      const safeName = sanitizeIncomingFileName(item.fileName);
      const srcUrl = convertFileSrc(item.uri);
      try {
        const response = await fetchImpl(srcUrl);
        if (!response.ok) {
          throw new Error(`Could not read incoming PDF (${response.status}).`);
        }
        const blob = await response.blob();
        return new File([blob], safeName, { type: item.mimeType || 'application/pdf' });
      } finally {
        void plugin.clearIncomingFile({ uri: item.uri }).catch(() => undefined);
      }
    },
  });

  const deliver = (items: IncomingPdfItem[]) => {
    if (disposed || !items.length) return;
    if (!consumer) {
      queued.push(...items);
      return;
    }
    consumer({ files: items.map(toHandle) });
  };

  // Mount synchronously before the Web app calls consumeLaunchQueue().
  targetWindow.launchQueue = {
    setConsumer(nextConsumer: LaunchConsumer) {
      consumer = nextConsumer;
      if (queued.length) {
        const batch = queued.splice(0, queued.length);
        deliver(batch);
      }
    },
  };

  const ready = (async () => {
    try {
      if (!options.plugin && !Capacitor.isPluginAvailable('LexiPdfIntent')) return;
      listener = await plugin.addListener('pdfIntentReceived', (item) => {
        if (item?.uri) deliver([item]);
      });
      if (disposed) {
        await listener.remove();
        listener = undefined;
        return;
      }
      const pending = await plugin.consumePendingFiles();
      const files = Array.isArray(pending?.files) ? pending.files.filter((item) => Boolean(item?.uri)) : [];
      if (files.length) deliver(files);
    } catch (error) {
      console.warn('LexiPDF launchQueue bridge failed to initialize.', error);
    }
  })();

  return async () => {
    disposed = true;
    await ready;
    await listener?.remove();
    listener = undefined;
  };
}
