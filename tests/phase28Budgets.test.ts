import { expect, it } from 'vitest';
import { resolveLocation } from '../src/core/commands/location';
import { planAnnotationPass } from '../src/core/pdf/passPlan';
import { parsePageQuery } from '../src/core/text/pageQuery';
import type { AnnotationRecord } from '../src/types';
import { budget } from './budget';

// Brief §4.4, checked at the real limits by `npm run test:perf`. Selection has its own in phase28SelectionUnits.
function median(run: () => unknown, times = 40) {
  const taken: number[] = [];
  for (let i = 0; i < times; i++) {
    const start = performance.now();
    run();
    taken.push(performance.now() - start);
  }
  return taken.sort((a, b) => a - b)[times >> 1];
}

it('plans a page of 200 marks in two columns within 4 ms', () => {
  const columns = [{ left: .08, right: .48, top: .05, bottom: .95 }, { left: .52, right: .92, top: .05, bottom: .95 }];
  const annotations = Array.from({ length: 200 }, (_, i): AnnotationRecord => ({
    id: `n${i}`, documentId: 'd', pageNumber: 1, kind: 'highlight', color: 'amber', quote: '', comment: '', createdAt: i, updatedAt: i,
    rects: [{ x: i % 2 ? .1 : .55, y: (i * 37 % 90) / 100, width: .3, height: .02 }],
  }));
  expect(planAnnotationPass({ annotations, columnsOf: () => columns })).toHaveLength(200);
  expect(median(() => planAnnotationPass({ annotations, columnsOf: () => columns }))).toBeLessThan(budget(4));
});

it('reads a page query within 1 ms, and finds its places among 1,000 headings within 16 ms', async () => {
  for (const query of ['12', '3.2', 'sp', '图 3', 'xii']) expect(median(() => parsePageQuery(query)), query).toBeLessThan(budget(1));
  const context: Parameters<typeof resolveLocation>[1] = {
    numPages: 1000, currentPage: 1, labels: Array.from({ length: 1000 }, (_, i) => String(i + 1)), bookmarks: [], placeholders: [], locale: 'en',
    outline: Array.from({ length: 1000 }, (_, i) => ({ id: `h${i}`, title: `${i >> 4}.${i % 16} Second passes`, pageNumber: i + 1, items: [] })),
    references: async () => ({ entries: new Map() }),
  };
  const taken: number[] = [];
  for (let i = 0; i < 40; i++) {
    const start = performance.now();
    await resolveLocation(i % 2 ? 'sp' : '3.2', context);
    taken.push(performance.now() - start);
  }
  expect(taken.sort((a, b) => a - b)[20]).toBeLessThan(budget(16));
});
