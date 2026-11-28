import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const EXPORT_DIR = 'lexipdf-exports';
const EXPORT_TTL_MS = 10 * 60 * 1000;
// Multiple of 3 bytes so each chunk encodes cleanly without intermediate padding.
const BASE64_CHUNK_BYTES = 3 * 10_922;

export interface FilesystemLike {
  readdir: typeof Filesystem.readdir;
  rmdir: typeof Filesystem.rmdir;
  deleteFile: typeof Filesystem.deleteFile;
  writeFile: typeof Filesystem.writeFile;
  getUri: typeof Filesystem.getUri;
}

export interface ShareLike {
  share: typeof Share.share;
}

export interface ShareBridgeOptions {
  filesystem?: FilesystemLike;
  share?: ShareLike;
  navigatorObj?: Navigator;
  anchorPrototype?: Pick<HTMLAnchorElement, 'click'>;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export function sanitizeExportFileName(rawName: string): string {
  const leaf = rawName.trim().split(/[\\/]/).pop() ?? '';
  const cleaned = leaf
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .trim();
  const base = cleaned || 'lexipdf-export';
  if (base.length <= 140) return base;
  const dot = base.lastIndexOf('.');
  if (dot > 0 && base.length - dot <= 16) {
    const ext = base.slice(dot);
    return base.slice(0, 140 - ext.length) + ext;
  }
  return base.slice(0, 140);
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) return '';
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += BASE64_CHUNK_BYTES) {
    const chunk = bytes.subarray(offset, Math.min(bytes.byteLength, offset + BASE64_CHUNK_BYTES));
    let binary = '';
    for (let i = 0; i < chunk.length; i++) {
      binary += String.fromCharCode(chunk[i]);
    }
    parts.push(btoa(binary));
  }
  return parts.join('');
}

function isCancelError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = 'name' in error ? String((error as { name?: unknown }).name ?? '') : '';
  const message = 'message' in error ? String((error as { message?: unknown }).message ?? '') : '';
  return name === 'AbortError' || /\bcancel(?:led|ed)?\b|\bdismiss(?:ed)?\b|\babort(?:ed)?\b/i.test(message);
}

async function pruneStaleExports(filesystem: FilesystemLike, now: () => number): Promise<void> {
  try {
    const listing = await filesystem.readdir({ path: EXPORT_DIR, directory: Directory.Cache });
    const cutoff = now() - EXPORT_TTL_MS;
    await Promise.allSettled(listing.files.map(async (entry) => {
      const mtime = typeof entry.mtime === 'number' ? entry.mtime : Number(entry.mtime);
      const stampMatch = /^(\d{10,})-/.exec(entry.name);
      const timestamp = Number.isFinite(mtime) && mtime > 0
        ? mtime
        : stampMatch ? Number(stampMatch[1]) : 0;
      if (timestamp > 0 && timestamp >= cutoff) return;
      const targetPath = `${EXPORT_DIR}/${entry.name}`;
      if (entry.type === 'directory') {
        await filesystem.rmdir({ path: targetPath, directory: Directory.Cache, recursive: true });
      } else {
        await filesystem.deleteFile({ path: targetPath, directory: Directory.Cache });
      }
    }));
  } catch {
    // Export cache directory does not exist yet or cannot be listed.
  }
}

async function readFileBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read file bytes.'));
      reader.readAsArrayBuffer(file);
    });
  }
  return new Uint8Array(await new Response(file).arrayBuffer());
}

