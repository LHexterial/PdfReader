// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import type { LayoutLine, PageTextLayout } from '../src/core/pdf/extractParagraphs';
import {
  COLUMN_MARGIN, COLUMN_PADDING, PAGE_STEP, columnAt, columnScale, columnScrollTarget, columnStart, neighbourColumn,
  pageColumns, stepWithinColumn,
} from '../src/components/viewer/columnView';
import { getReaderShortcut } from '../src/utils/shortcuts';

const line = (x: number, y: number, width: number, noise = false): LayoutLine => ({
  text: 'text', rect: { x, y, width, height: 0.01 }, baseline: y + 0.01, fontHeight: 0.01, noise, mathLike: false,
});

/** A two-column page: a full-width title, two columns of body lines, a page number. */
function twoColumns(): PageTextLayout {
  const lines = [line(0.2, 0.08, 0.6), line(0.5, 0.95, 0.02, true)];
  for (let y = 0.15; y < 0.9; y += 0.02) lines.push(line(0.1, y, 0.37), line(0.53, y, 0.37));
  return {
    paragraphs: [], visualLines: lines,
    columnGutters: [{ left: 0.47, right: 0.53, top: 0.15, bottom: 0.5 }, { left: 0.475, right: 0.53, top: 0.55, bottom: 0.9 }],
  };
}

describe('Phase 15 column view', () => {
  it('finds two columns from the gutter, ignoring the title and page furniture', () => {
    const columns = pageColumns(twoColumns())!;
    expect(columns).toHaveLength(2);
    expect(columns[0]).toMatchObject({ left: 0.1, top: 0.15 });
    expect(columns[0].right).toBeCloseTo(0.47);
    expect(columns[1].left).toBeCloseTo(0.53);
    expect(columns[1].bottom).toBeCloseTo(0.9, 1);
  });

  it('offers nothing for single-column pages or three columns', () => {
    expect(pageColumns({ paragraphs: [], visualLines: [line(0.1, 0.2, 0.8)] })).toBeUndefined();
    expect(pageColumns(undefined)).toBeUndefined();
    const three = { ...twoColumns(), columnGutters: [{ left: 0.3, right: 0.34, top: 0.1, bottom: 0.9 }, { left: 0.64, right: 0.68, top: 0.1, bottom: 0.9 }] };
    expect(pageColumns(three)).toBeUndefined();
  });

  it('picks the column under a tap, not the gutter', () => {
    const columns = pageColumns(twoColumns())!;
    expect(columnAt(columns, 0.2)).toBe(0);
    expect(columnAt(columns, 0.7)).toBe(1);
    expect(columnAt(columns, 0.5)).toBeUndefined();
  });

  it('scales a column with its margins to the screen width', () => {
    const column = { left: 0.1, right: 0.5, top: 0.1, bottom: 0.9 };
    // 0.4 of a 600pt page with 4% margins either side is 259.2pt; a 375px screen gives about 1.447.
    expect(columnScale(column, 600, 375)).toBeCloseTo(375 / (0.4 * 1.08 * 600));
    expect(columnStart(column)).toBeCloseTo(0.1 - 0.4 * COLUMN_MARGIN);
    const page = { left: 20, top: 1000, width: 1000, height: 1400 };
    expect(columnScrollTarget(column, page, 800, 'top')).toEqual({ left: 20 + 84, top: 1000 + 140 - COLUMN_PADDING });
    expect(columnScrollTarget(column, page, 800, 'bottom').top).toBe(1000 + 1260 - 800 + COLUMN_PADDING);
  });

  it('pages down a column, stopping at its end, then hands over', () => {
    const steps = { viewHeight: 800, columnTop: 1000, columnBottom: 3000 };
    expect(stepWithinColumn({ ...steps, scrollTop: 1000, forward: true })).toBe(1000 + 800 * PAGE_STEP);
    // The last step stops with the column's last line just in view.
    expect(stepWithinColumn({ ...steps, scrollTop: 2100, forward: true })).toBe(3000 + COLUMN_PADDING - 800);
    expect(stepWithinColumn({ ...steps, scrollTop: 3000 + COLUMN_PADDING - 800, forward: true })).toBeNull();
    expect(stepWithinColumn({ ...steps, scrollTop: 1500, forward: false })).toBe(1000 - COLUMN_PADDING);
    expect(stepWithinColumn({ ...steps, scrollTop: 1000 - COLUMN_PADDING, forward: false })).toBeNull();
  });

  it('moves left column, right column, next page left column, and back', () => {
    expect(neighbourColumn(3, 0, 2, 10, true)).toEqual({ pageNumber: 3, column: 1 });
    expect(neighbourColumn(3, 1, 2, 10, true)).toEqual({ pageNumber: 4, column: 0 });
    expect(neighbourColumn(10, 1, 2, 10, true)).toBeUndefined();
    expect(neighbourColumn(4, 0, 2, 10, false)).toEqual({ pageNumber: 3, column: -1 });
    expect(neighbourColumn(4, 1, 2, 10, false)).toEqual({ pageNumber: 4, column: 0 });
    expect(neighbourColumn(1, 0, 2, 10, false)).toBeUndefined();
  });

  it('maps Shift+W to fit column, keeping W for fit width and the window chord', () => {
    const key = (init: KeyboardEventInit) => getReaderShortcut(new KeyboardEvent('keydown', init));
    expect(key({ key: 'W', shiftKey: true })).toEqual({ command: 'fit-column' });
    expect(key({ key: 'w' })).toEqual({ command: 'fit-width' });
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'W', shiftKey: true }), true)).toEqual({ command: 'window-prev' });
  });
});

it('extends unequal columns outside the shared gutter band, bounded by full-width lines', () => {
  const layout = twoColumns();
  layout.columnGutters = [{ left: 0.47, right: 0.53, top: 0.3, bottom: 0.59 }];
  layout.visualLines = [
    line(0.1, 0.07, 0.36), line(0.1, 0.12, 0.8),
    line(0.1, 0.19, 0.37), line(0.1, 0.35, 0.37), line(0.1, 0.51, 0.37),
    line(0.54, 0.31, 0.36), line(0.54, 0.58, 0.36), line(0.54, 0.74, 0.36),
    line(0.1, 0.78, 0.8), line(0.54, 0.85, 0.36), line(0.54, 0.96, 0.36),
  ];
  const [left, right] = pageColumns(layout)!;
  expect(left.top).toBeCloseTo(0.19);
  expect(left.bottom).toBeCloseTo(0.52);
  expect(right.top).toBeCloseTo(0.31);
  expect(right.bottom).toBeCloseTo(0.75);
  const page = { left: 0, top: 100, height: 300, width: 400 };
  expect(columnScrollTarget(right, page, 1000, 'bottom')).toEqual(columnScrollTarget(right, page, 1000, 'top'));
});
