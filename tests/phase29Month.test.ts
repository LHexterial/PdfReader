import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { buildCalendarMonth, dayRows, daysInMonth, lastReadDay, weekStartFor, withDays } from '../src/core/calendar/month';
import { readingActivity } from '../src/core/commands/activity';
import { readingStatsStorage } from '../src/core/storage/db';
import type { ReadingSession } from '../src/types';
import { budget } from './budget';

const session = (documentId: string, startedAt: Date, minutes: number, byDay?: ReadingSession['byDay']): ReadingSession => ({
  id: documentId + +startedAt, documentId, documentName: documentId + '.pdf', startedAt: +startedAt,
  endedAt: +startedAt + minutes * 60_000, activeSeconds: minutes * 60, pagesVisited: 4, annotationsCreated: 0, wordsSaved: [], byDay,
});
const day = (date: string, minutes: number, pages = 1) => ({ [date]: { seconds: minutes * 60, pages } });
const cells = (month: ReturnType<typeof buildCalendarMonth>) => month.weeks.flat().filter(cell => cell !== null);

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('starts the week where the locale does, with a fallback when the browser cannot tell', () => {
  expect(weekStartFor('en')).toBe(0);
  expect(weekStartFor('zh-CN')).toBe(1);
  expect(weekStartFor('en-GB')).toBe(1);
  const prototype = Intl.Locale.prototype as { getWeekInfo?: unknown };
  const { getWeekInfo } = prototype;
  try {
    prototype.getWeekInfo = undefined;
    expect([weekStartFor('en'), weekStartFor('zh-CN')]).toEqual([0, 1]);
    prototype.getWeekInfo = () => ({ firstDay: 6 });
    expect(weekStartFor('en')).toBe(6);
  } finally { prototype.getWeekInfo = getWeekInfo; }
});

it('pads whole weeks and dates every cell in order, for each week start', () => {
  for (const weekStart of [0, 1, 6] as const) {
    for (let i = 0; i < 30; i++) {
      const year = 2024 + Math.floor(i / 12), index = i % 12;
      const month = buildCalendarMonth([], year, index, weekStart);
      expect(month.weeks.every(week => week.length === 7)).toBe(true);
      expect(month.weeks.length).toBeLessThanOrEqual(6);
      expect(cells(month)).toHaveLength(daysInMonth(year, index));
      month.weeks.forEach(week => week.forEach((cell, column) => {
        if (cell) expect(new Date(cell.date + 'T12:00').getDay()).toBe((weekStart + column) % 7);
      }));
      expect(month).toMatchObject({ totalSeconds: 0, documents: 0 });
    }
  }
});

it('sizes dots at 15, 45 and 90 minutes and counts each document once', () => {
  const at = new Date(2026, 11, 1, 9);
  const minutes = [0.2, 14.9, 15, 44, 45, 89, 90, 300];
  const sessions = minutes.map((m, i) => session('d' + i % 3, at, m, day(`2026-12-0${i + 1}`, m)));
  sessions.push(session('d0', at, 10, day('2026-12-01', 10)), session('x', at, 5, day('2026-11-30', 5)),
    session('none', at, 0, { '2026-12-20': { seconds: 0, pages: 0 } }));
  const month = buildCalendarMonth(sessions, 2026, 11, 1);
  expect(cells(month).slice(0, 9).map(cell => cell.step)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 0]);
  expect(cells(month)[0]).toMatchObject({ documents: ['d0'], pages: 2, seconds: 612 });
  expect(cells(month)[19]).toMatchObject({ documents: [], step: 0 });
  expect(month.documents).toBe(3);
});

