// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { EyeRestCard } from '../src/components/reading/EyeRestCard';
import { GoalRing } from '../src/components/reading/GoalRing';
import {
  getAutoScroll, resetAutoScrollForTests, setAutoScrollSpeed, startAutoScroll, useAutoScrollActive, useAutoScrollPlaying,
} from '../src/components/viewer/autoScrollState';
import { resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { useAutoScroll } from '../src/components/viewer/useAutoScroll';
import { EYE_REST_RESET_MS, localDayKey } from '../src/core/reading/session';
import { renderSessionImage, SESSION_IMAGE_HEIGHT, SESSION_IMAGE_WIDTH, wrapText } from '../src/core/reading/sessionImage';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import {
  closeEyeRest, getReadingRhythm, recordFinishedSession, resetReadingRhythmForTests, RHYTHM_TICK_MS, setReadingGoal,
  useReadingEndCard, useReadingEyeRest, useReadingGoal, useReadingRhythm, useReadingSessionTracker,
} from '../src/store/useReadingSessionStore';
import type { RhythmPreferences, ReadingSession } from '../src/types';
import { resetHapticsForTests } from '../src/utils/haptics';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 3,
      getOutline: async () => null,
      getPage: async () => ({
        rotate: 0,
        getViewport: ({ scale = 1, rotation = 0 } = {}) => ({ width: 600 * scale, height: 800 * scale, scale, rotation, userUnit: 1 }),
        render: () => ({ promise: Promise.resolve(), cancel() {} }),
        streamTextContent: () => new ReadableStream(),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => {},
  }),
}));
vi.mock('pdfjs-dist', () => ({ TextLayer: class { async render() {} cancel() {} } }));

const download = vi.hoisted(() => ({ shareOrDownloadFile: vi.fn(async () => 'downloaded' as const) }));
vi.mock('../src/utils/download', async (original) => ({
  ...await original<typeof import('../src/utils/download')>(),
  shareOrDownloadFile: download.shareOrDownloadFile,
}));

/** A stand-in 2D canvas that records its size and the text drawn on it. */
const canvases: Array<{ width: number; height: number; text: string[] }> = [];
class FakeOffscreenCanvas {
  record: { width: number; height: number; text: string[] };
  constructor(public width: number, public height: number) {
    this.record = { width, height, text: [] };
    canvases.push(this.record);
  }
  getContext() {
    const text = this.record.text;
    return new Proxy({ measureText: (value: string) => ({ width: value.length * 20 }) } as Record<string, unknown>, {
      get(target, key) {
        if (key === 'fillText') return (value: string) => text.push(value);
        return key in target ? target[key as string] : () => undefined;
      },
      set(target, key, value) {
        target[key as string] = value;
        return true;
      },
    });
  }
  async convertToBlob() {
    return new Blob(['png'], { type: 'image/png' });
  }
}

const today = () => localDayKey(Date.now());

function session(patch: Partial<ReadingSession> = {}): ReadingSession {
  const now = Date.now();
  return {
    id: 'session-1', documentId: 'doc', documentName: 'Essays on Reading.pdf', startedAt: now - 20 * 60_000, endedAt: now,
    activeSeconds: 20 * 60, pagesVisited: 23, annotationsCreated: 3, wordsSaved: ['lucid', 'terse', 'oblique', 'arcane', 'wry', 'deft'],
    firstHighlightText: 'Reading is a conversation with the finest minds of past centuries.',
    byDay: { [today()]: { seconds: 20 * 60, pages: 23 } }, ...patch,
  };
}

beforeEach(async () => {
  localStorage.clear();
  canvases.length = 0;
  resetReadingRhythmForTests();
  resetAutoScrollForTests();
  resetHapticsForTests();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all(['documents', 'documentBlobs', 'settings', 'annotations', 'bookmarks', 'vocab'].map((store) =>
    db.clear(store as 'documents')));
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  resetScrollActivity();
  vi.useRealTimers();
  await settleReaderStorage();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  download.shareOrDownloadFile.mockClear();
});

