// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { deskHeading, runMenuAction, runPaletteAction, openFixtureDocument } from './shellHelpers';

const seen = vi.hoisted(() => ({ destroy: vi.fn(async () => undefined) }));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: (bytes: Uint8Array) => ({
    promise: Promise.resolve({
      numPages: bytes[0] === 0x25 ? 4 : 6,
      getOutline: async () => bytes[0] === 0x25 ? null : [
        { title: 'Part one', dest: null, items: [
          { title: 'Chapter 1', dest: [1], items: [] },
          { title: 'Appendix note', dest: null, items: [] },
        ] },
        { title: 'Chapter 2', dest: [4], items: [] },
      ],
      getPage: async (pageNumber: number) => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0 }),
        getTextContent: async () => ({ items: [{ str: pageNumber === 3 ? 'A unique signal here.' : 'A page.' }] }),
      }),
    }),
    destroy: seen.destroy,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main className="reader-scroll" tabIndex={0} aria-label="PDF pages" />,
}));

let width: number;
const scrollIntoView = vi.fn();

beforeEach(async () => {
  width = 1200;
  scrollIntoView.mockClear();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1]), media: query,
  }));
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('bookmarks')]);
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 15));
  await settleReaderStorage();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
});

async function openOutlineDocument() {
  const bytes = new Uint8Array([1]);
  const file = new File([bytes], 'Chapters.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  return await screen.findByRole('main', { name: 'PDF pages' });
}

function jumpFromToolbar(number: string) {
  const page = screen.getByRole('textbox', { name: 'Page number' });
  fireEvent.change(page, { target: { value: number } });
  fireEvent.submit(page.closest('form')!);
}

describe('reader workbench', () => {
  it('opens a PDF, supports jumping, and resumes saved history', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: deskHeading })).toBeVisible();
    await openFixtureDocument();
    await screen.findByRole('main', { name: 'PDF pages' });
    expect(await screen.findByRole('region', { name: 'Document details' })).toBeVisible();
    jumpFromToolbar('3');
    const page = screen.getByRole('textbox', { name: 'Page number' });
    expect(page).toHaveValue('3');

    await runPaletteAction('Close document');
    const recent = await screen.findByRole('button', { name: /Resume .*page 3/ });
    fireEvent.click(recent);
    await screen.findByRole('main', { name: 'PDF pages' });
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('3');
    fireEvent.change(screen.getByRole('textbox', { name: 'Page number' }), { target: { value: '50' } });
    fireEvent.submit(screen.getByRole('textbox', { name: 'Page number' }).closest('form')!);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('4');
  });

  it('searches the document, reports the result, and jumps on Enter', async () => {
    render(<App />);
    await openFixtureDocument();
    await screen.findByRole('main', { name: 'PDF pages' });
    runMenuAction('Find in document');
    const query = screen.getByRole('searchbox');
    fireEvent.change(query, { target: { value: 'SIGNAL' } });
    // Enter during debounce starts extraction immediately.
    fireEvent.submit(query.closest('form')!);
    expect(await screen.findByText('1 match')).toBeVisible();
    const sidebar = screen.getByRole('complementary', { name: 'Document navigation' });
    expect(within(sidebar).getByText('signal', { selector: 'mark' })).toBeVisible();
    fireEvent.submit(query.closest('form')!);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('3');
    expect(screen.getByText('1 of 1 matches')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(query).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled();
  });

  it('highlights the active chapter range, reveals its ancestors, and scrolls the row into view', async () => {
    render(<App />);
    await openOutlineDocument();
    const sidebar = screen.getByRole('complementary', { name: 'Document navigation' });
    const chapter1 = () => within(sidebar).getByText('Chapter 1').closest('button')!;
    const chapter2 = within(sidebar).getByText('Chapter 2').closest('button')!;
    expect(chapter1()).not.toHaveAttribute('aria-current');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(within(sidebar).queryByText('Chapter 1')).toBeNull();

    jumpFromToolbar('3');
    const row = chapter1().closest('.outline-row');
    expect(chapter1()).toHaveAttribute('aria-current', 'page');
    expect(row).toHaveAttribute('data-current', 'true');
    expect(screen.getByText('Part one').closest('.outline-row')).toHaveAttribute('data-ancestor', 'true');
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(row);

    fireEvent.click(chapter2);
    expect(chapter2).toHaveAttribute('aria-current', 'page');
    expect(chapter1()).not.toHaveAttribute('aria-current');
    expect(sidebar).toBeVisible();
  });

  it('keeps the place in the outline when a branch is opened or closed by hand', async () => {
    render(<App />);
    await openOutlineDocument();
    await new Promise((done) => { setTimeout(done, 220); });
    scrollIntoView.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Part one' }));
    expect(screen.queryByText('Chapter 1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand Part one' }));
    expect(screen.getByText('Chapter 1')).toBeVisible();
    await new Promise((done) => { setTimeout(done, 220); });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('filters case-insensitively with ancestor paths and preserves expansion settings', async () => {
    render(<App />);
    await openOutlineDocument();
    const filter = screen.getByRole('searchbox', { name: 'Filter outline' });
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.queryByText('Chapter 1')).toBeNull();
    fireEvent.change(filter, { target: { value: '  APPENDIX ' } });
    expect(screen.getByText('Part one')).toBeVisible();
    expect(screen.getByText('Appendix note')).toBeVisible();
    expect(screen.queryByText('Chapter 1')).toBeNull();
    expect(screen.queryByText('Chapter 2')).toBeNull();
    fireEvent.change(filter, { target: { value: 'missing' } });
    expect(screen.getByText('No outline entries match your filter.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Clear outline filter' }));
    expect(filter).toHaveValue('');
    expect(screen.queryByText('Chapter 1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getByText('Chapter 1')).toBeVisible();
  });

  it('closes the navigation drawer after outline, thumbnail, and bookmark jumps at 950px', async () => {
    width = 950;
    render(<App />);
    await openOutlineDocument();
    const openNavigation = () => fireEvent.click(screen.getByRole('button', { name: 'Show navigation' }));
    const expectJump = (page: string) => {
      expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue(page);
      expect(screen.queryByRole('complementary', { name: 'Document navigation' })).toBeNull();
    };
    openNavigation();
    fireEvent.click(screen.getByText('Chapter 1'));
    expectJump('2');
    fireEvent.click(screen.getByRole('button', { name: 'Bookmark this page' }));

    openNavigation();
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 4' }));
    expectJump('4');

    openNavigation();
    fireEvent.click(screen.getByRole('tab', { name: 'Bookmarks' }));
    fireEvent.click(await screen.findByText('Page 2'));
    expectJump('2');
  });

  it('steps back on Shift+Enter, keeps search results open on narrow screens, and returns focus on Escape', async () => {
    width = 950;
    render(<App />);
    const reader = await openOutlineDocument();
    runMenuAction('Find in document');
    const query = screen.getByRole('searchbox', { name: 'Search this PDF' });
    fireEvent.change(query, { target: { value: 'page' } });
    fireEvent.submit(query.closest('form')!);
    expect(await screen.findByText('5 matches')).toBeVisible();
    const sidebar = screen.getByRole('complementary', { name: 'Document navigation' });
    fireEvent.click(within(sidebar).getAllByRole('button', { name: 'A page.' })[1]);
    expect(screen.getByText('2 of 5 matches')).toBeVisible();
    expect(sidebar).toBeVisible();

    query.focus();
    expect(fireEvent.keyDown(query, { key: 'Enter', shiftKey: true })).toBe(false);
    expect(screen.getByText('1 of 5 matches')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');
    expect(fireEvent.keyDown(query, { key: 'Escape' })).toBe(false);
    expect(reader).toHaveFocus();
    expect(query).toHaveValue('page');
  });

  it('persists the dark paper appearance and validates files dropped anywhere in the workspace', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(screen.getByRole('button', { name: 'Night invert' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Original white' }));
    expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', 'dark');
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({
      theme: 'dark', darkPdfInvert: false,
    }));

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.drop(container.querySelector('.app-shell')!, { dataTransfer: { types: ['Files'], files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PDF file');
  });
});
