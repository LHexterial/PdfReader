import { describe, expect, it } from 'vitest';
import { MAX_CANVAS_PIXELS, rasterSize } from '../src/core/pdf/render';
import {
  clampScale, clampZoomStepPercent, fitScale, MAX_SCALE, MIN_SCALE, normalizeRotation,
  rotateDimensions, stepScale, ZOOM_PRESETS, ZOOM_STEP_PRESETS,
} from '../src/core/pdf/zoom';
import { intersectionArea, mostVisiblePage } from '../src/components/viewer/geometry';

const letter = { width: 600, height: 800 };
const available = { width: 900, height: 630 };

describe('reader scale', () => {
  it('calculates fit width and fit page for one page', () => {
    expect(fitScale([letter], available, 'fit-width', 'single')).toBe(1.5);
    expect(fitScale([letter], available, 'fit-page', 'single')).toBe(630 / 800);
  });

  it('swaps page bounds at 90 and 270 degrees and supports rotation wrapping', () => {
    expect(rotateDimensions(letter, 90)).toEqual({ width: 800, height: 600 });
    expect(rotateDimensions(letter, 270)).toEqual({ width: 800, height: 600 });
    expect(rotateDimensions(letter, 180)).toEqual(letter);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
    expect(fitScale([letter], available, 'fit-page', 'single', 270)).toBe(630 / 600);
  });

  it('uses actual spread widths, a fixed gap, and the tallest page', () => {
    const pages = [letter, { width: 300, height: 1040 }, { width: 200, height: 900 }];
    expect(fitScale(pages, available, 'fit-width', 'double', 0, 24)).toBe((900 - 24) / 900);
    expect(fitScale(pages, available, 'fit-page', 'double', 0, 24)).toBe(630 / 1040);
    expect(fitScale([letter, letter], { width: 1420, height: 920 }, 'fit-page', 'double', 90))
      .toBe((1420 - 20) / 1600);
    expect(fitScale([letter], available, 'fit-width', 'double')).toBe(1.5);
  });

  it('uses the limiting spread anywhere in a mixed-size document', () => {
    const pages = [letter, letter, { width: 1320, height: 500 }];
    expect(fitScale(pages, available, 'fit-width', 'double')).toBe(900 / 1320);
  });

  it('fits the standalone cover and pairs the remaining pages in cover mode', () => {
    const cover = { width: 760, height: 500 };
    const pages = [cover, { width: 150, height: 1040 }, letter, { width: 300, height: 900 }, letter];
    expect(fitScale(pages, available, 'fit-width', 'double', 0, 24, true)).toBe((900 - 24) / 900);
    expect(fitScale(pages, available, 'fit-page', 'double', 0, 24, true)).toBe(630 / 1040);
    expect(fitScale([cover, letter], available, 'fit-width', 'double', 0, 24, true)).toBe(900 / 760);
    expect(fitScale([cover], available, 'fit-width', 'double', 0, 24, true)).toBe(900 / 760);
    expect(fitScale(pages, available, 'fit-width', 'single', 0, 24, true)).toBe(900 / 760);
  });
  it('clamps scale and handles missing viewport geometry', () => {
    expect(MIN_SCALE).toBe(0.25);
    expect(MAX_SCALE).toBe(5);
    expect(clampScale(0.1)).toBe(MIN_SCALE);
    expect(clampScale(6)).toBe(MAX_SCALE);
    expect(clampScale(Number.NaN)).toBe(1);
    expect(fitScale([letter], { width: 100, height: 200 }, 'fit-width', 'single')).toBe(MIN_SCALE);
    expect(fitScale([letter], { width: 10_000, height: 10_000 }, 'fit-page', 'single')).toBe(MAX_SCALE);
    expect(fitScale([], available, 'fit-width', 'single')).toBe(1);
    expect(fitScale([letter], { width: 0, height: 0 }, 'fit-width', 'single')).toBe(1);
  });

  it('keeps absolute zoom presets separate from step presets', () => {
    expect(ZOOM_PRESETS).toEqual([0.25, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]);
    expect(ZOOM_STEP_PRESETS).toEqual([2, 5, 10, 25]);
  });

  it.each([
    [undefined, 2], [NaN, 2], [Infinity, 2], [-Infinity, 2], [0, 1], [1, 1], [3.49, 3], [3.5, 4],
    [5, 5], [10, 10], [25, 25], [50, 50], [100, 50],
  ])('normalizes zoom step %s to %s percent', (input, expected) => {
    expect(clampZoomStepPercent(input)).toBe(expected);
  });

  it.each([
    [undefined, 1.02, 0.98], [5, 1.05, 0.95], [10, 1.1, 0.9], [25, 1.25, 0.75],
    [0, 1.01, 0.99], [51, 1.5, 0.5],
  ])('steps from 100%% in both directions with step %s', (percent, up, down) => {
    expect(stepScale(1, 1, percent)).toBe(up);
    expect(stepScale(1, -1, percent)).toBe(down);
  });

  it('steps additively without drift and clamps the starting and ending scales', () => {
    expect(stepScale(1.25, 1)).toBe(1.27);
    expect(stepScale(1.083, -1)).toBe(1.063);
    expect(stepScale(stepScale(1, 1), 1)).toBe(1.04);
    expect(stepScale(0.26, -1)).toBe(MIN_SCALE);
    expect(stepScale(4.8, 1, 25)).toBe(MAX_SCALE);
    expect(stepScale(0.1, 1)).toBe(0.27);
    expect(stepScale(6, -1)).toBe(4.98);
  });
});

describe('HiDPI raster geometry', () => {
  it('fits rounded backing pixels to the exact fractional CSS bounds', () => {
    const matrix = rasterSize(612.46, 791.51, 2);
    expect([matrix.pixelWidth, matrix.pixelHeight]).toEqual([1225, 1583]);
    expect(matrix.scaleX * 612.46).toBeCloseTo(1225, 8);
    expect(matrix.scaleY * 791.51).toBeCloseTo(1583, 8);
  });

  it('bounds the backing buffer for unusually large page boxes', () => {
    const matrix = rasterSize(24_000, 31_000, 4);
    expect(matrix.pixelWidth * matrix.pixelHeight).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 16_384);
    expect(Math.max(matrix.pixelWidth, matrix.pixelHeight)).toBeLessThanOrEqual(16_384);
  });
});

describe('visible page tracking', () => {
  const view = { left: 0, right: 600, top: 0, bottom: 600 };
  it('uses visible area rather than the width or height alone', () => {
    const narrow = { left: 0, right: 170, top: 0, bottom: 590 };
    const wide = { left: 170, right: 670, top: -30, bottom: 450 };
    expect(intersectionArea(wide, view)).toBe(430 * 450);
    expect(mostVisiblePage([[1, narrow], [2, wide]], view, 1)).toBe(2);
  });

  it('keeps the actively navigated side in a tied spread and ignores offscreen pages', () => {
    const left = { ...view, right: 300 };
    const right = { ...view, left: 300 };
    const below = { ...view, top: 600, bottom: 900 };
    expect(mostVisiblePage([[1, left], [2, right], [3, below]], view, 2)).toBe(2);
    expect(mostVisiblePage([[3, below]], view, 3)).toBeNull();
  });
});
