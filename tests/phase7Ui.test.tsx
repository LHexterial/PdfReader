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
import { switchLanguage } from './shellHelpers';

const pdf = vi.hoisted(() => ({
  visible: vi.fn(), offscreen: vi.fn(), getTextContent: vi.fn(),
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
      numPages: 2,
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
    db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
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
    expect(backup.appVersion).toBe('0.11.0');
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
