// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { initialState, readerReducer } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { useReaderStore } from '../src/store/useReaderStore';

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
  PdfViewer: ({ opened }: { opened: OpenDocument }) => {
    const { state: { preferences: { fitMode, scale, rotation } }, setEffectiveScale } = useReaderStore();
    useLayoutEffect(() => {
      if (fitMode === 'manual') setEffectiveScale(scale);
    }, [fitMode, scale, setEffectiveScale]);
    return <main aria-label="PDF pages" data-doc={opened.docMeta.name} data-rotation={rotation} />;
  },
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
  vi.restoreAllMocks();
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

async function openPdf(name: string, bytes: number[]) {
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [makePdfFile(name, bytes)] } });
  await waitFor(() => expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', name));
}

describe('Phase 6 multi-tab reducer', () => {
  it('keeps active reader state on the desk and clears the desk when opening, switching, or closing all tabs', () => {
    const docA = makeDoc('a', 'A.pdf', 1);
    const docB = makeDoc('b', 'B.pdf', 2);
    const opened = readerReducer(initialState(), { type: 'opened', document: docA });
    const reading = readerReducer(opened, { type: 'go', page: 4 });
    const desk = readerReducer(reading, { type: 'open-desk' });
    expect(desk).toEqual({ ...reading, deskOpen: true });
    expect(desk.tabs).toBe(reading.tabs);
    expect(desk.opened).toBe(reading.opened);
    expect(readerReducer(desk, { type: 'close-desk' })).toEqual(reading);
    expect(readerReducer(desk, { type: 'switch-tab', tabId: 'tab-a' })).toEqual(reading);
    expect(readerReducer(desk, { type: 'opened', document: docB }).deskOpen).toBe(false);
    expect(readerReducer(desk, { type: 'close-tab', tabId: 'tab-a' }).deskOpen).toBe(false);
    expect(readerReducer(desk, { type: 'closed', all: true }).deskOpen).toBe(false);
  });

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

  it('restores each tab’s fit mode, rotation, and scale on switch, reopen, and close', () => {
    const docA = makeDoc('a', 'A.pdf', 1);
    const docB = makeDoc('b', 'B.pdf', 2);
    let state = readerReducer(initialState(), { type: 'opened', document: docA });
    state = readerReducer(state, { type: 'preferences', patch: { fitMode: 'fit-width', rotation: 90 } });
    state = readerReducer(state, { type: 'scale', scale: 1.4 });
    state = readerReducer(state, { type: 'opened', document: docB });
    expect(state.tabs[1]).toMatchObject({ fitMode: 'fit-width', rotation: 90 });
    state = readerReducer(state, { type: 'preferences', patch: { fitMode: 'fit-page', rotation: 0 } });
    state = readerReducer(state, { type: 'scale', scale: 0.8 });
    state = readerReducer(state, { type: 'switch-tab', tabId: 'tab-a' });
    expect(state).toMatchObject({ preferences: { fitMode: 'fit-width', rotation: 90, scale: 1.4 }, effectiveScale: 1.4 });
    state = readerReducer(state, { type: 'switch-tab', tabId: 'tab-b' });
    expect(state).toMatchObject({ preferences: { fitMode: 'fit-page', rotation: 0, scale: 0.8 }, effectiveScale: 0.8 });

    state = readerReducer(state, { type: 'evict-runtime', tabIds: ['tab-a'] });
    const reloaded = { ...docA, instance: 3, docMeta: { ...docA.docMeta, scale: 1 } };
    state = readerReducer(state, { type: 'opened', document: reloaded });
    expect(state).toMatchObject({ preferences: { fitMode: 'fit-width', rotation: 90, scale: 1.4 }, effectiveScale: 1.4 });
    state = readerReducer(state, { type: 'close-tab', tabId: 'tab-a' });
    expect(state).toMatchObject({ preferences: { fitMode: 'fit-page', rotation: 0, scale: 0.8 }, effectiveScale: 0.8 });
  });
});

