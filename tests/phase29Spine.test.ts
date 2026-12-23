import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { flagSteps, shelfMove, shelfRows, spineHeight, spineWidth, stockOf } from '../src/core/library/spine';

it('gives every id one of four papers, always the same one', () => {
  // Vectors: FNV-1a 32 of "" is 811c9dc5, of "a" is e40c292c, of "foobar" is bf9cf968.
  expect([stockOf(''), stockOf('a'), stockOf('foobar')]).toEqual(['cream', 'ivory', 'ivory']);
  let seed = 29;
  const hex = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0).toString(16).padStart(8, '0');
  const ids = Array.from({ length: 1000 }, () => {
    const digits = hex() + hex() + hex() + hex();
    return digits.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  });
  expect(ids[0]).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
  const counts = { ivory: 0, cream: 0, buff: 0, stone: 0 };
  for (const id of ids) counts[stockOf(id)]++;
  for (const count of Object.values(counts)) expect(Math.abs(count / 1000 - .25)).toBeLessThanOrEqual(.05);
  expect(ids.map(stockOf)).toEqual(ids.map(stockOf));
});

it('keeps the stock values the kit generated', () => {
  const hex = (css: string) => [...css.matchAll(/--stock-(\w+): #(\w\w)(\w\w)(\w\w)/g)]
    .map(([, name, ...rgb]) => [name, ...rgb.map(channel => parseInt(channel, 16))].join(' '));
  const rgb = (css: string) => [...css.matchAll(/--stock-(\w+): rgb\((\d+ \d+ \d+)\)/g)].map(match => match[1] + ' ' + match[2]);
  const kit = hex(readFileSync('design/phase29/tokens/phase29.next.css', 'utf8'));
  expect(kit).toHaveLength(9);
  expect(rgb(readFileSync('src/components/library/shelf.css', 'utf8'))).toEqual(kit);
});

it('draws width and height from the page count', () => {
  expect([0, 4, 15, 34, 60, 100, 157, 5000].map(spineWidth)).toEqual([28, 28, 28, 28, 32, 40, 44, 44]);
  for (let pages = 0; pages < 900; pages++) expect(spineWidth(pages) % 4).toBe(0);
  expect([1, 40, 41, 900].map(spineHeight)).toEqual([152, 152, 176, 176]);
});

it('flags up to three colours, most used first', () => {
  expect(flagSteps({})).toEqual([]);
  expect(flagSteps({ amber: 4, mint: 5, sky: 19, rose: 20, violet: 0 }))
    .toEqual([{ color: 'rose', step: 3 }, { color: 'sky', step: 2 }, { color: 'mint', step: 2 }]);
  expect(flagSteps({ violet: 1, amber: 1 }).map(flag => flag.color)).toEqual(['amber', 'violet']);
});

it('fills shelves from left to right and always places a book', () => {
  // Four 28px books with 4px gaps take 124px.
  expect(shelfRows([1, 1, 1, 1, 1], 124)).toEqual([0, 4]);
  expect(shelfRows([1, 1, 1, 1, 1], 123)).toEqual([0, 3]);
  expect(shelfRows([1, 500], 0)).toEqual([0, 1]);
  expect(shelfRows([], 300)).toEqual([]);
});

it('moves along a shelf, and between shelves to the nearest book', () => {
  const pages = [500, 500, 500, 1, 1, 1, 1, 1, 500];
  const starts = [0, 3, 8];
  const move = (from: number, key: string, ctrl?: boolean) => shelfMove(pages, starts, from, key, ctrl);
  expect([move(0, 'ArrowLeft'), move(1, 'ArrowRight'), move(2, 'ArrowRight'), move(3, 'ArrowLeft')]).toEqual([0, 2, 2, 3]);
  // Centres: 22, 70, 118 above; 14, 46, 78, 110, 142 below.
  expect([move(0, 'ArrowDown'), move(1, 'ArrowDown'), move(2, 'ArrowDown'), move(7, 'ArrowUp')]).toEqual([3, 5, 6, 2]);
  expect([move(1, 'ArrowUp'), move(8, 'ArrowDown'), move(7, 'ArrowDown')]).toEqual([1, 8, 8]);
  expect([move(5, 'Home'), move(5, 'End'), move(5, 'Home', true), move(5, 'End', true)]).toEqual([3, 7, 0, 8]);
  expect([move(5, 'ArrowLeft', true), move(5, 'x'), shelfMove([], [], 0, 'End')]).toEqual([undefined, undefined, undefined]);
});
