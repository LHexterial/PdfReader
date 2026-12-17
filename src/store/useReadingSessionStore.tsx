import { useEffect, useRef, useSyncExternalStore } from 'react';
import { pauseAutoScroll } from '../components/viewer/autoScrollState';
import { subscribeScrollActivity } from '../components/viewer/scrollActivity';
import { readingStatsStorage } from '../core/storage/db';
import {
  appendSession, createEyeRestClock, createSessionTracker, dailyProgress, DEFAULT_GOAL, END_CARD_MIN_SECONDS, FINISH_MIN_PAGES,
  goalRatio, localDayKey, mergeSessions, MIN_SAVED_ACTIVE_SECONDS, sanitizeGoal,
} from '../core/reading/session';
import type { LiveSession, SessionEndReason, SessionTracker } from '../core/reading/session';
import { normalizeVocabWord } from '../core/text/normalizeVocabWord';
import type { ReadingGoal, ReadingSession, RhythmPreferences } from '../types';
import { haptic } from '../utils/haptics';
import { recordPageDwell } from './readingPace';
import type { useReaderActions } from './useReaderStore';
import type { useAnnotationActions } from './useAnnotationStore';
import type { useVocabActions } from './useVocabStore';

/** How often the tracker accounts time, refreshes the goal ring and checks the eye-rest clock. */
export const RHYTHM_TICK_MS = 15_000;
/** Scroll and pointer streams are folded into one activity note per this interval. */
const ACTIVITY_THROTTLE_MS = 1000;
/** The eye-rest reminder waits this long after the goal glow so the two never stack. */
const GOAL_GLOW_QUIET_MS = 30_000;
const goalDoneKey = 'lexipdf-goal-done-day';

export interface ReadingRhythmState {
  sessions: ReadingSession[];
  loaded: boolean;
  goal: ReadingGoal;
  live?: LiveSession;
  /** The local day the numbers below refer to. */
  today: string;
  /** The finished session whose summary card is showing. */
  endCard?: ReadingSession;
  /** A session that ended while the reader was away; its card waits for their next action. */
  deferredEndCard?: ReadingSession;
  /** Bumps once when today's goal is reached, replaying the ring's glow. */
  goalGlow: number;
  goalGlowAt?: number;
  /** The day the goal was last celebrated, so it is celebrated only once a day. */
  goalDoneDay?: string;
  eyeRest?: { key: number; shownAt: number };
}

function readGoalDoneDay() {
  try {
    return window.localStorage.getItem(goalDoneKey) ?? undefined;
  } catch {
    return undefined;
  }
}

function initialState(): ReadingRhythmState {
  return {
    sessions: [], loaded: false, goal: DEFAULT_GOAL, today: localDayKey(Date.now()), goalGlow: 0,
    goalDoneDay: typeof window === 'undefined' ? undefined : readGoalDoneDay(),
  };
}

let state: ReadingRhythmState = initialState();
let loading: Promise<void> | undefined;
let eyeRestSequence = 0;
const listeners = new Set<() => void>();

