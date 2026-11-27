// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumeLaunchQueue, registerServiceWorker } from '../src/platform/pwa';
import { getReaderShortcut } from '../src/utils/shortcuts';

afterEach(() => {
  delete window.launchQueue;
  vi.restoreAllMocks();
});

describe('Phase 6 PWA registration & File Handling API', () => {
  it('notifies update handle for waiting service worker and posts SKIP_WAITING on applyUpdate', async () => {
    const postMessage = vi.fn();
    const listeners = new Map<string, Set<EventListener>>();
    const mockSwContainer = {
      controller: {},
      register: vi.fn(async () => ({
        waiting: { postMessage },
        installing: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
      addEventListener: vi.fn((type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      }),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: mockSwContainer });

    const onUpdate = vi.fn();
    const dispose = registerServiceWorker(onUpdate, { enabled: true, swUrl: './sw.js' });
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));

    const handle = onUpdate.mock.calls[0][0];
    handle.applyUpdate();
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    dispose();
  });

  it('consumes OS file handles from window.launchQueue', async () => {
    let consumer: ((params: { files?: Array<{ getFile(): Promise<File> }> }) => void) | undefined;
    window.launchQueue = {
      setConsumer(fn) {
        consumer = fn;
      },
    };
    const received = vi.fn();
    consumeLaunchQueue(received);
    expect(consumer).toBeDefined();

    const file = new File(['%PDF-1.7'], 'opened-from-os.pdf', { type: 'application/pdf' });
    consumer!({ files: [{ getFile: async () => file }] });
    await vi.waitFor(() => expect(received).toHaveBeenCalledWith([file]));
  });

  it('maps Phase 6 keyboard shortcuts for bookmarks, history, and tabs', () => {
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'b' }))).toEqual({ command: 'bookmark' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }))).toEqual({ command: 'history-back' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }))).toEqual({ command: 'history-forward' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: '3', altKey: true }))).toEqual({ command: 'switch-tab', index: 2 });
  });
});
