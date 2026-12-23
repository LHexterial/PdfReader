// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HANDOFF_WAIT_MS, prepareHandoff } from '../src/components/library/deskTransition';
import { closeLibrary, openLibrary } from '../src/store/libraryView';
import { abortActiveViewTransition, setMotionPreference } from '../src/utils/motion';

vi.mock('../src/components/library/LibraryView', () => ({ default: () => null }));

const html = document.documentElement;
const names = () => Object.fromEntries([...document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]')]
  .map(node => [node.style.getPropertyValue('view-transition-name').replace('lexipdf-doc-', ''), node.className]));
const box = (node: Element, top: number, height = 100, left = 100, width = 100) => {
  node.getBoundingClientRect = () => new DOMRect(left, top, width, height);
};
function add(parent: Element, markup: string, top = 100, height = 100) {
  parent.insertAdjacentHTML('beforeend', markup);
  const node = parent.lastElementChild as HTMLElement;
  for (const each of [node, ...node.querySelectorAll('*')]) box(each, top, height);
  return node;
}

let root: HTMLElement;
let finish: () => void;
const skip = vi.fn(() => finish());
/** What was named before and after each update. */
let pictures: Record<string, string>[] = [];
let start: ReturnType<typeof vi.fn>;

const spine = (top?: number) => add(root.querySelector('.welcome-scroll')!,
  '<div class="shelf"><div class="shelf-row"><div class="spine" id="lib-doc"></div></div></div>', top).querySelector<HTMLElement>('.spine')!;
const card = (top?: number) => add(root.querySelector('.welcome-scroll')!, `<div class="library-card" id="lib-doc">
  <span class="recent-thumb" data-document-id="doc"></span><strong class="library-card-title">Doc</strong></div>`, top);
function desk() {
  root.innerHTML = '';
  add(root, '<main class="welcome-scroll"></main>', 0, 700);
}
function reader(top = 100, height = 500) {
  root.innerHTML = '';
  add(root, '<header class="top-bar"><h1 class="document-title">Doc</h1></header>', 0, 40);
  const scroller = add(root, '<div class="window-pane"><div class="reader-scroll"></div></div>', 50, 650).querySelector('.reader-scroll')!;
  box(scroller, 50, 650, 0, 800);
  add(scroller, '<div class="pdf-page" data-page-number="3"></div>', top, height);
  add(root, '<div class="annotation-pill"></div>', 640, 40);
}

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  root = document.getElementById('root')!;
  pictures = [];
  skip.mockClear();
  start = vi.fn((update: () => Promise<void> | void) => {
    const finished = new Promise<void>(resolve => { finish = resolve; });
    pictures.push(names());
    void Promise.resolve(update()).then(() => pictures.push(names()));
    return { finished, ready: Promise.resolve(), skipTransition: skip };
  });
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  html.dataset.delights = 'on';
  desk();
});
afterEach(() => {
  abortActiveViewTransition();
  setMotionPreference('system');
  Reflect.deleteProperty(document, 'startViewTransition');
  closeLibrary();
  vi.useRealTimers();
});

function handoff(toDesk = false, controller = new AbortController()) {
  return { controller, ready: prepareHandoff({ documentId: 'doc', toDesk, root, signal: controller.signal,
    loadViewer: async () => undefined, currentPage: () => 3 }) };
}
const settled = () => vi.waitFor(() => expect(pictures).toHaveLength(2));
const clean = () => {
  expect(names()).toEqual({});
  expect(document.querySelector('[style*="clip-path"], [style*="content-visibility"], [data-pulling]')).toBeNull();
  expect(html.dataset.deskWay).toBeUndefined();
};

it('pulls the spine at once and hands it to the page without waiting', async () => {
  const book = spine();
  const { ready } = handoff();
  expect(book).toHaveAttribute('data-pulling');
  const activate = vi.fn(() => reader());
  const done = (await ready)(activate);
  // No timer stands between the document being ready and the switch.
  expect(activate).toHaveBeenCalledTimes(1);
  expect(html.dataset.deskWay).toBe('open');
  await settled();
  // A spine has no level title, so the top bar's stays where it is.
  expect(pictures).toEqual([{ hero: 'spine' }, { hero: 'pdf-page', tools: 'annotation-pill' }]);
  finish();
  await done;
  clean();
});

it('sends a card with its title, and pulls nothing', async () => {
  const item = card();
  const { ready } = handoff();
  expect(item.querySelector('[data-pulling]')).toBeNull();
  const done = (await ready)(() => reader());
  await settled();
  expect(pictures).toEqual([{ hero: 'recent-thumb', title: 'library-card-title' },
    { hero: 'pdf-page', title: 'document-title', tools: 'annotation-pill' }]);
  finish();
  await done;
  clean();
});

it('cuts off the part of the page under the bars', async () => {
  card();
  const done = (await handoff().ready)(() => reader(-200, 1000));
  await settled();
  const page = document.querySelector<HTMLElement>('.pdf-page')!;
  expect(page.style.clipPath).toBe('inset(250px 0px 100px)');
  finish();
  await done;
  clean();
});

