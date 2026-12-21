// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { AnnotationLayer } from '../src/components/viewer/AnnotationLayer';
import type { PdfViewer } from '../src/components/viewer/PdfViewer';
import { resetScrollActivity } from '../src/components/viewer/scrollActivity';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import { annotationStorage, getDatabase } from '../src/core/storage/db';
import { sha256 } from '../src/utils/sha256';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { runMenuAction } from './shellHelpers';

const destroyed = vi.fn();
let delayLoad: ((seed: number) => Promise<void> | undefined) | undefined;

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: (bytes: Uint8Array) => ({
    promise: Promise.resolve(delayLoad?.(bytes[0])).then(() => ({
      numPages: 5,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    })),
    destroy: async () => { destroyed(bytes[0]); },
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: ({ opened, windowId, isActiveWindow, windowState }: ComponentProps<typeof PdfViewer>) => (
    <main className="reader-scroll" tabIndex={0} aria-label="PDF pages" data-window-id={windowId}
      data-active-window={isActiveWindow || undefined} data-instance={opened.instance} data-doc={opened.docMeta.name}
      data-rotation={windowState?.preferences?.rotation}>
      <div className="pdf-page" data-page-number="1">
        <div className="textLayer"><span>The architecture is robust.</span></div>
        <AnnotationLayer documentId={opened.docMeta.id} pageNumber={1} rotation={0} />
      </div>
    </main>
  ),
}));

let touch: boolean;

beforeEach(async () => {
  touch = false;
  delayLoad = undefined;
  destroyed.mockClear();
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: touch && query === '(pointer: coarse)', media: query }));
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('annotations')]);
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  resetScrollActivity();
  pageRenderCache.clearAll();
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openPdf(name: string, seed: number) {
  const bytes = new Uint8Array([seed]);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await waitFor(() => expect(document.querySelector('.reader-scroll[data-active-window="true"]'))
    .toHaveAttribute('data-doc', name));
}

const toolbar = () => within(screen.getByRole('banner'));
const panes = () => screen.getAllByRole('region', { name: /PDF window for/ });
const reader = (pane: HTMLElement) => within(pane).getByRole('main', { name: 'PDF pages' });

it('blocks modified wheel on reader chrome while the workspace is open', async () => {
  const { container } = render(<App />);
  const topBar = screen.getByRole('banner');
  const zoom = { ctrlKey: true, deltaY: -120 };
  expect(fireEvent.wheel(topBar, zoom)).toBe(true);

  await openPdf('Alpha.pdf', 101);
  runMenuAction('Split vertically');
  await screen.findByRole('complementary', { name: 'Document navigation' });
  await screen.findByRole('complementary', { name: 'Reader inspector' });
  for (const selector of ['.top-bar', '.window-winbar', '.split-divider', '.left-sidebar', '.right-inspector']) {
    const chrome = container.querySelector(`.app-shell ${selector}`)!;
    expect(fireEvent.wheel(chrome, zoom)).toBe(false);
    expect(fireEvent.wheel(chrome, { metaKey: true, deltaY: -120 })).toBe(false);
    expect(fireEvent.wheel(chrome, { deltaY: 80 })).toBe(true);
  }

  fireEvent.click(toolbar().getByRole('button', { name: 'LexiPDF' }));
  expect(fireEvent.wheel(topBar, zoom)).toBe(true);
});

