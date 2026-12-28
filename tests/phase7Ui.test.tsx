// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { createSamplePdf } from './fixtures/samplePdf';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { annotationStorage, getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { initialState } from '../src/store/readerState';
import type { AnnotationRecord } from '../src/types';
import { sha256 } from '../src/utils/sha256';
import { closeSettings, switchLanguage } from './shellHelpers';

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

beforeEach(async () => {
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
    db.clear('notebookPages'), db.clear('assistantProposals'), db.clear('conversations'), db.clear('conversationMessages'), db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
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
const complete = (content: string) => Response.json({ choices: [{ message: { content } }] });

async function openWorkspace(note?: Omit<AnnotationRecord, 'documentId'>) {
  const bytes = await createSamplePdf();
  const docId = await sha256(bytes);
  if (note) await annotationStorage.save({ ...note, documentId: docId });
  const file = new File([bytes], 'phase7.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.slice().buffer });
  const workspace = render(<App />);
  fireEvent.change(workspace.container.querySelector('input[type="file"][accept*=".pdf"]')!, { target: { files: [file] } });
  const viewer = await screen.findByRole('main', { name: 'PDF pages' });
  await waitFor(() => expect(pdf.visible).toHaveBeenCalledTimes(viewer.querySelectorAll('.pdf-canvas').length));
  return { ...workspace, viewer, docId, canvas: viewer.querySelector('.pdf-canvas') };
}

function submit(textbox: HTMLElement, value: string) {
  fireEvent.change(textbox, { target: { value } });
  fireEvent.submit(textbox.closest('form')!);
}

describe('Phase 7 in the reading workspace', () => {
  it('stops a lookup and keeps its preview out of the translation cache', async () => {
    const lookup = stream();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(lookup.response);
    vi.stubGlobal('fetch', fetcher);
    const { canvas, viewer } = await openWorkspace();
    submit(screen.getByRole('textbox', { name: 'Look up or translate' }), 'A passage to interrupt.');
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await act(async () => lookup.push('{"summaryZh":"保留预览'));
    expect(await screen.findByText('保留预览')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(screen.getByText('Generation stopped.')).toBeVisible();
    expect(screen.getByText('保留预览')).toBeVisible();
    expect(await (await getDatabase()).count('translationCache')).toBe(0);
    expect(viewer.querySelector('.pdf-canvas')).toBe(canvas);
    expect(pdf.visible).toHaveBeenCalledTimes(2);
  });

  it('streams a selection, runs a grammar study thread, stops a follow-up, and saves/copies a reply', async () => {
    const lookup = stream();
    const grammar = stream();
    const followUp = stream();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(lookup.response)
      .mockResolvedValueOnce(grammar.response).mockResolvedValueOnce(followUp.response)
      .mockResolvedValueOnce(complete('{"summaryZh":"新的查询"}'));
    vi.stubGlobal('fetch', fetcher);
    const { viewer, docId, canvas } = await openWorkspace();
    const span = await waitFor(() => {
      const node = viewer.querySelector<HTMLElement>('.textLayer span');
      expect(node).not.toBeNull();
      return node!;
    });
    vi.spyOn(span.closest('.pdf-page')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
    fireEvent.pointerDown(span);
    const range = document.createRange();
    range.setStart(span.firstChild!, 4);
    range.setEnd(span.firstChild!, 20);
    Object.assign(range, { getClientRects: () => [new DOMRect(110, 120, 105, 12)] });
    window.getSelection()!.addRange(range);
    fireEvent.pointerUp(span);
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await act(async () => lookup.push('{"summaryZh":"逐字'));
    expect(await screen.findByText('逐字')).toBeVisible();
    await act(async () => { lookup.push('翻译","meanings":[]}'); lookup.finish(); });
    await waitFor(() => expect(screen.getAllByText('逐字翻译').length).toBeGreaterThan(0));

    const study = screen.getByRole('region', { name: 'Close reading' });
    fireEvent.click(within(study).getByRole('button', { name: 'Grammar' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const grammarBody = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(JSON.parse(grammarBody.messages[1].content)).toEqual({
      selectedText: 'sequence remains', contextSentence: 'The sequence remains stable.',
    });
    expect(grammarBody.messages.at(-1).content).toContain('main clause');
    await act(async () => grammar.push('The subject is'));
    expect(await within(study).findByText('The subject is')).toBeVisible();
    await act(async () => { grammar.push(' “the sequence”.'); grammar.finish(); });
    const copy = await within(study).findByRole('button', { name: 'Copy' });
    fireEvent.click(copy);
    expect(clipboard).toHaveBeenCalledWith('The subject is “the sequence”.');
    fireEvent.click(within(study).getByRole('button', { name: 'Save to this page' }));
    expect(await within(study).findByText('Saved to notes.')).toBeVisible();
    expect(await annotationStorage.list(docId)).toMatchObject([
      { kind: 'note', pageNumber: 1, quote: 'sequence remains', comment: 'The subject is “the sequence”.' },
    ]);

    submit(within(study).getByRole('textbox', { name: 'Follow-up question' }), 'What does remains do?');
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    const followBody = JSON.parse(String(fetcher.mock.calls[2][1]?.body));
    expect(followBody.messages.slice(-2)).toEqual([
      { role: 'assistant', content: 'The subject is “the sequence”.' },
      { role: 'user', content: 'What does remains do?' },
    ]);
    await act(async () => followUp.push('It is a linking'));
    fireEvent.click(within(study).getByRole('button', { name: 'Stop' }));
    expect(fetcher.mock.calls[2][1]?.signal?.aborted).toBe(true);
    expect(followUp.cancel).toHaveBeenCalledOnce();
    expect(within(study).getByText('It is a linking')).toBeVisible();
    expect(within(study).getByText('Generation stopped.')).toBeVisible();
    submit(screen.getByRole('textbox', { name: 'Look up or translate' }), 'A new lookup');
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
    expect(screen.queryByText('What does remains do?')).not.toBeInTheDocument();
    expect(pdf.visible).toHaveBeenCalledTimes(2);
    expect(viewer.querySelector('.pdf-canvas')).toBe(canvas);
  });

  it('extracts bilingual paragraphs, stops and retries, reuses the cache, and locates the source without a canvas render', async () => {
    const interrupted = stream();
    const next = stream();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(interrupted.response)
      .mockResolvedValueOnce(complete('第一段的完整译文。')).mockResolvedValueOnce(next.response);
    vi.stubGlobal('fetch', fetcher);
    const { viewer } = await openWorkspace();
    fireEvent.click(screen.getByRole('radio', { name: 'Page Bilingual' }));
    const panel = screen.getByRole('region', { name: 'Page Bilingual' });
    expect(await within(panel).findByText('2 paragraphs')).toBeVisible();
    fireEvent.click(within(panel).getByRole('button', { name: 'Translate page' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await act(async () => interrupted.push('未完成'));
    expect(await within(panel).findByText('未完成')).toBeVisible();
    fireEvent.click(within(panel).getByRole('button', { name: 'Stop' }));
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(await (await getDatabase()).count('translationCache')).toBe(0);

    fireEvent.click(within(panel).getByRole('button', { name: 'Retry' }));
    expect(await within(panel).findByText('第一段的完整译文。')).toBeVisible();
    fireEvent.click(within(panel).getByRole('button', { name: 'Translate paragraph' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    await act(async () => { next.push('第二段的完整译文。'); next.finish(); });
    expect(await within(panel).findByText('第二段的完整译文。')).toBeVisible();
    await waitFor(() => expect(within(panel).getByRole('button', { name: 'Translate page' })).toBeDisabled());

    const pageNumber = screen.getByRole('textbox', { name: 'Page number' });
    submit(pageNumber, '2');
    expect(await within(panel).findByText('Text on page two.')).toBeVisible();
    expect(within(panel).queryByText('第一段的完整译文。')).not.toBeInTheDocument();
    submit(pageNumber, '1');
    expect(await within(panel).findByText('第一段的完整译文。')).toBeVisible();
    expect(await within(panel).findByText('第二段的完整译文。')).toBeVisible();
    expect(within(panel).getAllByText('Cached')).toHaveLength(2);
    expect(within(panel).getByRole('button', { name: 'Translate page' })).toBeDisabled();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(pdf.getTextContent.mock.calls.filter(([num]) => num === 1)).toHaveLength(1);
    const scrolls = scroll.mock.calls.length;
    fireEvent.click(within(panel).getByRole('button', { name: sourceText[1] }));
    expect(scroll).toHaveBeenCalledTimes(scrolls + 1);
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }));
    expect(viewer.querySelector('.paragraph-pulse')).toHaveStyle({ left: '10%' });
    expect(pdf.visible).toHaveBeenCalledTimes(2);
  });

  it('uses online machine translation for bilingual pages when enabled without AI', async () => {
    await translationStorage.writeSettings(defaultTranslationSettings);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      responseStatus: 200, responseData: { translatedText: '来自在线翻译的段落' },
    }));
    vi.stubGlobal('fetch', fetcher);
    await openWorkspace();
    fireEvent.click(screen.getByRole('radio', { name: 'Page Bilingual' }));
    const buttons = await screen.findAllByRole('button', { name: 'Translate paragraph' });
    fireEvent.click(buttons[0]);
    expect(await screen.findByText('来自在线翻译的段落')).toBeVisible();
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get('q')).toBe(sourceText[0]);
    expect(pdf.visible).toHaveBeenCalledTimes(2);
  });

  it('recognizes an existing area, reuses its PNG on a mode switch, copies LaTeX, and appends a comment', async () => {
    await translationStorage.writeSettings({ ...defaultTranslationSettings, ai: { ...ai, visionModel: 'vision-only' } });
    const initial = stream();
    const formula = stream();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(initial.response).mockResolvedValueOnce(formula.response);
    vi.stubGlobal('fetch', fetcher);
    const { container, docId } = await openWorkspace({
      id: 'area-a', kind: 'area', pageNumber: 1, rects: [{ x: .1, y: .2, width: .3, height: .4 }],
      color: 'mint', quote: '', comment: 'Original comment', createdAt: 10, updatedAt: 10,
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Recognize area with AI' }));
    expect(screen.getByRole('tab', { name: 'Translate' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('img', { name: 'Cropped PDF area' })).toHaveAttribute('src', 'data:image/png;base64,crop');
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Formula → LaTeX' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(pdf.offscreen).toHaveBeenCalledExactlyOnceWith(360, 640);
    const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(body.model).toBe('vision-only');
    expect(body.messages[1].content[1].image_url.url).toBe('data:image/png;base64,crop');
    await act(async () => formula.push('Formula:\n$$E=mc^2$$'));
    await waitFor(() => expect(container.querySelector('.math-block .katex-html')).toBeVisible());
    await act(async () => { formula.push('\nEnergy and mass.'); formula.finish(); });

    fireEvent.click(await screen.findByRole('button', { name: 'Copy LaTeX' }));
    expect(clipboard).toHaveBeenCalledWith('E=mc^2');
    fireEvent.click(screen.getByRole('button', { name: 'Save to area note' }));
    expect(await screen.findByText('Saved to notes.')).toBeVisible();
    expect(await annotationStorage.list(docId)).toMatchObject([
      { id: 'area-a', comment: 'Original comment\n\nFormula:\n$$E=mc^2$$\nEnergy and mass.' },
    ]);
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
    expect(await screen.findByDisplayValue(/Original comment[\s\S]+Energy and mass/)).toBeVisible();
    expect(pdf.visible).toHaveBeenCalledTimes(2);
  });

  it('opens a closed inspector as an overlay after an Area AI drag without resizing or redrawing the PDF', async () => {
    await readerStorage.writePreferences({
      ...initialState().preferences, fitMode: 'fit-width', rightInspectorOpen: false, locale: 'en',
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(complete('Recognized chart.'));
    vi.stubGlobal('fetch', fetcher);
    const { viewer, docId } = await openWorkspace();
    expect(screen.queryByRole('tab', { name: 'Translate' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Area AI' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Area AI' }));
    const placement = viewer.querySelector('.annotation-placement')!;
    vi.spyOn(placement, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 40, 600, 800));
    fireEvent.pointerDown(placement, { pointerId: 1, button: 0, clientX: 80, clientY: 120 });
    fireEvent.pointerMove(placement, { pointerId: 1, clientX: 200, clientY: 280 });
    fireEvent.pointerUp(placement, { pointerId: 1, clientX: 200, clientY: 280 });
    expect(await screen.findByText('Recognized chart.')).toBeVisible();
    expect(viewer.closest('.workspace')).toHaveAttribute('data-inspector-overlay', 'true');
    await act(async () => resizeCallbacks.forEach((callback) => callback()));
    const [area] = await annotationStorage.list(docId);
    expect(area.kind).toBe('area');
    expect(area.rects[0].x).toBeCloseTo(.1);
    expect(pdf.offscreen).toHaveBeenCalledExactlyOnceWith(240, 320);
    expect(pdf.visible).toHaveBeenCalledOnce();
  });

  it('localizes Phase 7 and saves, redacts, and restores streaming and vision model settings', async () => {
    const { viewer } = await openWorkspace();
    const translation = screen.getByRole('region', { name: 'Lookup' });
    fireEvent.click(within(translation.closest<HTMLElement>('.translate-panel')!).getByRole('button', { name: 'Translation settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Translation settings' });
    const streaming = within(dialog).getByRole('checkbox', { name: 'Stream responses' });
    expect(streaming).toBeChecked();
    fireEvent.click(streaming);
    fireEvent.change(within(dialog).getByLabelText('Vision model (optional)'), { target: { value: 'reader-vision' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(await translationStorage.readSettings()).toMatchObject({ ai: { streaming: false, visionModel: 'reader-vision' } });

    const backup = await createWorkspaceBackup();
    expect(backup.appVersion).toBe('0.19.0');
    expect(backup.data.translationSettings?.ai).toMatchObject({
      apiKey: '', streaming: false, visionModel: 'reader-vision',
    });
    await translationStorage.writeSettings({ ...defaultTranslationSettings, ai: { ...ai, apiKey: 'existing-key' } });
    await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify(backup)));
    expect(await translationStorage.readSettings()).toMatchObject({
      ai: { apiKey: 'existing-key', streaming: false, visionModel: 'reader-vision' },
    });

    await switchLanguage('中文');
    expect(screen.getByRole('radio', { name: '查词与追问' })).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: '本页双语' }));
    expect(await screen.findByText('2 个段落')).toBeVisible();
    expect(screen.getByRole('button', { name: '翻译本页' })).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: '查词与追问' }));
    const chineseLookup = screen.getByRole('region', { name: '查词与追问' });
    fireEvent.click(within(chineseLookup.closest<HTMLElement>('.translate-panel')!).getByRole('button', { name: '翻译设置' }));
    const chineseSettings = await screen.findByRole('dialog', { name: '翻译设置' });
    expect(within(chineseSettings).getByRole('checkbox', { name: '启用流式输出' })).not.toBeChecked();
    expect(within(chineseSettings).getByLabelText('视觉识别模型（可选）')).toHaveValue('reader-vision');
    fireEvent.click(within(chineseSettings).getByRole('button', { name: '关闭设置' }));
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(complete('{"summaryZh":"测试译文"}'));
    vi.stubGlobal('fetch', fetcher);
    submit(within(chineseLookup).getByRole('textbox', { name: '查词或翻译' }), 'A Chinese UI lookup.');
    expect(await within(chineseLookup).findByRole('button', { name: '语法拆解' })).toBeVisible();
    expect(within(chineseLookup).getByRole('button', { name: '语境解析' })).toBeVisible();
    expect(within(chineseLookup).getByRole('button', { name: '地道表达' })).toBeVisible();
    expect(within(chineseLookup).getByRole('textbox', { name: '追问' })).toBeVisible();
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).stream).toBe(false);
    expect(viewer.querySelector('.pdf-canvas')).toBeInTheDocument();
    expect(pdf.visible).toHaveBeenCalledTimes(2);
  });
});

describe('AI sidebar in the reading workspace', () => {
  it('shows the history omission receipt and preserves local messages after a shorter retry', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(complete('First response'))
      .mockResolvedValueOnce(new Response('maximum context length exceeded', { status: 400 }))
      .mockResolvedValueOnce(complete('Second response'));
    vi.stubGlobal('fetch', fetcher);
    await openWorkspace();
    fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
    const input = await screen.findByRole('textbox', { name: 'Ask anything' });
    submit(input, 'First question');
    expect(await screen.findByText('First response')).toBeVisible();
    submit(input, 'Second question');
    expect(await screen.findByText('Second response')).toBeVisible();
    expect(screen.getByText('Earlier messages were left out to fit this model.')).toBeVisible();
    expect(screen.getByText('First response')).toBeVisible();
    expect(fetcher).toHaveBeenCalledTimes(3);
    const retry = JSON.parse(String(fetcher.mock.calls[2][1]?.body));
    expect(retry.messages.slice(1)).toEqual([{ role: 'user', content: 'Second question' }]);
    expect(retry.tools).toEqual(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).tools);
  });

  it('offers a new question after a cutoff without replaying tools or consuming the draft', async () => {
    const response = Response.json({ choices: [{ finish_reason: 'length', message: {
      content: 'Partial reply', tool_calls: [{ id: 'cut', function: { name: 'go_to', arguments: '{"page":2}' } }],
    } }] });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response).mockResolvedValueOnce(complete('The rest'));
    vi.stubGlobal('fetch', fetcher);
    await openWorkspace();
    fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
    const input = await screen.findByRole('textbox', { name: 'Ask anything' });
    submit(input, 'Explain the result');
    expect(await screen.findByText('The reply reached the model’s length limit.')).toBeVisible();
    expect(screen.getByText('Partial reply')).toBeVisible();
    expect(screen.getByText('Not run')).toBeVisible();
    expect(fetcher).toHaveBeenCalledOnce();
    fireEvent.change(input, { target: { value: 'Keep this draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('The rest')).toBeVisible();
    expect(input).toHaveValue('Keep this draft');
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(body.messages.slice(1)).toEqual([
      { role: 'user', content: 'Explain the result' },
      { role: 'assistant', content: expect.stringContaining('Partial reply') },
      { role: 'user', content: expect.stringContaining('Continue the previous reply') },
    ]);
    expect(JSON.stringify(body.messages)).not.toContain('tool_calls');
  });

  it('keeps the draft and pending reply across tabs and sends only the conversation', async () => {
    const reply = stream();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(reply.response)
      .mockResolvedValueOnce(complete('Second answer')).mockResolvedValueOnce(complete('Fresh answer'));
    vi.stubGlobal('fetch', fetcher);
    const { viewer, canvas } = await openWorkspace();
    const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
    tab('AI');
    const input = await screen.findByRole('textbox', { name: 'Ask anything' });
    fireEvent.change(input, { target: { value: '你好' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    const body = (i: number) => JSON.parse(String(fetcher.mock.calls[i][1]?.body));
    expect(body(0).messages).toEqual([{ role: 'system', content: expect.any(String) }, { role: 'user', content: '你好' }]);
    expect(JSON.stringify(body(0))).not.toContain('phase7.pdf');
    fireEvent.change(input, { target: { value: 'Why?' } });
    tab('Translate');
    await act(async () => reply.push('First answer'));
    tab('AI');
    expect(await screen.findByText('First answer')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Ask anything' })).toHaveValue('Why?');
    await act(async () => reply.finish());
    fireEvent.click(await screen.findByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Second answer')).toBeVisible();
    expect(body(1).messages.slice(1)).toEqual([
      { role: 'user', content: '你好' }, { role: 'assistant', content: 'First answer' },
      { role: 'user', content: 'Why?' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    submit(screen.getByRole('textbox', { name: 'Ask anything' }), 'Fresh question');
    expect(await screen.findByText('Fresh answer')).toBeVisible();
    expect(body(2).messages).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Previous chats' }));
    fireEvent.click(screen.getByRole('button', { name: '你好' }));
    expect(screen.getByText('Second answer')).toBeVisible();
    expect(viewer.querySelector('.pdf-canvas')).toBe(canvas);
    expect(pdf.visible).toHaveBeenCalledTimes(2);
    expect(await (await getDatabase()).count('translationCache')).toBe(0);
  });

  it('aborts a stream, retains its partial text and retries without replaying partial output', async () => {
    const reply = stream();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(reply.response)
      .mockResolvedValueOnce(new Response(null, { status: 429 })).mockResolvedValueOnce(complete('Done now'));
    vi.stubGlobal('fetch', fetcher);
    await openWorkspace();
    fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
    submit(await screen.findByRole('textbox', { name: 'Ask anything' }), 'Explain');
    await act(async () => reply.push('Partial answer'));
    expect(await screen.findByText('Partial answer')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(screen.getByText('Partial answer')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/HTTP 429/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Done now')).toBeVisible();
    expect(fetcher.mock.calls[2][1]?.body).toEqual(fetcher.mock.calls[0][1]?.body);
  });
});

it('explains DeepSeek setup and keeps testing separate from enabling chat', async () => {
  await translationStorage.writeSettings(defaultTranslationSettings);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(complete('OK'));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  fireEvent.change(input, { target: { value: 'Keep this question' } });
  expect(screen.getByText(/AI is off/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Connect AI' }));
  fireEvent.click(await screen.findByRole('button', { name: 'DeepSeek' }));
  const test = screen.getByRole('button', { name: 'Test connection' });
  expect(test).toBeDisabled();
  expect(screen.getByText('This provider requires an API key.')).toBeVisible();
  fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'mock-key' } });
  fireEvent.click(test);
  expect(await screen.findByText(/Connection successful.*AI is off/)).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0][1]?.body)).not.toContain('Keep this question');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Enable AI chat and translation' }));
  expect(screen.getByText(/Connection successful.*Save settings/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled());
  expect(input).toHaveValue('Keep this question');
  expect(screen.queryByText(/AI is off/)).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('returns from AI setup with the unsent question and uses the saved connection', async () => {
  await translationStorage.writeSettings({ ...defaultTranslationSettings, ai: { ...ai, enabled: false } });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(complete('Connected'));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  fireEvent.change(input, { target: { value: 'A draft' } });
  expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Connect AI' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Enable AI chat and translation' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled());
  expect(fetcher).not.toHaveBeenCalled();
  expect(input).toHaveValue('A draft');
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(await screen.findByText('Connected')).toBeVisible();
  expect(fetcher.mock.calls[0][0]).toBe(ai.baseUrl + '/chat/completions');
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer test-key');
});

it('fills a view example without sending until the user submits', async () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Reader commands' }), { target: { value: 'Zoom to 125%' } });
  expect(input).toHaveValue('Zoom to 125%');
  expect(screen.getByText('View controls only · No PDF text sent')).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
});

it('changes page, zoom and layout together and restores the original fit mode', async () => {
  const tool = (name: string, args: object) => ({ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ choices: [{ message: {
    tool_calls: [tool('go_to', { page: 2 }), tool('set_zoom', { percent: 125 }), tool('set_view_mode', { mode: 'double' })],
  } }] }));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, '跳到第 2 页，把当前窗格放大到 125%，切换到双页模式');
  expect(await screen.findByText('Page 2 · 125% · Double page')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');
  fireEvent.click(screen.getByRole('button', { name: 'Restore view' }));
  expect(await screen.findByText('View restored')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('changes the displayed page without granting PDF access or sending the previous answer', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(complete('private previous answer'))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { tool_calls: [
      { id: 'nav', type: 'function', function: { name: 'go_to', arguments: '{"page":2}' } },
    ] } }] }));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'hello');
  await screen.findByText('private previous answer');
  submit(input, 'Go to page 2');
  expect(await screen.findByText('Jumped to page 2.')).toBeVisible();
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2'));
  const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
  expect(body.tools).toHaveLength(1);
  expect(body.tools[0].function.name).toBe('go_to');
  expect(JSON.stringify(body.messages)).not.toMatch(/private previous answer|excerpts|Text on page two/);
  fetcher.mockResolvedValueOnce(viewResponse('request_pdf_access'));
  submit(input, 'Explain page 2');
  expect(await screen.findByRole('button', { name: 'Allow and send' })).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(String(fetcher.mock.calls[2][1]?.body)).not.toMatch(/excerpts|Text on page two/);
});

it('reports mixed read and bookmark calls without applying anything before approval', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ choices: [{ message: {
    tool_calls: [
      { id: 'bookmark', type: 'function', function: { name: 'propose_bookmarks', arguments: JSON.stringify({
        items: [{ sourceId: 's1', title: 'Start here' }, { sourceId: 's3', title: 'Guessed page' }],
      }) } },
      { id: 'read', type: 'function', function: { name: 'read_page', arguments: '{"page":2}' } },
    ],
  } }] }));
  vi.stubGlobal('fetch', fetcher);
  const { docId } = await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  fireEvent.change(input, { target: { value: 'Bookmark the overview on page 1' } });
  expect(screen.getByText('Read this PDF and suggest changes for review')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  fireEvent.click(screen.getByRole('button', { name: 'Allow and send' }));
  await screen.findByRole('button', { name: 'Apply selected (1)' });
  const log = within(screen.getByRole('list', { name: 'Tool activity' }));
  expect(log.getByText('Excerpts found · 1')).toBeVisible();
  expect(log.getByText('Suggestions checked · 1/2')).toBeVisible();
  expect(screen.getByText('Invalid suggestion skipped')).toBeVisible();
  expect(screen.queryByText('Guessed page')).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(await annotationStorage.list(docId)).toHaveLength(0);
  const db = await getDatabase();
  expect(await db.count('assistantProposals')).toBe(0);
  expect(await db.count('bookmarks')).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Apply selected (1)' }));
  await waitFor(async () => expect(await db.getAll('bookmarks')).toMatchObject([{ title: 'Start here' }]));
});

it('requires disclaimer consent, applies an explicit highlight and keeps recovery after downgrade', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
    const { excerpts } = JSON.parse(JSON.parse(String(init?.body)).messages.at(-1).content);
    return Response.json({ choices: [{ message: { tool_calls: [{ id: 'a', type: 'function', function: {
      name: 'propose_highlights', arguments: JSON.stringify({ items: [
        { sourceId: 's1', quote: excerpts[0].text, comment: '', color: 'sky' },
      ] }),
    } }] } }] });
  });
  vi.stubGlobal('fetch', fetcher);
  const { docId } = await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  fireEvent.click(screen.getByRole('button', { name: 'reader' }));
  fireEvent.click(await screen.findByText('Advanced permissions'));
  const enable = screen.getByRole('button', { name: 'Enable full control' });
  expect(enable).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Allow automatic text highlights for this PDF'));
  fireEvent.click(enable);
  const dialog = screen.getByRole('dialog', { name: 'Full control disclaimer' });
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  expect(within(dialog).getByRole('button', { name: 'Confirm full control' })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('checkbox'));
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByText('Full control disclaimer')).toBeNull();
  fireEvent.click(enable);
  expect(screen.getByRole('button', { name: 'Confirm full control' })).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I understand these risks/));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm full control' }));
  closeSettings();
  await waitFor(() => expect(document.querySelector('.settings-dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Highlight this page' }));
  expect(screen.getByText(/Verified highlights on this page/)).toBeVisible();
  submit(input, (input as HTMLTextAreaElement).value);
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Allow and send' }));
  await screen.findByText('Automatic highlights · 1');
  expect(await annotationStorage.list(docId)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Stop and downgrade' }));
  expect(screen.queryByText(/Full control ·/)).toBeNull();
  fireEvent.click(screen.getByText('Automatic highlights · 1'));
  fireEvent.click(screen.getByRole('button', { name: /Undo batch/ }));
  await screen.findByText('Automatic highlights undone');
  expect(await annotationStorage.list(docId)).toHaveLength(0);
});

