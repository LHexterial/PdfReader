// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { annotationStorage, getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES, initialState, readerReducer } from '../src/store/readerState';
import { sha256 } from '../src/utils/sha256';
import { deskHeading } from './shellHelpers';

vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    constructor(private options: { container: HTMLDivElement }) {}
    async render() {
      const span = document.createElement('span');
      span.textContent = 'A short passage for testing.';
      this.options.container.append(span);
    }
    cancel() {}
  },
}));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    destroy: async () => {},
    promise: Promise.resolve({
      numPages: 4,
      getOutline: async () => null,
      getPage: async () => ({
        rotate: 0,
        getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => ({
          width: 600 * scale, height: 800 * scale, rotation, scale, userUnit: 1, viewBox: [0, 0, 600, 800],
        }),
        streamTextContent: () => new ReadableStream(),
        getAnnotations: async () => [],
        render: () => ({ promise: Promise.resolve(), cancel() {} }),
      }),
    }),
  }),
}));

let mobile: boolean;

beforeEach(async () => {
  mobile = false;
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: mobile && (query === '(pointer: coarse)' || query.startsWith('(max-width:')),
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => mobile ? 390 : 1200);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(650);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('annotations'),
    db.clear('translationCache'), db.clear('bookmarks'),
  ]);
  await readerStorage.writePreferences({
    ...DEFAULT_PREFERENCES, locale: 'en', leftSidebarOpen: false, rightInspectorOpen: false,
  });
  await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
});

afterEach(async () => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  await new Promise((resolve) => setTimeout(resolve, 15));
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openPdf({ picker = 'Select a PDF', reader = 'PDF pages' } = {}) {
  const bytes = new Uint8Array([1]);
  const file = new File([bytes], 'Batch 3.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText(picker), { target: { files: [file] } });
  return screen.findByRole('main', { name: reader }, { timeout: 3000 });
}

describe('Batch 3 dark paper appearance', () => {
  it('switches all three paper modes in the viewer and persists the mode and legacy flag', async () => {
    render(<App />);
    const reader = await openPdf();
    expect(reader).toHaveAttribute('data-paper', 'light');
    fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
    expect(screen.queryByRole('group', { name: 'PDF page appearance' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));

    const group = within(screen.getByRole('group', { name: 'PDF page appearance' }));
    const invert = group.getByRole('button', { name: 'Night invert' });
    expect(invert).toHaveAttribute('aria-pressed', 'true');
    expect(reader).toHaveAttribute('data-paper', 'night');

    for (const [label, mode, paper] of [
      ['Soft dim', 'dim', 'dim'], ['Original white', 'white', 'white'], ['Night invert', 'invert', 'night'],
    ]) {
      const button = group.getByRole('button', { name: label });
      fireEvent.click(button);
      expect(group.getAllByRole('button', { pressed: true })).toEqual([button]);
      expect(reader).toHaveAttribute('data-paper', paper);
      await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({
        theme: 'dark', darkPaperMode: mode, darkPdfInvert: mode === 'invert',
      }));
    }

    fireEvent.click(screen.getByRole('button', { name: 'Sepia' }));
    expect(reader).toHaveAttribute('data-paper', 'sepia');
    expect(screen.queryByRole('group', { name: 'PDF page appearance' })).not.toBeInTheDocument();
  });

  it.each([
    { darkPdfInvert: true, label: '夜间反色', paper: 'night' },
    { darkPdfInvert: false, label: '原色白纸', paper: 'white' },
  ])('loads legacy darkPdfInvert=$darkPdfInvert with localized segments', async ({ darkPdfInvert, label, paper }) => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, theme: 'dark', darkPdfInvert, locale: 'zh-CN' });
    render(<App />);
    const theme = await screen.findByRole('button', { name: '阅读主题' });
    const reader = await openPdf({ picker: '选择 PDF 文件', reader: 'PDF 页面' });
    expect(reader).toHaveAttribute('data-paper', paper);
    fireEvent.click(theme);
    const group = within(screen.getByRole('group', { name: 'PDF 页面外观' }));
    expect(group.getAllByRole('button').map((button) => button.textContent)).toEqual(['夜间反色', '柔和护眼', '原色白纸']);
    expect(group.getByRole('button', { name: label, pressed: true })).toBeVisible();
  });

  it('keeps the reducer compatible with boolean-only preference patches', () => {
    const dim = readerReducer(initialState(), { type: 'preferences', patch: { darkPaperMode: 'dim', darkPdfInvert: true } });
    expect(dim.preferences).toMatchObject({ darkPaperMode: 'dim', darkPdfInvert: false });
    const invert = readerReducer(dim, { type: 'preferences', patch: { darkPdfInvert: true } });
    expect(invert.preferences).toMatchObject({ darkPaperMode: 'invert', darkPdfInvert: true });
    const white = readerReducer(invert, { type: 'preferences', patch: { darkPdfInvert: false } });
    expect(white.preferences).toMatchObject({ darkPaperMode: 'white', darkPdfInvert: false });
  });

  it('round-trips dim through backups and sync while retaining the legacy flag', async () => {
    const preferences = { ...DEFAULT_PREFERENCES, theme: 'dark', darkPaperMode: 'dim', darkPdfInvert: false } as const;
    await readerStorage.writePreferences(preferences);
    const exported = await createWorkspaceBackup();
    const imported = parseWorkspaceBackup(JSON.stringify(exported));
    expect(imported.data.readerPreferences).toEqual(preferences);

    const db = await getDatabase();
    await db.delete('settings', 'reader');
    await restoreWorkspaceBackup(imported);
    expect(await readerStorage.readPreferences()).toEqual(preferences);

    await db.delete('settings', 'reader');
    await applyWorkspaceSync(imported, exported.exportedAt + 1);
    expect(await readerStorage.readPreferences()).toEqual(preferences);
  });
});

