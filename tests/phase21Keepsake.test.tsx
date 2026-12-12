// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import banner from '../src/components/ornaments/art/banner-unfurl.svg?raw';
import seal from '../src/components/ornaments/art/seal-press.svg?raw';
import { SessionEndCard } from '../src/components/reading/SessionEndCard';
import { loadArt, prepareSvg } from '../src/core/reading/rasterizeArt';
import { createSessionTracker, localDayKey } from '../src/core/reading/session';
import { palettes } from '../src/core/reading/sessionImage';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { readingStatsStorage } from '../src/core/storage/db';
import { resetReadingRhythmForTests } from '../src/store/useReadingSessionStore';
import type { ReadingSession } from '../src/types';

const tokens = readFileSync('src/styles/tokens.css', 'utf8');
function declarations(selector: string): Record<string, string> {
  const block = tokens.split(selector + ' {')[1].split('}')[0];
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]));
}

function session(): ReadingSession {
  const now = Date.now();
  return {
    id: 'one', documentId: 'doc', documentName: 'Book.pdf', startedAt: now - 600_000, endedAt: now,
    activeSeconds: 600, pagesVisited: 4, annotationsCreated: 0, wordsSaved: [],
    byDay: { [localDayKey(now)]: { seconds: 600, pages: 4 } },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetReadingRhythmForTests();
});

describe('Phase 21 session keepsakes', () => {
  it.each(['light', 'sepia', 'dark'] as const)('matches every %s print colour to its token', (theme) => {
    const root = declarations(':root');
    const values = declarations(theme === 'light' ? '.app-shell' : `.app-shell[data-theme="${theme}"]`);
    const names = {
      desk: 'desk', paper: 'sheet', line: 'line', ink: 'ink', muted: 'muted', ornament: 'quiet',
      accent: 'accent', chip: 'accent-fill', motif: 'motif-ink', motifStrong: 'motif-ink-strong',
    };
    const resolve = (name: string) => values[name].replace(/var\(--([\w-]+)\)/g, (_, key) => root[key]);
    expect(palettes[theme]).toEqual(Object.fromEntries(Object.entries(names).map(([key, name]) => [key, resolve(name)])));
  });

  it('turns animated SVGs into standalone XML and keeps final-frame paint', () => {
    for (const svg of [seal, banner]) {
      const prepared = prepareSvg(svg, palettes.dark);
      expect(prepared).not.toMatch(/var\(|currentColor|class="m-|style="--i/);
      const doc = new DOMParser().parseFromString(prepared, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      expect(doc.documentElement.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(doc.querySelector('svg[width][height]')).toBeTruthy();
    }
    expect(prepareSvg(seal, palettes.dark)).toContain('fill: ' + palettes.dark.accent);
  });

  it('skips undecodable art and releases its URL', async () => {
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:broken', revokeObjectURL: revoke });
    vi.stubGlobal('Image', class { decode() { return Promise.reject(new Error('decode')); } });
    await expect(loadArt('<svg/>', 10, 10)).resolves.toBeNull();
    expect(revoke).toHaveBeenCalledWith('blob:broken');
  });

  it('remembers crossing the last page after switching and returning, but skips rereads and partial sessions', () => {
    const ended: ReadingSession[] = [];
    const tracker = createSessionTracker({ now: () => 0, onEnd: (item) => ended.push(item) });
    const reading = { documentId: 'a', readerVisible: true, pageVisible: true, page: 8, finishPage: 12 };
    tracker.setContext(reading, 0);
    tracker.setContext({ ...reading, documentId: 'b' }, 40_000);
    tracker.setContext({ ...reading, page: 12, finishPage: undefined }, 50_000);
    tracker.setContext(reading, 60_000);
    tracker.closeDocument('a', 80_000);
    tracker.setContext({ ...reading, documentId: 'b' }, 90_000);
    tracker.closeDocument('b', 150_000);
    tracker.setContext({ ...reading, page: 12, finishPage: undefined }, 160_000);
    tracker.setContext(reading, 190_000);
    tracker.setContext({ ...reading, page: 12 }, 200_000);
    tracker.closeDocument('a', 230_000);
    expect(ended.map(({ documentId, finishedDocument }) => [documentId, finishedDocument]))
      .toEqual([['a', true], ['b', undefined], ['a', undefined]]);
  });

  it('round-trips finished and legacy sessions through opt-in backup and storage', async () => {
    const legacy = session();
    const finished = { ...legacy, id: 'two', finishedDocument: true };
    await readingStatsStorage.writeSessions([legacy, finished]);
    const backup = await createWorkspaceBackup({ includeReadingStats: true });
    const parsed = parseWorkspaceBackup(JSON.stringify(backup));
    await readingStatsStorage.writeSessions([]);
    await restoreWorkspaceBackup(parsed, 'merge');
    expect(await readingStatsStorage.readSessions()).toEqual(expect.arrayContaining([legacy, finished]));
  });

  it('falls back to a visible check and sentence when the loaded font exceeds the band', async () => {
    const item = { ...session(), finishedDocument: true };
    resetReadingRhythmForTests({ goal: { kind: 'pages', target: 1 }, sessions: [item] });
    const previous = Object.getOwnPropertyDescriptor(document, 'fonts');
    let ready!: () => void;
    const fonts = { ready: new Promise<void>((resolve) => { ready = resolve; }) };
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    try {
      const measure = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 116, 16));
      const { container } = render(<SessionEndCard session={item} theme="light" />);
      const goal = container.querySelector('.session-end-goal')!;
      expect(container.querySelector('[data-ornament="seal-press"]')).toBeTruthy();
      expect(goal.querySelector('[data-ornament="banner-unfurl"]')).toBeTruthy();
      expect(measure).not.toHaveBeenCalled();
      ready();
      await waitFor(() => expect(goal.querySelector('.session-goal-banner')).toBeNull());
      expect(goal.querySelector('svg')).toBeTruthy();
      expect(goal.querySelector('.visually-hidden')).toBeNull();
      expect(goal.textContent).toBe("Today's goal reached");
    } finally {
      if (previous) Object.defineProperty(document, 'fonts', previous);
      else Reflect.deleteProperty(document, 'fonts');
    }
  });
});
