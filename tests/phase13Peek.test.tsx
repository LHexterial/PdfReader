// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkLayer } from '../src/components/viewer/LinkLayer';
import PeekCards from '../src/components/viewer/PeekCard';
import { PeekHost } from '../src/components/viewer/PeekHost';
import type { PdfPageLink } from '../src/core/pdf/links';
import pageRenderCache from '../src/core/pdf/pageRenderCache';
import type { PageRenderKey } from '../src/core/pdf/pageRenderCache';
import { PEEK_RENDER_PRIORITY, PeekBitmapCache, peekBitmapCache, renderPeek, renderPeekPage } from '../src/core/pdf/peekRender';
import { getReferenceIndex } from '../src/core/pdf/referenceIndex';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import {
  clearPeeks, getPeekState, keepPeek, MAX_PINNED_PEEKS, PEEK_CLOSE_DELAY_MS, PEEK_HOVER_DELAY_MS, PEEK_LONG_PRESS_MS,
  peekCardDomId, pinPeek, resetPeeksForTests, schedulePeekClose, showPeek, usePeekState,
} from '../src/store/usePeekStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { ReaderPreferences } from '../src/types';

const anchor = { left: 100, top: 100, right: 140, bottom: 112, width: 40, height: 12 };
const internalLink: PdfPageLink = {
  id: 'cite', kind: 'internal', pageNumber: 9, rect: { x: 0.1, y: 0.1, width: 0.1, height: 0.02 },
  target: { pageNumber: 9, top: 0.4 },
};
const externalLink: PdfPageLink = {
  id: 'web', kind: 'external', url: 'https://arxiv.org/abs/1706.03762', rect: { x: 0.1, y: 0.2, width: 0.2, height: 0.02 },
};

function renderLinks(preferences: Partial<ReaderPreferences> = {}, children?: ReactNode, links = [internalLink, externalLink]) {
  pageRenderCache.setLinks(7, 1, links);
  const goToPage = vi.fn();
  const store = { state: { preferences: { ...DEFAULT_PREFERENCES, ...preferences } }, goToPage };
  const doc = { getPage: vi.fn() } as unknown as PDFDocumentProxy;
  const view = render(<ReaderContext.Provider value={store as unknown as ReaderStoreValue}>
    <LinkLayer doc={doc} docInstance={7} pageNumber={1} rotation={0} windowId="pane-a" />
    {children}
  </ReaderContext.Provider>);
  const [internal, external] = view.container.querySelectorAll<HTMLElement>('.pdf-link-hotspot');
  return { ...view, internal, external, goToPage };
}

function pressEnter() {
  const target = document.activeElement!;
  const uncancelled = fireEvent.keyDown(target, { key: 'Enter' });
  // jsdom does not synthesize a control's default click on Enter.
  if (uncancelled && target.matches('button, a[href]')) fireEvent.click(target);
  return uncancelled;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetPeeksForTests();
});

