// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DeskRefMarks, placeDeskMarks } from '../src/components/viewer/DeskRefMarks';
import type { Connection } from '../src/core/phase29Contracts';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { getPeekState, resetPeeksForTests } from '../src/store/usePeekStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';

const link = (to: string, label: string | undefined, top: number, page = 9): Connection =>
  ({ from: 'here', to, refIndex: Number(label ?? 0), label, page, top, confidence: 'exact' });
const cites = [link('b', '3', .4), link('a', '1', .2), link('c', undefined, .6), link('d', '9', .1, 8), link('gone', '5', .8)];
vi.mock('../src/core/links/useConnections', () => ({
  useConnections: () => ({ cites, citedBy: [], ready: true }), warmConnections: vi.fn(),
}));

const actions = { openRecent: vi.fn(), openBeside: vi.fn(async () => ({ paneId: 'x' })), focusWindow: vi.fn() };
async function show({ peek = true, cached = ['a', 'b'] } = {}) {
  const ambience = { ...DEFAULT_PREFERENCES.ambience, peek: { ...DEFAULT_PREFERENCES.ambience?.peek, enabled: peek } };
  const state = { preferences: { ...DEFAULT_PREFERENCES, locale: 'en', ambience }, activeWindowId: 'pane', windowTree: null, tabs: [] };
  const recents = ['a', 'b', 'c', 'd'].map(id => ({ id, name: `paper-${id}.pdf`, size: 1, numPages: 9, lastPage: 1, lastOpenedAt: 1 }));
  const store = { state, recents, cachedRecentIds: new Set(cached), getReaderState: () => state, ...actions } as unknown as ReaderStoreValue;
  render(<ReaderContext.Provider value={store}>
    <DeskRefMarks documentId="here" docInstance={1} pageNumber={9} paneId="pane" rotation={0} side="right" pageHeight={800} />
  </ReaderContext.Provider>);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  return screen.queryAllByRole('button');
}
beforeEach(() => resetPeeksForTests());
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('marks only the entries of this page whose paper is in the Library, in reading order', async () => {
  const marks = await show();
  expect(marks.map(mark => mark.getAttribute('aria-label')))
    .toEqual(['On your desk: paper-a', 'On your desk: paper-b', 'On your desk: paper-c']);
  expect(marks.map(mark => mark.dataset.tipDetail)).toEqual(['Open · Open beside', 'Open · Open beside', 'Not on this device']);
});

it('opens the reference preview on click, with the entry it stands beside', async () => {
  const marks = await show();
  fireEvent.click(marks[0]);
  expect(getPeekState().hover).toMatchObject({ windowId: 'pane', docInstance: 1, subject: {
    kind: 'internal', target: { pageNumber: 9, top: .2 }, label: '[1]', referenceKey: 'reference:1' } });
  fireEvent.click(marks[2]);
  // An author–year entry has no number to look up.
  expect(getPeekState().hover!.subject).toEqual({ kind: 'internal', sourcePage: 9, target: { pageNumber: 9, top: .6 }, label: undefined });
  cleanup();
  resetPeeksForTests();
  // With link previews off, a click goes straight to the paper.
  fireEvent.click((await show({ peek: false }))[0]);
  expect(getPeekState().hover).toBeNull();
  expect(actions.openRecent).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
});

it('opens with Enter and opens beside with Alt + Enter', async () => {
  const [mark] = await show();
  fireEvent.keyDown(mark, { key: 'Enter', altKey: true });
  expect(actions.openBeside).toHaveBeenCalledWith('a');
  fireEvent.keyDown(mark, { key: 'Enter' });
  fireEvent.keyDown(mark, { key: 'Enter', repeat: true });
  expect(actions.openRecent).toHaveBeenCalledTimes(1);
});

it('sits on its own line, turns with the page and never covers a neighbour', () => {
  const at = (tops: number[], rotation = 0) => placeDeskMarks(tops.map((top, i) => link(String(i), String(i), top)), rotation, 800)
    .map(({ top, height }) => ({ middle: top + height / 2, height }));
  const [one, two] = at([.2, .5]);
  expect(one).toEqual({ middle: expect.closeTo(.206 * 800), height: 32 });
  expect(two.middle).toBeCloseTo(.506 * 800);
  // Upside down, the first entry is the lowest.
  const [first, second] = at([.2, .5], 180);
  expect(first.middle).toBeCloseTo(.794 * 800);
  expect(first.middle).toBeGreaterThan(second.middle);
  for (const [tops, rotation] of [[[.2, .2, .21, .22], 0], [[.2, .3, .4], 90], [[.2, .3, .4], 270], [[.985, .99], 0], [[0, .001], 0]] as const) {
    const marks = at([...tops], rotation).sort((a, b) => a.middle - b.middle);
    marks.forEach((mark, i) => {
      expect(mark.height).toBeGreaterThanOrEqual(16);
      expect(mark.middle).toBeGreaterThanOrEqual(8);
      expect(mark.middle).toBeLessThanOrEqual(792);
      if (i) expect(mark.middle - marks[i - 1].middle).toBeGreaterThanOrEqual(15.999);
    });
  }
});

it('shows with the margin only, and gives notes and ticks their room', () => {
  const viewer = readFileSync('src/components/viewer/PdfViewer.tsx', 'utf8');
  // `mode` is "none" when the gutter is too narrow, and when margin notes are off.
  expect(viewer).toMatch(/deskReady && active && mode !== 'none' && <DeskRefMarks/);
  const css = readFileSync('src/components/viewer/deskRefMarks.css', 'utf8');
  expect(css).toMatch(/:has\(\.margin-item\) \.desk-ref-mark \{ left: 100%; width: 24px; padding-right: 8px; \}/);
});
