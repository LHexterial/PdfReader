import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { DictEntry, PdfDocumentMeta, ReaderPreferences, TranslationResult, TranslationSettings } from '../../types';
import type { StorageAdapter } from '../../platform/storage';

interface LexiDatabase extends DBSchema {
  documents: {
    key: string;
    value: PdfDocumentMeta;
    indexes: { byLastOpened: number };
  };
  documentBlobs: { key: string; value: Uint8Array<ArrayBuffer> };
  annotations: { key: string; value: unknown };
  vocab: { key: string; value: unknown };
  translationCache: { key: string; value: TranslationResult };
  customDict: { key: string; value: DictEntry };
  settings: { key: 'reader' | 'translation'; value: ReaderPreferences | TranslationSettings };
}

export const DB_NAME = 'lexipdf-db';
export const MAX_CACHED_PDF_SIZE = 40 * 1024 * 1024;
let connection: Promise<IDBPDatabase<LexiDatabase>> | undefined;

export function getDatabase() {
  connection ??= openDB<LexiDatabase>(DB_NAME, 2, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('documents', { keyPath: 'id' })
          .createIndex('byLastOpened', 'lastOpenedAt');
        db.createObjectStore('documentBlobs');
        db.createObjectStore('annotations');
        db.createObjectStore('vocab');
        db.createObjectStore('translationCache');
        db.createObjectStore('settings');
      }
      if (oldVersion < 2) db.createObjectStore('customDict');
    },
    blocking() {
      void connection?.then((db) => db.close());
      connection = undefined;
    },
    terminated() {
      connection = undefined;
    },
  }).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export const readerStorage: StorageAdapter = {
  async listDocuments() {
    const db = await getDatabase();
    return (await db.getAllFromIndex('documents', 'byLastOpened')).reverse();
  },

  async getDocument(id) {
    return (await getDatabase()).get('documents', id);
  },

  async getDocumentBytes(id) {
    const bytes = await (await getDatabase()).get('documentBlobs', id);
    return bytes ? Uint8Array.from(bytes) : undefined;
  },

  async saveDocument(meta, bytes) {
    const db = await getDatabase();
    const tx = db.transaction(['documents', 'documentBlobs'], 'readwrite');
    const blobs = tx.objectStore('documentBlobs');
    await Promise.all([
      tx.objectStore('documents').put(meta),
      bytes.byteLength <= MAX_CACHED_PDF_SIZE ? blobs.put(bytes, meta.id) : blobs.delete(meta.id),
      tx.done,
    ]);
  },

  async updateProgress(id, lastPage, scale) {
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    const meta = await tx.store.get(id);
    if (meta) await tx.store.put({ ...meta, lastPage, scale });
    await tx.done;
  },

  async removeDocument(id) {
    const db = await getDatabase();
    const tx = db.transaction(['documents', 'documentBlobs'], 'readwrite');
    await Promise.all([
      tx.objectStore('documents').delete(id),
      tx.objectStore('documentBlobs').delete(id),
      tx.done,
    ]);
  },

  async readPreferences() {
    return await (await getDatabase()).get('settings', 'reader') as ReaderPreferences | undefined;
  },

  async writePreferences(preferences) {
    await (await getDatabase()).put('settings', preferences, 'reader');
  },
};

export const translationStorage = {
  async readSettings() {
    return await (await getDatabase()).get('settings', 'translation') as TranslationSettings | undefined;
  },
  async writeSettings(settings: TranslationSettings) {
    await (await getDatabase()).put('settings', settings, 'translation');
  },
  async readCache(key: string) {
    return (await getDatabase()).get('translationCache', key);
  },
  async writeCache(key: string, result: TranslationResult) {
    await (await getDatabase()).put('translationCache', result, key);
  },
  async clearCache() {
    await (await getDatabase()).clear('translationCache');
  },
};