afterEach(() => {
  cleanup();
  resetPeeksForTests();
  pageRenderCache.clearAll();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Phase 13 peek triggers on PDF links', () => {
  it('opens after 350ms of hover and survives the pointer crossing to the card', () => {
    const { internal } = renderLinks();
    fireEvent.pointerEnter(internal, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS - 1); });
    expect(getPeekState().hover).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(getPeekState().hover).toMatchObject({
      windowId: 'pane-a', docInstance: 7, trigger: 'pointer',
      subject: { kind: 'internal', target: { pageNumber: 9, top: 0.4 }, sourcePage: 1 },
    });

    // Leaving the link starts a 200ms close; reaching the card within it keeps the preview.
    fireEvent.pointerLeave(internal, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_CLOSE_DELAY_MS - 50); });
    act(() => keepPeek());
    act(() => { vi.advanceTimersByTime(PEEK_CLOSE_DELAY_MS * 2); });
    expect(getPeekState().hover).not.toBeNull();

    // Re-entering the same link does not re-create (and flash) the card.
    const { id } = getPeekState().hover!;
    fireEvent.pointerEnter(internal, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    expect(getPeekState().hover!.id).toBe(id);

    act(() => schedulePeekClose());
    act(() => { vi.advanceTimersByTime(PEEK_CLOSE_DELAY_MS); });
    expect(getPeekState().hover).toBeNull();
  });

  it('a quick pass over a link never opens a preview', () => {
    const { internal } = renderLinks();
    fireEvent.pointerEnter(internal, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(200); });
    fireEvent.pointerLeave(internal, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS * 2); });
    expect(getPeekState().hover).toBeNull();
  });

  it('anchors the open card to a second link with the same destination and keeps its id', () => {
    const { internal, container } = renderLinks({}, undefined, [internalLink, externalLink, { ...internalLink, id: 'cite-again' }]);
    const secondLink = container.querySelectorAll('.pdf-link-hotspot')[2];
    vi.spyOn(internal, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 40, 12));
    vi.spyOn(secondLink, 'getBoundingClientRect').mockReturnValue(new DOMRect(150, 200, 40, 12));
    fireEvent.pointerEnter(internal, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    const { id } = getPeekState().hover!;
    fireEvent.pointerLeave(internal, { pointerType: 'mouse' });
    fireEvent.pointerEnter(secondLink, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    expect(getPeekState().hover).toMatchObject({ id, anchor: { left: 150, top: 200 } });
  });

  it('long-press opens the preview without following the link; a short tap still jumps straight there', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, vibrate });
    const { internal, goToPage } = renderLinks();
    fireEvent.pointerDown(internal, { pointerType: 'touch', pointerId: 1, clientX: 20, clientY: 20 });
    act(() => { vi.advanceTimersByTime(PEEK_LONG_PRESS_MS); });
    expect(getPeekState().hover).toMatchObject({ trigger: 'touch' });
    expect(vibrate).toHaveBeenCalled();
    fireEvent.pointerUp(internal, { pointerType: 'touch', pointerId: 1 });
    fireEvent.click(internal);
    expect(goToPage).not.toHaveBeenCalled();

    act(() => clearPeeks());
    fireEvent.pointerDown(internal, { pointerType: 'touch', pointerId: 2, clientX: 20, clientY: 20 });
    act(() => { vi.advanceTimersByTime(120); });
    fireEvent.pointerUp(internal, { pointerType: 'touch', pointerId: 2 });
    fireEvent.click(internal);
    act(() => { vi.advanceTimersByTime(PEEK_LONG_PRESS_MS); });
    expect(getPeekState().hover).toBeNull();
    // The link's exact destination is passed on, not just its page.
    expect(goToPage).toHaveBeenCalledExactlyOnceWith(9, { x: 0, y: 0.4, width: 1, height: 0 }, undefined, undefined, 'pane-a');
  });

  it('a finger that moves (scrolling) cancels the long press', () => {
    const { internal } = renderLinks();
    fireEvent.pointerDown(internal, { pointerType: 'touch', pointerId: 3, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(internal, { pointerType: 'touch', pointerId: 3, clientX: 20, clientY: 40 });
    act(() => { vi.advanceTimersByTime(PEEK_LONG_PRESS_MS * 2); });
    expect(getPeekState().hover).toBeNull();
  });

  it('keyboard focus opens the preview after 350ms, describes the link, pins with P and closes with Esc', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext() as unknown as CanvasRenderingContext2D);
    const opened = { ...openedDoc(), instance: 7 };
    const onJump = vi.fn();
    const onToolbarClick = vi.fn();
    const { internal, goToPage } = renderLinks({}, <>
      <button type="button" onClick={onToolbarClick}>Zoom in</button>
      <LiveLinkPeek opened={opened} onJump={onJump} />
    </>);
    act(() => internal.focus());
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    expect(getPeekState().hover).toMatchObject({ trigger: 'focus' });
    expect(internal).toHaveAttribute('aria-describedby', peekCardDomId('pane-a'));
    expect(pressEnter()).toBe(true);
    expect(onJump).not.toHaveBeenCalled();
    expect(goToPage).toHaveBeenCalledOnce();

    act(() => { internal.blur(); internal.focus(); });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    act(() => screen.getByRole('button', { name: 'Zoom in' }).focus());
    expect(getPeekState().hover?.trigger).toBe('focus');
    expect(pressEnter()).toBe(true);
    expect(onToolbarClick).toHaveBeenCalledOnce();
    expect(onJump).not.toHaveBeenCalled();

    act(() => internal.focus());
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    fireEvent.keyDown(internal, { key: 'Escape' });
    expect(getPeekState().hover).toBeNull();

    act(() => { internal.blur(); internal.focus(); });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    fireEvent.keyDown(internal, { key: 'p' });
    expect(getPeekState().hover).toBeNull();
    expect(getPeekState().pinned).toEqual([expect.objectContaining({ windowId: 'pane-a', subject: expect.objectContaining({ kind: 'internal' }) })]);
    act(() => internal.blur());
    expect(internal).not.toHaveAttribute('aria-describedby');
  });

  it('shows only the URL for external links, and nothing at all when previews are turned off', () => {
    const { external, unmount } = renderLinks();
    fireEvent.pointerEnter(external, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS); });
    expect(getPeekState().hover?.subject).toEqual({ kind: 'external', url: 'https://arxiv.org/abs/1706.03762' });
    unmount();
    act(() => clearPeeks());

    const off = renderLinks({ ambience: { ...DEFAULT_AMBIENCE, peek: { enabled: false, textReferences: true } } });
    fireEvent.pointerEnter(off.internal, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(PEEK_HOVER_DELAY_MS * 2); });
    expect(getPeekState().hover).toBeNull();
    // With previews off the native tooltip comes back.
    expect(off.internal).toHaveAttribute('data-tip', 'Jump to page 9');
  });
});

