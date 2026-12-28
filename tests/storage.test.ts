import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DB_NAME, DB_VERSION, getDatabase, MAX_CACHED_PDF_SIZE, MAX_TOTAL_CACHED_PDF_BYTES, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { PdfDocumentMeta } from '../src/types';

const meta = (id: string, lastOpenedAt = 20, size = 4): PdfDocumentMeta => ({
  id, name: `${id}.pdf`, size, numPages: 12, lastPage: 1, lastOpenedAt,
});

beforeEach(async () => {
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
    db.clear('annotations'), db.clear('bookmarks'), db.clear('vocab'),
  ]);
});

describe('cached PDF blob budget', () => {
  it('evicts orphan blobs first, then the least recently opened PDF, while preserving workspace records', async () => {
    expect(MAX_TOTAL_CACHED_PDF_BYTES).toBe(250 * 1024 * 1024);
    const db = await getDatabase();
    const blob = Uint8Array.of(1, 2, 3, 4);
    // File names sort in the opposite order of their last-opened times.
    const oldest = meta('z-oldest', 10);
    const recent = meta('a-recent', 20);
    await readerStorage.saveDocument(oldest, blob);
    await readerStorage.saveDocument(recent, blob);
    await db.put('documentBlobs', blob, 'orphan');
    const annotation = {
      id: 'ann', documentId: oldest.id, pageNumber: 1, kind: 'highlight' as const, color: 'amber' as const,
      rects: [{ x: 0.1, y: 0.1, width: 0.3, height: 0.02 }], quote: 'term', comment: '', createdAt: 1, updatedAt: 1,
    };
    const bookmark = { id: 'mark', documentId: oldest.id, pageNumber: 1, title: 'Read here', createdAt: 1, updatedAt: 1 };
    const vocab = {
      id: 'term', documentId: oldest.id, pageNumber: 1, word: 'term', normalized: 'term',
      summaryZh: '术语', createdAt: 1, updatedAt: 1,
    };
    await Promise.all([db.put('annotations', annotation, 'ann'), db.put('bookmarks', bookmark, 'mark'), db.put('vocab', vocab, 'term')]);

    await readerStorage.saveDocument(meta('incoming', 1), blob, { maxTotalBytes: 12 });
    expect(await readerStorage.listCachedDocumentIds()).toEqual(['a-recent', 'incoming', 'z-oldest']);
    await readerStorage.saveDocument(meta('incoming', 1), blob, { maxTotalBytes: 8 });
    expect(await readerStorage.listCachedDocumentIds()).toEqual(['a-recent', 'incoming']);
    expect(await readerStorage.getDocumentBytes('incoming')).toEqual(blob);
    expect(await readerStorage.getDocument(oldest.id)).toStrictEqual({ ...oldest, addedAt: expect.any(Number) });
    expect(await db.get('annotations', 'ann')).toEqual(annotation);
    expect(await db.get('bookmarks', 'mark')).toEqual(bookmark);
    expect(await db.get('vocab', 'term')).toEqual(vocab);
  });

  it('keeps the newly saved PDF alone when its bytes exceed a custom budget', async () => {
    await readerStorage.saveDocument(meta('old', 20), new Uint8Array(4));
    await readerStorage.saveDocument(meta('saved', 1), new Uint8Array(4), { maxTotalBytes: 2 });
    expect(await readerStorage.listCachedDocumentIds()).toEqual(['saved']);
    expect(await readerStorage.getDocumentBytes('saved')).toHaveLength(4);
  });

  it('uses stored byte lengths and serializes concurrent saves with their evictions', async () => {
    const blob = new Uint8Array(4);
    const docs = [meta('first', 1, 1), meta('second', 2, 1), meta('third', 3, 1)];
    await Promise.all(docs.map((doc) => readerStorage.saveDocument(doc, blob, { maxTotalBytes: 8 })));
    expect(await readerStorage.listCachedDocumentIds()).toEqual(['second', 'third']);
    expect(await readerStorage.listDocuments()).toStrictEqual(
      [...docs].reverse().map(doc => ({ ...doc, addedAt: expect.any(Number) })),
    );
  });

  it('rolls back evictions on a quota error and saves reading history without bytes', async () => {
    const db = await getDatabase();
    const blob = Uint8Array.of(1, 2, 3, 4);
    await readerStorage.saveDocument(meta('retained'), blob);
    const incoming = meta('quota', 30);
    const put = IDBObjectStore.prototype.put;
    const failBlobWrite = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
      if (this.name === 'documentBlobs' && key === incoming.id) throw new DOMException('Storage is full', 'QuotaExceededError');
      return put.call(this, value, key);
    });
    try {
      await readerStorage.saveDocument(incoming, blob, { maxTotalBytes: 4 });
      expect(failBlobWrite).toHaveBeenCalledWith(blob, incoming.id);
      expect(await readerStorage.listCachedDocumentIds()).toEqual(['retained']);
      expect(await readerStorage.getDocumentBytes('retained')).toEqual(blob);
      expect(await readerStorage.getDocument(incoming.id)).toStrictEqual({ ...incoming, addedAt: expect.any(Number) });
    } finally {
      failBlobWrite.mockRestore();
    }
    expect(await db.count('documents')).toBe(2);
    await readerStorage.saveDocument(incoming, blob, { maxTotalBytes: 4 });
    expect(await readerStorage.listCachedDocumentIds()).toEqual([incoming.id]);
  });
});

