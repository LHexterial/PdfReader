// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installTooltips } from '../src/components/layout/tooltipHost';
import { AnnotationLayer } from '../src/components/viewer/AnnotationLayer';
import { annotationStorage } from '../src/core/storage/db';
import { endPass, startPass } from '../src/store/passView';
import { DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { AnnotationRecord } from '../src/types';

const reader = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }) } as unknown as ReaderStoreValue;

let sequence = 0;
let dispose: (() => void) | undefined;
const settle = () => new Promise((resolve) => setImmediate(resolve));
const tip = () => screen.queryByRole('tooltip');
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); await vi.dynamicImportSettled(); });

async function setup(comment = 'First line\nSecond line\nThird\nFourth') {
  const documentId = `preview${++sequence}`;
  const mark = (id: string, y: number, text: string): AnnotationRecord => ({
    id: `${documentId}-${id}`, documentId, pageNumber: 1, kind: 'highlight', color: 'amber',
    rects: [{ x: .1, y, width: .5, height: .02 }], comment: text, quote: id, createdAt: ++sequence, updatedAt: 1,
  });
  await annotationStorage.save(mark('noted', .1, comment));
  await annotationStorage.save(mark('plain', .5, ''));
  let actions!: ReturnType<typeof useAnnotationActions>;
  function Page() {
    actions = useAnnotationActions();
    return <div className="app-shell"><div className="reader-scroll" tabIndex={-1}>
      <div className="pdf-page"><AnnotationLayer documentId={documentId} pageNumber={1} rotation={0} /></div>
    </div><button>Elsewhere</button></div>;
  }
  const { container } = render(<ReaderContext.Provider value={reader}><AnnotationProvider><Page /></AnnotationProvider></ReaderContext.Provider>);
  dispose = installTooltips(container.querySelector<HTMLElement>('.app-shell')!);
  await act(async () => { await actions.openDocument(documentId); await settle(); });
  const page = container.querySelector<HTMLElement>('.pdf-page')!;
  const measure = vi.spyOn(page, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 1000));
  const move = (x: number, y: number, extra = {}) => fireEvent.pointerMove(page, { clientX: x, clientY: y, pointerType: 'mouse', ...extra });
  return { page, actions, move, measure, noted: `${documentId}-noted` };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] }); });
afterEach(() => {
  endPass();
  cleanup();
  dispose?.();
  window.getSelection()?.removeAllRanges();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('shows the first two lines after 500 ms, once per mark, and hides on the way out', async () => {
  // Four wrapped lines of 20px in a box clamped to two.
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(40);
  const style = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const computed = style(el, pseudo);
    return el.className === 'tip-note' ? { lineHeight: '20px' } as CSSStyleDeclaration : computed;
  });
  const { move } = await setup();
  move(200, 105);
  await advance(400);
  expect(tip()).toBeNull();
  move(300, 108);
  await advance(150);
  expect(tip()).toHaveTextContent('Open note');
  expect(tip()!.querySelector('.tip-note')!.textContent).toBe('First line\nSecond line\nThird\nFourth');
  expect(tip()).toHaveTextContent('2 more lines');
  expect(tip()!.querySelector('kbd')).toHaveTextContent('Enter');
  move(300, 300);
  await advance(20);
  expect(tip()).toBeNull();
  move(200, 505);
  await advance(700);
  expect(tip()).toBeNull();
});

it('tests once per frame, and not at all on a page without comments', async () => {
  const { move, measure } = await setup();
  for (let x = 0; x < 30; x++) move(200 + x, 300);
  expect(measure).not.toHaveBeenCalled();
  await advance(17);
  expect(measure).toHaveBeenCalledOnce();
  cleanup();
  const bare = await setup('');
  bare.move(200, 105);
  await advance(17);
  expect(bare.measure).not.toHaveBeenCalled();
});

it('stays away while selecting, dragging, touching or in second pass', async () => {
  const { move, page } = await setup();
  const none = async () => { await advance(700); expect(tip()).toBeNull(); move(200, 900); await advance(700); };
  move(200, 105, { buttons: 1 });
  await none();
  move(200, 105, { pointerType: 'touch' });
  await none();
  page.append('words');
  window.getSelection()!.selectAllChildren(page);
  move(200, 105);
  await none();
  window.getSelection()!.removeAllRanges();
  act(() => startPass('pane', 'doc'));
  move(200, 105);
  await none();
  act(() => endPass());
  move(200, 105);
  await advance(700);
  expect(tip()).not.toBeNull();
});

it('opens the note with Enter only while the preview shows and no control has the focus', async () => {
  const { move, actions, noted } = await setup();
  const enter = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' });
  move(200, 105);
  await advance(100);
  enter();
  expect(actions.getSnapshot().activePopover).toBeUndefined();
  await advance(500);
  act(() => screen.getByText('Elsewhere').focus());
  enter();
  expect(actions.getSnapshot().activePopover).toBeUndefined();
  act(() => screen.getByText('Elsewhere').blur());
  act(() => { enter(); });
  expect(actions.getSnapshot().activePopover).toMatchObject({ id: noted, focusComment: true });
  expect(tip()).toBeNull();
});
