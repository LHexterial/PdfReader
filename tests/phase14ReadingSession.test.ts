// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACTIVE_WINDOW_MS, appendSession, createEyeRestClock, createSessionTracker, dailyProgress, EYE_REST_RESET_MS,
  EYE_REST_SNOOZE_MS, goalRatio, IDLE_END_MS, localDayKey, MAX_HIGHLIGHT_CHARS, MAX_SESSION_WORDS, MAX_STORED_SESSIONS,
  mergeSessions, sanitizeGoal, sanitizeSessions, splitByLocalDay, SWITCH_GRACE_MS,
} from '../src/core/reading/session';
import type { SessionContext, SessionEndReason } from '../src/core/reading/session';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase, readingStatsStorage } from '../src/core/storage/db';
import { resetReadingPaceForTests } from '../src/store/readingPace';
import {
  getReadingRhythm, recordFinishedSession, reloadReadingRhythm, resetReadingRhythmForTests, selectGoalProgress,
} from '../src/store/useReadingSessionStore';
import type { ReadingSession } from '../src/types';

const MINUTE = 60_000;
const T0 = new Date(2026, 11, 7, 9, 0, 0).getTime();
const reading: SessionContext = { documentId: 'doc-a', documentName: 'A.pdf', readerVisible: true, pageVisible: true, page: 1 };

function harness() {
  const ended: Array<{ session: ReadingSession; reason: SessionEndReason }> = [];
  const dwells: number[] = [];
  let id = 0;
  const tracker = createSessionTracker({
    now: () => T0, createId: () => `s${++id}`,
    onEnd: (session, reason) => ended.push({ session, reason }),
    onPageDwell: (seconds) => dwells.push(seconds),
  });
  return { tracker, ended, dwells };
}

/** Keeps the reader active from `from` to `to`, with input every 30 seconds. */
function readFor(tracker: ReturnType<typeof harness>['tracker'], from: number, to: number) {
  for (let at = from; at <= to; at += 30_000) tracker.noteActivity(at);
}

function session(patch: Partial<ReadingSession> = {}): ReadingSession {
  return {
    id: 'one', documentId: 'doc', documentName: 'Doc.pdf', startedAt: T0, endedAt: T0 + 10 * MINUTE,
    activeSeconds: 600, pagesVisited: 4, annotationsCreated: 1, wordsSaved: ['lucid'], ...patch,
  };
}

