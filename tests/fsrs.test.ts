import { describe, expect, it } from 'vitest';
import {
  FSRS_WEIGHTS, MAX_INTERVAL_DAYS, NEW_PER_SESSION, SESSION_SIZE, isDue, newReview, nextDue, previewIntervals, readReview,
  retrievability, schedule, sessionQueue,
} from '../src/core/vocab/fsrs';
import type { ReviewState } from '../src/core/vocab/fsrs';
import { formatWait } from '../src/components/vocab/formatWait';

const MINUTE = 60_000;
const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 10, 9);

describe('FSRS-4.5 scheduling', () => {
  it('uses the published default weights and the 90 % forgetting curve', () => {
    expect(FSRS_WEIGHTS).toHaveLength(17);
    expect(FSRS_WEIGHTS[2]).toBe(3.7145);
    // By definition recall falls to 90 % after `stability` days.
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 6);
    expect(retrievability(0, 10)).toBe(1);
    expect(retrievability(30, 10)).toBeLessThan(0.9);
  });

  it('walks a new word through the learning steps before it graduates', () => {
    const again = schedule(newReview(), 1, start, 'w');
    expect(again).toMatchObject({ state: 'learning', step: 0, reps: 1, due: start + MINUTE });
    expect(again.stability).toBeCloseTo(FSRS_WEIGHTS[0]);
    const good = schedule(newReview(), 3, start, 'w');
    expect(good).toMatchObject({ state: 'learning', step: 1, due: start + 10 * MINUTE });
    expect(good.difficulty).toBeCloseTo(FSRS_WEIGHTS[4]);
    const graduated = schedule(good, 3, start + 10 * MINUTE, 'w');
    expect(graduated.state).toBe('review');
    expect(graduated.due - graduated.lastReview!).toBe(4 * DAY);
    const easy = schedule(newReview(), 4, start, 'w');
    expect(easy.state).toBe('review');
    expect((easy.due - start) / DAY).toBeGreaterThanOrEqual(13);
  });

  it('orders the review intervals Hard < Good < Easy and grows them with each success', () => {
    let card: ReviewState = schedule(schedule(newReview(), 3, start, 'w'), 3, start + 10 * MINUTE, 'w');
    let now = card.due;
    const waits = previewIntervals(card, now, 'w');
    expect(waits[1]).toBe(10 * MINUTE);
    expect(waits[2]).toBeLessThan(waits[3]);
    expect(waits[3]).toBeLessThan(waits[4]);
    let previous = 0;
    for (let review = 0; review < 4; review++) {
      card = schedule(card, 3, now, 'w');
      const days = (card.due - now) / DAY;
      expect(days).toBeGreaterThan(previous);
      previous = days;
      now = card.due;
    }
    expect(previous).toBeLessThanOrEqual(MAX_INTERVAL_DAYS);
  });

  it('relearns a forgotten word and lowers its stability', () => {
    const learned = schedule(newReview(), 4, start, 'w');
    const lapse = schedule(learned, 1, learned.due, 'w');
    expect(lapse).toMatchObject({ state: 'relearning', lapses: 1, due: learned.due + 10 * MINUTE });
    expect(lapse.stability).toBeLessThan(learned.stability);
    expect(lapse.difficulty).toBeGreaterThan(learned.difficulty);
    const back = schedule(lapse, 3, lapse.due, 'w');
    expect(back.state).toBe('review');
    expect(back.due - lapse.due).toBeGreaterThanOrEqual(DAY);
  });

  it('spreads long intervals by word but stays reproducible', () => {
    const card = { ...schedule(newReview(), 4, start, 'a'), stability: 60 };
    const now = card.due;
    expect(schedule(card, 3, now, 'a').due).toBe(schedule(card, 3, now, 'a').due);
    const spread = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => schedule(card, 3, now, seed).due));
    expect(spread.size).toBeGreaterThan(1);
  });

  it('treats a missing or damaged stored state as a new word', () => {
    expect(readReview(undefined).state).toBe('new');
    expect(readReview({ state: 'review', due: 'soon' }).state).toBe('new');
    const valid = schedule(newReview(), 3, start, 'w');
    expect(readReview(valid)).toBe(valid);
    expect(isDue(newReview(), start)).toBe(false);
  });

  it('builds a session from due words first, then a few new ones', () => {
    const due = Array.from({ length: 3 }, (_, index) => ({
      id: `due${index}`, createdAt: index, review: { ...schedule(newReview(), 4, start, `d${index}`), due: start - (3 - index) },
    }));
    const later = { id: 'later', createdAt: 0, review: { ...schedule(newReview(), 4, start, 'l'), due: start + DAY } };
    const fresh = Array.from({ length: 30 }, (_, index) => ({ id: `new${index}`, createdAt: 100 + index }));
    const queue = sessionQueue([...fresh, later, ...due], start);
    expect(queue.slice(0, 3).map(({ id }) => id)).toEqual(['due0', 'due1', 'due2']);
    expect(queue).toHaveLength(3 + NEW_PER_SESSION);
    expect(queue.map(({ id }) => id)).not.toContain('later');
    expect(sessionQueue(Array.from({ length: 40 }, (_, index) => due[0] && { ...due[0], id: `x${index}` }), start))
      .toHaveLength(SESSION_SIZE);
    expect(nextDue([later, ...fresh.map(({ id }) => ({ id, review: undefined }))], start)).toBe(start + DAY);
  });

  it('formats waits as one short unit', () => {
    expect(formatWait(MINUTE, 'en')).toMatch(/^1\s?m/);
    expect(formatWait(10 * MINUTE, 'en')).toMatch(/^10\s?m/);
    expect(formatWait(4 * DAY, 'en')).toMatch(/^4\s?d/);
    expect(formatWait(90 * DAY, 'en')).toMatch(/^3\s?m/);
    expect(formatWait(4 * DAY, 'zh-CN')).toContain('4');
  });
});
