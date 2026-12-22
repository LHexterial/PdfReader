// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnnotationLayer } from '../src/components/viewer/AnnotationLayer';
import { annotationStorage } from '../src/core/storage/db';
import { GHOST_ANNOTATION_MS, GHOST_RECTS_PER_PAGE } from '../src/store/annotationGhosts';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { AnnotationRecord } from '../src/types';

const reader = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }) } as unknown as ReaderStoreValue;

let sequence = 0;
const line = { x: .1, y: .1, width: .3, height: .02 };
const mark = (documentId: string, id: string, extra: Partial<AnnotationRecord> = {}): AnnotationRecord => ({
  id: `${documentId}-${id}`, documentId, pageNumber: 1, kind: 'highlight', color: 'amber', rects: [line, { ...line, y: .13 }],
  comment: '', quote: id, createdAt: ++sequence, updatedAt: 1, ...extra,
});
const settle = () => new Promise((resolve) => setImmediate(resolve));

async function setup(records: (documentId: string) => AnnotationRecord[]) {
  const documentId = `ink${++sequence}`;
  const saved = records(documentId);
  for (const record of saved) await annotationStorage.save(record);
  let actions!: ReturnType<typeof useAnnotationActions>;
  let history!: ReturnType<typeof useHistoryActions>;
  function Page() {
    actions = useAnnotationActions();
    history = useHistoryActions();
    return <div className="pdf-page"><AnnotationLayer documentId={documentId} pageNumber={1} rotation={0} /></div>;
  }
  const { container } = render(<ReaderContext.Provider value={reader}><HistoryProvider><AnnotationProvider>
    <Page />
  </AnnotationProvider></HistoryProvider></ReaderContext.Provider>);
  await act(async () => { history.setActiveDocument(documentId); await actions.openDocument(documentId); await settle(); });
  const run = (work: () => unknown) => act(async () => { await work(); await settle(); });
  return {
    documentId, container, actions, saved, run,
    undo: () => run(() => history.undo()),
    redo: () => run(() => history.redo()),
    record: (id: string) => actions.getSnapshot().annotations.find((item) => item.id === `${documentId}-${id}`)!,
    marks: (selector = '.annotation-mark') => [...container.querySelectorAll<HTMLElement>(selector)],
    expire: () => run(() => vi.advanceTimersByTime(GHOST_ANNOTATION_MS)),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  document.documentElement.dataset.delights = 'on';
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.delights;
});

describe('lifting off', () => {
  it('keeps the same element, in place, until the ghost ends', async () => {
    const page = await setup((id) => [mark(id, 'a'), mark(id, 'b'), mark(id, 'c')]);
    const before = page.marks();
    await page.run(() => page.actions.remove(page.record('b')));
    expect(page.marks()).toEqual(before);
    expect(page.marks('[data-leaving]')).toEqual(before.slice(2, 4));
    expect(before.slice(2, 4).map((node) => node.style.getPropertyValue('--stroke-index'))).toEqual(['0', '1']);
    expect(before[2]).not.toHaveAttribute('data-annotation-id');
    await page.expire();
    expect(page.marks()).toEqual([before[0], before[1], before[4], before[5]]);
  });

  it('turns round on an undo halfway, and inks in again on a later one', async () => {
    const page = await setup((id) => [mark(id, 'a'), mark(id, 'b')]);
    const [first] = page.marks();
    await page.run(() => page.actions.remove(page.record('a')));
    vi.advanceTimersByTime(120);
    await page.undo();
    expect(page.marks()).toHaveLength(4);
    expect(page.marks()[0]).toBe(first);
    expect(page.marks('[data-leaving], [data-fresh]')).toEqual([]);
    // The first ghost's timer must not touch a second delete.
    await page.redo();
    expect(page.marks('[data-leaving]')).toHaveLength(2);
    vi.advanceTimersByTime(GHOST_ANNOTATION_MS - 121);
    expect(page.marks('[data-leaving]')).toHaveLength(2);
    await page.expire();
    expect(page.marks()).toHaveLength(2);
    await page.undo();
    expect(page.marks('[data-fresh]')).toHaveLength(2);
  });

  it('lifts a mark that is undone while it is still being drawn', async () => {
    const page = await setup(() => []);
    await page.run(() => page.actions.create({ documentId: page.documentId, pageNumber: 1, kind: 'highlight', color: 'sky',
      rects: [line], comment: '', quote: 'new' }));
    const [node] = page.marks('[data-fresh]');
    await page.undo();
    expect(page.marks()).toEqual([node]);
    expect(node).toHaveAttribute('data-leaving');
    expect(node).not.toHaveAttribute('data-fresh');
  });

  it('takes a leaving marker out of reach, and draws an area’s frame for the way back', async () => {
    const page = await setup((id) => [mark(id, 'note', { kind: 'note', rects: [line], comment: 'Hi' }), mark(id, 'area', { kind: 'area', rects: [line] })]);
    await page.run(() => page.actions.remove(page.record('note')));
    await page.run(() => page.actions.remove(page.record('area')));
    const [marker] = page.marks('.annotation-marker');
    expect(marker).toHaveAttribute('data-leaving');
    expect(marker).toHaveAttribute('inert');
    expect(marker).toHaveAttribute('aria-hidden', 'true');
    expect(page.marks('.mark-area[data-leaving] .ink-area-frame')).toHaveLength(1);
  });

  it('fades a large batch as one group and drops a single mark over the cap', async () => {
    const rects = Array.from({ length: 90 }, (_, i) => ({ ...line, y: i / 100 }));
    const page = await setup((id) => ['a', 'b', 'c'].map((name) => mark(id, name, { rects })));
    await annotationStorage.removeMany(page.saved.map(({ id }) => id));
    await page.run(() => page.actions.reload());
    expect(page.marks('.ink-group')).toHaveLength(1);
    expect(page.marks('.ink-group .annotation-mark')).toHaveLength(270);
    expect(page.marks('[data-leaving]')).toEqual([]);
    await page.expire();
    expect(page.marks()).toEqual([]);

    const single = await setup((id) => ['a', 'b', 'c'].map((name) => mark(id, name, { rects })));
    for (const name of ['a', 'b', 'c']) await single.run(() => single.actions.remove(single.record(name)));
    expect(single.marks('[data-leaving]')).toHaveLength(180);
    expect(180).toBeLessThanOrEqual(GHOST_RECTS_PER_PAGE);
    expect(single.marks('.ink-group')).toEqual([]);
  });
});

