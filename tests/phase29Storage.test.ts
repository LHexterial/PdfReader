import 'fake-indexeddb/auto';
import { openDB, type StoreNames } from 'idb';
import { expect, it } from 'vitest';
import { DB_NAME, getDatabase, libraryPreferences, readerStorage, type LexiDatabase } from '../src/core/storage/db';
import { paperLinksStorage } from '../src/core/storage/paperLinksStorage';
import { LINKS_ALGORITHM, type PaperLinksRecord } from '../src/core/phase29Contracts';
import { buildCards } from '../src/core/library/libraryModel';
import type { AnnotationRecord } from '../src/types';

const doc = (id: string) => ({ id, name: id, lastPage: 1, numPages: 2, size: 1, lastOpenedAt: 1 });
const links = (documentId: string): PaperLinksRecord => ({
  documentId, algorithm: LINKS_ALGORITHM, identity: { source: 'detected', title: '河流' }, builtAt: 1, refs: [],
});

it('preserves all nine populated v5 stores and their indexes when adding paperLinks', async () => {
  const old = await openDB(DB_NAME, 5, { upgrade(db) {
    db.createObjectStore('documents', { keyPath: 'id' }).createIndex('byLastOpened', 'lastOpenedAt');
    db.createObjectStore('textIndex', { keyPath: 'documentId' });
    db.createObjectStore('annotations').createIndex('byDocumentId', 'documentId');
    db.createObjectStore('bookmarks').createIndex('byDocumentId', 'documentId');
    db.createObjectStore('vocab').createIndex('byNormalized', 'normalized');
    for (const name of ['settings', 'translationCache', 'customDict', 'documentBlobs']) db.createObjectStore(name);
  } });
  const names = Array.from(old.objectStoreNames);
  for (const name of names) {
    if (name === 'documents') await old.put(name, doc('legacy'));
    else if (name === 'textIndex') await old.put(name, { documentId: 'legacy', texts: new Blob(['text']) });
    else await old.put(name, name === 'documentBlobs' ? Uint8Array.of(1) : { documentId: 'legacy', normalized: name }, 'legacy');
  }
  const rows = await Promise.all(names.map(name => old.getAll(name)));
  old.close();
  const db = await getDatabase();
  expect(db.version).toBe(6);
  expect(db.transaction('paperLinks').store.keyPath).toBe('documentId');
  expect(await Promise.all(names.map(name => db.getAll(name as StoreNames<LexiDatabase>)))).toEqual(rows);
  expect(await db.getFromIndex('documents', 'byLastOpened', 1)).toEqual(doc('legacy'));
  for (const name of ['annotations', 'bookmarks'] as const) {
    expect(await db.countFromIndex(name, 'byDocumentId', 'legacy')).toBe(1);
  }
  expect(await db.countFromIndex('vocab', 'byNormalized', 'vocab')).toBe(1);
});

it('keeps the largest prefix fitting both the UTF-8 and entry caps without modifying input', async () => {
  await readerStorage.saveDocument(doc('large'), Uint8Array.of(1));
  const record = links('large');
  record.refs = Array.from({ length: 450 }, (_, i) => ({ page: i + 1, top: 0, norm: '文"'.repeat(100) }));
  await paperLinksStorage.put(record);
  const saved = (await paperLinksStorage.get('large'))!;
  const length = saved.refs.length;
  expect(length).toBeGreaterThan(0);
  expect(saved.refs).toEqual(record.refs.slice(0, length));
  expect(Buffer.byteLength(JSON.stringify(saved))).toBeLessThanOrEqual(48 * 1024);
  expect(Buffer.byteLength(JSON.stringify({ ...record, refs: record.refs.slice(0, length + 1) }))).toBeGreaterThan(48 * 1024);
  expect(record.refs).toHaveLength(450);
  for (const ref of record.refs) ref.norm = 'a';
  await paperLinksStorage.put(record);
  expect((await paperLinksStorage.get('large'))?.refs).toHaveLength(400);
  record.identity.title = '文'.repeat(20000);
  await expect(paperLinksStorage.put(record)).rejects.toThrow('paper-links-cap');
  await paperLinksStorage.delete('large');
  expect(await paperLinksStorage.get('large')).toBeUndefined();
});

it('keeps links through blob eviction but removes them with the document even if a worker finishes late', async () => {
  await readerStorage.saveDocument(doc('source'), Uint8Array.of(1));
  await paperLinksStorage.put(links('source'));
  await readerStorage.saveDocument(doc('new'), Uint8Array.of(2), { maxTotalBytes: 1 });
  expect(await readerStorage.getDocumentBytes('source')).toBeUndefined();
  expect(await paperLinksStorage.list()).toContainEqual(links('source'));
  await readerStorage.removeDocument('source');
  expect(await paperLinksStorage.get('source')).toBeUndefined();
  await paperLinksStorage.put(links('source'));
  expect(await paperLinksStorage.get('source')).toBeUndefined();
});

it('keeps the old view and sort when the shelf switch is absent or malformed', () => {
  const prefs = { sort: 'added', view: 'grid' };
  for (const shelf of [true, false, undefined, 'yes']) {
    expect(libraryPreferences({ ...prefs, shelf }, false).library)
      .toStrictEqual(typeof shelf === 'boolean' ? { ...prefs, shelf } : prefs);
  }
});

it('tallies only highlight colours on each card, even when the PDF is uncached', () => {
  const note: AnnotationRecord = { id: 'a', documentId: 'a', kind: 'highlight', color: 'mint',
    pageNumber: 1, rects: [], quote: '', comment: '', createdAt: 1, updatedAt: 1 };
  const cards = buildCards({ documents: [doc('a'), doc('b')], sessions: [], cachedIds: [], collections: [], vocab: [],
    annotations: [note, { ...note, id: 'b' }, { ...note, id: 'c', color: 'rose' }, { ...note, id: 'd', kind: 'note' }] });
  expect(cards[0]).toMatchObject({ notes: 4, colors: { mint: 2, rose: 1 } });
  expect(cards[1].colors).toEqual({});
});
