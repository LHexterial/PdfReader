import type { LibraryCollection } from './library';
import type { SyncTombstones } from './sync';
import type { AnnotationRecord } from './annotation';
import type { BookmarkRecord, PdfDocumentMeta, ReaderPreferences } from './pdf';
import type { TranslationSettings } from './translation';
import type { KnownWordRecord, VocabEntry } from './vocab';
import type { ReadingStatsBackup } from './reading';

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
    collections?: LibraryCollection[];
    documents: PdfDocumentMeta[];
    annotations: AnnotationRecord[];
    vocab: VocabEntry[];
    knownWords?: KnownWordRecord[];
    tombstones?: SyncTombstones;
    bookmarks?: BookmarkRecord[];
    readerPreferences?: ReaderPreferences;
    translationSettings?: BackupTranslationSettings;
    /** Device-local reading statistics; only present when the reader opted in. Never part of sync snapshots. */
    readingStats?: ReadingStatsBackup;
  };
}

export type BackupImportMode = 'merge' | 'replace';

export interface BackupImportSummary {
  documents: number;
  annotations: number;
  vocab: number;
  bookmarks: number;
  settingsApplied: boolean;
  readingSessions?: number;
}
