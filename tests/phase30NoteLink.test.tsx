// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CardLink } from '../src/components/annotations/CardLink';
import { AnnotationLayer } from '../src/components/viewer/AnnotationLayer';
import { MarginMap } from '../src/components/viewer/MarginMap';
import { annotationStorage } from '../src/core/storage/db';
import { getNoteLink, NOTE_LINK_DELAY_MS, pointAtNote } from '../src/store/noteLink';
import { endPass, startPass } from '../src/store/passView';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions, useAnnotationStore } from '../src/store/useAnnotationStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { AnnotationKind, AnnotationRecord } from '../src/types';

const reader = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }) } as unknown as ReaderStoreValue;
const settle = () => new Promise((resolve) => setImmediate(resolve));
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const FRAME = 17;
let sequence = 0;

/** Notes beside a page of 1000 × 1000 with marks at y = 100 and 500, and a third note on page 9. */
async function setup({ notesOpen = true, kind = 'highlight' as AnnotationKind } = {}) {
  const documentId = `link${++sequence}`;
  const note = (id: string, y: number, pageNumber = 1): AnnotationRecord => ({
    id, documentId, pageNumber, kind, color: 'amber', rects: [{ x: .1, y, width: .5, height: .02 }], comment: '', quote: id,
    createdAt: ++sequence, updatedAt: 1,
  });
  for (const record of [note('one', .1), note('two', .5), note('far', .5, 9), note('near', .51, 9)]) await annotationStorage.save(record);
  let actions!: ReturnType<typeof useAnnotationActions>;
  let records: AnnotationRecord[] = [];
  const opened = { docMeta: { id: documentId }, instance: 1, outline: [], pages: Array.from({ length: 10 }, () => ({ rotation: 0 })) } as unknown as OpenDocument;
  const offsets = { tops: Array.from({ length: 10 }, (_, i) => i * 1000), heights: Array(10).fill(1000), total: 10_000 };
  function View({ open }: { open: boolean }) {
    actions = useAnnotationActions();
    const { annotations } = useAnnotationStore();
    records = annotations;
    const list = useRef<HTMLUListElement>(null);
    const root = useRef<HTMLDivElement>(null);
    return <>
      <div className="reader-scroll" ref={root}>
        <div className="pdf-page"><AnnotationLayer documentId={documentId} pageNumber={1} rotation={0} /></div>
      </div>
      <MarginMap opened={opened} offsets={offsets} railHeight={500} topInset={0} root={root} matches={[]} rotation={0} touch={false}
        paneScrollKey="pane" onNavigate={() => {}} />
      {open && <ul ref={list}>
        {annotations.map(({ id }) => <li key={id} className="note-card" data-row={`note:${id}`}><button>{id}</button></li>)}
        <CardLink root={list} />
      </ul>}
    </>;
  }
  const tree = (open: boolean) => <ReaderContext.Provider value={reader}><AnnotationProvider><View open={open} /></AnnotationProvider></ReaderContext.Provider>;
  const { container, rerender } = render(tree(notesOpen));
  await act(async () => { await actions.openDocument(documentId); await settle(); });
  const page = container.querySelector<HTMLElement>('.pdf-page')!;
  Object.defineProperty(container.querySelector('.reader-scroll')!, 'clientHeight', { value: 1000 });
  const measure = vi.spyOn(page, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 1000));
  const card = (id: string) => container.querySelector<HTMLElement>(`[data-row="note:${id}"]`)!;
  return {
    container, page, actions, measure, card, records: () => records,
    show: (open: boolean) => rerender(tree(open)),
    lit: () => [...container.querySelectorAll<HTMLElement>('.annotation-mark[data-linked]')].map((node) => node.dataset.annotationId),
    tick: () => container.querySelector<HTMLElement>('.margin-linked'),
    over: (id: string, extra = {}) => fireEvent.pointerOver(card(id), { pointerType: 'mouse', ...extra }),
    move: (y: number, extra = {}) => fireEvent.pointerMove(page, { clientX: 200, clientY: y, pointerType: 'mouse', ...extra }),
  };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] }); });
