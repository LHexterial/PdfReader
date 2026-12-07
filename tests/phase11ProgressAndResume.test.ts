// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flattenSections, sectionAt } from '../src/core/pdf/outlineSections';
import { isReadingAnchor, sampleReadingLineAnchor } from '../src/core/reading/anchor';
import { estimateRemainingSeconds, isReadingPace, MIN_PACE_SAMPLES, updatePace } from '../src/core/reading/pace';
import type { ReadingPace } from '../src/core/reading/pace';
import { createWorkspaceBackup, parseWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase, readerStorage, readingStatsStorage } from '../src/core/storage/db';
import { mergeWorkspaceSnapshots } from '../src/core/storage/syncMerge';
import { createReadingWakeLock } from '../src/platform/wakeLock';
import { initialState, readerReducer } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { recordPageDwell, resetReadingPaceForTests } from '../src/store/readingPace';
import { findLeaf } from '../src/store/windowTree';
import type { OutlineItem, PdfDocumentMeta, WorkspaceBackupV1 } from '../src/types';

const item = (id: string, title: string, pageNumber: number | null, items: OutlineItem[] = []): OutlineItem =>
  ({ id, title, pageNumber, items });

const outline = [
  item('front', 'Preface', 1),
  item('c1', 'Introduction', 3, [item('c1-1', 'Motivation', 4), item('c1-2', 'Scope', 6)]),
  item('ghost', 'Unresolved', null),
  item('c2', 'Methods', 10, [item('c2-1', 'Setup', 10), item('c2-2', 'Data', 12)]),
  item('c3a', 'Results (draft)', 15),
  item('c3', 'Results', 15),
];

const doc = (overrides: Partial<PdfDocumentMeta> = {}): PdfDocumentMeta => ({
  id: 'doc-a', name: 'Paper.pdf', size: 100, numPages: 20, lastPage: 7, lastOpenedAt: 1000, ...overrides,
});

describe('outline sections', () => {
  it('flattens resolvable entries in page order with section ends', () => {
    const top = flattenSections(outline, 20, 0);
    expect(top.map(({ id, pageNumber, endPage }) => [id, pageNumber, endPage])).toEqual([
      ['front', 1, 2], ['c1', 3, 9], ['c2', 10, 14], ['c3', 15, 20],
    ]);
    const nested = flattenSections(outline, 20, 1);
    expect(nested.find(({ id }) => id === 'c1-1')).toMatchObject({ depth: 1, pageNumber: 4, endPage: 5 });
    expect(nested.find(({ id }) => id === 'c2-2')).toMatchObject({ endPage: 14 });
    expect(flattenSections([], 20, 1)).toEqual([]);
    expect(flattenSections(outline, 20, -1)).toEqual([]);
  });

  it('finds the innermost section containing a page, including on large outlines', () => {
    const nested = flattenSections(outline, 20, 1);
    expect(sectionAt(nested, 1)?.id).toBe('front');
    expect(sectionAt(nested, 3)?.id).toBe('c1');
    expect(sectionAt(nested, 5)?.id).toBe('c1-1');
    expect(sectionAt(nested, 5, 0)?.id).toBe('c1');
    expect(sectionAt(nested, 10, 0)?.id).toBe('c2');
    expect(sectionAt(nested, 10, 1)?.id).toBe('c2-1');
    expect(sectionAt(nested, 11)?.id).toBe('c2-1');
    expect(sectionAt(flattenSections([item('late', 'Late', 5)], 20, 0), 2)).toBeUndefined();

    // Large 1000+ page outline lookup via binary search.
    const big = Array.from({ length: 200 }, (_, i) => item(`ch-${i + 1}`, `Chapter ${i + 1}`, i * 6 + 1, [
      item(`ch-${i + 1}-s1`, `Section ${i + 1}.1`, i * 6 + 3),
    ]));
    const flatBig = flattenSections(big, 1200, 1);
    expect(sectionAt(flatBig, 901)?.id).toBe('ch-151');
    expect(sectionAt(flatBig, 904)?.id).toBe('ch-151-s1');
    expect(sectionAt(flatBig, 904, 0)?.id).toBe('ch-151');
  });
});

