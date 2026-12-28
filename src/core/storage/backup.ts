import { cleanPages } from '../notebook/model';
import { flushNotebook, refreshNotebook, restoreNotebook } from '../notebook/storage';
import { loadChats, saveChats, sanitizeChats } from './chats';
import { deskLayoutsStorage, sanitizeDeskLayouts } from './deskLayoutsStorage';
import { mergeCollections } from '../library/mergeLibrary';
import type { DocumentGlossary, KnownWordRecord, PdfDocumentMeta, VocabContext, VocabEntry } from '../../types';
import { withContexts } from '../vocab/contextsRead';
import { mergeContexts, mergeEntryContexts, mergeKnownWords } from '../vocab/mergePhase22';
import { learningPreferences, sanitizeTermFields, sanitizeTerms } from '../vocab/vocabularyPreferences';
import { version as APP_VERSION } from '../../../package.json';
import type {
  BackupImportMode, BackupImportSummary, ReaderPreferences, ReadingStatsBackup, TranslationSettings, WorkspaceBackupV1,
} from '../../types';
import { sanitizeToolbarPreferences } from '../../components/annotations/toolbarRegistry';
import { clampSidebarWidth, isBufferBarMode, sanitizeAmbience } from '../../store/readerState';
import { isDarkPaperMode } from '../../utils/darkPaperMode';
import { clampZoomStepPercent } from '../pdf/zoom';
import { defaultTranslationSettings } from '../translation/settings';
import { normalizeVocabWord } from '../text/normalizeVocabWord';
import {
  annotationStorage, bookmarkStorage, defaultSyncSettings, getDatabase, isAnnotationRecord, isBookmarkRecord,
  isDocumentMeta, isVocabEntryRecord, readerStorage, readingStatsStorage, sanitizeDocumentMeta, translationStorage,
  collectionsStorage, sanitizeCollections, libraryPreferences, knownWordsStorage, sanitizeKnownWords, vocabStorage,
} from './db';
import { sanitizeGoal, sanitizeSessions } from '../reading/session';
import type { LocalSyncSettings } from './db';
import { mergeWorkspaceSnapshots, redactTranslation, stableJson } from './syncMerge';
import { pruneTombstones } from './tombstones';
import { announceColorMeanings, mergeColorMeanings, sanitizeColorMeanings } from './colorMeanings';
import { lookupHistory, sanitizeLookups } from './lookupHistory';

const workspaceStores = ['documents', 'annotations', 'vocab', 'bookmarks', 'settings', 'notebookPages'] as const;

function snapshotDocument(meta: PdfDocumentMeta): PdfDocumentMeta {
  const { level: _, keepCached: _keep, glossary, ...doc } = sanitizeDocumentMeta(meta);
  if (!glossary || !Number.isInteger(glossary.algorithm) || glossary.algorithm < 0 || !Array.isArray(glossary.items)) return doc;
  const { edits } = glossary;
  const clean: DocumentGlossary = { algorithm: glossary.algorithm, items: sanitizeTerms(glossary.items) };
  if (edits && isObject(edits)) {
    const { changed, removed, changedAt } = edits;
    clean.edits = {};
    if (isObject(changed)) clean.edits.changed = Object.fromEntries(Object.entries(changed)
      .filter(([id, patch]) => id && isObject(patch)).map(([id, patch]) => [id, sanitizeTermFields(patch)]));
    if (isObject(changedAt)) clean.edits.changedAt = Object.fromEntries(Object.entries(changedAt)
      .filter(([id, at]) => id && Number.isFinite(at)));
    if (Array.isArray(removed)) clean.edits.removed = removed.filter((id) => typeof id === 'string' && id);
  }
  return { ...doc, glossary: clean };
}