describe('Desk and focus reading', () => {
  it('opens the desk from the wordmark and Home while preserving tabs and reading state', async () => {
    render(<App />);
    await openPdf('Alpha.pdf', [1]);
    const page = screen.getByRole('textbox', { name: 'Page number' });
    fireEvent.change(page, { target: { value: '4' } });
    fireEvent.submit(page.closest('form')!);
    fireEvent.keyDown(document, { key: '=' });
    expect(screen.getByRole('button', { name: 'Zoom menu' })).toHaveTextContent('110%');
    const reader = screen.getByRole('main', { name: 'PDF pages' });

    const wordmark = screen.getByRole('button', { name: 'LexiPDF' });
    fireEvent.click(wordmark);
    expect(screen.getByRole('heading', { name: 'Your reading desk.' })).toBeVisible();
    expect(reader).not.toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Page number' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Find in document' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Open local PDF' })).toBeVisible();
    const bufferBar = screen.getByRole('navigation', { name: 'Open documents' });
    expect(within(bufferBar).getByRole('tab', { name: 'Alpha.pdf' })).toHaveAttribute('aria-selected', 'false');
    expect(within(bufferBar).getByRole('button', { name: 'Reading desk' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: '0', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'w' });
    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    fireEvent.click(within(bufferBar).getByRole('tab', { name: 'Alpha.pdf' }));
    expect(screen.getByRole('main', { name: 'PDF pages' })).toBe(reader);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('4');
    expect(screen.getByRole('button', { name: 'Zoom menu' })).toHaveTextContent('110%');
    expect(screen.getByRole('button', { name: 'Enter focus mode' })).toBeVisible();

    await openPdf('Beta.pdf', [2]);
    const home = screen.getByRole('button', { name: 'Reading desk' });
    fireEvent.click(home);
    expect(home).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('tab', { selected: false })).toHaveLength(2);
    fireEvent.click(home);
    expect(screen.getByRole('tab', { name: 'Beta.pdf', selected: true })).toBeVisible();
    fireEvent.click(home);
    fireEvent.click(screen.getByRole('button', { name: 'Resume current document' }));
    expect(screen.getByRole('tab', { name: 'Beta.pdf', selected: true })).toBeVisible();
    fireEvent.click(home);
    fireEvent.click(screen.getByRole('tab', { name: 'Alpha.pdf' }));
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('4');
    expect(screen.getByRole('button', { name: 'Jump back' })).toBeEnabled();
  });

  it('keeps the buffer bar in focus mode and restores the prior panels without persisting focus layout', async () => {
    const { container } = render(<App />);
    await openPdf('Alpha.pdf', [1]);
    fireEvent.click(screen.getByRole('button', { name: 'Hide inspector' }));
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({
      leftSidebarOpen: true, rightInspectorOpen: false,
    }));
    const shell = container.querySelector('.app-shell');
    const assertFocus = () => {
      expect(shell).toHaveAttribute('data-focus-mode', 'true');
      expect(screen.queryByRole('banner')).not.toBeInTheDocument();
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      const bar = screen.getByRole('navigation', { name: 'Open documents' });
      expect(bar).toHaveAttribute('data-focus-mode', 'true');
      expect(within(bar).getByRole('button', { name: 'Open another PDF' })).toBeVisible();
    };
    const assertRestored = () => {
      expect(shell).not.toHaveAttribute('data-focus-mode');
      expect(screen.getByRole('banner')).toBeVisible();
      expect(screen.getByRole('complementary', { name: 'Document navigation' })).toBeVisible();
      expect(screen.queryByRole('complementary', { name: 'Reader inspector' })).not.toBeInTheDocument();
    };

    const enter = screen.getByRole('button', { name: 'Enter focus mode' });
    expect(enter).toHaveAttribute('title', 'Enter focus mode (Shift+F)');
    fireEvent.click(enter);
    assertFocus();
    expect(screen.getByRole('tab', { name: 'Alpha.pdf', selected: true })).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    assertFocus();
    expect(await readerStorage.readPreferences()).toMatchObject({ leftSidebarOpen: true, rightInspectorOpen: false });
    fireEvent.click(screen.getByRole('button', { name: 'Exit focus mode' }));
    assertRestored();

    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    await openPdf('Beta.pdf', [2]);
    assertFocus();
    fireEvent.click(screen.getByRole('tab', { name: 'Alpha.pdf' }));
    await waitFor(() => expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', 'Alpha.pdf'));
    fireEvent.keyDown(document, { key: '2', altKey: true });
    expect(screen.getByRole('tab', { name: 'Beta.pdf', selected: true })).toBeVisible();
    fireEvent.keyDown(document, { key: '1', altKey: true });
    expect(screen.getByRole('tab', { name: 'Alpha.pdf', selected: true })).toBeVisible();
    assertFocus();
    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    assertRestored();

    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Close Beta.pdf' }));
    assertFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Close Alpha.pdf' }));
    expect(shell).not.toHaveAttribute('data-focus-mode');
    expect(screen.getByRole('heading', { name: 'Your reading desk.' })).toBeVisible();
  });

  it('applies zoom presets, custom percentages and fit shortcuts', async () => {
    render(<App />);
    await openPdf('Alpha.pdf', [1]);
    const zoom = screen.getByRole('button', { name: 'Zoom menu' });
    const openMenu = () => {
      fireEvent.click(zoom);
      return within(screen.getByRole('group', { name: 'Zoom menu' }));
    };
    let menu = openMenu();
    expect(menu.getByRole('button', { name: '100%' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(menu.getByRole('button', { name: '150%' }));
    expect(zoom).toHaveTextContent('150%');
    expect(zoom).toHaveAttribute('aria-expanded', 'false');
    menu = openMenu();
    expect(menu.getByRole('button', { name: '150%' })).toHaveAttribute('aria-pressed', 'true');
    const custom = menu.getByRole('spinbutton', { name: 'Custom zoom percentage' });
    fireEvent.change(custom, { target: { value: '123.5' } });
    fireEvent.submit(custom.closest('form')!);
    expect(zoom).toHaveTextContent('124%');

    for (const [typed, clamped] of [['900', '500%'], ['10', '25%']]) {
      const input = openMenu().getByRole('spinbutton', { name: 'Custom zoom percentage' });
      fireEvent.change(input, { target: { value: typed } });
      fireEvent.submit(input.closest('form')!);
      expect(zoom).toHaveTextContent(clamped);
    }
    fireEvent.click(openMenu().getByRole('button', { name: 'Actual size (100%)' }));
    expect(zoom).toHaveTextContent('100%');
    expect(fireEvent.keyDown(document, { key: '+', ctrlKey: true, shiftKey: true })).toBe(false);
    expect(zoom).toHaveTextContent('110%');
    expect(fireEvent.keyDown(document, { key: '0', metaKey: true })).toBe(false);
    expect(zoom).toHaveTextContent('100%');

    fireEvent.click(openMenu().getByRole('button', { name: 'Fit width' }));
    expect(screen.getByRole('button', { name: 'Fit width' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: 'f' });
    expect(screen.getByRole('button', { name: 'Fit page' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: 'w' });
    expect(screen.getByRole('button', { name: 'Fit width' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Phase 6 UI: smart document tabs, bookmarks shortcut, and history navigation', () => {
  it.each(['picker', 'drop', 'launch queue'])('opens three PDFs as separate tabs from the %s', async (source) => {
    const files = [makePdfFile('Alpha.pdf', [1]), makePdfFile('Beta.pdf', [2]), makePdfFile('Gamma.pdf', [3])];
    const setConsumer = vi.fn<NonNullable<Window['launchQueue']>['setConsumer']>();
    vi.stubGlobal('launchQueue', { setConsumer });
    const { container } = render(<App />);
    const input = screen.getByLabelText('Select a PDF');
    expect(input).toHaveAttribute('multiple');
    if (source === 'picker') fireEvent.change(input, { target: { files } });
    else if (source === 'drop') {
      const ignored = new File(['notes'], 'notes.txt', { type: 'text/plain' });
      fireEvent.drop(container.querySelector('.app-shell')!, {
        dataTransfer: { types: ['Files'], files: [files[0], ignored, ...files.slice(1)] },
      });
    } else {
      const [consume] = setConsumer.mock.lastCall!;
      consume({ files: files.map((file) => ({ getFile: async () => file })) });
    }

    await screen.findByRole('tab', { name: 'Gamma.pdf', selected: true });
    const bar = within(screen.getByRole('navigation', { name: 'Open documents' }));
    expect(bar.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Alpha.pdf', 'Beta.pdf', 'Gamma.pdf']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(bar.getByRole('tab', { name: 'Alpha.pdf' }));
    expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', 'Alpha.pdf');
  });

  it('handles the reading shortcuts and keeps tab switches from rewriting saved preferences', async () => {
    render(<App />);
    await openPdf('Alpha.pdf', [1]);
    const reader = () => screen.getByRole('main', { name: 'PDF pages' });
    const page = screen.getByRole<HTMLInputElement>('textbox', { name: 'Page number' });
    expect(fireEvent.keyDown(document, { key: 'g', ctrlKey: true })).toBe(false);
    expect(page).toHaveFocus();
    expect([page.selectionStart, page.selectionEnd]).toEqual([0, 1]);
    page.blur();

    expect(screen.getByRole('button', { name: 'Hide navigation' })).toHaveAttribute('title', 'Hide navigation (Ctrl / ⌘ + \\)');
    fireEvent.keyDown(document, { key: '\\', metaKey: true });
    expect(screen.queryByRole('complementary', { name: 'Document navigation' })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: '\\', ctrlKey: true });
    expect(screen.getByRole('complementary', { name: 'Document navigation' })).toBeVisible();

    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    expect(fireEvent.keyDown(document, { key: 'g', metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(document, { key: '\\', ctrlKey: true })).toBe(true);
    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    expect(screen.getByRole('complementary', { name: 'Document navigation' })).toBeVisible();

    expect(screen.getByRole('button', { name: 'Rotate clockwise' })).toHaveAttribute('title', 'Rotate clockwise (R)');
    fireEvent.keyDown(document, { key: 'w' });
    fireEvent.keyDown(document, { key: 'r' });
    expect(reader()).toHaveAttribute('data-rotation', '90');

    await openPdf('Beta.pdf', [2]);
    expect(reader()).toHaveAttribute('data-rotation', '90');
    fireEvent.keyDown(document, { key: 'f' });
    for (let count = 0; count < 3; count++) fireEvent.keyDown(document, { key: 'r' });
    const savedView = { fitMode: 'fit-page', rotation: 0 };
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject(savedView));
    const write = vi.spyOn(readerStorage, 'writePreferences');

    fireEvent.click(screen.getByRole('tab', { name: 'Alpha.pdf' }));
    expect(screen.getByRole('button', { name: 'Fit width' })).toHaveAttribute('aria-pressed', 'true');
    expect(reader()).toHaveAttribute('data-rotation', '90');
    fireEvent.click(screen.getByRole('tab', { name: 'Beta.pdf' }));
    expect(screen.getByRole('button', { name: 'Fit page' })).toHaveAttribute('aria-pressed', 'true');
    expect(reader()).toHaveAttribute('data-rotation', '0');
    expect(await readerStorage.readPreferences()).toMatchObject(savedView);
    expect(write).not.toHaveBeenCalled();
  });

  it('offers the cover toggle in both toolbar layouts only in two-page view', async () => {
    render(<App />);
    await openPdf('Alpha.pdf', [1]);
    const label = 'Cover page in two-page view';
    expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Two-page view' }));
    const cover = screen.getByRole('button', { name: label });
    expect(cover).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cover);
    expect(cover).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'View options' }));
    const menu = within(screen.getByRole('group', { name: 'View options' }));
    expect(menu.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(menu.getByRole('button', { name: label }));
    expect(cover).toHaveAttribute('aria-pressed', 'false');
  });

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