it('requests permission before reading, handles tool replies and revokes access', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(viewResponse('request_pdf_access')).mockResolvedValueOnce(Response.json({ choices: [{ message: {
    tool_calls: [{ id: 'call1', type: 'function', function: { name: 'read_page', arguments: '{"page":2}' } }],
  } }] })).mockResolvedValueOnce(complete('Evidence found'));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'Explain page 1');
  fireEvent.click(await screen.findByRole('button', { name: 'Allow and send' }));
  expect(await screen.findByText('Evidence found')).toBeVisible();
  const body = (i: number) => JSON.parse(String(fetcher.mock.calls[i][1]?.body));
  expect(JSON.stringify(body(0))).not.toMatch(/excerpts|Text on page two/);
  expect(JSON.stringify(body(0))).not.toContain(sourceText[0]);
  expect(body(1).messages.at(-1).content).toContain(sourceText[0]);
  expect(body(1).messages.at(-1).content).not.toContain('Text on page two.');
  expect(body(2).messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'call1', content: expect.stringContaining('Text on page two.') });
  fireEvent.click(screen.getByText(/Sources · 1, 2/));
  fireEvent.click(screen.getByRole('button', { name: /p. 2 Text on page two/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Stop PDF access' }));
  submit(input, '这篇文章的结论？');
  expect(screen.getByRole('button', { name: 'Allow and send' })).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it('previews a crop without creating a note, then sends it once and excludes it from backups', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(complete('A chart')).mockResolvedValueOnce(complete('A line'));
  vi.stubGlobal('fetch', fetcher);
  const { viewer, docId } = await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  fireEvent.change(input, { target: { value: 'Explain this figure' } });
  fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
  fireEvent.click(screen.getByRole('button', { name: 'Capture area' }));
  const placement = viewer.querySelector('.annotation-placement')!;
  vi.spyOn(placement, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 40, 600, 800));
  fireEvent.pointerDown(placement, { pointerId: 1, button: 0, clientX: 80, clientY: 120 });
  fireEvent.pointerUp(placement, { pointerId: 1, clientX: 200, clientY: 280 });
  expect(await screen.findByAltText('Capture area')).toBeVisible();
  expect(input).toHaveValue('Explain this figure');
  expect(fetcher).not.toHaveBeenCalled();
  expect(await annotationStorage.list(docId)).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(await screen.findByText('A chart')).toBeVisible();
  expect(fetcher.mock.calls[0][1]?.body).toContain('data:image/png;base64,crop');
  submit(input, 'What else?');
  expect(await screen.findByText('A line')).toBeVisible();
  expect(fetcher.mock.calls[1][1]?.body).not.toContain('data:image');
  const backup = await createWorkspaceBackup({ includeChats: true });
  expect(backup.data.chats?.[0].messages[0][0].answer).toBe('A chart');
  expect(JSON.stringify(backup)).not.toContain('data:image');
  expect((await createWorkspaceBackup()).data.chats).toBeUndefined();
  const { serializeSyncSnapshot } = await import('../src/core/sync/types');
  expect(serializeSyncSnapshot(backup)).not.toContain('A chart');
  const db = await getDatabase();
  await db.clear('conversations');
  await db.clear('conversationMessages');
  await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify(backup)));
  expect((await db.get('conversationMessages', docId))?.[0][0].answer).toBe('A chart');
});

