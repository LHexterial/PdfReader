import { expect, it } from 'vitest';
import { RapidScroll, ScrollDirection, forwardPages, projectedPages } from '../src/components/viewer/forwardPreload';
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

it('predicts only consecutive large steps, with independent expiry and immediate reversal', () => {
  const pane = new RapidScroll();
  const other = new RapidScroll();
  pane.move(0, 0);
  pane.move(850, 32);
  expect(pane.direction(32)).toBe(0);
  pane.move(1700, 64);
  expect(pane.direction(64)).toBe(1);
  expect(other.direction(64)).toBe(0);
  pane.move(1200, 96);
  expect(pane.direction(96)).toBe(0);
  pane.move(350, 128);
  expect(pane.direction(128)).toBe(-1);
  expect(pane.direction(190)).toBe(0);
  pane.reset();
  pane.move(2000, 200);
  expect(pane.direction(200)).toBe(0);
});

it('ignores wheel-sized increments, pauses and isolated large jumps', () => {
  const pane = new RapidScroll();
  for (const [time, top] of [[0, 0], [16, 450], [32, 900], [48, 3500], [250, 5000], [280, 6100]]) {
    pane.move(top, time);
    expect(pane.direction(time)).toBe(0);
  }
});

it('predicts one viewport in either direction, accounting for the layout inset and document limits', () => {
  const pages = Array.from({ length: 40 }, () => ({ width: 500, height: 500, rotation: 0 }));
  const rows = computeViewerMetrics(buildPageRows(pages, 'single', false), 1, 0, 0, 0).rowMetrics;
  const predict = (top: number, sign: number) => [...projectedPages(rows, top, 500, 19520, 20, sign)];
  expect(predict(9020, 1)).toEqual([26]);
  expect(predict(9020, -1)).toEqual([12]);
  expect(predict(12020, 1)).toEqual([40]);
  expect(predict(8020, -1)).toEqual([1]);
  expect(predict(9020, 0)).toEqual([]);
});

it('bounds speculative mounts to four pages even when many spreads fit', () => {
  const pages = Array.from({ length: 40 }, () => ({ width: 50, height: 100, rotation: 0 }));
  const rows = computeViewerMetrics(buildPageRows(pages, 'double', false), 1, 0, 0, 0).rowMetrics;
  expect([...projectedPages(rows, 800, 600, 1400, 0, 1)]).toEqual([29, 30, 31, 32]);
  expect([...projectedPages(rows, 800, 600, 1400, 0, -1)]).toEqual([1, 2, 3, 4]);
});

it('selects the central spread in transit but both visible rows at a known boundary', () => {
  const pages = Array.from({ length: 80 }, () => ({ width: 500, height: 500, rotation: 0 }));
  const rows = computeViewerMetrics(buildPageRows(pages, 'double', false), 1, 0, 0, 0).rowMetrics;
  const predict = (top: number, sign: number) => [...projectedPages(rows, top, 600, 19400, 0, sign)];
  expect(predict(9100, 1)).toEqual([51, 52]);
  expect(predict(9100, -1)).toEqual([23, 24]);
  expect(predict(9200, 1)).toEqual([53, 54]);
  expect(predict(11000, 1)).toEqual([77, 78, 79, 80]);
  expect(predict(8000, -1)).toEqual([1, 2, 3, 4]);
});

it('keeps multiple small interior rows eligible at low zoom', () => {
  const pages = Array.from({ length: 200 }, () => ({ width: 100, height: 100, rotation: 0 }));
  const rows = computeViewerMetrics(buildPageRows(pages, 'single', false), 1, 0, 0, 0).rowMetrics;
  expect([...projectedPages(rows, 9000, 400, 19600, 0, 1)]).toEqual([126, 127, 128, 129]);
});
