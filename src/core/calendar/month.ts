import type { BuildCalendarMonth, CalendarDay, WeekStartFor } from '../phase29Contracts';
import { splitByLocalDay } from '../reading/session';
import type { ReadingSession } from '../../types';

const pad = (value: number) => String(value).padStart(2, '0');

/** `month` counts from 0 here and below, as in `Date`. */
export const dayKey = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
/** Local noon, which exists on every day in every time zone. */
export function dayDate(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

/** R19 · the locale's first weekday, as `Date.getDay()` counts. */
export const weekStartFor: WeekStartFor = locale => {
  const fallback = locale.startsWith('zh') ? 1 : 0;
  try {
    const info = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number };
    };
    const first = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay;
    return first === 7 ? 0 : first === 1 || first === 6 ? first : fallback;
  } catch {
    return fallback;
  }
};

// Under 15 minutes, under 45, under 90, and from 90.
function stepOf({ seconds, documents }: Pick<CalendarDay, 'seconds' | 'documents'>): CalendarDay['step'] {
  if (!documents.length) return 0;
  return seconds < 900 ? 1 : seconds < 2700 ? 2 : seconds < 5400 ? 3 : 4;
}

/** R18 · one month from the sessions' own day shares, which already split at midnight. Null cells lie outside it. */
export const buildCalendarMonth: BuildCalendarMonth = (sessions, year, month, weekStart) => {
  const prefix = dayKey(year, month, 1).slice(0, 8);
  const days = Array.from({ length: daysInMonth(year, month) }, (_, i): CalendarDay =>
    ({ date: prefix + pad(i + 1), seconds: 0, pages: 0, documents: [], step: 0 }));
  const documents = new Set<string>();
  for (const { documentId, byDay } of sessions) {
    for (const date in byDay) {
      const day = date.startsWith(prefix) ? days[Number(date.slice(8)) - 1] : undefined;
      if (!day) continue;
      const { seconds, pages } = byDay[date];
      if (!(seconds > 0 || pages > 0)) continue;
      day.seconds += seconds;
      day.pages += pages;
      if (!day.documents.includes(documentId)) day.documents.push(documentId);
      documents.add(documentId);
    }
  }
  let totalSeconds = 0;
  for (const day of days) {
    day.step = stepOf(day);
    totalSeconds += day.seconds;
  }
  const lead = (new Date(year, month, 1).getDay() - weekStart + 7) % 7;
  const cells: (CalendarDay | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  return {
    year, month, weekStart, totalSeconds, documents: documents.size,
    weeks: Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7)),
  };
};

/** Sessions from before day shares existed get them in proportion to the clock, as the reading goal counts them. */
export function withDays(sessions: readonly ReadingSession[]): ReadingSession[] {
  return sessions.map(session => {
    if (session.byDay) return session;
    const parts = splitByLocalDay(session.startedAt, Math.max(session.endedAt, session.startedAt + 1));
    const total = parts.reduce((sum, { ms }) => sum + ms, 0);
    return { ...session, byDay: Object.fromEntries(parts.map(({ day, ms }) =>
      [day, { seconds: session.activeSeconds * ms / total, pages: Math.round(session.pagesVisited * ms / total) }])) };
  });
}

export interface DayRow { documentId: string; name: string; start: number; end: number; seconds: number; pages: number }

/** The documents read on one day, in the order they were started. Times stop at the day's own midnights. */
export function dayRows(sessions: readonly ReadingSession[], date: string): DayRow[] {
  const midnight = dayDate(date).setHours(0, 0, 0, 0);
  const next = new Date(midnight).setHours(24, 0, 0, 0);
  const rows = new Map<string, DayRow>();
  for (const { documentId, documentName, startedAt, endedAt, byDay } of sessions) {
    const share = byDay?.[date];
    if (!share || !(share.seconds > 0 || share.pages > 0)) continue;
    const start = Math.max(startedAt, midnight), end = Math.min(endedAt, next);
    const row = rows.get(documentId);
    if (!row) rows.set(documentId, { documentId, name: documentName, start, end, seconds: share.seconds, pages: share.pages });
    else {
      row.start = Math.min(row.start, start);
      row.end = Math.max(row.end, end);
      row.seconds += share.seconds;
      row.pages += share.pages;
    }
  }
  return [...rows.values()].sort((a, b) => a.start - b.start);
}

/** The last day a document was read. */
export function lastReadDay(sessions: readonly ReadingSession[], documentId: string): string | undefined {
  let last: string | undefined;
  for (const session of sessions) {
    if (session.documentId !== documentId) continue;
    for (const [date, { seconds, pages }] of Object.entries(session.byDay ?? {})) {
      if ((seconds > 0 || pages > 0) && (!last || date > last)) last = date;
    }
  }
  return last;
}