describe('Phase 13 pinned previews', () => {
  const subject = (page: number) => ({ kind: 'internal' as const, target: { pageNumber: page }, sourcePage: 1 });

  it('keeps at most three per window, replacing the oldest, and isolates windows', () => {
    for (let page = 1; page <= MAX_PINNED_PEEKS + 1; page++) {
      showPeek({ windowId: 'a', docInstance: 1, subject: subject(page), anchor, trigger: 'pointer' });
      pinPeek({ x: 10, y: 10, width: 360 }, 1000 + page);
    }
    showPeek({ windowId: 'b', docInstance: 2, subject: subject(50), anchor, trigger: 'pointer' });
    pinPeek({ x: 10, y: 10, width: 9999 }, 5000);
    const { pinned } = getPeekState();
    expect(pinned.filter((item) => item.windowId === 'a').map((item) => item.subject.kind === 'internal' ? item.subject.target.pageNumber : undefined)).toEqual([2, 3, 4]);
    expect(pinned.filter((item) => item.windowId === 'b')).toEqual([expect.objectContaining({ width: 640 })]);
    clearPeeks('a');
    expect(getPeekState().pinned.map((item) => item.windowId)).toEqual(['b']);
  });

  it('external links can never be pinned', () => {
    showPeek({ windowId: 'a', docInstance: 1, subject: { kind: 'external', url: 'https://example.com/' }, anchor, trigger: 'pointer' });
    expect(pinPeek({ x: 0, y: 0, width: 300 })).toBeUndefined();
    expect(getPeekState().pinned).toEqual([]);
  });
});