function sanitizeContext(item: VocabContext): VocabContext[] {
  if (!item || typeof item.id !== 'string' || !item.id || typeof item.sentence !== 'string' || !item.sentence.trim()
    || typeof item.documentName !== 'string' || !Number.isInteger(item.pageNumber) || item.pageNumber < 1
    || !Number.isFinite(item.addedAt) || !['saved', 'manual', 'lookup', 'seen'].includes(item.source)) return [];
  const sentence = item.sentence.slice(0, 400);
  const { wordStart, wordLength, documentId, rects } = item;
  const located = Number.isInteger(wordStart) && wordStart >= 0 && Number.isInteger(wordLength)
    && wordLength > 0 && wordStart + wordLength <= sentence.length;
  const context: VocabContext = {
    id: item.id, sentence, source: item.source, addedAt: item.addedAt,
    wordStart: located ? wordStart : -1, wordLength: located ? wordLength : 0,
    documentName: item.documentName, pageNumber: item.pageNumber,
    ...(item.primary === true ? { primary: true } : {}),
  };
  if (typeof documentId === 'string' && documentId) {
    context.documentId = documentId;
    if (Array.isArray(rects)) context.rects = rects.filter((r) => r && [r.x, r.y, r.width, r.height]
      .every((n) => typeof n === 'number' && n >= 0 && n <= 1)).map(({ x, y, width, height }) => ({ x, y, width, height }));
  }
  return [context];
}

