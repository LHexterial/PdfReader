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
import type { LayoutLine } from '../src/core/pdf/extractParagraphs';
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

describe('lamp visual blocks', () => {
  const rect = (x: number, y: number, width: number, height = .012): NormalizedRect => ({ x, y, width, height });
  const line = (text: string, bounds: NormalizedRect, flags: Partial<Pick<LayoutLine, 'noise' | 'mathLike'>> = {}): LayoutLine => ({
    text, rect: bounds, baseline: bounds.y + bounds.height, fontHeight: bounds.height, noise: false, mathLike: false, ...flags,
  });
  const shape = (rect: NormalizedRect) => ({ rect, weight: 1 });
  const expectBounds = (actual: NormalizedRect, expected: NormalizedRect) => {
    for (const key of ['x', 'y', 'width', 'height'] as const) expect(actual[key]).toBeCloseTo(expected[key], 8);
  };
  const expectBlocks = (actual: NormalizedRect[], expected: NormalizedRect[]) => {
    expect(actual).toHaveLength(expected.length);
    expected.forEach((bounds, index) => expectBounds(actual[index], bounds));
  };

  it('lights a fraction, all same-row equation fragments, its right tag, and vector paths as one block', () => {
    const visualLines = [
      line('f(x) =', rect(.22, .317, .09), { mathLike: true }),
      line('a + b', rect(.34, .302, .045, .009), { mathLike: true }),
      line('c', rect(.35, .331, .018, .009), { noise: true }),
      line('+ z', rect(.43, .318, .050), { mathLike: true }),
      line('(1)', rect(.86, .319, .027), { noise: true }),
    ];
    const shapes = [shape(rect(.323, .321, .082, 0)), shape(rect(.214, .301, .007, .042))];
    const unrelatedFigure = rect(.1, .6, .8, .2);
    const blocks = lampBlocks(visualLines.filter(({ noise }) => !noise).map(({ rect }) => rect), [unrelatedFigure], {
      visualLines, shapes, lineHeight: .016,
    });
    expect(blocks).toHaveLength(2);
    expectBounds(blocks[0], rect(.214, .301, .673, .042));
    expect(pickLampParagraph(blocks, .321, { x: .36 })).toBe(blocks[0]);
    expect(pickLampParagraph(blocks, .321, { x: .878 })).toBe(blocks[0]);
    expect(blocks[1]).toBe(unrelatedFigure);
  });

  it('unifies an align group and leaves the surrounding prose paragraphs independent', () => {
    const intro = line('The solution follows from these identities.', rect(.08, .21, .79));
    const conclusion = line('These relations hold for the entire sample.', rect(.08, .327, .76));
    const equations = [
      line('f(x) = ax', rect(.24, .24, .19), { mathLike: true }),
      line('g(x) = bx', rect(.22, .264, .22), { mathLike: true }),
      line('h(x) = cx', rect(.24, .288, .19), { mathLike: true }),
      line('(2.3)', rect(.88, .288, .038), { noise: true }),
    ];
    const visualLines = [intro, ...equations, conclusion];
    const blocks = lampBlocks(visualLines.filter(({ noise }) => !noise).map(({ rect }) => rect), [], {
      visualLines, lineHeight: .018,
    });
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toBe(intro.rect);
    expectBounds(blocks[1], rect(.22, .24, .698, .06));
    expect(blocks[2]).toBe(conclusion.rect);
  });

  it('includes separated cases conditions and the vector brace in the equation block', () => {
    const visualLines = [
      line('f(x) = 0', rect(.30, .24, .12), { mathLike: true }),
      line('when the sample is empty', rect(.468, .24, .24)),
      line('f(x) = n', rect(.30, .263, .12), { mathLike: true }),
      line('when the sample contains values', rect(.468, .263, .27)),
    ];
    const blocks = lampBlocks(visualLines.map(({ rect }) => rect), [], {
      visualLines, shapes: [shape(rect(.285, .234, .011, .046))], lineHeight: .018,
    });
    expect(blocks).toHaveLength(1);
    expectBounds(blocks[0], rect(.285, .234, .453, .046));
  });

  it('leaves inline math in its prose paragraph and keeps equations on either side separate', () => {
    const visualLines = [
      line('a = b', rect(.28, .175, .12), { mathLike: true }),
      line('The average α applies to these measurements', rect(.1, .196, .76), { mathLike: true }),
      line('in both components of this model.', rect(.1, .212, .68)),
      line('c = d', rect(.3, .232, .12), { mathLike: true }),
    ];
    const prose = rect(.1, .196, .76, .028);
    const blocks = lampBlocks([visualLines[0].rect, prose, visualLines[3].rect], [], { visualLines, lineHeight: .04 });
    expect(blocks).toEqual([visualLines[0].rect, prose, visualLines[3].rect]);
  });

  it('keeps a full prose sentence with an inline formula in its paragraph', () => {
    const visualLines = [
      line('In dense prose, setting x_i^2 = f(x) preserves the paragraph.', rect(.1, .196, .76), { mathLike: true }),
      line('The following line continues the explanation.', rect(.1, .212, .68)),
    ];
    const prose = rect(.1, .196, .76, .028);
    expect(lampBlocks([prose], [], { visualLines, lineHeight: .016 })).toEqual([prose]);
  });

  it.each([
    'MultiHead(Q, K, V) = Concat(head_1, ..., head_h) W^O',
    'Loss(x) - Regularizer(w) - Entropy(p)',
  ])('assembles multi-letter function calls with their tag beside left-aligned prose (%s)', (formula) => {
    const intro = line('The next lines define the composite function.', rect(.08, .20, .61));
    const conclusion = line('The expression applies to any valid input.', rect(.08, .27, .58));
    const visualLines = [
      intro,
      line(formula, rect(.08, .222, .60)),
      line('where head_i = Attention(Q_i, K_i, V_i)', rect(.08, .246, .49), { mathLike: true }),
      line('(2)', rect(.86, .245, .021), { noise: true }),
      conclusion,
    ];
    const blocks = lampBlocks([rect(.08, .20, .81, .082)], [], { visualLines, lineHeight: .02 });
    expectBlocks(blocks, [intro.rect, rect(.08, .222, .801, .036), conclusion.rect]);
    expect(pickLampParagraph(blocks, .25, { x: .87 })).toBe(blocks[1]);
  });

  it('absorbs vertically offset fraction companions, tall delimiters, the radical overline and the equation tag', () => {
    const visualLines = [
      line('Attention(Q, K, V) = softmax(', rect(.13, .312, .30)),
      line('Q K^T', rect(.49, .296, .045, .009), { mathLike: true }),
      line('√d_k', rect(.49, .337, .05, .010), { mathLike: true }),
      line(') V', rect(.595, .312, .025, .009)),
      line('(1)', rect(.875, .315, .021), { noise: true }),
    ];
    const shapes = [
      shape(rect(.47, .323, .09, 0)),
      shape(rect(.51, .331, .045, 0)),
      shape(rect(.124, .287, .006, .071)),
      shape(rect(.577, .291, .008, .068)),
    ];
    const blocks = lampBlocks(visualLines.filter(({ noise }) => !noise).map(({ rect }) => rect), [], {
      visualLines, shapes, lineHeight: .016,
    });
    expectBlocks(blocks, [rect(.124, .287, .772, .072)]);
    expect(pickLampParagraph(blocks, .331, { x: .55 })).toBe(blocks[0]);
    expect(pickLampParagraph(blocks, .32, { x: .885 })).toBe(blocks[0]);
  });

  it('includes an adjacent overline through its connecting path regardless of vector order', () => {
    const formula = line('f(x) = √', rect(.30, .310, .152), { mathLike: true });
    const shapes = [shape(rect(.463, .298, .04, 0)), shape(rect(.455, .303, .006, .047))];
    for (const ordered of [shapes, [...shapes].reverse()]) {
      const blocks = lampBlocks([formula.rect], [], { visualLines: [formula], shapes: ordered });
      expectBlocks(blocks, [rect(.30, .298, .203, .052)]);
    }
  });

  const tableCells = (y: number, values: (string | undefined)[]) => values.flatMap((value, i) =>
    value ? [line(value, rect(.13 + i * .23, y, .13))] : []);
  const tableRules = (...positions: number[]) => positions.map((y) => shape(rect(.1, y, .75, 0)));
  const tableBlocks = (visualLines: LayoutLine[], shapes: ReturnType<typeof shape>[] = []) =>
    lampBlocks(visualLines.filter(({ noise }) => !noise).map(({ rect }) => rect), [], { visualLines, shapes, lineHeight: .02 });

  it.each([true, false])('lights all of booktabs Table 1 with its wrapped header and a separate caption (above: %s)', (above) => {
    const caption = line('Table 1: Complexity by layer type', rect(.13, above ? .27 : .445, .43));
    const visualLines = [
      caption,
      ...tableCells(.315, ['Sequential', 'Parallel', 'Memory']),
      line('Operations', rect(.13, .330, .15)),
      ...tableCells(.375, ['Linear', '12', '32']),
      ...tableCells(.400, ['Circular', '27', '48']),
    ];
    const blocks = tableBlocks(visualLines, tableRules(.3, .353, .428));
    const table = blocks[above ? 1 : 0];
    expect(blocks).toHaveLength(2);
    expect(blocks[above ? 0 : 1]).toBe(caption.rect);
    expectBounds(table, rect(.1, .3, .75, .128));
    for (const [x, y] of [[.11, .3], [.16, .335], [.63, .404], [.84, .428]]) {
      expect(pickLampParagraph(blocks, y, { x })).toBe(table);
    }
  });

  it('lights grouped booktabs Table 2 across partial, double and thick rules and sparse cells', () => {
    const caption = line('Table 2: Comparison of model results', rect(.13, .568, .55));
    const visualLines = [
      line('Test conditions', rect(.15, .312, .25)),
      line('Measurements', rect(.595, .314, .16)),
      ...tableCells(.343, ['Baseline', 'Variant', 'Average']),
      ...tableCells(.385, ['Original', undefined, '42']),
      ...tableCells(.419, ['Repeat', '2', '45']),
      ...tableCells(.445, [undefined, '6', '54']),
      ...tableCells(.494, ['Extended', '8', undefined]),
      ...tableCells(.520, ['Final', undefined, '56']),
      caption,
    ];
    const shapes = [
      ...tableRules(.3, .369, .406, .47, .474),
      shape(rect(.1, .552, .75, .003)),
      shape(rect(.118, .333, .304, 0)),
      shape(rect(.45, .333, .21, 0)),
      shape(rect(.69, .333, .145, 0)),
    ];
    const blocks = tableBlocks(visualLines, shapes);
    expectBlocks(blocks, [rect(.1, .3, .75, .255), caption.rect]);
    for (const [x, y] of [[.8, .301], [.53, .39], [.8, .408], [.81, .473], [.13, .554]]) {
      expect(pickLampParagraph(blocks, y, { x })).toBe(blocks[0]);
    }
    expect(pickLampParagraph(blocks, .574, { x: .15 })).toBe(caption.rect);
  });

  it('keeps two stacked ruled tables separate when Table 2 has a caption between them', () => {
    const firstCaption = line('Table 1: Baseline results', rect(.13, .265, .27));
    const secondCaption = line('Table 2: Follow-up results', rect(.13, .426, .28));
    const visualLines = [
      firstCaption,
      ...tableCells(.31, ['Model', 'Score', 'Rank']),
      ...tableCells(.365, ['Base', '12', '2']),
      secondCaption,
      ...tableCells(.473, ['Model', 'Score', 'Rank']),
      ...tableCells(.524, ['Repeat', '18', '1']),
    ];
    expectBlocks(tableBlocks(visualLines, tableRules(.3, .343, .394, .456, .492, .55)), [
      firstCaption.rect, rect(.1, .3, .75, .094), secondCaption.rect, rect(.1, .456, .75, .094),
    ]);
  });

  it('keeps a single-column ruled table within its rules and the neighboring prose independent', () => {
    const caption = line('Table 1: Results by configuration', rect(.52, .365, .32));
    const cells = (y: number, values: string[]) => values.map((text, i) =>
      line(text, rect(.54 + i * .13, y + i * .001, .055), { noise: y !== .415 && i > 0 }));
    const prose = [
      line('The left column continues alongside these data.', rect(.08, .415, .39)),
      line('The running text stays in its own column.', rect(.08, .449, .365)),
      line('This paragraph extends beyond the last record.', rect(.08, .485, .38)),
    ];
    const proseBounds = rect(.08, .415, .39, .082);
    const gutterFragment = line('0', rect(.51, .464, .065), { noise: true });
    const visualLines = [caption, ...prose, ...cells(.415, ['Model', 'Accuracy', 'Recall']),
      gutterFragment,
      ...cells(.449, ['Base', '92.4', '-']), ...cells(.477, ['Large', '94.1', '91.0'])];
    const shapes = [.4, .435, .503].map((y) => shape(rect(.52, y, .38, .001)));
    const blocks = lampBlocks([caption.rect, proseBounds, rect(.54, .415, .055, .074),
      ...visualLines.slice(5, 7).map(({ rect }) => rect)], [], {
      visualLines, shapes, columnGutters: [{ left: .48, right: .52, top: .4, bottom: .51 }],
    });
    expectBlocks(blocks, [caption.rect, rect(.52, .4, .38, .104), proseBounds]);
    expect(pickLampParagraph(blocks, .453, { x: .82 })).toBe(blocks[1]);
    expect(pickLampParagraph(blocks, .453, { x: .45 })).toBe(proseBounds);
  });

  it('lights a full horizontal-grid table with wrapped cells as one block', () => {
    const visualLines = [
      ...tableCells(.315, ['Description', 'Group', 'Result']),
      ...tableCells(.365, ['A long description', 'Control', 'Measured']),
      ...tableCells(.38, ['continued here', 'comparison', 'in triplicate']),
      ...tableCells(.422, ['Short description', 'Repeat', 'Stable']),
    ];
    expectBlocks(tableBlocks(visualLines, tableRules(.3, .345, .407, .448)), [rect(.1, .3, .75, .148)]);
  });

  it('lights a ruled algorithm with its embedded title, detached step numbers and continuation', () => {
    const visualLines = [
      line('Algorithm 1: Update the running result', rect(.12, .509, .34)),
      line('Input: A sample', rect(.12, .547, .28)),
      line('1:', rect(.12, .567, .02), { noise: true }),
      line('set the initial result', rect(.21, .568, .26)),
      line('from the supplied value', rect(.23, .583, .31)),
      line('2:', rect(.12, .605, .02), { noise: true }),
      line('update the running result', rect(.23, .604, .40)),
    ];
    const shapes = [.5, .532, .632].map((y) => shape(rect(.1, y, .57, .001)));
    const blocks = tableBlocks(visualLines, shapes);
    expectBlocks(blocks, [rect(.1, .5, .57, .133)]);
    for (const [x, y] of [[.11, .5], [.22, .515], [.64, .532], [.13, .573], [.4, .589], [.66, .632]]) {
      expect(pickLampParagraph(blocks, y, { x })).toBe(blocks[0]);
    }
  });

  it.each([true, false])('keeps stacked ruled algorithms separate (second title embedded: %s)', (embedded) => {
    const secondCaption = line('Algorithm 2: Store results', rect(.12, embedded ? .664 : .625, .26));
    const visualLines = [
      line('Algorithm 1: Initialize state', rect(.12, .510, .30)),
      line('1: read the supplied value', rect(.12, .551, .30)),
      line('2: update the state', rect(.12, .577, .23)),
      secondCaption,
      line('1: store the result', rect(.12, .698, .26)),
      line('2: return the result', rect(.12, .724, .27)),
    ];
    const blocks = tableBlocks(visualLines, tableRules(.5, .532, .605, .65, .685, .76));
    expectBlocks(blocks, [
      rect(.1, .5, .75, .105), ...(embedded ? [] : [secondCaption.rect]), rect(.1, .65, .75, .11),
    ]);
    const second = blocks.at(-1);
    expect(pickLampParagraph(blocks, .652, { x: .81 })).toBe(second);
    expect(pickLampParagraph(blocks, secondCaption.rect.y + .006, { x: .17 })).toBe(embedded ? second : secondCaption.rect);
  });

  it('recognizes a captionless algorithm from its numbered steps', () => {
    const visualLines = [
      line('1: initialize the running state', rect(.12, .51, .30)),
      line('from the supplied initial value', rect(.16, .527, .32)),
      line('2: store the result', rect(.12, .544, .26)),
    ];
    expectBlocks(tableBlocks(visualLines, tableRules(.5, .57)), [rect(.1, .5, .75, .07)]);
  });

  it.each([true, false])('lights all rows of an unruled table including wrapped cells (caption above: %s)', (above) => {
    const caption = line('Table 1: Summary', rect(.13, above ? .27 : .408, .30));
    const visualLines = [caption, ...tableCells(.31, ['Base', '12', 'Initial description']),
      ...tableCells(.345, ['Repeat', undefined, 'Long description']),
      line('continued here', rect(.59, .361, .12)), line('and here', rect(.59, .377, .09))];
    const blocks = tableBlocks(visualLines);
    const table = rect(.13, .31, .59, .079);
    expectBlocks(blocks, above ? [caption.rect, table] : [table, caption.rect]);
    expect(pickLampParagraph(blocks, caption.rect.y + .006, { x: .15 })).toBe(caption.rect);
    expect(pickLampParagraph(blocks, .381, { x: .62 })).toBe(blocks[above ? 1 : 0]);
  });

  it.each([true, false])('lights aligned unruled cells in their own column next to a 表 caption (above: %s)', (above) => {
    const caption = line('表 1. Summary', rect(.14, above ? .269 : .367, .22));
    const cells = [.3, .328].flatMap((y) => [
      line('Variant', rect(.14, y, .075)), line('92.4', rect(.29, y, .05), { noise: true }),
    ]);
    const proseLines = [
      line('The neighboring column has a paragraph.', rect(.51, .303, .38)),
      line('It continues beside the second table row.', rect(.51, .331, .36)),
    ];
    const prose = rect(.51, .303, .38, .04);
    const blocks = lampBlocks([caption.rect, cells[0].rect, cells[2].rect, prose], [], {
      visualLines: [caption, ...cells, ...proseLines], lineHeight: .02,
      columnGutters: [{ left: .48, right: .51, top: .25, bottom: .4 }],
    });
    const table = rect(.14, .3, .2, .04);
    expectBlocks(blocks, above ? [caption.rect, table, prose] : [table, prose, caption.rect]);
    expect(pickLampParagraph(blocks, .334, { x: .53 })).toBe(prose);
  });

  it('keeps a ruled figure and its caption independent when its labels resemble table cells', () => {
    const caption = line('Fig. 3. Range of values', rect(.1, .37, .22));
    const cells = [.3, .328].flatMap((y) => [
      line('Variant', rect(.14, y, .075)), line('92.4', rect(.29, y, .05), { noise: true }),
    ]);
    const figure = rect(.1, .28, .7, .075);
    expect(lampBlocks([cells[0].rect, cells[2].rect, caption.rect], [figure], {
      visualLines: [...cells, caption], shapes: [.29, .35].map((y) => shape(rect(.1, y, .7, 0))),
    })).toEqual([caption.rect, figure]);
  });

  it('merges prose fragments only inside their column and keeps opposite-column tags out of equations', () => {
    const visualLines = [
      line('The opening fragment', rect(.08, .25, .20)),
      line('has a continuation.', rect(.306, .251, .174)),
      line('Text in the right column.', rect(.51, .25, .39)),
      line('x = y', rect(.24, .286, .14), { mathLike: true }),
      line('(1)', rect(.9, .286, .02), { noise: true }),
    ];
    const blocks = lampBlocks(visualLines.filter(({ noise }) => !noise).map(({ rect }) => rect), [], {
      visualLines, columnGutters: [{ left: .48, right: .51, top: .2, bottom: .4 }],
    });
    expect(blocks).toHaveLength(3);
    expectBounds(blocks[0], rect(.08, .25, .40, .013));
    expectBounds(blocks[1], rect(.51, .25, .39));
    expectBounds(blocks[2], rect(.24, .286, .14));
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
