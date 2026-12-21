import type { LookupRecord } from '../core/phase28Contracts';

/** One stretch of reading in one document. Device-local: never synced, and only in backups when the reader opts in. */
export interface ReadingSession {
  id: string;
  documentId: string;
  documentName: string;
  startedAt: number;
  /** The last moment the reader was active, not the moment the session was noticed to be over. */
  endedAt: number;
  activeSeconds: number;
  /** Distinct pages seen. */
  pagesVisited: number;
  /** This session reached the last page of a previously unfinished document. */
  finishedDocument?: boolean;
  annotationsCreated: number;
  /** Normalized words saved during the session, at most 50. */
  wordsSaved: string[];
  /** The session's first highlight, cut to 240 characters. */
  firstHighlightText?: string;
  /**
   * Active seconds and newly visited pages per local calendar day (`YYYY-MM-DD`), so a session that runs past
   * midnight counts towards the right day's goal.
   */
  byDay?: Record<string, ReadingDayShare>;
}

export interface ReadingDayShare {
  seconds: number;
  pages: number;
}

export interface ReadingGoal {
  kind: 'off' | 'minutes' | 'pages';
  /** minutes: 5–180; pages: 1–200. */
  target: number;
}

/** What a workspace backup carries when the reader ticks "Include reading statistics". */
export interface ReadingStatsBackup {
  sessions: ReadingSession[];
  goal?: ReadingGoal;
  /** Phase 28 lookup history (R20): device-local, never synced. */
  lookups?: LookupRecord[];
}