describe('recolour', () => {
  it('keeps one element per colour through quick changes, and none twice', async () => {
    const page = await setup((id) => [mark(id, 'a', { rects: [line] })]);
    const [amber] = page.marks();
    const recolour = (color: AnnotationRecord['color']) => page.run(() => page.actions.update(page.record('a'), { color }));
    const colors = () => page.marks().map((node) => `${node.dataset.color}${node.dataset.previous ? '-' : ''}${node.dataset.recoloured ? '+' : ''}`);
    await recolour('sky');
    expect(colors()).toEqual(['amber-', 'sky+']);
    expect(page.marks()[0]).toBe(amber);
    const sky = page.marks()[1];
    vi.advanceTimersByTime(80);
    await recolour('rose');
    expect(colors()).toEqual(['amber-', 'sky-', 'rose+']);
    vi.advanceTimersByTime(80);
    // Back to the first colour: its element comes back up from where it was.
    await recolour('amber');
    expect(colors()).toEqual(['amber+', 'sky-', 'rose-']);
    expect(page.marks()[0]).toBe(amber);
    expect(page.marks()[1]).toBe(sky);
    await page.expire();
    expect(page.marks()).toEqual([amber]);
    expect(amber).not.toHaveAttribute('data-recoloured');
    await page.undo();
    expect(colors()).toEqual(['amber-', 'rose+']);
  });

  it('drops the old colours of a mark deleted meanwhile', async () => {
    const page = await setup((id) => [mark(id, 'a', { rects: [line] })]);
    await page.run(() => page.actions.update(page.record('a'), { color: 'sky' }));
    await page.run(() => page.actions.remove(page.record('a')));
    expect(page.marks().map((node) => [node.dataset.color, node.dataset.leaving])).toEqual([['sky', 'true']]);
  });
});

describe('without motion', () => {
  it.each([['Small touches off', () => { document.documentElement.dataset.delights = 'off'; }], ['reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
  }]])('%s keeps no ghosts, and removes at once', async (_name, prepare) => {
    prepare();
    const page = await setup((id) => [mark(id, 'a', { rects: [line] }), mark(id, 'b', { rects: [line] })]);
    await page.run(() => page.actions.update(page.record('a'), { color: 'sky' }));
    expect(page.marks().map((node) => node.dataset.color)).toEqual(['sky', 'amber']);
    await page.run(() => page.actions.remove(page.record('a')));
    expect(page.marks()).toHaveLength(1);
    expect(page.actions.getSnapshot()).toMatchObject({ leavingAnnotations: [], recolouredAnnotations: [] });
    vi.unstubAllGlobals();
  });
});

it('turns the wipe with the page', () => {
  const css = readFileSync('src/components/viewer/ink.css', 'utf8');
  const lifted = (rotation: string) => new RegExp(`data-rotation="${rotation}"\\][^{]*\\{[^}]*--ink-lifted: ([^;]+);`).exec(css)?.[1];
  expect(['90', '180', '270'].map(lifted)).toEqual(['inset(100% 0 0 0)', 'inset(0 100% 0 0)', 'inset(0 0 100% 0)']);
  // A pseudo-element inside :is() matches nothing, silently.
  expect(css).not.toMatch(/:is\([^)]*::/);
});
