// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import BufferListPopover from '../src/components/layout/BufferListPopover';
import { SidebarResizeHandle } from '../src/components/layout/SidebarResizeHandle';
import { ToastHost } from '../src/components/layout/ToastHost';
import { WelcomeScreen } from '../src/components/layout/WelcomeScreen';
import { SelectionPopover } from '../src/components/translation/SelectionPopover';
import PeekCards from '../src/components/viewer/PeekCard';
import { getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { createHistoryStore, HistoryProvider, useOptionalHistoryActions } from '../src/store/useHistoryStore';
import { DURATION } from '../src/utils/motionTokens';
import type { HistoryActions } from '../src/store/useHistoryStore';
import type { HoverPeek } from '../src/store/usePeekStore';
import { ReaderProvider } from '../src/store/useReaderStore';
import { TranslationProvider, useTranslationActions } from '../src/store/useTranslationStore';

const paint = vi.hoisted(() => ({ page: vi.fn() }));

vi.mock('../src/components/viewer/PdfPage', async () => {
  const { memo } = await import('react');
  return { PdfPage: memo(({ number }: { number: number }) => {
    paint.page(number);
    return <div className="pdf-page" data-page-number={number} />;
  }) };
});

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 612 * scale, height: 792 * scale, rotation: 0, viewBox: [0, 0, 612, 792],
        }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));

function setTouch(touch: boolean) {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: touch && media === '(pointer: coarse)', media, addEventListener() {}, removeEventListener() {},
  }));
}

beforeEach(async () => {
  setTouch(false);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
    db.clear('bookmarks'), db.clear('annotations'), db.clear('translationCache'),
  ]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
});

