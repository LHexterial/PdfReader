// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnnotationPopover } from '../src/components/annotations/AnnotationPopover';
import { AnnotationsPanel } from '../src/components/annotations/AnnotationsPanel';
import { WelcomeScreen } from '../src/components/layout/WelcomeScreen';
import { StudyResultActions } from '../src/components/translation/StudyResult';
import { TranslatePanel } from '../src/components/translation/TranslatePanel';
import { TranslationActions } from '../src/components/translation/TranslationCard';
import { VocabPanel } from '../src/components/vocab/VocabPanel';
import * as nativeAnnotations from '../src/core/pdf/importPdfAnnotations';
import { annotationStorage, getDatabase, MAX_CACHED_PDF_SIZE, readerStorage, translationStorage, vocabStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { ReaderProvider } from '../src/store/useReaderStore';
import { TranslationProvider, useTranslationActions } from '../src/store/useTranslationStore';
import { VocabProvider } from '../src/store/useVocabStore';
import type { AnnotationRecord, PdfDocumentMeta, TranslationResult } from '../src/types';
import { copyToClipboard } from '../src/utils/clipboard';
import { shareOrDownloadFile } from '../src/utils/download';

vi.mock('../src/utils/clipboard', () => ({ copyToClipboard: vi.fn() }));
vi.mock('../src/utils/download', { spy: true });

const copy = vi.mocked(copyToClipboard);
const exportFile = vi.mocked(shareOrDownloadFile);
const fetcher = vi.fn<typeof fetch>();
const configuredAi = { enabled: true, baseUrl: 'https://provider.example/v1', model: 'reader', apiKey: '', streaming: true };
const docMeta: PdfDocumentMeta = {
  id: 'reading', name: 'Reading.pdf', size: 1000, numPages: 12, lastPage: 3, lastOpenedAt: 1,
};
const opened: OpenDocument = {
  instance: 1, docMeta, pdfDoc: {} as OpenDocument['pdfDoc'], rawBytes: new Uint8Array(), pages: [], outline: [],
};
const note: AnnotationRecord = {
  id: 'note-one', documentId: docMeta.id, pageNumber: 2, kind: 'highlight', color: 'amber',
  quote: 'Matched passage', comment: '', rects: [], createdAt: 1, updatedAt: 1,
};
const noSpeech = 'Pronunciation is unavailable in this browser.';

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', fetcher.mockReset().mockRejectedValue(new Error('Provider unavailable')));
  copy.mockReset().mockResolvedValue(true);
  exportFile.mockReset().mockResolvedValue('downloaded');
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'),
    db.clear('translationCache'), db.clear('annotations'), db.clear('vocab'),
  ]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderTranslation(children: ReactNode = <TranslatePanel />) {
  let store!: ReturnType<typeof useTranslationActions>;
  function Content() {
    store = useTranslationActions();
    return children;
  }
  const view = render(<TranslationProvider><AnnotationProvider><Content /></AnnotationProvider></TranslationProvider>);
  return { ...view, store };
}

async function renderNotes(children: ReactNode = <AnnotationsPanel opened={opened} />, scanDocument?: OpenDocument) {
  let actions!: ReturnType<typeof useAnnotationActions>;
  function Content() {
    actions = useAnnotationActions();
    return children;
  }
  const view = render(<ReaderProvider><AnnotationProvider><Content /></AnnotationProvider></ReaderProvider>);
  await act(() => actions.openDocument(docMeta.id, scanDocument));
  return { ...view, actions };
}

function submit(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
  fireEvent.submit(input.closest('form')!);
}

async function startStudy(scroller?: string) {
  const view = renderTranslation(scroller ? <div className={scroller}><TranslatePanel /></div> : <TranslatePanel />);
  submit(screen.getByRole('textbox', { name: 'Look up or translate' }), 'abstract');
  await waitFor(() => expect(view.store.getSnapshot()).toMatchObject({ pending: false, query: 'abstract' }));
  return { ...view, thread: within(screen.getByRole('region', { name: 'Close reading' })) };
}

function complete(content: string) {
  return Response.json({ choices: [{ message: { content } }] });
}

function createStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(new ReadableStream<Uint8Array>({
    start(value) { controller = value; },
  }), { headers: { 'Content-Type': 'text/event-stream' } });
  return {
    response,
    push(content: string) {
      const data = JSON.stringify({ choices: [{ delta: { content } }] });
      controller.enqueue(new TextEncoder().encode('data: ' + data + '\n\n'));
    },
    finish() { controller.close(); },
  };
}

