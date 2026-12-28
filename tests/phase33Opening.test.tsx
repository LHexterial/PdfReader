// @vitest-environment jsdom
// When a study sheet opens, and what of it is sent, in the whole app against a mock service (Phase 33 WP7).

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { createSamplePdf } from './fixtures/samplePdf';
import { getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { createWorkspaceBackup, parseWorkspaceBackup } from '../src/core/storage/backup';
import { flushSheets, newSheet } from '../src/core/sheet/storage';
import { dock } from '../src/core/notebook/layout';
import { hideSheet, showPage, showSheet } from '../src/core/notebook/storage';
import { textBlock } from '../src/core/notebook/model';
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
    call(...calls: [string, object?][]) {
      controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { tool_calls: calls.map(([name, args = {}], index) => ({ index, id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } })) } }] }) + '\n\n'));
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
  dock.patch({ ratio: .42, aside: [] });
  hideSheet(opened);
  await sheetSession(opened).load();
  await flushSheets();
  await readerStorage.removeDocument(opened);
});

const slips = () => [...document.querySelectorAll('.sheet-card')];
const ask = async (input: HTMLElement, fetcher: ReturnType<typeof vi.fn>, text = 'Explain power on a study sheet') => {
  const before = fetcher.mock.calls.length;
  submit(input, text);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(before + 1));
};
async function mode(name: 'read' | 'standard' | 'full') {
  if (name === 'standard') return;
  fireEvent.click(screen.getByRole('button', { name: 'reader' }));
  if (name === 'read') fireEvent.click(await screen.findByRole('button', { name: 'Read only' }, { timeout: 4000 }));
  else {
    fireEvent.click(await screen.findByText('Advanced permissions', {}, { timeout: 4000 }));
    fireEvent.click(screen.getByLabelText('Allow automatic text highlights for this PDF'));
    fireEvent.click(screen.getByRole('button', { name: 'Enable full control' }));
    fireEvent.click(screen.getByLabelText(/I understand these risks/));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm full control' }));
  }
  closeSettings();
  await waitFor(() => expect(document.querySelector('.settings-dialog')).toBeNull());
}
const saveSetting = (openSheets?: boolean) => translationStorage.writeSettings({
  ...defaultTranslationSettings, autoPopupOnSelect: false, enableOnlineFallback: false, ai, ...(openSheets !== undefined && { openSheets }) });
const press = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
  fireEvent.click(await screen.findByRole('button', { name }));
};

describe('every mode and setting', () => {
  const rows = (['read', 'standard', 'full'] as const).flatMap(m => [undefined, true, false].map(setting => [m, setting, m !== 'read' && setting !== false] as const));
  it.each(rows)('%s, setting %s: one the AI starts opens itself: %s', async (m, setting, opens) => {
    await saveSetting(setting);
    const reply = stream();
    const { input, fetcher } = await openChat(reply);
    await mode(m);
    await ask(input, fetcher);
    await say(reply, START + 'One.');
    await finish(reply);
    expect(slips()).toHaveLength(1);
    if (opens) await waitFor(() => expect(dockOf()).not.toBeNull());
    else expect(dockOf()).toBeNull();
    if (!opens) {
      fireEvent.click(slips()[0]);
      await waitFor(() => expect(lines()).toEqual([expect.stringContaining('One.')]));
    }
  });

  it.each(rows.filter(([, setting]) => setting === false))('%s, setting %s: the reader’s own button opens it', async (m, setting) => {
    await saveSetting(setting);
    const reply = stream();
    const { fetcher } = await openChat(reply);
    await mode(m);
    await press('Make a study sheet');
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await say(reply, START + 'One.');
    await finish(reply);
    await waitFor(() => expect(lines()).toEqual([expect.stringContaining('One.')]));
  });

  it('is switched in the settings, and counts from the moment it is saved', async () => {
    const reply = stream();
    const { input, fetcher } = await openChat(reply);
    await ask(input, fetcher);
    fireEvent.click(screen.getByRole('button', { name: 'reader' }));
    const box = await screen.findByRole('checkbox', { name: 'Open study sheets when the AI starts one' }, { timeout: 4000 });
    expect(box).toBeChecked();
    expect(box).toHaveAccessibleDescription('When off, or in read-only mode, a link to the sheet appears in the chat.');
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(document.querySelector('.settings-dialog')).toBeNull());
    expect(await translationStorage.readSettings()).toMatchObject({ openSheets: false });
    // Not a change of service, so the answer goes on.
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await say(reply, START + 'One.');
    await finish(reply);
    expect(dockOf()).toBeNull();
    expect(slips()).toHaveLength(1);
  });

  it('travels in a backup, and a file can’t turn it into anything but on or off', async () => {
    await saveSetting(false);
    const file = JSON.stringify(await createWorkspaceBackup());
    expect(parseWorkspaceBackup(file).data.translationSettings?.openSheets).toBe(false);
    expect(parseWorkspaceBackup(file.replace('"openSheets":false', '"openSheets":"yes"')).data.translationSettings).not.toHaveProperty('openSheets');
  });
});