describe('reading pace', () => {
  it('ignores skims and long absences, validates bounds, and smooths real visits', () => {
    expect(updatePace(undefined, 2, 1)).toBeUndefined();
    expect(updatePace(undefined, 900, 1)).toBeUndefined();
    expect(isReadingPace({ secondsPerPage: 2, samples: 5, updatedAt: 1 })).toBe(false);
    expect(isReadingPace({ secondsPerPage: 700, samples: 5, updatedAt: 1 })).toBe(false);
    expect(isReadingPace({ secondsPerPage: 45, samples: 0, updatedAt: 1 })).toBe(false);
    expect(isReadingPace({ secondsPerPage: 45, samples: 5, updatedAt: -1 })).toBe(false);
    expect(isReadingPace({ secondsPerPage: 45, samples: 5, updatedAt: 1 })).toBe(true);

    let pace = updatePace(undefined, 60, 1);
    expect(pace).toEqual({ secondsPerPage: 60, samples: 1, updatedAt: 1 });
    pace = updatePace(pace, 110, 2);
    expect(pace?.secondsPerPage).toBeCloseTo(70);
    expect(updatePace(pace, 3, 3)).toBe(pace);
  });

  it('estimates the time left in a section only once the pace is established', () => {
    const section = { pageNumber: 10, endPage: 14 };
    const early: ReadingPace = { secondsPerPage: 60, samples: MIN_PACE_SAMPLES - 1, updatedAt: 1 };
    expect(estimateRemainingSeconds(early, 12, section)).toBeUndefined();
    const settled = { ...early, samples: MIN_PACE_SAMPLES };
    expect(estimateRemainingSeconds(settled, 12, section)).toBe(150);
    expect(estimateRemainingSeconds(settled, 16, section)).toBeUndefined();
  });

  it('keeps reading pace device-local and excludes it from workspace backups and sync snapshots', async () => {
    await (await getDatabase()).clear('settings');
    resetReadingPaceForTests(undefined);
    expect(await readingStatsStorage.readPace()).toBeUndefined();
    // Invalid writes are ignored.
    await readingStatsStorage.writePace({ secondsPerPage: 1, samples: 0, updatedAt: -5 });
    expect(await readingStatsStorage.readPace()).toBeUndefined();

    await readingStatsStorage.writePace({ secondsPerPage: 45, samples: 6, updatedAt: 5 });
    expect(await readingStatsStorage.readPace()).toEqual({ secondsPerPage: 45, samples: 6, updatedAt: 5 });

    const backup = await createWorkspaceBackup();
    expect(JSON.stringify(backup)).not.toContain('readingPace');
    expect(JSON.stringify(backup)).not.toContain('secondsPerPage');
    const merged = mergeWorkspaceSnapshots(backup, backup, 5000);
    expect(JSON.stringify(merged)).not.toContain('readingPace');

    // Recording a dwell right as the stored pace loads merges into stored history instead of overwriting it.
    resetReadingPaceForTests(undefined);
    recordPageDwell(50, 100);
    expect(await readingStatsStorage.readPace()).toBeDefined();
  });
});

