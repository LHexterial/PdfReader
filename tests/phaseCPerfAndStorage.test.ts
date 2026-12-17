import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { openDB } from 'idb';
import { PDFDocument } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractNativeAnnotations, scanNativeAnnotations } from '../src/core/pdf/importPdfAnnotations';
import { pdfInteropClient } from '../src/core/pdf/pdfInteropClient';
import type { PdfInteropRequest, PdfInteropResponse } from '../src/core/pdf/pdfInteropClient';
import { DB_NAME, DB_VERSION, getDatabase, translationStorage } from '../src/core/storage/db';
import type { AnnotationRecord, BookmarkRecord, TranslationResult, VocabEntry } from '../src/types';

const note: AnnotationRecord = {
  id: 'native-note', documentId: 'paper', pageNumber: 1, kind: 'note', color: 'sky',
  rects: [{ x: 0.1, y: 0.2, width: 0.1, height: 0.1 }],
  quote: '', comment: 'Review this', createdAt: 10, updatedAt: 11,
};

class MockWorker {
  static instances: MockWorker[] = [];
  onmessage: ((event: { data: PdfInteropResponse }) => void) | null = null;
  onerror: ((event: { message: string; preventDefault: () => void }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  postMessage = vi.fn((request: PdfInteropRequest, transfer?: Transferable[]) => structuredClone(request, { transfer }));
  terminate = vi.fn();

  constructor(readonly url: URL, readonly options: WorkerOptions) {
    MockWorker.instances.push(this);
  }

  reply(data: PdfInteropResponse) {
    this.onmessage?.({ data });
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  MockWorker.instances = [];
});

describe('native PDF annotation interop', () => {
  it('checks PDF.js display annotations and skips pdf-lib entirely for unsupported or empty pages', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const load = vi.spyOn(PDFDocument, 'load');
    const getAnnotations = vi.fn().mockResolvedValueOnce([{ subtype: 'Link' }]).mockResolvedValueOnce([]);
    const getPage = vi.fn().mockResolvedValue({ getAnnotations });
    const document = { numPages: 2, getPage } as unknown as PDFDocumentProxy;

    expect(await scanNativeAnnotations(document, Uint8Array.of(1, 2, 3))).toEqual({ totalCount: 0, annotIds: [] });
    expect(getPage.mock.calls).toEqual([[1], [2]]);
    expect(getAnnotations.mock.calls).toEqual([[{ intent: 'display' }], [{ intent: 'display' }]]);
    expect(MockWorker.instances).toHaveLength(0);

    vi.stubGlobal('Worker', undefined);
    getAnnotations.mockResolvedValue([]);
    await scanNativeAnnotations(document, Uint8Array.of(1, 2, 3));
    expect(load).not.toHaveBeenCalled();
  });

  it('falls back to direct parsing and export when workers are unavailable or cannot be constructed', async () => {
    vi.stubGlobal('Worker', undefined);
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const rawBytes = await pdf.save();
    const annotated = await pdfInteropClient.export(rawBytes, [note]);
    expect(await pdfInteropClient.scan(annotated)).toEqual({ totalCount: 1, annotIds: [note.id] });
    expect(await pdfInteropClient.extract(annotated)).toEqual([
      expect.objectContaining({ nativeId: note.id, kind: note.kind, comment: note.comment }),
    ]);

    const unavailable = vi.fn(function () { throw new Error('Worker construction blocked'); });
    vi.stubGlobal('Worker', unavailable);
    const replaced = await pdfInteropClient.export(annotated, [], { replaceNativeAnnotIds: new Set([note.id]) });
    expect(await pdfInteropClient.scan(replaced)).toEqual({ totalCount: 0, annotIds: [] });
    expect(unavailable).toHaveBeenCalledTimes(2);
  });

  it('uses worker IDs and descriptors, reads quotes with PDF.js, and preserves the original buffer', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const rawBytes = Uint8Array.of(12, 34);
    const getAnnotations = vi.fn().mockResolvedValue([{ subtype: 'Highlight', id: 'pdfjs-id' }]);
    const getTextContent = vi.fn().mockResolvedValue({
      items: [{ str: 'Imported quote', transform: [1, 0, 0, 10, 10, 20], width: 50, height: 10 }],
    });
    const getViewport = vi.fn().mockReturnValue({ viewBox: [0, 0, 100, 100] });
    const document = {
      numPages: 1, getPage: vi.fn().mockResolvedValue({ getAnnotations, getTextContent, getViewport }),
    } as unknown as PDFDocumentProxy;

    const scan = scanNativeAnnotations(document, rawBytes);
    await vi.waitFor(() => expect(MockWorker.instances).toHaveLength(1));
    const [worker] = MockWorker.instances;
    expect(worker.url.pathname).toMatch(/\/pdfInteropWorker\.ts$/);
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'scan', rawBytes });
    worker.reply({ ok: true, result: { totalCount: 1, annotIds: ['canonical-id'] } });
    expect(await scan).toEqual({ totalCount: 1, annotIds: ['canonical-id'] });

    const extracted = extractNativeAnnotations(rawBytes, document, note.documentId);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'extract', rawBytes });
    worker.reply({ ok: true, result: [{
      nativeId: 'canonical-id', pageNumber: 1, kind: 'highlight', rect: [10, 20, 60, 30],
      visibleBox: { x: 0, y: 0, width: 100, height: 100 }, quadPoints: [], comment: 'Highlight',
    }] });
    expect(await extracted).toMatchObject({
      nativeIds: ['canonical-id'],
      records: [{ quote: 'Imported quote', sourcePdfAnnotId: 'canonical-id', comment: 'Highlight' }],
    });
    expect(getTextContent).toHaveBeenCalledTimes(1);

    const options = { replaceNativeAnnotIds: new Set(['canonical-id']) };
    const exported = pdfInteropClient.export(rawBytes, [note], options);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'export', rawBytes, annotations: [note], options });
    worker.reply({ ok: false, error: 'Input document is encrypted' });
    await expect(exported).rejects.toThrow('Input document is encrypted');
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(MockWorker.instances).toHaveLength(1);
    expect(rawBytes).toEqual(Uint8Array.of(12, 34));
  });

  it('terminates aborted and failed workers, preserves concurrent requests, and falls back to PDF.js IDs', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const rawBytes = Uint8Array.of(1);
    const controller = new AbortController();
    const scan = pdfInteropClient.scan(rawBytes, controller.signal);
    const extract = pdfInteropClient.extract(rawBytes);
    const [abortedWorker, activeWorker] = MockWorker.instances;
    controller.abort();
    await expect(scan).rejects.toMatchObject({ name: 'AbortError' });
    expect(abortedWorker.terminate).toHaveBeenCalledOnce();
    expect(abortedWorker.onmessage).toBeNull();
    expect(activeWorker.terminate).not.toHaveBeenCalled();
    activeWorker.reply({ ok: true, result: [] });
    expect(await extract).toEqual([]);

    const getAnnotations = vi.fn().mockResolvedValue([{ subtype: 'Text', id: 'pdfjs-id' }]);
    const document = { numPages: 1, getPage: vi.fn().mockResolvedValue({ getAnnotations }) } as unknown as PDFDocumentProxy;
    const fallback = scanNativeAnnotations(document, rawBytes);
    await vi.waitFor(() => expect(activeWorker.postMessage).toHaveBeenCalledTimes(2));
    activeWorker.onerror?.({ message: 'Worker failed to load', preventDefault: vi.fn() });
    expect(await fallback).toEqual({ totalCount: 1, annotIds: ['pdfjs-id'] });
    expect(activeWorker.terminate).toHaveBeenCalledOnce();
    expect(activeWorker.onerror).toBeNull();

    const retry = pdfInteropClient.scan(rawBytes);
    expect(MockWorker.instances).toHaveLength(3);
    const replacement = MockWorker.instances[2];
    replacement.onmessageerror?.();
    await expect(retry).rejects.toThrow('Could not read the PDF interop worker response');
    expect(replacement.terminate).toHaveBeenCalledOnce();
  });
});