function canvasContext() {
  return { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' };
}

function mockPeekDoc(pages = 20) {
  const render = vi.fn((_options: { canvas: HTMLCanvasElement }) => ({ promise: Promise.resolve(), cancel: vi.fn() }));
  const getPage = vi.fn(async () => ({
    rotate: 0,
    getViewport: ({ scale = 1 }: { scale?: number }) => ({ width: 600 * scale, height: 800 * scale }),
    render,
  }));
  return { doc: { numPages: pages, getPage } as unknown as PDFDocumentProxy, render, getPage };
}

function bitmap(width: number, height: number) {
  return { width, height, close: vi.fn() } as unknown as ImageBitmap;
}

const renderKey = (pageNumber: number): PageRenderKey => ({
  docInstance: 3, pageNumber, scaleKey: '1.500', rotation: 0, dpr: 2, suppressMarkupAnnotations: false,
});

describe('Phase 13 peek rendering', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it('renders into its own LRU at the lowest priority and never evicts visible page bitmaps', async () => {
    const context = canvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const visible = [1, 2, 3].map((page) => {
      const image = bitmap(1800, 2400);
      pageRenderCache.setBitmap(renderKey(page), image, 1800, 2400);
      return image;
    });
    const { doc, render } = mockPeekDoc();
    const cache = new PeekBitmapCache(8);
    const scheduled: number[] = [];
    const scheduler = {
      schedule: vi.fn((job: { getPriority: () => number; run: (signal: AbortSignal) => Promise<void> }) => {
        scheduled.push(job.getPriority());
        return { promise: job.run(new AbortController().signal), cancel: vi.fn() };
      }),
    };
    for (let page = 4; page <= 15; page++) {
      await renderPeek(doc, { pageNumber: page, top: 0.2, height: 0.4 }, 360, new AbortController().signal,
        { docInstance: 3, dpr: 2, cache, scheduler });
    }
    expect(render).toHaveBeenCalledTimes(12);
    expect(scheduled.every((priority) => priority === PEEK_RENDER_PRIORITY)).toBe(true);
    expect(cache.size).toBe(8);
    for (const [index, image] of visible.entries()) {
      expect(pageRenderCache.hasBitmap(renderKey(index + 1))).toBe(true);
      expect(image.close).not.toHaveBeenCalled();
    }

    // A page already on screen is cropped from its cached bitmap instead of being rendered again.
    const band = await renderPeek(doc, { pageNumber: 2, top: 0.25, height: 0.5 }, 360, new AbortController().signal,
      { docInstance: 3, dpr: 2, cache, scheduler });
    expect(render).toHaveBeenCalledTimes(12);
    // Halved on the way down: one step from 1,800 to 720 px leaves broken letters in Firefox and WebKit.
    expect(context.drawImage).toHaveBeenCalledWith(visible[1], 0, 0, 1800, 2400, 0, 0, 900, 1200);
    expect(context.drawImage).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), 0, 0, 900, 1200, 0, 0, 720, 960);
    expect([band.width, band.height]).toEqual([720, 480]);
    expect(cache.size).toBe(8);
  });

  it('caps the preview raster and stops when cancelled', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext() as unknown as CanvasRenderingContext2D);
    const { doc } = mockPeekDoc();
    const cache = new PeekBitmapCache(8);
    const page = await renderPeekPage(doc, 1, 640, new AbortController().signal, { docInstance: 4, dpr: 8, cache });
    expect(page.width * page.height).toBeLessThanOrEqual(16_777_216 / 8 + page.width);
    const controller = new AbortController();
    controller.abort();
    await expect(renderPeekPage(doc, 2, 360, controller.signal, { docInstance: 4, cache }))
      .rejects.toMatchObject({ name: 'AbortException' });
  });

  it('rejects an invalid width and releases the scratch canvas when a completed render is aborted', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext() as unknown as CanvasRenderingContext2D);
    const { doc, getPage, render } = mockPeekDoc();
    const controller = new AbortController();
    const cache = new PeekBitmapCache();
    await expect(renderPeekPage(doc, 1, 0, controller.signal, { docInstance: 4, cache }))
      .rejects.toThrow('Peek width must be positive');
    expect(getPage).not.toHaveBeenCalled();

    const scheduler = {
      schedule: (job: { run: (signal: AbortSignal) => Promise<void> }) => ({
        promise: job.run(new AbortController().signal).then(() => controller.abort()), cancel: vi.fn(),
      }),
    };
    await expect(renderPeekPage(doc, 1, 360, controller.signal, { docInstance: 4, cache, scheduler }))
      .rejects.toMatchObject({ name: 'AbortException' });
    const { canvas } = render.mock.calls[0][0];
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
    expect(cache.size).toBe(0);
  });

  it('clears cached previews and aborts an in-flight reference index for the cleared document only', async () => {
    const canvas = document.createElement('canvas');
    const otherCanvas = document.createElement('canvas');
    peekBitmapCache.set('cleared', 13, { canvas, width: canvas.width, height: canvas.height });
    peekBitmapCache.set('other', 14, { canvas: otherCanvas, width: otherCanvas.width, height: otherCanvas.height });
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    let finishRead!: (value: { items: unknown[] }) => void;
    const content = new Promise<{ items: unknown[] }>((resolve) => { finishRead = resolve; });
    const getTextContent = () => { markStarted(); return content; };
    const doc = { numPages: 1, getPage: async () => ({ view: [0, 0, 600, 800], getTextContent }) } as unknown as PDFDocumentProxy;
    const index = getReferenceIndex(doc, 13);
    await started;

    pageRenderCache.clearDocument(13);
    expect(peekBitmapCache.get('cleared')).toBeUndefined();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
    expect(peekBitmapCache.get('other')?.canvas).toBe(otherCanvas);
    finishRead({ items: [] });
    await expect(index).rejects.toMatchObject({ name: 'AbortError' });
    const restarted = getReferenceIndex(doc, 13);
    expect(restarted).not.toBe(index);
    await expect(restarted).resolves.toMatchObject({ size: 0 });
    pageRenderCache.clearAll();
    expect(peekBitmapCache.size).toBe(0);
  });
});