beforeEach(async () => {
  localStorage.clear();
  resetReadingRhythmForTests();
  resetReadingPaceForTests();
  const db = await getDatabase();
  await Promise.all(['documents', 'documentBlobs', 'settings', 'annotations', 'bookmarks', 'vocab'].map((store) =>
    db.clear(store as 'documents')));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 14 reading session state machine', () => {
  it('starts on the first activity after a document opens and counts only active, visible time', () => {
    const { tracker } = harness();
    tracker.setContext({ ...reading, documentId: undefined, readerVisible: false }, T0);
    expect(tracker.live()).toBeUndefined();
    // Bringing a document to the front counts as reading activity.
    tracker.setContext(reading, T0);
    expect(tracker.live()).toMatchObject({ documentId: 'doc-a', startedAt: T0, pagesVisited: 1 });
    expect(tracker.isActive(T0 + ACTIVE_WINDOW_MS)).toBe(true);
    expect(tracker.isActive(T0 + ACTIVE_WINDOW_MS + 1)).toBe(false);

    readFor(tracker, T0, T0 + 4 * MINUTE);
    tracker.tick(T0 + 4 * MINUTE);
    expect(tracker.live()!.activeSeconds).toBeCloseTo(240);
    // Four quiet minutes after the last input add only the 90-second activity window.
    tracker.tick(T0 + 8 * MINUTE);
    expect(tracker.live()!.activeSeconds).toBeCloseTo(240 + 90);

    // A hidden page is never active, even right after input.
    tracker.noteActivity(T0 + 9 * MINUTE);
    tracker.setContext({ ...reading, pageVisible: false }, T0 + 9 * MINUTE);
    expect(tracker.isActive(T0 + 9 * MINUTE)).toBe(false);
    tracker.tick(T0 + 10 * MINUTE);
    expect(tracker.live()!.activeSeconds).toBeCloseTo(330);
  });

  it('ends after 15 idle minutes, dated at the last activity', () => {
    const { tracker, ended } = harness();
    tracker.setContext(reading, T0);
    readFor(tracker, T0, T0 + 6 * MINUTE);
    tracker.setContext({ ...reading, page: 2 }, T0 + 6 * MINUTE);
    tracker.setContext({ ...reading, page: 3 }, T0 + 6 * MINUTE);
    tracker.tick(T0 + 6 * MINUTE + IDLE_END_MS - 1);
    expect(ended).toHaveLength(0);
    tracker.tick(T0 + 6 * MINUTE + IDLE_END_MS);
    expect(ended).toHaveLength(1);
    expect(ended[0].reason).toBe('idle');
    expect(ended[0].session).toMatchObject({
      documentId: 'doc-a', documentName: 'A.pdf', startedAt: T0, endedAt: T0 + 6 * MINUTE, pagesVisited: 3,
      activeSeconds: 6 * 60 + 90,
    });
    // The next input starts a new session.
    tracker.noteActivity(T0 + 30 * MINUTE);
    expect(tracker.live()!.startedAt).toBe(T0 + 30 * MINUTE);
  });

  it('continues the same session when the reader comes back within five minutes, and ends it after that', () => {
    const { tracker, ended } = harness();
    tracker.setContext(reading, T0);
    readFor(tracker, T0, T0 + 3 * MINUTE);
    const docB = { ...reading, documentId: 'doc-b', documentName: 'B.pdf' };
    tracker.setContext(docB, T0 + 3 * MINUTE);
    expect(tracker.live()!.documentId).toBe('doc-b');
    expect(tracker.suspendedCount()).toBe(1);
    readFor(tracker, T0 + 3 * MINUTE, T0 + 7 * MINUTE);
    tracker.setContext(reading, T0 + 7 * MINUTE);
    expect(tracker.live()).toMatchObject({ documentId: 'doc-a', startedAt: T0 });
    expect(ended).toHaveLength(0);

    // Away from A for longer than the grace period ends A, dated at its last activity.
    tracker.setContext(docB, T0 + 8 * MINUTE);
    readFor(tracker, T0 + 8 * MINUTE, T0 + 8 * MINUTE + SWITCH_GRACE_MS + 30_000);
    const finished = ended.find(({ session }) => session.documentId === 'doc-a');
    expect(finished?.reason).toBe('switched');
    expect(finished?.session.endedAt).toBe(T0 + 7 * MINUTE);
    tracker.setContext(reading, T0 + 20 * MINUTE);
    expect(tracker.live()).toMatchObject({ documentId: 'doc-a', startedAt: T0 + 20 * MINUTE });
  });

  it('ends at once when the document closes or the reader returns to the desk', () => {
    const { tracker, ended } = harness();
    tracker.setContext(reading, T0);
    readFor(tracker, T0, T0 + 2 * MINUTE);
    tracker.closeDocument('doc-a', T0 + 2 * MINUTE + 5000);
    expect(ended.map(({ reason }) => reason)).toEqual(['closed']);
    expect(ended[0].session.endedAt).toBe(T0 + 2 * MINUTE + 5000);

    tracker.setContext({ ...reading, documentId: undefined }, T0 + 2 * MINUTE + 5000);
    tracker.setContext(reading, T0 + 3 * MINUTE);
    expect(tracker.live()!.startedAt).toBe(T0 + 3 * MINUTE);
    tracker.setContext({ ...reading, readerVisible: false }, T0 + 4 * MINUTE);
    expect(ended.map(({ reason }) => reason)).toEqual(['closed', 'desk']);
  });

  it('records annotations, the first highlight (cut to 240 characters) and up to 50 distinct saved words', () => {
    const { tracker, ended } = harness();
    tracker.setContext(reading, T0);
    tracker.noteAnnotation();
    tracker.noteAnnotation('x'.repeat(400));
    tracker.noteAnnotation('A later highlight');
    for (let index = 0; index < 60; index++) tracker.noteWord(`word${index % 55}`);
    tracker.noteWord('word0');
    tracker.endAll('closed', T0 + MINUTE);
    const [{ session: done }] = ended;
    expect(done.annotationsCreated).toBe(3);
    expect(done.firstHighlightText).toHaveLength(MAX_HIGHLIGHT_CHARS);
    expect(done.firstHighlightText!.endsWith('…')).toBe(true);
    expect(done.wordsSaved).toHaveLength(MAX_SESSION_WORDS);
    expect(new Set(done.wordsSaved).size).toBe(MAX_SESSION_WORDS);
  });

  it('produces the page dwell samples for the Phase 11 pace from the same clock', () => {
    const { tracker, dwells } = harness();
    tracker.setContext(reading, T0);
    tracker.setContext({ ...reading, page: 2 }, T0 + 40_000);
    tracker.setContext({ ...reading, pageVisible: false, page: 2 }, T0 + 60_000);
    tracker.setContext({ ...reading, page: 2 }, T0 + 10 * MINUTE);
    tracker.setContext({ ...reading, page: 3 }, T0 + 10 * MINUTE + 15_000);
    // Hidden time is not reading time.
    expect(dwells).toEqual([40, 35]);
  });

  it('drops sessions under a minute, stores the rest device-locally and keeps the newest 200', async () => {
    recordFinishedSession(session({ id: 'short', activeSeconds: 59 }), 'closed', true);
    expect(getReadingRhythm().sessions).toEqual([]);
    expect(getReadingRhythm().endCard).toBeUndefined();
    recordFinishedSession(session({ id: 'kept', activeSeconds: 60 }), 'closed', true);
    expect(getReadingRhythm().sessions.map(({ id }) => id)).toEqual(['kept']);
    await vi.waitFor(async () => expect((await readingStatsStorage.readSessions()).map(({ id }) => id)).toEqual(['kept']));

    let list: ReadingSession[] = [];
    for (let index = 0; index < MAX_STORED_SESSIONS + 15; index++) {
      list = appendSession(list, session({ id: `s${index}`, endedAt: T0 + index }));
    }
    expect(list).toHaveLength(MAX_STORED_SESSIONS);
    expect(list[0].id).toBe('s15');
    expect(list.at(-1)!.id).toBe(`s${MAX_STORED_SESSIONS + 14}`);
    expect(mergeSessions(list, [session({ id: 'late', endedAt: T0 + 10_000 })]).at(-1)!.id).toBe('late');
    await readingStatsStorage.writeSessions(list);
    await readingStatsStorage.addSessions([session({ id: 'one-more', endedAt: T0 + 99_999 })]);
    const stored = await readingStatsStorage.readSessions();
    expect(stored).toHaveLength(MAX_STORED_SESSIONS);
    expect(stored.at(-1)!.id).toBe('one-more');
  });

  it('keeps a session that ended while the page was closing', async () => {
    const waiting = () => localStorage.getItem('lexipdf:ended-sessions');
    await readingStatsStorage.writeSessions([session({ id: 'before' })]);
    // The page goes away before the write: only the synchronous part of the call runs.
    const write = vi.spyOn(readingStatsStorage, 'addSessions').mockReturnValue(new Promise(() => undefined));
    void readingStatsStorage.addEnded(session({ id: 'first', endedAt: T0 + 1e6 }));
    void readingStatsStorage.addEnded(session({ id: 'second', endedAt: T0 + 2e6 }));
    expect(waiting()).toContain('second');
    write.mockRestore();
    expect((await readingStatsStorage.readSessions()).map(({ id }) => id)).toEqual(['before', 'first', 'second']);
    expect(waiting()).toBeNull();
    expect((await readingStatsStorage.readSessions()).map(({ id }) => id)).toEqual(['before', 'first', 'second']);
    // Replacing the statistics from a backup leaves nothing behind to add back.
    localStorage.setItem('lexipdf:ended-sessions', JSON.stringify([session({ id: 'old' })]));
    await readingStatsStorage.writeSessions([]);
    expect(await readingStatsStorage.readSessions()).toEqual([]);
  });

  it('sanitizes stored sessions and goals', () => {
    expect(sanitizeGoal({ kind: 'minutes', target: 999 })).toEqual({ kind: 'minutes', target: 180 });
    expect(sanitizeGoal({ kind: 'pages', target: 0 })).toEqual({ kind: 'pages', target: 1 });
    expect(sanitizeGoal('nope')).toEqual({ kind: 'off', target: 20 });
    expect(sanitizeSessions([session(), { id: 3 }, null, session({ id: 'two', wordsSaved: ['a', 'a', 5 as unknown as string] })])
      .map(({ id, wordsSaved }) => [id, wordsSaved])).toEqual([['one', ['lucid']], ['two', ['a']]]);
  });
});

