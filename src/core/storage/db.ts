import { forgetGeometry } from '../pdf/geometryCache';
import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase, IDBPTransaction } from 'idb';
import type {
  AnnotationRecord, BookmarkRecord, DictEntry, InferredOutline, NormalizedRect, OutlineItem, PdfDocumentMeta,
  ReaderPreferences, ReadingGoal, ReadingSession, SyncSettings, SyncTombstones, TranslationResult, TranslationSettings,
  KnownWordRecord, VocabEntry, TextIndexRecord, LibraryCollection, LibrarySort,
} from '../../types';
import type { StorageAdapter } from '../../platform/storage';
import type { DeskLayoutsSync, PaperLinksRecord } from '../phase29Contracts';
import type { ColorMeaningsRecord, LookupRecord } from '../phase28Contracts';
import { sanitizeToolbarPreferences } from '../../components/annotations/toolbarRegistry';
import { annotationColors, annotationLabels } from '../pdf/annotationStyles';
import { normalizeVocabWord } from '../text/normalizeVocabWord';
import { learningPreferences } from '../vocab/vocabularyPreferences';
import { primaryContext } from '../vocab/contextsRead';
import { pruneTombstones } from './tombstones';
import { anchorsClose, isReadingAnchor } from '../reading/anchor';
import { isReadingPace } from '../reading/pace';
import { mergeSessions, sanitizeGoal, sanitizeSessions } from '../reading/session';
import type { ReadingPace } from '../reading/pace';
import { sanitizeExposureMap } from '../vocab/glossExposure';
import type { GlossExposureMap } from '../vocab/glossExposure';
import { type DocumentMetaPatch, isBufferBarMode, sanitizeAmbience } from '../../store/readerState';

export interface LocalSyncSettings extends SyncSettings {
  workspaceSettingsUpdatedAt?: number;
}

export interface LexiDatabase extends DBSchema {
  documents: {
    key: string;
    value: PdfDocumentMeta;
    indexes: { byLastOpened: number };
  };
  conversations: { key: string; value: { documentId: string; drafts: string[] } };
  conversationMessages: { key: string; value: import('../assistant/chat').Exchange[][] };
  assistantProposals: { key: string; value: { id: string; documentId: string; annotationId?: string; itemIds?: string[]; autoHighlights?: boolean; revision?: number; appliedAt: number };
    indexes: { byDocumentId: string } };
  notebookPages: { key: string; value: import('../notebook/model').NotebookPage };
  /** Temporary study sheets. Only on this device: backup and sync never list this store. */
  studySheets: { key: string; value: import('../sheet/model').Sheet; indexes: { byDocumentId: string } };
  paperLinks: { key: string; value: PaperLinksRecord };
  textIndex: { key: string; value: TextIndexRecord };
  documentBlobs: { key: string; value: Uint8Array<ArrayBuffer> };
  annotations: { key: string; value: AnnotationRecord; indexes: { byDocumentId: string } };
  vocab: { key: string; value: VocabEntry; indexes: { byNormalized: string } };
  bookmarks: { key: string; value: BookmarkRecord; indexes: { byDocumentId: string } };
  translationCache: { key: string; value: TranslationResult };
  customDict: { key: string; value: DictEntry };
  settings: {
    key: 'reader' | 'translation' | 'sync' | 'tombstones' | 'readingPace' | 'glossExposure' | 'readingSessions' | 'readingGoal' | 'knownWords' | 'clozeRotation' | 'libraryCollections'
      | 'colorMeanings' | 'lookupHistory' | 'deskLayouts';
    value: ReaderPreferences | TranslationSettings | LocalSyncSettings | SyncTombstones | ReadingPace | GlossExposureMap
      | ReadingSession[] | ReadingGoal | Record<string, KnownWordRecord> | Record<string, string> | Record<string, LibraryCollection>
      | ColorMeaningsRecord | LookupRecord[] | DeskLayoutsSync;
  };
}

export const DB_NAME = 'lexipdf-db';
export const DB_VERSION = 9;
export const MAX_CACHED_PDF_SIZE = 40 * 1024 * 1024;
export const MAX_TOTAL_CACHED_PDF_BYTES = 250 * 1024 * 1024;
let connection: Promise<IDBPDatabase<LexiDatabase>> | undefined;

export const defaultSyncSettings: LocalSyncSettings = {
  backend: 'none',
  autoSyncOnLaunch: false,
  githubGist: { token: '', gistId: '', filename: 'lexipdf-sync.json' },
  webdav: { url: '', username: '', password: '' },
};