it('lands the page on its spine, and settles the book when the morph ends', async () => {
  reader();
  openLibrary();
  const { ready } = handoff(true);
  let book!: HTMLElement;
  const done = (await ready)(() => {
    desk();
    add(root.querySelector('.welcome-scroll')!, '<div class="library-view"></div>', 0, 700);
    // The shelf reads its years first.
    setTimeout(() => { book = spine(); root.querySelector('.library-view')!.append(book.closest('.shelf')!); }, 30);
  });
  await settled();
  expect(pictures).toEqual([{ hero: 'pdf-page', title: 'document-title', tools: 'annotation-pill' }, { hero: 'spine' }]);
  // A row that was never painted would leave its book out of the picture.
  expect(book.closest<HTMLElement>('.shelf-row')!.style.getPropertyValue('content-visibility')).toBe('visible');
  expect(book).not.toHaveAttribute('data-landing');
  finish();
  await done;
  clean();
  expect(book).toHaveAttribute('data-landing');
  await vi.waitFor(() => expect(book).not.toHaveAttribute('data-landing'));
});

it.each([
  ['below the window', () => { spine(900); }],
  ['absent', () => undefined],
  ['still settling on the first visit', () => { spine().closest('.shelf')!.setAttribute('data-settle', ''); }],
])('fades the page when its book is %s', async (_, build) => {
  reader();
  const done = (await handoff(true).ready)(() => { desk(); build(); });
  await settled();
  expect(pictures[1]).toEqual({});
  finish();
  await done;
  clean();
  expect(document.querySelector('[data-landing]')).toBeNull();
});

it('gives up on a shelf that is not there in time', async () => {
  reader();
  openLibrary();
  const commit = await handoff(true).ready;
  const from = performance.now();
  const done = commit(desk);
  await settled();
  expect(performance.now() - from).toBeLessThan(HANDOFF_WAIT_MS + 60);
  finish();
  await done;
  clean();
});

it.each([
  ['the browser has no view transitions', () => { Reflect.deleteProperty(document, 'startViewTransition'); }],
  ['motion is reduced', () => setMotionPreference('reduced')],
  ['the card is out of sight', () => { desk(); card(900); }],
])('switches at once when %s', async (_, change) => {
  card();
  const { ready } = handoff();
  const commit = await ready;
  change();
  const activate = vi.fn();
  await commit(activate);
  expect(activate).toHaveBeenCalledTimes(1);
  expect(start).not.toHaveBeenCalled();
  clean();
});

it('puts the book back when something else was opened, and never activates', async () => {
  const book = spine();
  const { controller, ready } = handoff();
  const commit = await ready;
  controller.abort();
  expect(book).not.toHaveAttribute('data-pulling');
  expect(book).toHaveAttribute('data-landing');
  const activate = vi.fn();
  await commit(activate);
  const opening = new AbortController();
  opening.abort();
  desk();
  card();
  await (await handoff().ready)(activate, opening.signal);
  expect(activate).not.toHaveBeenCalled();
  expect(start).not.toHaveBeenCalled();
});

it.each(['mousedown', 'wheel', 'touchstart', 'keydown'])('ends the morph on %s and lets it through', async type => {
  card();
  const done = (await handoff().ready)(() => reader());
  await settled();
  const heard = vi.fn();
  document.querySelector('.pdf-page')!.addEventListener(type, heard);
  const event = new Event(type, { bubbles: true, cancelable: true });
  document.querySelector('.pdf-page')!.dispatchEvent(event);
  expect(skip).toHaveBeenCalledTimes(1);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(event.defaultPrevented).toBe(false);
  await done;
  clean();
});

it('keeps the second half of a double-click away from the page, and only during the morph', async () => {
  card();
  const done = (await handoff().ready)(() => reader());
  await settled();
  const page = document.querySelector('.pdf-page')!;
  const heard = vi.fn();
  for (const type of ['mousedown', 'click', 'dblclick']) page.addEventListener(type, heard);
  const twice = () => { for (const type of ['mousedown', 'click', 'dblclick']) page.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 2 })); };
  twice();
  // Nor does the key that opened the document end its own morph while it is held.
  page.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
  expect(heard).not.toHaveBeenCalled();
  expect(skip).not.toHaveBeenCalled();
  finish();
  await done;
  twice();
  expect(heard).toHaveBeenCalledTimes(3);
});

it('still switches when the reader acts before the browser took its picture', async () => {
  card();
  let update!: () => void;
  start.mockImplementation((callback: () => void) => {
    update = callback;
    return { finished: new Promise<void>(resolve => { finish = resolve; }), ready: Promise.resolve(), skipTransition: skip };
  });
  const activate = vi.fn(() => reader());
  const done = (await handoff().ready)(activate);
  expect(activate).not.toHaveBeenCalled();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
  await done;
  expect(activate).toHaveBeenCalledTimes(1);
  update();
  expect(activate).toHaveBeenCalledTimes(1);
  clean();
});

it('lands without a settle when the return was interrupted', async () => {
  reader();
  const done = (await handoff(true).ready)(() => { desk(); spine(); });
  await settled();
  expect(pictures[1]).toEqual({ hero: 'spine' });
  window.dispatchEvent(new MouseEvent('mousedown', { detail: 1 }));
  await done;
  expect(document.querySelector('[data-landing]')).toBeNull();
  clean();
});

it('leaves the window to the page during the morph, and keeps its rules out of the entry CSS', () => {
  const css = readFileSync('src/components/library/deskTransition.css', 'utf8');
  expect(css).toMatch(/::view-transition \{ pointer-events: none; \}/);
  for (const file of ['src/styles/app.css', 'src/styles/ambience.css']) expect(readFileSync(file, 'utf8')).not.toContain('lexipdf-doc-title');
});
