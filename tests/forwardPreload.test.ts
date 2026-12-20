import { expect, it } from 'vitest';
import { ScrollDirection, forwardPages } from '../src/components/viewer/forwardPreload';
import { buildPageRows, computeViewerMetrics } from '../src/components/viewer/viewerLayout';

it('requires sustained movement and releases immediately on reversal or idle', () => {
  const pane = new ScrollDirection();
  const other = new ScrollDirection();
  expect(pane.sample(0, 0)).toBe(0);
  expect(pane.sample(200, 20)).toBe(0);
  expect(pane.sample(400, 40)).toBe(1);
  expect(other.sample(200, 40)).toBe(0);
  expect(pane.sample(480, 60)).toBe(1);
  expect(pane.sample(479, 70)).toBe(1);
  expect(pane.sample(300, 90)).toBe(0);
  expect(pane.sample(100, 110)).toBe(-1);
  expect(pane.sample(0, 400)).toBe(0);
});

it('mirrors the extra range across a double-page viewport and clips at document ends', () => {
  const pages = Array.from({ length: 12 }, () => ({ width: 500, height: 800, rotation: 0 }));
  const rows = computeViewerMetrics(buildPageRows(pages, 'double', false), 1, 0, 0, 0).rowMetrics;
  expect([...forwardPages(rows, 1600, 800, 800, 1)]).toEqual([7,8,9,10]);
  expect([...forwardPages(rows, 1600, 800, 800, -1)]).toEqual([1,2,3,4]);
  expect(forwardPages(rows, 0, 800, 800, -1).size).toBe(0);
  expect(forwardPages(rows, 0, 800, 800, 0).size).toBe(0);
});

it('rides through a slow wheel frame but exits on sustained deceleration', () => {
  const pane = new ScrollDirection();
  pane.sample(0, 0);
  pane.sample(200, 20);
  expect(pane.sample(400, 40)).toBe(1);
  expect(pane.sample(440, 60)).toBe(1);
  expect(pane.sample(480, 100)).toBe(1);
  expect(pane.sample(520, 140)).toBe(0);
  pane.reset();
  expect(pane.sample(1200, 150)).toBe(0);
});

it('only requests a preview when a recent full render exceeds the available lead time', () => {
  const pane = new ScrollDirection();
  pane.sample(0, 0);
  pane.sample(240, 20);
  pane.sample(480, 40);
  pane.recordRender(80);
  expect(pane.needsPreview()).toBe(false);
  pane.recordRender(300);
  expect(pane.needsPreview()).toBe(true);
  pane.sample(200, 60);
  expect(pane.needsPreview()).toBe(false);
  pane.reset();
  expect(pane.needsPreview()).toBe(false);
});
