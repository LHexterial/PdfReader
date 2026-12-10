/**
 * Phase 20 · O1: spaced review for saved words, scheduled with FSRS-4.5 and its published default weights.
 * Pure functions with no DOM or storage, so the maths can be tested on its own.
 *
 * A word moves new → learning (1 min, then 10 min) → review (days) and, after a lapse, relearning (10 min) → review.
 * Stability is the interval at which recall falls to 90 %, so with the target retention of 0.9 the next interval is
 * the stability itself, rounded to whole days, capped at a year, and spread by up to ±5 % so words saved together
 * do not all come back on the same day.
 */
import type { ReviewGrade, ReviewState } from '../../types/vocab';

export type { ReviewGrade, ReviewState };

export const FSRS_WEIGHTS = [
  0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474,
  0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755,
] as const;

const DECAY = -0.5;
const FACTOR = 19 / 81;
const MINUTE = 60_000;
const DAY = 86_400_000;
/** Learning steps for a new word; a lapsed word relearns with the last one. */
export const LEARNING_STEPS = [1 * MINUTE, 10 * MINUTE] as const;
export const MAX_INTERVAL_DAYS = 365;
/** A session shows at most this many words, of which at most NEW_PER_SESSION have never been reviewed. */
export const SESSION_SIZE = 20;
export const NEW_PER_SESSION = 10;

const w = FSRS_WEIGHTS;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Probability of recall after `elapsedDays` for a memory of the given stability. */
export function retrievability(elapsedDays: number, stability: number) {
  return (1 + FACTOR * Math.max(0, elapsedDays) / stability) ** DECAY;
}

function initialStability(grade: ReviewGrade) {
  return w[grade - 1];
}

function initialDifficulty(grade: ReviewGrade) {
  return clamp(w[4] - (grade - 3) * w[5], 1, 10);
}

function nextDifficulty(difficulty: number, grade: ReviewGrade) {
  const moved = difficulty - w[6] * (grade - 3);
  return clamp(w[7] * initialDifficulty(3) + (1 - w[7]) * moved, 1, 10);
}

function recallStability(difficulty: number, stability: number, recall: number, grade: ReviewGrade) {
  const hardPenalty = grade === 2 ? w[15] : 1;
  const easyBonus = grade === 4 ? w[16] : 1;
  return stability * (1 + Math.exp(w[8]) * (11 - difficulty) * stability ** -w[9]
    * (Math.exp(w[10] * (1 - recall)) - 1) * hardPenalty * easyBonus);
}

function forgetStability(difficulty: number, stability: number, recall: number) {
  return Math.min(stability, w[11] * difficulty ** -w[12] * ((stability + 1) ** w[13] - 1) * Math.exp(w[14] * (1 - recall)));
}

/** A stable per-word spread in [-1, 1], so a run is reproducible and two words saved together still drift apart. */
function spread(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) / 0xffffffff) * 2 - 1;
}

function intervalDays(stability: number, seed: string, floor = 1) {
  const days = Math.round(stability);
  const fuzzed = days > 2 ? Math.round(days * (1 + 0.05 * spread(seed))) : days;
  return clamp(Math.max(fuzzed, floor), 1, MAX_INTERVAL_DAYS);
}

export function newReview(): ReviewState {
  return { state: 'new', stability: 0, difficulty: 0, due: 0, reps: 0, lapses: 0, step: 0 };
}

/** The stored review state, or a fresh one when the word was never reviewed or the stored value is damaged. */
export function readReview(value: unknown): ReviewState {
  const review = value as Partial<ReviewState> | undefined;
  const states = ['new', 'learning', 'review', 'relearning'];
  if (!review || typeof review !== 'object' || !states.includes(review.state as string)
    || ![review.stability, review.difficulty, review.due, review.reps, review.lapses, review.step].every(Number.isFinite)
    || (review.lastReview !== undefined && !Number.isFinite(review.lastReview))) return newReview();
  return review as ReviewState;
}

