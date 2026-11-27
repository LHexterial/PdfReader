import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type {
  AnnotationRecord, BookmarkRecord, DictEntry, NormalizedRect, PdfDocumentMeta,
  ReaderPreferences, TranslationResult, TranslationSettings, VocabEntry,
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
  bookmarks: { key: string; value: BookmarkRecord };
  translationCache: { key: string; value: TranslationResult };
  customDict: { key: string; value: DictEntry };
  settings: { key: 'reader' | 'translation'; value: ReaderPreferences | TranslationSettings };
}

export const DB_NAME = 'lexipdf-db';
export const DB_VERSION = 3;
export const MAX_CACHED_PDF_SIZE = 40 * 1024 * 1024;
let connection: Promise<IDBPDatabase<LexiDatabase>> | undefined;

export function getDatabase() {
  connection ??= openDB<LexiDatabase>(DB_NAME, DB_VERSION, {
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
      if (oldVersion < 3) db.createObjectStore('bookmarks');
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

function validRects(rects: NormalizedRect[]) {
  return Array.isArray(rects) && rects.every((rect) => rect
    && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite));
}

export function isAnnotationRecord(record: AnnotationRecord | undefined): record is AnnotationRecord {
  return Boolean(record && typeof record.id === 'string' && typeof record.documentId === 'string'
    && Number.isInteger(record.pageNumber) && record.pageNumber > 0
    && Object.hasOwn(annotationLabels, record.kind) && Object.hasOwn(annotationColors, record.color)
    && validRects(record.rects) && typeof record.quote === 'string' && typeof record.comment === 'string'
    && (record.sourcePdfAnnotId === undefined || typeof record.sourcePdfAnnotId === 'string')
    && Number.isFinite(record.createdAt) && Number.isFinite(record.updatedAt));
}

export function isVocabEntryRecord(entry: VocabEntry | undefined): entry is VocabEntry {
  return Boolean(entry && typeof entry.id === 'string' && typeof entry.word === 'string'
    && typeof entry.normalized === 'string' && entry.normalized && typeof entry.summaryZh === 'string'
    && (entry.rects === undefined || validRects(entry.rects))
    && (entry.pageNumber === undefined || (Number.isInteger(entry.pageNumber) && entry.pageNumber > 0))
    && Number.isFinite(entry.createdAt) && Number.isFinite(entry.updatedAt)
    && [entry.lemma, entry.phonetic, entry.audioUrl, entry.contextualNote, entry.contextSentence,
      entry.documentId, entry.documentName].every((field) => field === undefined || typeof field === 'string'));
}

export function isBookmarkRecord(record: BookmarkRecord | undefined): record is BookmarkRecord {
  return Boolean(record && typeof record.id === 'string' && typeof record.documentId === 'string'
    && Number.isInteger(record.pageNumber) && record.pageNumber > 0
    && typeof record.title === 'string'
    && Number.isFinite(record.createdAt) && Number.isFinite(record.updatedAt));
}

export function isDocumentMeta(meta: PdfDocumentMeta | undefined): meta is PdfDocumentMeta {
  return Boolean(meta && typeof meta.id === 'string' && meta.id
    && typeof meta.name === 'string' && meta.name
    && Number.isFinite(meta.size) && meta.size >= 0
    && Number.isInteger(meta.numPages) && meta.numPages > 0
    && Number.isInteger(meta.lastPage) && meta.lastPage > 0
    && Number.isFinite(meta.lastOpenedAt)
    && (meta.scale === undefined || (Number.isFinite(meta.scale) && meta.scale > 0))
    && (meta.importedPdfAnnotIds === undefined
      || (Array.isArray(meta.importedPdfAnnotIds) && meta.importedPdfAnnotIds.every((id) => typeof id === 'string')))
    && (meta.pdfAnnotationsSuppressed === undefined || typeof meta.pdfAnnotationsSuppressed === 'boolean'));
}

function mergeImportedIds(a?: readonly string[], b?: readonly string[]) {
  if (!a?.length && !b?.length) return undefined;
  return Array.from(new Set([...(a ?? []), ...(b ?? [])]));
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

  async updateDocumentMeta(id, patch) {
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    const existing = await tx.store.get(id);
    if (!existing) {
      await tx.done;
      return undefined;
    }
    const updated: PdfDocumentMeta = {
      ...existing,
      ...patch,
      importedPdfAnnotIds: patch.importedPdfAnnotIds !== undefined
        ? mergeImportedIds(existing.importedPdfAnnotIds, patch.importedPdfAnnotIds)
        : existing.importedPdfAnnotIds,
    };
    await Promise.all([tx.store.put(updated), tx.done]);
    return updated;
  },

  async mergeDocuments(metas) {
    const valid = metas.filter(isDocumentMeta);
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    let count = 0;
    for (const incoming of valid) {
      const existing = await tx.store.get(incoming.id);
      if (!existing) {
        await tx.store.put(incoming);
        count++;
        continue;
      }
      const newer = incoming.lastOpenedAt >= existing.lastOpenedAt ? incoming : existing;
      const merged: PdfDocumentMeta = {
        ...existing,
        ...newer,
        importedPdfAnnotIds: mergeImportedIds(existing.importedPdfAnnotIds, incoming.importedPdfAnnotIds),
        pdfAnnotationsSuppressed: Boolean(existing.pdfAnnotationsSuppressed || incoming.pdfAnnotationsSuppressed) || undefined,
      };
      await tx.store.put(merged);
      count++;
    }
    await tx.done;
    return count;
  },

  async replaceDocuments(metas) {
    const valid = metas.filter(isDocumentMeta);
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    await tx.store.clear();
    for (const meta of valid) await tx.store.put(meta);
    await tx.done;
    return valid.length;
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

export const annotationStorage = {
  async list(documentId: string) {
    const records = await (await getDatabase()).getAll('annotations');
    return records.filter((record) => isAnnotationRecord(record) && record.documentId === documentId);
  },
  async listAll() {
    const records = await (await getDatabase()).getAll('annotations');
    return records.filter(isAnnotationRecord);
  },
  async get(id: string) {
    const record = await (await getDatabase()).get('annotations', id);
    return isAnnotationRecord(record) ? record : undefined;
  },
  async save(record: AnnotationRecord) {
    await (await getDatabase()).put('annotations', record, record.id);
  },
  async saveMany(records: readonly AnnotationRecord[]) {
    const valid = records.filter(isAnnotationRecord);
    const tx = (await getDatabase()).transaction('annotations', 'readwrite');
    await Promise.all([...valid.map((record) => tx.store.put(record, record.id)), tx.done]);
  },
  async mergeMany(records: readonly AnnotationRecord[]) {
    const valid = records.filter(isAnnotationRecord);
    const tx = (await getDatabase()).transaction('annotations', 'readwrite');
    let count = 0;
    for (const incoming of valid) {
      const existing = await tx.store.get(incoming.id);
      if (!isAnnotationRecord(existing) || incoming.updatedAt >= existing.updatedAt) {
        await tx.store.put(incoming, incoming.id);
        count++;
      }
    }
    await tx.done;
    return count;
  },
  async replaceAll(records: readonly AnnotationRecord[]) {
    const valid = records.filter(isAnnotationRecord);
    const tx = (await getDatabase()).transaction('annotations', 'readwrite');
    await tx.store.clear();
    for (const record of valid) await tx.store.put(record, record.id);
    await tx.done;
    return valid.length;
  },
  async update(id: string, patch: Partial<Pick<AnnotationRecord, 'comment' | 'color'>>
    | ((record: AnnotationRecord) => Partial<Pick<AnnotationRecord, 'comment' | 'color'>> | undefined)) {
    const tx = (await getDatabase()).transaction('annotations', 'readwrite');
    const record = await tx.store.get(id);
    const change = isAnnotationRecord(record) ? (typeof patch === 'function' ? patch(record) : patch) : undefined;
    const updated = record && change ? { ...record, ...change, updatedAt: Date.now() } : undefined;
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
    for (const entry of records.filter(isVocabEntryRecord)) {
      const normalized = normalizeVocabWord(entry.word);
      if (!normalized) continue;
      const previous = unique.get(normalized);
      if (!previous || previous.updatedAt < entry.updatedAt) unique.set(normalized, { ...entry, normalized });
    }
    return Array.from(unique.values());
  },
  async get(id: string) {
    const entry = await (await getDatabase()).get('vocab', id);
    return isVocabEntryRecord(entry) ? entry : undefined;
  },
  async save(entry: VocabEntry) {
    const normalized = normalizeVocabWord(entry.word);
    if (!normalized) throw new Error('Enter a word to save.');
    const tx = (await getDatabase()).transaction('vocab', 'readwrite');
    const records = (await tx.store.getAll()).filter(isVocabEntryRecord);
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
  async mergeMany(entries: readonly VocabEntry[]) {
    const valid = entries.filter(isVocabEntryRecord);
    const tx = (await getDatabase()).transaction('vocab', 'readwrite');
    const existingAll = (await tx.store.getAll()).filter(isVocabEntryRecord);
    const byNorm = new Map<string, VocabEntry>();
    for (const record of existingAll) {
      const norm = normalizeVocabWord(record.word);
      if (!norm) continue;
      const prev = byNorm.get(norm);
      if (!prev || record.updatedAt > prev.updatedAt) byNorm.set(norm, { ...record, normalized: norm });
    }
    let count = 0;
    for (const incoming of valid) {
      const norm = normalizeVocabWord(incoming.word);
      if (!norm) continue;
      const current = byNorm.get(norm);
      if (!current || incoming.updatedAt >= current.updatedAt) {
        const merged: VocabEntry = {
          ...incoming,
          normalized: norm,
          id: current?.id ?? incoming.id,
          createdAt: current ? Math.min(current.createdAt, incoming.createdAt) : incoming.createdAt,
        };
        byNorm.set(norm, merged);
        await tx.store.put(merged, merged.id);
        count++;
      }
    }
    await tx.done;
    return count;
  },
  async replaceAll(entries: readonly VocabEntry[]) {
    const valid = entries.filter(isVocabEntryRecord);
    const unique = new Map<string, VocabEntry>();
    for (const entry of valid) {
      const norm = normalizeVocabWord(entry.word);
      if (!norm) continue;
      const prev = unique.get(norm);
      if (!prev || entry.updatedAt >= prev.updatedAt) unique.set(norm, { ...entry, normalized: norm });
    }
    const tx = (await getDatabase()).transaction('vocab', 'readwrite');
    await tx.store.clear();
    for (const entry of unique.values()) await tx.store.put(entry, entry.id);
    await tx.done;
    return unique.size;
  },
  async remove(id: string) {
    const tx = (await getDatabase()).transaction('vocab', 'readwrite');
    const records = (await tx.store.getAll()).filter(isVocabEntryRecord);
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

export const bookmarkStorage = {
  async list(documentId: string) {
    const records = await (await getDatabase()).getAll('bookmarks');
    return records.filter((record) => isBookmarkRecord(record) && record.documentId === documentId)
      .sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);
  },
  async listAll() {
    const records = await (await getDatabase()).getAll('bookmarks');
    return records.filter(isBookmarkRecord);
  },
  async save(record: BookmarkRecord) {
    await (await getDatabase()).put('bookmarks', record, record.id);
  },
  async updateTitle(id: string, title: string) {
    const tx = (await getDatabase()).transaction('bookmarks', 'readwrite');
    const record = await tx.store.get(id);
    const updated = isBookmarkRecord(record) ? { ...record, title: title.trim() || record.title, updatedAt: Date.now() } : undefined;
    if (updated) await Promise.all([tx.store.put(updated, id), tx.done]);
    else await tx.done;
    return updated;
  },
  async remove(id: string) {
    await (await getDatabase()).delete('bookmarks', id);
  },
  async mergeMany(records: readonly BookmarkRecord[]) {
    const valid = records.filter(isBookmarkRecord);
    const tx = (await getDatabase()).transaction('bookmarks', 'readwrite');
    let count = 0;
    for (const incoming of valid) {
      const existing = await tx.store.get(incoming.id);
      if (!isBookmarkRecord(existing) || incoming.updatedAt >= existing.updatedAt) {
        await tx.store.put(incoming, incoming.id);
        count++;
      }
    }
    await tx.done;
    return count;
  },
  async replaceAll(records: readonly BookmarkRecord[]) {
    const valid = records.filter(isBookmarkRecord);
    const tx = (await getDatabase()).transaction('bookmarks', 'readwrite');
    await tx.store.clear();
    for (const record of valid) await tx.store.put(record, record.id);
    await tx.done;
    return valid.length;
  },
};
