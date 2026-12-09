import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { LayoutLine } from '../src/core/pdf/extractParagraphs';
import { CONTENT_BOX_PADDING, contentBoxes, pageContentEdges } from '../src/core/pdf/contentBox';
import type { ContentSample } from '../src/core/pdf/contentBox';
import { fitScale } from '../src/core/pdf/zoom';
import { parseWorkspaceBackup } from '../src/core/storage/backup';
import { readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES, resolveAmbience } from '../src/store/readerState';

const line = (x: number, y: number, width: number, noise = false): LayoutLine => ({
  text: 't', rect: { x, y, width, height: 0.01 }, baseline: y + 0.01, fontHeight: 0.01, noise, mathLike: false,
});

/** A page whose body runs from `left` to `right`, with a running head and page number in the margins. */
function page(left: number, right: number, extra: LayoutLine[] = []): ContentSample {
  return {
    layout: {
      paragraphs: [],
      visualLines: [line(0.05, 0.02, 0.9), line(0.49, 0.96, 0.02, true), line(left, 0.1, right - left),
        line(left, 0.5, right - left), line(left, 0.88, right - left), ...extra],
    },
  };
}

describe('Phase 15 content box', () => {
  it('takes body lines and figures, not running heads or page numbers', () => {
    const edges = pageContentEdges({
      ...page(0.15, 0.85),
      drawings: { images: [{ x: 0.1, y: 0.3, width: 0.3, height: 0.2 }, { x: 0, y: 0, width: 1, height: 1 }], forms: [], shapes: [] },
    })!;
    expect(edges.left).toBeCloseTo(0.1);
    expect(edges.right).toBeCloseTo(0.85);
    expect(edges.top).toBeCloseTo(0.1);
    expect(edges.bottom).toBeCloseTo(0.89);
  });

  it('unions pages, dropping the most extreme tenth', () => {
    const samples = new Map<number, ContentSample>();
    for (let pageNumber = 1; pageNumber <= 11; pageNumber++) samples.set(pageNumber, page(0.15, 0.85));
    // One wide table page should not widen the box for the whole document.
    samples.set(12, page(0.15, 0.85, [line(0.02, 0.6, 0.96)]));
    const { all } = contentBoxes(samples)!;
    expect(all.x).toBeCloseTo(0.15 - CONTENT_BOX_PADDING);
    expect(all.x + all.width).toBeCloseTo(0.85 + CONTENT_BOX_PADDING);
  });

  it('keeps odd and even pages apart and fits both', () => {
    const samples = new Map<number, ContentSample>();
    for (let pageNumber = 1; pageNumber <= 8; pageNumber++) {
      samples.set(pageNumber, pageNumber % 2 ? page(0.2, 0.8) : page(0.1, 0.7));
    }
    const boxes = contentBoxes(samples)!;
    expect(boxes.odd!.x).toBeCloseTo(0.2 - CONTENT_BOX_PADDING);
    expect(boxes.even!.x).toBeCloseTo(0.1 - CONTENT_BOX_PADDING);
    expect(boxes.all.x).toBeCloseTo(0.1 - CONTENT_BOX_PADDING);
    expect(boxes.all.x + boxes.all.width).toBeCloseTo(0.8 + CONTENT_BOX_PADDING);
  });

  it('needs at least two pages with content', () => {
    expect(contentBoxes(new Map([[1, page(0.1, 0.9)]]))).toBeUndefined();
    expect(contentBoxes(new Map([[1, {}], [2, {}]]))).toBeUndefined();
  });

  it('lets fit width use the content box', () => {
    const pages = [{ width: 612, height: 792 }];
    const whole = fitScale(pages, { width: 600, height: 800 }, 'fit-width', 'single');
    const trimmed = fitScale(pages, { width: 600, height: 800 }, 'fit-width', 'single', 0, 20, false,
      { x: 0.15, y: 0.08, width: 0.7, height: 0.84 });
    expect(trimmed / whole).toBeCloseTo(1 / 0.7);
    expect(trimmed / whole).toBeGreaterThanOrEqual(1.15);
  });

  it('keeps trim margins and night figure colours through backup and sync, dropping invalid values', () => {
    const parse = (extra: Record<string, unknown>) => parseWorkspaceBackup(JSON.stringify({
      format: 'lexipdf-workspace-backup', version: 1, exportedAt: 1, appVersion: '0.6.0', includesApiKey: false,
      data: { documents: [], annotations: [], vocab: [], bookmarks: [], readerPreferences: { ...DEFAULT_PREFERENCES, ...extra } },
    })).data.readerPreferences;
    expect(parse({ trimMargins: true, keepFigureColors: 'images-and-charts' }))
      .toMatchObject({ trimMargins: true, keepFigureColors: 'images-and-charts' });
    const invalid = parse({ trimMargins: 'yes', keepFigureColors: 'all' });
    expect(invalid).not.toHaveProperty('trimMargins');
    expect(invalid).not.toHaveProperty('keepFigureColors');
  });
});