function openedDoc(): OpenDocument {
  const { doc } = mockPeekDoc(12);
  return {
    instance: 5, pdfDoc: doc, rawBytes: new Uint8Array(),
    docMeta: { id: 'doc', name: 'paper.pdf', size: 1, lastPage: 1, numPages: 12, lastOpenedAt: 1 },
    pages: Array.from({ length: 12 }, () => ({ width: 600, height: 800, rotation: 0 })),
    outline: [{ id: 'o1', title: 'Results', pageNumber: 8, items: [] }],
  };
}

function LiveLinkPeek({ opened, onJump }: Pick<Parameters<typeof PeekCards>[0], 'opened' | 'onJump'>) {
  const { hover, pinned } = usePeekState();
  return <PeekCards opened={opened} windowId="pane-a" hover={hover} pinned={pinned} paper="light" compact={false}
    onJump={onJump} />;
}

it.each(['PDF link', 'text reference'])('handles P and Enter for a hovered %s while focus stays elsewhere', async (source) => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext() as unknown as CanvasRenderingContext2D);
  const opened = { ...openedDoc(), instance: 7 };
  const onJump = vi.fn();
  const onToolbarClick = vi.fn();
  const onToolbarKeyDown = vi.fn();
  const { internal } = renderLinks({}, <>
    <input aria-label="Search text" />
    <button type="button" onClick={onToolbarClick} onKeyDown={onToolbarKeyDown}>Zoom in</button>
    <LiveLinkPeek opened={opened} onJump={onJump} />
  </>);
  const target = internalLink.target!;
  const hover = async () => {
    if (source === 'PDF link') {
      fireEvent.pointerEnter(internal, { pointerType: 'mouse' });
    } else {
      act(() => showPeek({ windowId: 'pane-a', docInstance: 7, anchor, trigger: 'pointer',
        subject: { kind: 'internal', target, sourcePage: 1, label: 'Figure 3' } }));
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(PEEK_HOVER_DELAY_MS); });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  };
  await hover();
  const input = screen.getByRole('textbox', { name: 'Search text' });
  act(() => input.focus());
  expect(fireEvent.keyDown(input, { key: 'p' })).toBe(true);
  expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true);
  expect(getPeekState().pinned).toHaveLength(0);
  expect(onJump).not.toHaveBeenCalled();
  act(() => input.blur());
  expect(document.activeElement).toBe(document.body);
  expect(fireEvent.keyDown(document.body, { key: 'P', ctrlKey: true })).toBe(true);
  expect(getPeekState().pinned).toHaveLength(0);
  expect(fireEvent.keyDown(document.body, { key: 'P' })).toBe(false);
  expect(getPeekState().pinned).toHaveLength(1);

  await hover();
  act(() => screen.getByRole('button', { name: 'Pin' }).focus());
  expect(pressEnter()).toBe(true);
  expect(getPeekState().pinned).toHaveLength(2);
  expect(onJump).not.toHaveBeenCalled();

  const toolbar = screen.getByRole('button', { name: 'Zoom in' });
  act(() => toolbar.focus());
  await hover();
  expect(document.activeElement).toBe(toolbar);
  expect(pressEnter()).toBe(false);
  expect(onToolbarKeyDown).not.toHaveBeenCalled();
  expect(onToolbarClick).not.toHaveBeenCalled();
  expect(onJump).toHaveBeenCalledExactlyOnceWith(target);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

