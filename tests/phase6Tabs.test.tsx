// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase } from '../src/core/storage/db';
import { initialState, readerReducer } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 6,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: vi.fn(async () => undefined),
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: ({ opened }: { opened: { docMeta: { name: string } } }) => (
    <main aria-label="PDF pages" data-doc={opened.docMeta.name} />
  ),
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('annotations'),
    db.clear('vocab'), db.clear('bookmarks'), db.clear('settings'),
  ]);
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 20));
  vi.unstubAllGlobals();
});

function makeDoc(id: string, name: string, instance: number): OpenDocument {
  return {
    instance,
    pdfDoc: {} as PDFDocumentProxy,
    docMeta: { id, name, size: 100, numPages: 6, lastPage: 1, lastOpenedAt: instance },
    rawBytes: new Uint8Array([instance]),
    pages: [],
    outline: [],
  };
}

function makePdfFile(name: string, payload: number[]) {
  const bytes = new Uint8Array(payload);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => bytes.buffer.slice(0),
  });
  return file;
}

describe('Phase 6 multi-tab reducer', () => {
  it('deduplicates same document, preserves per-tab page & history, evicts runtime, and activates neighbor on close', () => {
    const docA = makeDoc('a', 'A.pdf', 1);
    const docB = makeDoc('b', 'B.pdf', 2);

    let state = readerReducer(initialState(), { type: 'opened', document: docA });
    state = readerReducer(state, { type: 'go', page: 4 });
    state = readerReducer(state, { type: 'opened', document: docB });
    state = readerReducer(state, { type: 'go', page: 2 });

    expect(state.tabs).toHaveLength(2);
    expect(state.opened?.docMeta.id).toBe('b');
    expect(state.currentPage).toBe(2);

    // Switch back to tab A -> restores page 4 and its history.
    state = readerReducer(state, { type: 'switch-tab', tabId: 'tab-a' });
    expect(state.opened?.docMeta.id).toBe('a');
    expect(state.currentPage).toBe(4);
    expect(state.history.entries.map((e) => e.page)).toEqual([1, 4]);

    // Step back in history on tab A -> returns to page 1.
    state = readerReducer(state, { type: 'history-step', delta: -1 });
    expect(state.currentPage).toBe(1);

    // Evict background tab B runtime while preserving tab metadata & page.
    state = readerReducer(state, { type: 'evict-runtime', tabIds: ['tab-b'] });
    expect(state.tabs.find((t) => t.tabId === 'tab-b')?.runtime).toBeNull();
    expect(state.tabs.find((t) => t.tabId === 'tab-b')?.currentPage).toBe(2);

    // Close active tab A -> switches to tab B.
    state = readerReducer(state, { type: 'close-tab', tabId: 'tab-a' });
    expect(state.tabs).toHaveLength(1);
    expect(state.activeTabId).toBe('tab-b');
  });
});

describe('Phase 6 UI: smart document tabs, bookmarks shortcut, and history navigation', () => {
  it('hides tab bar for 1 document, shows it for 2+ documents, supports Alt+1/2, B bookmark, and Alt+ArrowLeft', async () => {
    render(<App />);
    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept*=".pdf"]')!;

    fireEvent.change(input, { target: { files: [makePdfFile('Alpha.pdf', [1, 2, 3])] } });
    await waitFor(() => expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', 'Alpha.pdf'));
    // Single document: tab bar hidden.
    expect(screen.queryByRole('navigation', { name: 'Open documents' })).not.toBeInTheDocument();

    // Jump to page 4 via page input, then bookmark with 'b' shortcut.
    const pageInput = screen.getByRole('textbox', { name: 'Page number' });
    fireEvent.change(pageInput, { target: { value: '4' } });
    fireEvent.submit(pageInput.closest('form')!);
    expect(pageInput).toHaveValue('4');

    fireEvent.keyDown(document, { key: 'b' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove page bookmark' })).toHaveAttribute('aria-pressed', 'true'));

    // Open Bookmarks tab in left sidebar and verify Page 4 bookmark is listed.
    fireEvent.click(screen.getByRole('tab', { name: 'Bookmarks' }));
    expect(await screen.findByRole('button', { name: /Page 4/ })).toBeVisible();

    // History back with Alt+ArrowLeft returns to Page 1.
    fireEvent.keyDown(document, { key: 'ArrowLeft', altKey: true });
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');

    // Open a 2nd PDF -> tab bar appears with both tabs.
    fireEvent.change(input, { target: { files: [makePdfFile('Beta.pdf', [4, 5, 6])] } });
    await waitFor(() => expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', 'Beta.pdf'));
    expect(screen.getByRole('navigation', { name: 'Open documents' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Alpha.pdf' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Beta.pdf' })).toHaveAttribute('aria-selected', 'true');

    // Switch back to first tab with Alt+1.
    fireEvent.keyDown(document, { key: '1', altKey: true });
    await waitFor(() => expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', 'Alpha.pdf'));

    // Close Beta tab -> back to single document, tab bar hides again.
    fireEvent.click(screen.getByRole('button', { name: 'Close Beta.pdf' }));
    expect(screen.queryByRole('navigation', { name: 'Open documents' })).not.toBeInTheDocument();
  });
});
