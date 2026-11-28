import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  installLaunchQueueBridge,
  sanitizeIncomingFileName,
  type IncomingPdfItem,
  type LexiPdfIntentPluginLike,
} from '../src/bridge/launchQueueBridge';

function createMockPlugin(pending: IncomingPdfItem[] = []) {
  let listener: ((item: IncomingPdfItem) => void) | undefined;
  const remove = vi.fn().mockResolvedValue(undefined);
  const clearIncomingFile = vi.fn().mockResolvedValue(undefined);
  const consumePendingFiles = vi.fn().mockResolvedValue({ files: pending });
  const addListener = vi.fn().mockImplementation(async (_event: string, fn: (item: IncomingPdfItem) => void) => {
    listener = fn;
    return { remove };
  });

  const plugin: LexiPdfIntentPluginLike = {
    consumePendingFiles,
    clearIncomingFile,
    addListener,
  };

  return {
    plugin,
    clearIncomingFile,
    consumePendingFiles,
    remove,
    emit(item: IncomingPdfItem) {
      listener?.(item);
    },
  };
}

afterEach(() => {
  delete (window as Window & { launchQueue?: unknown }).launchQueue;
  vi.restoreAllMocks();
});

describe('launchQueueBridge', () => {
  it('sanitizes malicious or malformed file names', () => {
    expect(sanitizeIncomingFileName('../../etc/passwd')).toBe('passwd.pdf');
    expect(sanitizeIncomingFileName('..\\..\\bad:name?.pdf')).toBe('bad-name-.pdf');
    expect(sanitizeIncomingFileName('   ...   ')).toBe('document.pdf');
    expect(sanitizeIncomingFileName('Paper 2026.PDF')).toBe('Paper 2026.PDF');
  });

  it('queues cold-start files until setConsumer registers and clears cache after reading', async () => {
    const mock = createMockPlugin([
      { uri: 'file:///cache/incoming/1/../../report.pdf', fileName: '../../report.pdf', mimeType: 'application/pdf' },
    ]);
    const fetchImpl = vi.fn().mockResolvedValue(new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), { status: 200 }));
    const convertFileSrc = vi.fn((uri: string) => `https://localhost/_capacitor_file_${uri.replace(/^file:\/\//, '')}`);

    const dispose = installLaunchQueueBridge({
      plugin: mock.plugin,
      fetchImpl,
      convertFileSrc,
    });

    // Wait for consumePendingFiles() to resolve before setConsumer is registered.
    await vi.waitFor(() => expect(mock.consumePendingFiles).toHaveBeenCalledOnce());

    const received: File[] = [];
    const launchQueue = (window as Window & { launchQueue?: { setConsumer: (cb: (p: { files?: ReadonlyArray<{ getFile(): Promise<File> }> }) => void) => void } }).launchQueue;
    expect(launchQueue).toBeDefined();

    launchQueue!.setConsumer(async (params) => {
      for (const handle of params.files ?? []) {
        received.push(await handle.getFile());
      }
    });

    await vi.waitFor(() => expect(received).toHaveLength(1));
    expect(received[0].name).toBe('report.pdf');
    expect(received[0].type).toBe('application/pdf');
    expect(convertFileSrc).toHaveBeenCalledWith('file:///cache/incoming/1/../../report.pdf');
    expect(mock.clearIncomingFile).toHaveBeenCalledWith({ uri: 'file:///cache/incoming/1/../../report.pdf' });

    await dispose();
    expect(mock.remove).toHaveBeenCalledOnce();
  });

  it('delivers warm-start pdfIntentReceived events immediately to an active consumer', async () => {
    const mock = createMockPlugin([]);
    const fetchImpl = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const dispose = installLaunchQueueBridge({
      plugin: mock.plugin,
      fetchImpl,
      convertFileSrc: (uri) => uri,
    });

    const names: string[] = [];
    const launchQueue = (window as Window & { launchQueue?: { setConsumer: (cb: (p: { files?: ReadonlyArray<{ getFile(): Promise<File> }> }) => void) => void } }).launchQueue;
    launchQueue!.setConsumer(async (params) => {
      for (const handle of params.files ?? []) {
        names.push((await handle.getFile()).name);
      }
    });

    await vi.waitFor(() => expect(mock.consumePendingFiles).toHaveBeenCalledOnce());
    mock.emit({ uri: 'file:///cache/incoming/2/slides', fileName: 'slides' });

    await vi.waitFor(() => expect(names).toEqual(['slides.pdf']));
    expect(mock.clearIncomingFile).toHaveBeenCalledWith({ uri: 'file:///cache/incoming/2/slides' });

    await dispose();
  });
});
