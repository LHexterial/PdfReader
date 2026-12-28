// @vitest-environment jsdom
// A reply written on a study sheet, in the whole app against a mock service (Phase 33 WP6).

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { createSamplePdf } from './fixtures/samplePdf';
import { getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { flushSheets } from '../src/core/sheet/storage';
import { book, hideSheet, showPage } from '../src/core/notebook/storage';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { initialState } from '../src/store/readerState';
import { sheetSession } from '../src/store/sheetSession';
import { sha256 } from '../src/utils/sha256';
import { closeSettings } from './shellHelpers';

const pdf = vi.hoisted(() => ({
  pages: 2, visible: vi.fn(), offscreen: vi.fn(), getTextContent: vi.fn(),
}));
vi.mock('pdfjs-dist', () => ({
  TextLayer: class {
    container: HTMLDivElement;
    constructor({ container }: { container: HTMLDivElement }) { this.container = container; }
    render() {
      const span = document.createElement('span');
      span.textContent = 'The sequence remains stable.';
      this.container.append(span);
      return Promise.resolve();
    }
    cancel() {}
  },
}));
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: pdf.pages,
      getOutline: async () => null,
      getPage: async (num: number) => ({
        rotate: 0,
        getViewport: ({ scale, rotation = 0 }: { scale: number; rotation?: number }) => ({
          width: 600 * scale, height: 800 * scale, rotation, scale, userUnit: 1, viewBox: [0, 0, 600, 800],
          convertToViewportPoint: (x: number, y: number) => [x * scale, (800 - y) * scale],
        }),
        getTextContent: () => pdf.getTextContent(num),
        streamTextContent: () => new ReadableStream(),
        getAnnotations: async () => [],
        render: ({ canvas }: { canvas: HTMLCanvasElement }) => {
          if (canvas.isConnected) pdf.visible(canvas);
          else pdf.offscreen(canvas.width, canvas.height);
          return { promise: Promise.resolve(), cancel: vi.fn() };
        },
      }),
    }),
    destroy: vi.fn(async () => undefined),
  }),
}));

const ai = { enabled: true, apiKey: 'test-key', baseUrl: 'https://provider.example/v1', model: 'reader' };
const clipboard = vi.fn(async (_text: string) => {});
const scroll = vi.fn();
const resizeCallbacks = new Set<() => void>();
const sourceText = ['Overview of this method.', 'A separate second paragraph.'];

let room = 1100;
beforeEach(async () => {
  room = 1100;
  pdf.pages = 2;
  pdf.visible.mockClear();
  pdf.offscreen.mockClear();
  pdf.getTextContent.mockReset();
  clipboard.mockClear();
  scroll.mockClear();
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: () => void) { resizeCallbacks.add(callback); }
    observe() {}
    disconnect() { resizeCallbacks.delete(this.callback); }
  });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    const workspace = this.closest<HTMLElement>('.workspace');
    return workspace?.dataset.right === 'true' && workspace.dataset.inspectorOverlay !== 'true' ? 780 : 1100;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(720);
  // jsdom lays nothing out, and a sheet opens by itself only beside a PDF with room to spare.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => room);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,crop');
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scroll });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  pdf.getTextContent.mockImplementation(async (page: number) => ({
    items: (page === 1 ? sourceText : ['Text on page two.']).map((str, index) => ({
      str, width: 200, height: 12, transform: [12, 0, 0, 12, 60, 680 - index * 120], hasEOL: true,
    })),
  }));
  const db = await getDatabase();
  await Promise.all([
    db.clear('notebookPages'), db.clear('studySheets'), db.clear('assistantProposals'), db.clear('conversations'), db.clear('conversationMessages'), db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
    db.clear('annotations'), db.clear('translationCache'), db.clear('bookmarks'),
  ]);
  await readerStorage.writePreferences({ ...initialState().preferences, locale: 'en' });
  await translationStorage.writeSettings({
    ...defaultTranslationSettings, autoPopupOnSelect: false, enableOnlineFallback: false, ai,
  });
});

afterEach(async () => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 15));
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const encoder = new TextEncoder();
  const response = new Response(new ReadableStream<Uint8Array>({
    start(value) { controller = value; }, cancel,
  }), { headers: { 'Content-Type': 'text/event-stream' } });
  return {
    response, cancel,
    push(content: string) {
      controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n'));
    },
    finish() { controller.close(); },
  };
}

