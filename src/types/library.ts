import type { CardColors } from '../core/phase29Contracts';
import type { PdfDocumentMeta } from './pdf';

export type LibrarySort = 'recent' | 'progress' | 'time' | 'name' | 'due' | 'added';
export type LibraryFilter = 'in-progress' | 'finished' | 'not-here';
export interface LibraryPreferences { sort: LibrarySort; view: 'list' | 'grid'; shelf?: boolean }   // default { sort: 'recent', view: 'list' }
export interface LibraryCollection {
  id: string;                   // 'c_' + 10 base36 chars
  name: string;                 // trimmed, 1–40 characters, unique case-insensitively among live collections
  order: number;
  createdAt: number;
  updatedAt: number;
  removedAt?: number;           // soft delete (R13); kept 90 days, then dropped by the merge
}
export interface ReadingLogEntry { startedAt: number; activeSeconds: number; pages: number }
export interface LibraryCardModel {
  meta: PdfDocumentMeta;
  cached: boolean;              // a blob is on this device
  progress: number;             // 0–1, from lastPage / numPages
  finished: boolean;            // R8
  secondsOnDevice: number;      // sum of ReadingSession.activeSeconds for this id
  lastReadAt: number;           // lastOpenedAt
  addedAt: number;              // addedAt ?? lastOpenedAt
  colors: CardColors;           // highlights by colour, including uncached documents
  notes: number;                // annotations of this document
  words: number;                // vocab entries whose primary context is in this document
  due: number;                  // of those, due now
  collections: string[];        // live ids only (removed ids dropped)
}
