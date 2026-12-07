// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSmoothWheelController } from '../src/components/viewer/smoothWheel';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { mergeWorkspaceSnapshots } from '../src/core/storage/syncMerge';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES, resolveAmbience, sanitizeAmbience } from '../src/store/readerState';
import type { ReaderPreferences, WorkspaceBackupV1 } from '../src/types';
import { abortActiveViewTransition, prefersReducedMotion, runViewTransition, setMotionPreference } from '../src/utils/motion';

let systemReduced = false;

function backupWith(readerPreferences: unknown): string {
  return JSON.stringify({
    format: 'lexipdf-workspace-backup', version: 1, exportedAt: 1000, appVersion: '0.4.0', includesApiKey: false,
    data: { documents: [], annotations: [], vocab: [], bookmarks: [], readerPreferences },
  });
}

beforeEach(() => {
  systemReduced = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: systemReduced && query === '(prefers-reduced-motion: reduce)',
    addEventListener() {}, removeEventListener() {},
  }));
});

afterEach(() => {
  abortActiveViewTransition();
  setMotionPreference('system');
  Reflect.deleteProperty(document, 'startViewTransition');
  delete document.documentElement.dataset.viewTransition;
  vi.unstubAllGlobals();
});

describe('ambience preferences', () => {
  it('falls back to the defaults field by field', () => {
    expect(resolveAmbience({})).toEqual(DEFAULT_AMBIENCE);
    expect(sanitizeAmbience(null)).toBeUndefined();
    expect(sanitizeAmbience([])).toBeUndefined();
    expect(sanitizeAmbience({ motion: 'wild', delights: 'yes', keepAwake: false, chapterCardDepth: 7 })).toEqual({
      ...DEFAULT_AMBIENCE, keepAwake: false,
    });
    expect(resolveAmbience({ ambience: { ...DEFAULT_AMBIENCE, motion: 'reduced', chapterCardDepth: 2, sectionProgress: false } }))
      .toEqual({ ...DEFAULT_AMBIENCE, motion: 'reduced', chapterCardDepth: 2, sectionProgress: false });
  });

  it('keeps older backups unchanged across parse, restore, and sync merge, and sanitizes malformed stored ambience on read/export', async () => {
    const db = await getDatabase();
    await db.clear('settings');

    const legacy = parseWorkspaceBackup(backupWith({ ...DEFAULT_PREFERENCES }));
    expect(legacy.data.readerPreferences).not.toHaveProperty('ambience');
    await restoreWorkspaceBackup(legacy, 'replace');
    expect(await readerStorage.readPreferences()).not.toHaveProperty('ambience');
    const mergedLegacy = mergeWorkspaceSnapshots(legacy, { ...legacy, exportedAt: 2000 }, 3000);
    expect(mergedLegacy.data.readerPreferences).not.toHaveProperty('ambience');

    const imported = parseWorkspaceBackup(backupWith({
      ...DEFAULT_PREFERENCES, ambience: { motion: 'full', delights: false, keepAwake: 'no', chapterCardDepth: 2 },
    }));
    expect(imported.data.readerPreferences?.ambience).toEqual({
      ...DEFAULT_AMBIENCE, motion: 'full', delights: false, chapterCardDepth: 2,
    });

    // Malformed ambience written directly into IndexedDB is sanitized on read and export.
    await db.put('settings', {
      ...DEFAULT_PREFERENCES,
      ambience: { motion: 'invalid', delights: 123, keepAwake: false, chapterCardDepth: 99, sectionProgress: 'bad' },
    } as unknown as ReaderPreferences, 'reader');
    expect((await readerStorage.readPreferences())?.ambience).toEqual({ ...DEFAULT_AMBIENCE, keepAwake: false });
    const exported = await createWorkspaceBackup();
    expect(exported.data.readerPreferences?.ambience).toEqual({ ...DEFAULT_AMBIENCE, keepAwake: false });
  });

  it('round-trips through backup and restore, and sync merges it with the newer preferences', async () => {
    const db = await getDatabase();
    await db.clear('settings');
    const ambience = { ...DEFAULT_AMBIENCE, motion: 'reduced' as const, keepAwake: false };
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, ambience });
    const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
    await readerStorage.writePreferences(DEFAULT_PREFERENCES);
    await restoreWorkspaceBackup(backup, 'replace');
    expect((await readerStorage.readPreferences())?.ambience).toEqual(ambience);

    const snapshot = (exportedAt: number, preferences: ReaderPreferences): WorkspaceBackupV1 => ({
      format: 'lexipdf-workspace-backup', version: 1, exportedAt, appVersion: '0.4.0', includesApiKey: false,
      data: { documents: [], annotations: [], vocab: [], bookmarks: [], readerPreferences: preferences },
    });
    const merged = mergeWorkspaceSnapshots(
      snapshot(1000, DEFAULT_PREFERENCES), snapshot(2000, { ...DEFAULT_PREFERENCES, ambience }), 3000,
    );
    expect(merged.data.readerPreferences?.ambience).toEqual(ambience);
  });
});

