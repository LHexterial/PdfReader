import type { SyncTombstones } from './sync';
import type { AnnotationRecord } from './annotation';
import type { BookmarkRecord, PdfDocumentMeta, ReaderPreferences } from './pdf';
import type { TranslationSettings } from './translation';
import type { VocabEntry } from './vocab';

export type BackupTranslationSettings = Omit<TranslationSettings, 'ai'> & {
  ai: Omit<TranslationSettings['ai'], 'apiKey'> & { apiKey?: string };
};

export interface WorkspaceBackupV1 {
  format: 'lexipdf-workspace-backup';
  version: 1;
  exportedAt: number;
  appVersion: string;
  includesApiKey: boolean;
  data: {
    documents: PdfDocumentMeta[];
    annotations: AnnotationRecord[];
    vocab: VocabEntry[];
    tombstones?: SyncTombstones;
    bookmarks?: BookmarkRecord[];
    readerPreferences?: ReaderPreferences;
    translationSettings?: BackupTranslationSettings;
  };
}

export type BackupImportMode = 'merge' | 'replace';

export interface BackupImportSummary {
  documents: number;
  annotations: number;
  vocab: number;
  bookmarks: number;
  settingsApplied: boolean;
}
