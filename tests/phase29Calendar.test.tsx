// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import LibraryView from '../src/components/library/LibraryView';
import ReadingCalendar from '../src/components/library/ReadingCalendar';
import { openReadingCalendar } from '../src/core/commands/activity';
import { catalogueEngine } from '../src/core/search/catalogue';
import { collectionsStorage, readingStatsStorage } from '../src/core/storage/db';
import { closeLibrary, openLibrary } from '../src/store/libraryView';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { HistoryProvider } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { LibraryCardModel, PdfDocumentMeta, ReadingSession } from '../src/types';

const session = (documentId: string, start: Date, minutes: number, pages: number): ReadingSession => ({
  id: documentId + +start, documentId, documentName: documentId + '.pdf', startedAt: +start, endedAt: +start + minutes * 60_000,
  activeSeconds: minutes * 60, pagesVisited: pages, annotationsCreated: 0, wordsSaved: [],
  byDay: { [`2026-12-${String(start.getDate()).padStart(2, '0')}`]: { seconds: minutes * 60, pages } },
});
const sessions = [
  session('attention', new Date(2026, 11, 17, 14, 5), 38, 12), session('thesis', new Date(2026, 11, 17, 21, 10), 12, 1),
  session('attention', new Date(2026, 11, 2, 9), 100, 30),
];
const docs = ['attention', 'thesis'].map((id, i): PdfDocumentMeta => ({ id, name: id + '-paper.pdf', size: 1, numPages: 40, lastPage: 3, lastOpenedAt: 9 - i }));
const cards = docs.map(meta => ({ meta }) as LibraryCardModel);
const opened = vi.fn(), closed = vi.fn();
const anchor = document.body.appendChild(document.createElement('button'));

function store(locale: 'en' | 'zh-CN' = 'en') {
  return { recents: docs, cachedRecentIds: new Set(docs.map(d => d.id)), setPreferences() {}, patchDocumentMeta() {},
    state: { preferences: { ...DEFAULT_PREFERENCES, locale }, deskOpen: true } } as unknown as ReaderStoreValue;
}
function mount({ locale, items = sessions, day }: { locale?: 'zh-CN'; items?: ReadingSession[]; day?: string } = {}) {
  return render(<ReaderContext.Provider value={store(locale)}>
    <ReadingCalendar anchor={anchor} sessions={items} cards={cards.slice(0, 1)} day={day} onOpen={opened} onClose={closed} />
  </ReaderContext.Provider>);
}
const selected = () => screen.getByRole('gridcell', { selected: true });
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
const dates = (...keys: string[]) => keys.map(key => { press(key); return selected().getAttribute('aria-label')!.replace(/, no.*/, ''); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 22, 12) });
  localStorage.clear();
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  closeLibrary();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('names the month, each day and its reading, and marks today and the days after it', () => {
  mount();
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Reading log December 2026');
  expect(screen.getAllByRole('columnheader').map(node => node.textContent).join('')).toBe('SMTWTFS');
  expect(screen.getAllByRole('columnheader')[0]).toHaveAccessibleName('Sunday');
  const cell = (name: string) => screen.getByRole('gridcell', { name });
  expect(cell('Thursday, December 17, 50 min, 2 documents')).toHaveStyle({ '--step': '3' });
  expect(cell('Wednesday, December 2, 1 h 40 min, 1 document')).toHaveStyle({ '--step': '4' });
  const today = cell('Tuesday, December 22, no reading recorded');
  expect(today).toHaveAttribute('aria-current', 'date');
  expect(today).toHaveFocus();
  expect(selected()).toBe(today);
  expect(document.querySelectorAll('[data-future]')).toHaveLength(9);
  expect(document.querySelector('.cal-month-line')).toHaveTextContent('2 h 30 min · 2 documents');
  expect(document.querySelector('.cal-detail')).toHaveTextContent('No reading recorded');
  expect(document.querySelectorAll('[data-enter]')).toHaveLength(0);
});

it('starts the week on Monday in Chinese', () => {
  mount({ locale: 'zh-CN' });
  expect(screen.getAllByRole('columnheader').map(node => node.textContent).join('')).toBe('一二三四五六日');
  expect(screen.getByRole('dialog')).toHaveAccessibleName('阅读记录 2026年12月');
});

