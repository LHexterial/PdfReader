// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { selectionHintPending, spendSelectionHint, replayFirstSteps, finishFirstSteps, SELECTION_HINT_KEY } from '../src/components/layout/firstStepsState';
import { LAMP_FEATHER, lampTransforms, mixBox, easeEnter } from '../src/components/viewer/lampGlide';
import { closeReviewDeck } from '../src/components/vocab/reviewDeckState';
import { getDatabase, vocabStorage } from '../src/core/storage/db';
import type { VocabEntry } from '../src/types';
import { runPaletteAction } from './shellHelpers';

const appCss = readFileSync('src/styles/app.css', 'utf8');
const ambienceCss = readFileSync('src/styles/ambience.css', 'utf8');

beforeEach(async () => {
  localStorage.clear();
  const db = await getDatabase();
  await db.clear('vocab');
});

afterEach(() => {
  act(() => closeReviewDeck());
  cleanup();
  localStorage.clear();
});

describe('Phase 20 · W1 stable layout', () => {
  it('floats the tool status over the desk instead of adding a grid row', () => {
    expect(appCss).not.toMatch(/\.workspace:has\([^)]*tool-mode/);
    expect(appCss).not.toMatch(/tool-mode-banner/);
    const chip = /\.tool-mode-chip \{([^}]*)\}/.exec(appCss)?.[1] ?? '';
    expect(chip).toMatch(/grid-row:\s*var\(--reader-row\)/);
    expect(chip).toMatch(/align-self:\s*start/);
    expect(chip).toMatch(/z-index:\s*var\(--z-desk-chrome\)/);
    // The chip shares the L3 float material.
    expect(appCss).toMatch(/\.annotation-pill, \.tool-mode-chip, \.popover-panel/);
  });
});