describe('Phase 14 goal ring', () => {
  it('is absent without a goal, fills with today\'s reading, and glows only the first time the goal is reached', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, vibrate });
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {},
    }));
    const view = render(<span className="goal-ring-host"><GoalRing /></span>);
    expect(view.container.querySelector('.goal-ring')).toBeNull();

    act(() => setReadingGoal({ kind: 'minutes', target: 40 }));
    act(() => recordFinishedSession(session({ id: 'a' }), 'closed', false));
    const progress = () => view.container.querySelector<SVGRectElement>('.goal-ring-progress')!;
    expect(progress().style.strokeDashoffset).toBe('50');
    expect(view.container.querySelector('.goal-ring')).not.toHaveAttribute('data-reached');
    expect(screen.getByText("Today's goal: 20 of 40 minutes")).toBeInTheDocument();
    expect(vibrate).not.toHaveBeenCalled();

    act(() => recordFinishedSession(session({ id: 'b' }), 'closed', false));
    expect(view.container.querySelector('.goal-ring')).toHaveAttribute('data-reached', 'true');
    expect(progress().style.strokeDashoffset).toBe('0');
    expect(view.container.querySelectorAll('.goal-ring-glow')).toHaveLength(1);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith([10, 60, 18]);

    // More reading the same day: no second glow, no second buzz, no streak.
    act(() => recordFinishedSession(session({ id: 'c' }), 'closed', false));
    expect(getReadingRhythm().goalGlow).toBe(1);
    expect(vibrate).toHaveBeenCalledTimes(1);
    // A remount later in the day shows the solid ring without replaying the glow.
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    view.unmount();
    const again = render(<GoalRing />);
    expect(again.container.querySelector('.goal-ring')).toHaveAttribute('data-reached', 'true');
    expect(again.container.querySelector('.goal-ring-glow')).toBeNull();
  });

  it('counts pages towards a page goal', () => {
    resetReadingRhythmForTests({ goal: { kind: 'pages', target: 30 }, today: today() });
    recordFinishedSession(session({ byDay: { [today()]: { seconds: 60, pages: 15 } } }), 'closed', false);
    const view = render(<GoalRing />);
    expect(view.container.querySelector<SVGRectElement>('.goal-ring-progress')!.style.strokeDashoffset).toBe('50');
    expect(screen.getByText("Today's goal: 15 of 30 pages")).toBeInTheDocument();
  });
});

describe('Phase 14 session end card', () => {
  it('appears for sessions of five minutes or more, with the stats, first highlight and saved words', async () => {
    render(<App />);
    await screen.findByLabelText('Select a PDF');
    act(() => recordFinishedSession(session({ id: 'brief', activeSeconds: 299 }), 'closed', true));
    expect(document.querySelector('.session-end-card')).toBeNull();

    act(() => recordFinishedSession(session(), 'closed', true));
    const card = await screen.findByRole('region', { name: 'Essays on Reading.pdf' });
    expect(card).toHaveClass('session-end-card');
    expect(within(card).getByRole('status', { name: 'Reading session summary' }))
      .toHaveTextContent('20 minutes · 23 pages · 6 words · 3 annotations');
    expect(within(card).getByText(/Reading is a conversation/)).toBeInTheDocument();
    // The first five words; with no document open they are plain chips.
    expect(within(card).getByRole('group', { name: 'Saved words' })).toHaveTextContent('lucidterseobliquearcanewry');
    expect(within(card).queryByText('deft')).toBeNull();

    fireEvent.click(within(card).getByRole('button', { name: 'Save as image' }));
    await waitFor(() => expect(download.shareOrDownloadFile).toHaveBeenCalledOnce());
    const [filename, blob, type] = download.shareOrDownloadFile.mock.calls[0] as unknown as [string, Blob, string];
    expect(filename).toMatch(/^lexipdf-reading-\d{4}-\d{2}-\d{2}\.png$/);
    expect(blob).toBeInstanceOf(Blob);
    expect(type).toBe('image/png');
    expect(canvases.at(-1)).toMatchObject({ width: 1080, height: 1350 });
    expect(await within(card).findByText('Image saved.')).toBeInTheDocument();

    fireEvent.click(within(card).getAllByRole('button', { name: 'Done' }).at(-1)!);
    expect(document.querySelector('.session-end-card')).toBeNull();
  });

  it('holds the card of a session that ended while the reader was away until their next action', async () => {
    render(<App />);
    await screen.findByLabelText('Select a PDF');
    act(() => recordFinishedSession(session({ id: 'idle' }), 'idle', true));
    expect(document.querySelector('.session-end-card')).toBeNull();
    fireEvent.pointerDown(document.body);
    expect(await screen.findByRole('region', { name: 'Essays on Reading.pdf' })).toBeInTheDocument();
  });

  it.each(['closed', 'idle'] as const)('pauses auto-scroll as soon as a %s session card is shown', (reason) => {
    render(<EyeRestHarness rhythm={{ endCard: true, eyeRest: 0 }} />);
    act(() => {
      startAutoScroll();
      recordFinishedSession(session(), reason, true);
      if (reason === 'idle') {
        expect(getAutoScroll().playing).toBe(true);
        expect(getReadingRhythm().endCard).toBeUndefined();
        window.dispatchEvent(new Event('pointerdown'));
      }
      expect(getReadingRhythm().endCard).toBeDefined();
      expect(getAutoScroll()).toMatchObject({ active: true, playing: false });
    });
  });
});