it('drafts a Chinese highlight request, waits for consent and explains a text-only response', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(complete('仅文字建议'));
  vi.stubGlobal('fetch', fetcher);
  const { docId } = await openWorkspace();
  await switchLanguage('中文');
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  fireEvent.click(await screen.findByRole('button', { name: '高亮本页重点' }));
  expect(screen.getByRole('textbox', { name: '有什么想问的？' })).toHaveValue('请高亮当前页最重要的原句，最多三句，逐字引用原文。');
  fireEvent.click(screen.getByRole('button', { name: '发送消息' }));
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '允许并发送' }));
  expect(await screen.findByText(/模型只返回了文字/)).toBeVisible();
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(body.tools).toContainEqual(expect.objectContaining({ function: expect.objectContaining({ name: 'propose_highlights' }) }));
  expect(await annotationStorage.list(docId)).toEqual([]);
});

it('previews a grounded AI highlight, cancels, regenerates, confirms once and undoes', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
    const body = JSON.parse(String(init?.body));
    const { excerpts } = JSON.parse(body.messages.at(-1).content);
    const source = excerpts.find((item: { text: string }) => item.text === sourceText[0]);
    return Response.json({ choices: [{ message: {
      tool_calls: [{ id: 'note1', type: 'function', function: { name: 'propose_notes', arguments: JSON.stringify({
        sourceId: source.sourceId, quote: sourceText[0], color: 'amber', comment: 'An introduction to the method.',
      }) } }],
    } }] });
  });
  vi.stubGlobal('fetch', fetcher);
  const { viewer, docId } = await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Highlight this page' }));
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  fireEvent.click(screen.getByRole('button', { name: 'Allow and send' }));
  expect(await screen.findByText('Annotation preview')).toBeVisible();
  expect(viewer.querySelector('.chat-mark-preview')).toBeTruthy();
  expect(await annotationStorage.list(docId)).toEqual([]);
  fireEvent.click(within(document.querySelector<HTMLElement>('.chat-proposal')!).getByRole('button', { name: 'Cancel' }));
  expect(viewer.querySelector('.chat-mark-preview')).toBeNull();
  expect(await annotationStorage.list(docId)).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
  const apply = await screen.findByRole('button', { name: 'Apply annotation' });
  fireEvent.click(apply);
  fireEvent.click(apply);
  expect(await screen.findByText('Export annotated PDF')).toBeVisible();
  expect(await annotationStorage.list(docId)).toMatchObject([{ quote: sourceText[0], comment: 'An introduction to the method.',
    kind: 'highlight', pageNumber: 1, color: 'amber' }]);
  expect(await (await getDatabase()).count('assistantProposals')).toBe(1);
  expect(fetcher).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText('Undo'));
  await waitFor(async () => expect(await annotationStorage.list(docId)).toEqual([]));
  expect(await screen.findByText('Annotation removed')).toBeVisible();
});