describe('Batch 2 study thread', () => {
  it('retries an earlier failed preset with the same prompt and no duplicate user turn', async () => {
    await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false, ai: configuredAi });
    const later = createStream();
    fetcher.mockRejectedValueOnce(new Error('Network error')).mockResolvedValueOnce(later.response)
      .mockResolvedValueOnce(complete('Retried grammar answer'));
    const { thread, store } = await startStudy();

    fireEvent.click(thread.getByRole('button', { name: 'Grammar' }));
    const retry = await thread.findByRole('button', { name: 'Retry' });
    const [originalPrompt, failedReply] = store.getSnapshot().studyTurns;
    expect(originalPrompt).toMatchObject({ role: 'user', preset: 'grammar' });
    expect(failedReply).toMatchObject({ role: 'assistant', error: 'failed' });

    submit(thread.getByRole('textbox', { name: 'Follow-up question' }), 'A later question');
    expect(retry).toBeDisabled();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await act(async () => { later.push('A later answer'); later.finish(); });
    await waitFor(() => expect(retry).toBeEnabled());

    fireEvent.click(retry);
    expect(await thread.findByText('Retried grammar answer')).toBeVisible();
    const turns = store.getSnapshot().studyTurns;
    expect(turns).toHaveLength(4);
    expect(turns[0]).toEqual(originalPrompt);
    expect(turns[1]).toMatchObject({ id: failedReply.id, content: 'Retried grammar answer', pending: false });
    expect(turns[1].error).toBeUndefined();
    expect(turns.slice(2).map(({ content }) => content)).toEqual(['A later question', 'A later answer']);

    const messages = JSON.parse(String(fetcher.mock.calls[2][1]?.body)).messages;
    expect(messages).toHaveLength(3);
    expect(messages.at(-1)).toEqual({ role: 'user', content: originalPrompt.content });
    expect(thread.getAllByText('Grammar', { selector: '.study-response p' })).toHaveLength(1);
  });

  it('can retry a stopped custom question and replaces the partial reply', async () => {
    await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false, ai: configuredAi });
    const interrupted = createStream();
    fetcher.mockResolvedValueOnce(interrupted.response).mockResolvedValueOnce(complete('Complete answer'));
    const { thread, store } = await startStudy();

    submit(thread.getByRole('textbox', { name: 'Follow-up question' }), 'What does it mean?');
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await act(async () => interrupted.push('Partial answer'));
    await thread.findByText('Partial answer');
    fireEvent.click(thread.getByRole('button', { name: 'Stop' }));
    expect(thread.getByText('Generation stopped.')).toBeVisible();
    fireEvent.click(thread.getByRole('button', { name: 'Retry' }));
    expect(await thread.findByText('Complete answer')).toBeVisible();
    expect(thread.queryByText('Partial answer')).not.toBeInTheDocument();
    expect(store.getSnapshot().studyTurns.map(({ content }) => content)).toEqual(['What does it mean?', 'Complete answer']);
  });

  it('offers Translation settings for configuration errors', async () => {
    const { thread, store } = await startStudy();
    fireEvent.click(thread.getByRole('button', { name: 'Grammar' }));
    const settings = await thread.findByRole('button', { name: 'Translation settings' });
    expect(thread.getByText(/Set up an AI provider/)).toBeVisible();
    expect(thread.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    fireEvent.click(settings);
    expect(store.getSnapshot().settingsOpen).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each(['inspector-body', 'sidebar-content'])('follows the latest output in .%s only near the bottom', async (className) => {
    await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: false, ai: configuredAi });
    const stream = createStream();
    fetcher.mockResolvedValueOnce(stream.response);
    const { thread, container } = await startStudy(className);
    const scroller = container.querySelector<HTMLElement>('.' + className)!;
    let scrollHeight = 500;
    let scrollTop = 220;
    Object.defineProperties(scroller, {
      clientHeight: { value: 200 },
      scrollHeight: { get: () => scrollHeight },
      scrollTop: { get: () => scrollTop, set: (value: number) => { scrollTop = Math.min(value, scrollHeight - 200); } },
    });
    fireEvent.scroll(scroller);

    scrollHeight = 600;
    submit(thread.getByRole('textbox', { name: 'Follow-up question' }), 'Keep up with this answer');
    expect(scroller.scrollTop).toBe(400);
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());

    scrollHeight = 760;
    await act(async () => stream.push('First chunk'));
    expect(await thread.findByText('First chunk')).toBeVisible();
    expect(scroller.scrollTop).toBe(560);

    scroller.scrollTop = 100;
    fireEvent.scroll(scroller);
    scrollHeight = 900;
    await act(async () => stream.push(' and more'));
    expect(await thread.findByText('First chunk and more')).toBeVisible();
    expect(scroller.scrollTop).toBe(100);

    scroller.scrollTop = 680;
    fireEvent.scroll(scroller);
    scrollHeight = 1050;
    await act(async () => { stream.push(' until the end.'); stream.finish(); });
    expect(await thread.findByText('First chunk and more until the end.')).toBeVisible();
    expect(scroller.scrollTop).toBe(850);
  });
});

