// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReviewDeck from '../src/components/vocab/ReviewDeck';
import { layCards, leaveStack } from '../src/components/vocab/reviewStack';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { VocabEntry } from '../src/types';
import { setMotionPreference } from '../src/utils/motion';

const word = (id: string, createdAt: number): VocabEntry => ({
  id, word: id, normalized: id, summaryZh: `${id} meaning`, createdAt, updatedAt: 1,
});
let entries: VocabEntry[] = [];
const setReview = vi.fn();
vi.mock('../src/store/useVocabStore', () => ({
  useVocabStore: () => ({ entries }),
  useVocabActions: () => ({ setReview, focus: vi.fn() }),
}));

function mount(...ids: string[]) {
  entries = ids.map(word);
  const reader = { state: { preferences: {}, tabs: [] }, cachedRecentIds: new Set(), recents: [], goToPage: vi.fn(), openRecent: vi.fn() };
  return render(<ReaderContext.Provider value={reader as unknown as ReaderStoreValue}><ReviewDeck onClose={() => {}} /></ReaderContext.Provider>);
}
const dialog = () => screen.getByRole('dialog');
const press = (key: string, init = {}) => fireEvent.keyDown(dialog(), { key, ...init });
const undo = () => press('z', { ctrlKey: true });
const grade = (value: number) => { press(' '); press(String(value)); };
const sheets = () => dialog().querySelectorAll('.review-stack > i').length;
const card = (id: string) => [...dialog().querySelectorAll<HTMLElement>('.review-card')]
  .find((node) => node.querySelector('.review-word')?.textContent === id);
const current = () => dialog().querySelector<HTMLElement>('.review-card:not([data-exit])')!;

beforeEach(() => { setMotionPreference('full'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); setMotionPreference('system'); });

describe('the pile', () => {
  it('shows a sheet for the second and the third card left, and none for the last', () => {
    mount('a', 'b', 'c', 'd');
    expect(sheets()).toBe(2);
    grade(4);
    expect(sheets()).toBe(2);
    grade(4);
    expect(sheets()).toBe(1);
    grade(4);
    expect(sheets()).toBe(0);
  });

  it('counts a card sent back with Again', () => {
    mount('a', 'b');
    grade(1);
    expect(sheets()).toBe(1);
    expect(current()).toHaveTextContent('b');
    grade(4);
    expect(current()).toHaveTextContent('a');
    expect(sheets()).toBe(0);
  });
});

describe('grading', () => {
  it.each([[1, 'again'], [2, 'done'], [3, 'done'], [4, 'done']])('grade %i leaves by %s while the next card rises', (value, exit) => {
    mount('a', 'b', 'c');
    const graded = card('a')!;
    grade(value);
    expect(graded).toHaveAttribute('data-exit', exit);
    expect(graded).toHaveAttribute('aria-hidden', 'true');
    expect(graded).toHaveAttribute('inert');
    expect(graded.querySelector('#review-word')).toBeNull();
    expect(card('b')).toHaveAttribute('data-enter', 'pile');
    expect(dialog().querySelectorAll('#review-word')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /^Show/ })).toHaveFocus();
  });

  it('takes the graded card away once it has left', async () => {
    mount('a', 'b');
    grade(3);
    expect(card('a')).toBeDefined();
    await waitFor(() => expect(card('a')).toBeUndefined());
    expect(card('b')).toBeDefined();
  });

  it('keeps up with quick grades', async () => {
    mount('a', 'b', 'c', 'd');
    for (const value of [3, 1, 4]) grade(value);
    expect([...dialog().querySelectorAll('[data-exit]')].map((node) => node.getAttribute('data-exit'))).toEqual(['done', 'again', 'done']);
    expect(current()).toHaveTextContent('d');
    await waitFor(() => expect(dialog().querySelectorAll('.review-card')).toHaveLength(1));
  });
});

describe('Undo', () => {
  it.each([[3, 'undo'], [1, 'undo-again']])('after grade %i brings the card back the way it went', async (value, enter) => {
    mount('a', 'b', 'c');
    grade(value);
    await waitFor(() => expect(card('a')).toBeUndefined());
    undo();
    expect(current()).toHaveTextContent('a');
    expect(current()).toHaveAttribute('data-enter', enter);
    expect(current().querySelector('.review-answer-space')).toHaveAttribute('data-revealed');
    expect(card('b')).toHaveAttribute('data-exit', 'under');
    expect(sheets()).toBe(2);
  });

  it('picks a card up while it is still leaving: the same element, in its place', () => {
    mount('a', 'b');
    const first = card('a')!;
    grade(3);
    const second = card('b')!;
    undo();
    expect(current()).toBe(first);
    expect(first.nextElementSibling).toBe(second);
    press('3');
    expect(first).toHaveAttribute('data-exit', 'done');
    expect(current()).toBe(second);
    expect(first.nextElementSibling).toBe(second);
  });

  it('brings the last card back from the finished page', () => {
    mount('a');
    grade(4);
    expect(dialog().querySelector('.review-done')).not.toBeNull();
    undo();
    expect(current()).toHaveTextContent('a');
  });
});

describe('fallbacks', () => {
  it('keeps the pile and swaps the card at once under reduced motion', () => {
    act(() => setMotionPreference('reduced'));
    mount('a', 'b', 'c');
    grade(1);
    expect(card('a')).toBeUndefined();
    expect(current()).toHaveTextContent('b');
    expect(sheets()).toBe(2);
    undo();
    expect(dialog().querySelectorAll('.review-card')).toHaveLength(1);
  });

  it('has no travel with Small touches off, and no 3D anywhere', () => {
    const css = readFileSync('src/components/vocab/ReviewDeck.css', 'utf8');
    expect(css).toMatch(/html\[data-delights="off"\] \.review-stack > \.review-card \{ transform: none; \}/);
    expect(css).toMatch(/html\[data-delights="off"\] \.review-stack > \.review-card\[data-enter\] \{ transform: none; \}/);
    expect(css).not.toMatch(/rotate[XY]|perspective|translateZ|3d\(/);
  });

  it('keeps the tallest height the stack has had, until the window changes size', () => {
    let height = 300;
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
    mount('a', 'b');
    const stack = dialog().querySelector<HTMLElement>('.review-stack')!;
    expect(stack.style.minHeight).toBe('300px');
    height = 420;
    grade(4);
    expect(stack.style.minHeight).toBe('420px');
    fireEvent(window, new Event('resize'));
    expect(stack.style.minHeight).toBe('');
  });
});

it('lays cards in session order, each once', () => {
  const at = (key: string, order: number, exit = '') => ({ key, order, exit });
  const leaving = leaveStack(leaveStack([], at('a', 0, 'done')), at('b', 1, 'under'));
  expect(layCards(leaving, at('a', 0)).map(({ key, exit }) => key + exit)).toEqual(['a', 'bunder']);
  expect(leaveStack(leaving, at('a', 0, 'again')).map(({ key, exit }) => key + exit)).toEqual(['bunder', 'aagain']);
});
