// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { setMotionPreference } from '../src/utils/motion';
import { sha256 } from '../src/utils/sha256';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 1,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main className="reader-scroll" data-active-window="true" aria-label="PDF pages">
    <div className="pdf-page" data-page-number={1} />
  </main>,
}));

async function cacheDocument(name: string) {
  const bytes = new TextEncoder().encode(name);
  const id = await sha256(bytes);
  await readerStorage.saveDocument({
    id, name, size: bytes.byteLength, numPages: 1, lastOpenedAt: Date.now(), lastPage: 1,
  }, bytes);
  return id;
}

interface Played { node: HTMLElement; frames: Keyframe[]; end: () => Promise<void> }
let played: Played[] = [];
/** The room the row has, and how far it's scrolled. Tabs are 100px wide. */
let room = 942;
let scroll = 0;
const of = (name: string) => played.find(({ node }) => node.matches('.document-tab') && node.textContent?.includes(name))?.frames;
const row = () => screen.getByRole('tablist', { name: 'Open documents' });
const names = () => within(row()).getAllByRole('tab').map((tab) => tab.getAttribute('aria-label'));
const leaving = () => [...document.querySelectorAll('.document-tab-leaving')];
const close = (name: string) => fireEvent.click(within(row()).getByRole('button', { name: `Close ${name}` }));

beforeEach(async () => {
  played = [];
  room = 942;
  scroll = 0;
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await preloadReaderWorkspace();
  setMotionPreference('full');
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: HTMLElement, frames: Keyframe[]) {
      let finish = () => {};
      const animation = { playState: 'running', pending: false, finished: new Promise<void>((done) => { finish = done; }), cancel() { animation.playState = 'idle'; } };
      played.push({ node: this, frames, end: async () => { animation.playState = 'finished'; finish(); await animation.finished; await Promise.resolve(); } });
      return animation;
    },
  });
  const index = (node: Element) => [...node.parentElement!.querySelectorAll(':scope > .document-tab')].indexOf(node);
  const isTab = (node: Element) => node.matches('.document-tabs-list > .document-tab');
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return isTab(this) ? 100 : 20; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(28);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) { return isTab(this) ? index(this) * 100 : 0; });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [left, width] = isTab(this) ? [index(this) * 100 - scroll, 100] : this.matches('.document-tabs-list') ? [0, room] : [0, 0];
    return { left, width, right: left + width, top: 0, height: 28, bottom: 28, x: left, y: 0 } as DOMRect;
  });
});

afterEach(async () => {
  cleanup();
  Reflect.deleteProperty(Element.prototype, 'animate');
  setMotionPreference('system');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await settleReaderStorage();
});

async function open(...files: string[]) {
  for (const name of files) await cacheDocument(name);
  render(<App />);
  for (const name of files) {
    if (name !== files[0]) fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^Resume ${name}`) }));
    await screen.findByRole('main', { name: 'PDF pages' });
  }
  await waitFor(() => expect(names()).toEqual(files));
  await act(async () => { await import('../src/components/layout/dropTab'); });
  Object.defineProperties(row(), {
    clientWidth: { configurable: true, get: () => room },
    scrollLeft: { configurable: true, get: () => scroll, set: (to: number) => { scroll = to; } },
  });
  played = [];
}

it('lets a closed tab fall from its old place while the others close the gap', async () => {
  await open('a.pdf', 'b.pdf', 'c.pdf');
  close('b.pdf');
  expect(names()).toEqual(['a.pdf', 'c.pdf']);
  expect(of('c.pdf')![0]).toEqual({ transform: 'translate3d(100px, 0px, 0)' });
  expect(of('a.pdf')).toBeUndefined();

  const [layer] = leaving();
  const gone = layer.firstElementChild as HTMLElement;
  expect(layer).toHaveAttribute('aria-hidden', 'true');
  expect((layer as HTMLElement).inert).toBe(true);
  // First in the row, so the tab that takes its place passes over it.
  expect(row().firstElementChild).toBe(layer);
  expect(gone.style).toMatchObject({ left: '100px', width: '100px' });
  expect(of('b.pdf')![1]).toEqual({ opacity: 0, transform: 'translateY(4px)' });
  await act(() => played.find(({ node }) => node === gone)!.end());
  expect(leaving()).toHaveLength(0);
});

it('lets several go at once, and never shows two selected tabs', async () => {
  await open('a.pdf', 'b.pdf', 'c.pdf', 'd.pdf');
  close('d.pdf');
  close('a.pdf');
  expect(leaving()).toHaveLength(2);
  expect(names()).toEqual(['b.pdf', 'c.pdf']);
  await waitFor(() => expect(document.querySelectorAll('.document-tab[data-active="true"]')).toHaveLength(1));
  expect(document.querySelectorAll('.document-tab[data-connected]')).toHaveLength(1);
});

it('starts the tabs from where they were seen when the shorter row scrolls back', async () => {
  await open('a.pdf', 'b.pdf', 'c.pdf', 'd.pdf');
  scroll = 100;
  // The browser scrolls back as soon as the tab is gone.
  Object.defineProperty(row(), 'scrollLeft', { configurable: true, get: () => Math.min(scroll, (row().querySelectorAll(':scope > .document-tab').length - 3) * 100) });
  close('c.pdf');
  expect(of('a.pdf')![0]).toEqual({ transform: 'translate3d(-100px, 0px, 0)' });
  expect(of('d.pdf')).toBeUndefined(); // It moved one place, and the row the same way.
});

it('plays nothing under reduced motion, or when the whole row goes', async () => {
  await open('a.pdf', 'b.pdf');
  act(() => setMotionPreference('reduced'));
  close('a.pdf');
  expect(played.filter(({ node }) => node.closest('.document-tab, .document-tab-leaving'))).toHaveLength(0);
  expect(leaving()).toHaveLength(0);
});

it('does not take a sliding tab for an overflowing row', async () => {
  await open('a.pdf', 'b.pdf', 'c.pdf');
  const button = () => document.querySelector<HTMLElement>('.document-tabs-overflow')!;
  // Everything fits, but while a tab slides the browser reports a wider row, whenever the button isn't there to narrow it.
  room = 300;
  Object.defineProperty(row(), 'scrollWidth', { configurable: true, get: () => (button().hidden ? room + 5 : room) });
  close('b.pdf');
  expect(names()).toEqual(['a.pdf', 'c.pdf']);
  expect(button()).not.toBeVisible();
  expect(row()).toHaveAttribute('data-overflow-right', 'false');
  // Tabs that really don't fit still bring it.
  room = 150;
  Object.defineProperty(row(), 'scrollWidth', { configurable: true, get: () => 200 });
  fireEvent.resize(window);
  expect(button()).toBeVisible();
});