it('moves by day, week and month from the keyboard, keeping one tab stop and the focus', () => {
  mount();
  expect(dates('ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown')).toEqual(
    ['Monday, December 21', 'Monday, December 14', 'Tuesday, December 15', 'Tuesday, December 22']);
  expect(dates('Home', 'End', 'End')).toEqual(['Sunday, December 20', 'Saturday, December 26', 'Saturday, December 26']);
  // The last week of December stops at the 31st, the first of November at the 1st.
  expect(dates('ArrowDown')).toEqual(['Saturday, January 2']);
  expect(document.querySelector('.cal-grid')).toHaveAttribute('data-enter', 'next');
  expect(dates('Home', 'ArrowLeft', 'End')).toEqual(['Friday, January 1', 'Thursday, December 31', 'Thursday, December 31']);
  expect(document.querySelector('.cal-grid')).toHaveAttribute('data-enter', 'prev');
  expect(dates('PageUp', 'PageDown')).toEqual(['Monday, November 30', 'Wednesday, December 30']);
  expect(selected()).toHaveFocus();
  expect(document.querySelectorAll('.cal-cell[tabindex="0"]')).toHaveLength(1);
});

it('keeps the focus on the month buttons', () => {
  mount();
  const previous = screen.getByRole('button', { name: 'Previous month' });
  previous.focus();
  fireEvent.click(previous);
  expect(previous).toHaveFocus();
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Reading log November 2026');
  expect(document.querySelector('.cal-month-line')).toBeEmptyDOMElement();
});

it('lists the day, moves there with Enter and opens a document that is still in the Library', () => {
  mount();
  fireEvent.click(screen.getByRole('gridcell', { name: /December 17/ }));
  const detail = within(document.querySelector<HTMLElement>('.cal-detail')!);
  expect(detail.getByRole('heading')).toHaveTextContent('Thursday, December 17');
  const [known, gone] = detail.getAllByRole('button');
  expect(known).toHaveTextContent('attention-paper.pdf14:05–14:43 · 38 min · 12 pages');
  expect(gone).toHaveTextContent('thesis.pdf21:10–21:22 · 12 min · 1 page');
  expect(gone).toBeDisabled();
  press('Enter');
  expect(known).toHaveFocus();
  fireEvent.click(known);
  expect(opened).toHaveBeenCalledWith(cards[0]);
  press('Escape');
  expect(closed).toHaveBeenCalledOnce();
});

it('shows the almanac before the first session', () => {
  mount({ items: [] });
  expect(screen.getByRole('dialog', { name: 'Nothing recorded yet' })).toHaveTextContent('Reading time appears here as you read');
  expect(document.querySelector('[data-ornament="spot-almanac"][data-still]')).not.toBeNull();
  expect(screen.queryByRole('grid')).toBeNull();
});

function library() {
  vi.spyOn(collectionsStorage, 'get').mockResolvedValue({});
  vi.spyOn(catalogueEngine, 'byDocument').mockResolvedValue(new Map());
  vi.spyOn(readingStatsStorage, 'readSessions').mockResolvedValue(sessions);
  return render(<HistoryProvider><ReaderContext.Provider value={store()}>
    <main className="welcome-scroll"><LibraryView onOpenRecent={opened} /></main>
  </ReaderContext.Provider></HistoryProvider>);
}

it('opens from the Library header, and from a document\'s own log at its last day', async () => {
  openLibrary();
  library();
  const button = screen.getByRole('button', { name: 'Reading log' });
  fireEvent.click(button);
  await screen.findByRole('dialog', { name: 'Reading log December 2026' });
  expect(selected()).toHaveAccessibleName(/December 22/);
  press('Escape');
  expect(button).toHaveFocus();
  await waitFor(() => expect(screen.queryByRole('grid')).toBeNull());

  fireEvent.contextMenu(document.querySelector('.library-card')!);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Reading log' }));
  fireEvent.click(await screen.findByRole('button', { name: 'All reading' }));
  await screen.findByRole('grid');
  expect(selected()).toHaveAccessibleName('Thursday, December 17, 50 min, 2 documents');
  fireEvent.click(document.querySelector('.cal-day-row')!);
  expect(opened).toHaveBeenCalledWith(docs[0]);
});

it('opens by command, leaving the reader for the Library first', async () => {
  const desk = vi.fn();
  window.addEventListener('lexipdf:open-desk', desk, { once: true });
  await act(async () => { await openReadingCalendar.run(undefined, { locale: 'en' }); });
  expect(desk).toHaveBeenCalledOnce();
  library();
  expect(await screen.findByRole('grid')).toBeInTheDocument();
});

it('switches months at once under reduced motion, and lets high contrast reach every theme', () => {
  const css = readFileSync('src/components/library/calendar.css', 'utf8');
  expect(css).toMatch(/html\[data-motion="reduced"\] \.cal-grid\[data-enter\] \{ animation: none; \}/);
  expect(css).toMatch(/html:not\(\[data-motion="full"\]\) \.cal-grid\[data-enter\] \{ animation: none; \}/);
  // A bare .calendar would lose to the dark rule.
  expect(css).toMatch(/prefers-contrast: more\) \{ \[data-theme\] \.calendar \{ --calendar-ink: var\(--ink\)/);
});
