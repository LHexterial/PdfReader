import type { ReadingDayShare, ReadingGoal, ReadingSession } from '../../types';

/** Input within this window keeps the reader "active". */
export const ACTIVE_WINDOW_MS = 90_000;
/** A session ends after this long without activity; its end time is the last activity. */
export const IDLE_END_MS = 15 * 60_000;
/** Coming back to a document within this long continues its session. */
export const SWITCH_GRACE_MS = 5 * 60_000;
/** Shorter sessions are not stored. */
export const MIN_SAVED_ACTIVE_SECONDS = 60;
/** Sessions at least this long show the end-of-session card. */
export const END_CARD_MIN_SECONDS = 300;
/** A document this short fits on a screen or two, so reaching its end isn't "finishing" it (no seal). */
export const FINISH_MIN_PAGES = 4;
/** Years of reading: the calendar looks back through all of it (Phase 29 brief §4.4). */
export const MAX_STORED_SESSIONS = 5000;
export const MAX_SESSION_WORDS = 50;
export const MAX_HIGHLIGHT_CHARS = 240;
export const GOAL_LIMITS = { minutes: { min: 5, max: 180 }, pages: { min: 1, max: 200 } } as const;
export const DEFAULT_GOAL: ReadingGoal = { kind: 'off', target: 20 };

export type SessionEndReason = 'closed' | 'desk' | 'switched' | 'idle';

export interface SessionContext {
  /** The active window's document; undefined on the desk or with nothing open. */
  documentId?: string;
  documentName?: string;
  /** The reading view (not the desk) is showing. */
  readerVisible: boolean;
  /** `document.visibilityState === 'visible'`. */
  pageVisible: boolean;
  /** Last page eligible for a first finish, from the stored progress at session start. */
  finishPage?: number;
  page?: number;
}

/** A read-only view of the running session for the goal ring. */
export interface LiveSession {
  documentId: string;
  startedAt: number;
  activeSeconds: number;
  pagesVisited: number;
  byDay: Record<string, ReadingDayShare>;
}

interface WorkingSession {
  id: string;
  documentId: string;
  documentName: string;
  startedAt: number;
  lastActivityAt: number;
  /** Set while another document is in front. */
  suspendedAt?: number;
  activeMs: number;
  pages: Set<number>;
  finishPage?: number;
  annotationsCreated: number;
  words: string[];
  firstHighlightText?: string;
  byDay: Map<string, { ms: number; pages: number }>;
}