it('splits one PDF into independent panes, resizes nested dividers, and keeps the layout in Focus mode', async () => {
  const { container } = render(<App />);
  await openPdf('Alpha.pdf', 101);
  expect(container.querySelector('.workspace > .reader-scroll')).toBeInTheDocument();
  expect(container.querySelector('.window-winbar')).toBeNull();
  runMenuAction('Split vertically');
  const [first, second] = panes();
  expect(reader(first).dataset.instance).toBe(reader(second).dataset.instance);
  expect(reader(first).dataset.windowId).not.toBe(reader(second).dataset.windowId);
  expect(second).toHaveAttribute('data-active', 'true');
  const pageInput = toolbar().getByRole('textbox', { name: 'Page number' });
  fireEvent.change(pageInput, { target: { value: '3' } });
  fireEvent.submit(pageInput.closest('form')!);
  runMenuAction('Rotate clockwise');
  expect(second.querySelector('.window-page')).toHaveTextContent('3 / 5');
  expect(first.querySelector('.window-page')).toHaveTextContent('1 / 5');
  expect(reader(second)).toHaveAttribute('data-rotation', '90');
  expect(reader(first)).toHaveAttribute('data-rotation', '0');
  fireEvent.wheel(reader(first));
  expect(second).toHaveAttribute('data-active', 'true');
  expect(pageInput).toHaveValue('3');

  const divider = screen.getByRole('separator', { name: 'Resize split' });
  vi.spyOn(divider.parentElement!, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 400, 400));
  fireEvent.pointerDown(divider, { button: 0, pointerId: 1, clientX: 300 });
  fireEvent.pointerMove(document, { pointerId: 2, clientX: 450 });
  expect(divider).toHaveAttribute('aria-valuenow', '50');
  fireEvent.pointerMove(document, { pointerId: 1, clientX: 380 });
  fireEvent.pointerUp(document, { pointerId: 1 });
  expect(divider).toHaveAttribute('aria-valuenow', '70');
  fireEvent.keyDown(divider, { key: 'ArrowLeft' });
  expect(divider).toHaveAttribute('aria-valuenow', '65');
  fireEvent.keyDown(divider, { key: 'End' });
  expect(divider).toHaveAttribute('aria-valuenow', '82');
  fireEvent.doubleClick(divider);
  expect(divider).toHaveAttribute('aria-valuenow', '50');

  fireEvent.keyDown(document, { key: 'f', shiftKey: true });
  expect(screen.queryByRole('banner')).toBeNull();
  expect(screen.getByRole('navigation', { name: 'Open documents' })).toBeVisible();
  fireEvent.keyDown(document, { key: 'w', altKey: true });
  fireEvent.keyDown(document, { key: 's' });
  expect(panes()).toHaveLength(3);
  const stackedDivider = screen.getAllByRole('separator', { name: 'Resize split' })
    .find((handle) => handle.getAttribute('aria-orientation') === 'horizontal')!;
  fireEvent.keyDown(stackedDivider, { key: 'ArrowDown' });
  expect(stackedDivider).toHaveAttribute('aria-valuenow', '55');
  fireEvent.keyDown(stackedDivider, { key: '0' });
  expect(stackedDivider).toHaveAttribute('aria-valuenow', '50');
  fireEvent.click(within(panes()[0]).getByRole('button', { name: 'Split horizontally' }));
  expect(panes()).toHaveLength(4);
  expect(screen.getAllByRole('button', { name: 'Split vertically' }).every((button) => button.hasAttribute('disabled'))).toBe(true);

  act(() => {
    touch = true;
    window.dispatchEvent(new Event('resize'));
  });
  expect(container.querySelector('.workspace > .reader-scroll[data-active-window="true"]')).toBeInTheDocument();
  expect(container.querySelectorAll('.window-winbar')).toHaveLength(0);
  expect(screen.queryByRole('separator', { name: 'Resize split' })).toBeNull();
  act(() => {
    touch = false;
    window.dispatchEvent(new Event('resize'));
  });
  expect(panes()).toHaveLength(4);
  for (let remaining = 4; remaining > 1; remaining--) {
    fireEvent.click(within(panes()[0]).getByRole('button', { name: 'Close window' }));
  }
  expect(container.querySelector('.workspace > .reader-scroll')).toBeInTheDocument();
  expect(container.querySelector('.window-winbar')).toBeNull();
});

