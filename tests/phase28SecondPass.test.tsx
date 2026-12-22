// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { StrictMode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAutoScroll, resetAutoScrollForTests, startAutoScroll } from '../src/components/viewer/autoScrollState';
import { PassChip } from '../src/components/viewer/pass/PassChip';
import PassLayer, { PassControls } from '../src/components/viewer/pass/PassLayer';
import { getPassPlan } from '../src/components/viewer/pass/passSession';
import { runCommand } from '../src/core/commands/catalogue';
import { annotationStorage, readerStorage } from '../src/core/storage/db';
import { registerPlaceholderPane } from '../src/store/placeholderPanes';
import { endPass, getPass, PASS_EMPTY_MS, startPass, usePassing } from '../src/store/passView';
import { DEFAULT_PREFERENCES, initialState, type OpenDocument } from '../src/store/readerState';
import { endSkim, getSkim, startSkim } from '../src/store/skimView';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { HistoryProvider, useHistoryActions } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { AnnotationRecord } from '../src/types';

vi.mock('../src/core/pdf/paragraphCache', async (original) => {
  const { layoutFor } = await import('./fixtures/paper28');
  return {
    ...await original<typeof import('../src/core/pdf/paragraphCache')>(),
    scanPageLayout: async (_doc: unknown, _instance: number, page: number) => page === 3 || page === 4 || page === 9 ? layoutFor(page) : undefined,
  };
});

const PAGE = { width: 612, height: 792 };
const VIEW = 1000;
const PAGES = 10;
const reader = () => document.querySelector<HTMLElement>('.reader-scroll')!;
const slot = (page: number) => reader().querySelector(`.pdf-page[data-page-number="${page}"]`)!.parentElement!;
const chip = () => document.querySelector<HTMLElement>('.pass-chip');
const count = () => document.querySelector('.pass-count')?.textContent;
const settle = () => new Promise((resolve) => setImmediate(resolve));
let sequence = 0;
let documentId = '';

/** In reading order: page 3's left column, its right column (higher on the page), page 4, page 9. */
const SEEDS: [string, number, number, number, Partial<AnnotationRecord>?][] = [
  ['left', 3, .1, .3], ['right', 3, .55, .2, { color: 'sky', comment: 'Check the table.\nThen the text.' }],
  ['four', 4, .1, .3], ['nine', 9, .1, .5, { color: 'rose' }],
];

