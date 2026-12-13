// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { existsSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WelcomeScreen } from '../src/components/layout/WelcomeScreen';
import { FIRST_STEPS_KEY, finishFirstSteps, getFirstSteps, replayFirstSteps } from '../src/components/layout/firstStepsState';
import { getDatabase } from '../src/core/storage/db';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { ReaderProvider } from '../src/store/useReaderStore';

beforeEach(async () => {
  localStorage.clear();
  const db = await getDatabase();
  await db.clear('documents');
});

afterEach(() => {
  // Leave no replay request behind for the next case.
  if (getFirstSteps() === 'replay') act(() => finishFirstSteps());
  localStorage.clear();
  cleanup();
});

function renderWelcome(openPicker = vi.fn()) {
  render(<ReaderProvider><WelcomeScreen openPicker={openPicker} dragging={false} /></ReaderProvider>);
  return openPicker;
}

async function firstSteps() {
  return screen.findByRole('region', { name: 'First steps' });
}

describe('first steps on the welcome desk', () => {
  it('walks a new reader through four short steps by button, dot and arrow key', async () => {
    renderWelcome();
    const steps = await firstSteps();
    expect(within(steps).getByText('Step 1 of 4')).toBeVisible();
    expect(within(steps).getByRole('heading', { level: 3, name: 'Bring a PDF to the desk' })).toBeVisible();
    expect(within(steps).queryByRole('button', { name: /Back/ })).toBeNull();

    fireEvent.click(within(steps).getByRole('button', { name: /Next/ }));
    expect(within(steps).getByRole('heading', { level: 3, name: 'Select to understand' })).toBeVisible();
    expect(within(steps).getByRole('button', { name: 'Step 2: Select to understand' })).toHaveAttribute('aria-current', 'step');

    fireEvent.keyDown(steps, { key: 'ArrowRight' });
    expect(within(steps).getByRole('heading', { level: 3, name: 'Keep what matters' })).toBeVisible();
    fireEvent.keyDown(steps, { key: 'ArrowLeft' });
    expect(within(steps).getByText('Step 2 of 4')).toBeVisible();

    fireEvent.click(within(steps).getByRole('button', { name: 'Step 4: The rest is one key away' }));
    expect(within(steps).getByText(/Press Ctrl \+ K to find any command/)).toBeVisible();
    // The last step can't go further.
    fireEvent.keyDown(steps, { key: 'ArrowRight' });
    expect(within(steps).getByText('Step 4 of 4')).toBeVisible();
  });

  it('ends with Open a PDF, which opens the picker and never shows the steps again', async () => {
    const openPicker = renderWelcome();
    const steps = await firstSteps();
    fireEvent.click(within(steps).getByRole('button', { name: 'Step 4: The rest is one key away' }));
    fireEvent.click(within(steps).getByRole('button', { name: /Open a PDF/ }));
    expect(openPicker).toHaveBeenCalledOnce();
    expect(localStorage.getItem(FIRST_STEPS_KEY)).toBe('done');
    expect(screen.queryByRole('region', { name: 'First steps' })).toBeNull();
    expect(screen.getByText('Documents you open will wait for you here.')).toBeVisible();

    cleanup();
    renderWelcome();
    expect(await screen.findByRole('heading', { level: 2, name: 'Recent reading' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'First steps' })).toBeNull();
  });

  it('can be skipped, and comes back only when asked for from the palette', async () => {
    renderWelcome();
    fireEvent.click(within(await firstSteps()).getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('region', { name: 'First steps' })).toBeNull();
    expect(getFirstSteps()).toBe('done');

    act(() => replayFirstSteps());
    expect(within(await firstSteps()).getByText('Step 1 of 4')).toBeVisible();
    fireEvent.click(within(await firstSteps()).getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('region', { name: 'First steps' })).toBeNull();
  });

  it('stays out of the way of readers who already have documents', async () => {
    const db = await getDatabase();
    await db.put('documents', { id: 'a', name: 'Alpha.pdf', size: 100, numPages: 3, lastPage: 2, lastOpenedAt: Date.now() });
    renderWelcome();
    expect(await screen.findByRole('button', { name: /Resume Alpha\.pdf/ })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'First steps' })).toBeNull();
  });
});

describe('the built-in sample is gone', () => {
  it('ships no sample document, chip or strings, and both dictionaries carry the same onboarding keys', () => {
    expect(existsSync(new URL('../src/core/pdf/samplePdf.ts', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../src/core/pdf/sampleTitle.ts', import.meta.url))).toBe(false);
    for (const messages of [enMessages, zhCNMessages]) {
      // level.sampled counts pages statistically sampled for reading level, not a sample document.
      expect(Object.keys(messages).filter((key) => key !== 'level.sampled' && /sample/i.test(key))).toEqual([]);
    }
    const onboarding = (messages: Record<string, string>) => Object.keys(messages).filter((key) => key.startsWith('onboarding.'));
    expect(onboarding(zhCNMessages)).toEqual(onboarding(enMessages));
    expect(onboarding(enMessages)).toHaveLength(17);
    for (const key of onboarding(zhCNMessages)) expect(zhCNMessages[key as keyof typeof zhCNMessages]).not.toMatch(/。/);
  });
});