it('saves only an answer, preserves a follow-up draft and returns to the archived conversation', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(complete('An independent explanation.'));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'A private question');
  const add = await screen.findByRole('button', { name: 'Add to notebook' });
  fireEvent.change(input, { target: { value: 'Unsaved follow-up' } });
  fireEvent.click(add);
  const show = await screen.findByRole('button', { name: 'Show in notebook' });
  expect(input).toHaveValue('Unsaved follow-up');
  expect(screen.queryByRole('textbox', { name: 'AI answer' })).toBeNull();
  fireEvent.click(show);
  expect(await screen.findByRole('textbox', { name: 'AI answer' })).toHaveValue('An independent explanation.');
  const pages = (await createWorkspaceBackup()).data.notebookPages!;
  expect(pages[0].blocks[0].anchors).toBeUndefined();
  expect(JSON.stringify(pages)).not.toMatch(/private question|Unsaved follow-up|test-key/);
  fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open original conversation' }));
  await waitFor(() => expect(input).toHaveValue('Unsaved follow-up'));
  expect(fetcher).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Close notebook' }));
});

it('edits and restores offline notebook paragraphs with keyboard undo', async () => {
  await translationStorage.writeSettings(defaultTranslationSettings);
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Notebook' }));
  fireEvent.click(await screen.findByRole('button', { name: /Add paragraph/ }));
  const field = await screen.findByRole('textbox', { name: 'Paragraph' });
  fireEvent.change(field, { target: { value: 'Draft text' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(screen.getAllByRole('textbox', { name: 'Paragraph' })).toHaveLength(2);
  fireEvent.keyDown(field, { key: 'z', ctrlKey: true });
  expect(screen.getByRole('textbox', { name: 'Paragraph' })).toHaveValue('Draft text');
  fireEvent.click(screen.getByRole('button', { name: 'Close notebook' }));
  fireEvent.click(screen.getByRole('button', { name: 'Notebook' }));
  expect(await screen.findByRole('textbox', { name: 'Paragraph' })).toHaveValue('Draft text');
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Close notebook' }));
});

it('restores the notebook on the matching document, resizes by keyboard and forgets a closed split', async () => {
  const { book, flushNotebook, showPage } = await import('../src/core/notebook/storage');
  const { layoutKey, readDock, dock } = await import('../src/core/notebook/layout');
  const { docId, unmount } = await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Notebook' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Move notebook below PDF' }));
  const divider = screen.getByRole('separator', { name: 'Resize notebook' });
  expect(divider).toHaveAttribute('aria-orientation', 'horizontal');
  fireEvent.keyDown(divider, { key: 'ArrowUp' });
  expect(divider).toHaveAttribute('aria-valuenow', '47');
  const saved = readDock();
  expect(saved).toMatchObject({ direction: 'horizontal', documentId: docId, ordinal: 0, pageId: 'pdf-' + docId });
  await flushNotebook();
  unmount();
  pdf.visible.mockClear();
  book.patch({ pageId: undefined });
  dock.patch({ direction: 'vertical', ratio: .42, host: undefined });
  await openWorkspace();
  expect(await screen.findByRole('separator', { name: 'Resize notebook' })).toHaveAttribute('aria-valuenow', '47');
  fireEvent.click(screen.getByRole('button', { name: 'Close notebook' }));
  expect(localStorage.getItem(layoutKey)).toBeNull();
  expect(screen.queryByRole('separator', { name: 'Resize notebook' })).toBeNull();
  showPage();
  dock.patch({ direction: 'vertical', ratio: .42 });
});