describe('Batch 2 translation controls', () => {
  it('clears and refocuses the manual input without submitting', async () => {
    const { store } = renderTranslation();
    await waitFor(() => expect(store.getSnapshot().settingsReady).toBe(true));
    const input = screen.getByRole('textbox', { name: 'Look up or translate' });
    expect(input).toHaveAttribute('id', 'manual-translation');
    fireEvent.change(input, { target: { value: 'abstract' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear translation input' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Translate text' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Clear translation input' })).not.toBeInTheDocument();
    expect(store.getSnapshot().query).toBe('');
  });

  it('removes individual entries without opening them and clears the remaining history', async () => {
    const { store } = renderTranslation();
    const input = screen.getByRole('textbox', { name: 'Look up or translate' });
    submit(input, 'abstract');
    await waitFor(() => expect(store.getSnapshot().history).toHaveLength(1));
    submit(input, 'access');
    await waitFor(() => expect(store.getSnapshot()).toMatchObject({ pending: false, query: 'access' }));
    const history = within(screen.getByRole('region', { name: 'Passages this session' }));

    fireEvent.click(history.getByRole('button', { name: 'Remove history entry', description: 'abstract' }));
    expect(history.queryByRole('button', { name: /abstract/ })).not.toBeInTheDocument();
    expect(store.getSnapshot().query).toBe('access');
    expect(history.getByRole('button', { name: 'Remove history entry', description: 'access' })).toBeVisible();

    fireEvent.click(history.getByRole('button', { name: 'Clear history' }));
    expect(screen.queryByRole('region', { name: 'Passages this session' })).not.toBeInTheDocument();
    expect(store.getSnapshot().query).toBe('access');
    submit(input, 'accuracy');
    expect(await screen.findByRole('button', { name: 'Remove history entry', description: 'accuracy' })).toBeVisible();
  });

  it.each(['Remove history entry', 'Clear history'])('keeps history empty after %s during a lookup', async (action) => {
    await translationStorage.writeSettings({ ...defaultTranslationSettings, enableOnlineFallback: true });
    let respond!: (response: Response) => void;
    fetcher.mockReturnValueOnce(new Promise<Response>((resolve) => { respond = resolve; }));
    const { store } = renderTranslation();
    submit(screen.getByRole('textbox', { name: 'Look up or translate' }), 'abstract');
    const button = await screen.findByRole('button', { name: action });
    expect(store.getSnapshot().pending).toBe(true);
    fireEvent.click(button);

    respond(Response.json([{ meanings: [{ definitions: [{ definition: 'Late dictionary result' }] }] }]));
    expect(await screen.findByText('Late dictionary result')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Passages this session' })).not.toBeInTheDocument();
    expect(store.getSnapshot().history).toEqual([]);
  });
});

function useFeedbackClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
}

function advanceFeedbackClock(milliseconds: number) {
  act(() => { vi.advanceTimersByTime(milliseconds); });
}

async function clickForFeedback(button: HTMLElement) {
  await act(async () => { fireEvent.click(button); });
}

describe('Batch 2 transient feedback', () => {
  it('dismisses copied translations after 2500 ms and keeps failures visible', async () => {
    const result: TranslationResult = {
      query: 'abstract', cleanedText: 'abstract', isWord: true, source: 'offline',
      summaryZh: '摘要', meanings: [], timestamp: 1,
    };
    const { store } = renderTranslation(<TranslationActions query="abstract" result={result} pending={false} />);
    await waitFor(() => expect(store.getSnapshot().settingsReady).toBe(true));
    useFeedbackClock();

    const button = screen.getByRole('button', { name: 'Copy translation' });
    await clickForFeedback(button);
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    advanceFeedbackClock(2499);
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    advanceFeedbackClock(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await clickForFeedback(button);
    advanceFeedbackClock(2000);
    copy.mockResolvedValueOnce(false);
    await clickForFeedback(button);
    advanceFeedbackClock(5000);
    expect(screen.getByRole('status')).toHaveTextContent('Clipboard unavailable.');
  });

  it('dismisses study save confirmation but keeps the saved action disabled', async () => {
    const save = vi.fn().mockResolvedValue(true);
    useFeedbackClock();
    render(<StudyResultActions content="Study answer" save={save} saveLabel="phase7.savePageNote" />);
    const button = screen.getByRole('button', { name: 'Save to this page' });
    await clickForFeedback(button);
    expect(screen.getByRole('status')).toHaveTextContent('Saved to notes.');
    advanceFeedbackClock(2500);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(save).toHaveBeenCalledOnce();
  });

  it('retains a failed note save and cancels an active feedback timer on unmount', async () => {
    useFeedbackClock();
    const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const view = render(<StudyResultActions content="Study answer" save={save} saveLabel="phase7.savePageNote" />);
    const button = screen.getByRole('button', { name: 'Save to this page' });
    await clickForFeedback(button);
    advanceFeedbackClock(5000);
    expect(screen.getByRole('status')).toHaveTextContent('Could not save this note.');
    await clickForFeedback(button);
    expect(screen.getByRole('status')).toHaveTextContent('Saved to notes.');
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('dismisses copied quote feedback and preserves a clipboard failure', async () => {
    await annotationStorage.save(note);
    const { actions } = await renderNotes(<AnnotationPopover documentId={docMeta.id} layout="single" focusMode={false} />);
    act(() => actions.openPopover(note.id, note.pageNumber, new DOMRect(0, 0, 24, 24)));
    useFeedbackClock();
    const button = screen.getByRole('button', { name: 'Copy quote' });
    await clickForFeedback(button);
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    advanceFeedbackClock(2500);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    copy.mockResolvedValueOnce(false);
    await clickForFeedback(button);
    advanceFeedbackClock(5000);
    expect(screen.getByRole('status')).toHaveTextContent('Clipboard unavailable.');
  });

  it('dismisses annotations export and copy successes while export errors persist', async () => {
    await annotationStorage.save(note);
    const { actions } = await renderNotes();
    vi.spyOn(actions, 'listSaved').mockResolvedValue([note]);
    useFeedbackClock();
    const exportMarkdown = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export notes' }));
      return screen.getByRole('button', { name: 'Markdown' });
    };

    await clickForFeedback(exportMarkdown());
    expect(screen.getByRole('status')).toHaveTextContent('Notes downloaded.');
    advanceFeedbackClock(2500);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    exportFile.mockResolvedValueOnce('shared');
    await clickForFeedback(exportMarkdown());
    expect(screen.getByRole('status')).toHaveTextContent('Notes shared.');
    advanceFeedbackClock(2500);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Export notes' }));
    await clickForFeedback(screen.getByRole('button', { name: 'Copy Markdown' }));
    expect(screen.getByRole('status')).toHaveTextContent('Markdown copied.');
    advanceFeedbackClock(2500);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    exportFile.mockRejectedValueOnce(new Error('Export failed'));
    await clickForFeedback(exportMarkdown());
    expect(screen.getByRole('status')).toHaveTextContent('Could not export notes.');
    advanceFeedbackClock(5000);
    expect(screen.getByRole('status')).toHaveTextContent('Could not export notes.');
  });

  it('keeps native annotation import errors visible and dismisses a successful retry', async () => {
    vi.spyOn(nativeAnnotations, 'scanNativeAnnotations').mockResolvedValue({ totalCount: 1, annotIds: ['native'] });
    vi.spyOn(nativeAnnotations, 'extractNativeAnnotations').mockRejectedValueOnce(new Error('Import failed'))
      .mockResolvedValueOnce({ records: [note], nativeIds: ['native'] });
    vi.spyOn(readerStorage, 'getDocument').mockResolvedValue(docMeta);
    vi.spyOn(annotationStorage, 'saveMany').mockResolvedValue([note]);
    await renderNotes(undefined, opened);
    useFeedbackClock();

    const importNotes = screen.getByRole('button', { name: 'Import PDF notes (1)' });
    await clickForFeedback(importNotes);
    advanceFeedbackClock(5000);
    expect(screen.getByRole('status')).toHaveTextContent('Could not import annotations from this PDF.');
    await clickForFeedback(importNotes);
    expect(screen.getByRole('status')).toHaveTextContent('Imported 1 annotations from PDF.');
    advanceFeedbackClock(2500);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('dismisses vocabulary export feedback but leaves pronunciation and export failures visible', async () => {
    await renderVocabulary();
    useFeedbackClock();
    const exportAnki = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export vocabulary' }));
      await clickForFeedback(screen.getByRole('button', { name: 'Anki TSV' }));
    };

    await exportAnki();
    expect(screen.getByRole('status')).toHaveTextContent('Anki TSV downloaded.');
    advanceFeedbackClock(2500);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    exportFile.mockResolvedValueOnce('shared');
    await exportAnki();
    expect(screen.getByRole('status')).toHaveTextContent('Anki TSV shared.');
    advanceFeedbackClock(2500);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await clickForFeedback(screen.getByRole('button', { name: 'Pronounce abstract' }));
    advanceFeedbackClock(5000);
    expect(screen.getByRole('status')).toHaveTextContent(noSpeech);
    exportFile.mockRejectedValueOnce(new Error('Export failed'));
    await exportAnki();
    advanceFeedbackClock(5000);
    expect(screen.getByRole('status')).toHaveTextContent('Could not export vocabulary.');
  });
});

async function renderVocabulary() {
  await vocabStorage.save({
    id: 'abstract', word: 'abstract', normalized: 'abstract', summaryZh: '摘要', documentId: docMeta.id,
    createdAt: 1, updatedAt: 1,
  });
  render(<ReaderProvider><VocabProvider><VocabPanel document={docMeta} /></VocabProvider></ReaderProvider>);
  await screen.findByRole('heading', { name: 'abstract' });
}

describe('Batch 2 annotation and vocabulary panels', () => {
  it('clears note searches, restores focus, and resets color, kind and query together', async () => {
    await annotationStorage.save(note);
    await annotationStorage.save({ ...note, id: 'note-two', kind: 'note', color: 'mint', quote: 'Other passage' });
    await renderNotes();
    const search = screen.getByRole('searchbox', { name: 'Search notes' });
    fireEvent.change(search, { target: { value: 'matched' } });
    expect(screen.queryByText('Other passage')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Reset filters' })).not.toBeInTheDocument();
    expect(screen.getByText('Other passage')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Filter notes' }));
    const colors = within(screen.getByRole('group', { name: 'Filter annotations by color' }));
    const kinds = within(screen.getByRole('group', { name: 'Filter annotations by type' }));
    fireEvent.click(colors.getByRole('button', { name: 'Amber' }));
    fireEvent.click(kinds.getByRole('button', { name: 'Highlight' }));
    fireEvent.change(search, { target: { value: 'missing' } });
    expect(screen.getByText('No notes match these filters.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(colors.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(kinds.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(search).toHaveValue('');
    expect(screen.getByText('Matched passage')).toBeVisible();
    expect(screen.getByText('Other passage')).toBeVisible();
  });

  it('scrolls the focused note into view every time it is focused', async () => {
    await annotationStorage.save(note);
    const { actions } = await renderNotes();
    const card = screen.getByText('Matched passage').closest('li')!;
    const scrollIntoView = vi.fn();
    Object.defineProperty(card, 'scrollIntoView', { value: scrollIntoView });
    act(() => actions.focus(note.id));
    act(() => actions.focus(note.id));
    expect(card).toHaveAttribute('data-focused', 'true');
    expect(scrollIntoView.mock.calls).toEqual(Array.from({ length: 2 }, () => [{ block: 'nearest', inline: 'nearest' }]));
  });

  it('clears vocabulary search and refocuses the search field', async () => {
    await renderVocabulary();
    const search = screen.getByRole('searchbox', { name: 'Search vocabulary' });
    fireEvent.change(search, { target: { value: 'no match' } });
    expect(screen.getByText('No saved words match your search.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'abstract' })).toBeVisible();
  });
});

async function seedRecents(entries: Partial<PdfDocumentMeta>[]) {
  const db = await getDatabase();
  await Promise.all(entries.map((entry, index) => db.put('documents', {
    ...docMeta, id: String(index), name: 'Document ' + index + '.pdf', ...entry,
  })));
}

describe('Batch 2 reading desk', () => {
  it('filters filenames case-insensitively with four recents and shows an empty search state', async () => {
    await seedRecents([{ name: 'Alpha.pdf' }, { name: 'Beta.pdf' }, { name: 'Gamma.pdf' }, { name: 'Delta.pdf' }]);
    render(<ReaderProvider><WelcomeScreen openPicker={vi.fn()} dragging={false} /></ReaderProvider>);
    const search = await screen.findByRole('searchbox', { name: 'Search recent documents' });
    // The search box renders before the recents arrive from IndexedDB; filter only once they are listed.
    await screen.findByRole('button', { name: 'Resume Beta.pdf, page 3' });
    fireEvent.change(search, { target: { value: '  ALPHA  ' } });
    expect(screen.getByRole('button', { name: 'Resume Alpha.pdf, page 3' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Resume Beta/ })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'No match' } });
    expect(screen.getByRole('status')).toHaveTextContent('No recent documents match your search.');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getAllByRole('progressbar')).toHaveLength(4);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Delta.pdf from recent reading' }));
    // Phase 16: the composer always offers the search field, whatever the number of recents.
    expect(screen.getByRole('searchbox', { name: 'Search recent documents' })).toBeVisible();
    expect(screen.getAllByRole('progressbar')).toHaveLength(3);
  });

  it('shows relative time alongside the page and clamps recent progress', async () => {
    const now = Date.now();
    await seedRecents([
      { name: 'Now.pdf', lastOpenedAt: now },
      { name: 'Minutes.pdf', lastOpenedAt: now - 5 * 60_000, lastPage: -1 },
      { name: 'Hours.pdf', lastOpenedAt: now - 2 * 3_600_000, lastPage: 48 },
      { name: 'Days.pdf', lastOpenedAt: now - 3 * 86_400_000 },
    ]);
    render(<ReaderProvider><WelcomeScreen openPicker={vi.fn()} dragging={false} /></ReaderProvider>);
    const progress = await screen.findByRole<HTMLProgressElement>('progressbar', { name: 'Reading progress for Now.pdf' });
    expect(progress.value).toBe(0.25);
    expect(progress.max).toBe(1);
    const row = (name: string) => within(screen.getByRole('progressbar', { name: 'Reading progress for ' + name }).closest('li')!);
    // Phase 16: the page stays under the name and the time has its own column.
    expect(row('Now.pdf').getByText('Page 3 of 12')).toBeVisible();
    expect(row('Now.pdf').getByText('Just now')).toBeVisible();
    expect(screen.getByRole<HTMLProgressElement>('progressbar', { name: 'Reading progress for Minutes.pdf' }).value).toBe(0);
    expect(screen.getByRole<HTMLProgressElement>('progressbar', { name: 'Reading progress for Hours.pdf' }).value).toBe(1);
    const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' });
    expect(row('Minutes.pdf').getByText(relative.format(-5, 'minute'))).toBeVisible();
    expect(row('Hours.pdf').getByText('Page 48 of 12')).toBeVisible();
    expect(row('Hours.pdf').getByText(relative.format(-2, 'hour'))).toBeVisible();
    expect(row('Days.pdf').getByText(relative.format(-3, 'day'))).toBeVisible();
  });

  it('falls back to localized relative time when Intl.RelativeTimeFormat is unavailable', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'zh-CN' });
    await seedRecents([{ lastOpenedAt: Date.now() - 122_000 }]);
    vi.spyOn(Intl, 'RelativeTimeFormat').mockImplementation(() => { throw new TypeError('Unavailable'); });
    render(<ReaderProvider><WelcomeScreen openPicker={vi.fn()} dragging={false} /></ReaderProvider>);
    expect(await screen.findByText('第 3 / 12 页')).toBeVisible();
    expect(screen.getByText('2 分钟前')).toBeVisible();
  });

  it('commits the notice before opening the picker for an uncached large PDF', async () => {
    await seedRecents([{ name: 'Large.pdf', size: MAX_CACHED_PDF_SIZE + 1 }]);
    const openPicker = vi.fn(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Large.pdf exceeds the 40 MB local cache limit.');
      expect(screen.getByRole('status')).toHaveTextContent('Select the original PDF file to reopen it.');
    });
    render(<ReaderProvider><WelcomeScreen openPicker={openPicker} dragging={false} /></ReaderProvider>);
    const recent = await screen.findByRole('button', { name: 'Resume Large.pdf, page 3' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(recent);
    expect(openPicker).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toBeVisible();
  });
});
