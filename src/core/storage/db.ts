import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { PdfDocumentMeta, ReaderPreferences } from '../../types';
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
  translationCache: { key: string; value: unknown };
  settings: { key: 'reader'; value: ReaderPreferences };
}

export const DB_NAME = 'lexipdf-db';
export const MAX_CACHED_PDF_SIZE = 40 * 1024 * 1024;
let connection: Promise<IDBPDatabase<LexiDatabase>> | undefined;

export function getDatabase() {
  connection ??= openDB<LexiDatabase>(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore('documents', { keyPath: 'id' })
        .createIndex('byLastOpened', 'lastOpenedAt');
      db.createObjectStore('documentBlobs');
      db.createObjectStore('annotations');
      db.createObjectStore('vocab');
      db.createObjectStore('translationCache');
      db.createObjectStore('settings');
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
    return (await getDatabase()).get('settings', 'reader');
  },

  async writePreferences(preferences) {
    await (await getDatabase()).put('settings', preferences, 'reader');
  },
};