async function openPdf() {
  const bytes = new Uint8Array([1, 2, 3]);
  const file = new File([bytes], 'Phase 17.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  return screen.findByRole('main', { name: 'PDF pages' });
}

type Illustration = 'outline' | 'bookmarks' | 'search' | 'notes' | 'buffers';

function expectIllustration(container: HTMLElement, name: Illustration) {
  const svg = container.querySelector(`svg[data-illustration="${name}"]`);
  expect(svg).toHaveAttribute('aria-hidden', 'true');
  expect(svg).toHaveAttribute('viewBox', '0 0 160 120');
  expect(svg).toHaveAttribute('width', '132');
  expect(svg).toHaveAttribute('height', '99');
  expect(svg).toHaveAttribute('stroke-width', '1.5');
  expect(svg?.querySelector('[fill="var(--illus-paper)"]')).toBeInTheDocument();
  expect(svg?.querySelector('[fill="var(--illus-accent)"], [stroke="var(--illus-accent)"]')).toBeInTheDocument();
  expect(svg?.querySelector('ellipse[fill="var(--illus-shadow)"]')).toBeInTheDocument();
}

describe('Phase 17 panel details', () => {
  it('shows outline, bookmark, search and note illustrations with working empty-state actions', async () => {
    render(<App />);
    await openPdf();
    const sidebar = await screen.findByRole('complementary', { name: 'Document navigation' });
    const nav = within(sidebar);
    await nav.findByRole('heading', { name: 'No bookmarks' });
    expectIllustration(sidebar, 'outline');
    expect(nav.getByRole('button', { name: 'Browse pages' })).toHaveClass('secondary');

    fireEvent.click(nav.getByRole('tab', { name: 'Bookmarks' }));
    expectIllustration(sidebar, 'bookmarks');
    expect(nav.getByText(/press B/)).toBeVisible();
    fireEvent.click(nav.getByRole('button', { name: 'Bookmark page 1' }));
    await nav.findByRole('button', { name: 'Remove page bookmark' });
    expect(sidebar.querySelector('.bookmark-row[data-current="true"]')).toBeInTheDocument();

    fireEvent.click(nav.getByRole('tab', { name: 'Search' }));
    const field = nav.getByRole('searchbox');
    expect(sidebar.querySelector('[data-illustration="search"]')).toBeNull();
    fireEvent.change(field, { target: { value: 'unmatched' } });
    fireEvent.submit(field.closest('form')!);
    await nav.findByText('No text matches. Try another word or phrase.');
    expectIllustration(sidebar, 'search');
    fireEvent.click(nav.getByRole('button', { name: 'Clear search' }));
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();

    fireEvent.click(await screen.findByRole('tab', { name: 'Notes' }));
    const newNote = await screen.findByRole('button', { name: 'New sticky note' });
    expectIllustration(newNote.closest<HTMLElement>('.right-inspector')!, 'notes');
    fireEvent.click(newNote);
    expect(within(screen.getByRole('group', { name: 'Annotation tools' }))
      .getByRole('button', { name: 'Place sticky note' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers opening a PDF when there are no buffers and clearing the filter when there are no matches', async () => {
    const openPicker = vi.fn();
    const onClose = vi.fn();
    const empty = render(<ReaderProvider>
      <BufferListPopover anchor={null} onClose={onClose} openPicker={openPicker} />
    </ReaderProvider>);
    expectIllustration(empty.container, 'buffers');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Open PDF' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(openPicker).toHaveBeenCalledOnce();
    empty.unmount();

    render(<App />);
    await openPdf();
    fireEvent.click(screen.getByRole('button', { name: 'Hide navigation' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigation rail' }))
      .getByRole('button', { name: 'Open documents' }));
    const panel = await screen.findByRole('dialog', { name: 'Open documents' });
    const filter = within(panel).getByRole('searchbox');
    fireEvent.change(filter, { target: { value: 'unmatched' } });
    expectIllustration(panel, 'buffers');
    fireEvent.click(within(panel).getByRole('button', { name: 'Clear filter' }));
    expect(filter).toHaveValue('');
    expect(filter).toHaveFocus();
    expect(within(panel).getByRole('option')).toHaveTextContent('Phase 17.pdf');
  });

  it('renders the accessible resize grip and two or three sheets by document length', async () => {
    const sample = render(<ReaderProvider>
      <SidebarResizeHandle side="left" width={260} onResize={vi.fn()} />
      <WelcomeScreen openPicker={vi.fn()} dragging={false} />
    </ReaderProvider>);
    expect(screen.getByRole('separator').querySelector('svg.resize-grip')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: /A short tour of LexiPDF/ }).querySelector('.recent-thumb'))
      .toHaveAttribute('data-sheets', '2');
    sample.unmount();

    const db = await getDatabase();
    await Promise.all([40, 41].map((numPages) => db.put('documents', {
      id: String(numPages), name: `Pages-${numPages}.pdf`, size: 111, numPages, lastPage: 1, lastOpenedAt: numPages,
    })));
    render(<ReaderProvider><WelcomeScreen openPicker={vi.fn()} dragging={false} /></ReaderProvider>);
    for (const [pages, sheets] of [[40, 2], [41, 3]]) {
      const row = await screen.findByRole('button', { name: `Resume Pages-${pages}.pdf, page 1` });
      expect(row.querySelector('.recent-thumb')).toHaveAttribute('data-sheets', String(sheets));
    }
  });
});

function recordUndoableToast(history: HistoryActions) {
  history.record('doc', { labelKey: 'history.undoAction', undo() {}, redo() {} },
    { toast: { key: 'history.undoAction', undoable: true } });
}

function advance(ms: number) {
  act(() => { vi.advanceTimersByTime(ms); });
}

describe('Phase 17 toast timing', () => {
  it('resumes the remaining duration after repeated pauses and starts replacements fresh', () => {
    vi.useFakeTimers();
    const history = createHistoryStore();
    recordUndoableToast(history);
    advance(1000);
    history.pauseToast();
    history.pauseToast();
    advance(5000);
    expect(history.getSnapshot().toast).toBeDefined();
    history.resumeToast();
    advance(2000);
    history.pauseToast();
    advance(5000);
    history.resumeToast();
    advance(1999);
    expect(history.getSnapshot().toast).toBeDefined();
    advance(1);
    expect(history.getSnapshot().toast).toBeUndefined();

    recordUndoableToast(history);
    advance(3000);
    history.pauseToast();
    recordUndoableToast(history);
    advance(4999);
    expect(history.getSnapshot().toast).toBeDefined();
    advance(1);
    expect(history.getSnapshot().toast).toBeUndefined();
    history.dispose();
  });

  it('renders a timer only for an undoable toast and pauses for hover and keyboard focus independently', () => {
    vi.useFakeTimers();
    let history!: HistoryActions;
    function Harness() {
      history = useOptionalHistoryActions()!;
      return <ToastHost />;
    }
    const { container } = render(<HistoryProvider><Harness /></HistoryProvider>);
    act(() => { history.showToast({ key: 'history.undoAction' }); });
    expect(container.querySelector('.toast-timer')).toBeNull();
    act(() => recordUndoableToast(history));
    const toast = container.querySelector('.history-toast-host')!;
    expect(toast.querySelector('.toast-status-icon')).toHaveAttribute('aria-hidden', 'true');
    expect(toast.querySelector('.toast-timer')).toHaveAttribute('aria-hidden', 'true');
    advance(1250);
    fireEvent.mouseEnter(toast);
    const undo = screen.getByRole('button', { name: 'Undo' });
    act(() => { undo.focus(); });
    fireEvent.mouseLeave(toast);
    advance(5000);
    expect(history.getSnapshot().toast).toBeDefined();
    act(() => { screen.getByRole('button', { name: 'Dismiss message' }).focus(); });
    advance(5000);
    expect(history.getSnapshot().toast).toBeDefined();
    act(() => { (document.activeElement as HTMLElement).blur(); });
    advance(3749);
    expect(history.getSnapshot().toast).toBeDefined();
    advance(1);
    expect(history.getSnapshot().toast).toBeUndefined();
  });
});

it('shows folios outside their page surfaces and refreshes the DOM timer without rendering pages again', async () => {
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', viewMode: 'double', doublePageCover: false });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  paint.page.mockClear();
  render(<App />);
  const reader = await openPdf();
  const slots = reader.querySelectorAll('.pdf-page-slot');
  expect(slots).toHaveLength(2);
  for (const [index, side] of ['left', 'right'].entries()) {
    const slot = slots[index];
    expect(slot).toHaveAttribute('data-spread-side', side);
    expect(slot.querySelector('.pdf-page .page-folio')).toBeNull();
    const folio = slot.querySelector('.pdf-page + .page-folio');
    expect(folio).toHaveAttribute('aria-hidden', 'true');
    expect(folio).toHaveTextContent(String(index + 1));
  }
  expect(paint.page).toHaveBeenCalled();
  paint.page.mockClear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  fireEvent.scroll(reader);
  expect(reader).toHaveAttribute('data-folio-visible', 'true');
  advance(1000);
  fireEvent.scroll(reader);
  advance(DURATION.folioHold - 1);
  expect(reader).toHaveAttribute('data-folio-visible', 'true');
  advance(1);
  expect(reader).not.toHaveAttribute('data-folio-visible');
  expect(paint.page).not.toHaveBeenCalled();
});

it.each([false, true])('shows selection and link tails only outside compact mode (%s)', async (compact) => {
  setTouch(compact);
  await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
  const anchor = { left: 20, top: 200, width: 40, height: 16, right: 60, bottom: 216 };
  function SelectText() {
    const translation = useTranslationActions();
    return <>
      <button type="button" onClick={() => translation.select({
        text: 'ephemeral', cleanedText: 'ephemeral', isSingleWord: true, pageNumber: 1,
        anchorRect: anchor, normalizedRects: [], contextSentence: '',
      })}>Select text</button>
      <SelectionPopover documentId={1} layout="initial" />
    </>;
  }
  const hover: HoverPeek = {
    id: 'link', windowId: 'pane', docInstance: 1, subject: { kind: 'external', url: 'https://example.org' },
    anchor, trigger: 'focus',
  };
  const view = render(<TranslationProvider>
    <SelectText />
    <PeekCards opened={{ instance: 1 } as OpenDocument} windowId="pane" hover={hover} pinned={[]}
      paper="white" compact={compact} onJump={vi.fn()} />
  </TranslationProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Select text' }));
  await waitFor(() => expect(view.container.querySelector('.selection-popover')).toBeInTheDocument());
  for (const selector of ['.selection-popover', '.peek-card']) {
    const card = view.container.querySelector(selector);
    expect(card).toBeInTheDocument();
    const tail = card?.querySelector('.popover-tail');
    if (compact) expect(tail).toBeNull();
    else {
      expect(tail).toHaveAttribute('aria-hidden', 'true');
      expect(card?.getAttribute('data-placement')).toMatch(/^(above|below)$/);
    }
  }
});

it('keeps the details on their material and motion tokens', async () => {
  const css = (file: string) => readFile(resolve('src', file), 'utf8');
  const [app, annotations, palette, tokens] = await Promise.all([
    css('styles/app.css'), css('styles/annotations.css'), css('components/layout/CommandPalette.css'),
    css('styles/tokens.css'),
  ]);
  expect(app).toMatch(/\.action-kbd[^{}]+\{[^}]*background:\s*var\(--keycap\)[^}]*box-shadow:\s*var\(--keycap-edge\)/);
  expect(tokens).toMatch(/--focus-ring-shadow:\s*var\(--focus-ring-layers\),\s*var\(--accent-glow\)/);
  expect(app).toMatch(/\.pill-divider\s*\{[^}]*var\(--engrave-dark\)[^}]*var\(--engrave-rule-v\)/);
  expect(annotations).toMatch(/\.toolbar-divider\s*\{[^}]*var\(--engrave-dark\)/);
  expect(palette).toMatch(/\.palette-footer::before\s*\{[^}]*var\(--engrave-dark\)[^}]*var\(--engrave-rule-h\)/);
  expect(app).toMatch(/\.button\.primary\s*\{[^}]*background:\s*var\(--accent-material\)/);
  expect(app).toMatch(/\[data-lamp\]\s*\{[^}]*--desk-light-stop:\s*140px[^}]*--desk-vignette-opacity/);
  expect(tokens).toContain('@property --desk-light-stop');
  expect(tokens).toContain('@property --desk-vignette-opacity');
});

it('emits the illustration geometry and styles only in lazy chunks, within the entry CSS budget', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'lexipdf-details-'));
  try {
    await promisify(execFile)(process.execPath, [
      resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', outDir, '--emptyOutDir',
    ], { timeout: 30_000, env: { ...process.env, NODE_ENV: 'production' } });
    const [html, serviceWorker, assets] = await Promise.all([
      readFile(join(outDir, 'index.html'), 'utf8'),
      readFile(join(outDir, 'sw.js'), 'utf8'),
      readdir(join(outDir, 'assets')),
    ]);
    const illustrations = assets.filter((name) => /^EmptyIllustrations-.*\.(js|css)$/.test(name));
    expect(illustrations.map((name) => name.split('.').at(-1)).sort()).toEqual(['css', 'js']);
    const coreAssets: string[] = JSON.parse(serviceWorker.match(/const CORE_ASSETS = (\[[\s\S]*?\]);/)![1]);
    for (const asset of illustrations) {
      expect(html).not.toContain(asset);
      expect(coreAssets).not.toContain(`./assets/${asset}`);
    }
    const shellCode = await Promise.all(coreAssets.filter((name) => /\.(js|css)$/.test(name))
      .map((name) => readFile(join(outDir, name), 'utf8')));
    expect(shellCode.join('\n')).not.toMatch(/--illus-(paper|accent|shadow)|data-illustration/);
    // Phase 18: the motif tiles and the drawn-motion vocabulary ship in a lazy chunk, never in the shell.
    expect(shellCode.join('\n')).not.toMatch(/--motif-endpaper-lattice|@keyframes m-draw/);
    const cssAssets = assets.filter((name) => name.endsWith('.css'));
    const ornamentCss = (await Promise.all(cssAssets.map(async (name) => [name, await readFile(join(outDir, 'assets', name), 'utf8')] as const)))
      .filter(([, text]) => text.includes('--motif-endpaper-lattice'));
    expect(ornamentCss).toHaveLength(1);
    expect(ornamentCss[0][1]).toContain('@keyframes m-draw');
    expect(coreAssets).not.toContain(`./assets/${ornamentCss[0][0]}`);
    const [css, js] = await Promise.all(['.css', '.js'].map((ext) =>
      readFile(join(outDir, 'assets', illustrations.find((asset) => asset.endsWith(ext))!), 'utf8')));
    expect(css).toContain('.illustrated-empty');
    const variants = [...js.matchAll(/name:\s*["'\x60](bookmarks|buffers|notes|outline|search)["'\x60]/g)];
    expect(variants.map(([, name]) => name).sort()).toEqual(['bookmarks', 'buffers', 'notes', 'outline', 'search']);
    const entryCss = coreAssets.find((name) => /^\.\/assets\/index-.*\.css$/.test(name));
    expect(entryCss).toBeDefined();
    const mainCss = await readFile(join(outDir, entryCss!));
    // Ratchet below the plan's D10 budget (136.7 kB). Raised from 133 kB in Phase 18 for the hit-target tokens and rule
    // (§4.4), the motif inks per theme and the ornament base styles; motion vocabulary and tiles stay in a lazy chunk.
    expect(mainCss.byteLength).toBeLessThanOrEqual(135_200);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}, 40_000);
