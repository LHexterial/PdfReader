// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { minutesToTime, timeToMinutes } from '../src/components/layout/AmbienceSettingsPanel';
import {
  bandBox, LAMP_BAND_RATIO, LAMP_PADDING, lampBlocks, paragraphBox, pickLampParagraph, rulerHeight, sameColumn,
} from '../src/components/viewer/lampTarget';
import { clearPaneScrolling, clearPaneZooming, markPaneScrolling, markPaneZooming, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { warmthAt } from '../src/core/ambience/warmth';
import { extractPageLayout } from '../src/core/pdf/extractParagraphs';
import {
  detectPageFigures, extractPageDrawings, extractPageDrawingsFromOperatorList, FIGURE_PROBE_OPS, isCaptionParagraph,
} from '../src/core/pdf/pageFigures';
import { renderBitmap } from '../src/core/pdf/render';
import {
  clearParagraphCache, loadPageDrawings, loadPageLayout, PARAGRAPH_CACHE_LIMIT, peekPageDrawings, peekPageLayout,
} from '../src/core/pdf/paragraphCache';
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
    // Pointer in the center gutter or right margin stays on the right column instead of snapping back to the left column.
    expect(pickLampParagraph(page, 0.13, { x: 0.52, column: rightTop, current: rightTop })).toBe(rightTop);
    expect(pickLampParagraph(page, 0.13, { x: 0.96, column: rightTop })).toBe(rightTop);
    // Grazing whitespace just outside the currently lit block holds it steadily (hysteresis).
    expect(pickLampParagraph(page, 0.175, { x: 0.7, column: rightTop, current: rightTop })).toBe(rightTop);
    // Across a wide gap (0.16..0.36, midpoint 0.26), `current` keeps a steady deadband around the midpoint.
    expect(pickLampParagraph(page, 0.264, { x: 0.7, column: rightTop, current: rightTop })).toBe(rightTop);
    expect(pickLampParagraph(page, 0.27, { x: 0.7, column: rightTop, current: rightTop })).toBe(rightBottom);
    expect(pickLampParagraph(page, 0.256, { x: 0.7, column: rightBottom, current: rightBottom })).toBe(rightBottom);
    expect(pickLampParagraph(page, 0.25, { x: 0.7, column: rightBottom, current: rightBottom })).toBe(rightTop);
    // Overlapping blocks hold `current` so borders never flicker.
    const overlapA: NormalizedRect = { x: 0.1, y: 0.2, width: 0.5, height: 0.2 };
    const overlapB: NormalizedRect = { x: 0.3, y: 0.25, width: 0.4, height: 0.2 };
    expect(pickLampParagraph([overlapA, overlapB], 0.3, { x: 0.4, current: overlapB })).toBe(overlapB);
    expect(pickLampParagraph([overlapA, overlapB], 0.3, { current: overlapB })).toBe(overlapB);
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
  const op = FIGURE_PROBE_OPS;
  type Operation = [number, unknown[]?];
  const viewport = { width: 100, height: 100, transform: [1, 0, 0, 1, 0, 0] };
  const operatorList = (operations: Operation[]) => ({
    fnArray: operations.map(([code]) => code),
    argsArray: operations.map(([, args]) => args ?? null),
  });
  const extract = (operations: Operation[], view = viewport) =>
    extractPageDrawingsFromOperatorList(operatorList(operations), view);
  const path = (box: number[], paint: number = op.fill): Operation => [op.constructPath, [paint, [], box]];
  const matrix = (x: number, y: number, width: number, height: number) => [width, 0, 0, height, x, y];
  const image = (x: number, y: number, width: number, height: number, kind: number = op.paintImageXObject): Operation[] =>
    [[op.save], [op.transform, matrix(x, y, width, height)], [kind], [op.restore]];
  const box = (x: number, y: number, width: number, height: number) => ({
    x: expect.closeTo(x, 8), y: expect.closeTo(y, 8), width: expect.closeTo(width, 8), height: expect.closeTo(height, 8),
  });

  it('uses the operator codes of the installed PDF.js', async () => {
    const { OPS } = await import('pdfjs-dist');
    for (const [name, code] of Object.entries(FIGURE_PROBE_OPS)) expect(OPS[name as keyof typeof OPS], name).toBe(code);
  });

  it('clips raster strips, applies the group matrix only to the clip, and skips annotations and soft masks', () => {
    const drawings = extract([
      [op.beginGroup, [{ bbox: [0, 0, 70, 30], matrix: matrix(10, 20, 1, 1) }]],
      [op.clip], path([15, 0, 95, 90], op.endPath),
      [op.eoClip], path([0, 23, 95, 80], op.endPath),
      ...image(0, 19, 90, 14),
      ...image(0, 34, 90, 20, op.paintInlineImageXObject),
      [op.beginGroup, [{ smask: {} }]],
      [op.beginGroup, [{ bbox: [0, 0, 1, 1] }]],
      [op.paintFormXObjectBegin, [null, [0, 0, 100, 100]]],
      ...image(15, 25, 45, 15),
      [op.paintFormXObjectEnd], [op.endGroup], [op.endGroup],
      [op.endGroup],
      [op.beginAnnotation], [op.beginAnnotation], ...image(20, 20, 60, 60), [op.endAnnotation], [op.endAnnotation],
      [op.save], [op.clip], path([110, 110, 120, 120], op.endPath), ...image(0, 0, 100, 100), [op.restore],
      [op.setFillRGBColor, ['#ffffff']], ...image(10, 60, 50, 25, op.paintImageMaskXObject),
      [op.setFillRGBColor, ['#000000']], ...image(10, 60, 50, 25, op.paintImageMaskXObject),
      ...image(70, 75, 2, 2), ...image(0, 0, 100, 100),
    ]);
    expect(drawings.forms).toEqual([]);
    expect(drawings.shapes).toEqual([]);
    expect(drawings.images).toEqual([
      box(0.15, 0.23, 0.65, 0.10), box(0.15, 0.34, 0.65, 0.16), box(0.10, 0.60, 0.50, 0.25),
      box(0.70, 0.75, 0.02, 0.02), box(0, 0, 1, 1),
    ]);
    expect(detectPageFigures(drawings)).toEqual([box(0.15, 0.23, 0.65, 0.27), box(0.10, 0.60, 0.50, 0.25)]);
  });

  it('bounds rotated images and reads the packed group and repeat layouts, including mask skew', () => {
    const drawings = extract([
      [op.save], [op.transform, [20, 20, -20, 20, 50, 10]], [op.paintImageXObject], [op.restore],
      [op.paintImageXObjectRepeat, ['img', 10, 12, new Float32Array([0, 0, 11, 0])]],
      [op.paintImageMaskXObjectRepeat, [{}, 15, 2, -3, 10, new Float32Array([20, 60])]],
      [op.paintImageMaskXObjectGroup, [[{ transform: matrix(50, 60, 20, 10) }]]],
      [op.paintInlineImageXObjectGroup, [{}, [{ transform: matrix(75, 70, 20, 20) }]]],
      [op.setGState, [[['ca', 0.01]]]], [op.paintImageMaskXObjectGroup, [[{ transform: matrix(1, 1, 50, 50) }]]],
      [op.paintImageMaskXObjectRepeat, [{}, 10, 0, 0, 10, [0, 0]]],
    ]);
    expect(drawings.images).toEqual([
      box(0.30, 0.10, 0.40, 0.40), box(0, 0, 0.10, 0.12), box(0.11, 0, 0.10, 0.12),
      box(0.17, 0.60, 0.18, 0.12), box(0.50, 0.60, 0.20, 0.10), box(0.75, 0.70, 0.20, 0.20),
    ]);
  });

  it('uses tight, clipped LaTeX Form bounds and rolls up nested paints without counting text', () => {
    const drawings = extract([
      [op.paintFormXObjectBegin, [matrix(10, 12, 2, 2), [0, 0, 30, 30]]],
      path([-5, 2, 12, 6], op.stroke),
      [op.paintFormXObjectBegin, [matrix(10, 5, 1, 1), [0, 0, 8, 5]]],
      [op.shadingFill, ['shade']],
      [op.paintFormXObjectEnd],
      path([12, 7, 18, 15]),
      [op.paintFormXObjectEnd],
      [op.paintFormXObjectBegin, [null, [50, 50, 85, 80]]],
      [44, [['text only']]],
      [op.paintFormXObjectEnd],
    ], { ...viewport, transform: [1, 0, 0, -1, 0, 100] });
    expect(drawings.forms).toEqual([
      { rect: box(0.30, 0.68, 0.16, 0.10), paintCount: 1 },
      { rect: box(0.10, 0.58, 0.36, 0.26), paintCount: 3 },
    ]);
    expect(detectPageFigures(drawings)).toEqual([box(0.10, 0.58, 0.36, 0.26)]);
  });

  it('keeps an inline chart and admits a small captioned chart while discarding white fills and rules', () => {
    const drawings = extract([
      [op.setFillRGBColor, ['#fefefe']], path([4, 9, 96, 89]),
      [op.setFillRGBColor, ['rgb(250, 255, 254)']], path([8, 15, 85, 80], op.eoFill),
      [op.setFillTransparent], path([12, 12, 89, 85]),
      [op.setFillRGBColor, ['#ffffff']], [op.setFillColorN, ['pattern']], path([14, 26, 20, 34]),
      [op.setFillRGBColor, ['#fafaf9']],
      path([10, 22, 36, 22], op.stroke), path([10, 22, 10, 44], op.closeStroke),
      path([12, 25, 16, 33]), path([17, 27, 22, 36]), path([23, 28, 31, 39], op.fillStroke),
      path([0, 4, 100, 4], op.stroke), path([0, 94, 100, 95]), path([60, 43, 90, 43.5]),
      path([71, 66, 75, 71]), path([75, 66, 79, 71]),
      [op.save], [op.setGState, [[['ca', 0.01], ['CA', 0]]]],
      path([3, 3, 95, 80], op.closeFillStroke), [op.restore],
      [op.setStrokeTransparent], path([3, 3, 95, 80], op.stroke),
      [op.setStrokeRGBColor, ['#123456']], [op.setFillTransparent],
      path([31, 36, 36, 44], op.eoFillStroke),
    ]);
    expect(drawings.shapes).toHaveLength(12);
    expect(detectPageFigures(drawings)).toEqual([box(0.10, 0.22, 0.26, 0.22)]);
    expect(detectPageFigures(drawings, [
      { text: 'Fig. 2a. Response by group', rect: { x: 0.70, y: 0.73, width: 0.26, height: 0.02 } },
      { text: 'Table 3. A caption in a different column', rect: { x: 0.10, y: 0.73, width: 0.40, height: 0.02 } },
    ])).toEqual([box(0.10, 0.22, 0.26, 0.22), box(0.71, 0.66, 0.08, 0.05)]);
    expect(detectPageFigures(drawings, [
      { text: 'Fig. 2a. An overlapping label', rect: { x: 0.70, y: 0.69, width: 0.26, height: 0.04 } },
      { text: 'Fig. 2a. A distant caption', rect: { x: 0.70, y: 0.79, width: 0.26, height: 0.02 } },
    ])).toEqual([box(0.10, 0.22, 0.26, 0.22)]);
  });

  it('recognizes English and Chinese caption starts', () => {
    for (const text of ['Figure 1', 'Fig. 2a', 'Table 3', 'Tbl. 1', 'Chart 2', 'Diagram 1', 'Scheme 1', 'Algorithm 1',
      '图 1', '表 2', '图一', '表三', '圖十：趨勢']) expect(isCaptionParagraph(text), text).toBe(true);
    for (const text of ['As shown in Figure 1', 'Fig. sample', 'Table of contents', '图像说明']) {
      expect(isCaptionParagraph(text), text).toBe(false);
    }
  });

  it('merges a heatmap and its vector axes and accepts a small one-paint form with a caption', () => {
    const drawings = extract([
      ...image(25, 31, 40, 28),
      path([20, 25, 20, 65], op.stroke), path([20, 65, 70, 65], op.stroke),
      path([19, 28, 21, 33], op.stroke), path([66, 64, 68, 66], op.stroke),
      [op.paintFormXObjectBegin, [null, [80, 12, 90, 18]]],
      [op.shadingFill, ['shade']], [op.paintFormXObjectEnd],
    ]);
    const captions = [{ text: '图一 渐变', rect: { x: 0.79, y: 0.19, width: 0.19, height: 0.04 } }];
    expect(detectPageFigures(drawings)).toEqual([box(0.19, 0.25, 0.51, 0.41)]);
    expect(detectPageFigures(drawings, captions)).toEqual([box(0.80, 0.12, 0.10, 0.06), box(0.19, 0.25, 0.51, 0.41)]);
  });

  it('bounds the 20,000-point scatter walk and preserves its exact outer bounds and weight', () => {
    const dots = Array.from({ length: 20_000 }, (_, i) => {
      const x = 10.125 + (i % 200) * 0.25;
      const y = 20.375 + Math.floor(i / 200) * 0.5;
      return path([x, y, x + 0.0125, y + 0.025]);
    });
    const list = operatorList(dots);
    const walk = () => extractPageDrawingsFromOperatorList(list, viewport);
    for (let i = 0; i < 5; i++) walk();
    const timings = Array.from({ length: 7 }, () => {
      const start = performance.now();
      walk();
      return performance.now() - start;
    }).sort((a, b) => a - b);
    const medianMs = timings[3];
    console.info(`20,000-point scatter operator walk median: ${medianMs.toFixed(2)} ms`);
    expect(medianMs).toBeLessThan(40);
    const drawings = walk();
    expect(drawings.shapes.length).toBeLessThanOrEqual(320 + 32 ** 2);
    expect(drawings.shapes.reduce((sum, { weight }) => sum + weight, 0)).toBe(dots.length);
    expect(detectPageFigures(drawings)).toEqual([box(0.10125, 0.20375, 0.497625, 0.49525)]);
  });

  it('rejects slide backgrounds and frames, and rejects large outlined text clusters on textless pages', () => {
    const slide = extract([
      ...image(1, 1, 98, 98), path([0, 0, 100, 100]), path([3, 9, 97, 89], op.stroke),
      [op.paintFormXObjectBegin, [null, [0, 0, 100, 100]]],
      path([3, 9, 97, 89], op.stroke), path([3, 9, 97, 10]), path([3, 88, 97, 89]),
      [op.paintFormXObjectEnd],
    ]);
    expect(detectPageFigures(slide)).toEqual([]);
    const outlines = Array.from({ length: 36 }, (_, i) => {
      const x = i % 6 * 13 + 9;
      const y = Math.floor(i / 6) * 13 + 12;
      return path([x, y, x + 12, y + 12]);
    });
    const textless = extract([
      [op.paintFormXObjectBegin, [null, [0, 0, 100, 100]]], ...outlines, [op.paintFormXObjectEnd],
    ]);
    expect(textless.forms).toEqual([{ rect: box(0.09, 0.12, 0.77, 0.77), paintCount: 36 }]);
    expect(detectPageFigures(textless)).toEqual([]);
  });

  it('captures the final list in the display annotation mode without recording or painting, and handles probe failures', async () => {
    const list = operatorList(image(10, 25, 80, 20));
    const viewport = { width: 100, height: 100, transform: [1, 0, 0, 1, 0, 0] };
    const render = vi.fn((params: Parameters<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']>[0]) => ({
      promise: Promise.resolve().then(() => {
        if (params.operationsFilter) {
          for (const i of list.fnArray.keys()) expect(params.operationsFilter(i, list)).toBe(false);
        }
      }),
    }));
    const getViewport = vi.fn(() => viewport);
    const page = { render, getViewport, imageCoordinates: null, recordedBBoxes: null };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    void renderBitmap(page as never, document.createElement('canvas'), viewport as never, 1, true);

    expect(await extractPageDrawings(page as never)).toEqual({ images: [box(0.10, 0.25, 0.80, 0.20)], forms: [], shapes: [] });
    expect(getViewport).toHaveBeenCalledWith({ scale: 1, rotation: 0 });
    const probe = render.mock.lastCall![0];
    expect(probe).toMatchObject({ viewport, annotationMode: 2, canvas: { width: 1, height: 1, isConnected: false } });
    expect(probe).not.toHaveProperty('recordImages');
    expect(probe).not.toHaveProperty('recordOperations');
    expect(page).toMatchObject({ imageCoordinates: null, recordedBBoxes: null });
    // Repeating on the same PDFPageProxy hits the WeakMap cache without calling page.render again.
    const callsAfterFirst = render.mock.calls.length;
    expect(await extractPageDrawings(page as never)).toEqual({ images: [box(0.10, 0.25, 0.80, 0.20)], forms: [], shapes: [] });
    expect(render.mock.calls.length).toBe(callsAfterFirst);
    // When Canvas2D context is available (real browsers), canvasContext is passed to bypass rendererWorker contention.
    const fakeCtx = {} as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx);
    const pageWithCtx = { render, getViewport, imageCoordinates: null, recordedBBoxes: null };
    expect(await extractPageDrawings(pageWithCtx as never)).toEqual({ images: [box(0.10, 0.25, 0.80, 0.20)], forms: [], shapes: [] });
    expect(render.mock.lastCall![0]).toMatchObject({ canvasContext: fakeCtx });
    const empty = { images: [], forms: [], shapes: [] };
    expect(await extractPageDrawings({ ...page, render: undefined } as never)).toEqual(empty);
    expect(await extractPageDrawings({ ...page, render: () => ({ promise: Promise.reject(new Error('cancelled')) }) } as never)).toEqual(empty);
  });

  it('caches drawing geometry separately from text and defers the probe through scrolling and zooming', async () => {
    vi.useFakeTimers();
    const render = vi.fn(() => ({ promise: Promise.resolve() }));
    const doc = { getPage: vi.fn(async () => ({ getViewport: () => viewport, render })) } as unknown as PDFDocumentProxy;
    markPaneScrolling('drawings-scroll');
    const first = loadPageDrawings(doc, 1, 1, { idle: true });
    expect(loadPageDrawings(doc, 1, 1, { idle: true })).toBe(first);
    await vi.advanceTimersByTimeAsync(40);
    expect(doc.getPage).not.toHaveBeenCalled();
    markPaneZooming('drawings-zoom');
    clearPaneScrolling('drawings-scroll');
    await vi.advanceTimersByTimeAsync(40);
    expect(doc.getPage).not.toHaveBeenCalled();
    clearPaneZooming('drawings-zoom');
    await vi.runAllTimersAsync();
    expect(peekPageDrawings(doc, 1, 1)).toBe(await first);
    expect(peekPageLayout(doc, 1, 1)).toBeUndefined();
    expect(render).toHaveBeenCalledTimes(1);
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
