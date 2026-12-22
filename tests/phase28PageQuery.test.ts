import { describe, expect, it, vi } from 'vitest';
import { parsePageQuery } from '../src/core/text/pageQuery';
import { resolveLocation } from '../src/core/commands/location';
import type { LocationContext } from '../src/core/phase28Contracts';

const references = vi.fn(async () => ({ entries: new Map([
  ['figure:3', { kind: 'figure' as const, label: '3', pageNumber: 8, top: .2 }],
  ['table:2', { kind: 'table' as const, label: '2', pageNumber: 9, top: .3 }],
  ['equation:5', { kind: 'equation' as const, label: '5', pageNumber: 10, top: .4 }],
]) }));
const doc: LocationContext = {
  numPages: 16, currentPage: 6, labels: ['xii', 'A-3', 'S4', 'iv', ...Array.from({ length: 12 }, (_, i) => String(i + 1))],
  outline: [{ id: 'a', title: 'IV 阅读灯', pageNumber: 7, items: [
    { id: 'b', source: 'inferred', title: '3.2 Second passes', pageNumber: 11, top: .6, items: [] },
    { id: 'c', title: '3.20 Other', pageNumber: 12, items: [] },
  ] }],
  bookmarks: [{ title: 'Reading notes', pageNumber: 15 }],
  placeholders: [{ id: 'p', slot: 1, documentId: 'd', page: 5, y: .7, createdAt: 1 }],
  references, locale: 'en',
};

describe.each(['en', 'zh-CN'])('page queries in %s', locale => {
  const find = (query: string) => resolveLocation(query, { ...doc, locale });
  it('resolves both readings of a number, file first', async () => {
    for (const q of ['12','p12','p. 12','page 12','第 12 页','12页']) {
      const rows = await find(q);
      expect(rows.map(r => r.page)).toEqual([12, 16]);
      expect(rows[1].label).toContain(locale === 'en' ? 'printed' : '印刷');
    }
  });
  it('only loads references for objects', async () => {
    references.mockClear();
    for (const [q, page] of Object.entries({ xii: 1, 'a-3': 2, S4: 3, '+5': 11, '-3': 3, '60%': 10,
      end: 16, last: 16, '$': 16, 末页: 16, 最后: 16, '3.2': 11, '§3.2': 11, sp: 11, ydd: 7, rn: 15 })) {
      expect((await find(q)).map(r => r.page), q).toEqual([page]);
    }
    expect((await find('IV')).map(r => r.kind)).toEqual(['label', 'section']);
    expect((await find(locale === 'en' ? 'Placeholder' : '夹页'))[0]).toMatchObject({ page: 5, top: .7 });
    expect(references).not.toHaveBeenCalled();
    for (const [q, page] of Object.entries({ 'fig 3': 8, 'figure 3': 8, '图 3': 8, 'table 2': 9, '表 2': 9,
      'eq 5': 10, '(5)': 10, '式 (5)': 10, 'eq. (5)': 10 })) {
      expect((await find(q))[0].page, q).toBe(page);
    }
  });
  it('bounds results and rejects invalid destinations', async () => {
    expect(parsePageQuery('?!')).toEqual([{ kind: 'text', text: '?!' }]);
    for (const q of ['?!', '0', '17', '+11', '-6', '101%', '']) expect(await find(q)).toEqual([]);
    const rows = await resolveLocation('notes', { ...doc, bookmarks: Array(10).fill(doc.bookmarks[0]) });
    expect(rows).toHaveLength(6);
    expect(rows.every(r => r.score >= 0 && r.score <= 1)).toBe(true);
  });
});

it('still searches headings for words made only of Roman-numeral letters', async () => {
  const outline = [{ id: 'm', title: '4 Mixture models', pageNumber: 9, items: [] }, { id: 'd', title: 'Discussion', pageNumber: 12, items: [] }];
  const find = async (query: string) => (await resolveLocation(query, { ...doc, outline })).map(r => [r.kind, r.page]);
  for (const q of ['mi', 'mix', 'MIX']) expect(await find(q), q).toEqual([['heading', 9]]);
  expect(await find('di')).toEqual([['heading', 12], ['bookmark', 15]]); // Discussion, Reading notes
  // A numeral that names a page or a section stays that, with no heading noise after it.
  expect(await find('xii')).toEqual([['label', 1]]);
  expect(parsePageQuery('iv').map(r => r.kind)).toEqual(['label', 'section', 'text']);
  expect(parsePageQuery('§iv').map(r => r.kind)).toEqual(['section']);
});

it('requires a formula on the same baseline for parenthesized numbers', async () => {
  const { buildReferenceIndex } = await import('../src/core/pdf/referenceIndex');
  const line = (text: string, top: number) => ({ text, top, fontSize: .012 });
  const { entries } = buildReferenceIndex([{ pageNumber: 9, lines: [
    line('order(m) = c(m) × H + y(m)', .2), line('(5)', .201), line('(6)', .4),
    line('See also', .6), line('(7)', .6), line('x = 2 (8)', .7),
  ] }]);
  expect([...entries.keys()]).toEqual(['equation:5', 'equation:8']);
});

it('moves the viewport without mutating history for wheel steps', async () => {
  const { initialState, readerReducer } = await import('../src/store/readerState');
  const base = initialState();
  const opened = { instance: 1, docMeta: { numPages: 16 } } as NonNullable<typeof base.opened>;
  const next = readerReducer({ ...base, opened }, { type: 'go', page: 2, skipHistory: true });
  expect(next.currentPage).toBe(2);
  expect(next.history).toEqual(base.history);
  expect(next.navigation.sequence).toBe(base.navigation.sequence + 1);
});

it('uses the same resolver through the registry and respects cancellation', async () => {
  const { runCommand } = await import('../src/core/commands/catalogue');
  const args = { query: 'p. xii', context: doc };
  expect(await runCommand('resolve_location', args, { locale: 'en' })).toMatchObject([{ page: 1 }]);
  const controller = new AbortController();
  controller.abort();
  expect(await resolveLocation('12', doc, controller.signal)).toEqual([]);
});