describe('only the slip', () => {
  const field = () => { const el = document.createElement('textarea'); document.querySelector('.reader-scroll')!.append(el); return el; };
  const cases: Record<string, () => void | (() => void)> = {
    'while the reader types on the page': () => { const el = field(); el.focus(); return () => el.remove(); },
    'while text on the page is selected': () => {
      (document.activeElement as HTMLElement).blur();
      const span = document.querySelector('.reader-scroll .textLayer span')!;
      window.getSelection()!.selectAllChildren(span);
    },
    'while the pointer is down': () => { fireEvent.pointerDown(document.querySelector('.reader-scroll')!); return () => { fireEvent.pointerUp(window); }; },
    'while something is dragged': () => {
      fireEvent.pointerDown(document.body); fireEvent.dragStart(document.body); fireEvent.pointerCancel(document.body);
      return () => { fireEvent.dragEnd(document.body); };
    },
    'in Focus mode': () => { (document.activeElement as HTMLElement).blur(); fireEvent.keyDown(document.body, { key: 'F', code: 'KeyF', shiftKey: true }); return () => { fireEvent.keyDown(document.body, { key: 'F', code: 'KeyF', shiftKey: true }); }; },
    // 42% of it goes to the dock, and 16px to the gap.
    'when the PDF would keep less than 480px': () => { room = 854; },
    'over a notebook page': () => { showPage('page'); return () => showPage(); },
    'beside another paper’s sheet': () => { const el = document.createElement('section'); el.className = 'notebook'; document.body.append(el); return () => el.remove(); },
  };
  it.each(Object.keys(cases))('%s', async name => {
    const reply = stream();
    const { input, fetcher } = await openChat(reply);
    await ask(input, fetcher);
    await waitFor(() => expect(document.querySelector('.reader-scroll .textLayer span')).not.toBeNull());
    let undo: void | (() => void);
    act(() => { undo = cases[name](); });
    if (name === 'in Focus mode') expect(document.querySelector('.app-shell[data-focus-mode]')).not.toBeNull();
    await say(reply, START + 'One.');
    const opened = document.querySelector('.sheet-dock');
    act(() => { undo?.(); });
    // It doesn't open late, once the hand is off the page.
    await say(reply, '\n\nTwo.');
    await finish(reply);
    expect(opened).toBeNull();
    expect(dockOf()).toBeNull();
    expect(slips()).toHaveLength(1);
  });

  it('opens with exactly 480px left, and after a press or a drag has ended', async () => {
    const reply = stream();
    const { input, fetcher } = await openChat(reply);
    room = 1240;
    dock.patch({ ratio: .6 });
    fireEvent.pointerDown(document.body); fireEvent.dragStart(document.body); fireEvent.pointerCancel(document.body); fireEvent.dragEnd(document.body);
    await ask(input, fetcher);
    await say(reply, START + 'One.');
    await waitFor(() => expect(dockOf()).not.toBeNull());
    await finish(reply);
  });

  it('stays closed when the reader closed it during this answer', async () => {
    const first = stream(), next = stream(), third = stream();
    const { input, fetcher } = await openChat(first, next, third);
    await ask(input, fetcher);
    await say(first, START + 'One.');
    await waitFor(() => expect(dockOf()).not.toBeNull());
    act(() => hideSheet(opened));
    await say(first, '\n\nTwo.');
    await finish(first);
    expect(dockOf()).toBeNull();
    // Open when the question went out, closed before the first words.
    act(() => showSheet(opened));
    await waitFor(() => expect(dockOf()).not.toBeNull());
    await ask(input, fetcher, 'Add another paragraph');
    act(() => hideSheet(opened));
    await say(next, '@@add\nThree.');
    await finish(next);
    expect(dockOf()).toBeNull();
    // The next question is another answer.
    await ask(input, fetcher, 'And one more');
    await say(third, '@@add\nFour.');
    await finish(third);
    await waitFor(() => expect(dockOf()).not.toBeNull());
  });
});

