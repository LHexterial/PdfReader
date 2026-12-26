// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WelcomeScreen } from '../src/components/layout/WelcomeScreen';
import { FIRST_STEPS_KEY } from '../src/components/layout/firstStepsState';
import { selectWelcomeArt } from '../src/components/ornaments/WelcomeOrnaments';
import { hasSeen } from '../src/components/ornaments/ornamentMemory';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { ReaderProvider } from '../src/store/useReaderStore';

const artSelector = '.welcome-empty-art [data-ornament]';

function renderDesk(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide && query === '(min-width: 1024px) and (min-height: 820px)',
    addEventListener() {},
    removeEventListener() {},
  }));
  return render(<ReaderProvider><WelcomeScreen openPicker={vi.fn()} dragging={false} /></ReaderProvider>);
}

beforeEach(async () => {
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Phase 21 empty desk', () => {
  it.each([
    [true, 'light', false, 'desk-hero', false],
    [true, 'sepia', true, 'desk-hero', true],
    [true, 'dark', false, 'hero-night', true],
    [true, 'dark', true, 'hero-night', true],
    [false, 'sepia', false, 'sheet-draw', false],
    [false, 'dark', true, 'empty-recents', true],
  ] as const)('selects art for wide=%s, theme=%s, seen=%s', (wide, theme, seen, name, replay) => {
    expect(selectWelcomeArt(wide, theme, seen)).toEqual({ name, replay });
  });

  it.each([
    [false, 'light', 'first-sheet', 'desk-hero', 'sheet-draw', 'empty-recents'],
    [true, 'light', 'desk-hero', 'first-sheet', 'desk-hero', 'desk-hero'],
  ] as const)('records only the mounted scene and replays a compact animation after returning (wide=%s)', async (
    wide, theme, id, otherId, firstArt, returnArt,
  ) => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', theme });
    localStorage.setItem(FIRST_STEPS_KEY, 'done');

    const first = renderDesk(wide);
    expect(first.container.querySelector(artSelector)).toBeNull();
    expect(hasSeen(id)).toBe(false);
    const mounted = await waitFor(() => {
      const art = first.container.querySelector(artSelector);
      expect(art).toHaveAttribute('data-ornament', firstArt);
      expect(hasSeen(id)).toBe(true);
      return art;
    });
    expect(mounted).not.toHaveAttribute('data-still');
    expect(hasSeen(otherId)).toBe(false);
    first.unmount();

    const returned = renderDesk(wide);
    await waitFor(() => {
      const art = returned.container.querySelector(artSelector);
      expect(art).toHaveAttribute('data-ornament', returnArt);
      expect(art).not.toHaveAttribute('data-still');
      expect(art).toHaveAttribute('data-replay', 'true');
      expect(art?.querySelector('.m-light')).toBeTruthy();
    });
  });

  it('uses the resolved dark theme on a wide first visit', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', theme: 'dark' });
    localStorage.setItem(FIRST_STEPS_KEY, 'done');
    const view = renderDesk(true);
    await waitFor(() => {
      const art = view.container.querySelector(artSelector);
      expect(art).toHaveAttribute('data-ornament', 'hero-night');
      expect(art).not.toHaveAttribute('data-still');
      expect(art).toHaveAttribute('data-replay', 'true');
      expect(art?.querySelector('.m-light')).toBeTruthy();
    });
    // The night scene leaves the full desk entrance for a later Light or Sepia visit.
    expect(hasSeen('desk-hero')).toBe(false);
  });

  it('omits the empty art while First steps is visible', async () => {
    const { container } = renderDesk(true);
    expect(await screen.findByRole('heading', { name: 'First steps' })).toBeVisible();
    expect(container.querySelector('.welcome-empty-art')).toBeNull();
    expect(hasSeen('desk-hero')).toBe(false);
  });

  it('omits the empty art while Recent reading contains documents', async () => {
    const db = await getDatabase();
    await db.put('documents', {
      id: 'phase21-recent', name: 'Already open.pdf', size: 1000, numPages: 2, lastPage: 1, lastOpenedAt: 1,
    });
    localStorage.setItem(FIRST_STEPS_KEY, 'done');

    const { container } = renderDesk(true);
    expect(await screen.findByRole('button', { name: /Resume Already open\.pdf/ })).toBeVisible();
    expect(container.querySelector('.welcome-empty-art')).toBeNull();
    expect(hasSeen('desk-hero')).toBe(false);
  });
});