async function setup(seeds = SEEDS) {
  documentId = `pass${++sequence}`;
  for (const [id, pageNumber, x, y, extra] of [...seeds].reverse()) await annotationStorage.save({
    id: `${documentId}-${id}`, documentId, pageNumber, kind: 'highlight', color: 'amber', rects: [{ x, y, width: .3, height: .015 }],
    quote: `The ${id} mark`, comment: '', createdAt: ++sequence, updatedAt: 1, ...extra,
  });
  let top = 0;
  const goToPage = vi.fn((page: number, _rect, _pulse, _instant, _window, _skip, y = 0) => {
    top = Math.max(0, (page - 1) * PAGE.height + y * PAGE.height - VIEW * .38);
  });
  const setPreferences = vi.fn();
  const store = { state: initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }), goToPage, setPreferences } as unknown as ReaderStoreValue;
  const doc: OpenDocument = {
    instance: 1, pdfDoc: {} as PDFDocumentProxy, rawBytes: new Uint8Array(), outline: [],
    docMeta: { id: documentId, name: 'Paper.pdf', size: 1, numPages: PAGES, lastOpenedAt: 1, lastPage: 1 },
    pages: Array.from({ length: PAGES }, () => ({ ...PAGE, rotation: 0 })),
  };
  let actions!: ReturnType<typeof useAnnotationActions>;
  let history!: ReturnType<typeof useHistoryActions>;
  function Pane() {
    actions = useAnnotationActions();
    history = useHistoryActions();
    const passing = usePassing('pane');
    return <>
      <main className="reader-scroll" data-window-id="pane" data-active-window="true" tabIndex={-1}>
        {doc.pages.map((_, i) => <div className="pdf-page-slot" key={i}>
          <div className="pdf-page" data-page-number={i + 1} />
          {passing && [3, 4].includes(i + 1) && <PassLayer pageNumber={i + 1} rotation={0} paneId="pane" />}
        </div>)}
        {passing && <PassControls opened={doc} rotation={0} paneId="pane" />}
      </main>
      <PassChip documentId={documentId} paneId="pane" />
    </>;
  }
  render(<StrictMode><ReaderContext.Provider value={store}><HistoryProvider><AnnotationProvider><Pane /></AnnotationProvider></HistoryProvider></ReaderContext.Provider></StrictMode>);
  const node = reader();
  Object.defineProperties(node, {
    scrollTop: { get: () => top, set: (value: number) => { top = value; }, configurable: true },
    clientHeight: { value: VIEW, configurable: true },
  });
  const run = (work: () => unknown) => act(async () => { await work(); await settle(); await settle(); });
  await run(async () => { history.setActiveDocument(documentId); await actions.openDocument(documentId); });
  return {
    actions, history, goToPage, setPreferences, run,
    start: () => run(() => startPass('pane', documentId)),
    press: (key: string, init: KeyboardEventInit = {}) => run(() => fireEvent.keyDown(window, { key, ...init })),
    scroll: (value: number) => { top = value; },
    at: () => getPass()?.stop?.slice(documentId.length + 1),
    record: (id: string) => actions.getSnapshot().annotations.find((note) => note.id === `${documentId}-${id}`)!,
  };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('lexipdf:hint:pass', 'done');
  resetAutoScrollForTests();
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.matches('.pdf-page-slot') ? PAGE.width : 0; });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.matches('.pdf-page-slot') ? PAGE.height : 0; });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.pdf-page')) return new DOMRect(0, (Number(this.dataset.pageNumber) - 1) * PAGE.height - this.closest('.reader-scroll')!.scrollTop, PAGE.width, PAGE.height);
    return new DOMRect(0, 0, PAGE.width, VIEW);
  });
});

afterEach(() => {
  act(() => { endPass(); endSkim(); });
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.querySelectorAll('body > [aria-live]').forEach((node) => node.remove());
});