export function getDatabase() {
  connection ??= openDB<LexiDatabase>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, tx) {
      const perDocument = (name: 'assistantProposals' | 'studySheets') =>
        db.createObjectStore(name, { keyPath: 'id' }).createIndex('byDocumentId', 'documentId');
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
      if (oldVersion < 4) {
        const annotations = tx.objectStore('annotations');
        const bookmarks = tx.objectStore('bookmarks');
        const vocab = tx.objectStore('vocab');
        if (!annotations.indexNames.contains('byDocumentId')) annotations.createIndex('byDocumentId', 'documentId');
        if (!bookmarks.indexNames.contains('byDocumentId')) bookmarks.createIndex('byDocumentId', 'documentId');
        if (!vocab.indexNames.contains('byNormalized')) vocab.createIndex('byNormalized', 'normalized');
      }
      if (oldVersion < 5) db.createObjectStore('textIndex', { keyPath: 'documentId' });
      if (oldVersion < 9) perDocument('studySheets');
      if (oldVersion < 8) perDocument('assistantProposals');
      if (oldVersion < 7) {
        db.createObjectStore('conversations', { keyPath: 'documentId' });
        db.createObjectStore('conversationMessages');
        db.createObjectStore('notebookPages', { keyPath: 'id' });
      }
      if (oldVersion < 6) db.createObjectStore('paperLinks', { keyPath: 'documentId' });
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

/** Device-local reading statistics. Never part of backups or sync snapshots. */
const endedKey = 'lexipdf:ended-sessions';
const readEnded = (): ReadingSession[] => {
  try { return sanitizeSessions(JSON.parse(localStorage.getItem(endedKey) ?? '[]')); } catch { return []; }
};
const writeEnded = (sessions: readonly ReadingSession[]) => {
  try {
    if (sessions.length) localStorage.setItem(endedKey, JSON.stringify(sessions));
    else localStorage.removeItem(endedKey);
  } catch { /* The session is still written below, if the page stays. */ }
};

export const readingStatsStorage = {
  async readPace(): Promise<ReadingPace | undefined> {
    const pace = await (await getDatabase()).get('settings', 'readingPace');
    return isReadingPace(pace) ? pace : undefined;
  },
  async writePace(pace: ReadingPace) {
    if (!isReadingPace(pace)) return;
    await (await getDatabase()).put('settings', pace, 'readingPace');
  },
  /** Fading-gloss exposure counts. Device-local, so frequent counting never touches synced vocabulary. */
  async readGlossExposure(): Promise<GlossExposureMap> {
    return sanitizeExposureMap(await (await getDatabase()).get('settings', 'glossExposure'));
  },
  async writeGlossExposure(map: GlossExposureMap) {
    await (await getDatabase()).put('settings', sanitizeExposureMap(map), 'glossExposure');
  },
  /** Phase 14 reading sessions: the newest `MAX_STORED_SESSIONS`, oldest first. */
  async readSessions(): Promise<ReadingSession[]> {
    if (readEnded().length) return this.addEnded();
    return sanitizeSessions(await (await getDatabase()).get('settings', 'readingSessions'));
  },
  async writeSessions(sessions: readonly ReadingSession[]) {
    writeEnded([]);
    await (await getDatabase()).put('settings', sanitizeSessions(sessions), 'readingSessions');
  },
  /** Adds sessions to what is stored in one transaction, so two tabs never overwrite each other's sessions. */
  async addSessions(sessions: readonly ReadingSession[]) {
    const tx = (await getDatabase()).transaction('settings', 'readwrite');
    const store = tx.objectStore('settings');
    const merged = mergeSessions(sanitizeSessions(await store.get('readingSessions')), sanitizeSessions(sessions));
    await Promise.all([store.put(merged, 'readingSessions'), tx.done]);
    return merged;
  },
  /** Adds sessions that just ended. A page that closes or reloads can't finish the write above, so they wait in
      localStorage until it is done, and the next read picks up what was left. */
  async addEnded(...sessions: ReadingSession[]) {
    const ended = [...readEnded(), ...sessions];
    writeEnded(ended);
    const merged = await this.addSessions(ended);
    writeEnded(readEnded().filter(({ id }) => !ended.some(done => done.id === id)));
    return merged;
  },
  async readGoal(): Promise<ReadingGoal> {
    return sanitizeGoal(await (await getDatabase()).get('settings', 'readingGoal'));
  },
  async writeGoal(goal: ReadingGoal) {
    await (await getDatabase()).put('settings', sanitizeGoal(goal), 'readingGoal');
  },
};

export const syncStorage = {
  async readSettings(): Promise<SyncSettings> {
    const settings = await (await getDatabase()).get('settings', 'sync') as LocalSyncSettings | undefined;
    const { workspaceSettingsUpdatedAt: _, ...config } = settings ?? defaultSyncSettings;
    return structuredClone(config);
  },
  async updateSettings(update: (settings: SyncSettings) => SyncSettings) {
    const tx = (await getDatabase()).transaction('settings', 'readwrite');
    const existing = await tx.store.get('sync') as LocalSyncSettings | undefined;
    const { workspaceSettingsUpdatedAt, ...config } = existing ?? defaultSyncSettings;
    const next = update(structuredClone(config));
    await Promise.all([tx.store.put({ ...next, workspaceSettingsUpdatedAt }, 'sync'), tx.done]);
    return next;
  },
  writeSettings(settings: SyncSettings) {
    return syncStorage.updateSettings(() => settings);
  },
  async readTombstones() {
    const tx = (await getDatabase()).transaction('settings', 'readwrite');
    const existing = await tx.store.get('tombstones');
    const pruned = pruneTombstones(existing);
    if (existing && JSON.stringify(existing) !== JSON.stringify(pruned)) await tx.store.put(pruned, 'tombstones');
    await tx.done;
    return pruned;
  },
};

async function writeWorkspaceSetting(key: 'reader' | 'translation', value: ReaderPreferences | TranslationSettings) {
  const tx = (await getDatabase()).transaction('settings', 'readwrite');
  const [current, sync] = await Promise.all([tx.store.get(key), tx.store.get('sync')]);
  if (JSON.stringify(current) !== JSON.stringify(value)) {
    const config = sync as LocalSyncSettings | undefined;
    await Promise.all([
      tx.store.put(value, key),
      tx.store.put({
        ...(config ?? defaultSyncSettings),
        workspaceSettingsUpdatedAt: Math.max(Date.now(), (config?.workspaceSettingsUpdatedAt ?? 0) + 1),
      }, 'sync'),
    ]);
  }
  await tx.done;
}

async function updateTombstones(
  settings: {
    get(key: 'tombstones'): Promise<unknown>;
    put(value: SyncTombstones, key: 'tombstones'): Promise<unknown>;
  },
  kind: keyof SyncTombstones,
  update: (group: Record<string, number>, now: number) => Record<string, number>,
) {
  const now = Date.now();
  const existing = await settings.get('tombstones');
  const next = pruneTombstones(existing, now);
  next[kind] = update(next[kind], now);
  if (JSON.stringify(existing) !== JSON.stringify(next)) await settings.put(next, 'tombstones');
}

function deletionTime(group: Record<string, number>, key: string, now: number, ...updatedAt: number[]) {
  const previous = Object.hasOwn(group, key) ? group[key] : now;
  return updatedAt.reduce((at, updated) => Math.max(at, updated + 1), Math.max(now, previous));
}

function reviveRecord(group: Record<string, number>, key: string, updatedAt: number) {
  const timestamp = Object.hasOwn(group, key) ? Math.max(updatedAt, group[key]) : updatedAt;
  delete group[key];
  return timestamp;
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

function validCitation(c: unknown) {
  if (!isRecord(c) || !Number.isFinite(c.updatedAt)) return false;
  if ('cleared' in c) return c.cleared === true && Object.keys(c).length === 2;
  const optional = ['venue', 'volume', 'pages', 'doi', 'arxiv', 'url'];
  const fields = ['type', 'title', 'authors', 'year', 'key', ...optional];
  const text = (s: unknown, max: number) => typeof s === 'string' && s.length <= max;
  return typeof c.type === 'string' && ['article', 'inproceedings', 'misc', 'thesis', 'book'].includes(c.type)
    && text(c.title, 500) && Array.isArray(c.authors) && c.authors.length <= 100
    && [...c.authors].every(a => text(a, 200))
    && (c.year === undefined || (typeof c.year === 'number' && Number.isInteger(c.year) && c.year >= 1800 && c.year <= 2200))
    && typeof c.key === 'string' && /^[a-z0-9_:-]{1,64}$/.test(c.key)
    && optional.every(k => c[k] === undefined || text(c[k], 300))
    && Array.isArray(c.edited) && c.edited.length <= fields.length && new Set(c.edited).size === c.edited.length
    && [...c.edited].every(k => fields.includes(k))
    && Object.keys(c).every(k => fields.includes(k) || k === 'edited' || k === 'updatedAt');
}

export function sanitizeDocumentMeta(meta: PdfDocumentMeta): PdfDocumentMeta {
  const clean = { ...meta };
  if (!validCitation(clean.citation)) delete clean.citation;
  for (const key of ['pinned', 'keepCached'] as const) {
    if (typeof clean[key] !== 'boolean') delete clean[key];
  }
  for (const key of ['pinnedAt', 'collectionsUpdatedAt', 'finishedAt', 'addedAt'] as const) {
    if (!isEditTime(clean[key])) delete clean[key];
  }
  if (Array.isArray(clean.collections)) clean.collections = [...new Set(clean.collections.filter(collectionId))].slice(0, 12);
  else delete clean.collections;
  if (clean.lastAnchor !== undefined && !isReadingAnchor(clean.lastAnchor, clean.numPages)) {
    delete clean.lastAnchor;
  }
  if (clean.inferredOutline !== undefined && !isInferredOutline(clean.inferredOutline, clean.numPages)) {
    delete clean.inferredOutline;
  }
  return clean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isOutlineItems(value: unknown, numPages: number, depth = 0): value is OutlineItem[] {
  return Array.isArray(value) && depth < 8 && value.every((item: unknown) => isRecord(item)
    && typeof item.id === 'string' && typeof item.title === 'string' && item.source === 'inferred'
    && typeof item.pageNumber === 'number' && Number.isInteger(item.pageNumber) && item.pageNumber >= 1 && item.pageNumber <= numPages
    && (item.top === undefined || (typeof item.top === 'number' && item.top >= 0 && item.top <= 1))
    && isOutlineItems(item.items, numPages, depth + 1));
}

const isEditTime = (time: unknown): time is number => typeof time === 'number' && Number.isFinite(time) && time >= 0;

function isOutlineEdits(value: unknown) {
  if (!isRecord(value)) return false;
  const { removed, renamed, renamedAt } = value;
  return (removed === undefined || (Array.isArray(removed) && removed.every((id) => typeof id === 'string')))
    && (renamed === undefined || (isRecord(renamed) && Object.values(renamed).every((title) => typeof title === 'string')))
    && (renamedAt === undefined || (isRecord(renamedAt) && isRecord(renamed)
      && Object.entries(renamedAt).every(([id, time]) => Object.hasOwn(renamed, id) && isEditTime(time))));
}

/** Phase 15 · an inferred outline as stored with a document; anything else is dropped. */
export function isInferredOutline(value: unknown, numPages = Infinity): value is InferredOutline {
  if (!isRecord(value)) return false;
  const { algorithm, items, hidden, hiddenAt, edits } = value;
  return typeof algorithm === 'number' && Number.isInteger(algorithm) && algorithm >= 0 && isOutlineItems(items, numPages)
    && (hidden === undefined || typeof hidden === 'boolean')
    && (hiddenAt === undefined || (typeof hidden === 'boolean' && isEditTime(hiddenAt)))
    && (edits === undefined || isOutlineEdits(edits));
}

export function sanitizeKnownWords(raw: unknown): Record<string, KnownWordRecord> {
  const records: Record<string, KnownWordRecord> = {};
  if (!isRecord(raw)) return records;
  for (const [lemma, item] of Object.entries(raw)) {
    if (!/^[a-z][a-z'-]{1,47}$/.test(lemma) || !isRecord(item) || item.lemma !== lemma
      || (item.source !== 'reader' && item.source !== 'import') || typeof item.at !== 'number' || !Number.isFinite(item.at)
      || (item.removedAt !== undefined && !Number.isFinite(item.removedAt))) continue;
    records[lemma] = { lemma, source: item.source, at: item.at,
      ...(typeof item.removedAt === 'number' ? { removedAt: item.removedAt } : {}) };
  }
  return records;
}

function sanitizeRotation(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((pair): pair is [string, string] =>
    Boolean(pair[0]) && typeof pair[1] === 'string' && Boolean(pair[1])));
}

function mapStorage<T extends Record<string, string> | Record<string, KnownWordRecord> | Record<string, LibraryCollection>>(
  key: 'knownWords' | 'clozeRotation' | 'libraryCollections', sanitize: (raw: unknown) => T,
) {
  return {
    async get(): Promise<T> {
      return sanitize(await (await getDatabase()).get('settings', key));
    },
    async put(map: T): Promise<void> {
      await (await getDatabase()).put('settings', sanitize(map), key);
    },
  };
}

export const knownWordsStorage = mapStorage('knownWords', sanitizeKnownWords);
export const clozeRotationStorage = mapStorage('clozeRotation', sanitizeRotation);

function collectionId(id: unknown): id is string {
  return typeof id === 'string' && /^c_[a-z0-9]{10}$/.test(id);
}

export function sanitizeCollections(raw: unknown): Record<string, LibraryCollection> {
  const result: Record<string, LibraryCollection> = {};
  if (!isRecord(raw)) return result;
  let live = 0;
  for (const [id, item] of Object.entries(raw)) {
    if (!collectionId(id) || !isRecord(item) || item.id !== id) continue;
    const { order, createdAt, updatedAt, removedAt } = item;
    const name = typeof item.name === 'string' && item.name.trim();
    if (!name || name.length > 40 || typeof order !== 'number' || !Number.isFinite(order)
      || !isEditTime(createdAt) || !isEditTime(updatedAt)
      || (removedAt !== undefined && !isEditTime(removedAt))) continue;
    if (removedAt === undefined && ++live > 32) continue;
    result[id] = { id, name, order, createdAt, updatedAt, ...(removedAt !== undefined ? { removedAt } : {}) };
  }
  return result;
}

export const collectionsStorage = /*#__PURE__*/ mapStorage('libraryCollections', sanitizeCollections);

export function libraryPreferences(library: unknown, indexFullText: unknown): Pick<ReaderPreferences, 'library' | 'indexFullText'> {
  const prefs: Pick<ReaderPreferences, 'library' | 'indexFullText'> = {};
  if (typeof indexFullText === 'boolean') prefs.indexFullText = indexFullText;
  if (isRecord(library)) {
    const { sort, view } = library;
    if ((view === 'list' || view === 'grid') && ['recent', 'progress', 'time', 'name', 'due', 'added'].includes(sort as string)) {
      prefs.library = { sort: sort as LibrarySort, view };
      if (typeof library.shelf === 'boolean') prefs.library.shelf = library.shelf;
    }
  }
  return prefs;
}

function sanitizeStoredPreferences(raw: ReaderPreferences | undefined): ReaderPreferences | undefined {
  if (!raw) return;
  const { ambience, bufferBar, keepFigureColors, toolbar, notesRoom, trimMargins, vocabulary, glossary, library, indexFullText, ...rest } = raw;
  const cleanAmbience = sanitizeAmbience(ambience);
  const cleanToolbar = sanitizeToolbarPreferences(toolbar);
  return {
    ...rest,
    ...libraryPreferences(library, indexFullText),
    ...learningPreferences({ vocabulary, glossary }),
    ...(cleanAmbience ? { ambience: cleanAmbience } : {}),
    ...(isBufferBarMode(bufferBar) ? { bufferBar } : {}),
    ...(cleanToolbar ? { toolbar: cleanToolbar } : {}),
    ...(keepFigureColors === 'off' || keepFigureColors === 'images' || keepFigureColors === 'images-and-charts' ? { keepFigureColors } : {}),
    ...(typeof notesRoom === 'boolean' ? { notesRoom } : {}),
    ...(typeof trimMargins === 'boolean' ? { trimMargins } : {}),
  };
}

async function enforceBlobBudget(
  tx: IDBPTransaction<LexiDatabase, ['documents', 'documentBlobs', 'textIndex'], 'readwrite'>,
  savedId: string,
  keepSaved: boolean,
  savedBytes: number,
  maxTotalBytes = MAX_TOTAL_CACHED_PDF_BYTES,
) {
  const blobs = tx.objectStore('documentBlobs');
  const budget = Math.min(maxTotalBytes, MAX_TOTAL_CACHED_PDF_BYTES);
  const candidates: { id: string; bytes: number }[] = [];
  let total = savedBytes;
  // Use stored byte lengths because imported metadata can differ and orphan blobs have no metadata.
  for (let cursor = await blobs.openCursor(); cursor; cursor = await cursor.continue()) {
    if (cursor.key === savedId) continue;
    const bytes = cursor.value.byteLength;
    total += bytes;
    candidates.push({ id: cursor.key, bytes });
  }
  const evicted: string[] = [];
  let cache = true;
  if (total <= budget) return { cache, evicted };

  const documents = await tx.objectStore('documents').getAll();
  const byId = new Map(documents.map(doc => [doc.id, doc]));
  candidates.sort((a, b) => {
    const left = byId.get(a.id);
    const right = byId.get(b.id);
    return Number(!!left?.keepCached) - Number(!!right?.keepCached)
      || (left?.lastOpenedAt ?? -Infinity) - (right?.lastOpenedAt ?? -Infinity);
  });
  // Prefer the incoming PDF among unkept files, but never displace a kept file for it. Decide first, so unkept
  // files are not evicted for an incoming PDF that cannot fit beside the kept ones anyway (R40).
  const keptBytes = candidates.reduce((sum, c) => sum + (byId.get(c.id)?.keepCached ? c.bytes : 0), 0);
  if (!keepSaved && keptBytes && keptBytes + savedBytes > budget) {
    cache = false;
    total -= savedBytes;
  }
  for (const { id, bytes } of candidates) {
    if (total <= budget) break;
    await Promise.all([blobs.delete(id), tx.objectStore('textIndex').delete(id)]);
    if (byId.get(id)?.keepCached) evicted.push(id);
    total -= bytes;
  }
  return { cache, evicted };
}

function notifyCache(listeners: Set<(ids: string[]) => void>, ids: string[]) {
  for (const listener of listeners) {
    try { listener([...ids]); } catch { /* A subscriber cannot undo a committed save. */ }
  }
}

const keptListeners = new Set<(ids: string[]) => void>();

export function onKeptEvicted(listener: (ids: string[]) => void): () => void {
  keptListeners.add(listener);
  return () => keptListeners.delete(listener);
}

// DeskRuntime subscribes at idle, potentially after a launch-queue PDF commits.
const earlySkips: string[] = [];
const skipListeners = new Set<(ids: string[]) => void>();

export function onCacheSkipped(listener: (ids: string[]) => void): () => void {
  skipListeners.add(listener);
  if (earlySkips.length) listener(earlySkips.splice(0));
  return () => skipListeners.delete(listener);
}

const documentRemovedListeners = new Set<(documentId: string) => void>();

export function subscribeDocumentRemoved(listener: (documentId: string) => void): () => void {
  documentRemovedListeners.add(listener);
  return () => documentRemovedListeners.delete(listener);
}

export function unlinkDocument(entry: VocabEntry, id: string): VocabEntry {
  let next = entry;
  if (entry.documentId === id) {
    const { documentId: _, rects: _rects, ...unlinked } = entry;
    next = unlinked;
  }
  if (Array.isArray(entry.contexts) && entry.contexts.some(context => context?.documentId === id)) {
    const contexts = entry.contexts.map(context => {
      if (context?.documentId !== id) return context;
      const { documentId: _, rects: _rects, ...unlinked } = context;
      return unlinked;
    });
    next = { ...next, contexts };
  }
  return next;
}

type MetaPatch = Parameters<StorageAdapter['updateDocumentMeta']>[1] & Partial<Pick<PdfDocumentMeta, keyof DocumentMetaPatch>>;

export const readerStorage: Omit<StorageAdapter, 'updateDocumentMeta'> & {
  updateDocumentMeta(id: string, patch: MetaPatch): Promise<PdfDocumentMeta | undefined>;
} = {
  async listDocuments() {
    const db = await getDatabase();
    return (await db.getAllFromIndex('documents', 'byLastOpened')).reverse().map(sanitizeDocumentMeta);
  },

  async listCachedDocumentIds() {
    return (await getDatabase()).getAllKeys('documentBlobs');
  },

  async getDocument(id) {
    const meta = await (await getDatabase()).get('documents', id);
    return meta ? sanitizeDocumentMeta(meta) : undefined;
  },

  async getDocumentBytes(id) {
    const bytes = await (await getDatabase()).get('documentBlobs', id);
    return bytes ? Uint8Array.from(bytes) : undefined;
  },

  async saveDocument(meta, bytes, options) {
    const clean = sanitizeDocumentMeta(meta);
    const db = await getDatabase();
    const cacheable = bytes.byteLength <= MAX_CACHED_PDF_SIZE;
    const save = async (writeBlob: boolean) => {
      const tx = db.transaction(['documents', 'documentBlobs', 'textIndex'], 'readwrite');
      const documents = tx.objectStore('documents');
      const blobs = tx.objectStore('documentBlobs');
      let skipped = false;
      let evicted: string[] = [];
      const write = async () => {
        const stored = await documents.get(clean.id);
        const existing = stored && sanitizeDocumentMeta(stored);
        const keepCached = clean.keepCached ?? existing?.keepCached;
        if (writeBlob) {
          const result = cacheable && await enforceBlobBudget(tx, clean.id, !!keepCached, bytes.byteLength, options?.maxTotalBytes);
          if (result) {
            evicted = result.evicted;
            skipped = !result.cache;
          }
          if (result && result.cache) await blobs.put(bytes, clean.id);
          else await Promise.all([blobs.delete(clean.id), tx.objectStore('textIndex').delete(clean.id)]);
        }
        const inferredOutline = existing?.inferredOutline ?? clean.inferredOutline;
        await documents.put({
          ...clean,
          ...(existing?.citation ? { citation: existing.citation } : {}),
          addedAt: existing?.addedAt ?? clean.addedAt ?? Date.now(),
          pinned: clean.pinned ?? existing?.pinned,
          pinnedAt: clean.pinnedAt ?? existing?.pinnedAt,
          collections: clean.collections ?? existing?.collections,
          collectionsUpdatedAt: clean.collectionsUpdatedAt ?? existing?.collectionsUpdatedAt,
          keepCached,
          finishedAt: clean.finishedAt ?? existing?.finishedAt,
          ...(clean.glossary === undefined && existing?.glossary ? { glossary: existing.glossary } : {}),
          ...(clean.level === undefined && existing?.level ? { level: existing.level } : {}),
          ...(existing && options?.preserveNativeAnnotationMetadata ? {
            importedPdfAnnotIds: existing.importedPdfAnnotIds,
            pdfAnnotationsSuppressed: existing.pdfAnnotationsSuppressed,
          } : {}),
          ...(inferredOutline ? { inferredOutline } : {}),
        });
      };
      const [operation, completion] = await Promise.allSettled([write().catch((error: unknown) => {
        try { tx.abort(); } catch { /* A failed request may have already aborted the transaction. */ }
        throw error;
      }), tx.done]);
      if (operation.status === 'rejected') throw operation.reason;
      if (completion.status === 'rejected') throw completion.reason;
      if (skipped) {
        if (skipListeners.size) notifyCache(skipListeners, [clean.id]);
        else earlySkips.push(clean.id);
      }
      if (evicted.length) notifyCache(keptListeners, evicted);
    };
    try {
      await save(true);
    } catch (error) {
      if (!cacheable || !(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
      // The failed transaction rolls back evictions. Keep the reading history even if the cache is full.
      await save(false);
    }
  },

  async updateProgress(id, lastPage, scale, updatedAt, anchor) {
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    const stored = await tx.store.get(id);
    if (!stored) {
      await tx.done;
      return;
    }
    const meta = sanitizeDocumentMeta(stored);
    const pageChanged = meta.lastPage !== lastPage;
    const validAnchor = anchor && isReadingAnchor(anchor, meta.numPages) ? anchor : undefined;
    const shouldClearAnchor = anchor === null || (!validAnchor && pageChanged);
    const anchorChanged = validAnchor !== undefined
      ? !anchorsClose(meta.lastAnchor, validAnchor)
      : shouldClearAnchor && meta.lastAnchor !== undefined;
    if (pageChanged || meta.scale !== scale || anchorChanged) {
      const { lastAnchor: previousAnchor, ...rest } = meta;
      const nextAnchor = validAnchor ?? (shouldClearAnchor ? undefined : previousAnchor);
      await tx.store.put({
        ...rest,
        lastPage,
        scale,
        ...(nextAnchor ? { lastAnchor: nextAnchor } : {}),
        lastOpenedAt: updatedAt === undefined ? meta.lastOpenedAt : Math.max(updatedAt, meta.lastOpenedAt),
      });
    }
    await tx.done;
  },

  async updateDocumentMeta(id, patch) {
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    const stored = await tx.store.get(id);
    if (!stored) {
      await tx.done;
      return undefined;
    }
    const existing = sanitizeDocumentMeta(stored);
    const { inferredOutline, ...fields } = patch;
    const updated = sanitizeDocumentMeta({
      ...existing,
      ...fields,
      ...(isInferredOutline(inferredOutline, existing.numPages) ? { inferredOutline } : {}),
      importedPdfAnnotIds: patch.importedPdfAnnotIds !== undefined
        ? mergeImportedIds(existing.importedPdfAnnotIds, patch.importedPdfAnnotIds)
        : existing.importedPdfAnnotIds,
    });
    if (updated.level === undefined) delete updated.level;
    if (updated.glossary === undefined) delete updated.glossary;
    await Promise.all([tx.store.put(updated), tx.done]);
    return updated;
  },

  async mergeDocuments(metas) {
    const { mergeLibraryMeta, mergeCitation } = await import('../library/mergeLibrary');
    const { mergeInferredOutlines } = await import('./syncMerge');
    const { mergeGlossary } = await import('../vocab/mergePhase22');
    const valid = metas.filter(isDocumentMeta).map(sanitizeDocumentMeta);
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    let count = 0;
    for (const incoming of valid) {
      const stored = await tx.store.get(incoming.id);
      if (!stored) {
        await tx.store.put(incoming);
        count++;
        continue;
      }
      const existing = sanitizeDocumentMeta(stored);
      const newer = incoming.lastOpenedAt >= existing.lastOpenedAt ? incoming : existing;
      const { importedPdfAnnotIds: _ids, pdfAnnotationsSuppressed: _suppressed, ...winner } = newer;
      const merged: PdfDocumentMeta = {
        ...winner,
        importedPdfAnnotIds: mergeImportedIds(existing.importedPdfAnnotIds, incoming.importedPdfAnnotIds),
        pdfAnnotationsSuppressed: Boolean(existing.pdfAnnotationsSuppressed || incoming.pdfAnnotationsSuppressed) || undefined,
      };
      // A device that has not detected the outline yet keeps the other one's result and edits.
      const inferredOutline = mergeInferredOutlines(existing.inferredOutline, incoming.inferredOutline,
        existing.lastOpenedAt, incoming.lastOpenedAt);
      if (inferredOutline) merged.inferredOutline = inferredOutline;
      const glossary = mergeGlossary(existing.glossary, incoming.glossary, existing.lastOpenedAt, incoming.lastOpenedAt);
      if (glossary) merged.glossary = glossary;
      if (existing.level) merged.level = existing.level;
      const result = mergeLibraryMeta(merged, existing, incoming);
      if (existing.citation || incoming.citation) result.citation = mergeCitation(existing.citation, incoming.citation);
      if (existing.keepCached !== undefined) result.keepCached = existing.keepCached;
      await tx.store.put(result);
      count++;
    }
    await tx.done;
    return count;
  },

  async replaceDocuments(metas) {
    const valid = metas.filter(isDocumentMeta).map(sanitizeDocumentMeta);
    const db = await getDatabase();
    const tx = db.transaction('documents', 'readwrite');
    const local = new Map((await tx.store.getAll()).map(doc => [doc.id, doc.keepCached]));
    await tx.store.clear();
    for (const meta of valid) {
      const keepCached = local.get(meta.id);
      await tx.store.put(keepCached === undefined ? meta : { ...meta, keepCached });
    }
    await tx.done;
    return valid.length;
  },

  async removeDocument(id) {
    const db = await getDatabase();
    const keyed = ['documents', 'documentBlobs', 'textIndex', 'paperLinks', 'conversations', 'conversationMessages'] as const;
    const indexed = ['assistantProposals', 'studySheets'] as const;
    const tx = db.transaction([...keyed, ...indexed, 'vocab'] as const, 'readwrite');
    const unlink = async () => {
      for (let cursor = await tx.objectStore('vocab').openCursor(); cursor; cursor = await cursor.continue()) {
        const entry = cursor.value;
        const next = unlinkDocument(entry, id);
        if (next !== entry) await cursor.update(next);
      }
    };
    await Promise.all([
      unlink(),
      ...keyed.map(name => tx.objectStore(name).delete(id)),
      ...indexed.map(async name => {
        const store = tx.objectStore(name);
        await Promise.all((await store.index('byDocumentId').getAllKeys(id)).map(key => store.delete(key)));
      }),
      tx.done,
    ]);
    forgetGeometry(id);
    for (const listener of documentRemovedListeners) {
      try { listener(id); } catch { /* A subscriber cannot roll back the committed deletion. */ }
    }
  },

  async readPreferences() {
    const stored = await (await getDatabase()).get('settings', 'reader') as ReaderPreferences | undefined;
    return sanitizeStoredPreferences(stored);
  },

  async writePreferences(preferences) {
    const clean = sanitizeStoredPreferences(preferences) ?? preferences;
    await writeWorkspaceSetting('reader', clean);
  },
};

export const translationStorage = {
  async readSettings() {
    return await (await getDatabase()).get('settings', 'translation') as TranslationSettings | undefined;
  },
  async writeSettings(settings: TranslationSettings) {
    await writeWorkspaceSetting('translation', settings);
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
  async pruneCache({ maxEntries = 2000, maxAgeMs = 30 * 24 * 60 * 60 * 1000, now = Date.now() }: {
    maxEntries?: number; maxAgeMs?: number; now?: number;
  } = {}): Promise<number> {
    const tx = (await getDatabase()).transaction('translationCache', 'readwrite');
    const survivors: { key: string; timestamp: number }[] = [];
    let deleted = 0;
    for (let cursor = await tx.store.openCursor(); cursor; cursor = await cursor.continue()) {
      const value = cursor.value;
      if (!value || !Number.isFinite(value.timestamp) || now - value.timestamp >= maxAgeMs) {
        await cursor.delete();
        deleted++;
      } else {
        survivors.push({ key: cursor.primaryKey, timestamp: value.timestamp });
      }
    }
    const excess = survivors.length - Math.max(0, maxEntries);
    if (excess > 0) {
      survivors.sort((a, b) => a.timestamp - b.timestamp);
      for (const { key } of survivors.slice(0, excess)) {
        await tx.store.delete(key);
        deleted++;
      }
    }
    await tx.done;
    return deleted;
  },
};

type NativeAnnotationMetadata = {
  documentId: string;
  fallbackDocument?: PdfDocumentMeta;
  importedPdfAnnotIds: string[] | undefined;
  pdfAnnotationsSuppressed: boolean | undefined;
};

async function updateNativeAnnotationMetadata(
  documents: { get(id: string): Promise<PdfDocumentMeta | undefined>; put(meta: PdfDocumentMeta): Promise<string> },
  { documentId, fallbackDocument, ...patch }: NativeAnnotationMetadata,
) {
  const existing = await documents.get(documentId) ?? fallbackDocument;
  if (existing) await documents.put({ ...existing, ...patch });
}

export const annotationStorage = {
  async list(documentId: string) {
    const records = await (await getDatabase()).getAllFromIndex('annotations', 'byDocumentId', documentId);
    return records.filter(isAnnotationRecord);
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
    const [saved] = await annotationStorage.saveMany([record]);
    return saved;
  },
  async saveMany(records: readonly AnnotationRecord[], metadata?: NativeAnnotationMetadata) {
    const valid = records.filter(isAnnotationRecord);
    const stores = metadata ? ['annotations', 'settings', 'documents'] as const : ['annotations', 'settings'] as const;
    const tx = (await getDatabase()).transaction(stores, 'readwrite');
    const store = tx.objectStore('annotations');
    const writes: Promise<string>[] = [];
    const saved: AnnotationRecord[] = [];
    await Promise.all([
      metadata && updateNativeAnnotationMetadata(tx.objectStore('documents'), metadata),
      updateTombstones(tx.objectStore('settings'), 'annotations', (group) => {
        for (const record of valid) {
          const updatedAt = reviveRecord(group, record.id, record.updatedAt);
          const updated = { ...record, updatedAt };
          saved.push(updated);
          writes.push(store.put(updated, record.id));
        }
        return group;
      }).then(() => Promise.all(writes)),
      tx.done,
    ]);
    return saved;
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
    const tx = (await getDatabase()).transaction(['annotations', 'settings'], 'readwrite');
    const store = tx.objectStore('annotations');
    const record = await store.get(id);
    const change = isAnnotationRecord(record) ? (typeof patch === 'function' ? patch(record) : patch) : undefined;
    const updated = record && change ? { ...record, ...change, assistantAdded: undefined, updatedAt: Math.max(Date.now(), record.updatedAt + 1) } : undefined;
    if (updated) await Promise.all([
      updateTombstones(tx.objectStore('settings'), 'annotations', (group) => {
        updated.updatedAt = reviveRecord(group, id, updated.updatedAt);
        return group;
      }).then(() => store.put(updated, id)),
      tx.done,
    ]);
    else await tx.done;
    return updated;
  },
  async remove(id: string) {
    await annotationStorage.removeMany([id]);
  },
  async removeMany(ids: readonly string[], metadata?: NativeAnnotationMetadata) {
    const stores = metadata ? ['annotations', 'settings', 'documents'] as const : ['annotations', 'settings'] as const;
    const tx = (await getDatabase()).transaction(stores, 'readwrite');
    const store = tx.objectStore('annotations');
    const records = await Promise.all(ids.map((id) => store.get(id)));
    await Promise.all([
      ...ids.map((id) => store.delete(id)),
      metadata && updateNativeAnnotationMetadata(tx.objectStore('documents'), metadata),
      updateTombstones(tx.objectStore('settings'), 'annotations', (group, now) => ({
        ...group,
        ...Object.fromEntries(ids.map((id, index) => {
          const record = records[index];
          return [id, deletionTime(group, id, now, ...(record ? [record.updatedAt] : []))];
        })),
      })),
      tx.done,
    ]);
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
    const tx = (await getDatabase()).transaction(['vocab', 'settings'], 'readwrite');
    const store = tx.objectStore('vocab');
    const matches = (await store.index('byNormalized').getAll(normalized)).filter(isVocabEntryRecord);
    const existing = matches.find((record) => record.id === entry.id)
      ?? matches.reduce<VocabEntry | undefined>((latest, record) =>
        !latest || record.updatedAt > latest.updatedAt ? record : latest, undefined);
    const updated = { ...existing, ...entry, normalized, id: existing?.id ?? entry.id,
      createdAt: existing?.createdAt ?? entry.createdAt };
    if (updated.contexts) updated.contextSentence = primaryContext(updated.contexts)?.sentence;
    await Promise.all([
      ...matches.filter((record) => record.id !== updated.id).map((record) => store.delete(record.id)),
      updateTombstones(tx.objectStore('settings'), 'vocab', (group) => {
        updated.updatedAt = reviveRecord(group, normalized, updated.updatedAt);
        return group;
      }).then(() => store.put(updated, updated.id)),
      tx.done,
    ]);
    return updated;
  },
  async mergeMany(entries: readonly VocabEntry[]) {
    const { mergeEntryContexts } = await import('../vocab/mergePhase22');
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
      if (!current || incoming.updatedAt >= current.updatedAt || incoming.contexts || incoming.contextSentence) {
        const merged: VocabEntry = {
          ...(current ? mergeEntryContexts(incoming.updatedAt >= current.updatedAt ? incoming : current, current, incoming) : incoming),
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
    const { mergeEntryContexts } = await import('../vocab/mergePhase22');
    const valid = entries.filter(isVocabEntryRecord);
    const unique = new Map<string, VocabEntry>();
    for (const entry of valid) {
      const norm = normalizeVocabWord(entry.word);
      if (!norm) continue;
      const prev = unique.get(norm);
      const winner = !prev || entry.updatedAt >= prev.updatedAt ? { ...entry, normalized: norm } : prev;
      unique.set(norm, prev ? mergeEntryContexts(winner, prev, entry) : winner);
    }
    const tx = (await getDatabase()).transaction('vocab', 'readwrite');
    await tx.store.clear();
    for (const entry of unique.values()) await tx.store.put(entry, entry.id);
    await tx.done;
    return unique.size;
  },
  async remove(id: string, word?: string) {
    const tx = (await getDatabase()).transaction(['vocab', 'settings'], 'readwrite');
    const store = tx.objectStore('vocab');
    const entry = await store.get(id);
    const normalized = normalizeVocabWord((isVocabEntryRecord(entry) ? entry.word : word) ?? '');
    if (normalized) {
      const matches = (await store.index('byNormalized').getAll(normalized)).filter(isVocabEntryRecord);
      await Promise.all([
        ...matches.map((record) => store.delete(record.id)),
        updateTombstones(tx.objectStore('settings'), 'vocab', (group, now) => ({
          ...group, [normalized]: deletionTime(group, normalized, now, ...matches.map((record) => record.updatedAt)),
        })),
        tx.done,
      ]);
    } else await tx.done;
  },
};

export const bookmarkStorage = {
  async list(documentId: string) {
    const records = await (await getDatabase()).getAllFromIndex('bookmarks', 'byDocumentId', documentId);
    return records.filter(isBookmarkRecord)
      .sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);
  },
  async listAll() {
    const records = await (await getDatabase()).getAll('bookmarks');
    return records.filter(isBookmarkRecord);
  },
  async get(id: string) {
    const record = await (await getDatabase()).get('bookmarks', id);
    return isBookmarkRecord(record) ? record : undefined;
  },
  async save(record: BookmarkRecord) {
    const tx = (await getDatabase()).transaction(['bookmarks', 'settings'], 'readwrite');
    const store = tx.objectStore('bookmarks');
    let updatedAt = record.updatedAt;
    await Promise.all([
      updateTombstones(tx.objectStore('settings'), 'bookmarks', (group) => {
        updatedAt = reviveRecord(group, record.id, updatedAt);
        return group;
      }).then(() => store.put({ ...record, updatedAt }, record.id)),
      tx.done,
    ]);
    return { ...record, updatedAt };
  },
  async updateTitle(id: string, title: string) {
    const tx = (await getDatabase()).transaction(['bookmarks', 'settings'], 'readwrite');
    const store = tx.objectStore('bookmarks');
    const record = await store.get(id);
    const updated = isBookmarkRecord(record) ? {
      ...record, assistantAdded: undefined, title: title.trim() || record.title, updatedAt: Math.max(Date.now(), record.updatedAt + 1),
    } : undefined;
    if (updated) await Promise.all([
      updateTombstones(tx.objectStore('settings'), 'bookmarks', (group) => {
        updated.updatedAt = reviveRecord(group, id, updated.updatedAt);
        return group;
      }).then(() => store.put(updated, id)),
      tx.done,
    ]);
    else await tx.done;
    return updated;
  },
  async remove(id: string) {
    const tx = (await getDatabase()).transaction(['bookmarks', 'settings'], 'readwrite');
    const store = tx.objectStore('bookmarks');
    const record = await store.get(id);
    await Promise.all([
      store.delete(id),
      updateTombstones(tx.objectStore('settings'), 'bookmarks', (group, now) => ({
        ...group, [id]: deletionTime(group, id, now, ...(record ? [record.updatedAt] : [])),
      })),
      tx.done,
    ]);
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
