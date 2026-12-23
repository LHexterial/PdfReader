import { describe, expect, it } from 'vitest';
import { shelfMarks } from '../src/core/library/shelfMarks';
import { sortCards } from '../src/core/library/libraryModel';
import type { LibraryCardModel } from '../src/types';

// A Wednesday. The week starts on Sunday 13 in English and Monday 14 in Chinese.
const now = +new Date(2026, 11, 16, 15);
const at = (month: number, day: number, year = 2026) => +new Date(year, month - 1, day, 10);
function card(name: string, extra: { read?: number; added?: number; progress?: number; pinned?: boolean } = {}) {
  return { meta: { id: name, name, pinned: extra.pinned, lastPage: 1, numPages: 10 }, progress: extra.progress ?? 0,
    lastReadAt: extra.read ?? now, addedAt: extra.added ?? now } as LibraryCardModel;
}
const text = (cards: LibraryCardModel[], sort: Parameters<typeof shelfMarks>[1], starts = [0], locale = 'en') =>
  shelfMarks(cards, sort, starts, locale, now).map(mark => mark && [mark.from, mark.to].filter(Boolean).join(' – '));

describe('Name', () => {
  it('reads first and last initials', () => {
    const cards = ['attention.pdf', 'bert.pdf', '“Deep” learning.pdf', 'élan.pdf', '2017 notes.pdf'].map(name => card(name));
    expect(text(cards, 'name', [0, 3])).toEqual(['A – D', 'É – 2']);
    expect(text([card('alpha'), card('Attention')], 'name')).toEqual(['A']);
    expect(shelfMarks(cards, 'name', [0], 'en', now)[0]?.kind).toBe('letters');
  });
  it('keeps Chinese initials whole, in the order the sort gives them', () => {
    const cards = sortCards([card('注意力机制.pdf'), card('海岸观察.pdf'), card('模式识别.pdf')], 'name', 'zh-CN');
    expect(text(cards, 'name', [0], 'zh-CN')).toEqual(['海 – 注']);
    expect(text([card('𠮷野家.pdf')], 'name', [0], 'zh-CN')).toEqual(['𠮷']);
  });
});

describe('Last read and Added', () => {
  const reads = [at(12, 16), at(12, 14), at(12, 13), at(12, 3), at(11, 28), at(3, 2), at(6, 1, 2025), at(1, 1, 2024)];
  const cards = reads.map((read, i) => card('Paper ' + i, { read, added: at(1, 1, 2020) }));
  it('names one band', () => {
    expect(text(cards, 'recent', reads.map((_, i) => i)))
      .toEqual(['Today', 'This week', 'This week', 'Earlier in December', 'November', 'March', '2025', '2024']);
    expect(text(cards, 'recent', reads.map((_, i) => i), 'zh-CN'))
      .toEqual(['今天', '本周', '十二月早些时候', '十二月早些时候', '十一月', '三月', '2025', '2024']);
  });
  it('names a range from its first and last book', () => {
    expect(text(cards, 'recent', [0, 5])).toEqual(['Today – November', 'March – 2024']);
    expect(text(cards, 'recent', [1, 3, 4])).toEqual(['This week', 'Earlier in December', 'November – 2024']);
  });
  it('uses the added date for Added', () => {
    expect(text(cards, 'added')).toEqual(['2020']);
  });
});

it('reads progress upwards', () => {
  const cards = [1, .45, .2, 0, 0].map((progress, i) => card('Paper ' + i, { progress }));
  expect(text(cards, 'progress', [0, 1, 3])).toEqual(['100%', '20 – 45%', '0%']);
});

it('names a shelf of pinned books, and says where a shared shelf goes on to', () => {
  const cards = [card('zeta', { pinned: true }), card('eta', { pinned: true, progress: .1 }), card('alpha', { progress: .5 }),
    card('beta', { progress: .2, read: at(11, 5), added: at(1, 1, 2025) })];
  for (const [sort, to] of [['name', 'B'], ['recent', 'November'], ['added', '2025'], ['progress', '20%']] as const) {
    expect(text(cards, sort, [0, 2])[0]).toBe('Pinned');
    expect(text(cards, sort, [0, 2])[1]).not.toMatch(/Pinned/);
    expect(text(cards, sort, [0])).toEqual(['Pinned – ' + to]);
  }
  expect(text(cards, 'name', [0, 2], 'zh-CN')).toEqual(['已置顶', 'A – B']);
  expect(shelfMarks(cards, 'time', [0, 1], 'en', now)).toEqual([null, null]);
  expect(shelfMarks(cards, 'due', [0, 1], 'en', now)).toEqual([null, null]);
});
