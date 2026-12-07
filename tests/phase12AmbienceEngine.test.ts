// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { minutesToTime, timeToMinutes } from '../src/components/layout/AmbienceSettingsPanel';
import {
  bandBox, LAMP_BAND_RATIO, LAMP_PADDING, paragraphBox, pickLampParagraph, rulerHeight, sameColumn,
} from '../src/components/viewer/lampTarget';
import { clearPaneScrolling, markPaneScrolling, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { warmthAt } from '../src/core/ambience/warmth';
import { extractPageLayout } from '../src/core/pdf/extractParagraphs';
import { clearParagraphCache, loadPageLayout, PARAGRAPH_CACHE_LIMIT, peekPageLayout } from '../src/core/pdf/paragraphCache';
import { createWorkspaceBackup, parseWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase, readingStatsStorage } from '../src/core/storage/db';
import {
  GLOSS_HIDDEN_AT, GLOSS_MIN_OPACITY, glossOpacity, localDay, recordExposure, resetExposure, sanitizeExposureMap,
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
});

describe('gloss exposure', () => {
  it('counts at most once per day, resets on lookup and fades from 1 to 0.3 before hiding at 12', () => {
    let map = recordExposure({}, 'entropy', '2026-12-07');
    expect(map.entropy).toEqual({ count: 1, lastCountedDay: '2026-12-07' });
    expect(recordExposure(map, 'entropy', '2026-12-07')).toBe(map);
    map = recordExposure(map, 'entropy', '2026-12-08');
    expect(map.entropy.count).toBe(2);
    expect(resetExposure(map, 'entropy')).toEqual({});
    expect(resetExposure(map, 'missing')).toBe(map);
    expect(recordExposure(map, '', '2026-12-09')).toBe(map);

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

    noteGlossLookup('Entropy');
    expect(getGlossExposureSnapshot()).not.toHaveProperty('entropy');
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
