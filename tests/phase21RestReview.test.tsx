// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { EyeRestCard } from '../src/components/reading/EyeRestCard';
import { closeReviewDeck } from '../src/components/vocab/reviewDeckState';
import { EYE_REST_SECONDS } from '../src/core/reading/session';
import { getDatabase, vocabStorage } from '../src/core/storage/db';
import { readReview, schedule } from '../src/core/vocab/fsrs';
import { getReadingRhythm, resetReadingRhythmForTests } from '../src/store/useReadingSessionStore';
import type { VocabEntry } from '../src/types';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { runPaletteAction } from './shellHelpers';

const word: VocabEntry = {
  id: 'lucid', word: 'lucid', normalized: 'lucid', summaryZh: 'clear and easy to understand',
  contextSentence: 'She gave a lucid explanation.', createdAt: 1, updatedAt: 1,
};

beforeEach(async () => {
  localStorage.clear();
  await (await getDatabase()).clear('vocab');
  await preloadReaderWorkspace();
});

afterEach(async () => {
  act(() => closeReviewDeck());
  cleanup();
  resetReadingRhythmForTests();
  vi.useRealTimers();
  await settleReaderStorage();
  localStorage.clear();
});

async function openDeck() {
  render(<App />);
  await runPaletteAction('Review words');
  return screen.findByRole('dialog', { name: 'Review words' });
}

describe('Phase 21 · WP6 rest and review', () => {
  it('keeps the eye-rest status and steps a hairline from full to zero', () => {
    vi.useFakeTimers();
    resetReadingRhythmForTests({ eyeRest: { key: 1, shownAt: Date.now() } });
    render(<EyeRestCard />);
    const reminder = screen.getByRole('status', { name: 'Rest your eyes' });
    const timer = reminder.querySelector('.eye-rest-timer');
    expect(reminder.querySelector('.eye-rest-countdown')).toBeNull();
    expect(reminder.querySelector('[data-ornament="spot-eye-rest"]')).toHaveAttribute('data-still');
    expect(timer).toHaveAttribute('aria-hidden', 'true');
    expect(timer).toHaveStyle({ transform: 'scaleX(1)' });

    act(() => vi.advanceTimersByTime(250));
    expect(timer).toHaveStyle({ transform: `scaleX(${1 - 0.25 / EYE_REST_SECONDS})` });
    expect(within(reminder).getByText(`${EYE_REST_SECONDS} seconds left`)).toHaveClass('visually-hidden');

    act(() => vi.advanceTimersByTime(EYE_REST_SECONDS * 1000 - 250));
    expect(timer).toHaveStyle({ transform: 'scaleX(0)' });
    expect(getReadingRhythm().eyeRest).toBeUndefined();
  });

  it('keeps grading shortcuts active after a pointer reveal and refocuses the next prompt', async () => {
    await vocabStorage.save(word);
    const deck = await openDeck();
    const show = within(deck).getByRole('button', { name: /Show answer/ });
    // jsdom does not implement the native modal dialog focus behavior.
    deck.tabIndex = -1;
    show.focus();
    fireEvent.click(show);
    // Focus moves to the answer that just appeared, so assistive technology reads it next.
    const answer = within(deck).getByRole('region', { name: 'Answer' });
    expect(answer).toHaveFocus();
    fireEvent.keyDown(answer, { key: '1' });
    expect(within(deck).getByRole('button', { name: /Show answer/ })).toHaveFocus();
  });

  it('shows the finished drawing after grading the last card', async () => {
    await vocabStorage.save(word);
    const deck = await openDeck();
    fireEvent.keyDown(deck, { key: 'Enter' });
    fireEvent.keyDown(deck, { key: '4' });

    expect(await within(deck).findByRole('heading', { name: 'All caught up' })).toBeVisible();
    const art = deck.querySelector('.review-done > .ornament');
    expect(art).toHaveAttribute('data-ornament', 'finished');
    expect(art).not.toHaveAttribute('data-still');
  });

  it('shows a still hourglass when saved words are waiting', async () => {
    await vocabStorage.save({ ...word, review: schedule(readReview(undefined), 4, Date.now(), word.id) });
    const deck = await openDeck();
    expect(within(deck).getByRole('heading', { name: 'Nothing to review' })).toBeVisible();
    expect(within(deck).getByText(/^Next word in/)).toBeVisible();
    const art = deck.querySelector('.review-done > .ornament');
    expect(art).toHaveAttribute('data-ornament', 'spot-hourglass');
    expect(art).toHaveAttribute('data-still');
  });

  it('keeps the still vocabulary drawing when no words are saved', async () => {
    const deck = await openDeck();
    expect(within(deck).getByRole('heading', { name: 'Nothing to review' })).toBeVisible();
    expect(within(deck).queryByText(/^Next word in/)).toBeNull();
    const art = deck.querySelector('.review-done > .ornament');
    expect(art).toHaveAttribute('data-ornament', 'spot-vocabulary');
    expect(art).toHaveAttribute('data-still');
  });

  it('removes the ruled-lines layer as the covered answer is revealed', async () => {
    await vocabStorage.save(word);
    const deck = await openDeck();
    const answerSpace = deck.querySelector('.review-answer-space');
    expect(answerSpace).toContainElement(deck.querySelector('.review-cover'));
    expect(answerSpace).not.toHaveAttribute('data-revealed');
    expect(within(deck).queryByRole('region', { name: 'Answer' })).toBeNull();
    expect(within(deck).queryByRole('group', { name: 'How well did you remember it?' })).toBeNull();

    fireEvent.keyDown(deck, { key: 'Enter' });
    expect(answerSpace).toHaveAttribute('data-revealed');
    expect(within(deck).getByRole('region', { name: 'Answer' })).toHaveTextContent(word.summaryZh);

    // jsdom cannot compute pseudo-elements or their transitions.
    const css = readFileSync('src/components/vocab/ReviewDeck.css', 'utf8');
    expect(css).toMatch(/\.review-cover::after\s*{[^}]*mask-image:\s*var\(--motif-ruled-lines\)/);
    expect(css).toMatch(/\.review-answer-space\[data-revealed\] \.review-cover::after\s*{\s*display:\s*none/);
  });
});
