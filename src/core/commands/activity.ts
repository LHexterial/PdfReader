import { openLibrary } from '../../store/libraryView';
import { dayDate, dayKey, dayRows, withDays } from '../calendar/month';
import { readingStatsStorage } from '../storage/db';
import { CommandError } from './types';
import type { Command } from './types';

const isDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = dayDate(value);
  return dayKey(date.getFullYear(), date.getMonth(), date.getDate()) === value;
};

/** `reading_activity` · the days read between two local dates, both included. Reads this device's sessions only. */
export const readingActivity: Command = {
  async run(args) {
    if (args === undefined) return;
    const { from, to } = args as { from?: unknown; to?: unknown };
    if (!isDay(from) || !isDay(to) || from > to) throw new CommandError('invalid', 'from, to');
    const sessions = withDays(await readingStatsStorage.readSessions());
    const dates = new Set(sessions.flatMap(({ byDay }) => Object.keys(byDay!)).filter(date => date >= from && date <= to));
    return [...dates].sort().flatMap(date => {
      const documents = dayRows(sessions, date).map(({ documentId, name, seconds, pages }) => ({ documentId, name, seconds, pages }));
      return documents.length ? [{ date, documents, seconds: documents.reduce((sum, row) => sum + row.seconds, 0),
        pages: documents.reduce((sum, row) => sum + row.pages, 0) }] : [];
    });
  },
};

/** `open_reading_calendar` · the calendar lives in the Library, so a reader with a document open goes there first. */
export const openReadingCalendar: Command = {
  async run() {
    openLibrary({ panel: 'calendar' });
    window.dispatchEvent(new CustomEvent('lexipdf:open-desk'));
  },
};