function patch(change: Partial<ReadingRhythmState>) {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

function ensureLoaded() {
  loading ??= Promise.all([readingStatsStorage.readSessions(), readingStatsStorage.readGoal()]).then(([stored, goal]) => {
    // Sessions finished before the load completed are kept.
    let sessions = stored;
    for (const session of state.sessions) sessions = appendSession(sessions, session);
    patch({ sessions, goal: state.loaded ? state.goal : goal, loaded: true });
    refreshGoal();
  }).catch(() => patch({ loaded: true }));
  return loading;
}

/** Replace the saved statistics after a workspace backup has been restored. */
export function reloadReadingRhythm(): Promise<void> {
  const previousLoad = loading;
  loading = (async () => {
    await previousLoad?.catch(() => undefined);
    const before = state;
    const [stored, goal] = await Promise.all([readingStatsStorage.readSessions(), readingStatsStorage.readGoal()]);
    // Keep sessions finished and goal edits made while the reads were pending.
    const sessions = state.sessions === before.sessions
      ? stored
      : mergeSessions(stored, state.sessions.filter((session) => !before.sessions.includes(session)));
    const at = Date.now();
    patch({ sessions, goal: state.goal === before.goal ? goal : state.goal, today: localDayKey(at), loaded: true });
    refreshGoal(at);
  })();
  return loading;
}

function subscribe(listener: () => void) {
  void ensureLoaded();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getReadingRhythm = () => state;

export function useReadingRhythm(): ReadingRhythmState {
  return useSyncExternalStore(subscribe, getReadingRhythm, getReadingRhythm);
}

const getEndCard = () => state.endCard;
const getEyeRest = () => state.eyeRest;
const getGoal = () => state.goal;

export function useReadingEndCard() {
  return useSyncExternalStore(subscribe, getEndCard, getEndCard);
}

export function useReadingEyeRest() {
  return useSyncExternalStore(subscribe, getEyeRest, getEyeRest);
}

export function useReadingGoal() {
  return useSyncExternalStore(subscribe, getGoal, getGoal);
}

/** Today's progress towards the goal: undefined ratio when no goal is set. */
export function selectGoalProgress(snapshot: ReadingRhythmState = state) {
  const progress = dailyProgress(snapshot.sessions, snapshot.live, snapshot.today);
  const ratio = goalRatio(snapshot.goal, progress);
  return { goal: snapshot.goal, progress, ratio, reached: ratio !== undefined && ratio >= 1 };
}

export function useGoalProgress() {
  const snapshot = useReadingRhythm();
  return { ...selectGoalProgress(snapshot), glow: snapshot.goalGlow };
}

/** Celebrates the goal once per day, the first time today's progress reaches it. */
function refreshGoal(at = Date.now()) {
  const { reached } = selectGoalProgress();
  const today = localDayKey(at);
  if (!reached || state.goalDoneDay === today) return;
  try {
    window.localStorage.setItem(goalDoneKey, today);
  } catch { /* The ring still shows the goal is done. */ }
  patch({ goalDoneDay: today, goalGlow: state.goalGlow + 1, goalGlowAt: at });
  haptic('success');
}

export function setReadingGoal(goal: ReadingGoal) {
  const next = sanitizeGoal(goal);
  patch({ goal: next, loaded: true });
  void readingStatsStorage.writeGoal(next).catch(() => undefined);
  refreshGoal();
}

export function dismissSessionEndCard() {
  if (state.endCard || state.deferredEndCard) patch({ endCard: undefined, deferredEndCard: undefined });
}

function showEndCard(session: ReadingSession) {
  pauseAutoScroll();
  patch({ endCard: session, deferredEndCard: undefined, eyeRest: undefined });
}

/** Stores a finished session (if long enough) and queues its summary card. */
export function recordFinishedSession(
  session: ReadingSession, reason: SessionEndReason, showCard: boolean, reader?: TrackerOptions['reader'],
) {
  if (session.activeSeconds >= MIN_SAVED_ACTIVE_SECONDS) {
    patch({ sessions: appendSession(state.sessions, session) });
    if (session.finishedDocument && reader) {
      const { recents, state } = reader.getSnapshot();
      const meta = recents.find(doc => doc.id === session.documentId)
        ?? state.tabs.find(tab => tab.documentId === session.documentId)?.docMeta
        ?? (state.opened?.docMeta.id === session.documentId ? state.opened.docMeta : undefined);
      if (meta && meta.finishedAt === undefined) reader.patchDocumentMeta(session.documentId, { finishedAt: session.endedAt });
    }
    void readingStatsStorage.addSessions([session]).catch(() => undefined);
  }
  if (showCard && session.activeSeconds >= END_CARD_MIN_SECONDS) {
    // A session that ended while the reader was away waits for them; the eye-rest card makes way.
    if (reason === 'idle') patch({ deferredEndCard: session });
    else showEndCard(session);
  }
  refreshGoal();
}

/** Shows the card of a session that ended while the reader was away. */
function promoteDeferredCard() {
  if (state.deferredEndCard) showEndCard(state.deferredEndCard);
}

let eyeRestClosed: ((snooze: boolean) => void) | undefined;

export function closeEyeRest(snooze = false) {
  if (!state.eyeRest) return;
  patch({ eyeRest: undefined });
  eyeRestClosed?.(snooze);
}

export function resetReadingRhythmForTests(change: Partial<ReadingRhythmState> = {}) {
  state = { ...initialState(), goalDoneDay: undefined, loaded: true, ...change };
  loading = Promise.resolve();
  eyeRestClosed = undefined;
  for (const listener of listeners) listener();
}

function sameLive(a: LiveSession | undefined, b: LiveSession | undefined) {
  if (!a || !b) return a === b;
  return a.documentId === b.documentId && a.startedAt === b.startedAt && a.pagesVisited === b.pagesVisited
    && Math.floor(a.activeSeconds) === Math.floor(b.activeSeconds);
}

interface TrackerOptions {
  reader?: Pick<ReturnType<typeof useReaderActions>, 'patchDocumentMeta' | 'getSnapshot'>;
  readerOpen: boolean;
  documentId?: string;
  documentName?: string;
  page?: number;
  /** Documents open in any tab; a document leaving this list ends its session. */
  openDocumentIds: readonly string[];
  annotations: ReturnType<typeof useAnnotationActions>;
  vocab: ReturnType<typeof useVocabActions>;
  rhythm: RhythmPreferences;
  /** See `firstFinishPage`. */
  finishPage?: number;
}

/**
 * Feeds the reading session tracker from the reader: which document is in front, input activity, page visibility,
 * new annotations and saved words. Also runs the eye-rest clock. Everything stays on this device.
 */
/**
 * The last page that would count as a first finish of this document, from its stored progress before this visit, or
 * undefined when it can't be finished for the first time (already finished, or too short to "finish", §WP4).
 * The caller reads the meta: importing the reader store here would make the two stores import each other, which
 * splits the shell into an extra preloaded chunk.
 */
export function firstFinishPage(meta: { lastPage: number; numPages: number } | undefined) {
  return meta && meta.numPages >= FINISH_MIN_PAGES && meta.lastPage < meta.numPages ? meta.numPages : undefined;
}

export function useReadingSessionTracker({
  reader, readerOpen, documentId, documentName, page, finishPage, openDocumentIds, annotations, vocab, rhythm,
}: TrackerOptions) {
  const tracker = useRef<SessionTracker>(null);
  const eyeRestClock = useRef<ReturnType<typeof createEyeRestClock> | null>(null);
  const rhythmRef = useRef(rhythm);
  rhythmRef.current = rhythm;
  const unloading = useRef(false);
  tracker.current ??= createSessionTracker({
    onEnd: (session, reason) => recordFinishedSession(session, reason, rhythmRef.current.endCard && !unloading.current, reader),
    onPageDwell: (seconds, at) => recordPageDwell(seconds, at),
  });
  // Only real changes reach subscribers, so the goal ring re-renders at most once per tick or page turn.
  const publishLive = () => {
    const live = tracker.current!.live();
    const today = localDayKey(Date.now());
    if (today !== state.today || !sameLive(live, state.live)) patch({ live, today });
    refreshGoal();
  };

  useEffect(() => {
    tracker.current!.setContext({
      documentId: readerOpen ? documentId : undefined, documentName, readerVisible: readerOpen,
      pageVisible: document.visibilityState === 'visible', page, finishPage,
    });
    publishLive();
  }, [readerOpen, documentId, documentName, page, finishPage]);

  const previousOpen = useRef<readonly string[]>(openDocumentIds);
  const openKey = openDocumentIds.join('\n');
  useEffect(() => {
    const open = new Set(openDocumentIds);
    for (const id of previousOpen.current) if (!open.has(id)) tracker.current!.closeDocument(id);
    previousOpen.current = openDocumentIds;
    publishLive();
  }, [openKey]);

  // Eye rest: continuous active reading, checked on every tick.
  const eyeRestMinutes = rhythm.eyeRest;
  useEffect(() => {
    if (!eyeRestMinutes) {
      closeEyeRest();
      return;
    }
    const clock = createEyeRestClock(eyeRestMinutes, Date.now());
    eyeRestClock.current = clock;
    eyeRestClosed = (snooze) => (snooze ? clock.snooze() : clock.rested());
    const check = () => {
      const at = Date.now();
      const active = tracker.current!.isActive(at);
      const due = clock.advance(at, active);
      if (!active || !due || state.eyeRest) return;
      const glowing = state.goalGlowAt !== undefined && at - state.goalGlowAt < GOAL_GLOW_QUIET_MS;
      if (state.endCard || state.deferredEndCard || glowing) return;
      pauseAutoScroll();
      patch({ eyeRest: { key: ++eyeRestSequence, shownAt: at } });
    };
    const timer = window.setInterval(check, RHYTHM_TICK_MS);
    return () => {
      window.clearInterval(timer);
      eyeRestClock.current = null;
      eyeRestClosed = undefined;
    };
  }, [eyeRestMinutes]);

  useEffect(() => {
    const current = tracker.current!;
    let lastNote = -Infinity;
    const note = () => {
      const at = Date.now();
      if (state.deferredEndCard) promoteDeferredCard();
      if (at - lastNote < ACTIVITY_THROTTLE_MS) return;
      lastNote = at;
      const wasLive = current.live();
      eyeRestClock.current?.advance(at, current.isActive(at));
      current.noteActivity(at);
      if (!wasLive && current.live()) publishLive();
    };
    const onVisibility = () => {
      const at = Date.now();
      // Sample the old context first so returning to a visible page still accounts for the hidden gap.
      eyeRestClock.current?.advance(at, current.isActive(at));
      current.setContext({
        documentId: readerOpenRef.current ? documentIdRef.current : undefined, documentName: documentNameRef.current,
        readerVisible: readerOpenRef.current, pageVisible: document.visibilityState === 'visible', page: pageRef.current,
        finishPage: finishPageRef.current,
      }, at);
      publishLive();
    };
    const onPageHide = () => {
      unloading.current = true;
      current.endAll('closed');
    };
    const onPageShow = () => { unloading.current = false; };
    const tick = window.setInterval(() => {
      current.tick();
      publishLive();
    }, RHYTHM_TICK_MS);
    const unsubscribeScroll = subscribeScrollActivity(note);
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const type of events) window.addEventListener(type, note, { passive: true, capture: true });
    window.addEventListener('scroll', note, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.clearInterval(tick);
      unsubscribeScroll();
      for (const type of events) window.removeEventListener(type, note, true);
      window.removeEventListener('scroll', note, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      current.endAll('closed');
    };
  }, []);
  const readerOpenRef = useRef(readerOpen);
  const documentIdRef = useRef(documentId);
  const documentNameRef = useRef(documentName);
  const pageRef = useRef(page);
  const finishPageRef = useRef(finishPage);
  readerOpenRef.current = readerOpen;
  documentIdRef.current = documentId;
  documentNameRef.current = documentName;
  pageRef.current = page;
  finishPageRef.current = finishPage;

  // New annotations (only ones the reader just made are marked fresh) and newly saved words.
  useEffect(() => {
    const seenFresh = new Set(annotations.getSnapshot().freshAnnotationIds);
    const unsubscribeAnnotations = annotations.subscribe(() => {
      const snapshot = annotations.getSnapshot();
      for (const id of snapshot.freshAnnotationIds) {
        if (seenFresh.has(id)) continue;
        seenFresh.add(id);
        const note = snapshot.annotations.find((item) => item.id === id);
        if (!note || note.documentId !== documentIdRef.current) continue;
        tracker.current!.noteAnnotation(note.kind === 'highlight' ? note.quote : undefined);
      }
    });
    let savedWords = new Set(vocab.getSnapshot().entries.map(({ normalized }) => normalized));
    const unsubscribeVocab = vocab.subscribe(() => {
      const { entries } = vocab.getSnapshot();
      const next = new Set<string>();
      const recent = Date.now() - 60_000;
      for (const entry of entries) {
        next.add(entry.normalized);
        if (!savedWords.has(entry.normalized) && entry.createdAt >= recent) {
          tracker.current!.noteWord(normalizeVocabWord(entry.normalized));
        }
      }
      savedWords = next;
    });
    return () => {
      unsubscribeAnnotations();
      unsubscribeVocab();
    };
  }, [annotations, vocab]);
}