describe('Phase 14 daily goal', () => {
  it('splits active time at local midnight and counts it towards the right day', () => {
    const lateNight = new Date(2026, 11, 7, 23, 50).getTime();
    const { tracker, ended } = harness();
    tracker.setContext(reading, lateNight);
    readFor(tracker, lateNight, lateNight + 20 * MINUTE);
    tracker.setContext({ ...reading, page: 2 }, lateNight + 20 * MINUTE);
    tracker.tick(lateNight + 20 * MINUTE);
    const live = tracker.live()!;
    const before = localDayKey(lateNight);
    const after = localDayKey(lateNight + 20 * MINUTE);
    expect(before).not.toBe(after);
    expect(live.byDay[before].seconds).toBeCloseTo(600);
    expect(live.byDay[after].seconds).toBeCloseTo(600);
    expect(live.byDay[before].pages).toBe(1);
    expect(live.byDay[after].pages).toBe(1);

    tracker.endAll('closed', lateNight + 20 * MINUTE);
    const [{ session: done }] = ended;
    expect(dailyProgress([done], undefined, after)).toEqual({ seconds: 600, pages: 1 });
    // Several sessions on one day add up, the running one included.
    const morning = session({ id: 'm', byDay: { [after]: { seconds: 300, pages: 2 } } });
    expect(dailyProgress([done, morning], live, after).seconds).toBeCloseTo(1500);
    // Old records without a split are prorated by their wall-clock overlap.
    const legacy = session({ id: 'legacy', startedAt: lateNight, endedAt: lateNight + 20 * MINUTE, activeSeconds: 1200, pagesVisited: 4 });
    expect(dailyProgress([legacy], undefined, after)).toEqual({ seconds: 600, pages: 2 });
    expect(splitByLocalDay(lateNight, lateNight + 20 * MINUTE).map(({ ms }) => ms)).toEqual([10 * MINUTE, 10 * MINUTE]);
  });

  it('reports progress as a ratio, celebrating the goal only once a day', () => {
    expect(goalRatio({ kind: 'off', target: 20 }, { seconds: 9999, pages: 9 })).toBeUndefined();
    expect(goalRatio({ kind: 'minutes', target: 20 }, { seconds: 600, pages: 0 })).toBe(0.5);
    expect(goalRatio({ kind: 'pages', target: 10 }, { seconds: 0, pages: 40 })).toBe(1);

    const today = localDayKey(Date.now());
    resetReadingRhythmForTests({ goal: { kind: 'minutes', target: 10 }, today });
    recordFinishedSession(session({ id: 'a', byDay: { [today]: { seconds: 300, pages: 2 } } }), 'closed', false);
    expect(selectGoalProgress().ratio).toBe(0.5);
    expect(getReadingRhythm().goalGlow).toBe(0);
    recordFinishedSession(session({ id: 'b', byDay: { [today]: { seconds: 300, pages: 2 } } }), 'closed', false);
    expect(selectGoalProgress().reached).toBe(true);
    expect(getReadingRhythm().goalGlow).toBe(1);
    expect(localStorage.getItem('lexipdf-goal-done-day')).toBe(today);
    recordFinishedSession(session({ id: 'c', byDay: { [today]: { seconds: 300, pages: 2 } } }), 'closed', false);
    expect(getReadingRhythm().goalGlow).toBe(1);
  });
});