/** The next state after grading `card` at `now`. `seed` (the word's id) keeps the interval spread reproducible. */
export function schedule(card: ReviewState, grade: ReviewGrade, now: number, seed = ''): ReviewState {
  const reps = card.reps + 1;
  const base = { reps, lapses: card.lapses, lastReview: now };
  const key = `${seed}:${reps}`;

  if (card.state === 'new') {
    const stability = initialStability(grade);
    const difficulty = initialDifficulty(grade);
    if (grade === 4) return { ...base, state: 'review', stability, difficulty, step: 0, due: now + intervalDays(stability, key) * DAY };
    const step = grade === 3 ? 1 : 0;
    const wait = grade === 1 ? LEARNING_STEPS[0] : grade === 2 ? (LEARNING_STEPS[0] + LEARNING_STEPS[1]) / 2 : LEARNING_STEPS[1];
    return { ...base, state: 'learning', stability, difficulty, step, due: now + wait };
  }

  if (card.state === 'learning' || card.state === 'relearning') {
    const { stability, difficulty } = card;
    const lastStep = card.state === 'relearning' ? 0 : LEARNING_STEPS.length - 1;
    if (grade === 1) return { ...base, state: card.state, stability, difficulty, step: 0,
      due: now + (card.state === 'relearning' ? LEARNING_STEPS[1] : LEARNING_STEPS[0]) };
    if (grade === 2) return { ...base, state: card.state, stability, difficulty, step: card.step,
      due: now + (card.state === 'relearning' ? LEARNING_STEPS[1] : (LEARNING_STEPS[0] + LEARNING_STEPS[1]) / 2) };
    if (grade === 3 && card.step < lastStep) return { ...base, state: card.state, stability, difficulty, step: card.step + 1,
      due: now + LEARNING_STEPS[card.step + 1] };
    const graduated = grade === 4 ? Math.max(stability, initialStability(4) / 2) : stability;
    return { ...base, state: 'review', stability: graduated, difficulty, step: 0,
      due: now + intervalDays(graduated, key, grade === 4 ? 2 : 1) * DAY };
  }

  const elapsed = (now - (card.lastReview ?? now)) / DAY;
  const recall = retrievability(elapsed, card.stability);
  const difficulty = nextDifficulty(card.difficulty, grade);
  if (grade === 1) {
    const stability = forgetStability(card.difficulty, card.stability, recall);
    return { ...base, lapses: card.lapses + 1, state: 'relearning', stability, difficulty, step: 0, due: now + LEARNING_STEPS[1] };
  }
  const stability = recallStability(card.difficulty, card.stability, recall, grade);
  // Hard, Good and Easy always come back in that order, each at least a day after the one before.
  const hard = intervalDays(recallStability(card.difficulty, card.stability, recall, 2), key);
  const good = Math.max(intervalDays(recallStability(card.difficulty, card.stability, recall, 3), key), hard + 1);
  const days = grade === 2 ? hard : grade === 3 ? good
    : Math.max(intervalDays(recallStability(card.difficulty, card.stability, recall, 4), key), good + 1);
  return { ...base, state: 'review', stability, difficulty, step: 0, due: now + clamp(days, 1, MAX_INTERVAL_DAYS) * DAY };
}

/** The wait each grade would set, in milliseconds, for the buttons' labels. */
export function previewIntervals(card: ReviewState, now: number, seed = ''): Record<ReviewGrade, number> {
  return {
    1: schedule(card, 1, now, seed).due - now,
    2: schedule(card, 2, now, seed).due - now,
    3: schedule(card, 3, now, seed).due - now,
    4: schedule(card, 4, now, seed).due - now,
  };
}

export function isDue(card: ReviewState, now: number) {
  return card.state !== 'new' && card.due <= now;
}

/**
 * The words for one session: everything due (oldest first), then never-reviewed words (oldest saved first) up to
 * NEW_PER_SESSION, all within SESSION_SIZE.
 */
export function sessionQueue<T extends { id: string; createdAt: number; review?: ReviewState }>(entries: readonly T[], now: number): T[] {
  const due = entries.filter((entry) => isDue(readReview(entry.review), now))
    .sort((a, b) => readReview(a.review).due - readReview(b.review).due);
  const fresh = entries.filter((entry) => readReview(entry.review).state === 'new')
    .sort((a, b) => a.createdAt - b.createdAt).slice(0, NEW_PER_SESSION);
  return [...due, ...fresh].slice(0, SESSION_SIZE);
}

/** When the next word becomes due, for the end-of-session note; undefined when nothing is scheduled. */
export function nextDue(entries: readonly { review?: ReviewState }[], now: number) {
  let soonest: number | undefined;
  for (const entry of entries) {
    const review = readReview(entry.review);
    if (review.state === 'new' || review.due <= now) continue;
    soonest = soonest === undefined ? review.due : Math.min(soonest, review.due);
  }
  return soonest;
}