it('reviews mixed suggestions, applies only checked items once and undoes the batch together', async () => {
  const call = (name: string, items: object[]) => ({ id: name, type: 'function',
    function: { name, arguments: JSON.stringify({ items }) } });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ choices: [{ message: { tool_calls: [
    call('propose_highlights', [{ sourceId: 's1', quote: sourceText[0], comment: '', color: 'sky' }]),
    call('propose_bookmarks', [{ sourceId: 's1', title: 'Start here' }]),
    call('propose_reading_notes', [{ sourceId: 's1', kind: 'heading', text: 'My outline' },
      { sourceId: 's1', kind: 'paragraph', text: 'Omit this' }, { sourceId: 's99', kind: 'list', text: 'Invalid' }]),
  ] } }] })));
  const { viewer, docId } = await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  submit(await screen.findByRole('textbox', { name: 'Ask anything' }), 'Highlight the overview on page 1, bookmark it and take reading notes');
  fireEvent.click(screen.getByRole('button', { name: 'Allow and send' }));
  expect(await screen.findByText('Invalid suggestion skipped')).toBeVisible();
  const card = within(document.querySelector<HTMLElement>('.chat-proposal')!);
  expect(viewer.querySelector('.chat-mark-preview')).toBeTruthy();
  const checks = card.getAllByRole('checkbox');
  expect(checks).toHaveLength(4);
  checks.forEach(check => fireEvent.click(check));
  expect(card.getByRole('button', { name: 'Apply selected (0)' })).toBeDisabled();
  expect(viewer.querySelector('.chat-mark-preview')).toBeNull();
  checks.slice(0, 3).forEach(check => fireEvent.click(check));
  const db = await getDatabase();
  expect(await db.count('assistantProposals')).toBe(0);
  const apply = card.getByRole('button', { name: 'Apply selected (3)' });
  fireEvent.click(apply);
  fireEvent.click(apply);
  expect(await screen.findByText('Suggestions applied · 3')).toBeVisible();
  expect(await db.count('assistantProposals')).toBe(1);
  expect(await annotationStorage.list(docId)).toMatchObject([{ quote: sourceText[0] }]);
  expect(await db.getAll('bookmarks')).toMatchObject([{ title: 'Start here' }]);
  expect(await db.getAll('notebookPages')).toMatchObject([{ blocks: [{ text: 'My outline' }] }]);
  fireEvent.click(screen.getByText('Undo'));
  expect(await screen.findByText('Suggestions undone')).toBeVisible();
  expect(await annotationStorage.list(docId)).toEqual([]);
  expect(await db.count('bookmarks')).toBe(0);
  expect(await db.getAll('notebookPages')).toMatchObject([{ blocks: [], deletedAt: expect.any(Number) }]);
});

function mockRevision(replacement: string) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ choices: [{ message: {
    tool_calls: [{ id: 'edit', type: 'function', function: { name: 'propose_text_revision',
      arguments: JSON.stringify({ replacement }) } }],
  } }] }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

it('sends only a clicked comment and instruction, previews the diff, applies once and undoes', async () => {
  const fetcher = mockRevision('Clear comment');
  const note = { id: 'private-id', kind: 'highlight' as const, pageNumber: 1, rects: [{ x: .1, y: .2, width: .3, height: .04 }],
    color: 'mint' as const, quote: 'Private PDF passage', comment: 'Original comment', createdAt: 10, updatedAt: 10 };
  const { docId } = await openWorkspace(note);
  fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Revise comment with AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  expect(await screen.findByText('Original comment', { selector: '.chat-excerpt' })).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
  submit(input, 'Make the comment clearer');
  const apply = await screen.findByRole('button', { name: 'Apply revision' });
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(body.tools.map((tool: { function: { name: string } }) => tool.function.name)).toEqual(['propose_text_revision']);
  expect(JSON.parse(body.messages[1].content)).toEqual({ instruction: 'Make the comment clearer', text: note.comment });
  for (const privateValue of [docId, note.id, note.quote]) expect(JSON.stringify(body)).not.toContain(privateValue);
  expect(document.querySelector('.chat-revision del')).toHaveTextContent('Original');
  expect(document.querySelector('.chat-revision ins')).toHaveTextContent('Clear');
  expect(await annotationStorage.list(docId)).toMatchObject([note]);
  fireEvent.click(apply);
  fireEvent.click(apply);
  await screen.findByText('Undo');
  expect(await annotationStorage.list(docId)).toMatchObject([{ id: note.id, comment: 'Clear comment', quote: note.quote, rects: note.rects }]);
  expect(await (await getDatabase()).count('assistantProposals')).toBe(1);
  fireEvent.click(screen.getByText('Undo'));
  expect(await screen.findByText('Revision undone')).toBeVisible();
  expect(await annotationStorage.list(docId)).toMatchObject([{ comment: note.comment }]);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('rejects a revision after a pending manual edit and applies a fresh notebook revision', async () => {
  mockRevision('New paragraph');
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Notebook' }));
  fireEvent.click(await screen.findByRole('button', { name: /Add paragraph/ }));
  const field = await screen.findByRole('textbox', { name: 'Paragraph' });
  fireEvent.change(field, { target: { value: 'Original paragraph' } });
  async function suggest() {
    fireEvent.click(await screen.findByRole('button', { name: 'Revise paragraph with AI' }));
    await screen.findByPlaceholderText('How should this text change?');
    submit(screen.getByRole('textbox', { name: 'Ask anything' }), 'Rephrase');
    return screen.findByRole('button', { name: 'Apply revision' });
  }
  const apply = await suggest();
  fireEvent.change(field, { target: { value: 'My newer draft' } });
  fireEvent.click(apply);
  expect(await screen.findByText(/This text has changed/)).toBeVisible();
  expect(field).toHaveValue('My newer draft');
  expect(await (await getDatabase()).count('assistantProposals')).toBe(0);
  fireEvent.click(await suggest());
  await waitFor(() => expect(field).toHaveValue('New paragraph'));
  await screen.findByText('Undo');
  fireEvent.keyDown(field, { key: 'z', ctrlKey: true });
  await waitFor(() => expect(field).toHaveValue('My newer draft'));
  fireEvent.keyDown(field, { key: 'z', ctrlKey: true, shiftKey: true });
  await waitFor(() => expect(field).toHaveValue('New paragraph'));
  fireEvent.click(screen.getByRole('button', { name: 'Close notebook' }));
});

it('revises a shared comment through its notebook quote without changing the quote snapshot', async () => {
  mockRevision('Updated shared comment');
  const { docId } = await openWorkspace({
    id: 'shared', kind: 'highlight', pageNumber: 1, rects: [{ x: .1, y: .2, width: .3, height: .04 }],
    color: 'mint', quote: 'Preserve this quote', comment: 'Shared draft', createdAt: 10, updatedAt: 10,
  });
  fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add to notebook' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Show in notebook' }));
  const notebook = within(document.querySelector<HTMLElement>('.notebook')!);
  fireEvent.click(await notebook.findByRole('button', { name: 'Revise comment with AI' }));
  submit(await screen.findByPlaceholderText('How should this text change?'), 'Improve');
  const card = within((await screen.findByRole('button', { name: 'Apply revision' })).closest<HTMLElement>('.chat-revision')!);
  fireEvent.click(card.getByRole('button', { name: 'Cancel' }));
  expect(await annotationStorage.list(docId)).toMatchObject([{ comment: 'Shared draft' }]);
  expect(await (await getDatabase()).count('assistantProposals')).toBe(0);
  fireEvent.click(notebook.getByRole('button', { name: 'Revise comment with AI' }));
  submit(await screen.findByPlaceholderText('How should this text change?'), 'Improve again');
  fireEvent.click(await screen.findByRole('button', { name: 'Apply revision' }));
  expect(await notebook.findByDisplayValue('Updated shared comment')).toBeVisible();
  expect(await annotationStorage.list(docId)).toMatchObject([{ id: 'shared', comment: 'Updated shared comment', quote: 'Preserve this quote' }]);
  expect(await (await getDatabase()).getAll('notebookPages')).toMatchObject([{ blocks: [
    { annotationId: 'shared', text: 'Preserve this quote', detail: 'Shared draft' },
  ] }]);
  fireEvent.click(screen.getByRole('button', { name: 'Close notebook' }));
});

function viewResponse(name: string, args: object = {}) {
  return Response.json({ choices: [{ message: { tool_calls: [
    { id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } },
  ] } }] });
}

it('reviews a reading theme locally with cancel and undo', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => viewResponse('set_reading_preferences', { theme: 'dark' })));
  const { container } = await openWorkspace();
  const shell = container.querySelector('.app-shell')!;
  const previous = shell.getAttribute('data-theme');
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'Switch to dark theme');
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(shell).toHaveAttribute('data-theme', previous);
  submit(input, 'Switch to dark theme');
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm change' }));
  expect(shell).toHaveAttribute('data-theme', 'dark');
  fireEvent.click(screen.getByRole('button', { name: 'Restore view' }));
  expect(shell).toHaveAttribute('data-theme', previous);
});

it('previews a change the model inferred from free wording, then applies and restores it', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => viewResponse('set_reading_preferences', { theme: 'dark' }));
  vi.stubGlobal('fetch', fetcher);
  const { container } = await openWorkspace();
  const shell = container.querySelector('.app-shell')!;
  const previous = shell.getAttribute('data-theme');
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'My eyes hurt at night, could you tone everything down?');
  expect(await screen.findByText('dark theme')).toBeVisible();
  expect(shell).toHaveAttribute('data-theme', previous);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(shell).toHaveAttribute('data-theme', previous);
  submit(input, 'My eyes hurt at night, could you tone everything down?');
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm change' }));
  expect(shell).toHaveAttribute('data-theme', 'dark');
  fireEvent.click(screen.getByRole('button', { name: 'Restore view' }));
  await waitFor(() => expect(shell).toHaveAttribute('data-theme', previous));
  expect(JSON.stringify(fetcher.mock.calls)).not.toMatch(/phase7.pdf|Overview of this method|excerpts/);
});