describe('local reading history', () => {
  it('opens the versioned database with every object store and the recent index', async () => {
    const db = await getDatabase();
    expect(db.name).toBe(DB_NAME);
    expect(db.version).toBe(DB_VERSION);
    expect(Array.from(db.objectStoreNames)).toEqual([
      'annotations', 'assistantProposals', 'bookmarks', 'conversationMessages', 'conversations', 'customDict', 'documentBlobs', 'documents', 'notebookPages', 'paperLinks', 'settings', 'studySheets', 'textIndex', 'translationCache', 'vocab',
    ]);
    expect(Array.from(db.transaction('documents').store.indexNames)).toEqual(['byLastOpened']);
  });

  it('atomically stores bytes and metadata, deduplicates by ID, and lists newest first', async () => {
    const bytes = Uint8Array.of(9, 8, 7, 6);
    await readerStorage.saveDocument(meta('first', 10), bytes);
    await readerStorage.saveDocument(meta('second', 20), Uint8Array.of(1, 2));
    await readerStorage.saveDocument({ ...meta('first', 30), name: 'Renamed.pdf' }, bytes);
    expect(await readerStorage.listDocuments()).toMatchObject([
      { id: 'first', name: 'Renamed.pdf' }, { id: 'second', name: 'second.pdf' },
    ]);
    const restored = await readerStorage.getDocumentBytes('first');
    expect(restored).toEqual(bytes);
    restored![0] = 0;
    expect(await readerStorage.getDocumentBytes('first')).toEqual(bytes);
  });

  it('caches exactly 40 MiB but retains only metadata for larger files', async () => {
    const limit = new Uint8Array(MAX_CACHED_PDF_SIZE);
    await readerStorage.saveDocument(meta('limit', 20, limit.length), limit);
    expect((await readerStorage.getDocumentBytes('limit'))?.byteLength).toBe(MAX_CACHED_PDF_SIZE);
    const oversized = new Uint8Array(MAX_CACHED_PDF_SIZE + 1);
    await readerStorage.saveDocument(meta('limit', 22, oversized.length), oversized);
    expect(await readerStorage.getDocument('limit')).toMatchObject({ size: MAX_CACHED_PDF_SIZE + 1 });
    expect(await readerStorage.getDocumentBytes('limit')).toBeUndefined();
  });

  it('persists progress and preferences and removes history with its cached bytes', async () => {
    await readerStorage.saveDocument(meta('research'), Uint8Array.of(1));
    await readerStorage.updateProgress('research', 7, 1.42);
    await readerStorage.updateProgress('missing', 3, 0.5);
    const preferences = { ...DEFAULT_PREFERENCES, theme: 'sepia' as const, viewMode: 'double' as const, rotation: 270 as const };
    await readerStorage.writePreferences(preferences);
    expect(await readerStorage.readPreferences()).toEqual(preferences);
    expect(await readerStorage.getDocument('research')).toMatchObject({ lastPage: 7, scale: 1.42, lastOpenedAt: 20 });
    expect(await readerStorage.getDocument('missing')).toBeUndefined();
    await readerStorage.removeDocument('research');
    expect(await readerStorage.listDocuments()).toEqual([]);
    expect(await readerStorage.getDocumentBytes('research')).toBeUndefined();
  });
});
