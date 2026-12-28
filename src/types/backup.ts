import type { DeskLayoutsSync } from '../core/phase29Contracts';
import type { LibraryCollection } from './library';
import type { SyncTombstones } from './sync';
import type { AnnotationRecord } from './annotation';
import type { BookmarkRecord, PdfDocumentMeta, ReaderPreferences } from './pdf';
import type { TranslationSettings } from './translation';
import type { KnownWordRecord, VocabEntry } from './vocab';
import type { ReadingStatsBackup } from './reading';
import type { ColorMeaningsRecord } from '../core/phase28Contracts';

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
    notebookPages?: import('../core/notebook/model').NotebookPage[];
    deskLayouts?: DeskLayoutsSync;
    documents: PdfDocumentMeta[];
    annotations: AnnotationRecord[];
    vocab: VocabEntry[];
    knownWords?: KnownWordRecord[];
    tombstones?: SyncTombstones;
    bookmarks?: BookmarkRecord[];
    readerPreferences?: ReaderPreferences;
    translationSettings?: BackupTranslationSettings;
    /** Phase 28 (R17): synced, merged by its own `updatedAt`. Absent means no meanings, or a pre-v0.16 writer. */
    colorMeanings?: ColorMeaningsRecord;
    /** Device-local reading statistics; only present when the reader opted in. Never part of sync snapshots. */
    chats?: import('../core/storage/chats').SavedChat[];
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