describe('reading anchors', () => {
  beforeEach(async () => {
    const db = await getDatabase();
    await db.clear('documents');
  });

  it('validates anchors and samples the 38% reading line across single, cross-page, and double-page layouts', () => {
    expect(isReadingAnchor({ page: 3, y: 0.4 }, 20)).toBe(true);
    expect(isReadingAnchor({ page: 21, y: 0.4 }, 20)).toBe(false);
    expect(isReadingAnchor({ page: 0, y: 0.4 })).toBe(false);
    expect(isReadingAnchor({ page: 2, y: 1.5 })).toBe(false);
    expect(isReadingAnchor(undefined)).toBe(false);

    const singlePages = [
      [1, { left: 20, right: 620, top: 20, bottom: 820 }],
      [2, { left: 20, right: 620, top: 836, bottom: 1636 }],
      [3, { left: 20, right: 620, top: 1652, bottom: 2452 }],
      [4, { left: 20, right: 620, top: 2468, bottom: 3268 }],
    ] as const;
    // Untouched top of page 1 records y=0 so reopening does not draw a spurious resume marker.
    expect(sampleReadingLineAnchor(singlePages, { scrollTop: 0, scrollLeft: 0, clientWidth: 640, clientHeight: 600 }, 0.38, 1))
      .toEqual({ page: 1, y: 0 });
    // Reading line at scrollTop=1952 + 228 = 2180 falls inside page 3 (top 1652, height 800) -> y = 0.66.
    expect(sampleReadingLineAnchor(singlePages, { scrollTop: 1952, scrollLeft: 0, clientWidth: 640, clientHeight: 600 }, 0.38, 3))
      .toEqual({ page: 3, y: 0.66 });
    // Viewport top near bottom of page 3 (scrollTop=2300) puts reading line at 2528 -> crosses into page 4!
    expect(sampleReadingLineAnchor(singlePages, { scrollTop: 2300, scrollLeft: 0, clientWidth: 640, clientHeight: 600 }, 0.38, 3))
      .toEqual({ page: 4, y: 0.075 });

    // Mixed page heights: page 5 is the most visible page while the 38% reading line lands on page 3.
    const mixedPages = [
      [3, { left: 20, right: 620, top: 1000, bottom: 1300 }],
      [4, { left: 20, right: 620, top: 1316, bottom: 1516 }],
      [5, { left: 20, right: 620, top: 1532, bottom: 2332 }],
    ] as const;
    expect(sampleReadingLineAnchor(mixedPages, { scrollTop: 950, scrollLeft: 0, clientWidth: 640, clientHeight: 800 }, 0.38, 5))
      .toEqual({ page: 3, y: 0.8467 });

    // Double-page spread respects preferredPage in the row containing the reading line.
    const spread = [
      [2, { left: 20, right: 420, top: 20, bottom: 620 }],
      [3, { left: 436, right: 836, top: 20, bottom: 620 }],
    ] as const;
    expect(sampleReadingLineAnchor(spread, { scrollTop: 100, scrollLeft: 0, clientWidth: 856, clientHeight: 600 }, 0.38, 3))
      .toEqual({ page: 3, y: 0.5133 });
  });

  it('writes an anchor with progress, skips tiny movements, and clears stale anchors when lastPage changes without one', async () => {
    await readerStorage.saveDocument(doc(), new Uint8Array([1]));
    await readerStorage.updateProgress('doc-a', 7, 1, 2000, { page: 7, y: 0.42 });
    expect(await readerStorage.getDocument('doc-a')).toMatchObject({ lastPage: 7, lastAnchor: { page: 7, y: 0.42 }, lastOpenedAt: 2000 });
    // Sub-epsilon move skips DB write.
    await readerStorage.updateProgress('doc-a', 7, 1, 3000, { page: 7, y: 0.4205 });
    expect((await readerStorage.getDocument('doc-a'))?.lastOpenedAt).toBe(2000);
    // Invalid anchor is ignored on same page.
    await readerStorage.updateProgress('doc-a', 7, 1, 4000, { page: 99, y: 0.1 });
    expect((await readerStorage.getDocument('doc-a'))?.lastAnchor).toEqual({ page: 7, y: 0.42 });
    // Scale-only change on same page preserves anchor.
    await readerStorage.updateProgress('doc-a', 7, 1.25, 4500);
    expect(await readerStorage.getDocument('doc-a')).toMatchObject({ lastPage: 7, scale: 1.25, lastAnchor: { page: 7, y: 0.42 } });
    // Changing lastPage without a new anchor clears the stale anchor so split panes / jumps never mix them.
    await readerStorage.updateProgress('doc-a', 8, 1.25, 5000);
    const afterPageChange = await readerStorage.getDocument('doc-a');
    expect(afterPageChange?.lastPage).toBe(8);
    expect(afterPageChange).not.toHaveProperty('lastAnchor');
  });

  it('syncs and merges anchors cleanly without inheriting stale anchors from older records, and sanitizes on export/import', async () => {
    const snapshot = (meta: PdfDocumentMeta): WorkspaceBackupV1 => ({
      format: 'lexipdf-workspace-backup', version: 1, exportedAt: 1, appVersion: '0.4.0', includesApiKey: false,
      data: { documents: [meta], annotations: [], vocab: [], bookmarks: [] },
    });
    const merged = mergeWorkspaceSnapshots(
      snapshot(doc({ lastOpenedAt: 1000, lastAnchor: { page: 7, y: 0.1 } })),
      snapshot(doc({ lastOpenedAt: 2000, lastPage: 9, lastAnchor: { page: 9, y: 0.6 } })), 3000,
    );
    expect(merged.data.documents[0]).toMatchObject({ lastPage: 9, lastAnchor: { page: 9, y: 0.6 } });

    const imported = parseWorkspaceBackup(JSON.stringify(snapshot(doc({ lastAnchor: { page: 40, y: 0.3 } }))));
    expect(imported.data.documents).toHaveLength(1);
    expect(imported.data.documents[0]).not.toHaveProperty('lastAnchor');

    // mergeDocuments must not inherit an older local anchor when a newer record has no lastAnchor.
    await readerStorage.saveDocument(doc({ lastOpenedAt: 1000, lastPage: 7, lastAnchor: { page: 7, y: 0.5 } }), new Uint8Array([1]));
    await readerStorage.mergeDocuments([doc({ lastOpenedAt: 2000, lastPage: 8 })]);
    const localMerged = await readerStorage.getDocument('doc-a');
    expect(localMerged?.lastPage).toBe(8);
    expect(localMerged).not.toHaveProperty('lastAnchor');

    // Export sanitizes malformed anchors already stored in IndexedDB.
    const db = await getDatabase();
    await db.put('documents', doc({ lastAnchor: { page: 99, y: 0.3 } }));
    const exported = await createWorkspaceBackup();
    expect(exported.data.documents[0]).not.toHaveProperty('lastAnchor');
  });

  it('opens a document at its saved anchor unless a target page is requested', () => {
    const open = (meta: PdfDocumentMeta, target?: { page: number }) => {
      const document = { instance: 1, docMeta: meta, pages: [], outline: [] } as unknown as OpenDocument;
      return readerReducer(initialState(), { type: 'opened', document, ...(target ? { target } : {}) });
    };
    const resumed = open(doc({ lastAnchor: { page: 6, y: 0.75 } }));
    const leaf = findLeaf(resumed.windowTree, resumed.activeWindowId!);
    expect(leaf).toMatchObject({ currentPage: 6, viewport: { page: 6, y: 0.75, resume: true } });
    expect(leaf?.navigation.restoreViewport).toBe(true);

    const targeted = open(doc({ lastAnchor: { page: 6, y: 0.75 } }), { page: 12 });
    expect(findLeaf(targeted.windowTree, targeted.activeWindowId!)?.viewport).toBeUndefined();

    // Mixed-height PDFs may have reading-line anchor more than 1 page away from tallest visible page; valid anchor is honored.
    const mixed = open(doc({ lastPage: 5, lastAnchor: { page: 3, y: 0.5 } }));
    expect(findLeaf(mixed.windowTree, mixed.activeWindowId!)).toMatchObject({
      currentPage: 3, viewport: { page: 3, y: 0.5, resume: true },
    });

    const outOfRange = open(doc({ lastPage: 7, lastAnchor: { page: 99, y: 0.5 } }));
    expect(findLeaf(outOfRange.windowTree, outOfRange.activeWindowId!)).toMatchObject({ currentPage: 7, viewport: undefined });
  });
});