describe('Phase 13 peek cards', () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext() as unknown as CanvasRenderingContext2D);
  });

  it('shows page, section, jump and pin; jump closes the card and pin turns it into a floating window', async () => {
    const opened = openedDoc();
    const onJump = vi.fn();
    showPeek({
      windowId: 'w', docInstance: 5, anchor, trigger: 'pointer',
      subject: { kind: 'internal', target: { pageNumber: 9, top: 0.3 }, sourcePage: 1, label: 'Figure 3' },
    });
    const hover = getPeekState().hover!;
    const view = render(<PeekCards opened={opened} windowId="w" hover={hover} pinned={[]} paper="light" compact={false}
      onJump={onJump} />);
    const card = screen.getByRole('dialog');
    expect(card).toHaveAttribute('id', peekCardDomId('w'));
    expect(card).toHaveTextContent('Figure 3 · Page 9');
    expect(card).toHaveTextContent('Results');
    fireEvent.click(screen.getByRole('button', { name: /Jump/ }));
    expect(onJump).toHaveBeenCalledWith({ pageNumber: 9, top: 0.3 });
    expect(getPeekState().hover).toBeNull();

    act(() => {
      showPeek({ windowId: 'w', docInstance: 5, anchor, trigger: 'pointer', subject: hover.subject });
    });
    view.rerender(<PeekCards opened={opened} windowId="w" hover={getPeekState().hover} pinned={[]} paper="light"
      compact={false} onJump={onJump} />);
    fireEvent.click(screen.getByRole('button', { name: /Pin/ }));
    expect(getPeekState().pinned).toHaveLength(1);
    view.rerender(<PeekCards opened={opened} windowId="w" hover={null} pinned={getPeekState().pinned} paper="night"
      compact={false} onJump={onJump} />);
    const pinned = await screen.findByRole('region', { name: /Figure 3/ });
    expect(pinned).toHaveAttribute('data-paper', 'night');
    fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(getPeekState().pinned).toEqual([]);
  });

  it('external cards show the domain and full URL without touching the document', () => {
    const opened = openedDoc();
    showPeek({ windowId: 'w', docInstance: 5, anchor, trigger: 'pointer', subject: { kind: 'external', url: 'https://evil.example.net/login?next=x' } });
    render(<PeekCards opened={opened} windowId="w" hover={getPeekState().hover} pinned={[]} paper="light" compact={false}
      onJump={vi.fn()} />);
    const card = screen.getByRole('tooltip');
    expect(card).toHaveTextContent('evil.example.net');
    expect(card).toHaveTextContent('https://evil.example.net/login?next=x');
    expect(opened.pdfDoc.getPage).not.toHaveBeenCalled();
  });

  it('places a tall external card above its anchor with room for the whole URL', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(168);
    const top = window.innerHeight - 48;
    showPeek({
      windowId: 'w', docInstance: 5, anchor: { ...anchor, top, bottom: top + 12 }, trigger: 'pointer',
      subject: { kind: 'external', url: `https://example.net/${'long-segment/'.repeat(30)}` },
    });
    render(<PeekCards opened={openedDoc()} windowId="w" hover={getPeekState().hover} pinned={[]} paper="light" compact={false}
      onJump={vi.fn()} />);
    expect(screen.getByRole('tooltip')).toHaveStyle({ top: `${top - 8 - 168}px` });
  });

  it('the host loads the card chunk only once a preview opens, and only for its own window', async () => {
    const opened = openedDoc();
    const view = render(<div className="app-shell">
      <PeekHost opened={opened} windowId="left" paper="light" compact={false} onJump={vi.fn()} />
    </div>);
    expect(document.querySelector('.peek-card')).toBeNull();
    act(() => {
      showPeek({ windowId: 'right', docInstance: 5, anchor, trigger: 'pointer', subject: { kind: 'external', url: 'https://example.com/' } });
    });
    expect(document.querySelector('.peek-card')).toBeNull();
    act(() => {
      showPeek({ windowId: 'left', docInstance: 5, anchor, trigger: 'pointer', subject: { kind: 'external', url: 'https://example.com/' } });
    });
    expect(await screen.findByRole('tooltip')).toBeInTheDocument();
    expect(view.container.querySelector('.app-shell .peek-card')).not.toBeNull();
    view.unmount();
    expect(getPeekState().hover).toBeNull();
  });
});
