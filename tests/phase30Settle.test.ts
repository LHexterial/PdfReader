import { expect, it } from 'vitest';
import { COLUMN_REACH, settleFrom } from '../src/components/viewer/pageSettle';
import type { Box } from '../src/components/viewer/pageSettle';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, width, height });

/** Where a point of the `after` layout is drawn on the first frame. */
function firstFrame(after: Box, held: { x: number; y: number }, from: { x: number; y: number; scale: number }, x: number, y: number) {
  const originX = after.left + after.width * held.x;
  const originY = after.top + after.height * held.y;
  return {
    x: originX + from.x + (after.left + after.width * x - originX) * from.scale,
    y: originY + from.y + (after.top + after.height * y - originY) * from.scale,
  };
}

it.each([
  ['growing', box(200, -300, 600, 800), box(140, -420, 720, 960)],
  ['shrinking', box(140, -420, 720, 960), box(200, -300, 600, 800)],
  ['growing past the pane, shifted sideways', box(100, 40, 800, 1000), box(-310, -160, 1600, 2000)],
])('draws the first frame of a %s page exactly over the old one', (_, before, after) => {
  const held = { x: .5, y: .4 };
  const from = settleFrom(before, after, held)!;
  for (const [x, y] of [[0, 0], [1, 1], [.5, .4]]) {
    const at = firstFrame(after, held, from, x, y);
    expect(at.x).toBeCloseTo(before.left + before.width * x, 6);
    expect(at.y).toBeCloseTo(before.top + before.height * y, 6);
  }
});

it('keeps a held point still when the layout already put it back', () => {
  const held = { x: .5, y: .25 };
  // The page doubles around the held point at (500, 304).
  const from = settleFrom(box(200, 104, 600, 800), box(-100, -96, 1200, 1600), held)!;
  expect(from).toMatchObject({ x: 0, y: 0, scale: .5 });
});

it('skips changes too small to see, too large to follow, and pages that are not laid out', () => {
  const held = { x: .5, y: .5 };
  const page = box(200, 0, 600, 800);
  expect(settleFrom(page, page, held)).toBeUndefined();
  expect(settleFrom(page, box(199.8, -.2, 600.4, 800.5), held)).toBeUndefined();
  expect(settleFrom(page, box(200, 1.5, 600, 800), held)).toBeDefined();
  expect(settleFrom(page, box(0, 0, 1500, 2000), held)).toBeDefined();
  expect(settleFrom(page, box(0, 0, 1560, 2080), held)).toBeUndefined();
  expect(settleFrom(page, box(0, 0, 230, 307), held)).toBeUndefined();
  // Fit column may go further, in and out.
  expect(settleFrom(page, box(0, 0, 2040, 2720), held, COLUMN_REACH)).toBeDefined();
  expect(settleFrom(box(0, 0, 2040, 2720), page, held, COLUMN_REACH)).toBeDefined();
  expect(settleFrom(page, box(0, 0, 2460, 3280), held, COLUMN_REACH)).toBeUndefined();
  expect(settleFrom(box(0, 0, 0, 0), page, held)).toBeUndefined();
  expect(settleFrom(page, box(0, 0, 0, 0), held)).toBeUndefined();
});