it('splits a session at midnight by its day shares, also across a clock change', () => {
  vi.stubEnv('TZ', 'America/New_York');
  // Clocks went forward on 8 March 2026, so that day has 23 hours.
  const late = session('a', new Date(2026, 2, 7, 23, 40), 40, { ...day('2026-03-07', 18, 5), ...day('2026-03-08', 20, 6) });
  const month = buildCalendarMonth([late], 2026, 2, 0);
  expect(cells(month).filter(cell => cell.step).map(cell => [cell.date, cell.seconds])).toEqual([['2026-03-07', 1080], ['2026-03-08', 1200]]);
  const [before] = dayRows([late], '2026-03-07'), [after] = dayRows([late], '2026-03-08');
  const midnight = +new Date(2026, 2, 8);
  expect(before).toMatchObject({ start: late.startedAt, end: midnight, pages: 5 });
  expect(after).toMatchObject({ start: midnight, end: late.endedAt, pages: 6 });
  const evening = session('b', new Date(2026, 2, 8, 23, 30), 60, { ...day('2026-03-08', 30), ...day('2026-03-09', 30) });
  expect(dayRows([evening], '2026-03-08')[0].end).toBe(+new Date(2026, 2, 9));
});

it('lists a day by document in reading order, and finds the last day of one', () => {
  const sessions = [
    session('b', new Date(2026, 11, 17, 21), 10, day('2026-12-17', 10, 3)),
    session('a', new Date(2026, 11, 17, 14), 20, day('2026-12-17', 20, 4)),
    session('b', new Date(2026, 11, 17, 8), 5, day('2026-12-17', 5, 1)),
    session('a', new Date(2026, 11, 3, 8), 5, day('2026-12-03', 5, 1)),
  ];
  expect(dayRows(sessions, '2026-12-17').map(({ documentId, seconds, pages }) => [documentId, seconds, pages]))
    .toEqual([['b', 900, 4], ['a', 1200, 4]]);
  expect(lastReadDay(sessions, 'a')).toBe('2026-12-17');
  expect(lastReadDay(sessions, 'missing')).toBeUndefined();
});

it('gives sessions without day shares the same days as the reading goal', () => {
  const old = withDays([session('a', new Date(2026, 4, 5, 23, 30), 60)]);
  expect(old[0].byDay).toEqual({ '2026-05-05': { seconds: 1800, pages: 2 }, '2026-05-06': { seconds: 1800, pages: 2 } });
});

it('builds a month over 5,000 sessions within 5 ms', () => {
  const sessions = Array.from({ length: 5000 }, (_, i) => {
    const at = new Date(2025, 0, 1 + i % 700, 10);
    const date = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    return session('d' + i % 300, at, 20, day(date, 20));
  });
  const times = Array.from({ length: 15 }, () => {
    const start = performance.now();
    buildCalendarMonth(sessions, 2026, 5, 1);
    return performance.now() - start;
  }).sort((a, b) => a - b);
  expect(times[7]).toBeLessThanOrEqual(budget(5));
});

it('answers reading_activity from this device, both ends included, and refuses bad dates', async () => {
  vi.spyOn(readingStatsStorage, 'readSessions').mockResolvedValue([
    session('a', new Date(2026, 11, 1, 8), 5, day('2026-12-01', 5, 1)),
    session('b', new Date(2026, 11, 3, 8), 10, day('2026-12-03', 10, 2)),
    session('b', new Date(2026, 11, 4, 8), 10, day('2026-12-04', 10, 2)),
  ]);
  const run = (args: unknown) => readingActivity.run(args, { locale: 'en' });
  expect(await run({ from: '2026-12-01', to: '2026-12-03' })).toEqual([
    { date: '2026-12-01', seconds: 300, pages: 1, documents: [{ documentId: 'a', name: 'a.pdf', seconds: 300, pages: 1 }] },
    { date: '2026-12-03', seconds: 600, pages: 2, documents: [{ documentId: 'b', name: 'b.pdf', seconds: 600, pages: 2 }] },
  ]);
  for (const args of [{ from: '2026-12-03', to: '2026-12-01' }, { from: '2026-02-30', to: '2026-03-01' }, { from: 'x', to: 'y' }, {}]) {
    await expect(run(args)).rejects.toMatchObject({ code: 'invalid' });
  }
});
