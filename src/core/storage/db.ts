import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type {
  AnnotationRecord, DictEntry, NormalizedRect, PdfDocumentMeta, ReaderPreferences, TranslationResult, TranslationSettings, VocabEntry,
} from '../../types';
import type { StorageAdapter } from '../../platform/storage';
import { annotationColors, annotationLabels } from '../pdf/annotationStyles';
import { normalizeVocabWord } from '../text/normalizeVocabWord';

interface LexiDatabase extends DBSchema {
  documents: {
    key: string;
    value: PdfDocumentMeta;
    indexes: { byLastOpened: number };
  };
  documentBlobs: { key: string; value: Uint8Array<ArrayBuffer> };
  annotations: { key: string; value: AnnotationRecord };
  vocab: { key: string; value: VocabEntry };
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

  async listCachedDocumentIds() {
    return (await getDatabase()).getAllKeys('documentBlobs');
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

// The reserved v1/v2 stores had no record schema. Preserve any earlier values
// that Phase 3 cannot display, including when a document is removed from recents.
function validRects(rects: NormalizedRect[]) {
  return Array.isArray(rects) && rects.every((rect) => rect
    && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite));
}

function isAnnotation(record: AnnotationRecord | undefined): record is AnnotationRecord {
  return Boolean(record && typeof record.id === 'string' && typeof record.documentId === 'string'
    && Number.isInteger(record.pageNumber) && record.pageNumber > 0
    && Object.hasOwn(annotationLabels, record.kind) && Object.hasOwn(annotationColors, record.color)
    && validRects(record.rects) && typeof record.quote === 'string' && typeof record.comment === 'string'
    && Number.isFinite(record.createdAt) && Number.isFinite(record.updatedAt));
}

function isVocabEntry(entry: VocabEntry | undefined): entry is VocabEntry {
  return Boolean(entry && typeof entry.id === 'string' && typeof entry.word === 'string'
    && typeof entry.normalized === 'string' && entry.normalized && typeof entry.summaryZh === 'string'
    && (entry.rects === undefined || validRects(entry.rects))
    && (entry.pageNumber === undefined || (Number.isInteger(entry.pageNumber) && entry.pageNumber > 0))
    && Number.isFinite(entry.createdAt) && Number.isFinite(entry.updatedAt)
    && [entry.lemma, entry.phonetic, entry.audioUrl, entry.contextualNote, entry.contextSentence,
      entry.documentId, entry.documentName].every((field) => field === undefined || typeof field === 'string'));
}

export const annotationStorage = {
  async list(documentId: string) {
    const records = await (await getDatabase()).getAll('annotations');
    return records.filter((record) => isAnnotation(record) && record.documentId === documentId);
  },
  async get(id: string) {
    const record = await (await getDatabase()).get('annotations', id);
    return isAnnotation(record) ? record : undefined;
  },
  async save(record: AnnotationRecord) {
    await (await getDatabase()).put('annotations', record, record.id);
  },
  async update(id: string, patch: Partial<Pick<AnnotationRecord, 'comment' | 'color'>>) {
    const tx = (await getDatabase()).transaction('annotations', 'readwrite');
    const record = await tx.store.get(id);
    const updated = isAnnotation(record) ? { ...record, ...patch, updatedAt: Date.now() } : undefined;
    if (updated) await Promise.all([tx.store.put(updated, id), tx.done]);
    else await tx.done;
    return updated;
  },
  async remove(id: string) {
    await (await getDatabase()).delete('annotations', id);
  },
};

export const vocabStorage = {
  async list() {
    const records = await (await getDatabase()).getAll('vocab');
    const unique = new Map<string, VocabEntry>();
    for (const entry of records.filter(isVocabEntry)) {
      const normalized = normalizeVocabWord(entry.word);
      if (!normalized) continue;
      const previous = unique.get(normalized);
      if (!previous || previous.updatedAt < entry.updatedAt) unique.set(normalized, { ...entry, normalized });
    }
    return Array.from(unique.values());
  },
  async get(id: string) {
    const entry = await (await getDatabase()).get('vocab', id);
    return isVocabEntry(entry) ? entry : undefined;
  },
  async save(entry: VocabEntry) {
    const normalized = normalizeVocabWord(entry.word);
    if (!normalized) throw new Error('Enter a word to save.');
    const tx = (await getDatabase()).transaction('vocab', 'readwrite');
    // No index was reserved. A single write transaction makes normalization and
    // deduplication atomic, even when two tabs bookmark the same word.
    const records = (await tx.store.getAll()).filter(isVocabEntry);
    const matches = records.filter((record) => normalizeVocabWord(record.word) === normalized);
    const existing = matches.find((record) => record.id === entry.id)
      ?? matches.reduce<VocabEntry | undefined>((latest, record) =>
        !latest || record.updatedAt > latest.updatedAt ? record : latest, undefined);
    const updated = { ...existing, ...entry, normalized, id: existing?.id ?? entry.id,
      createdAt: existing?.createdAt ?? entry.createdAt };
    await Promise.all([
      ...matches.filter((record) => record.id !== updated.id).map((record) => tx.store.delete(record.id)),
      tx.store.put(updated, updated.id),
      tx.done,
    ]);
    return updated;
  },
  async remove(id: string) {
    const tx = (await getDatabase()).transaction('vocab', 'readwrite');
    const records = (await tx.store.getAll()).filter(isVocabEntry);
    const entry = records.find((record) => record.id === id);
    if (entry) {
      const normalized = normalizeVocabWord(entry.word);
      await Promise.all([
        ...records.filter((record) => normalizeVocabWord(record.word) === normalized)
          .map((record) => tx.store.delete(record.id)),
        tx.done,
      ]);
    } else await tx.done;
  },
};
