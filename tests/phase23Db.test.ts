import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it, vi } from 'vitest';
import {
  DB_NAME, DB_VERSION, getDatabase, MAX_CACHED_PDF_SIZE, onCacheSkipped, onKeptEvicted, readerStorage,
} from '../src/core/storage/db';
import { textIndexStorage } from '../src/core/storage/textIndexStorage';
import type { TextIndexRecord } from '../src/types';

const meta = (id: string) => ({ id, name: id, lastOpenedAt: Number(id), size: 1, lastPage: 1, numPages: 1 });
const record = (documentId: string, texts = new Blob(['a'])): TextIndexRecord => ({
  documentId, texts, algorithm: 1, pages: 1, pdfHash: documentId, builtAt: 1,
  postings: new Uint8Array(1), vocabulary: ['ab'], pageLengths: new Uint16Array([1]),
});

it('upgrades all eight populated v4 stores and retains their indexes', async () => {
  const old = await openDB(DB_NAME, 4, {
    upgrade(db) {
      db.createObjectStore('documents', { keyPath: 'id' }).createIndex('byLastOpened', 'lastOpenedAt');
      db.createObjectStore('annotations').createIndex('byDocumentId', 'documentId');
      db.createObjectStore('bookmarks').createIndex('byDocumentId', 'documentId');
      db.createObjectStore('vocab').createIndex('byNormalized', 'normalized');
      for (const name of ['settings', 'translationCache', 'customDict', 'documentBlobs']) db.createObjectStore(name);
    },
  });
  const names = Array.from(old.objectStoreNames);
  await old.put('documents', meta('0'));
  for (const name of names.slice().filter(name => name !== 'documents')) {
    await old.put(name, name === 'documentBlobs' ? new Uint8Array([1]) : { documentId: '0', normalized: name }, '0');
  }
  const rows = await Promise.all(names.map(name => old.getAll(name)));
  old.close();
  const db = await getDatabase();
  expect(db.version).toBe(DB_VERSION);
  expect(db.transaction('textIndex').store.keyPath).toBe('documentId');
  expect(await Promise.all(names.map(name => db.getAll(name as 'documents')))).toEqual(rows);
  expect(await db.getFromIndex('documents', 'byLastOpened', 0)).toEqual(meta('0'));
  expect(await db.countFromIndex('annotations', 'byDocumentId', '0')).toBe(1);
  expect(await db.countFromIndex('bookmarks', 'byDocumentId', '0')).toBe(1);
  expect(await db.countFromIndex('vocab', 'byNormalized', 'vocab')).toBe(1);
  await readerStorage.removeDocument('0');
});

it('counts UTF-16 bytes and partial ids, caps replacements and serializes concurrent writes', async () => {
  const cap = 2 * 1024 * 1024;
  const blob = new Blob([new Uint8Array(cap - 5)]);
  const full = record('0', blob);
  await textIndexStorage.put({ ...full, partial: { indexedPages: 1 } });
  expect(await textIndexStorage.sizes()).toEqual({ count: 1, bytes: cap, partial: ['0'] });
  await expect(textIndexStorage.put({ ...full, vocabulary: ['abc'] })).rejects.toThrow(new RangeError('text-index-cap'));
  expect(await textIndexStorage.ids()).toEqual(['0']);
  const db = await getDatabase();
  for (let i = 1; i < 31; i++) await db.put('textIndex', record(String(i), blob));
  const writes = await Promise.allSettled([textIndexStorage.put(record('31', blob)), textIndexStorage.put(record('32', blob))]);
  expect(writes.map(w => w.status)).toEqual(['fulfilled', 'rejected']);
  expect(writes[1]).toMatchObject({ reason: new RangeError('text-index-cap') });
  await textIndexStorage.put(full);
  expect(await textIndexStorage.sizes()).toEqual({ count: 32, bytes: cap * 32, partial: [] });
  await textIndexStorage.delete('0');
  expect(await textIndexStorage.get('0')).toBeUndefined();
  await textIndexStorage.clear();
  expect(await textIndexStorage.ids()).toEqual([]);
});