describe('walking', () => {
  it('visits the marks across columns and pages, and back', async () => {
    const page = await setup();
    await page.start();
    expect(count()).toBe('Second pass · 0 of 4');
    const seen: unknown[] = [];
    for (const [key, init] of [[' '], ['PageDown'], [' '], [' '], [' '], [' ', { shiftKey: true }], ['PageUp']] as [string, KeyboardEventInit?][]) {
      await page.press(key, init);
      seen.push([page.at(), count()]);
    }
    expect(seen).toEqual([
      ['left', 'Second pass · 1 of 4'], ['right', 'Second pass · 2 of 4'], ['four', 'Second pass · 3 of 4'], ['nine', 'Second pass · 4 of 4'],
      // The last mark holds.
      ['nine', 'Second pass · 4 of 4'], ['four', 'Second pass · 3 of 4'], ['right', 'Second pass · 2 of 4'],
    ]);
    expect(page.goToPage.mock.calls.map(([number]) => number)).toEqual([3, 3, 4, 9, 4, 3]);
    // Steps on one page leave no trail in Back; jumps to another page do.
    expect(page.goToPage.mock.calls.map((call) => call[5])).toEqual([false, true, false, false, false, false]);
  });

  it('begins on a mark in full view, without moving the page', async () => {
    const page = await setup();
    page.scroll(2 * PAGE.height);
    await page.start();
    expect([page.at(), count()]).toEqual(['left', 'Second pass · 1 of 4']);
    expect(page.goToPage).not.toHaveBeenCalled();
  });

  it('takes quick presses in turn', async () => {
    const page = await setup();
    await page.start();
    await page.run(() => { for (let i = 0; i < 3; i++) fireEvent.keyDown(window, { key: ' ' }); });
    await waitFor(() => expect(page.at()).toBe('four'));
  });

  it('starts from the reading line after scrolling away, and from the first mark after the last', async () => {
    const page = await setup();
    await page.start();
    await page.press(' ');
    let clock = performance.now();
    // Every step has long settled by the next.
    vi.spyOn(performance, 'now').mockImplementation(() => clock += 5000);
    page.scroll(5 * PAGE.height);
    await page.press(' ');
    expect(page.at()).toBe('nine');
    page.scroll(9.5 * PAGE.height);
    await page.press(' ');
    expect(page.at()).toBe('left');
  });

  it('goes on from its place when the current mark is deleted, and takes it back on undo', async () => {
    const page = await setup();
    await page.start();
    await page.press(' ');
    await page.press(' ');
    await page.run(() => page.actions.remove(page.record('right')));
    expect(count()).toBe('Second pass · 1 of 3');
    await page.run(() => page.history.undo());
    expect(getPassPlan()?.stops).toHaveLength(4);
    await page.run(() => page.history.redo());
    await page.press(' ');
    expect(page.at()).toBe('four');
  });

  it('ends with a notice when the last mark is deleted', async () => {
    const page = await setup(SEEDS.slice(0, 1));
    await page.start();
    await page.run(() => page.actions.remove(page.record('left')));
    expect(getPass()).toBeNull();
    expect(chip()).toHaveTextContent('No highlights yet');
  });

  it('takes the keys from the button that started it, and back from the colour menu', async () => {
    const page = await setup();
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    await page.start();
    expect(reader()).toHaveFocus();
    button.remove();
    const trigger = within(chip()!).getByRole('button', { name: /^Show colours/ });
    trigger.focus();
    fireEvent.click(trigger);
    screen.getByRole('button', { name: 'Sky' }).focus();
    expect(reader()).not.toHaveFocus();
    await page.run(() => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }));
    expect(getPass()).not.toBeNull();
    expect(reader()).toHaveFocus();
  });

  it('leaves keys alone in text fields and on controls', async () => {
    const page = await setup();
    await page.start();
    const field = document.body.appendChild(document.createElement('textarea'));
    field.focus();
    expect(fireEvent.keyDown(field, { key: ' ' })).toBe(true);
    await page.run(() => fireEvent.keyDown(field, { key: 'Escape' }));
    expect(getPass()).not.toBeNull();
    field.remove();
    const button = within(chip()!).getByRole('button', { name: 'Read (Esc)' });
    button.focus();
    expect(fireEvent.keyDown(button, { key: ' ' })).toBe(true);
    await page.run(() => fireEvent.keyDown(button, { key: 'Escape' }));
    expect(getPass()).toBeNull();
  });
});

describe('leaving', () => {
  it('opens the note on Enter; Esc closes it first, then leaves', async () => {
    const page = await setup();
    await page.start();
    await page.press(' ');
    await page.press(' ');
    await page.press('Enter');
    expect(page.actions.getSnapshot().activePopover?.id).toBe(`${documentId}-right`);
    await page.press('Escape');
    expect(getPass()).not.toBeNull();
    // The next step closes the card.
    await page.press(' ');
    expect(page.actions.getSnapshot().activePopover).toBeUndefined();
    const moves = page.goToPage.mock.calls.length;
    await page.press('Escape');
    expect(getPass()).toBeNull();
    expect(page.goToPage).toHaveBeenCalledTimes(moves);
    await waitFor(() => expect(document.querySelector('body > [aria-live]')).toHaveTextContent('Second pass off'));
  });

  it('leaves on a click on a lit mark, and nowhere else', async () => {
    const page = await setup();
    page.scroll(2 * PAGE.height);
    await page.start();
    const target = slot(3).querySelector('.pdf-page')!;
    await page.run(() => fireEvent.click(target, { clientX: 400, clientY: 600 }));
    expect(getPass()).not.toBeNull();
    await page.run(() => fireEvent.click(target, { clientX: .2 * PAGE.width, clientY: .305 * PAGE.height }));
    expect(getPass()).toBeNull();
  });

  it('never runs with skim, pauses auto-scroll, and never writes a preference', async () => {
    const written = vi.spyOn(readerStorage, 'writePreferences');
    const page = await setup();
    startAutoScroll();
    act(() => startSkim('pane'));
    await page.start();
    expect([getSkim(), getPass()?.paneId]).toEqual([null, 'pane']);
    expect(getAutoScroll().playing).toBe(false);
    act(() => startSkim('pane'));
    expect([getSkim()?.paneId, getPass()]).toEqual(['pane', null]);
    await page.start();
    await page.press(' ');
    await page.press('Escape');
    expect(page.setPreferences).not.toHaveBeenCalled();
    expect(written).not.toHaveBeenCalled();
    // The lamp and the ruler step aside by a condition, not by a setting.
    const viewer = readFileSync('src/components/viewer/PdfViewer.tsx', 'utf8');
    expect(viewer).toContain("focusLayers && lampMode !== 'off' && !skimming && !passing}");
    expect(viewer).toContain("withLamp={lampMode !== 'off' && !skimming && !passing}");
  });
});