export interface SessionTrackerOptions {
  now?: () => number;
  createId?: () => string;
  onEnd: (session: ReadingSession, reason: SessionEndReason) => void;
  /** Visible time on one page, for the Phase 11 reading pace. */
  onPageDwell?: (seconds: number, at: number) => void;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** The local calendar day of a timestamp, `YYYY-MM-DD`. */
export function localDayKey(at: number): string {
  const date = new Date(at);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function nextLocalMidnight(at: number) {
  const date = new Date(at);
  date.setHours(24, 0, 0, 0);
  return date.getTime();
}

/** Splits [start, end) at local midnights. */
export function splitByLocalDay(start: number, end: number): { day: string; ms: number }[] {
  const parts: { day: string; ms: number }[] = [];
  let cursor = start;
  while (cursor < end) {
    const boundary = Math.min(end, nextLocalMidnight(cursor));
    parts.push({ day: localDayKey(cursor), ms: boundary - cursor });
    cursor = boundary;
  }
  return parts;
}

function fallbackId() {
  return globalThis.crypto?.randomUUID?.() ?? `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function trimHighlight(text: string): string | undefined {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  return clean.length > MAX_HIGHLIGHT_CHARS ? `${clean.slice(0, MAX_HIGHLIGHT_CHARS - 1).trimEnd()}…` : clean;
}

/**
 * The reading session state machine. Pure apart from the injected clock: the caller feeds it the reader's context,
 * input activity and periodic ticks, and it reports finished sessions.
 */
export function createSessionTracker(options: SessionTrackerOptions) {
  const now = options.now ?? Date.now;
  const makeId = options.createId ?? fallbackId;
  let context: SessionContext = { readerVisible: false, pageVisible: true };
  let current: WorkingSession | undefined;
  const suspended = new Map<string, WorkingSession>();
  let lastActivityAt = -Infinity;
  /** Active time is accounted up to this moment. */
  let accruedUntil = now();
  let dwell: { documentId: string; page: number; visibleMs: number } | undefined;

  const readerShowing = () => Boolean(context.documentId && context.readerVisible && context.pageVisible);

  function isActive(at = now()) {
    return readerShowing() && at - lastActivityAt <= ACTIVE_WINDOW_MS;
  }

  function addDay(session: WorkingSession, day: string, ms: number, pages: number) {
    const share = session.byDay.get(day) ?? { ms: 0, pages: 0 };
    share.ms += ms;
    share.pages += pages;
    session.byDay.set(day, share);
  }

  /** Accounts the time since the last call with the state that held during it. */
  function advance(at: number) {
    const from = accruedUntil;
    accruedUntil = Math.max(accruedUntil, at);
    if (at <= from || !readerShowing()) return;
    if (dwell && dwell.documentId === context.documentId) dwell.visibleMs += at - from;
    if (!current || current.documentId !== context.documentId) return;
    const activeEnd = Math.min(at, lastActivityAt + ACTIVE_WINDOW_MS);
    if (activeEnd <= from) return;
    current.activeMs += activeEnd - from;
    for (const { day, ms } of splitByLocalDay(from, activeEnd)) addDay(current, day, ms, 0);
  }

  function flushDwell(at: number) {
    if (dwell && dwell.visibleMs > 0) options.onPageDwell?.(dwell.visibleMs / 1000, at);
    dwell = undefined;
  }

  function startDwell() {
    if (context.documentId && context.page !== undefined) {
      dwell = { documentId: context.documentId, page: context.page, visibleMs: 0 };
    }
  }

  function visitPage(session: WorkingSession, page: number | undefined, at: number) {
    if (page === undefined || session.pages.has(page)) return;
    session.pages.add(page);
    addDay(session, localDayKey(at), 0, 1);
  }

  function finish(session: WorkingSession, reason: SessionEndReason, at: number) {
    if (session === current) current = undefined;
    suspended.delete(session.documentId);
    const endedAt = reason === 'idle' || reason === 'switched'
      ? Math.max(session.startedAt, session.lastActivityAt)
      : Math.max(session.startedAt, at);
    const byDay: Record<string, ReadingDayShare> = {};
    for (const [day, share] of session.byDay) {
      byDay[day] = { seconds: Math.round(share.ms / 1000), pages: share.pages };
    }
    const record: ReadingSession = {
      id: session.id,
      documentId: session.documentId,
      documentName: session.documentName,
      startedAt: session.startedAt,
      endedAt,
      activeSeconds: Math.round(session.activeMs / 1000),
      pagesVisited: session.pages.size,
      ...(session.finishPage && session.pages.has(session.finishPage) ? { finishedDocument: true } : {}),
      annotationsCreated: session.annotationsCreated,
      wordsSaved: [...session.words],
      ...(session.firstHighlightText ? { firstHighlightText: session.firstHighlightText } : {}),
      byDay,
    };
    options.onEnd(record, reason);
  }

  function expire(at: number) {
    if (current && at - current.lastActivityAt >= IDLE_END_MS) finish(current, 'idle', at);
    for (const session of [...suspended.values()]) {
      if (at - (session.suspendedAt ?? at) > SWITCH_GRACE_MS || at - session.lastActivityAt >= IDLE_END_MS) {
        finish(session, 'switched', at);
      }
    }
  }

  /** Starts or resumes the session for the document in front. */
  function engage(at: number) {
    const documentId = context.documentId;
    if (!documentId || !readerShowing()) return;
    if (current?.documentId === documentId) return;
    if (current) {
      current.suspendedAt = at;
      suspended.set(current.documentId, current);
      current = undefined;
    }
    const resumed = suspended.get(documentId);
    if (resumed && at - (resumed.suspendedAt ?? at) <= SWITCH_GRACE_MS) {
      suspended.delete(documentId);
      resumed.suspendedAt = undefined;
      current = resumed;
    } else {
      if (resumed) finish(resumed, 'switched', at);
      current = {
        id: makeId(), documentId, documentName: context.documentName ?? '', startedAt: at, lastActivityAt: at,
        finishPage: context.finishPage, activeMs: 0, pages: new Set(), annotationsCreated: 0, words: [], byDay: new Map(),
      };
    }
    if (context.documentName) current.documentName = context.documentName;
    visitPage(current, context.page, at);
  }

  return {
    isActive,
    setContext(next: SessionContext, at = now()) {
      advance(at);
      expire(at);
      const previous = context;
      context = next;
      const documentChanged = previous.documentId !== next.documentId;
      if (documentChanged || previous.page !== next.page || !next.readerVisible) {
        flushDwell(at);
        if (next.readerVisible) startDwell();
      } else if (!dwell && next.readerVisible) startDwell();
      if (!next.readerVisible || !next.documentId) {
        // Back on the desk, or nothing open: every session is over.
        if (current) finish(current, next.readerVisible ? 'closed' : 'desk', at);
        for (const session of [...suspended.values()]) finish(session, 'switched', at);
        return;
      }
      if (current && current.documentId !== next.documentId) {
        current.suspendedAt = at;
        suspended.set(current.documentId, current);
        current = undefined;
      }
      if ((documentChanged || !previous.readerVisible) && next.pageVisible) {
        // Bringing a document to the front, or leaving the desk for it, is itself reading activity.
        lastActivityAt = at;
        engage(at);
        if (current) current.lastActivityAt = at;
      } else if (current && next.page !== undefined) {
        visitPage(current, next.page, at);
        if (next.documentName) current.documentName = next.documentName;
      }
    },
    noteActivity(at = now()) {
      advance(at);
      expire(at);
      lastActivityAt = at;
      engage(at);
      if (current) current.lastActivityAt = at;
    },
    /** A document was closed: end its session right away, whether in front or suspended. */
    closeDocument(documentId: string, at = now()) {
      advance(at);
      if (current?.documentId === documentId) {
        flushDwell(at);
        finish(current, 'closed', at);
      }
      const waiting = suspended.get(documentId);
      if (waiting) finish(waiting, 'closed', at);
    },
    noteAnnotation(highlightText?: string) {
      if (!current) return;
      current.annotationsCreated++;
      if (highlightText && !current.firstHighlightText) current.firstHighlightText = trimHighlight(highlightText);
    },
    noteWord(normalized: string) {
      if (!current || !normalized || current.words.includes(normalized) || current.words.length >= MAX_SESSION_WORDS) return;
      current.words.push(normalized);
    },
    tick(at = now()) {
      advance(at);
      expire(at);
    },
    /** Ends everything, e.g. when the app unloads. */
    endAll(reason: SessionEndReason = 'closed', at = now()) {
      advance(at);
      flushDwell(at);
      if (current) finish(current, reason, at);
      for (const session of [...suspended.values()]) finish(session, reason === 'idle' ? 'idle' : 'switched', at);
    },
    live(): LiveSession | undefined {
      if (!current) return undefined;
      const byDay: Record<string, ReadingDayShare> = {};
      for (const [day, share] of current.byDay) byDay[day] = { seconds: share.ms / 1000, pages: share.pages };
      return {
        documentId: current.documentId, startedAt: current.startedAt, activeSeconds: current.activeMs / 1000,
        pagesVisited: current.pages.size, byDay,
      };
    },
    /** Sessions waiting for the reader to come back to their document. */
    suspendedCount: () => suspended.size,
  };
}

export type SessionTracker = ReturnType<typeof createSessionTracker>;

/** Adds a finished session, keeping the newest `MAX_STORED_SESSIONS`. */
export function appendSession(sessions: readonly ReadingSession[], session: ReadingSession): ReadingSession[] {
  const next = [...sessions.filter(({ id }) => id !== session.id), session].sort((a, b) => a.endedAt - b.endedAt);
  return next.length > MAX_STORED_SESSIONS ? next.slice(next.length - MAX_STORED_SESSIONS) : next;
}

/** Merges two session lists by id (the later `endedAt` wins), keeping the newest `MAX_STORED_SESSIONS`. */
export function mergeSessions(local: readonly ReadingSession[], incoming: readonly ReadingSession[]): ReadingSession[] {
  const byId = new Map(local.map((session) => [session.id, session]));
  for (const session of incoming) {
    const existing = byId.get(session.id);
    if (!existing || session.endedAt > existing.endedAt) byId.set(session.id, session);
  }
  const merged = [...byId.values()].sort((a, b) => a.endedAt - b.endedAt);
  return merged.slice(Math.max(0, merged.length - MAX_STORED_SESSIONS));
}

/** One session's share of a calendar day. Sessions without a per-day split are prorated by wall-clock overlap. */
function dayShare(session: Pick<ReadingSession, 'byDay' | 'startedAt' | 'endedAt' | 'activeSeconds' | 'pagesVisited'>,
  day: string): ReadingDayShare {
  if (session.byDay) return session.byDay[day] ?? { seconds: 0, pages: 0 };
  const parts = splitByLocalDay(session.startedAt, Math.max(session.endedAt, session.startedAt + 1));
  const total = parts.reduce((sum, { ms }) => sum + ms, 0);
  const ms = parts.find((part) => part.day === day)?.ms ?? 0;
  const ratio = total > 0 ? ms / total : 0;
  return { seconds: session.activeSeconds * ratio, pages: Math.round(session.pagesVisited * ratio) };
}

/** What has been read on `day`: stored sessions plus the one still running. */
export function dailyProgress(sessions: readonly ReadingSession[], live: LiveSession | undefined, day: string) {
  let seconds = 0;
  let pages = 0;
  for (const session of sessions) {
    const share = dayShare(session, day);
    seconds += share.seconds;
    pages += share.pages;
  }
  if (live) {
    const share = live.byDay[day];
    if (share) {
      seconds += share.seconds;
      pages += share.pages;
    }
  }
  return { seconds, pages };
}

/** 0–1 progress towards today's goal, or undefined when no goal is set. */
export function goalRatio(goal: ReadingGoal, progress: { seconds: number; pages: number }): number | undefined {
  if (goal.kind === 'off') return undefined;
  const done = goal.kind === 'minutes' ? progress.seconds / 60 : progress.pages;
  return Math.min(1, Math.max(0, done / Math.max(1, goal.target)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const finiteNumber = (value: unknown, min = 0) => typeof value === 'number' && Number.isFinite(value) && value >= min;

export function sanitizeGoal(raw: unknown): ReadingGoal {
  if (!isRecord(raw)) return DEFAULT_GOAL;
  const kind = raw.kind === 'minutes' || raw.kind === 'pages' || raw.kind === 'off' ? raw.kind : 'off';
  const limits = GOAL_LIMITS[kind === 'pages' ? 'pages' : 'minutes'];
  const target = finiteNumber(raw.target) ? Math.round(raw.target as number) : DEFAULT_GOAL.target;
  return { kind, target: Math.min(limits.max, Math.max(limits.min, target)) };
}

export function sanitizeSession(raw: unknown): ReadingSession | undefined {
  if (!isRecord(raw)) return undefined;
  const { id, documentId, documentName, startedAt, endedAt, activeSeconds, pagesVisited, annotationsCreated } = raw;
  if (typeof id !== 'string' || !id || typeof documentId !== 'string' || !documentId) return undefined;
  if (!finiteNumber(startedAt) || !finiteNumber(endedAt) || !finiteNumber(activeSeconds)) return undefined;
  const words = Array.isArray(raw.wordsSaved)
    ? [...new Set(raw.wordsSaved.filter((word): word is string => typeof word === 'string' && word.length > 0))]
      .slice(0, MAX_SESSION_WORDS)
    : [];
  let byDay: Record<string, ReadingDayShare> | undefined;
  if (isRecord(raw.byDay)) {
    byDay = {};
    for (const [day, share] of Object.entries(raw.byDay)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && isRecord(share) && finiteNumber(share.seconds) && finiteNumber(share.pages)) {
        byDay[day] = { seconds: share.seconds as number, pages: Math.round(share.pages as number) };
      }
    }
  }
  const highlight = typeof raw.firstHighlightText === 'string' ? trimHighlight(raw.firstHighlightText) : undefined;
  return {
    id, documentId,
    documentName: typeof documentName === 'string' ? documentName : '',
    startedAt: startedAt as number,
    endedAt: Math.max(startedAt as number, endedAt as number),
    activeSeconds: Math.round(activeSeconds as number),
    pagesVisited: finiteNumber(pagesVisited) ? Math.round(pagesVisited as number) : 0,
    annotationsCreated: finiteNumber(annotationsCreated) ? Math.round(annotationsCreated as number) : 0,
    wordsSaved: words,
    ...(typeof raw.finishedDocument === 'boolean' ? { finishedDocument: raw.finishedDocument } : {}),
    ...(highlight ? { firstHighlightText: highlight } : {}),
    ...(byDay ? { byDay } : {}),
  };
}

export function sanitizeSessions(raw: unknown): ReadingSession[] {
  if (!Array.isArray(raw)) return [];
  return mergeSessions([], raw.map(sanitizeSession).filter((session): session is ReadingSession => Boolean(session)));
}

/** Continuous-reading clock for the 20-20-20 eye-rest reminder. */
export const EYE_REST_RESET_MS = 5 * 60_000;
export const EYE_REST_SNOOZE_MS = 10 * 60_000;
export const EYE_REST_SECONDS = 20;

export function createEyeRestClock(intervalMinutes: number, start: number) {
  let continuousMs = 0;
  let dueAtMs = intervalMinutes * 60_000;
  let lastAt = start;
  let inactiveSince: number | undefined;
  return {
    /** Feeds elapsed time; returns true once the reader has read continuously long enough. */
    advance(at: number, active: boolean): boolean {
      const elapsed = Math.max(0, at - lastAt);
      lastAt = at;
      if (active) {
        inactiveSince = undefined;
        continuousMs += elapsed;
      } else {
        inactiveSince ??= at - elapsed;
        if (at - inactiveSince >= EYE_REST_RESET_MS) {
          continuousMs = 0;
          dueAtMs = intervalMinutes * 60_000;
        }
      }
      return intervalMinutes > 0 && continuousMs >= dueAtMs;
    },
    /** The reminder was shown and closed: start counting again. */
    rested() {
      continuousMs = 0;
      dueAtMs = intervalMinutes * 60_000;
    },
    snooze() {
      dueAtMs = continuousMs + EYE_REST_SNOOZE_MS;
    },
    continuousSeconds: () => continuousMs / 1000,
  };
}