describe('Batch 3 reading progress line', () => {
  it('tracks page changes in regular and Focus mode and leaves the reading desk clear', async () => {
    await readerStorage.writePreferences({
      ...DEFAULT_PREFERENCES, locale: 'en', leftSidebarOpen: false, rightInspectorOpen: false, bufferBar: 'never',
    });
    const { container } = render(<App />);
    const progress = () => container.querySelector('.reader-chrome > .chrome-progress');
    expect(screen.getByRole('heading', { name: deskHeading })).toBeVisible();
    expect(progress()).not.toBeInTheDocument();

    const reader = await openPdf();
    expect(readFileSync('src/styles/app.css', 'utf8')).toMatch(/\.chrome-progress\s*\{[^}]*height:\s*2px\b/);
    expect(progress()).toHaveAttribute('aria-hidden', 'true');
    expect(progress()?.firstElementChild).toHaveStyle({ transform: 'scaleX(0.25)' });
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(progress()?.firstElementChild).toHaveStyle({ transform: 'scaleX(0.5)' });

    fireEvent.keyDown(reader, { key: 'F', shiftKey: true });
    expect(reader.closest('.app-shell')).toHaveAttribute('data-focus-mode', 'true');
    expect(progress()?.firstElementChild).toHaveStyle({ transform: 'scaleX(0.5)' });
    fireEvent.keyDown(reader, { key: ']' });
    expect(progress()?.firstElementChild).toHaveStyle({ transform: 'scaleX(0.75)' });
    fireEvent.keyDown(reader, { key: ']' });
    expect(progress()?.firstElementChild).toHaveStyle({ transform: 'scaleX(1)' });

    fireEvent.keyDown(reader, { key: 'F', shiftKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    expect(screen.getByRole('heading', { name: deskHeading })).toBeVisible();
    expect(progress()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    expect(progress()?.firstElementChild).toHaveStyle({ transform: 'scaleX(1)' });
  });

  it('keeps the progress line inside chrome that hides during mobile immersion', async () => {
    mobile = true;
    render(<App />);
    const reader = await openPdf();
    const chrome = reader.closest('.app-shell')?.querySelector('.reader-chrome');
    const line = chrome?.querySelector<HTMLElement>('.chrome-progress');
    expect(line).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Enter immersive reading, page 1 of 4' }));
    expect(reader.closest('.app-shell')).toHaveAttribute('data-immersive', 'true');
    expect(chrome).toHaveAttribute('inert');
    expect(chrome).toContainElement(line ?? null);
    fireEvent.keyDown(reader, { key: 'Escape' });
    expect(chrome).not.toHaveAttribute('inert');
  });
});

async function openMobileSheet(kind: 'selection' | 'annotation') {
  mobile = true;
  if (kind === 'annotation') {
    await annotationStorage.save({
      id: 'sticky', documentId: await sha256(new Uint8Array([1])), pageNumber: 1, kind: 'note', color: 'amber',
      rects: [{ x: .25, y: .25, width: 0, height: 0 }], quote: '', comment: 'Read again',
      createdAt: 1, updatedAt: 1,
    });
  }
  const view = render(<App />);
  const reader = await openPdf();
  if (kind === 'annotation') {
    fireEvent.click(await screen.findByRole('button', { name: 'Edit sticky note' }));
  } else {
    const span = await waitFor(() => {
      const text = reader.querySelector('.textLayer span');
      expect(text).toBeInTheDocument();
      return text!;
    });
    vi.spyOn(span.closest('.pdf-page')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 390, 650));
    fireEvent.pointerDown(span, { pointerType: 'touch' });
    const range = document.createRange();
    range.selectNodeContents(span);
    Object.assign(range, { getClientRects: () => [new DOMRect(100, 100, 90, 16)] });
    window.getSelection()!.addRange(range);
    fireEvent.pointerUp(span, { pointerType: 'touch' });
  }
  const sheet = await screen.findByRole('region', {
    name: kind === 'selection' ? 'Selected text tools and translation' : 'Annotation actions',
  });
  expect(sheet).toHaveAttribute('data-sheet', 'true');
  vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 400, 390, 250));
  return { sheet, unmount: view.unmount };
}