describe('Phase 14 session image', () => {
  it('draws a 1080 × 1350 PNG with the document, numbers, quote and words in the chosen language', async () => {
    const blob = await renderSessionImage(session(), { theme: 'sepia', locale: 'zh-CN' });
    expect(blob.type).toBe('image/png');
    const [drawn] = canvases;
    expect([drawn.width, drawn.height]).toEqual([SESSION_IMAGE_WIDTH, SESSION_IMAGE_HEIGHT]);
    expect(drawn.text).toEqual(expect.arrayContaining(['LexiPDF', '20', '分钟', '23', '页', '6', '个生词', '3', '处标注', '在 LexiPDF 中阅读']));
    expect(drawn.text.join(' ')).toContain('lucid');
    expect(drawn.text.join(' ')).not.toContain('deft');
  });

  it('wraps Latin text by word and CJK text by character, and ellipsizes what does not fit', () => {
    const measure = (text: string) => text.length * 10;
    expect(wrapText(measure, 'one two three four', 90, 3)).toEqual(['one two', 'three', 'four']);
    expect(wrapText(measure, '阅读是与过去最优秀的人对话', 50, 2)).toEqual(['阅读是与过', '去最优秀…']);
    const lines = wrapText(measure, 'word '.repeat(40), 100, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
    expect(measure(lines[1])).toBeLessThanOrEqual(100);
  });

  it('wraps a long PDF name at natural breaks without losing any characters', () => {
    const filename = 'NIPS-2012-imagenet-classification-with-deep-conv.pdf';
    const measure = (text: string) => text.length * 10;
    const lines = wrapText(measure, filename, 160, 5);
    expect(lines).toEqual(['NIPS-2012-', 'imagenet-', 'classification-', 'with-deep-conv.', 'pdf']);
    expect(lines.join('')).toBe(filename);
    expect(lines.every((line) => measure(line) <= 160)).toBe(true);
  });

  it.each(['x'.repeat(80), `https://example.com/${'abc123_'.repeat(10)}verylongfilename.pdf`])(
    'wraps and truncates the space-free token %s within the canvas width', (token) => {
      const measure = (text: string) => text.length * 10;
      const lines = wrapText(measure, token, 120, 2);
      expect(lines).toHaveLength(2);
      expect(lines[1]).toMatch(/…$/);
      expect(token.startsWith(lines.join('').slice(0, -1))).toBe(true);
      expect(lines.every((line) => measure(line) <= 120)).toBe(true);
    },
  );
});

const fakeStore = <T extends object>(snapshot: T) => ({ getSnapshot: () => snapshot, subscribe: () => () => {} });

function EyeRestHarness({ rhythm, page = 1 }: { rhythm: RhythmPreferences; page?: number }) {
  useReadingSessionTracker({
    readerOpen: true, documentId: 'doc', documentName: 'Doc.pdf', page, openDocumentIds: ['doc'], rhythm,
    annotations: fakeStore({ freshAnnotationIds: [], annotations: [] }) as never,
    vocab: fakeStore({ entries: [] }) as never,
  });
  const { eyeRest } = useReadingRhythm();
  return eyeRest ? <EyeRestCard key={eyeRest.key} /> : null;
}

it('updates only the affected reading and auto-scroll selector subscribers', () => {
  vi.useFakeTimers();
  const rhythm: RhythmPreferences = { endCard: false, eyeRest: 0 };
  const showCards = vi.fn();
  const showGoal = vi.fn();
  const showPlaying = vi.fn();
  const Cards = () => { showCards(useReadingEndCard(), useReadingEyeRest(), useAutoScrollActive()); return null; };
  const Goal = () => { showGoal(useReadingGoal()); return null; };
  const Playing = () => { showPlaying(useAutoScrollPlaying()); return null; };
  const view = render(<EyeRestHarness rhythm={rhythm} />);
  render(<><Cards /><Goal /><Playing /></>);

  act(() => vi.advanceTimersByTime(RHYTHM_TICK_MS));
  view.rerender(<EyeRestHarness rhythm={rhythm} page={2} />);
  expect(getReadingRhythm().live).toMatchObject({ activeSeconds: 15, pagesVisited: 2 });
  expect(showCards).toHaveBeenCalledTimes(1);
  expect(showGoal).toHaveBeenCalledTimes(1);

  act(() => startAutoScroll());
  expect(showCards).toHaveBeenLastCalledWith(undefined, undefined, true);
  expect(showPlaying).toHaveBeenLastCalledWith(true);
  act(() => setAutoScrollSpeed(130));
  expect(showCards).toHaveBeenCalledTimes(2);
  expect(showPlaying).toHaveBeenCalledTimes(2);

  act(() => setReadingGoal({ kind: 'pages', target: 2 }));
  expect(showGoal).toHaveBeenLastCalledWith({ kind: 'pages', target: 2 });
  expect(showCards).toHaveBeenCalledTimes(2);
});

async function openReader() {
  render(<App />);
  const input = await screen.findByLabelText('Select a PDF');
  const bytes = new Uint8Array([141]);
  const file = new File([bytes], 'Rhythm.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(document.querySelector('.reader-scroll [data-page-number="1"]')).toBeInTheDocument());
  return document.querySelector('.app-shell')!;
}

describe('Phase 14 eye-rest reminder', () => {
  async function readMinutes(minutes: number) {
    for (let elapsed = 0; elapsed < minutes * 60_000; elapsed += 30_000) {
      fireEvent.pointerDown(window);
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    }
  }

  it('appears after the chosen stretch of continuous reading, closes on any input, and can be snoozed', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 7, 10).getTime() });
    render(<EyeRestHarness rhythm={{ endCard: true, eyeRest: 20 }} />);
    await readMinutes(19);
    expect(screen.queryByRole('status')).toBeNull();
    await readMinutes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(RHYTHM_TICK_MS); });
    const card = screen.getByRole('status');
    expect(card).toHaveClass('eye-rest-card');
    expect(card).toHaveTextContent('Look at something 6 m (20 ft) away and relax for 20 seconds');
    expect(document.activeElement).toBe(document.body);

    // Any key closes it (once it is armed after the frame that showed it).
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(screen.queryByRole('status')).toBeNull();

    // The clock restarts: twenty more minutes, then "remind me in 10 minutes".
    await readMinutes(20);
    await act(async () => { await vi.advanceTimersByTimeAsync(RHYTHM_TICK_MS); });
    fireEvent.click(screen.getByRole('button', { name: 'Remind me in 10 minutes' }));
    expect(getReadingRhythm().eyeRest).toBeUndefined();
    await readMinutes(9);
    expect(screen.queryByRole('status')).toBeNull();
    await readMinutes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(RHYTHM_TICK_MS); });
    expect(screen.getByRole('status')).toHaveTextContent('Rest your eyes');

    // Left alone, the 20-second countdown fades it out.
    await act(async () => { await vi.advanceTimersByTimeAsync(20_500); });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('stays quiet while reading is broken by long pauses or the reminder is off', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 7, 10).getTime() });
    const view = render(<EyeRestHarness rhythm={{ endCard: true, eyeRest: 20 }} />);
    await readMinutes(15);
    // Six minutes away resets the continuous count.
    await act(async () => { await vi.advanceTimersByTimeAsync(6 * 60_000); });
    await readMinutes(15);
    expect(screen.queryByRole('status')).toBeNull();
    view.rerender(<EyeRestHarness rhythm={{ endCard: true, eyeRest: 0 }} />);
    await readMinutes(30);
    expect(screen.queryByRole('status')).toBeNull();
    closeEyeRest();
  });

  it('resets continuous reading after device sleep before new activity arrives', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 7, 10).getTime() });
    render(<EyeRestHarness rhythm={{ endCard: false, eyeRest: 20 }} />);
    await readMinutes(19);
    expect(screen.queryByRole('status')).toBeNull();

    vi.setSystemTime(Date.now() + EYE_REST_RESET_MS + 60_000);
    await act(async () => { await vi.advanceTimersByTimeAsync(RHYTHM_TICK_MS - 1); });
    fireEvent.pointerDown(window);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.queryByRole('status')).toBeNull();
    await readMinutes(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('excludes a frozen hidden interval even if the last input is still in the active window on return', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 7, 10).getTime() });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    render(<EyeRestHarness rhythm={{ endCard: false, eyeRest: 20 }} />);
    await readMinutes(19.5);

    visibility.mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    vi.setSystemTime(Date.now() + 45_000);
    visibility.mockReturnValue('visible');
    fireEvent(document, new Event('visibilitychange'));
    await act(async () => { await vi.advanceTimersByTimeAsync(RHYTHM_TICK_MS); });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('pauses a running scroller before the reminder commits and keeps the card visible across frames', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 7, 10).getTime() });
    const cancelFrame = vi.spyOn(window, 'cancelAnimationFrame');
    function ScrollingReader() {
      const reader = useRef<HTMLDivElement>(null);
      const playing = useAutoScrollPlaying();
      useAutoScroll(reader, { paneId: 'test-pane', playing });
      return <div data-testid="scrolling-reader" ref={reader}><EyeRestHarness rhythm={{ endCard: false, eyeRest: 20 }} /></div>;
    }
    render(<ScrollingReader />);
    const reader = screen.getByTestId('scrolling-reader');
    let top = 0;
    Object.defineProperties(reader, {
      clientHeight: { value: 800 },
      scrollHeight: { value: 50_000 },
      scrollTop: { get: () => top, set: (value: number) => {
        top = value;
        reader.dispatchEvent(new Event('scroll'));
      } },
    });
    await readMinutes(19.5);
    act(() => startAutoScroll());
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000 - 1); });
    expect(top).toBeGreaterThan(0);
    expect(getAutoScroll().playing).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => {
      cancelFrame.mockClear();
      vi.advanceTimersByTime(1);
      expect(getAutoScroll()).toMatchObject({ active: true, playing: false });
      expect(cancelFrame).toHaveBeenCalled();
    });
    const pausedAt = top;
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(top).toBe(pausedAt);
    expect(screen.getByRole('status', { name: 'Rest your eyes' })).toBeInTheDocument();
  });

  it('handles Escape immediately while focus is on the snooze button', () => {
    vi.useFakeTimers();
    resetReadingRhythmForTests({ eyeRest: { key: 1, shownAt: Date.now() } });
    render(<EyeRestHarness rhythm={{ endCard: false, eyeRest: 20 }} />);
    const snooze = screen.getByRole('button', { name: 'Remind me in 10 minutes' });
    snooze.focus();
    expect(snooze).toHaveFocus();
    expect(fireEvent.keyDown(snooze, { key: 'Escape' })).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('gives the eye-rest card first Escape while leaving auto-scroll active', async () => {
    const shell = await openReader();
    act(() => {
      startAutoScroll();
      resetReadingRhythmForTests({ eyeRest: { key: 1, shownAt: Date.now() } });
    });
    expect(await screen.findByRole('status', { name: 'Rest your eyes' })).toBeInTheDocument();
    expect(shell).toHaveAttribute('data-auto-scroll', 'on');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(shell).not.toHaveAttribute('data-eye-rest');
    expect(shell).toHaveAttribute('data-auto-scroll', 'on');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(shell).toHaveAttribute('data-auto-scroll', 'off');
  });

  it('keeps the eye-rest close button in its grid header and hides the mounted capsule under either card', async () => {
    render(<style>{readFileSync('src/components/reading/reading.css', 'utf8')}</style>);
    const shell = await openReader();
    act(() => startAutoScroll());
    const control = await screen.findByRole('group', { name: 'Auto-scroll controls' });
    expect(getComputedStyle(control).opacity).not.toBe('0');

    act(() => resetReadingRhythmForTests({ eyeRest: { key: 1, shownAt: Date.now() } }));
    const reminder = await screen.findByRole('status', { name: 'Rest your eyes' });
    const header = reminder.querySelector('header')!;
    expect(header).toHaveStyle({ display: 'grid', 'grid-template-columns': '120px minmax(0, 1fr) auto' });
    expect([...header.children]).toEqual([
      reminder.querySelector('[data-ornament=spot-eye-rest]'),
      reminder.querySelector('.eye-rest-text'),
      within(reminder).getByRole('button', { name: 'Close reminder' }),
    ]);
    expect(reminder.querySelector('footer')).toContainElement(
      within(reminder).getByRole('button', { name: 'Remind me in 10 minutes' }),
    );
    expect(control).toHaveStyle({ opacity: '0', 'pointer-events': 'none' });
    expect(control).toBeInTheDocument();
    expect(shell).toHaveAttribute('data-auto-scroll', 'on');

    act(() => closeEyeRest());
    expect(getComputedStyle(control).opacity).not.toBe('0');
    act(() => recordFinishedSession(session(), 'closed', true));
    await screen.findByRole('region', { name: 'Essays on Reading.pdf' });
    expect(control).toHaveStyle({ opacity: '0', 'pointer-events': 'none' });
    expect(control).toBeInTheDocument();
    expect(shell).toHaveAttribute('data-auto-scroll', 'on');

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(getComputedStyle(control).opacity).not.toBe('0');
    expect(shell).toHaveAttribute('data-auto-scroll', 'on');
  });

  it('dims the reading area while it shows, and session words open the vocabulary book', async () => {
    const shell = await openReader();
    expect(shell).toHaveAttribute('data-reader-open', 'true');
    act(() => resetReadingRhythmForTests({ eyeRest: { key: 1, shownAt: Date.now() } }));
    expect(shell).toHaveAttribute('data-eye-rest', 'true');
    expect(await screen.findByRole('status', { name: 'Rest your eyes' })).toHaveClass('eye-rest-card');
    act(() => closeEyeRest());
    expect(shell).not.toHaveAttribute('data-eye-rest');

    act(() => recordFinishedSession(session(), 'closed', true));
    const card = await screen.findByRole('region', { name: 'Essays on Reading.pdf' });
    fireEvent.click(within(card).getByRole('button', { name: 'Open “lucid” in the vocabulary book' }));
    expect(document.querySelector('.session-end-card')).toBeNull();
    await waitFor(() => expect(screen.getByRole('tab', { name: /Vocabulary/ })).toHaveAttribute('aria-selected', 'true'));
  });
});
