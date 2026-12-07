// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { minutesToTime, timeToMinutes } from '../src/components/layout/AmbienceSettingsPanel';
import {
  bandBox, LAMP_BAND_RATIO, LAMP_PADDING, lampBlocks, paragraphBox, pickLampParagraph, rulerHeight, sameColumn,
} from '../src/components/viewer/lampTarget';
import { clearPaneScrolling, markPaneScrolling, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { warmthAt } from '../src/core/ambience/warmth';
import { extractPageLayout } from '../src/core/pdf/extractParagraphs';
import { extractPageFigures, FIGURE_PROBE_OPS, FIGURE_PROBE_WIDTH, figureRects } from '../src/core/pdf/pageFigures';
import { renderBitmap } from '../src/core/pdf/render';
import { clearParagraphCache, loadPageLayout, PARAGRAPH_CACHE_LIMIT, peekPageLayout } from '../src/core/pdf/paragraphCache';
import { createWorkspaceBackup, parseWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase, readingStatsStorage } from '../src/core/storage/db';
import {
  GLOSS_HIDDEN_AT, GLOSS_MIN_OPACITY, glossOpacity, localDay, pruneExposureMap, recordExposure, resetExposure,
  sanitizeExposureMap,
} from '../src/core/vocab/glossExposure';
import {
  getGlossExposureSnapshot, noteGlossLookup, noteGlossSeen, resetGlossExposureForTests,
} from '../src/store/glossExposure';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES, resolveAmbience, sanitizeAmbience } from '../src/store/readerState';
import type { NormalizedRect, WarmthPreferences } from '../src/types';

const evening: WarmthPreferences = { schedule: 'evening', strength: 0.8, startMinutes: 19 * 60, endMinutes: 7 * 60 };
const at = (hours: number, minutes = 0) => new Date(2026, 11, 7, hours, minutes);

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetScrollActivity();
  clearParagraphCache();
});

describe('evening warmth schedule', () => {
  it('ramps in across start ± 60 min, holds through midnight, and ramps out across end ± 60 min', () => {
    expect(warmthAt(at(12), evening)).toBe(0);
    expect(warmthAt(at(17, 59), evening)).toBe(0);
    expect(warmthAt(at(18), evening)).toBe(0);
    expect(warmthAt(at(18, 30), evening)).toBeCloseTo(0.2);
    expect(warmthAt(at(19), evening)).toBeCloseTo(0.4);
    expect(warmthAt(at(20), evening)).toBeCloseTo(0.8);
    expect(warmthAt(at(0), evening)).toBeCloseTo(0.8);
    expect(warmthAt(at(3, 15), evening)).toBeCloseTo(0.8);
    expect(warmthAt(at(6), evening)).toBeCloseTo(0.8);
    expect(warmthAt(at(7), evening)).toBeCloseTo(0.4);
    expect(warmthAt(at(7, 30), evening)).toBeCloseTo(0.2);
    expect(warmthAt(at(8), evening)).toBe(0);
    expect(warmthAt(at(9), evening)).toBe(0);
  });

  it('handles windows that do not cross midnight, overlapping ramps, always and off', () => {
    const afternoon = { ...evening, strength: 1, startMinutes: 13 * 60, endMinutes: 17 * 60 };
    expect(warmthAt(at(11, 59), afternoon)).toBe(0);
    expect(warmthAt(at(15), afternoon)).toBe(1);
    expect(warmthAt(at(18, 1), afternoon)).toBe(0);
    expect(warmthAt(at(23), afternoon)).toBe(0);
    // A 60-minute window: the ramps meet before reaching full strength.
    const short = { ...evening, strength: 1, startMinutes: 22 * 60, endMinutes: 23 * 60 };
    expect(warmthAt(at(22, 30), short)).toBeCloseTo(0.75);
    expect(warmthAt(at(22, 30), short)).toBeLessThan(1);
    expect(warmthAt(at(12), { ...evening, schedule: 'always' })).toBe(0.8);
    expect(warmthAt(at(23), { ...evening, schedule: 'off' })).toBe(0);
    expect(warmthAt(at(23), { ...evening, startMinutes: 600, endMinutes: 600 })).toBe(0);
  });

  it('stays continuous when the evening window leaves less than two hours of daylight', () => {
    // 19:00 → 18:30 is a 23.5-hour night: yesterday's fall and today's rise overlap around 18:00–20:00.
    const long = { ...evening, strength: 1, startMinutes: 19 * 60, endMinutes: 18 * 60 + 30 };
    const maxStep = 1 / 120 + 1e-9;
    let previous = warmthAt(new Date(2026, 11, 6, 23, 59), long);
    for (let minute = 0; minute < 24 * 60; minute++) {
      const value = warmthAt(new Date(2026, 11, 7, 0, minute), long);
      expect(Math.abs(value - previous), `at ${minutesToTime(minute)}`).toBeLessThanOrEqual(maxStep);
      previous = value;
    }
    // At 18:00 the old envelope (0.75, still falling) wins over the new one (0, just rising): no jump to 0.
    expect(warmthAt(at(17, 59), long)).toBeCloseTo(1 - 29 / 120);
    expect(warmthAt(at(18), long)).toBeCloseTo(0.75);
    expect(warmthAt(at(18, 1), long)).toBeCloseTo(1 - 31 / 120);
    // The dimmest moment sits where the two ramps cross, then warmth climbs back to full by 20:00.
    expect(warmthAt(at(18, 45), long)).toBeCloseTo(0.375);
    expect(warmthAt(at(20), long)).toBe(1);
    expect(warmthAt(at(12), long)).toBe(1);
  });
});