describe('the shade', () => {
  it('opens at the marks and rings the current one in its colour', async () => {
    const page = await setup();
    page.scroll(2 * PAGE.height);
    await page.start();
    const holes = [...slot(3).querySelectorAll('.skim-layer mask g[filter] > rect')];
    expect(holes).toHaveLength(2);
    expect(holes[0]).toHaveAttribute('x', (.1 * PAGE.width - 2).toFixed(1));
    expect(holes[0]).toHaveAttribute('height', (.015 * PAGE.height + 4).toFixed(1));
    expect(slot(3).querySelector('.pass-current-ring')).toHaveAttribute('data-color', 'amber');
    await page.press(' ');
    expect(slot(3).querySelector('.pass-current-ring')).toHaveAttribute('data-color', 'sky');
    await page.press(' ');
    expect(slot(3).querySelector('.pass-current-ring')).toBeNull();
    expect(slot(4).querySelector('.pass-current-ring')).not.toBeNull();
    // Outside the page, so its canvas has nothing to redraw.
    expect(document.querySelector('.pdf-page .skim-layer')).toBeNull();
  });

  it('keeps sticky notes lit whatever the filter, and markers of the marks it shows', async () => {
    const page = await setup([...SEEDS, ['sticky', 3, .7, .6, { kind: 'note', color: 'mint', comment: 'Sticky' }]]);
    await page.start();
    const kinds = () => [...slot(3).querySelectorAll('.pass-marker-opening')].map((node) => node.getAttribute('data-kind')).sort();
    expect(kinds()).toEqual(['highlight', 'note']);
    // The sticky is its marker: the spot it is pinned to stays shaded.
    expect(slot(3).querySelectorAll('.skim-layer mask g[filter] > rect')).toHaveLength(2);
    fireEvent.click(within(chip()!).getByRole('button', { name: /^Show colours/ }));
    await page.run(() => fireEvent.click(screen.getByRole('button', { name: 'Amber' })));
    expect(kinds()).toEqual(['note']);
    // margin.css hides the other markers while notes stand in the margin; pass.css closes their openings with it.
    const hidden = '.page-row:is([data-marginalia="notes"], [data-marginalia="ticks"])';
    expect(readFileSync('src/components/viewer/marginNotes/margin.css', 'utf8')).toContain(`${hidden} .annotation-marker:not([data-kind="note"])`);
    expect(readFileSync('src/components/viewer/pass/pass.css', 'utf8')).toContain(`${hidden} .pass-marker-opening:not([data-kind="note"])`);
  });
});

