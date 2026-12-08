import { describe, expect, it } from 'vitest';
import type { LayoutLine } from '../src/core/pdf/extractParagraphs';
import { CONTENT_BOX_PADDING, contentBoxes, pageContentEdges } from '../src/core/pdf/contentBox';
import type { ContentSample } from '../src/core/pdf/contentBox';
import { fitScale } from '../src/core/pdf/zoom';
import { parseWorkspaceBackup } from '../src/core/storage/backup';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';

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