it('keeps a fresh selection when its pane takes focus and dismisses it only on its own scroll', async () => {
  render(<App />);
  await openPdf('Alpha.pdf', 101);
  runMenuAction('Split vertically');
  await openPdf('Beta.pdf', 102);
  const alpha = reader(screen.getByRole('region', { name: 'PDF window for Alpha.pdf' }));
  const beta = reader(screen.getByRole('region', { name: 'PDF window for Beta.pdf' }));
  const tab = (name: string) => screen.getByRole('tab', { name }).closest('.document-tab');
  expect(beta).toHaveAttribute('data-active-window', 'true');
  expect(tab('Alpha.pdf')).toHaveAttribute('data-in-window', 'true');

  const text = within(alpha).getByText('The architecture is robust.');
  vi.spyOn(text.closest('.pdf-page')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 500));
  expect(fireEvent.pointerDown(text, { button: 0, pointerId: 1 })).toBe(true);
  expect(alpha).toHaveAttribute('data-active-window', 'true');
  expect(tab('Beta.pdf')).toHaveAttribute('data-in-window', 'true');
  const range = document.createRange();
  range.setStart(text.firstChild!, 4);
  range.setEnd(text.firstChild!, 16);
  Object.assign(range, { getClientRects: () => [new DOMRect(100, 100, 70, 15)] });
  // jsdom parks a selection on the More button when focus returns to it; addRange() is a no-op while one exists.
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  fireEvent.pointerUp(text, { button: 0, pointerId: 1 });

  const popover = await screen.findByRole('region', { name: 'Selected text translation' });
  expect(popover).toBeVisible();
  beta.scrollTop = 100;
  fireEvent.scroll(beta);
  expect(popover).toBeVisible();
  alpha.scrollTop = 32;
  fireEvent.scroll(alpha);
  expect(popover).not.toBeInTheDocument();
});

it('shows only the active document’s annotations and dismisses the card when that pane scrolls', async () => {
  await annotationStorage.save({
    id: 'beta-note', documentId: await sha256(new Uint8Array([102])), pageNumber: 1, kind: 'note', color: 'amber',
    rects: [{ x: .25, y: .25, width: 0, height: 0 }], quote: '', comment: 'Beta notes', createdAt: 1, updatedAt: 1,
  });
  render(<App />);
  await openPdf('Alpha.pdf', 101);
  runMenuAction('Split vertically');
  await openPdf('Beta.pdf', 102);
  const alpha = reader(screen.getByRole('region', { name: 'PDF window for Alpha.pdf' }));
  const beta = reader(screen.getByRole('region', { name: 'PDF window for Beta.pdf' }));
  const marker = await within(beta).findByRole('button', { name: 'Edit sticky note' });
  expect(within(alpha).queryByRole('button', { name: 'Edit sticky note' })).toBeNull();
  fireEvent.click(marker);
  const card = await screen.findByRole('region', { name: 'Annotation actions' });
  alpha.scrollTop = 100;
  fireEvent.scroll(alpha);
  expect(card).toBeVisible();
  beta.scrollTop = 100;
  fireEvent.scroll(beta);
  expect(card).not.toBeInTheDocument();
  fireEvent.pointerDown(alpha, { button: 0 });
  expect(marker).not.toBeInTheDocument();
});

it('hydrates an evicted tab in a background pane without replacing the focused PDF', async () => {
  render(<App />);
  await openPdf('Alpha.pdf', 101);
  runMenuAction('Split vertically');
  await openPdf('Beta.pdf', 102);
  await openPdf('Gamma.pdf', 103);
  await openPdf('Delta.pdf', 104);
  await waitFor(() => expect(destroyed).toHaveBeenCalledWith(102));
  let finishLoad!: () => void;
  const load = new Promise<void>((resolve) => { finishLoad = resolve; });
  delayLoad = (seed) => seed === 102 ? load : undefined;
  fireEvent.click(screen.getByRole('button', { name: 'Close Alpha.pdf' }));
  const beta = screen.getByRole('region', { name: 'PDF window for Beta.pdf' });
  expect(beta.querySelector('.viewer-wait')).toHaveAttribute('aria-busy', 'true');
  const delta = reader(screen.getByRole('region', { name: 'PDF window for Delta.pdf' }));
  expect(delta).toHaveAttribute('data-active-window', 'true');
  await act(async () => { finishLoad(); });
  await within(beta).findByRole('main', { name: 'PDF pages' });
  expect(delta).toHaveAttribute('data-active-window', 'true');
});