it('trims only the spread’s outer horizontal edges, accounting for inherent and view rotation', () => {
  const box = { x: 0.1, y: 0.2, width: 0.6, height: 0.7 };
  const available = { width: 600, height: 900 };
  const pages = [{ width: 720, height: 480, rotation: 90 }, { width: 680, height: 500, rotation: 270 }];
  // The left from /Rotate 90 is 0.1; the right from /Rotate 270 is 0.9.
  expect(fitScale(pages, available, 'fit-width', 'double', 0, 20, false, box))
    .toBeCloseTo(580 / (720 * 0.9 + 680 * 0.9));
  expect(fitScale([pages[0]], available, 'fit-width', 'single', 0, 20, false, box))
    .toBeCloseTo(600 / (720 * 0.7));
  expect(fitScale([pages[1]], available, 'fit-page', 'single', 0, 20, false, box))
    .toBeCloseTo(600 / (680 * 0.7));
  // An additional clockwise rotation is applied to dimensions once and to the canonical box with /Rotate.
  expect(fitScale(pages, available, 'fit-width', 'double', 90, 20, false, box))
    .toBeCloseTo(580 / (480 * 0.7 + 500 * 0.7));
});

it('only excludes text and graphics wholly inside a page furniture band', () => {
  const bandStraddler = { ...line(0.1, 0.05, 0.7), rect: { x: 0.1, y: 0.05, width: 0.7, height: 0.08 } };
  expect(pageContentEdges({
    layout: { paragraphs: [], visualLines: [bandStraddler, line(0, 0.03, 1)] },
    drawings: { images: [{ x: 0.2, y: 0.9, width: 0.5, height: 0.07 }], forms: [], shapes: [] },
  })).toMatchObject({ left: 0.1, top: 0.05, bottom: 0.97 });
});

it('opens a v0.5.0 backup with its saved view, annotations and current paper defaults', async () => {
  const { ambience: _ambience, trimMargins: _trim, keepFigureColors: _figures, ...legacy } = DEFAULT_PREFERENCES;
  const meta = { id: 'legacy', name: 'Old paper.pdf', size: 10, numPages: 3, lastOpenedAt: 1, lastPage: 2 };
  const old = parseWorkspaceBackup(JSON.stringify({
    format: 'lexipdf-workspace-backup', version: 1, exportedAt: 1, appVersion: '0.5.0', includesApiKey: false,
    data: {
      documents: [meta], vocab: [], readerPreferences: { ...legacy, viewMode: 'double' },
      annotations: [{ id: 'old-note', documentId: meta.id, pageNumber: 2, kind: 'highlight', color: 'amber',
        rects: [{ x: 0.1, y: 0.1, width: 0.2, height: 0.05 }], quote: 'Previously saved', comment: '', updatedAt: 1, createdAt: 1 }],
    },
  }));
  const prefs = { ...DEFAULT_PREFERENCES, ...old.data.readerPreferences };
  expect(old.data.documents[0]).toEqual(meta);
  expect(old.data.annotations[0].quote).toBe('Previously saved');
  expect(prefs.viewMode).toBe('double');
  expect(old.data.readerPreferences).not.toHaveProperty('trimMargins');
  expect(old.data.readerPreferences).not.toHaveProperty('keepFigureColors');
  expect(resolveAmbience(prefs).paper).toMatchObject({ inferOutline: true, cleanCopy: true, columnPaging: true });
  await readerStorage.writePreferences({ ...prefs, keepFigureColors: 'bad', trimMargins: 'yes' } as unknown as typeof prefs);
  const stored = await readerStorage.readPreferences();
  expect(stored).not.toHaveProperty('keepFigureColors');
  expect(stored).not.toHaveProperty('trimMargins');
});