describe('Phase 20 · W2 lamp glide', () => {
  const box = { left: 100.4, top: 200.6, width: 300, height: 80 };

  it('places every shade piece with transforms only, meeting on whole pixels', () => {
    const transforms = lampTransforms(box, false);
    const F = LAMP_FEATHER;
    expect(transforms.top).toBe(`translate(0px, ${201 - F}px)`);
    expect(transforms.bottom).toBe(`translate(0px, ${201 + 80 + F}px)`);
    expect(transforms.left).toBe(`translate(${100 - F}px, ${201 - F}px) scaleY(${80 + 2 * F})`);
    expect(transforms['edge-top']).toBe(`translate(100px, ${201 - F}px) scaleX(300)`);
    expect(transforms['corner-br']).toBe(`translate(400px, 281px)`);
    for (const value of Object.values(transforms)) expect(value).toMatch(/^translate\([^)]*\)( scale[XY]\([\d.]+\))?$/);
  });

  it('runs a band edge to edge with no side gap', () => {
    const band = lampTransforms(box, true);
    expect(band.left).toMatch(/^translate\(100px,/);
    expect(band.right).toMatch(/^translate\(400px,/);
    expect(band['edge-top']).toMatch(/scaleX\(300\)$/);
  });

  it('eases from the old box to the new one', () => {
    expect(easeEnter(0)).toBe(0);
    expect(easeEnter(1)).toBe(1);
    expect(easeEnter(0.5)).toBeGreaterThan(0.5);
    expect(mixBox(box, { ...box, top: 300.6 }, 0.5).top).toBeCloseTo(250.6);
  });

  it('animates nothing on the lamp but transform and opacity', () => {
    const lamp = ambienceCss.slice(ambienceCss.indexOf('.reading-lamp-clip {'), ambienceCss.indexOf('/* With a split workspace'));
    for (const [, property] of lamp.matchAll(/transition:\s*([a-z-]+)/g)) expect(['opacity', 'transform']).toContain(property);
    expect(lamp).not.toMatch(/box-shadow|filter:/);
    expect(lamp).toMatch(/will-change:\s*transform/);
  });
});

describe('Phase 20 · O4 selection hint', () => {
  it('is pending once, spent for good, and comes back with First steps', () => {
    expect(selectionHintPending()).toBe(true);
    spendSelectionHint();
    expect(selectionHintPending()).toBe(false);
    expect(localStorage.getItem(SELECTION_HINT_KEY)).toBe('done');
    act(() => replayFirstSteps());
    expect(selectionHintPending()).toBe(true);
    act(() => finishFirstSteps());
  });
});

describe('Phase 20 · O1 word review', () => {
  const word = (id: string, text: string, createdAt: number): VocabEntry => ({
    id, word: text, normalized: text, summaryZh: `${text} meaning`, contextSentence: `A sentence about ${text} here.`,
    documentName: 'Paper.pdf', pageNumber: 3, createdAt, updatedAt: createdAt,
  });

  async function openDeck() {
    await runPaletteAction('Review words');
    return within(await screen.findByRole('dialog', { name: 'Review words' }));
  }

  it('reveals each word in its sentence, grades by key, and stores the schedule', async () => {
    await vocabStorage.save(word('a', 'lucid', 1));
    await vocabStorage.save(word('b', 'terse', 2));
    render(<App />);
    const deck = await openDeck();
    expect(deck.getByText('1 of 2')).toBeVisible();
    expect(deck.getByRole('heading', { name: 'lucid' })).toBeVisible();
    expect(deck.getByText('New')).toBeVisible();
    expect(deck.queryByRole('region', { name: 'Answer' })).toBeNull();

    const dialog = screen.getByRole('dialog', { name: 'Review words' });
    fireEvent.keyDown(dialog, { key: ' ' });
    expect(deck.getByText('lucid meaning')).toBeVisible();
    expect(dialog.querySelector('.review-sentence mark')).toHaveTextContent('lucid');
    const grades = within(deck.getByRole('group', { name: 'How well did you remember it?' }));
    expect(grades.getAllByRole('button')).toHaveLength(4);
    expect(grades.getByRole('button', { name: /^Again/ })).toHaveAttribute('aria-keyshortcuts', '1');

    // Easy graduates the word straight to review; it leaves the session.
    fireEvent.keyDown(dialog, { key: '4' });
    await waitFor(async () => expect((await vocabStorage.get('a'))?.review?.state).toBe('review'));
    expect(deck.getByText('2 of 2')).toBeVisible();
    expect(deck.getByRole('heading', { name: 'terse' })).toBeVisible();

    // Undo puts the last grade back and shows that card's answer again.
    fireEvent.click(deck.getByRole('button', { name: 'Undo last grade' }));
    await waitFor(async () => expect((await vocabStorage.get('a'))?.review).toBeUndefined());
    expect(deck.getByRole('heading', { name: 'lucid' })).toBeVisible();
    expect(deck.getByText('lucid meaning')).toBeVisible();

    fireEvent.keyDown(dialog, { key: '4' });
    fireEvent.keyDown(dialog, { key: 'Enter' });
    fireEvent.keyDown(dialog, { key: '4' });
    expect(await deck.findByRole('heading', { name: 'All caught up' }, { timeout: 3000 })).toBeVisible();
    // The note appears once the last grade has been written.
    expect(await deck.findByText(/^Next word in/, undefined, { timeout: 3000 })).toBeVisible();
  });

  it('brings a word still in its learning steps back in the same session', async () => {
    await vocabStorage.save(word('a', 'lucid', 1));
    render(<App />);
    const deck = await openDeck();
    const dialog = screen.getByRole('dialog', { name: 'Review words' });
    fireEvent.keyDown(dialog, { key: 'Enter' });
    fireEvent.keyDown(dialog, { key: '3' });
    await waitFor(async () => expect((await vocabStorage.get('a'))?.review?.state).toBe('learning'));
    expect(deck.getByRole('heading', { name: 'lucid' })).toBeVisible();
    expect(deck.getByText('1 of 1')).toBeVisible();
  });

  it('says when there is nothing to review', async () => {
    render(<App />);
    const deck = await openDeck();
    expect(deck.getByRole('heading', { name: 'Nothing to review' })).toBeVisible();
  });
});