it('turns the page at once from free wording, then restores it, without PDF access', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(viewResponse('get_view_state'))
    .mockResolvedValueOnce(viewResponse('go_to', { page: 2 })).mockResolvedValueOnce(complete('You are one page further.'));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  submit(await screen.findByRole('textbox', { name: 'Ask anything' }), 'Take me one further along');
  expect(await screen.findByText('You are one page further.')).toBeVisible();
  const page = screen.getByRole('textbox', { name: 'Page number' });
  expect(page).toHaveValue('2');
  expect(screen.getByText('Jumped to page 2.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm change' })).toBeNull();
  const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
  expect(body.messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringContaining('Page 1') });
  expect(JSON.stringify(fetcher.mock.calls)).not.toMatch(/phase7.pdf|Text on page two/);
  fireEvent.click(screen.getByRole('button', { name: 'Restore view' }));
  expect(await screen.findByText('View restored')).toBeVisible();
  expect(page).toHaveValue('1');
  expect(screen.queryByRole('button', { name: 'Allow and send' })).toBeNull();
});

it('marks from free wording: asks for the PDF, waits for review, then goes on from what was kept', async () => {
  const free = 'Pick out the line that matters most in here and colour it in, then jot down why';
  let id = 0;
  const tool = (...calls: [string, object][]) => Response.json({ choices: [{ message: { tool_calls: calls.map(([name, args]) =>
    ({ id: 'call' + id++, type: 'function', function: { name, arguments: JSON.stringify(args) } })) } }] });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tool(['request_pdf_access', {}]))
    .mockResolvedValueOnce(tool(['propose_highlights', { items: [{ sourceId: 's1', quote: 'Not in the paper', comment: '', color: 'sky' }] }]))
    .mockImplementationOnce(async (_, init) => {
      const granted = JSON.parse(String(init?.body)).messages.find((m: { role: string }) => m.role === 'tool');
      const { sourceId } = JSON.parse(granted.content).excerpts.find((e: { text: string }) => e.text.includes(sourceText[0]));
      return tool(['propose_highlights', { items: [{ sourceId, quote: sourceText[0], comment: '', color: 'sky' }] }],
        ['continue_after_review', { steps: 'Write one line on why it matters' }]);
    })
    .mockResolvedValueOnce(complete('It states the whole claim.'));
  vi.stubGlobal('fetch', fetcher);
  const { docId } = await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  submit(await screen.findByRole('textbox', { name: 'Ask anything' }), free);
  const allow = await screen.findByRole('button', { name: 'Allow and send' });
  expect(String(fetcher.mock.calls[0][1]?.body)).not.toContain(sourceText[0]);
  fireEvent.click(allow);
  fireEvent.click(await screen.findByRole('button', { name: 'Apply selected (1)' }));
  expect(screen.getByText(/Write one line on why it matters/)).toBeVisible();
  expect(await screen.findByText('It states the whole claim.')).toBeVisible();
  expect(screen.getAllByText(free)).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledTimes(4);
  const sent = (i: number) => JSON.parse(String(fetcher.mock.calls[i][1]?.body));
  expect(sent(1).messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringContaining(sourceText[0]) });
  expect(sent(2).messages.at(-1).content).toContain('not in the PDF as quoted');
  expect(sent(3).messages.at(-1).content).toContain('applied 1 of 1');
  expect(await annotationStorage.list(docId)).toMatchObject([{ quote: sourceText[0], color: 'sky' }]);
  expect(screen.getByText('Suggestions applied · 1')).toBeVisible();
});

it('stops the remaining steps when the suggestions are cancelled or the PDF is refused', async () => {
  const tool = (...names: [string, object][]) => Response.json({ choices: [{ message: { tool_calls: names.map(([name, args]) =>
    ({ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } })) } }] });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tool(['request_pdf_access', {}])).mockResolvedValueOnce(complete('I can only speak in general.'))
    .mockResolvedValueOnce(tool(['set_reading_preferences', { theme: 'dark' }], ['continue_after_review', { steps: 'Open page 2' }]));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'Is the reasoning any good?');
  fireEvent.click(await screen.findByRole('button', { name: 'Send without PDF' }));
  expect(await screen.findByText('I can only speak in general.')).toBeVisible();
  const second = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
  expect(JSON.stringify(second)).not.toContain(sourceText[0]);
  expect(second.tools.map((t: { function: { name: string } }) => t.function.name)).not.toContain('request_pdf_access');
  submit(input, 'Night mode, and the second page after that');
  expect(await screen.findByText(/After you confirm · Open page 2/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('Change cancelled')).toBeVisible();
  expect(screen.queryByText(/After you confirm/)).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');
});

it('refuses corrupt cache and restores the verified tab without sending filenames', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(viewResponse('close_saved_tab', { index: 1 }))
    .mockResolvedValueOnce(viewResponse('close_saved_tab', { index: 1 }))
    .mockResolvedValueOnce(viewResponse('restore_tab'));
  vi.stubGlobal('fetch', fetcher);
  const { container, docId } = await openWorkspace();
  submit(screen.getByRole('textbox', { name: 'Page number' }), '2');
  const bytes = (await readerStorage.getDocumentBytes(docId))!;
  const other = new File([bytes, '\n'], 'second.pdf', { type: 'application/pdf' });
  Object.defineProperty(other, 'arrayBuffer', { value: async () => new Uint8Array([...bytes, 10]).buffer });
  fireEvent.change(container.querySelector('input[type="file"][accept*=".pdf"]')!, { target: { files: [other] } });
  const tabs = () => container.querySelectorAll('.document-tab');
  await waitFor(() => expect(tabs()).toHaveLength(2));
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  const db = await getDatabase();
  await db.put('documentBlobs', bytes.slice().reverse(), docId);
  submit(input, 'Close tab 1');
  const confirm = async () => fireEvent.click(await screen.findByRole('button', { name: 'Confirm change' }));
  await confirm();
  expect(await screen.findByText(/Cannot verify the cached PDF/)).toBeVisible();
  expect(tabs()).toHaveLength(2);
  await db.put('documentBlobs', bytes, docId);
  submit(input, 'Close tab 1');
  await confirm();
  await screen.findByText(/Tab closed/);
  expect(tabs().length).toBeLessThan(2);
  submit(input, 'Restore last tab');
  await confirm();
  await waitFor(() => expect(tabs()).toHaveLength(2));
  expect(container.querySelector('.document-tab[data-active="true"]')).toHaveTextContent('phase7.pdf');
  expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');
  expect(JSON.stringify(fetcher.mock.calls)).not.toMatch(/phase7.pdf|second.pdf|Overview of this method/);
});

it('opens the local save dialog and only changes desktop zoom after confirmation', async () => {
  const zoom = vi.fn(async (factor: number) => factor);
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(viewResponse('set_reading_preferences', { uiPercent: 110 }))
    .mockResolvedValueOnce(viewResponse('save_layout'));
  vi.stubGlobal('fetch', fetcher);
  await openWorkspace();
  vi.stubGlobal('lexipdfDesktop', { setZoomFactor: zoom, getZoomFactor: async () => zoom.mock.calls.at(-1)?.[0] ?? 1 });
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'Set UI zoom to 110%');
  const button = await screen.findByRole('button', { name: 'Confirm change' });
  expect(zoom).not.toHaveBeenCalled();
  fireEvent.click(button);
  await screen.findByText('Applied UI zoom 110%');
  expect(zoom).toHaveBeenCalledExactlyOnceWith(1.1);
  fireEvent.click(screen.getByRole('button', { name: 'Restore view' }));
  await screen.findByText('View restored');
  expect(zoom).toHaveBeenLastCalledWith(1);
  submit(input, 'Save current layout');
  expect(await screen.findByRole('dialog')).toBeVisible();
});

it('keeps the active PDF open if a draft appeared during review', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => viewResponse('close_saved_tab', { index: 2 })));
  const { container } = await openWorkspace();
  const other = new File(['%PDF-1.7'], 'other.pdf', { type: 'application/pdf' });
  Object.defineProperty(other, 'arrayBuffer', { value: async () => new TextEncoder().encode('%PDF-1.7').buffer });
  fireEvent.change(container.querySelector('input[type="file"][accept*=".pdf"]')!, { target: { files: [other] } });
  await waitFor(() => expect(container.querySelectorAll('.document-tab')).toHaveLength(2));
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'Close tab 2');
  const button = await screen.findByRole('button', { name: 'Confirm change' });
  fireEvent.change(input, { target: { value: 'Keep me' } });
  fireEvent.click(button);
  expect(await screen.findByText(/clear drafts/)).toBeVisible();
  expect(input).toHaveValue('Keep me');
  expect(container.querySelectorAll('.document-tab')).toHaveLength(2);
});