it('stays closed when the reader closed it while the answer waited for them', async () => {
  const first = stream(), next = stream();
  const { input, fetcher } = await openChat(first, next);
  await ask(input, fetcher, 'Use the dark theme, then write a study sheet');
  await say(first, START + 'Early.');
  await waitFor(() => expect(dockOf()).not.toBeNull());
  await act(async () => {
    first.call(['set_reading_preferences', { theme: 'dark' }], ['continue_after_review', { steps: 'Write the sheet' }]);
    first.finish();
    await pause();
  });
  act(() => hideSheet(opened));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm change' }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  await say(next, START + 'Late.');
  await finish(next);
  expect(dockOf()).toBeNull();
  expect(slips().length).toBeGreaterThan(0);
});

it('stays aside when the reader put it aside during this answer, and the slip shows that writing goes on', async () => {
  const reply = stream();
  const { input, fetcher } = await openChat(reply);
  await ask(input, fetcher);
  // On the table from before, so the first words have nothing to open.
  await act(async () => { await sheetSession(opened).load(); sheetSession(opened).edit([textBlock('Mine.')], 'Notes'); showSheet(opened); });
  await waitFor(() => expect(dockOf()).not.toBeNull());
  fireEvent.click(within(dockOf()!).getByRole('button', { name: 'Put aside' }));
  await say(reply, 'More.\n@@add\nOne.');
  expect(dockOf()).toBeNull();
  const edge = screen.getByRole('button', { name: 'Bring back the study sheet: Notes' });
  expect(edge).toHaveAttribute('data-writing');
  await say(reply, '\n@@end');
  await finish(reply);
  expect(edge).not.toHaveAttribute('data-writing');
  fireEvent.click(edge);
  await waitFor(() => expect(lines()).toHaveLength(2));
});

