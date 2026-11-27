import type {
  BackupImportMode, BackupImportSummary, ReaderPreferences, TranslationSettings, WorkspaceBackupV1,
} from '../../types';
import { defaultTranslationSettings } from '../translation/settings';
import {
  annotationStorage, bookmarkStorage, isAnnotationRecord, isBookmarkRecord, isDocumentMeta,
  isVocabEntryRecord, readerStorage, translationStorage, vocabStorage,
} from './db';

const APP_VERSION = '0.3.0';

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
  options: { includeApiKey?: boolean } = {},
): Promise<WorkspaceBackupV1> {
  const includeApiKey = Boolean(options.includeApiKey);
  const [documents, annotations, vocab, bookmarks, readerPreferences, rawTranslation] = await Promise.all([
    readerStorage.listDocuments(),
    annotationStorage.listAll(),
    vocabStorage.list(),
    bookmarkStorage.listAll(),
    readerStorage.readPreferences(),
    translationStorage.readSettings(),
  ]);

  const translationSettings: TranslationSettings | undefined = rawTranslation
    ? {
      ...defaultTranslationSettings,
      ...rawTranslation,
      ai: {
        ...defaultTranslationSettings.ai,
        ...rawTranslation.ai,
        apiKey: includeApiKey ? rawTranslation.ai.apiKey : '',
      },
    }
    : undefined;

  return {
    format: 'lexipdf-workspace-backup',
    version: 1,
    exportedAt: Date.now(),
    appVersion: APP_VERSION,
    includesApiKey: includeApiKey,
    data: {
      documents,
      annotations,
      vocab,
      bookmarks,
      ...(readerPreferences ? { readerPreferences } : {}),
      ...(translationSettings ? { translationSettings } : {}),
    },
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
  if (!theme || !viewMode || !fitMode || rotation === undefined) return undefined;
  return {
    theme,
    viewMode,
    fitMode,
    scale: typeof raw.scale === 'number' && Number.isFinite(raw.scale) && raw.scale > 0 ? raw.scale : 1,
    rotation,
    darkPdfInvert: typeof raw.darkPdfInvert === 'boolean' ? raw.darkPdfInvert : true,
    leftSidebarOpen: typeof raw.leftSidebarOpen === 'boolean' ? raw.leftSidebarOpen : true,
    rightInspectorOpen: typeof raw.rightInspectorOpen === 'boolean' ? raw.rightInspectorOpen : true,
    ...(locale ? { locale } : {}),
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
  const documents = Array.isArray(data.documents) ? data.documents.filter(isDocumentMeta) : [];
  const annotations = Array.isArray(data.annotations) ? data.annotations.filter(isAnnotationRecord) : [];
  const vocab = Array.isArray(data.vocab) ? data.vocab.filter(isVocabEntryRecord) : [];
  const bookmarks = Array.isArray(data.bookmarks) ? data.bookmarks.filter(isBookmarkRecord) : [];
  const readerPreferences = sanitizeReaderPreferences(data.readerPreferences);
  const translationSettings = sanitizeTranslationSettings(data.translationSettings);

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
      bookmarks,
      ...(readerPreferences ? { readerPreferences } : {}),
      ...(translationSettings ? { translationSettings } : {}),
    },
  };
}

export async function restoreWorkspaceBackup(
  backup: WorkspaceBackupV1,
  mode: BackupImportMode = 'merge',
): Promise<BackupImportSummary> {
  const { documents, annotations, vocab, bookmarks = [], readerPreferences, translationSettings } = backup.data;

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

  let settingsApplied = false;
  if (readerPreferences) {
    await readerStorage.writePreferences(readerPreferences);
    settingsApplied = true;
  }
  if (translationSettings) {
    const existing = await translationStorage.readSettings();
    const preservedApiKey = !backup.includesApiKey && !translationSettings.ai.apiKey
      ? (existing?.ai.apiKey ?? '')
      : translationSettings.ai.apiKey;
    await translationStorage.writeSettings({
      ...translationSettings,
      ai: { ...translationSettings.ai, apiKey: preservedApiKey },
    });
    settingsApplied = true;
  }

  return {
    documents: docCount,
    annotations: noteCount,
    vocab: vocabCount,
    bookmarks: bookmarkCount,
    settingsApplied,
  };
}
