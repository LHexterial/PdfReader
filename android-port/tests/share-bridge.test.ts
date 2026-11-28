import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bytesToBase64,
  installShareBridge,
  sanitizeExportFileName,
  type FilesystemLike,
  type ShareLike,
} from '../src/bridge/shareBridge';

function createMocks() {
  const filesystem: FilesystemLike = {
    readdir: vi.fn().mockResolvedValue({ files: [] }),
    rmdir: vi.fn().mockResolvedValue(undefined),
    deleteFile: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue({ uri: 'file:///cache/written' }),
    getUri: vi.fn().mockImplementation(async ({ path }) => ({ uri: `file:///cache/${path}` })),
  };
  const share: ShareLike = {
    share: vi.fn().mockResolvedValue({ activityType: 'test' }),
  };
  return { filesystem, share };
}

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
});

describe('shareBridge', () => {
  it('sanitizes export file names safely', () => {
    expect(sanitizeExportFileName('../../notes:bad?.md')).toBe('notes-bad-.md');
    expect(sanitizeExportFileName('...')).toBe('lexipdf-export');
  });

  it('encodes large binary Uint8Array to base64 in chunks without stack overflow', () => {
    const size = 200_000;
    const data = new Uint8Array(size);
    for (let i = 0; i < size; i++) data[i] = (i * 31) & 0xff;

    const encoded = bytesToBase64(data);
    const expected = Buffer.from(data).toString('base64');
    expect(encoded).toBe(expected);
  });

  it('prunes stale exports, writes file to cache, and invokes Share.share via navigator.share', async () => {
    const { filesystem, share } = createMocks();
    const now = 2_000_000;
    vi.mocked(filesystem.readdir).mockResolvedValue({
      files: [
        { name: 'old-batch', type: 'directory', size: 0, mtime: now - 15 * 60 * 1000, uri: 'file:///old' },
        { name: 'fresh-batch', type: 'directory', size: 0, mtime: now - 60 * 1000, uri: 'file:///fresh' },
      ],
    });

    cleanup = installShareBridge({ filesystem, share, now: () => now });

    const file = new File(['# Notes\n'], '../summary.md', { type: 'text/markdown' });
    expect(navigator.canShare({ files: [file] })).toBe(true);

    await navigator.share({ files: [file], title: 'Summary' });

    expect(filesystem.rmdir).toHaveBeenCalledWith(expect.objectContaining({ path: 'lexipdf-exports/old-batch', recursive: true }));
    expect(filesystem.rmdir).toHaveBeenCalledTimes(1);
    expect(filesystem.writeFile).toHaveBeenCalledWith(expect.objectContaining({
      path: expect.stringMatching(/^lexipdf-exports\/\d+-[a-z0-9]+\/summary\.md$/),
      data: Buffer.from('# Notes\n').toString('base64'),
    }));
    expect(share.share).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Summary',
      files: [expect.stringMatching(/^file:\/\/\/cache\/lexipdf-exports\/.+\/summary\.md$/)],
    }));
  });

  it('converts native share cancellation into standard AbortError', async () => {
    const { filesystem, share } = createMocks();
    vi.mocked(share.share).mockRejectedValue(new Error('Share canceled by user'));

    cleanup = installShareBridge({ filesystem, share });
    const file = new File(['{}'], 'backup.lexipdf.json', { type: 'application/json' });

    await expect(navigator.share({ files: [file] })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('intercepts blob download anchor clicks and routes them through native share', async () => {
    const { filesystem, share } = createMocks();
    const fetchImpl = vi.fn().mockResolvedValue(new Response('col1,col2\n', {
      status: 200,
      headers: { 'Content-Type': 'text/csv' },
    }));

    cleanup = installShareBridge({ filesystem, share, fetchImpl });

    const anchor = document.createElement('a');
    anchor.href = 'blob:https://localhost/export-1';
    anchor.download = 'vocab.csv';
    document.body.append(anchor);
    anchor.click();

    await vi.waitFor(() => expect(share.share).toHaveBeenCalledOnce());
    expect(fetchImpl).toHaveBeenCalledWith('blob:https://localhost/export-1');
    expect(filesystem.writeFile).toHaveBeenCalledWith(expect.objectContaining({
      path: expect.stringMatching(/\/vocab\.csv$/),
      data: Buffer.from('col1,col2\n').toString('base64'),
    }));
    anchor.remove();
  });
});
