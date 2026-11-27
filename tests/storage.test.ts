import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DB_NAME, getDatabase, MAX_CACHED_PDF_SIZE, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { PdfDocumentMeta } from '../src/types';

const meta = (id: string, lastOpenedAt = 20, size = 4): PdfDocumentMeta => ({
  id, name: `${id}.pdf`, size, numPages: 12, lastPage: 1, lastOpenedAt,
});

beforeEach(async () => {
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
});

describe('local reading history', () => {
  it('opens the versioned database with every object store and the recent index', async () => {
    const db = await getDatabase();
    expect(db.name).toBe(DB_NAME);
    expect(db.version).toBe(4);
    expect(Array.from(db.objectStoreNames)).toEqual([
      'annotations', 'bookmarks', 'customDict', 'documentBlobs', 'documents', 'settings', 'translationCache', 'vocab',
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