it('evicts unkept first and reports only committed kept evictions, isolating listeners', async () => {
  const listener = vi.fn();
  const offBad = onKeptEvicted(() => { throw Error(); });
  const off = onKeptEvicted(listener);
  for (const id of ['1', '2', '3', '4', '5']) {
    await readerStorage.saveDocument({ ...meta(id), keepCached: id !== '3' }, new Uint8Array(1), { maxTotalBytes: 3 });
    await textIndexStorage.put(record(id));
    if (id === '4') {
      expect(await textIndexStorage.ids()).toEqual(['1', '2', '4']);
      expect(listener).not.toHaveBeenCalled();
    }
  }
  offBad();
  off();
  expect(listener.mock.calls).toEqual([[['1']]]);
  expect(await readerStorage.listCachedDocumentIds()).toEqual(['2', '4', '5']);
  expect(await textIndexStorage.ids()).toEqual(['2', '4', '5']);
  await readerStorage.removeDocument('2');
  await readerStorage.saveDocument(meta('4'), new Uint8Array(MAX_CACHED_PDF_SIZE + 1));
  expect(await textIndexStorage.ids()).toEqual(['5']);
  expect(await readerStorage.listCachedDocumentIds()).toEqual(['5']);
});

it('sets addedAt once and preserves omitted library fields on re-save', async () => {
  const fields = { pinned: false, pinnedAt: 1, collections: ['c_1234567890'], collectionsUpdatedAt: 2, keepCached: true, finishedAt: 0 };
  const start = Date.now();
  await readerStorage.saveDocument({ ...meta('6'), ...fields }, new Uint8Array(1));
  const addedAt = (await readerStorage.getDocument('6'))?.addedAt;
  expect(addedAt).toBeGreaterThanOrEqual(start);
  await readerStorage.saveDocument({ ...meta('6'), addedAt: 3 }, new Uint8Array(1));
  expect(await readerStorage.getDocument('6')).toMatchObject({ ...fields, addedAt });
});

it('keeps a full kept cache intact on an unkept save and rolls back a failed kept replacement', async () => {
  const db = await getDatabase();
  await db.clear('documentBlobs');
  await textIndexStorage.clear();
  const kept = { ...meta('7'), keepCached: true };
  await readerStorage.saveDocument(kept, new Uint8Array(1));
  await textIndexStorage.put(record('7'));
  const listener = vi.fn();
  const off = onKeptEvicted(listener);
  const put = IDBObjectStore.prototype.put;
  const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
    if (this.name === 'documentBlobs' && key === '9') throw new DOMException('Full', 'QuotaExceededError');
    return put.call(this, value, key);
  });
  try {
    await readerStorage.saveDocument(meta('8'), new Uint8Array(1), { maxTotalBytes: 1 });
    await readerStorage.saveDocument({ ...meta('9'), keepCached: true }, new Uint8Array(1), { maxTotalBytes: 1 });
    expect(await readerStorage.listCachedDocumentIds()).toEqual(['7']);
    expect(await textIndexStorage.ids()).toEqual(['7']);
    expect(listener).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
    off();
  }
});

it('reports skipped ids only after the metadata transaction commits', async () => {
  const db = await getDatabase();
  await db.clear('documentBlobs');
  await readerStorage.saveDocument({ ...meta('10'), keepCached: true }, new Uint8Array(1));
  const listener = vi.fn();
  await readerStorage.saveDocument(meta('13'), new Uint8Array(1), { maxTotalBytes: 1 });
  const off = onCacheSkipped(listener);
  expect(listener).toHaveBeenCalledWith(expect.arrayContaining(['13']));
  listener.mockClear();
  const put = IDBObjectStore.prototype.put;
  const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
    if (this.name === 'documents' && value.id === '11') throw new Error('abort');
    return put.call(this, value, key);
  });
  try {
    const save = (id: string) => readerStorage.saveDocument(meta(id), new Uint8Array(1), { maxTotalBytes: 1 });
    await expect(save('11')).rejects.toThrow('abort');
    expect(listener).not.toHaveBeenCalled();
    await save('12');
    expect(listener).toHaveBeenCalledExactlyOnceWith(['12']);
    expect(await readerStorage.listCachedDocumentIds()).toEqual(['10']);
  } finally {
    spy.mockRestore();
    off();
  }
});

it('evicts no unkept file for an incoming PDF that cannot fit beside the kept ones', async () => {
  const db = await getDatabase();
  await db.clear('documentBlobs');
  const listener = vi.fn();
  const off = onCacheSkipped(listener);
  try {
    await readerStorage.saveDocument({ ...meta('20'), keepCached: true }, new Uint8Array(2));
    await readerStorage.saveDocument(meta('21'), new Uint8Array(1));
    await readerStorage.saveDocument(meta('22'), new Uint8Array(2), { maxTotalBytes: 3 });
    expect((await readerStorage.listCachedDocumentIds()).sort()).toEqual(['20', '21']);
    expect(listener).toHaveBeenLastCalledWith(['22']);
    await readerStorage.saveDocument(meta('23'), new Uint8Array(1), { maxTotalBytes: 3 });
    expect((await readerStorage.listCachedDocumentIds()).sort()).toEqual(['20', '23']);
  } finally {
    off();
  }
});