describe('motion preference', () => {
  it('combines the system setting with the reader preference', () => {
    expect(prefersReducedMotion('system')).toBe(false);
    expect(prefersReducedMotion('reduced')).toBe(true);
    systemReduced = true;
    expect(prefersReducedMotion('system')).toBe(true);
    expect(prefersReducedMotion('full')).toBe(false);
    setMotionPreference('full');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('runs view transitions safely across rapid switches, ready rejections, and mid-transition reduced-motion switches', async () => {
    const update = vi.fn();
    runViewTransition(update);
    expect(update).toHaveBeenCalledTimes(1);

    let finishFirst!: () => void;
    let finishSecond!: () => void;
    const skipFirst = vi.fn();
    const skipSecond = vi.fn();
    const calls: Array<{ finish: () => void; skip: ReturnType<typeof vi.fn> }> = [];
    const startViewTransition = vi.fn((callback: () => void) => {
      callback();
      const index = calls.length;
      const finished = new Promise<void>((resolve) => {
        if (index === 0) finishFirst = resolve;
        else finishSecond = resolve;
      });
      const skip = index === 0 ? skipFirst : skipSecond;
      calls.push({ finish: index === 0 ? finishFirst : finishSecond, skip });
      return {
        finished,
        ready: index === 0 ? Promise.reject(new DOMException('Skipped', 'AbortError')) : Promise.resolve(),
        skipTransition: skip,
      };
    });
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: startViewTransition });

    setMotionPreference('reduced');
    runViewTransition(update);
    expect(update).toHaveBeenCalledTimes(2);
    expect(startViewTransition).not.toHaveBeenCalled();

    setMotionPreference('full');
    runViewTransition(update, { origin: { x: 120.4, y: 30 } });
    expect(document.documentElement.dataset.viewTransition).toBe('theme');
    expect(document.documentElement.style.getPropertyValue('--vt-x')).toBe('120px');

    // Supersede first transition with a second; finishing the first must not strip the second's styling.
    runViewTransition(update, { origin: { x: 240, y: 50 } });
    finishFirst();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.dataset.viewTransition).toBe('theme');
    expect(document.documentElement.style.getPropertyValue('--vt-x')).toBe('240px');

    // Switching to reduced motion mid-transition aborts the active transition cleanly.
    setMotionPreference('reduced');
    expect(skipSecond).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.viewTransition).toBeUndefined();
    finishSecond();
    await Promise.resolve();

    // Delayed callback edge cases:
    // 1) Switching to reduced motion commits a pending theme instead of swallowing it; a subsequent choice still wins.
    let delayedCallback: (() => void) | undefined;
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: vi.fn((callback: () => void) => {
        delayedCallback = callback;
        return { finished: Promise.resolve(), ready: Promise.resolve(), skipTransition: vi.fn() };
      }),
    });
    let theme = 'light';
    setMotionPreference('full');
    runViewTransition(() => { theme = 'sepia'; });
    expect(theme).toBe('light');
    setMotionPreference('reduced');
    expect(theme).toBe('sepia');
    runViewTransition(() => { theme = 'dark'; });
    expect(theme).toBe('dark');
    delayedCallback?.();
    expect(theme).toBe('dark');

    // 2) Picking back the already-committed theme cancels a pending transition to another theme without running it.
    theme = 'light';
    setMotionPreference('full');
    runViewTransition(() => { theme = 'sepia'; });
    abortActiveViewTransition(false);
    delayedCallback?.();
    expect(theme).toBe('light');
  });

  it('routes smooth wheel scrolling through the unified motion preference', () => {
    const node = document.createElement('div');
    Object.defineProperty(node, 'scrollHeight', { value: 2000 });
    Object.defineProperty(node, 'clientHeight', { value: 600 });
    let scheduledStep: FrameRequestCallback | undefined;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { scheduledStep = cb; return 1; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const controller = createSmoothWheelController(node);
    const wheel = () => new WheelEvent('wheel', { deltaY: 120, deltaMode: 0, cancelable: true });

    // User chooses Reduced even when OS allows motion -> no glide.
    setMotionPreference('reduced');
    expect(controller.handleWheel(wheel())).toBe(false);

    // User chooses Full even when OS prefers reduced motion -> glides.
    systemReduced = true;
    setMotionPreference('full');
    expect(controller.handleWheel(wheel())).toBe(true);
    expect(controller.isGliding()).toBe(true);

    // Switching to reduced mid-glide stops the animation on the next step.
    setMotionPreference('reduced');
    scheduledStep?.(performance.now() + 16);
    expect(controller.isGliding()).toBe(false);
  });
});