describe('undoing what the assistant did', () => {
  // The owner's acceptance prompt, word for word.
  const undoAll = '撤销你刚刚执行的所有操作，恢复到我原来的阅读状态。';
  let id = 0;
  const tools = (...calls: [string, object][]) => Response.json({ choices: [{ message: { tool_calls: calls.map(([name, args]) =>
    ({ id: 'undo' + id++, type: 'function', function: { name, arguments: JSON.stringify(args) } })) } }] });
  const highlight = (init?: RequestInit): [string, object] => {
    for (const { content } of JSON.parse(String(init?.body)).messages.toReversed()) {
      try {
        const hit = JSON.parse(content).excerpts?.find((e: { text: string }) => e.text.includes(sourceText[0]));
        if (hit) return ['propose_highlights', { items: [{ sourceId: hit.sourceId, quote: sourceText[0], comment: '', color: 'sky' }] }];
      } catch { /* prose */ }
    }
    throw new Error('No excerpt to quote');
  };
  const own = (docId: string): AnnotationRecord => ({ id: 'mine', documentId: docId, pageNumber: 1, kind: 'highlight', color: 'amber',
    rects: [{ x: .1, y: .5, width: .2, height: .02 }], quote: 'Mine', comment: 'My own note', createdAt: 1, updatedAt: 1 });

  /** One request that splits, jumps, marks after two confirmations, and jumps again afterwards. */
  async function task() {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tools(['split_view', { direction: 'vertical' }], ['go_to', { page: 2 }], ['request_pdf_access', {}]))
      .mockImplementationOnce(async (_, init) => tools(highlight(init), ['continue_after_review', { steps: 'Go back to page one' }]))
      .mockResolvedValueOnce(tools(['go_to', { page: 1 }])).mockResolvedValueOnce(complete('All done.'));
    vi.stubGlobal('fetch', fetcher);
    const workspace = await openWorkspace();
    await annotationStorage.save(own(workspace.docId));
    fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
    const input = await screen.findByRole('textbox', { name: 'Ask anything' });
    submit(input, 'Give me two panes with the later one on two, colour in the line that matters, then take me to the start');
    fireEvent.click(await screen.findByRole('button', { name: 'Allow and send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply selected (1)' }));
    expect(await screen.findByText('All done.')).toBeVisible();
    expect(await annotationStorage.list(workspace.docId)).toHaveLength(2);
    expect(workspace.container.querySelectorAll('.pdf-viewer, main[aria-label="PDF pages"]').length).toBeGreaterThan(0);
    return { ...workspace, fetcher, input, panes: () => screen.getAllByRole('main', { name: /PDF pages/ }).length };
  }
  const body = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, i: number) => JSON.parse(String(fetcher.mock.calls.at(i)![1]?.body));

  it('takes back a whole task across its rounds after one review, and leaves the reader’s own note', async () => {
    const { docId, fetcher, input, panes } = await task();
    expect(panes()).toBe(2);
    fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }]));
    submit(input, undoAll);
    const card = await screen.findByRole('region', { name: 'Undo' });
    expect(body(fetcher, -1).tools.map((t: { function: { name: string } }) => t.function.name)).toContain('undo_actions');
    expect(body(fetcher, -1).messages[0].content).toMatch(/can still undo.*1\. view .*Close the added pane.* and saved \(Highlight p\.1\)/);
    expect(within(card).getByText(sourceText[0])).toBeVisible();
    expect(within(card).getByText('Close the added pane')).toBeVisible();
    // Nothing goes before the reader agrees.
    expect(await annotationStorage.list(docId)).toHaveLength(2);
    expect(panes()).toBe(2);
    fireEvent.click(within(card).getByRole('button', { name: 'Undo these' }));
    expect(await screen.findByText('View restored · Undone · 1')).toBeVisible();
    expect(await annotationStorage.list(docId)).toMatchObject([{ id: 'mine', comment: 'My own note', updatedAt: 1 }]);
    expect(panes()).toBe(1);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');
    // Taken back means gone from the list: a second request finds nothing.
    fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }])).mockResolvedValueOnce(complete('Nothing is left to undo.'));
    submit(input, undoAll);
    expect(await screen.findByText('Nothing is left to undo.')).toBeVisible();
    expect(await annotationStorage.list(docId)).toHaveLength(1);
  });

  it('restores only the view at once, even after the reader moved on, and keeps the highlight', async () => {
    const { docId, fetcher, input, panes } = await task();
    const page = screen.getByRole('textbox', { name: 'Page number' });
    fireEvent.change(page, { target: { value: '2' } });
    fireEvent.submit(page.closest('form')!);
    await waitFor(() => expect(page).toHaveValue('2'));
    fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'view' }])).mockResolvedValueOnce(complete('Your view is back.'));
    submit(input, '把视图恢复成我原来的样子，高亮留着');
    expect(await screen.findByText('Your view is back.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo these' })).toBeNull();
    expect(panes()).toBe(1);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');
    expect(await annotationStorage.list(docId)).toHaveLength(2);
  });

  it('undoes only the latest action, one more each time, and nothing when cancelled', async () => {
    const { docId, fetcher, input, panes } = await task();
    fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'last_action' }])).mockResolvedValueOnce(complete('Undid the jump.'));
    submit(input, 'Take back the very last thing you did');
    expect(await screen.findByText('Undid the jump.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');
    expect(panes()).toBe(2);
    fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'last_action' }]));
    submit(input, 'And the one before');
    const card = await screen.findByRole('region', { name: 'Undo' });
    expect(within(card).queryByText('Close the added pane')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Nothing was undone')).toBeVisible();
    expect(await annotationStorage.list(docId)).toHaveLength(2);
    expect(panes()).toBe(2);
  });

  it('keeps a highlight the reader has edited since, and says so', async () => {
    const { docId, fetcher, input } = await task();
    const mark = (await annotationStorage.list(docId)).find(a => a.assistantAdded)!;
    await annotationStorage.update(mark.id, { comment: 'Now it is mine' });
    fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }]));
    submit(input, undoAll);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo these' }));
    expect(await screen.findByText('View restored · Kept because you edited them · 1')).toBeVisible();
    expect(await annotationStorage.list(docId)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'mine' }), expect.objectContaining({ id: mark.id, comment: 'Now it is mine' })]));
  });

  it('answers a question about undo without undoing, and says so when a reply only claims it', async () => {
    const { docId, fetcher, input, panes } = await task();
    fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }])).mockResolvedValueOnce(complete('Ask me, or press Ctrl+Z.'));
    submit(input, 'How do I undo a highlight?');
    expect(await screen.findByText('Ask me, or press Ctrl+Z.')).toBeVisible();
    fetcher.mockResolvedValueOnce(complete('我已撤销所有操作。'));
    submit(input, undoAll);
    expect(await screen.findByText('This reply is text only. Nothing in the app was changed.')).toBeVisible();
    expect(panes()).toBe(2);
    expect(await annotationStorage.list(docId)).toHaveLength(2);
  });

  it('puts a confirmed theme back several messages later, with the view and without a card', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tools(['set_reading_preferences', { theme: 'dark' }]))
      .mockResolvedValueOnce(complete('It means remembering.')).mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }])).mockResolvedValueOnce(complete('Your theme is back.'));
    vi.stubGlobal('fetch', fetcher);
    const { container } = await openWorkspace();
    const shell = container.querySelector('.app-shell')!;
    const previous = shell.getAttribute('data-theme');
    fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
    const input = await screen.findByRole('textbox', { name: 'Ask anything' });
    submit(input, 'My eyes hurt, tone it down');
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm change' }));
    expect(shell).toHaveAttribute('data-theme', 'dark');
    submit(input, 'What does recall mean?');
    expect(await screen.findByText('It means remembering.')).toBeVisible();
    submit(input, undoAll);
    expect(await screen.findByText('Your theme is back.')).toBeVisible();
    expect(shell).toHaveAttribute('data-theme', previous);
  });

  it.each([['restores', false], ['keeps', true]])('%s a revised comment depending on whether it was edited since', async (_, edited) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tools(['propose_text_revision', { replacement: 'Polished' }]))
      .mockResolvedValueOnce(tools(['undo_actions', { scope: 'last_action' }]));
    vi.stubGlobal('fetch', fetcher);
    const { docId } = await openWorkspace({ ...own(''), id: 'revised' + edited, comment: 'Shared draft' });
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add to notebook' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show in notebook' }));
    // The notebook outlives a test, so the newest quote is the last one.
    fireEvent.click((await screen.findAllByRole('button', { name: 'Revise comment with AI' })).at(-1)!);
    submit(await screen.findByPlaceholderText('How should this text change?'), 'Improve');
    fireEvent.click(await screen.findByRole('button', { name: 'Apply revision' }));
    await waitFor(async () => expect(await annotationStorage.list(docId)).toMatchObject([{ comment: 'Polished' }]));
    if (edited) await annotationStorage.update('revised' + edited, { comment: 'Edited by hand' });
    submit(await screen.findByRole('textbox', { name: 'Ask anything' }), 'Take that back');
    fireEvent.click(await screen.findByRole('button', { name: 'Undo these' }));
    expect(await screen.findByText(edited ? 'Kept because you edited them · 1' : 'Undone · 1')).toBeVisible();
    expect(await annotationStorage.list(docId)).toMatchObject([{ id: 'revised' + edited, comment: edited ? 'Edited by hand' : 'Shared draft' }]);
  });

  it('takes back automatic highlights after a review, even under full control', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(async (_, init) => tools(highlight(init)))
      .mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }]));
    vi.stubGlobal('fetch', fetcher);
    const { docId } = await openWorkspace();
    await annotationStorage.save(own(docId));
    fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
    const input = await screen.findByRole('textbox', { name: 'Ask anything' });
    fireEvent.click(screen.getByRole('button', { name: 'reader' }));
    fireEvent.click(await screen.findByText('Advanced permissions'));
    fireEvent.click(screen.getByLabelText('Allow automatic text highlights for this PDF'));
    fireEvent.click(screen.getByRole('button', { name: 'Enable full control' }));
    fireEvent.click(screen.getByLabelText(/I understand these risks/));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm full control' }));
    closeSettings();
    await waitFor(() => expect(document.querySelector('.settings-dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Highlight this page' }));
    submit(input, (input as HTMLTextAreaElement).value);
    fireEvent.click(screen.getByRole('button', { name: 'Allow and send' }));
    await waitFor(async () => expect(await annotationStorage.list(docId)).toHaveLength(2));
    await screen.findByText('Automatic highlights · 1');
    submit(input, undoAll);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo these' }));
    expect(await screen.findByText('Undone · 1')).toBeVisible();
    expect(await annotationStorage.list(docId)).toMatchObject([{ id: 'mine' }]);
    await waitFor(() => expect(screen.queryByText('Automatic highlights · 1')).toBeNull());
  });

  describe('when the service writes the call into the reply', () => {
    // As the owner saw it, sent in small pieces like a real stream.
    const bar = '｜DSML｜';
    const markup = `<${bar}function_calls>\n<${bar}invoke name="undo_actions">\n<${bar}parameter name="scope" string="true">task</${bar}parameter>\n</${bar}invoke>\n</${bar}function_calls>`;
    const streamed = (text: string) => new Response((text.match(/[\s\S]{1,4}/g) ?? [])
      .map(content => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n').join('') + 'data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
    const view = (container: HTMLElement) => ({
      panes: [...container.querySelectorAll('.window-pane')].map(p => [p.getAttribute('data-window-id'), p.getAttribute('data-active')]),
      page: (screen.getByRole('textbox', { name: 'Page number' }) as HTMLInputElement).value,
      zoom: screen.getAllByRole('button').map(b => b.textContent).find(text => /^\d+%$/.test(text ?? '')),
    });

    async function split() {
      const fetcher = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(tools(['split_view', { direction: 'vertical' }], ['go_to', { page: 2 }], ['set_zoom', { percent: 70 }]))
        .mockResolvedValueOnce(complete('Both are open.'));
      vi.stubGlobal('fetch', fetcher);
      const workspace = await openWorkspace();
      fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
      const input = await screen.findByRole('textbox', { name: 'Ask anything' });
      const before = view(workspace.container);
      submit(input, 'Give me two panes side by side with the second page on the right');
      expect(await screen.findByText('Both are open.')).toBeVisible();
      expect(view(workspace.container)).toMatchObject({ page: '2', zoom: '70%', panes: [expect.anything(), [expect.any(String), 'true']] });
      return { ...workspace, fetcher, input, before };
    }

    const queries = '<｜｜DSML｜｜calls>\n<｜｜DSML｜｜invoke name="get_view_state"></｜｜DSML｜｜invoke>\n'
      + '<｜｜DSML｜｜invoke name="list_tabs"></｜｜DSML｜｜invoke>\n</｜｜DSML｜｜calls>';

    it('finishes the requested jump after a redundant focus, then continues past the two DSML queries to undo', async () => {
      pdf.pages = 3;
      const jump = '<｜｜DSML｜｜calls>\n<｜｜DSML｜｜invoke name="go_to_page">\n'
        + '<｜｜DSML｜｜parameter name="page" string="false">3</｜｜DSML｜｜parameter>\n</｜｜DSML｜｜invoke>\n</｜｜DSML｜｜calls>';
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tools(['get_view_state', {}]))
        .mockResolvedValueOnce(tools(['split_view', { direction: 'vertical' }]))
        .mockResolvedValueOnce(tools(['focus_pane', { index: 2 }])).mockResolvedValueOnce(streamed(jump))
        .mockResolvedValueOnce(streamed(queries)).mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }]))
        .mockResolvedValueOnce(complete('已恢复。'));
      vi.stubGlobal('fetch', fetcher);
      const { container } = await openWorkspace();
      fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
      const input = await screen.findByRole('textbox', { name: 'Ask anything' });
      const before = view(container);
      submit(input, '把阅读区域分成左右两个窗口，左边保持当前位置，右边打开第 3 页。');
      await waitFor(() => expect(view(container)).toMatchObject({ page: '3', panes: [expect.anything(), [expect.any(String), 'true']] }));
      expect(container.querySelector('.split-node')).toHaveAttribute('data-direction', 'vertical');
      expect([...container.querySelectorAll('.window-page')].map(el => el.textContent)).toEqual(['1 / 3', '3 / 3']);
      expect(body(fetcher, 3).tools.map((t: { function: { name: string } }) => t.function.name)).toEqual(['go_to']);
      expect(fetcher).toHaveBeenCalledTimes(4);
      submit(input, undoAll);
      await screen.findByText('已恢复。');
      expect(view(container)).toEqual(before);
      expect(container.textContent).not.toMatch(/DSML|go_to_page/);
      expect(JSON.stringify(body(fetcher, 5).messages)).not.toContain('DSML');
    });

    it('offers a review when a request to undo produced only queries, without accepting a false success', async () => {
      const { container, fetcher, input, before } = await split();
      const open = view(container);
      fetcher.mockResolvedValueOnce(streamed(queries)).mockResolvedValueOnce(complete('Already undone.'));
      submit(input, undoAll);
      await screen.findByText(/Nothing was undone yet/);
      expect(view(container)).toEqual(open);
      expect(container.textContent).not.toMatch(/DSML|Already undone/);
      fireEvent.click(screen.getByRole('button', { name: 'Undo these' }));
      await waitFor(() => expect(view(container)).toEqual(before));
    });

    it('undoes the whole previous task from a new message, and shows no markup', async () => {
      const { container, fetcher, input, before } = await split();
      fetcher.mockResolvedValueOnce(streamed('好的，我来撤销。\n\n' + markup)).mockResolvedValueOnce(complete('已恢复。'));
      submit(input, undoAll);
      expect(await screen.findByText('已恢复。')).toBeVisible();
      expect(view(container)).toEqual(before);
      expect(screen.getByText('View restored')).toBeVisible();
      expect(container.textContent).not.toMatch(/DSML|undo_actions/);
      expect(body(fetcher, -1).messages.at(-2).tool_calls).toMatchObject([{ function: { name: 'undo_actions' } }]);
    });

    it('says that nothing ran when the call stays unreadable, and leaves the panes alone', async () => {
      const { container, fetcher, input, before } = await split();
      const open = view(container);
      fetcher.mockResolvedValueOnce(streamed(markup.slice(0, -30))).mockResolvedValueOnce(streamed(markup.slice(0, -30)));
      submit(input, undoAll);
      expect(await screen.findByText(/sent an action LexiPDF could not read, so this step did not run/)).toBeVisible();
      expect(view(container)).toEqual(open);
      expect(container.textContent).not.toMatch(/DSML/);
      expect(fetcher).toHaveBeenCalledTimes(4);
      // The task is still there for the next attempt.
      fetcher.mockResolvedValueOnce(tools(['undo_actions', { scope: 'task' }])).mockResolvedValueOnce(complete('已恢复。'));
      submit(input, undoAll);
      expect(await screen.findByText('已恢复。')).toBeVisible();
      expect(view(container)).toEqual(before);
    });

    it('never writes a highlight without a review, even under full control', async () => {
      const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(async (_, init) => {
        const [name, args] = highlight(init);
        return streamed('<tool_call>' + JSON.stringify({ name, arguments: args }) + '</tool_call>');
      });
      vi.stubGlobal('fetch', fetcher);
      const { docId } = await openWorkspace();
      fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
      const input = await screen.findByRole('textbox', { name: 'Ask anything' });
      fireEvent.click(screen.getByRole('button', { name: 'reader' }));
      fireEvent.click(await screen.findByText('Advanced permissions'));
      fireEvent.click(screen.getByLabelText('Allow automatic text highlights for this PDF'));
      fireEvent.click(screen.getByRole('button', { name: 'Enable full control' }));
      fireEvent.click(screen.getByLabelText(/I understand these risks/));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm full control' }));
      closeSettings();
      await waitFor(() => expect(document.querySelector('.settings-dialog')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Highlight this page' }));
      submit(input, (input as HTMLTextAreaElement).value);
      fireEvent.click(screen.getByRole('button', { name: 'Allow and send' }));
      expect(await screen.findByRole('button', { name: 'Apply selected (1)' })).toBeVisible();
      expect(await annotationStorage.list(docId)).toHaveLength(0);
    });
  });
});

it('stops while waiting for confirmation and discards the follow-up without applying the setting', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ choices: [{ message: { tool_calls: [
    { id: 'theme', type: 'function', function: { name: 'set_reading_preferences', arguments: '{"theme":"dark"}' } },
    { id: 'after', type: 'function', function: { name: 'continue_after_review', arguments: '{"steps":"Then jump"}' } },
  ] } }] }));
  vi.stubGlobal('fetch', fetcher);
  const { container } = await openWorkspace();
  const originalTheme = container.querySelector('.app-shell')!.getAttribute('data-theme');
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }));
  const input = await screen.findByRole('textbox', { name: 'Ask anything' });
  submit(input, 'Night mode and then turn the page');
  await screen.findByText(/After you confirm · Then jump/);
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  expect(screen.queryByRole('button', { name: 'Confirm change' })).toBeNull();
  expect(screen.queryByText(/After you confirm/)).toBeNull();
  expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', originalTheme);
  expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('1');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
