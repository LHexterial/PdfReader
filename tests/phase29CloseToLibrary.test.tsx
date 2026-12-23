// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { closeLibrary, openLibrary } from '../src/store/libraryView';
import { initialState } from '../src/store/readerState';

vi.mock('pdfjs-dist', () => ({ TextLayer: class { render() { return Promise.resolve(); } cancel() {} } }));
vi.mock('../src/core/pdf/loadPdf', () => ({ loadPdf: () => ({
  promise: Promise.resolve({ numPages: 2, getOutline: async () => null, getPage: async () => ({
    rotate: 0,
    getViewport: ({ scale = 1 }: { scale?: number }) => ({ width: 600 * scale, height: 800 * scale, rotation: 0, scale, userUnit: 1,
      viewBox: [0, 0, 600, 800], convertToViewportPoint: (x: number, y: number) => [x * scale, (800 - y) * scale] }),
    getTextContent: async () => ({ items: [] }), streamTextContent: () => new ReadableStream(), getAnnotations: async () => [],
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
  }) }),
  destroy: async () => undefined,
}) }));

const file = (name: string, seed: number) => {
  const bytes = new Uint8Array([seed]);
  const pdf = new File([bytes], name + '.pdf', { type: 'application/pdf' });
  Object.defineProperty(pdf, 'arrayBuffer', { value: async () => bytes.slice().buffer });
  return pdf;
};
const library = () => document.querySelector('.library-view');
const page = () => screen.findByRole('main', { name: 'PDF pages' });
/** A file is on the device a moment after it opens; until then its card asks for it. */
const card = (name: string) => waitFor(() => {
  const found = [...document.querySelectorAll('.library-view .library-card:not([data-ghost])')].find(node => node.textContent?.includes(name));
  expect(found).toBeTruthy();
  return found!;
});
const close = (name: string) => fireEvent.click(screen.getByRole('button', { name: `Close ${name}` }));
const backToDesk = async () => {
  fireEvent.click(screen.getAllByRole('button', { name: /reading desk/i })[0]);
  await waitFor(() => expect(document.querySelector('.recent-thumb')).toBeTruthy());
};
async function openFromLibrary(name: string) {
  await backToDesk();
  act(() => openLibrary());
  fireEvent.click(await card(name));
  await page();
  expect(library()).toBeNull();
}

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1100);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(720);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value() {} });
  const db = await getDatabase();
  await Promise.all((['documents', 'documentBlobs', 'settings'] as const).map(store => db.clear(store)));
  await readerStorage.writePreferences({ ...initialState().preferences, locale: 'en' });
  const { container } = render(<App />);
  fireEvent.change(container.querySelector('input[type="file"][accept*=".pdf"]')!, { target: { files: [file('Alpha', 1), file('Beta', 2)] } });
  await page();
  await screen.findByRole('button', { name: /^Close Beta/ });
});
afterEach(async () => {
  cleanup();
  closeLibrary();
  await new Promise(resolve => setTimeout(resolve, 15));
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('closes the last document into the Library it was opened from', async () => {
  await openFromLibrary('Alpha');
  close('Beta.pdf');
  expect(library()).toBeNull();
  close('Alpha.pdf');
  await waitFor(() => expect(library()).toBeTruthy());
  expect(document.activeElement).toBe(await card('Alpha'));
});

it('closes to the desk when the document was opened there, whatever the Library held before', async () => {
  await openFromLibrary('Beta');
  close('Alpha.pdf');
  await backToDesk();
  expect(library()).toBeNull();
  fireEvent.click(document.querySelector('.recent-thumb')!.closest('button') ?? document.querySelector('.recent-thumb')!);
  await page();
  close('Beta.pdf');
  await waitFor(() => expect(screen.queryByRole('main', { name: 'PDF pages' })).toBeNull());
  expect(library()).toBeNull();
});