describe('the chip', () => {
  it('shows the first line of the comment, and reads out each mark', async () => {
    const page = await setup();
    await page.start();
    await page.press(' ');
    expect(document.querySelector('.pass-note')).toBeNull();
    await page.press(' ');
    expect(document.querySelector('.pass-note')).toHaveTextContent(/^Check the table\.$/);
    expect(within(chip()!).getByRole('status')).toHaveTextContent('Mark 2 of 4, page 3: The right mark');
  });

  it('filters by colour: one alone, more together, none is all', async () => {
    const page = await setup();
    await page.start();
    const trigger = () => within(chip()!).getByRole('button', { name: /^Show colours/ });
    fireEvent.click(trigger());
    const pick = (name: string) => page.run(() => fireEvent.click(screen.getByRole('button', { name })));
    await pick('Sky');
    expect([count(), trigger().textContent]).toEqual(['Second pass · 0 of 1', 'Sky']);
    await pick('Rose');
    expect([count(), trigger().textContent]).toEqual(['Second pass · 0 of 2', '2 colours']);
    await pick('Sky');
    await pick('Rose');
    expect([count(), trigger().textContent]).toEqual(['Second pass · 0 of 4', 'All colours']);
    await pick('Mint');
    expect(count()).toBe('No highlights in these colours');
    expect(getPass()).not.toBeNull();
  });

  it('finds its place among the marks a filter leaves', async () => {
    const page = await setup([...SEEDS, ['last', 9, .1, .8]]);
    await page.start();
    for (let i = 0; i < 4; i++) await page.press(' ');
    expect(page.at()).toBe('nine');
    const pick = async (name: string) => {
      const trigger = within(chip()!).getByRole('button', { name: /^Show colours/ });
      if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
      await page.run(() => fireEvent.click(screen.getByRole('button', { name })));
    };
    // Rose goes: the amber mark in view on the same page is next, not one the old numbering points at.
    await pick('Amber');
    expect([page.at(), count()]).toEqual(['last', 'Second pass · 3 of 3']);
    // Nothing sky from here on: one mark behind, and Shift + Space goes back to it.
    await pick('Sky');
    await pick('Amber');
    expect([page.at(), count()]).toEqual([undefined, 'Second pass · 1 of 1']);
  });

  it('explains Space once', async () => {
    localStorage.removeItem('lexipdf:hint:pass');
    const page = await setup();
    const toast = vi.spyOn(page.history, 'showToast');
    await page.start();
    expect(toast).toHaveBeenCalledWith({ key: 'pass.hint' });
    toast.mockClear();
    await page.press('Escape');
    await page.start();
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('the commands', () => {
  const doc = {};
  let release: () => void;
  const toast = vi.fn();
  const ctx = () => ({ documentId, paneId: 'pane', locale: 'en' as const });
  beforeEach(() => {
    toast.mockClear();
    release = registerPlaceholderPane(() => ({
      documentId, count: PAGES, read: () => undefined, height: () => 0, jump() {}, back() {},
      source: { doc, docInstance: 1 } as never, history: { showToast: toast } as never,
    }));
  });
  afterEach(() => release());

  it('starts, toggles, and starts with colours', async () => {
    const page = await setup();
    const start = (args?: unknown) => page.run(() => runCommand('start_second_pass', args, ctx()));
    await start({ toggle: true });
    expect(getPass()).toMatchObject({ paneId: 'pane', documentId });
    await start({ toggle: true });
    expect(getPass()).toBeNull();
    await start({ colors: ['sky', 'nonsense'] });
    expect(count()).toBe('Second pass · 0 of 1');
    // Pressed twice before the marks are read: off again.
    act(() => endPass());
    await page.run(() => Promise.all([runCommand('start_second_pass', { toggle: true }, ctx()), runCommand('start_second_pass', { toggle: true }, ctx())]));
    expect(getPass()).toBeNull();
  });

  it('says so for two seconds without marks, and draws it once per open document', async () => {
    const page = await setup([]);
    const start = () => page.run(() => runCommand('start_second_pass', { toggle: true }, ctx()));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await start();
    expect(getPass()).toBeNull();
    expect(chip()).toHaveTextContent('No highlights yet');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ key: 'aids.preview.secondPass', art: expect.objectContaining({ name: 'empty-second-pass' }) }));
    act(() => { vi.advanceTimersByTime(PASS_EMPTY_MS); });
    expect(chip()).toBeNull();
    await start();
    expect(chip()).not.toBeNull();
    expect(toast).toHaveBeenCalledOnce();
  });

  it('plans the marks for other callers', async () => {
    const page = await setup();
    const stops = await runCommand('plan_annotation_pass', { colors: ['amber'] }, ctx()) as { id: string; order: number }[];
    expect(stops.map(({ id, order }) => [id.slice(documentId.length + 1), order])).toEqual([['left', 0], ['four', 1]]);
    expect(page.at()).toBeUndefined();
  });
});