afterEach(() => {
  endPass();
  cleanup();
  for (const from of ['panel', 'page', 'margin'] as const) pointAtNote(from);
  window.getSelection()?.removeAllRanges();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('lights the passage of the card pointed at, after a moment, and lets go at once', async () => {
  const { over, lit, card, container } = await setup();
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  over('one');
  await advance(NOTE_LINK_DELAY_MS - 1);
  expect(lit()).toEqual([]);
  await advance(1);
  expect(lit()).toEqual(['one']);
  expect(card('one').dataset.linked).toBeUndefined(); // The pointer is on it already.
  over('two');
  expect(lit()).toEqual([]);
  await advance(NOTE_LINK_DELAY_MS);
  expect(lit()).toEqual(['two']);
  fireEvent.pointerLeave(container.querySelector('ul')!);
  expect(lit()).toEqual([]);
  expect(scrolled).not.toHaveBeenCalled();
});

it('lights nothing while the pointer only crosses', async () => {
  const { over, move, lit, card } = await setup();
  for (const id of ['one', 'two', 'far', 'two', 'one']) { over(id); await advance(NOTE_LINK_DELAY_MS / 2); expect(lit()).toEqual([]); }
  over('one', { buttons: 1 });
  for (const y of [105, 300, 505, 300]) { move(y); await advance(FRAME * 2); expect(card('one').dataset.linked ?? card('two').dataset.linked).toBeUndefined(); }
});

it('lights the card of the passage pointed at, once a frame, and only while Notes shows', async () => {
  const { move, page, card, show, measure } = await setup();
  for (let x = 0; x < 20; x++) move(105);
  await advance(FRAME);
  expect(measure).toHaveBeenCalledOnce();
  await advance(NOTE_LINK_DELAY_MS);
  expect(card('one').dataset.linked).toBe('true');
  fireEvent.pointerLeave(page);
  expect(card('one').dataset.linked).toBeUndefined();

  show(false);
  measure.mockClear();
  move(105);
  await advance(200);
  expect(measure).not.toHaveBeenCalled();
  expect(getNoteLink()).toBeUndefined();
});

it('follows the keyboard, and falls back to it when the pointer leaves', async () => {
  const { card, lit, over, container } = await setup();
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) { return selector === ':focus-visible' || matches.call(this, selector); });
  act(() => card('two').querySelector('button')!.focus());
  await advance(NOTE_LINK_DELAY_MS);
  expect(lit()).toEqual(['two']);
  over('one');
  await advance(NOTE_LINK_DELAY_MS);
  expect(lit()).toEqual(['one']);
  fireEvent.pointerLeave(container.querySelector('ul')!);
  await advance(NOTE_LINK_DELAY_MS);
  expect(lit()).toEqual(['two']);
  act(() => card('two').querySelector('button')!.blur());
  expect(lit()).toEqual([]);
});

it('shows where a passage out of view is, and leaves the page where it was', async () => {
  const { over, tick, container } = await setup();
  over('one');
  await advance(NOTE_LINK_DELAY_MS);
  expect(tick()).toBeNull();
  over('far');
  await advance(NOTE_LINK_DELAY_MS);
  // Page 9 of 10, 51% down: the same height as the note's own mark.
  expect(tick()).toHaveStyle({ transform: 'translateY(425.5px)' });
  expect(container.querySelector('.reader-scroll')!.scrollTop).toBe(0);
  // Right under it, in the same mark on the map: still its own height.
  over('near');
  await advance(NOTE_LINK_DELAY_MS);
  expect(tick()).toHaveStyle({ transform: 'translateY(426.0px)' });
});

it('stays dark while pressing, touching, selecting, with a tool, and in the second pass', async () => {
  const { over, move, page, actions } = await setup();
  const nothing = async () => {
    over('one', { pointerType: 'mouse' }); await advance(200); expect(getNoteLink()).toBeUndefined();
    move(105); await advance(200); expect(getNoteLink()).toBeUndefined();
  };
  for (const extra of [{ buttons: 1 }, { pointerType: 'touch' }]) {
    over('one', extra); await advance(200); expect(getNoteLink()).toBeUndefined();
    move(105, extra); await advance(200); expect(getNoteLink()).toBeUndefined();
  }
  page.append('words');
  window.getSelection()!.selectAllChildren(page);
  await nothing();
  window.getSelection()!.removeAllRanges();
  act(() => actions.setTool('note'));
  await nothing();
  act(() => actions.setTool('select'));
  act(() => startPass('pane', 'doc'));
  await nothing();
});

it('lets a sticky note\'s marker light its card', async () => {
  const { container, card } = await setup({ kind: 'note' });
  const marker = container.querySelector<HTMLElement>('.annotation-marker')!;
  fireEvent.pointerMove(marker, { clientX: 900, clientY: 900, pointerType: 'mouse' });
  await advance(FRAME + NOTE_LINK_DELAY_MS);
  expect(card('one').dataset.linked).toBe('true');
  expect(marker).toHaveAttribute('data-linked');
});

it('goes dark with a deleted note, and stays dark after Undo', async () => {
  const { container, card, lit, over, actions, records } = await setup();
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) { return selector === ':focus-visible' || matches.call(this, selector); });
  act(() => card('two').querySelector('button')!.focus());
  await advance(NOTE_LINK_DELAY_MS);
  expect(lit()).toEqual(['two']);
  const [two] = records().filter(({ id }) => id === 'two');
  await act(async () => { await actions.remove(two); await settle(); });
  expect(card('two')).toBeNull();
  expect(getNoteLink()).toBeUndefined();
  over('one');
  fireEvent.pointerLeave(container.querySelector('ul')!);
  await advance(200);
  expect(getNoteLink()).toBeUndefined();
  // The same under a pointer resting on the page or in the margin.
  for (const id of ['one', 'far']) {
    pointAtNote('page', id, 0);
    await act(async () => { await actions.remove(records().find((note) => note.id === id)!); await settle(); });
    expect(getNoteLink()).toBeUndefined();
  }
});

it('goes dark when a second pass starts under a resting pointer', async () => {
  const { over, lit } = await setup();
  over('one');
  await advance(NOTE_LINK_DELAY_MS);
  expect(lit()).toEqual(['one']);
  act(() => startPass('pane', 'doc'));
  expect(lit()).toEqual([]);
});

it('never lets one place put out what another lit', () => {
  pointAtNote('panel', 'a', 0);
  pointAtNote('page');
  pointAtNote('margin');
  expect(getNoteLink()).toEqual({ id: 'a', from: 'panel' });
  pointAtNote('panel');
  expect(getNoteLink()).toBeUndefined();
});