describe('revising a block from the sheet', () => {
  async function made(...replies: ReturnType<typeof stream>[]) {
    const first = stream();
    const app = await openChat(first, ...replies);
    await ask(app.input, app.fetcher);
    await say(first, START + 'One.\n\nTwo.\n@@end');
    await finish(first);
    await waitFor(() => expect(lines()).toHaveLength(2));
    return app;
  }
  const clip = () => document.querySelector('.chat-composer .chat-slip');
  const revise = async (at: number) => {
    fireEvent.click(within(dockOf()!).getAllByRole('button', { name: 'Revise with AI' })[at]);
    await waitFor(() => expect(clip()).not.toBeNull());
  };

  it('clips it above the field, changes that block alone, and takes it back with one press', async () => {
    const second = stream();
    const { input, fetcher } = await made(second);
    await revise(1);
    expect(clip()).toHaveTextContent('Revise with AITwo.');
    expect(input).toHaveAttribute('placeholder', 'How should this text change?');
    expect(input).toHaveFocus();
    // Words that work the reader elsewhere are about the block here.
    await ask(input, fetcher, 'Highlight the key term and go to the point');
    expect(clip()).toBeNull();
    const system = JSON.parse(String(fetcher.mock.calls[1][1]!.body)).messages[0].content;
    expect(system).toContain('The user is revising block b2 of the open sheet and no other.');
    await say(second, 'Done.\n@@replace b1\nWrong.\n@@replace b2\n2.\n@@end');
    await finish(second);
    expect(lines()).toEqual([expect.stringContaining('One.'), expect.stringContaining('2.')]);
    fireEvent.click(within(dockOf()!).getByRole('button', { name: 'Undo change' }));
    expect(lines()[1]).toContain('Two.');
  });

  it('says where a block from before a cutoff would go, and drops the clip with the block', async () => {
    await made();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await revise(0);
    expect(clip()).toHaveTextContent('Send this block and your instruction to https://provider.example/v1');
    fireEvent.click(within(clip() as HTMLElement).getByRole('button', { name: 'Remove attachment' }));
    expect(clip()).toBeNull();
    await revise(0);
    fireEvent.click(within(dockOf()!).getAllByRole('button', { name: 'Delete block' })[0]);
    await waitFor(() => expect(clip()).toBeNull());
  });

  it('works in read-only mode, where nothing saved can change', async () => {
    const second = stream();
    const { input, fetcher } = await made(second);
    await mode('read');
    await revise(0);
    // Neither a jump nor a mark: the words are about the block.
    fireEvent.change(input, { target: { value: 'Highlight it' } });
    expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
    await ask(input, fetcher, 'Go to page 2');
    await say(second, '@@replace b1\n1.\n@@end');
    await finish(second);
    expect(lines()[0]).toContain('1.');
  });
});