describe('IndexedDB version 4 and translation cache maintenance', () => {
  it('adds v4 indexes to an existing v3 database and queries records without full-store reads', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.resetModules();
    const earlyBookmark: BookmarkRecord = {
      id: 'z-early', documentId: 'paper', pageNumber: 1, title: 'Early', createdAt: 1, updatedAt: 1,
    };
    const lateBookmark = { ...earlyBookmark, id: 'a-late', pageNumber: 3 };
    const word: VocabEntry = {
      id: 'first', word: 'Cache', normalized: 'cache', summaryZh: '缓存', createdAt: 2, updatedAt: 4,
    };
    const unrelated = { ...word, id: 'other-word', word: 'Router', normalized: 'router' };
    const legacy = await openDB(DB_NAME, 3, { upgrade(db) {
      db.createObjectStore('documents', { keyPath: 'id' }).createIndex('byLastOpened', 'lastOpenedAt');
      for (const store of ['documentBlobs', 'settings', 'translationCache', 'annotations', 'vocab', 'customDict', 'bookmarks']) {
        db.createObjectStore(store);
      }
    } });
    try {
      await Promise.all([
        legacy.put('annotations', note, note.id),
        legacy.put('annotations', { ...note, id: 'other-note', documentId: 'other' }, 'other-note'),
        legacy.put('annotations', { documentId: 'paper' }, 'invalid-note'),
        legacy.put('bookmarks', earlyBookmark, earlyBookmark.id),
        legacy.put('bookmarks', lateBookmark, lateBookmark.id),
        legacy.put('bookmarks', { ...earlyBookmark, id: 'other-bookmark', documentId: 'other' }, 'other-bookmark'),
        legacy.put('vocab', word, word.id),
        legacy.put('vocab', { ...word, id: 'duplicate', updatedAt: 3 }, 'duplicate'),
        legacy.put('vocab', unrelated, unrelated.id),
      ]);
    } finally {
      legacy.close();
    }

    const { annotationStorage, bookmarkStorage, vocabStorage, getDatabase: getMigratedDatabase } =
      await import('../src/core/storage/db');
    const db = await getMigratedDatabase();
    try {
      expect(db.version).toBe(DB_VERSION);
      expect(db.transaction('annotations').store.index('byDocumentId').keyPath).toBe('documentId');
      expect(db.transaction('bookmarks').store.index('byDocumentId').keyPath).toBe('documentId');
      expect(db.transaction('vocab').store.index('byNormalized').keyPath).toBe('normalized');
      const getAll = vi.spyOn(IDBObjectStore.prototype, 'getAll');
      expect(await annotationStorage.list('paper')).toEqual([note]);
      expect(await bookmarkStorage.list('paper')).toEqual([earlyBookmark, lateBookmark]);
      expect(await vocabStorage.get(word.id)).toEqual(word);

      const saved = await vocabStorage.save({
        ...word, id: 'new', word: ' “ＣＡＣＨＥ.” ', normalized: 'ignored', createdAt: 5, updatedAt: 6,
      });
      expect(saved).toMatchObject({ id: word.id, normalized: 'cache', createdAt: 2, updatedAt: 6 });
      expect(await vocabStorage.get('duplicate')).toBeUndefined();
      await vocabStorage.remove(word.id, 'router');
      expect(await vocabStorage.get(word.id)).toBeUndefined();
      expect(await vocabStorage.get(unrelated.id)).toEqual(unrelated);
      await vocabStorage.remove('missing', ' ROUTER ');
      expect(await vocabStorage.get(unrelated.id)).toBeUndefined();
      expect(getAll).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });

  it('expires stale or invalid timestamps and keeps the most recent entries within capacity', async () => {
    const now = 1000;
    const cached: TranslationResult = {
      query: 'test', cleanedText: 'test', isWord: true, timestamp: now, source: 'online-mt', summaryZh: '测试', meanings: [],
    };
    const db = await getDatabase();
    await Promise.all([
      translationStorage.writeCache('expires-now', { ...cached, timestamp: 900 }),
      translationStorage.writeCache('a-newest', cached),
      translationStorage.writeCache('b-newer', { ...cached, timestamp: 980 }),
      translationStorage.writeCache('z-oldest-live', { ...cached, timestamp: 901 }),
      translationStorage.writeCache('invalid', { ...cached, timestamp: NaN }),
    ]);
    const options = { maxEntries: 2, maxAgeMs: 100, now };
    expect(await translationStorage.pruneCache(options)).toBe(3);
    expect(await db.getAllKeys('translationCache')).toEqual(['a-newest', 'b-newer']);
    expect(await translationStorage.readCache('a-newest')).toEqual(cached);
    expect(await translationStorage.pruneCache(options)).toBe(0);
    expect(await translationStorage.pruneCache({ now, maxEntries: 0 })).toBe(2);
  });
});