describe('Phase 14 eye-rest clock', () => {
  it('counts continuous active reading, resets after five idle minutes, and snoozes for ten', () => {
    const clock = createEyeRestClock(20, 0);
    expect(clock.advance(19 * MINUTE, true)).toBe(false);
    // A short pause neither adds time nor resets the clock.
    expect(clock.advance(23 * MINUTE, false)).toBe(false);
    expect(clock.advance(24 * MINUTE, true)).toBe(true);
    clock.snooze();
    expect(clock.advance(24 * MINUTE + EYE_REST_SNOOZE_MS - 1000, true)).toBe(false);
    expect(clock.advance(24 * MINUTE + EYE_REST_SNOOZE_MS, true)).toBe(true);
    clock.rested();
    expect(clock.continuousSeconds()).toBe(0);
    clock.advance(40 * MINUTE, true);
    expect(clock.advance(40 * MINUTE + EYE_REST_RESET_MS, false)).toBe(false);
    expect(clock.continuousSeconds()).toBe(0);
    expect(createEyeRestClock(0, 0).advance(99 * MINUTE, true)).toBe(false);
  });
});

describe('Phase 14 reading statistics stay on this device', () => {
  const stored = [session({ id: 'local' })];

  it('leaves them out of sync snapshots and default backups, and includes them only when asked', async () => {
    await readingStatsStorage.writeSessions(stored);
    await readingStatsStorage.writeGoal({ kind: 'pages', target: 12 });

    const { snapshot } = await applyWorkspaceSync(null, Date.now());
    expect(snapshot.data).not.toHaveProperty('readingStats');
    expect(JSON.stringify(snapshot)).not.toContain('"local"');

    const plain = await createWorkspaceBackup();
    expect(plain.data).not.toHaveProperty('readingStats');
    expect(plain.appVersion).toBe('0.16.0');

    const opted = await createWorkspaceBackup({ includeReadingStats: true });
    expect(opted.data.readingStats).toEqual({ sessions: stored, goal: { kind: 'pages', target: 12 } });

    // Round trip: merge adds sessions without losing the device's own.
    const parsed = parseWorkspaceBackup(JSON.stringify({
      ...opted, data: { ...opted.data, readingStats: { sessions: [session({ id: 'imported', endedAt: T0 + 1 }), { bad: true }] } },
    }));
    expect(parsed.data.readingStats!.sessions.map(({ id }) => id)).toEqual(['imported']);
    const summary = await restoreWorkspaceBackup(parsed, 'merge');
    expect(summary.readingSessions).toBe(1);
    expect((await readingStatsStorage.readSessions()).map(({ id }) => id).sort()).toEqual(['imported', 'local']);
  });

  it.each([
    { mode: 'merge', ids: ['local', 'imported'] },
    { mode: 'replace', ids: ['imported'] },
  ] as const)('reloads live sessions and goal after a $mode restore', async ({ mode, ids }) => {
    const localGoal = { kind: 'pages', target: 12 } as const;
    const restoredGoal = { kind: 'minutes', target: 10 } as const;
    await readingStatsStorage.writeSessions(stored);
    await readingStatsStorage.writeGoal(localGoal);
    await reloadReadingRhythm();
    expect(getReadingRhythm()).toMatchObject({ sessions: stored, goal: localGoal });

    const backup = await createWorkspaceBackup();
    const imported = session({
      id: 'imported', endedAt: T0 + 10 * MINUTE + 1, byDay: { [localDayKey(Date.now())]: { seconds: 600, pages: 4 } },
    });
    await restoreWorkspaceBackup({
      ...backup, data: { ...backup.data, readingStats: { sessions: [imported], goal: restoredGoal } },
    }, mode);
    await reloadReadingRhythm();

    const rhythm = getReadingRhythm();
    expect(rhythm.sessions.map(({ id }) => id)).toEqual(ids);
    expect(rhythm).toMatchObject({ goal: restoredGoal, today: localDayKey(Date.now()), loaded: true, goalGlow: 1 });
    expect(selectGoalProgress().reached).toBe(true);
  });
});