describe('gloss exposure', () => {
  it('counts at most once per day, resets on lookup and fades from 1 to 0.3 before hiding at 12', () => {
    let map = recordExposure({}, 'entropy', '2026-12-07');
    expect(map.entropy).toEqual({ count: 1, lastCountedDay: '2026-12-07' });
    expect(recordExposure(map, 'entropy', '2026-12-07')).toBe(map);
    map = recordExposure(map, 'entropy', '2026-12-08');
    expect(map.entropy.count).toBe(2);
    // A lookup restores the gloss and stamps the day, so that day's sightings do not fade it again.
    const looked = resetExposure(map, 'entropy', '2026-12-09');
    expect(looked.entropy).toEqual({ count: 0, lastCountedDay: '2026-12-09' });
    expect(resetExposure(looked, 'entropy', '2026-12-09')).toBe(looked);
    expect(recordExposure(looked, 'entropy', '2026-12-09')).toBe(looked);
    expect(recordExposure(looked, 'entropy', '2026-12-10').entropy).toEqual({ count: 1, lastCountedDay: '2026-12-10' });
    expect(resetExposure(map, '', '2026-12-09')).toBe(map);
    expect(recordExposure(map, '', '2026-12-09')).toBe(map);
    // Old lookup stamps are dropped on load; today's stamp and real counts stay.
    const stamped = { ...looked, nebula: { count: 0, lastCountedDay: '2026-12-01' } };
    expect(pruneExposureMap(stamped, '2026-12-09')).toEqual(looked);
    expect(pruneExposureMap(looked, '2026-12-09')).toBe(looked);
    expect(pruneExposureMap(looked, '2026-12-10')).toEqual({});

    expect(glossOpacity(undefined)).toBe(1);
    expect(glossOpacity({ count: 1, lastCountedDay: 'x' })).toBeLessThan(1);
    expect(glossOpacity({ count: GLOSS_HIDDEN_AT - 1, lastCountedDay: 'x' })).toBeCloseTo(GLOSS_MIN_OPACITY);
    expect(glossOpacity({ count: GLOSS_HIDDEN_AT, lastCountedDay: 'x' })).toBe(0);
    let previous = 1;
    for (let count = 1; count < GLOSS_HIDDEN_AT; count++) {
      const opacity = glossOpacity({ count, lastCountedDay: 'x' });
      expect(opacity).toBeLessThan(previous);
      previous = opacity;
    }
    expect(localDay(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(sanitizeExposureMap({ a: { count: 2, lastCountedDay: '2026-12-07' }, b: { count: -1 }, c: 'x' }))
      .toEqual({ a: { count: 2, lastCountedDay: '2026-12-07' } });
    expect(sanitizeExposureMap({ a: { count: 0, lastCountedDay: '2026-12-07' } })).toEqual({ a: { count: 0, lastCountedDay: '2026-12-07' } });
  });

  it('stores exposures device-locally (never in backups) and lookups restore the gloss', async () => {
    const db = await getDatabase();
    await db.clear('settings');
    resetGlossExposureForTests();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    noteGlossSeen('entropy', at(20));
    noteGlossSeen('entropy', at(22));
    expect(getGlossExposureSnapshot().entropy.count).toBe(1);
    noteGlossSeen('entropy', new Date(2026, 11, 8, 9));
    expect(getGlossExposureSnapshot().entropy.count).toBe(2);
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    await vi.waitFor(async () => expect((await readingStatsStorage.readGlossExposure()).entropy?.count).toBe(2));

    const backup = await createWorkspaceBackup();
    expect(JSON.stringify(backup)).not.toContain('entropy');
    expect(parseWorkspaceBackup(JSON.stringify(backup)).data).not.toHaveProperty('glossExposure');

    noteGlossLookup('Entropy', at(20));
    expect(getGlossExposureSnapshot().entropy).toEqual({ count: 0, lastCountedDay: '2026-12-07' });
    // The rest of that day's sightings are suppressed; the next day counts again.
    noteGlossSeen('entropy', at(23));
    expect(getGlossExposureSnapshot().entropy.count).toBe(0);
    noteGlossSeen('entropy', new Date(2026, 11, 8, 9));
    expect(getGlossExposureSnapshot().entropy.count).toBe(1);
  });

  it('never writes to IndexedDB for a lookup that changes nothing', async () => {
    const read = vi.spyOn(readingStatsStorage, 'readGlossExposure').mockResolvedValue({});
    const write = vi.spyOn(readingStatsStorage, 'writeGlossExposure').mockResolvedValue(undefined);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    // A new session, fading glosses off (no gloss layer subscribed): looking up a never-seen word is a no-op,
    // both while the stored counts are still loading and once they have loaded.
    resetGlossExposureForTests({}, { fresh: true });
    noteGlossLookup('Nebula', at(20));
    await vi.runAllTimersAsync();
    expect(read).toHaveBeenCalledTimes(1);
    noteGlossLookup('Nebula', at(21));
    await vi.runAllTimersAsync();
    expect(getGlossExposureSnapshot()).toEqual({});
    expect(write).not.toHaveBeenCalled();

    // Repeating a lookup on a word already stamped today is a no-op too.
    resetGlossExposureForTests({ nebula: { count: 0, lastCountedDay: '2026-12-07' } });
    noteGlossLookup('nebula', at(22));
    await vi.runAllTimersAsync();
    expect(write).not.toHaveBeenCalled();

    // A real change is written once, after the debounce.
    noteGlossSeen('quasar', at(22));
    noteGlossLookup('Nebula', new Date(2026, 11, 8, 9));
    await vi.advanceTimersByTimeAsync(1000);
    expect(write).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toEqual({
      quasar: { count: 1, lastCountedDay: '2026-12-07' },
      nebula: { count: 0, lastCountedDay: '2026-12-08' },
    });
  });
});

describe('phase 12 ambience preferences', () => {
  it('fills every new field from the defaults, clamps ranges, and keeps older snapshots valid', () => {
    expect(resolveAmbience({})).toEqual(DEFAULT_AMBIENCE);
    expect(DEFAULT_AMBIENCE.lamp.mode).toBe('off');
    expect(DEFAULT_AMBIENCE.ruler.enabled).toBe(false);
    expect(DEFAULT_AMBIENCE.warmth.schedule).toBe('off');
    expect(DEFAULT_AMBIENCE.paperTexture).toBe(false);
    expect(DEFAULT_AMBIENCE.fadingGloss).toBe(false);
    expect(DEFAULT_AMBIENCE).not.toHaveProperty('soundscape');
    // A Phase 11 snapshot without any Phase 12 fields.
    const legacy = { motion: 'full', delights: false, keepAwake: true, chapterCardDepth: 2, sectionProgress: true };
    expect(sanitizeAmbience(legacy)).toEqual({ ...DEFAULT_AMBIENCE, motion: 'full', delights: false, chapterCardDepth: 2 });
    expect(sanitizeAmbience({
      lamp: { mode: 'follow-pointer', dim: 5 },
      ruler: { enabled: true, lines: 7, tint: 'amber' },
      warmth: { schedule: 'evening', strength: -1, startMinutes: 1500, endMinutes: 300.5 },
      paperTexture: 'yes',
      fadingGloss: true,
      focusPreset: { lamp: false, soundscape: true },
      soundscape: { kind: 'rain', volume: 1 },
    })).toEqual({
      ...DEFAULT_AMBIENCE,
      lamp: { mode: 'follow-pointer', dim: 0.7 },
      ruler: { enabled: true, lines: 1, tint: 'amber' },
      warmth: { ...DEFAULT_AMBIENCE.warmth, schedule: 'evening', strength: 0 },
      fadingGloss: true,
      focusPreset: { lamp: false },
    });
    expect(sanitizeAmbience({ lamp: { dim: 0.1 } })?.lamp.dim).toBe(0.25);
  });

  it('round-trips Phase 12 settings through a workspace backup', async () => {
    const ambience = {
      ...DEFAULT_AMBIENCE,
      lamp: { mode: 'follow-scroll' as const, dim: 0.5 },
      warmth: { ...DEFAULT_AMBIENCE.warmth, schedule: 'always' as const },
    };
    const parsed = parseWorkspaceBackup(JSON.stringify({
      format: 'lexipdf-workspace-backup', version: 1, exportedAt: 1, appVersion: '0.4.0', includesApiKey: false,
      data: { documents: [], annotations: [], vocab: [], bookmarks: [], readerPreferences: { ...DEFAULT_PREFERENCES, ambience } },
    }));
    expect(parsed.data.readerPreferences?.ambience).toEqual(ambience);
  });

  it('converts panel times', () => {
    expect(minutesToTime(19 * 60)).toBe('19:00');
    expect(minutesToTime(7 * 60 + 5)).toBe('07:05');
    expect(timeToMinutes('06:30')).toBe(390);
    expect(timeToMinutes('24:00')).toBeUndefined();
    expect(timeToMinutes('')).toBeUndefined();
  });
});

function textItem(text: string, left: number, top: number, width = 220) {
  // PDF user space has y pointing up on an 800pt page; `top` is the baseline distance from the page top.
  return { str: text, transform: [10, 0, 0, 10, left, 800 - top], width, height: 10, hasEOL: true };
}

function mockPage(items: unknown[]) {
  return {
    rotate: 0,
    getViewport: () => ({
      width: 600, height: 800, userUnit: 1,
      convertToViewportPoint: (x: number, y: number) => [x, 800 - y],
    }),
    getTextContent: async () => ({ items }),
  };
}

export const twoColumnItems = [
  ...[100, 114, 128].map((top) => textItem('Left column opening paragraph text', 50, top)),
  ...[100, 114, 128].map((top) => textItem('Right column opening paragraph text', 330, top)),
  ...[300, 314, 328].map((top) => textItem('Left column second paragraph text', 50, top)),
  ...[300, 314, 328].map((top) => textItem('Right column second paragraph text', 330, top)),
];

describe('paragraph cache', () => {
  it('extracts paragraphs and the median line pitch for a two-column page', async () => {
    const layout = await extractPageLayout(mockPage(twoColumnItems) as never, 1);
    expect(layout.paragraphs).toHaveLength(4);
    expect(layout.lineHeight).toBeCloseTo(14 / 800);
    const [first, second] = layout.paragraphs;
    expect(first.rect.x).toBeCloseTo(50 / 600);
    expect(second.rect.x).toBeCloseTo(330 / 600);
    expect(sameColumn(first.rect, second.rect)).toBe(false);
    expect(sameColumn(first.rect, layout.paragraphs[2].rect)).toBe(true);
  });

  it('shares one extraction per page, evicts least recently used pages, and defers idle work while panes scroll', async () => {
    const getPage = vi.fn(async () => mockPage(twoColumnItems));
    const doc = { getPage } as unknown as PDFDocumentProxy;
    const [a, b] = await Promise.all([loadPageLayout(doc, 1, 1), loadPageLayout(doc, 1, 1)]);
    expect(a).toBe(b);
    expect(getPage).toHaveBeenCalledTimes(1);
    expect(peekPageLayout(doc, 1, 1)).toBe(a);
    // A different proxy with the same instance number never aliases.
    expect(peekPageLayout({ getPage } as unknown as PDFDocumentProxy, 1, 1)).toBeUndefined();

    for (let page = 2; page <= PARAGRAPH_CACHE_LIMIT + 1; page++) await loadPageLayout(doc, 1, page);
    expect(peekPageLayout(doc, 1, 1)).toBeUndefined();
    expect(peekPageLayout(doc, 1, 2)).toBeDefined();

    markPaneScrolling('pane', 10_000);
    const idle = loadPageLayout(doc, 1, 99, { idle: true });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(peekPageLayout(doc, 1, 99)).toBeUndefined();
    clearPaneScrolling('pane');
    await idle;
    expect(peekPageLayout(doc, 1, 99)).toBeDefined();

    // An immediate request (the bilingual panel) starts a deferred extraction at once.
    markPaneScrolling('pane', 10_000);
    const deferred = loadPageLayout(doc, 1, 100, { idle: true });
    await loadPageLayout(doc, 1, 100);
    expect(await deferred).toBe(peekPageLayout(doc, 1, 100));
  });
});

describe('lamp targeting and ruler sizing', () => {
  const leftTop: NormalizedRect = { x: 0.08, y: 0.11, width: 0.37, height: 0.05 };
  const rightTop: NormalizedRect = { x: 0.55, y: 0.11, width: 0.37, height: 0.05 };
  const leftBottom: NormalizedRect = { x: 0.08, y: 0.36, width: 0.37, height: 0.05 };
  const rightBottom: NormalizedRect = { x: 0.55, y: 0.36, width: 0.37, height: 0.05 };
  const page = [leftTop, rightTop, leftBottom, rightBottom];

  it('lights the paragraph at the reading line, one column at a time', () => {
    expect(pickLampParagraph(page, 0.13)).toBe(leftTop);
    expect(pickLampParagraph(page, 0.13, { column: rightBottom })).toBe(rightTop);
    expect(pickLampParagraph(page, 0.38, { column: rightTop })).toBe(rightBottom);
    expect(pickLampParagraph(page, 0.13, { x: 0.7 })).toBe(rightTop);
    // Between paragraphs the nearest one wins.
    expect(pickLampParagraph(page, 0.3)).toBe(leftBottom);
    expect(pickLampParagraph([], 0.3)).toBeUndefined();
  });

  it('maps paragraphs to padded page boxes and falls back to a 22% band', () => {
    const box = { left: 24, top: 100, width: 600, height: 800 };
    expect(paragraphBox(box, leftTop)).toEqual({
      left: 24 + 0.08 * 600 - LAMP_PADDING, top: 100 + 0.11 * 800 - LAMP_PADDING,
      width: 0.37 * 600 + 2 * LAMP_PADDING, height: 0.05 * 800 + 2 * LAMP_PADDING,
    });
    expect(bandBox(box, 400, 600)).toEqual({ left: 24, top: 400 - 600 * LAMP_BAND_RATIO / 2, width: 600, height: 600 * LAMP_BAND_RATIO });
  });

  it('sizes the ruler from the line pitch times the line count, else 1.6em', () => {
    expect(rulerHeight(14, 2, 1)).toBe(28);
    expect(rulerHeight(undefined, 1, 1)).toBeCloseTo(25.6);
    expect(rulerHeight(undefined, 3, 1.5)).toBeCloseTo(25.6 * 1.5 * 3);
  });
});

beforeEach(() => {
  resetGlossExposureForTests();
});

describe('figures for the reading lamp', () => {
  /** PDF.js image coordinates for an axis-aligned image: shared corner, then one corner along each edge. */
  const image = (x: number, y: number, width: number, height: number) => [x, y + height, x, y, x + width, y + height];

  it('keeps real images, drops icons and page backgrounds, and merges image strips into one figure', () => {
    const rects = figureRects([
      ...image(0.1, 0.2, 0.8, 0.1),
      ...image(0.1, 0.305, 0.8, 0.1), // a second strip of the same picture, 0.005 below
      ...image(0.5, 0.7, 0.02, 0.02), // an icon
      ...image(0, 0, 1, 1), // a scanned page or background
      ...image(0.6, 0.6, 0.3, 0.2),
    ]);
    expect(rects).toHaveLength(2);
    expect(rects[0].x).toBeCloseTo(0.1);
    expect(rects[0].y).toBeCloseTo(0.2);
    expect(rects[0].width).toBeCloseTo(0.8);
    expect(rects[0].height).toBeCloseTo(0.205);
    expect(rects[1]).toMatchObject({ x: expect.closeTo(0.6), y: expect.closeTo(0.6) });
    expect(figureRects(null)).toEqual([]);
    expect(figureRects(image(0.1, 0.1, 0.5, 0)).length).toBe(0);
  });

  it('bounds rotated images and corrects for the probe canvas being rounded to whole pixels', () => {
    // A square rotated 45° around (0.5, 0.5): corners at (0.5, 0.3), (0.3, 0.5), (0.7, 0.5).
    const [rotated] = figureRects([0.5, 0.3, 0.3, 0.5, 0.7, 0.5]);
    expect(rotated.x).toBeCloseTo(0.3);
    expect(rotated.y).toBeCloseTo(0.3);
    expect(rotated.width).toBeCloseTo(0.4);
    expect(rotated.height).toBeCloseTo(0.4);
    const [scaled] = figureRects(image(0.1, 0.1, 0.5, 0.5), 1, 1.01);
    expect(scaled.y).toBeCloseTo(0.101);
    expect(scaled.height).toBeCloseTo(0.505);
  });

  it('probes with an image-only render on a small offscreen canvas, reusing the page’s annotation mode', async () => {
    const calls: Array<{ canvas: HTMLCanvasElement; viewport: { width: number; rotation: number }; annotationMode: number;
      recordImages: boolean; operationsFilter: (index: number, list: { fnArray: number[] }) => boolean }> = [];
    const page = {
      imageCoordinates: null as number[] | null,
      getViewport: ({ scale = 1, rotation = 0 }: { scale?: number; rotation?: number }) => ({ width: 600 * scale, height: 800 * scale, rotation }),
      render(params: (typeof calls)[number]) {
        calls.push(params);
        if (params.recordImages) this.imageCoordinates = image(0.1, 0.25, 0.8, 0.2);
        return { promise: Promise.resolve(), cancel() {} };
      },
    };
    // The page was last drawn without markup annotations (AnnotationMode.ENABLE_FORMS).
    void renderBitmap(page as never, document.createElement('canvas'), page.getViewport({ scale: 1 }) as never, 1, true);

    const figures = await extractPageFigures(page as never);
    expect(figures).toHaveLength(1);
    expect(figures[0].y).toBeCloseTo(0.25);
    const probe = calls.at(-1)!;
    expect(probe.recordImages).toBe(true);
    expect(probe.annotationMode).toBe(2);
    expect(probe.viewport.rotation).toBe(0);
    expect(probe.canvas.isConnected).toBe(false);
    expect(probe.viewport.width).toBe(FIGURE_PROBE_WIDTH);

    // dependency, save, transform, showText, constructPath, paintImageXObject, beginAnnotation, paintImageXObject,
    // endAnnotation, paintInlineImageXObject, form begin/end, restore.
    const fnArray = [1, 10, 12, 44, 91, 85, 80, 85, 81, 86, 74, 75, 11];
    expect(fnArray.map((_, index) => probe.operationsFilter(index, { fnArray })))
      .toEqual([true, true, true, false, false, true, false, false, false, true, true, true, true]);

    // Recorded coordinates are reused without another render, and a failed probe lights text only.
    const renders = calls.length;
    expect(await extractPageFigures(page as never)).toEqual(figures);
    expect(calls).toHaveLength(renders);
    const failing = { ...page, imageCoordinates: null, render: () => ({ promise: Promise.reject(new Error('cancelled')), cancel() {} }) };
    expect(await extractPageFigures(failing as never)).toEqual([]);
  });

  it('uses the operator codes of the installed PDF.js', async () => {
    const { OPS } = await import('pdfjs-dist');
    for (const [name, code] of Object.entries(FIGURE_PROBE_OPS)) expect(OPS[name as keyof typeof OPS], name).toBe(code);
  });

  it('lights figures as blocks and folds text that sits inside them', () => {
    const paragraph: NormalizedRect = { x: 0.1, y: 0.1, width: 0.8, height: 0.08 };
    const figure: NormalizedRect = { x: 0.1, y: 0.2, width: 0.8, height: 0.3 };
    const label: NormalizedRect = { x: 0.3, y: 0.3, width: 0.2, height: 0.02 };
    const caption: NormalizedRect = { x: 0.1, y: 0.51, width: 0.8, height: 0.04 };
    const blocks = lampBlocks([paragraph, label, caption], [figure]);
    expect(blocks).toEqual([paragraph, caption, figure]);
    expect(pickLampParagraph(blocks, 0.31)).toBe(figure);
    expect(pickLampParagraph(blocks, 0.53)).toBe(caption);
    expect(lampBlocks([paragraph])).toEqual([paragraph]);
  });
});
