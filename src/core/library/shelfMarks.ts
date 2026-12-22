import type { MessageKey } from '../../i18n/en';
import { translate } from '../../i18n/message';
import type { LibraryCardModel, ResolvedLocale } from '../../types';
import { weekStartFor } from '../calendar/month';
import type { ShelfMark, ShelfMarks } from '../phase29Contracts';

/** "A" for "“attention.pdf", "注" for "注意力.pdf". */
function initial(name: string, locale: string) {
  const char = /[\p{L}\p{N}]/u.exec(name)?.[0] ?? name.trim().charAt(0);
  return char.toLocaleUpperCase(locale);
}

function bands(locale: string, now: number) {
  const say = (key: MessageKey, params?: Record<string, string>) => translate(locale as ResolvedLocale, key, params);
  const today = new Date(now);
  const year = today.getFullYear();
  const month = today.getMonth();
  const midnight = +new Date(year, month, today.getDate());
  const week = +new Date(year, month, today.getDate() - (today.getDay() - weekStartFor(locale) + 7) % 7);
  const monthName = new Intl.DateTimeFormat(locale, { month: 'long' });
  return (time: number) => {
    if (time >= midnight) return say('shelf.mark.today');
    if (time >= week) return say('shelf.mark.week');
    const date = new Date(time);
    if (date.getFullYear() !== year) return String(date.getFullYear());
    const name = monthName.format(date);
    return date.getMonth() === month ? say('shelf.mark.month', { month: name }) : name;
  };
}

/**
 * Plan W5 · where each shelf sits in the current sort, from its first and last book. Pinned books lead in every sort,
 * so a shelf of them reads "Pinned", and one they share with others "Pinned – November". Time on this device and Due have no marks.
 */
export const shelfMarks: ShelfMarks = (cards, sort, rowStarts, locale, now) => {
  if (sort === 'time' || sort === 'due') return rowStarts.map(() => null);
  const band = bands(locale, now);
  return rowStarts.map((start, row) => {
    const first = cards[start];
    const last = cards[(rowStarts[row + 1] ?? cards.length) - 1];
    const pinned = first.meta.pinned && translate(locale as ResolvedLocale, 'shelf.mark.pinned');
    if (pinned && last.meta.pinned) return { kind: 'pinned', from: pinned };
    const mark = (kind: ShelfMark['kind'], from: string, to: string): ShelfMark =>
      pinned ? { kind: 'pinned', from: pinned, to } : from === to ? { kind, from } : { kind, from, to };
    if (sort === 'name') return mark('letters', initial(first.meta.name, locale), initial(last.meta.name, locale));
    if (sort === 'progress') {
      // The sort runs from most to least read; the range reads upwards.
      const [high, low] = [first, last].map(card => Math.round(card.progress * 100));
      return pinned ? mark('pinned', pinned, low + '%') : mark('progress', high === low ? high + '%' : String(low), high + '%');
    }
    const time = (card: LibraryCardModel) => band(sort === 'added' ? card.addedAt : card.lastReadAt);
    return mark('time', time(first), time(last));
  });
};