export function installShareBridge(options: ShareBridgeOptions = {}): () => void {
  const filesystem = options.filesystem ?? Filesystem;
  const sharePlugin = options.share ?? Share;
  const nav = options.navigatorObj ?? navigator;
  const anchorProto = options.anchorPrototype ?? HTMLAnchorElement.prototype;
  const fetchImpl = options.fetchImpl ?? ((input, init) => window.fetch(input, init));
  const now = options.now ?? (() => Date.now());

  const originalCanShareDescriptor = Object.getOwnPropertyDescriptor(nav, 'canShare');
  const originalShareDescriptor = Object.getOwnPropertyDescriptor(nav, 'share');
  const originalCanShare = typeof nav.canShare === 'function' ? nav.canShare.bind(nav) : undefined;
  const originalAnchorClick = anchorProto.click;

  async function shareFiles(files: File[], title?: string, text?: string, url?: string): Promise<void> {
    await pruneStaleExports(filesystem, now);
    const batchId = `${now()}-${Math.random().toString(36).slice(2, 8)}`;
    const uris: string[] = [];

    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const safeName = sanitizeExportFileName(file.name || `export-${index + 1}`);
      const relativePath = `${EXPORT_DIR}/${batchId}/${safeName}`;
      const bytes = await readFileBytes(file);
      const data = bytesToBase64(bytes);
      await filesystem.writeFile({
        path: relativePath,
        data,
        directory: Directory.Cache,
        recursive: true,
      });
      const { uri } = await filesystem.getUri({
        path: relativePath,
        directory: Directory.Cache,
      });
      uris.push(uri);
    }

    const label = title || (files[0]?.name ? sanitizeExportFileName(files[0].name) : 'LexiPDF');
    try {
      await sharePlugin.share({
        title: label,
        text,
        url,
        files: uris,
        dialogTitle: label,
      });
    } catch (error) {
      if (isCancelError(error)) {
        throw new DOMException('Share cancelled', 'AbortError');
      }
      throw error;
    }
  }

  const bridgedCanShare = (data?: ShareData): boolean => {
    if (Array.isArray(data?.files) && data.files.length > 0) return true;
    if (data && (data.title || data.text || data.url)) return true;
    return originalCanShare ? originalCanShare(data) : false;
  };

  const bridgedShare = async (data?: ShareData): Promise<void> => {
    const files = Array.isArray(data?.files) ? data.files : [];
    if (files.length > 0) {
      await shareFiles(files, data?.title, data?.text, data?.url);
      return;
    }
    try {
      await sharePlugin.share({
        title: data?.title,
        text: data?.text,
        url: data?.url,
        dialogTitle: data?.title,
      });
    } catch (error) {
      if (isCancelError(error)) {
        throw new DOMException('Share cancelled', 'AbortError');
      }
      throw error;
    }
  };

  if (options.filesystem || options.share || (Capacitor.isPluginAvailable('Filesystem') && Capacitor.isPluginAvailable('Share'))) {
    Object.defineProperty(nav, 'canShare', {
      configurable: true,
      writable: true,
      value: bridgedCanShare,
    });
    Object.defineProperty(nav, 'share', {
      configurable: true,
      writable: true,
      value: bridgedShare,
    });

    anchorProto.click = function bridgedAnchorClick(this: HTMLAnchorElement) {
      if (this.hasAttribute('download') && typeof this.href === 'string' && this.href.startsWith('blob:')) {
        const blobUrl = this.href;
        const filename = sanitizeExportFileName(this.download || 'lexipdf-export');
        void (async () => {
          try {
            const response = await fetchImpl(blobUrl);
            if (!response.ok) return;
            const blob = await response.blob();
            const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
            await shareFiles([file], filename);
          } catch (error) {
            if (!isCancelError(error)) {
              console.warn('LexiPDF could not share exported blob file.', error);
            }
          }
        })();
        return;
      }
      return originalAnchorClick.call(this);
    };
  }

  return () => {
    anchorProto.click = originalAnchorClick;
    if (originalCanShareDescriptor) {
      Object.defineProperty(nav, 'canShare', originalCanShareDescriptor);
    } else {
      Reflect.deleteProperty(nav, 'canShare');
    }
    if (originalShareDescriptor) {
      Object.defineProperty(nav, 'share', originalShareDescriptor);
    } else {
      Reflect.deleteProperty(nav, 'share');
    }
  };
}