function snapshotEntry(entry: VocabEntry): VocabEntry {
  const { contexts, ...rest } = entry;
  if (rest.lemma !== undefined && !/^[\p{Script=Latin}][\p{Script=Latin}'’-]{0,47}$/u.test(rest.lemma)) delete rest.lemma;
  if (rest.contextSentence) rest.contextSentence = rest.contextSentence.slice(0, 400);
  if (!Array.isArray(contexts)) return rest;
  const clean = contexts.flatMap(sanitizeContext);
  if (!clean.length && contexts.length) return rest;
  return withContexts(rest, clean.length > 5 || clean.filter((c) => c.primary).length > 1 ? mergeContexts(clean, []) : clean);
}

function knownMap(records: readonly KnownWordRecord[]) {
  return Object.fromEntries(records.map((record) => [record.lemma, record]));
}

function importedWords(raw: unknown): KnownWordRecord[] {
  if (!Array.isArray(raw)) return [];
  const records = raw.flatMap((item) => isObject(item) && typeof item.lemma === 'string'
    ? Object.values(sanitizeKnownWords({ [item.lemma]: item })) : []);
  return mergeKnownWords(records, []);
}

async function readWorkspace(now: number, sync: boolean) {
  await flushNotebook();
  const tx = (await getDatabase()).transaction(workspaceStores, 'readwrite');
  const settings = tx.objectStore('settings');
  const [documents, annotations, vocab, bookmarks, reader, translation, tombstones, config, known, collections, meanings, layouts, pages] = await Promise.all([
    tx.objectStore('documents').getAll(),
    tx.objectStore('annotations').getAll(),
    tx.objectStore('vocab').getAll(),
    tx.objectStore('bookmarks').getAll(),
    settings.get('reader') as Promise<ReaderPreferences | undefined>,
    settings.get('translation') as Promise<TranslationSettings | undefined>,
    settings.get('tombstones'),
    settings.get('sync') as Promise<LocalSyncSettings | undefined>,
    settings.get('knownWords'),
    settings.get('libraryCollections'),
    settings.get('colorMeanings'),
    settings.get('deskLayouts'),
    tx.objectStore('notebookPages').getAll(),
  ]);
  const colorMeanings = sanitizeColorMeanings(meanings);
  const cleanReader = reader ? sanitizeReaderPreferences(reader) : undefined;
  const snapshot: WorkspaceBackupV1 = {
    format: 'lexipdf-workspace-backup',
    version: 1,
    exportedAt: sync ? config?.workspaceSettingsUpdatedAt ?? 0 : now,
    appVersion: APP_VERSION,
    includesApiKey: Boolean(translation?.ai.apiKey),
    data: {
      documents: documents.filter(isDocumentMeta).map(snapshotDocument),
      ...(pages.length ? { notebookPages: cleanPages(pages) } : {}),
      ...(layouts ? { deskLayouts: sanitizeDeskLayouts(layouts) } : {}),
      ...(collections ? { collections: Object.values(sanitizeCollections(collections)) } : {}),
      ...(known ? { knownWords: mergeKnownWords(Object.values(sanitizeKnownWords(known)), []) } : {}),
      annotations: annotations.filter(isAnnotationRecord),
      vocab: vocab.filter(isVocabEntryRecord).flatMap((entry) => {
        const normalized = normalizeVocabWord(entry.word);
        return normalized ? [{ ...snapshotEntry(entry), normalized }] : [];
      }),
      bookmarks: bookmarks.filter(isBookmarkRecord),
      ...(cleanReader ? { readerPreferences: cleanReader } : {}),
      ...(translation ? { translationSettings: translation } : {}),
      ...(colorMeanings ? { colorMeanings } : {}),
      tombstones: pruneTombstones(tombstones, now),
    },
  };
  return { tx, snapshot, config, tombstones, localDocs: new Map(documents.filter(isDocumentMeta).map(doc => [doc.id, doc])) };
}

function withApiKey(settings: WorkspaceBackupV1['data']['translationSettings'], apiKey: string): TranslationSettings | undefined {
  if (!settings) return undefined;
  return {
    ...defaultTranslationSettings,
    ...settings,
    ai: { ...defaultTranslationSettings.ai, ...settings.ai, apiKey },
  };
}

function sortedById<T extends { id: string }>(records: readonly T[]) {
  return [...records].sort((a, b) => a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
}

export interface WorkspaceStats {
  documents: number;
  annotations: number;
  vocab: number;
  bookmarks: number;
}

export async function getWorkspaceStats(): Promise<WorkspaceStats> {
  const [documents, annotations, vocab, bookmarks] = await Promise.all([
    readerStorage.listDocuments(),
    annotationStorage.listAll(),
    vocabStorage.list(),
    bookmarkStorage.listAll(),
  ]);
  return {
    documents: documents.length,
    annotations: annotations.length,
    vocab: vocab.length,
    bookmarks: bookmarks.length,
  };
}

export async function createWorkspaceBackup(
  options: { includeApiKey?: boolean; includeReadingStats?: boolean; includeChats?: boolean } = {},
): Promise<WorkspaceBackupV1> {
  const includeApiKey = Boolean(options.includeApiKey);
  const chats = options.includeChats ? await loadChats() : undefined;
  const readingStats = options.includeReadingStats ? await readReadingStats() : undefined;
  const { tx, snapshot, tombstones } = await readWorkspace(Date.now(), false);
  const { data } = snapshot;
  if (tombstones && stableJson(tombstones) !== stableJson(data.tombstones)) {
    await Promise.all([tx.objectStore('settings').put(data.tombstones!, 'tombstones'), tx.done]);
  } else await tx.done;
  const uniqueVocab = new Map<string, typeof data.vocab[number]>();
  for (const entry of data.vocab) {
    const previous = uniqueVocab.get(entry.normalized);
    uniqueVocab.set(entry.normalized, previous
      ? mergeEntryContexts(entry.updatedAt > previous.updatedAt ? entry : previous, previous, entry) : entry);
  }
  return {
    ...snapshot,
    includesApiKey: includeApiKey,
    data: {
      ...data,
      documents: [...data.documents].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt),
      vocab: [...uniqueVocab.values()],
      ...(data.translationSettings ? {
        translationSettings: withApiKey(data.translationSettings, includeApiKey ? data.translationSettings.ai.apiKey ?? '' : ''),
      } : {}),
      ...(chats?.length ? { chats } : {}),
      ...(readingStats ? { readingStats } : {}),
    },
  };
}

async function readReadingStats(): Promise<ReadingStatsBackup> {
  const [sessions, goal, lookups] = await Promise.all([
    readingStatsStorage.readSessions(), readingStatsStorage.readGoal(), lookupHistory.list(),
  ]);
  return { sessions, ...(goal.kind !== 'off' ? { goal } : {}), ...(lookups.length ? { lookups } : {}) };
}

function sanitizeReadingStats(raw: unknown): ReadingStatsBackup | undefined {
  if (!isObject(raw)) return undefined;
  return {
    sessions: sanitizeSessions(raw.sessions), ...(isObject(raw.goal) ? { goal: sanitizeGoal(raw.goal) } : {}),
    ...(Array.isArray(raw.lookups) ? { lookups: sanitizeLookups(raw.lookups) } : {}),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeReaderPreferences(raw: unknown): ReaderPreferences | undefined {
  if (!isObject(raw)) return undefined;
  const theme = raw.theme === 'light' || raw.theme === 'sepia' || raw.theme === 'dark' ? raw.theme : undefined;
  const viewMode = raw.viewMode === 'single' || raw.viewMode === 'double' ? raw.viewMode : undefined;
  const fitMode = raw.fitMode === 'manual' || raw.fitMode === 'fit-width' || raw.fitMode === 'fit-page' ? raw.fitMode : undefined;
  const rotation = raw.rotation === 0 || raw.rotation === 90 || raw.rotation === 180 || raw.rotation === 270 ? raw.rotation : undefined;
  const locale = raw.locale === 'auto' || raw.locale === 'zh-CN' || raw.locale === 'en' ? raw.locale : undefined;
  const darkPaperMode = isDarkPaperMode(raw.darkPaperMode) ? raw.darkPaperMode : undefined;
  const darkPdfInvert = typeof raw.darkPdfInvert === 'boolean' ? raw.darkPdfInvert : true;
  const ambience = sanitizeAmbience(raw.ambience);
  const toolbar = sanitizeToolbarPreferences(raw.toolbar);
  if (!theme || !viewMode || !fitMode || rotation === undefined) return undefined;
  return {
    ...learningPreferences(raw),
    ...libraryPreferences(raw.library, raw.indexFullText),
    theme,
    viewMode,
    ...(typeof raw.doublePageCover === 'boolean' ? { doublePageCover: raw.doublePageCover } : {}),
    fitMode,
    scale: typeof raw.scale === 'number' && Number.isFinite(raw.scale) && raw.scale > 0 ? raw.scale : 1,
    ...(typeof raw.zoomStepPercent === 'number' ? { zoomStepPercent: clampZoomStepPercent(raw.zoomStepPercent) } : {}),
    rotation,
    darkPdfInvert: darkPaperMode ? darkPaperMode === 'invert' : darkPdfInvert,
    ...(darkPaperMode ? { darkPaperMode } : {}),
    leftSidebarOpen: typeof raw.leftSidebarOpen === 'boolean' ? raw.leftSidebarOpen : true,
    rightInspectorOpen: typeof raw.rightInspectorOpen === 'boolean' ? raw.rightInspectorOpen : true,
    ...(typeof raw.leftSidebarWidth === 'number' ? { leftSidebarWidth: clampSidebarWidth('left', raw.leftSidebarWidth) } : {}),
    ...(typeof raw.rightInspectorWidth === 'number' ? { rightInspectorWidth: clampSidebarWidth('right', raw.rightInspectorWidth) } : {}),
    ...(isBufferBarMode(raw.bufferBar) ? { bufferBar: raw.bufferBar } : {}),
    ...(toolbar ? { toolbar } : {}),
    ...(locale ? { locale } : {}),
    ...(ambience ? { ambience } : {}),
    ...(raw.keepFigureColors === 'off' || raw.keepFigureColors === 'images' || raw.keepFigureColors === 'images-and-charts'
      ? { keepFigureColors: raw.keepFigureColors } : {}),
    ...(typeof raw.notesRoom === 'boolean' ? { notesRoom: raw.notesRoom } : {}),
    ...(typeof raw.trimMargins === 'boolean' ? { trimMargins: raw.trimMargins } : {}),
  };
}

function sanitizeTranslationSettings(raw: unknown): TranslationSettings | undefined {
  if (!isObject(raw)) return undefined;
  const aiRaw = isObject(raw.ai) ? raw.ai : {};
  return {
    autoPopupOnSelect: typeof raw.autoPopupOnSelect === 'boolean'
      ? raw.autoPopupOnSelect : defaultTranslationSettings.autoPopupOnSelect,
    enableOnlineFallback: typeof raw.enableOnlineFallback === 'boolean'
      ? raw.enableOnlineFallback : defaultTranslationSettings.enableOnlineFallback,
    targetLang: typeof raw.targetLang === 'string' && raw.targetLang
      ? raw.targetLang : defaultTranslationSettings.targetLang,
    ...(typeof raw.openSheets === 'boolean' ? { openSheets: raw.openSheets } : {}),
    ai: {
      enabled: typeof aiRaw.enabled === 'boolean' ? aiRaw.enabled : defaultTranslationSettings.ai.enabled,
      baseUrl: typeof aiRaw.baseUrl === 'string' ? aiRaw.baseUrl : defaultTranslationSettings.ai.baseUrl,
      model: typeof aiRaw.model === 'string' ? aiRaw.model : defaultTranslationSettings.ai.model,
      visionModel: typeof aiRaw.visionModel === 'string' ? aiRaw.visionModel : defaultTranslationSettings.ai.visionModel,
      streaming: typeof aiRaw.streaming === 'boolean' ? aiRaw.streaming : defaultTranslationSettings.ai.streaming,
      apiKey: typeof aiRaw.apiKey === 'string' ? aiRaw.apiKey : '',
    },
  };
}

function collectionMap(items: unknown) {
  if (!Array.isArray(items)) return {};
  return sanitizeCollections(Object.fromEntries(items.filter(item => typeof item?.id === 'string').map(item => [item.id, item])));
}

export function parseWorkspaceBackup(rawText: string): WorkspaceBackupV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON backup file.');
  }
  if (!isObject(parsed) || parsed.format !== 'lexipdf-workspace-backup' || parsed.version !== 1 || !isObject(parsed.data)) {
    throw new Error('Unsupported or invalid LexiPDF backup format.');
  }
  const { data } = parsed;
  const documents = Array.isArray(data.documents) ? data.documents.filter(isDocumentMeta).map(snapshotDocument) : [];
  const annotations = Array.isArray(data.annotations) ? data.annotations.filter(isAnnotationRecord) : [];
  const vocab = Array.isArray(data.vocab) ? data.vocab.filter(isVocabEntryRecord).map(snapshotEntry) : [];
  const bookmarks = Array.isArray(data.bookmarks) ? data.bookmarks.filter(isBookmarkRecord) : [];
  const readerPreferences = sanitizeReaderPreferences(data.readerPreferences);
  const translationSettings = sanitizeTranslationSettings(data.translationSettings);
  const tombstones = isObject(data.tombstones) ? pruneTombstones(data.tombstones, -Infinity) : undefined;
  const chats = sanitizeChats(data.chats);
  const readingStats = sanitizeReadingStats(data.readingStats);
  const colorMeanings = sanitizeColorMeanings(data.colorMeanings);

  return {
    format: 'lexipdf-workspace-backup',
    version: 1,
    exportedAt: typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt) ? parsed.exportedAt : Date.now(),
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : '0.1.0',
    includesApiKey: Boolean(parsed.includesApiKey),
    data: {
      documents,
      annotations,
      vocab,
      ...(Array.isArray(data.notebookPages) ? { notebookPages: cleanPages(data.notebookPages) } : {}),
      ...(isObject(data.deskLayouts) ? { deskLayouts: sanitizeDeskLayouts(data.deskLayouts) } : {}),
      ...(Array.isArray(data.collections) ? { collections: Object.values(collectionMap(data.collections)) } : {}),
      ...(Array.isArray(data.knownWords) ? { knownWords: importedWords(data.knownWords) } : {}),
      bookmarks,
      ...(tombstones ? { tombstones } : {}),
      ...(readerPreferences ? { readerPreferences } : {}),
      ...(translationSettings ? { translationSettings } : {}),
      ...(colorMeanings ? { colorMeanings } : {}),
      ...(chats?.length ? { chats } : {}),
      ...(readingStats ? { readingStats } : {}),
    },
  };
}

// Sync reads and applies the merge in the same transaction so edits made during
// the remote pull are included. PDF bytes and locally stored credentials stay put.
export async function applyWorkspaceSync(remote: WorkspaceBackupV1 | null, now: number, signal?: AbortSignal) {
  const { tx, snapshot: local, config, tombstones, localDocs } = await readWorkspace(now, true);
  const settings = tx.objectStore('settings');
  try {
    signal?.throwIfAborted();
    const snapshot = mergeWorkspaceSnapshots(local, remote ?? local, now);
    const before = local.data;
    const after = snapshot.data;
    const documents = tx.objectStore('documents');
    const annotations = tx.objectStore('annotations');
    const vocab = tx.objectStore('vocab');
    const bookmarks = tx.objectStore('bookmarks');
    const writes: Promise<unknown>[] = [];
    if (stableJson(sortedById(before.documents)) !== stableJson(sortedById(after.documents))) {
      writes.push(documents.clear(), ...after.documents.map((doc) => {
        const { level, keepCached } = localDocs.get(doc.id) ?? {};
        return documents.put({ ...doc, ...(level ? { level } : {}), ...(keepCached !== undefined ? { keepCached } : {}) });
      }));
    }
    if (stableJson(sortedById(before.annotations)) !== stableJson(sortedById(after.annotations))) {
      writes.push(annotations.clear(), ...after.annotations.map((note) => annotations.put(note, note.id)));
    }
    if (stableJson(sortedById(before.vocab)) !== stableJson(sortedById(after.vocab))) {
      writes.push(vocab.clear(), ...after.vocab.map((entry) => vocab.put(entry, entry.id)));
    }
    if (stableJson(sortedById(before.bookmarks ?? [])) !== stableJson(sortedById(after.bookmarks ?? []))) {
      writes.push(bookmarks.clear(), ...(after.bookmarks ?? []).map((mark) => bookmarks.put(mark, mark.id)));
    }
    if (after.deskLayouts && stableJson(before.deskLayouts) !== stableJson(after.deskLayouts)) {
      writes.push(settings.put(after.deskLayouts, 'deskLayouts'));
    }
    if (after.collections) {
      const map = collectionMap(after.collections);
      after.collections = Object.values(map);
      if (stableJson(collectionMap(before.collections)) !== stableJson(map)) writes.push(settings.put(map, 'libraryCollections'));
    }
    if (after.knownWords && stableJson(before.knownWords) !== stableJson(after.knownWords)) {
      writes.push(settings.put(knownMap(after.knownWords), 'knownWords'));
    }
    if (after.readerPreferences && stableJson(before.readerPreferences) !== stableJson(after.readerPreferences)) {
      writes.push(settings.put(after.readerPreferences, 'reader'));
    }
    if (after.translationSettings
      && stableJson(redactTranslation(before.translationSettings)) !== stableJson(after.translationSettings)) {
      writes.push(settings.put(withApiKey(after.translationSettings, before.translationSettings?.ai.apiKey ?? '')!, 'translation'));
    }
    const meaningsChanged = Boolean(after.colorMeanings) && stableJson(before.colorMeanings) !== stableJson(after.colorMeanings);
    if (meaningsChanged) writes.push(settings.put(after.colorMeanings!, 'colorMeanings'));
    const notebooksChanged = stableJson(before.notebookPages) !== stableJson(after.notebookPages);
    if (notebooksChanged) writes.push(...(after.notebookPages ?? []).map(page => tx.objectStore('notebookPages').put(page)));
    const localChanged = writes.length > 0;
    if (stableJson(tombstones) !== stableJson(after.tombstones)) writes.push(settings.put(after.tombstones!, 'tombstones'));
    if (snapshot.exportedAt !== local.exportedAt) {
      writes.push(settings.put({ ...(config ?? defaultSyncSettings), workspaceSettingsUpdatedAt: snapshot.exportedAt }, 'sync'));
    }
    await Promise.all([...writes, tx.done]);
    if (notebooksChanged) await refreshNotebook();
    if (meaningsChanged) announceColorMeanings(after.colorMeanings);
    return { snapshot, localChanged };
  } catch (error) {
    try { tx.abort(); } catch { /* Transaction already finished. */ }
    await tx.done.catch(() => undefined);
    throw error;
  }
}

export async function restoreWorkspaceBackup(
  backup: WorkspaceBackupV1,
  mode: BackupImportMode = 'merge',
): Promise<BackupImportSummary> {
  const { annotations, bookmarks = [], translationSettings } = backup.data;
  const documents = backup.data.documents.filter(isDocumentMeta).map(snapshotDocument);
  const vocab = backup.data.vocab.filter(isVocabEntryRecord).map(snapshotEntry);
  const readerPreferences = sanitizeReaderPreferences(backup.data.readerPreferences);

  const [docCount, noteCount, vocabCount, bookmarkCount] = mode === 'replace'
    ? await Promise.all([
      readerStorage.replaceDocuments(documents),
      annotationStorage.replaceAll(annotations),
      vocabStorage.replaceAll(vocab),
      bookmarkStorage.replaceAll(bookmarks),
    ])
    : await Promise.all([
      readerStorage.mergeDocuments(documents),
      annotationStorage.mergeMany(annotations),
      vocabStorage.mergeMany(vocab),
      bookmarkStorage.mergeMany(bookmarks),
    ]);

  if (backup.data.knownWords || mode === 'replace') {
    const existing = mode === 'merge' ? Object.values(await knownWordsStorage.get()) : [];
    await knownWordsStorage.put(knownMap(mergeKnownWords(existing, importedWords(backup.data.knownWords ?? []))));
  }
  let settingsApplied = false;
  if (readerPreferences) {
    await readerStorage.writePreferences(readerPreferences);
    settingsApplied = true;
  }
  if (backup.data.colorMeanings) {
    const imported = sanitizeColorMeanings(backup.data.colorMeanings);
    const current = sanitizeColorMeanings(await (await getDatabase()).get('settings', 'colorMeanings'));
    const next = mode === 'replace' ? imported : mergeColorMeanings(current, imported);
    if (next && next !== current) {
      await (await getDatabase()).put('settings', next, 'colorMeanings');
      announceColorMeanings(next);
    }
    settingsApplied = true;
  }
  if (translationSettings) {
    const existing = await translationStorage.readSettings();
    const apiKey = backup.includesApiKey ? translationSettings.ai.apiKey ?? '' : existing?.ai.apiKey ?? '';
    await translationStorage.writeSettings(withApiKey(translationSettings, apiKey)!);
    settingsApplied = true;
  }

  // Resolve imported live copies against local deletions before sync can expire those deletions.
  const imported = Object.values(collectionMap(backup.data.collections));
  if (mode === 'merge' && backup.data.collections) {
    const items = mergeCollections(Object.values(await collectionsStorage.get()), imported, Date.now());
    await collectionsStorage.put(collectionMap(items));
  }
  if (mode === 'merge' && backup.data.deskLayouts) {
    await deskLayoutsStorage.merge(backup.data.deskLayouts, Date.now());
    settingsApplied = true;
  }
  if (backup.data.tombstones) {
    await applyWorkspaceSync({
      ...backup,
      exportedAt: 0,
      data: { documents: [], annotations: [], vocab: [], tombstones: backup.data.tombstones },
    }, Date.now());
  }

  // Replace preserves the imported tombstones as stored, including those due to expire on the next merge.
  if (mode === 'replace') {
    await collectionsStorage.put(collectionMap(imported));
    if (backup.data.deskLayouts) {
      await deskLayoutsStorage.write(backup.data.deskLayouts);
      settingsApplied = true;
    }
  }

  let readingSessions: number | undefined;
  if (backup.data.notebookPages || mode === 'replace') await restoreNotebook(backup.data.notebookPages ?? [], mode === 'replace');
  if (backup.data.chats || mode === 'replace') await saveChats(backup.data.chats ?? [], mode);
  if (backup.data.readingStats) {
    const { sessions, goal } = backup.data.readingStats;
    if (mode === 'replace') await readingStatsStorage.writeSessions(sessions);
    else await readingStatsStorage.addSessions(sessions);
    if (goal) await readingStatsStorage.writeGoal(goal);
    if (backup.data.readingStats.lookups) await lookupHistory.restore(backup.data.readingStats.lookups, mode);
    readingSessions = sessions.length;
  }

  return {
    documents: docCount,
    annotations: noteCount,
    vocab: vocabCount,
    bookmarks: bookmarkCount,
    settingsApplied,
    ...(readingSessions !== undefined ? { readingSessions } : {}),
  };
}