describe('when access ends', () => {
  it.each([
    ['PDF access is revoked', async () => { fireEvent.click(await screen.findByRole('button', { name: 'Stop PDF access' })); }],
    ['the service changes', async () => {
      fireEvent.click(screen.getByRole('button', { name: 'reader' }));
      fireEvent.change(await screen.findByRole('textbox', { name: 'Model' }, { timeout: 4000 }), { target: { value: 'other' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
      await waitFor(() => expect(document.querySelector('.settings-dialog')).toBeNull());
    }],
    ['read-only mode starts', () => mode('read')],
  ] as [string, () => Promise<void>][])('mid-sheet, because %s: it stops, keeps what came and sends none of it', async (_, end) => {
    const first = stream(), next = stream(), shared = stream();
    const { input, fetcher } = await openChat(first, next, shared);
    submit(input, 'Explain this paper on a study sheet');
    fireEvent.click(await screen.findByRole('button', { name: 'Allow and send' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await say(first, '@@sheet Secret title\n@@add\nSecret text.');
    await waitFor(() => expect(dockOf()).not.toBeNull());
    await end();
    await act(pause);
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(await within(dockOf()!).findByText('Writing stopped here. What’s above is kept.')).toBeVisible();
    expect(lines().join()).toContain('Secret text.');
    // To go on it would have to be sent.
    fireEvent.click(within(dockOf()!).getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Earlier text on the study sheet is excluded.')).toBeVisible();
    expect(fetcher).toHaveBeenCalledOnce();
    await ask(input, fetcher, 'What is power?');
    expect(String(fetcher.mock.calls[1][1]?.body)).not.toContain('Secret');
    await say(next, 'A chance.');
    await finish(next);
    fireEvent.click(screen.getByRole('button', { name: 'Share previous chat with this service' }));
    await ask(input, fetcher, 'Go on');
    expect(String(fetcher.mock.calls[2][1]?.body)).toContain('Secret text.');
    await finish(shared);
  });

  it('a new conversation says what of the sheet it leaves out, and shares it only when asked', async () => {
    const first = stream(), next = stream(), shared = stream();
    const { input, fetcher } = await openChat(first, next, shared);
    await ask(input, fetcher);
    await say(first, '@@sheet Secret title\n@@add\nSecret text.');
    await finish(first);
    expect(screen.queryByRole('button', { name: 'Share the study sheet with this service' })).toBeNull();
    await act(pause);
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(await screen.findByText('Earlier text on the study sheet is excluded.')).toBeVisible();
    await ask(input, fetcher, 'What is power?');
    expect(String(fetcher.mock.calls[1][1]?.body)).not.toContain('Secret');
    await say(next, 'A chance.');
    await finish(next);
    fireEvent.click(screen.getByRole('button', { name: 'Share the study sheet with this service' }));
    expect(screen.queryByText('Earlier text on the study sheet is excluded.')).toBeNull();
    await ask(input, fetcher, 'Go on');
    expect(String(fetcher.mock.calls[2][1]?.body)).toContain('Secret text.');
    await finish(shared);
  });

  it('a sheet left from an earlier run is held back even when its conversation is gone', async () => {
    const reply = stream();
    const bytes = await createSamplePdf();
    const id = await sha256(bytes);
    const sheet = newSheet(id);
    await (await getDatabase()).put('studySheets', { ...sheet, title: 'Secret title', updatedAt: 2, createdAt: 1,
      blocks: [{ id: 'a', kind: 'paragraph', text: 'Secret text.', author: 'ai', edited: 0, sentAt: Date.now() - 86_400_000, order: 0, updatedAt: 2 }] } as never);
    const { input, fetcher } = await openChat(reply);
    expect(await screen.findByText('Earlier text on the study sheet is excluded.')).toBeVisible();
    await ask(input, fetcher, 'What is power?');
    expect(String(fetcher.mock.calls[0][1]?.body)).not.toContain('Secret');
    await finish(reply);
  });

  it('tries a failed sheet again on the service the reader changed to', async () => {
    const reply = stream();
    const { input, fetcher } = await openChat();
    fetcher.mockResolvedValueOnce(new Response('{}', { status: 500 })).mockResolvedValueOnce(reply.response);
    fireEvent.change(input, { target: { value: 'Explain power' } });
    await press('Make a study sheet');
    expect(await screen.findByText('The sheet couldn’t be started')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'reader' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Model' }, { timeout: 4000 }), { target: { value: 'other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(document.querySelector('.settings-dialog')).toBeNull());
    fireEvent.click(within(dockOf()!).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(body.model).toBe('other');
    expect(body.messages.at(-1).content).toContain('Explain power');
    expect(body.messages[0].content).toContain('The user pressed a button');
    await finish(reply);
  });
});

it.each(['before anything is sent', 'when the model asks'])('still makes a sheet after asking for the PDF %s', async when => {
  await saveSetting(false);
  const access = stream(), reply = stream();
  const { input, fetcher } = await openChat();
  const asks = when === 'when the model asks';
  if (asks) fetcher.mockResolvedValueOnce(access.response);
  fetcher.mockResolvedValueOnce(reply.response);
  fireEvent.change(input, { target: { value: asks ? 'Explain power' : 'Explain this paper' } });
  await press('Make a study sheet');
  if (asks) {
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await act(async () => { access.call(['request_pdf_access']); access.finish(); await pause(); });
  }
  fireEvent.click(await screen.findByRole('button', { name: 'Allow and send' }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(asks ? 2 : 1));
  expect(String(fetcher.mock.lastCall![1]?.body)).toContain('The user pressed a button');
  await say(reply, START + 'One.');
  await finish(reply);
  await waitFor(() => expect(lines()).toEqual([expect.stringContaining('One.')]));
});