function pull(target: HTMLElement, { start = 470, distance = 80, duration = 200, horizontal = 0 } = {}) {
  const from = { identifier: 1, clientX: 100, clientY: start };
  const to = { ...from, clientX: from.clientX + horizontal, clientY: from.clientY + distance };
  const startEvent = createEvent.touchStart(target, { touches: [from] });
  const endEvent = createEvent.touchEnd(target, { touches: [], changedTouches: [to] });
  Object.defineProperty(startEvent, 'timeStamp', { value: 100 });
  Object.defineProperty(endEvent, 'timeStamp', { value: 100 + duration });
  fireEvent(target, startEvent);
  const move = createEvent.touchMove(target, { touches: [to] });
  fireEvent(target, move);
  return { move, end: () => fireEvent(target, endEvent) };
}

describe('Batch 3 mobile sheet drag dismissal', () => {
  it.each(['selection', 'annotation'] as const)('follows the finger and dismisses the %s sheet after 72px', async (kind) => {
    const { sheet } = await openMobileSheet(kind);
    const drag = pull(sheet, { distance: 72 });
    expect(drag.move.defaultPrevented).toBe(true);
    expect(sheet).toHaveAttribute('data-dragging', 'true');
    expect(sheet).toHaveStyle({ transform: 'translateY(72px)' });
    drag.end();
    expect(sheet).not.toBeInTheDocument();
    expect(sheet).not.toHaveAttribute('data-dragging');
    expect(sheet.style.transform).toBe('');
  });

  it('springs back after a short pull and dismisses on a fast flick', async () => {
    const { sheet } = await openMobileSheet('selection');
    const short = pull(sheet, { distance: 30, duration: 40 });
    expect(sheet).toHaveStyle({ transform: 'translateY(30px)' });
    short.end();
    expect(sheet).toBeInTheDocument();
    expect(sheet).not.toHaveAttribute('data-dragging');
    expect(sheet.style.transform).toBe('');

    pull(sheet, { distance: 40, duration: 200 }).end();
    expect(sheet).toBeInTheDocument();
    pull(sheet, { distance: 40, duration: 80 }).end();
    expect(sheet).not.toBeInTheDocument();
  });

  it('leaves a scrolled sheet alone below the handle and still allows a handle pull', async () => {
    const { sheet } = await openMobileSheet('selection');
    const content = sheet.querySelector<HTMLElement>('.float-scroll')!;
    content.scrollTop = 16;
    const contentDrag = pull(content);
    expect(contentDrag.move.defaultPrevented).toBe(false);
    expect(sheet).not.toHaveAttribute('data-dragging');
    contentDrag.end();
    expect(sheet).toBeInTheDocument();

    const handleDrag = pull(sheet, { start: 420 });
    expect(handleDrag.move.defaultPrevented).toBe(true);
    handleDrag.end();
    expect(sheet).not.toBeInTheDocument();
  });

  it('preserves touch editing in the annotation textarea', async () => {
    const { sheet } = await openMobileSheet('annotation');
    const comment = within(sheet).getByRole('textbox', { name: 'Comment on sticky note' });
    const drag = pull(comment);
    expect(drag.move.defaultPrevented).toBe(false);
    expect(sheet).not.toHaveAttribute('data-dragging');
    drag.end();
    expect(comment).toHaveFocus();
    expect(comment).toHaveValue('Read again');
  });

  it('leaves upward and horizontal movement alone and resets interrupted drags', async () => {
    const { sheet, unmount } = await openMobileSheet('annotation');
    for (const gesture of [{ distance: -80 }, { horizontal: 100 }]) {
      const drag = pull(sheet, gesture);
      expect(drag.move.defaultPrevented).toBe(false);
      drag.end();
      expect(sheet).toBeInTheDocument();
    }

    const drag = pull(sheet);
    expect(sheet).toHaveAttribute('data-dragging', 'true');
    fireEvent.touchCancel(sheet);
    drag.end();
    expect(sheet).toBeInTheDocument();
    expect(sheet).not.toHaveAttribute('data-dragging');
    expect(sheet.style.transform).toBe('');

    const singleTouch = pull(sheet);
    fireEvent.touchStart(sheet, { touches: [{ identifier: 1 }, { identifier: 2 }] });
    singleTouch.end();
    expect(sheet).toBeInTheDocument();
    expect(sheet).not.toHaveAttribute('data-dragging');

    pull(sheet);
    unmount();
    expect(sheet).not.toHaveAttribute('data-dragging');
    expect(sheet.style.transform).toBe('');
  });
});
