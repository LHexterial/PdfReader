import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buildCalendarMonth, dayDate, dayKey, dayRows, daysInMonth, weekStartFor, withDays } from '../../core/calendar/month';
import { localDayKey } from '../../core/reading/session';
import { useI18n } from '../../i18n';
import type { LibraryCardModel, ReadingSession } from '../../types';
import { IconButton } from '../layout/controls';
import { MiddleEllipsisText } from '../layout/MiddleEllipsisText';
import spotAlmanac from '../ornaments/art/spot-almanac.svg?raw';
import { Ornament } from '../ornaments/Ornament';
import { durationLabel, LibraryFloat } from './ReadingLog';
import './calendar.css';

type Turn = 'next' | 'prev';

function shiftDays(date: string, days: number) {
  const day = dayDate(date);
  day.setDate(day.getDate() + days);
  return localDayKey(+day);
}

/** The same day another month, or that month's last day. */
function shiftMonths(date: string, months: number) {
  const day = dayDate(date);
  const first = new Date(day.getFullYear(), day.getMonth() + months, 1);
  const year = first.getFullYear(), month = first.getMonth();
  return dayKey(year, month, Math.min(day.getDate(), daysInMonth(year, month)));
}

/** Phase 29 W6 · one month of reading on this device, as facts: no streaks, no goals and no year view (plan D11). */
export default function ReadingCalendar({ anchor, sessions, cards, day, onOpen, onClose }: {
  anchor: HTMLElement;
  sessions: readonly ReadingSession[];
  cards: readonly LibraryCardModel[];
  /** The day to start on. Today without one. */
  day?: string;
  onOpen(card: LibraryCardModel): void;
  onClose(): void;
}) {
  const { t, locale } = useI18n();
  const titleId = useId();
  const [today] = useState(() => localDayKey(Date.now()));
  const [{ selected, turn }, setView] = useState<{ selected: string; turn?: Turn }>({ selected: day ?? today });
  const grid = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);

  const days = useMemo(() => withDays(sessions), [sessions]);
  const shown = selected.slice(0, 7);
  const month = useMemo(() => {
    const [year, month] = shown.split('-').map(Number);
    return buildCalendarMonth(days, year, month - 1, weekStartFor(locale));
  }, [days, shown, locale]);
  const rows = useMemo(() => dayRows(days, selected), [days, selected]);
  const known = useMemo(() => new Map(cards.map(card => [card.meta.id, card])), [cards]);
  const format = useMemo(() => ({
    month: new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }),
    day: new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    weekday: new Intl.DateTimeFormat(locale, { weekday: 'narrow' }),
    weekdayName: new Intl.DateTimeFormat(locale, { weekday: 'long' }),
  }), [locale]);

  function select(next: string, focus = true) {
    focusDay.current = focus;
    setView(view => ({ selected: next,
      turn: next.slice(0, 7) === view.selected.slice(0, 7) ? view.turn : next > view.selected ? 'next' : 'prev' }));
  }
  useLayoutEffect(() => {
    if (!focusDay.current) return;
    focusDay.current = false;
    grid.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [selected]);
  useLayoutEffect(() => { if (detail.current) detail.current.scrollTop = 0; }, [selected]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const column = (dayDate(selected).getDay() - month.weekStart + 7) % 7;
    const bound = (offset: number) => {
      const next = shiftDays(selected, offset);
      // The week's ends, inside this month.
      return next.slice(0, 7) === shown ? next : offset < 0 ? shown + '-01'
        : dayKey(month.year, month.month, daysInMonth(month.year, month.month));
    };
    const moves: Record<string, () => string> = {
      ArrowLeft: () => shiftDays(selected, -1), ArrowRight: () => shiftDays(selected, 1),
      ArrowUp: () => shiftDays(selected, -7), ArrowDown: () => shiftDays(selected, 7),
      PageUp: () => shiftMonths(selected, -1), PageDown: () => shiftMonths(selected, 1),
      Home: () => bound(-column), End: () => bound(6 - column),
    };
    if (event.key === 'Enter') detail.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    else if (moves[event.key]) select(moves[event.key]());
    else return;
    event.preventDefault();
  }

  if (!sessions.length) {
    return <LibraryFloat anchor={anchor} titleId={titleId} onClose={onClose} className="calendar-float scroll-area">
      <div className="calendar-empty">
        <Ornament svg={spotAlmanac} name="spot-almanac" still />
        <h3 id={titleId}>{t('calendar.emptyTitle')}</h3>
        <p>{t('calendar.empty')}</p>
      </div>
    </LibraryFloat>;
  }

  const total = durationLabel(month.totalSeconds, t);
  return <LibraryFloat anchor={anchor} titleId={titleId} onClose={onClose} className="calendar-float scroll-area">
    <div className="calendar">
      <div className="cal-head">
        <h3 id={titleId} aria-live="polite">
          <span className="visually-hidden">{t('calendar.title')}</span>{' '}{format.month.format(dayDate(selected))}</h3>
        <IconButton className="hit" label={t('calendar.previous')} data-tip-keys="Page Up" aria-keyshortcuts="PageUp"
          onClick={() => select(shiftMonths(selected, -1), false)}><ChevronLeft aria-hidden="true" /></IconButton>
        <IconButton className="hit" label={t('calendar.next')} data-tip-keys="Page Down" aria-keyshortcuts="PageDown"
          onClick={() => select(shiftMonths(selected, 1), false)}><ChevronRight aria-hidden="true" /></IconButton>
      </div>
      <div className="cal-rule" aria-hidden="true" />
      <div role="grid" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <div className="cal-week" role="row">
          {/* 7 January 2024 was a Sunday. */}
          {Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + month.weekStart + i, 12)).map(date =>
            <span key={+date} className="cal-dow" role="columnheader" aria-label={format.weekdayName.format(date)}>
              {format.weekday.format(date)}</span>)}
        </div>
        <div key={shown} ref={grid} className="cal-grid" role="rowgroup" data-enter={turn}>
          {month.weeks.map((week, i) => <div key={i} className="cal-week" role="row">
            {week.map((cell, column) => {
              if (!cell) return <span key={column} role="gridcell" />;
              const { date, seconds, documents, step } = cell;
              const label = format.day.format(dayDate(date));
              const count = documents.length;
              return <button key={column} type="button" role="gridcell" className="cal-cell" aria-selected={date === selected}
                tabIndex={date === selected ? 0 : -1} data-autofocus={date === selected || undefined}
                data-today={date === today || undefined} aria-current={date === today ? 'date' : undefined}
                data-future={date > today || undefined} style={{ '--step': step } as CSSProperties}
                aria-label={!count ? t('calendar.dayAriaNone', { date: label })
                  : t(count === 1 ? 'calendar.dayAriaOne' : 'calendar.dayAria', { date: label, time: durationLabel(seconds, t), count })}
                onClick={() => select(date)}>
                <span className="n">{Number(date.slice(8))}</span>{step > 0 && <span className="cal-dot" />}
              </button>;
            })}
          </div>)}
        </div>
      </div>
      <p className="cal-month-line">{month.documents > 0
        && t(month.documents === 1 ? 'calendar.monthOne' : 'calendar.month', { time: total, count: month.documents })}</p>
      <div ref={detail} className="cal-detail scroll-area">
        <h4>{format.day.format(dayDate(selected))}</h4>
        {!rows.length ? <p>{t('calendar.noneDay')}</p> : <ul>{rows.map(row => {
          const card = known.get(row.documentId);
          return <li key={row.documentId}><button type="button" className="cal-day-row" disabled={!card}
            onClick={() => card && onOpen(card)}>
            <MiddleEllipsisText className="title" name={card?.meta.name ?? row.name} />
            <span className="meta">{t('calendar.row', {
              start: format.time.format(row.start), end: format.time.format(row.end), time: durationLabel(row.seconds, t),
              pages: t(row.pages === 1 ? 'library.log.pagesOne' : 'library.log.pages', { count: row.pages }),
            })}</span></button></li>;
        })}</ul>}
      </div>
    </div>
  </LibraryFloat>;
}
