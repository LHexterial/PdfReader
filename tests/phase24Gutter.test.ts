import { expect, it } from 'vitest';
import { buildPageRows, computeViewerMetrics, marginGutter, marginMode, notesReserve, pageBounds } from '../src/components/viewer/viewerLayout';
import { fitScale } from '../src/core/pdf/zoom';

it('uses both outside edges of a spread and the separate cover width', () => {
  const pages = Array(3).fill({ width: 400, height: 600, rotation: 0 });
  const { rowMetrics: [cover, spread], minWidth } = computeViewerMetrics(buildPageRows(pages, 'double', true), 1, 0, 24, 20);
  const gutter = (rowWidth: number, paneWidth = 1024, marginMap = true) =>
    marginGutter({ paneWidth, rowWidth, contentWidth: minWidth, marginMap });
  expect(gutter(cover.width)).toBe(268);
  expect(gutter(spread.width)).toBe(58);
  expect(gutter(spread.width, 1024, false)).toBe(70);
  expect(pageBounds(spread, spread.pages[0], 1024, 0).left).toBe(58 + 44);
  expect(1024 - pageBounds(spread, spread.pages[1], 1024, 0).right).toBe(58 + 44);
  expect(gutter(cover.width, 800)).toBe(0);
  expect(gutter(spread.width, 800)).toBe(0);
});

it('handles single pages and split panes independently', () => {
  const gutter = (paneWidth: number) => marginGutter({ paneWidth, contentWidth: 548, rowWidth: 500, marginMap: false });
  expect(gutter(1440)).toBe(438);
  expect(gutter(720)).toBe(78);
  expect(gutter(548)).toBe(-8);
});

it('honours both thresholds, the width cap and overrides', () => {
  expect([23.99, 24, 175.99, 176, 290].map(g => marginMode(g, 'auto'))).toEqual([
    { mode: 'none', width: 0 }, { mode: 'ticks', width: 24 }, { mode: 'ticks', width: 24 },
    { mode: 'notes', width: 176 }, { mode: 'notes', width: 280 },
  ]);
  expect(marginMode(200, 'off').mode).toBe('none');
  expect(marginMode(200, 'ticks').mode).toBe('ticks');
  expect(marginMode(23, 'ticks').mode).toBe('none');
});

it.each([[612, 792], [595, 842]])('reserves both sides for a %d × %d sheet', (width, height) => {
  for (const marginMap of [false, true]) {
    const reserve = notesReserve(marginMap);
    expect(reserve).toBe(marginMap ? 284 : 272);
    for (const fit of ['fit-width', 'fit-page'] as const) {
      const available = { width: 1024 - 48 - reserve * 2, height: 660 };
      const scale = fitScale([{ width, height }], available, fit, 'single');
      expect(scale).toBeCloseTo(available.width / width);
      expect(marginGutter({ paneWidth: 1024, contentWidth: width * scale + 48, rowWidth: width * scale, marginMap })).toBeCloseTo(264);
    }
  }
});