describe('screen wake lock', () => {
  type Listener = () => void;
  let visibility: DocumentVisibilityState;
  const sentinels: Array<{ released: boolean; release: ReturnType<typeof vi.fn>; fire: Listener }> = [];
  const request = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    sentinels.length = 0;
    request.mockReset().mockImplementation(async () => {
      let onRelease: Listener = () => {};
      const sentinel = {
        released: false,
        release: vi.fn(async () => { sentinel.released = true; }),
        addEventListener: (_type: string, listener: Listener) => { onRelease = listener; },
        fire: () => onRelease(),
      };
      sentinels.push(sentinel);
      return sentinel;
    });
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('holds the screen while reading, releases when idle or hidden, and reacquires on activity or return', async () => {
    const lock = createReadingWakeLock({ idleMs: 1000 });
    lock.setActive(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(1);

    // Continuous activity keeps the lock alive past the idle window.
    await vi.advanceTimersByTimeAsync(600);
    lock.noteActivity();
    await vi.advanceTimersByTimeAsync(600);
    expect(sentinels[0].release).not.toHaveBeenCalled();

    // True idle releases the lock; subsequent activity reacquires.
    await vi.advanceTimersByTimeAsync(500);
    expect(sentinels[0].release).toHaveBeenCalled();
    lock.noteActivity();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);

    // OS-initiated release while visible is recovered on next user activity.
    sentinels[1].released = true;
    sentinels[1].fire();
    lock.noteActivity();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(3);

    // Going hidden and idle, then returning visible, clears idle and reacquires immediately.
    visibility = 'hidden';
    sentinels[2].released = true;
    sentinels[2].fire();
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1200);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(4);

    lock.setActive(false);
    expect(sentinels[3].release).toHaveBeenCalled();
    lock.dispose();
  });

  it('does not retry a refused request until something changes and ignores stale rejections after hide/show', async () => {
    request.mockRejectedValueOnce(new DOMException('Battery saver', 'NotAllowedError'));
    let rejectStale!: (error: unknown) => void;
    request.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectStale = reject; }));
    request.mockImplementationOnce(async () => {
      const sentinel = { released: false, release: vi.fn(async () => { sentinel.released = true; }), addEventListener() {} };
      sentinels.push({ ...sentinel, fire: () => {} });
      return sentinel;
    });

    const lock = createReadingWakeLock();
    lock.setActive(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(request).toHaveBeenCalledTimes(1);
    lock.noteActivity();
    await vi.advanceTimersByTimeAsync(10);
    expect(request).toHaveBeenCalledTimes(1);

    // Returning visible starts request #2; quickly hiding and showing starts request #3 before #2 rejects.
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(2);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(3);
    // Stale rejection from request #2 must not poison the fresh generation.
    rejectStale(new DOMException('Hidden', 'NotAllowedError'));
    await vi.advanceTimersByTimeAsync(10);
    expect(sentinels).toHaveLength(1);
    lock.dispose();
  });
});