async function openWorkspace() {
  const bytes = await createSamplePdf();
  const docId = await sha256(bytes);
  const file = new File([bytes], 'phase7.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.slice().buffer });
  const workspace = render(<App />);
  fireEvent.change(workspace.container.querySelector('input[type="file"][accept*=".pdf"]')!, { target: { files: [file] } });
  // The first open loads the viewer's own files, which takes a while on a busy machine.
  const viewer = await screen.findByRole('main', { name: 'PDF pages' }, { timeout: 4000 });
  await waitFor(() => expect(pdf.visible).toHaveBeenCalledTimes(viewer.querySelectorAll('.pdf-canvas').length));
  return { ...workspace, viewer, docId, canvas: viewer.querySelector('.pdf-canvas') };
}

function submit(textbox: HTMLElement, value: string) {
  fireEvent.change(textbox, { target: { value } });
  fireEvent.submit(textbox.closest('form')!);
}

const pause = () => new Promise(resolve => setTimeout(resolve, 45));
async function say(reply: ReturnType<typeof stream>, text: string) { await act(async () => { reply.push(text); await pause(); }); }
async function finish(reply: ReturnType<typeof stream>) { await act(async () => { reply.finish(); await pause(); }); }
const dockOf = () => document.querySelector<HTMLElement>('.sheet-dock');
const lines = () => [...document.querySelectorAll('.sheet-page [data-block]')].map(el => el.textContent);
const START = 'Here it is.\n@@sheet Power\n@@add\n';

let opened = '';
async function openChat(...replies: ReturnType<typeof stream>[]) {
  const fetcher = vi.fn<typeof fetch>();
  for (const reply of replies) fetcher.mockResolvedValueOnce(reply.response);
  vi.stubGlobal('fetch', fetcher);
  const workspace = await openWorkspace();
  opened = workspace.docId;
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  return { ...workspace, fetcher, input };
}
afterEach(async () => {
  // The dock and the session are kept for the paper, and every test opens the same one.
  hideSheet(opened);
  await sheetSession(opened).load();
  await flushSheets();
  await readerStorage.removeDocument(opened);
});

it('opens beside the PDF at the first words, leaves the typing where it is, and stops from its footer', async () => {
  const reply = stream();
  const { input, fetcher, canvas, viewer } = await openChat(reply);
  input.focus();
  submit(input, 'Explain power on a study sheet');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  await say(reply, 'Here it is.\n');
  expect(dockOf()).toBeNull();
  await say(reply, '@@sheet Power\n@@add\n## Why\n\nMore da');
  await waitFor(() => expect(dockOf()).not.toBeNull());
  await waitFor(() => expect(lines().join('|')).toContain('More da'));
  expect(document.activeElement).toBe(input);
  const dock = within(dockOf()!);
  expect(dockOf()!.querySelector('.sheet-pen')).not.toBeNull();
  expect(dockOf()!.querySelector('.nb-body')).toHaveAttribute('aria-busy', 'true');
  expect(dock.getByRole('status')).toHaveTextContent('Writing…');
  const slip = document.querySelector('.sheet-card')!;
  expect(slip).toHaveTextContent('PowerWriting…');
  // It is in front already.
  expect(slip.querySelector('b')).toBeNull();
  // The sheet's words are on the sheet only.
  expect(document.querySelector('.chat-list, .chat-panel')?.textContent ?? '').not.toContain('More da');
  fireEvent.click(dock.getByRole('button', { name: 'Stop' }));
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(await dock.findByText('Writing stopped here. What’s above is kept.')).toBeVisible();
  expect(lines().join('|')).toContain('More da');
  expect(slip).toHaveTextContent('Unfinished');
  expect(dockOf()!.querySelector('.sheet-pen')).toBeNull();
  expect(viewer.querySelector('.pdf-canvas')).toBe(canvas);
});

it('goes on from the break line, and says when it is done', async () => {
  const first = stream(), next = stream();
  const { input, fetcher } = await openChat(first, next);
  submit(input, 'Explain power on a study sheet');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  await say(first, START + 'One.\n\nTwo is cu');
  await waitFor(() => expect(dockOf()).not.toBeNull());
  fireEvent.click(await within(dockOf()!).findByRole('button', { name: 'Stop' }));
  fireEvent.click(await within(dockOf()!).findByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  const kept = document.querySelector('.sheet-page [data-block]');
  await say(next, '@@replace b2\nTwo is cut no more.\n@@end');
  await finish(next);
  expect(lines()).toEqual([expect.stringContaining('One.'), expect.stringContaining('Two is cut no more.')]);
  // The finished block above keeps its place in the page.
  expect(document.querySelector('.sheet-page [data-block]')).toBe(kept);
  expect(document.querySelector('.sheet-break')).toBeNull();
  expect(within(dockOf()!).getByRole('status')).toHaveTextContent('Study sheet · 2 blocks. Temporary. Only on this device.');
});

it('leads back to a closed sheet from the chat', async () => {
  const reply = stream();
  const { input, fetcher } = await openChat(reply);
  submit(input, 'Explain power on a study sheet');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  await say(reply, START + 'One.');
  await finish(reply);
  await waitFor(() => expect(dockOf()).not.toBeNull());
  fireEvent.click(within(dockOf()!).getByRole('button', { name: 'Close study sheet' }));
  await waitFor(() => expect(dockOf()).toBeNull());
  const slip = document.querySelector('.sheet-card')!;
  expect(slip).toHaveTextContent('PowerStudy sheet · 1 blockOpen');
  fireEvent.click(slip);
  await waitFor(() => expect(lines()).toEqual([expect.stringContaining('One.')]));
});

it('makes one from the composer’s menu, and offers to try again when the service doesn’t answer', async () => {
  const reply = stream();
  const { fetcher } = await openChat();
  fetcher.mockResolvedValueOnce(new Response('{}', { status: 500 })).mockResolvedValueOnce(reply.response);
  fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Make a study sheet' }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  expect(await screen.findByText('The sheet couldn’t be started')).toBeVisible();
  fireEvent.click(within(dockOf()!).getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  expect(String(fetcher.mock.calls[1][1]?.body)).toContain('The user pressed a button');
  expect(screen.queryByText('The sheet couldn’t be started')).toBeNull();
  await say(reply, START + 'One.');
  await finish(reply);
  expect(lines()).toEqual([expect.stringContaining('One.')]);
});

it('carries a plain answer on to a sheet, with the draft left alone', async () => {
  const plain = stream(), reply = stream();
  const { input, fetcher } = await openChat(plain, reply);
  submit(input, 'What is power?');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  await say(plain, 'A chance to see it.');
  await finish(plain);
  expect(dockOf()).toBeNull();
  fireEvent.change(input, { target: { value: 'My next question' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Continue on a study sheet' }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).messages.at(-1).content).toContain('Continue on a study sheet');
  expect(input).toHaveValue('My next question');
  await say(reply, START + 'One.');
  await finish(reply);
  expect(lines()).toEqual([expect.stringContaining('One.')]);
  expect(screen.queryByRole('button', { name: 'Continue on a study sheet' })).toBeNull();
});

it('only leaves a slip in read-only mode and over a notebook page, until the reader opens it', async () => {
  const first = stream(), second = stream();
  const { input, fetcher } = await openChat(first, second);
  const chatOf = () => screen.getByRole('textbox', { name: 'Ask anything' });
  fireEvent.click(screen.getByRole('button', { name: 'reader' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Read only' }));
  closeSettings();
  submit(input, 'Explain power on a study sheet');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  await say(first, START + 'One.');
  await finish(first);
  expect(dockOf()).toBeNull();
  const slip = document.querySelector('.sheet-card')!;
  expect(slip).toHaveTextContent('Open');
  fireEvent.click(slip);
  await waitFor(() => expect(lines()).toEqual([expect.stringContaining('One.')]));
  hideSheet(opened);

  await act(async () => { showPage('page'); });
  expect(book.getSnapshot().pageId).toBe('page');
  submit(chatOf(), 'Add a second paragraph');
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  await say(second, '@@add\nTwo.');
  await finish(second);
  expect(book.getSnapshot().pageId).toBe('page');
  expect(dockOf()).toBeNull();
  await act(async () => { showPage(); });
});

it('opens the passage behind a citation on the sheet', async () => {
  const reply = stream();
  const { input, fetcher } = await openChat(reply);
  submit(input, 'Explain power on a study sheet');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  await say(reply, START + 'True [s4] and false.');
  await finish(reply);
  // Nobody supplied it, so it isn't shown as a source.
  await waitFor(() => expect(lines()).toEqual([expect.stringMatching(/True and false\./)]));
  expect(document.querySelector('.sheet-page .page-cite')).toBeNull();
  await act(async () => {
    const { sheet } = sheetSession(opened).getSnapshot();
    sheetSession(opened).edit(sheet!.blocks.map(b => ({ ...b, text: 'True [s1].', anchors: [{ documentId: opened, name: 'phase7.pdf', page: 2 }] })));
  });
  fireEvent.click(await within(dockOf()!).findByRole('button', { name: /p\. 2/ }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2'));
});

it('shows the pen at the block being rewritten, and nowhere else', async () => {
  const first = stream(), next = stream();
  const { input, fetcher } = await openChat(first, next);
  submit(input, 'Explain power on a study sheet');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  await say(first, START + 'One.\n\nTwo.\n@@end');
  await finish(first);
  submit(input, 'Say the first one better on the sheet');
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  await say(next, '@@replace b1\nOne, bet');
  await waitFor(() => expect(document.querySelector('.sheet-pen')).not.toBeNull());
  // The old words stay until the new ones are complete.
  expect(lines()[0]).toContain('One.');
  const pens = [...document.querySelectorAll('.sheet-pen')];
  expect(pens).toHaveLength(1);
  expect(pens[0].closest('[data-block]')).toBe(document.querySelector('.sheet-page [data-block]'));
  await say(next, 'ter.\n@@end');
  await finish(next);
  expect(lines()[0]).toContain('One, better.');
  expect(document.querySelector('.sheet-pen')).toBeNull();
});
