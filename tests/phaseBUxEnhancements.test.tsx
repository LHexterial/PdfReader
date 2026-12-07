// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { StudyResponse } from '../src/components/translation/StudyResult';
import { createWorkspaceBackup, parseWorkspaceBackup } from '../src/core/storage/backup';
import { annotationStorage, getDatabase, readerStorage, translationStorage, vocabStorage } from '../src/core/storage/db';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { sha256 } from '../src/utils/sha256';

const loadMath = vi.hoisted(() => vi.fn());
vi.mock('katex', async (importOriginal) => {
  loadMath();
  return importOriginal();
});

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    destroy: async () => {},
    promise: Promise.resolve({
      numPages: 3,
      getOutline: async () => [{ title: 'Chapter two', dest: [1], items: [] }],
      getPage: async () => ({
        getViewport: () => ({ width: 600, height: 800, rotation: 0 }),
        getAnnotations: async () => [],
      }),
    }),
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', async () => {
  const { AnnotationLayer } = await import('../src/components/viewer/AnnotationLayer');
  const { useReaderStore } = await import('../src/store/useReaderStore');
  return {
    PdfViewer: () => {
      const { state: { opened, currentPage } } = useReaderStore();
      return <main aria-label="PDF pages" className="reader-scroll" data-page={currentPage}>
        <div className="pdf-page">
          <AnnotationLayer documentId={opened!.docMeta.id} pageNumber={currentPage} rotation={0} />
        </div>
      </main>;
    },
  };
});

const bytes = Uint8Array.of(7, 3, 2);
const writeText = vi.fn(async (_text: string) => {});
let width: number;

beforeEach(async () => {
  width = 1440;
  writeText.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1]),
    addEventListener() {},
    removeEventListener() {},
  }));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all((['documents', 'documentBlobs', 'settings', 'vocab', 'annotations', 'bookmarks'] as const)
    .map((store) => db.clear(store)));
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  await translationStorage.writeSettings({
    ...defaultTranslationSettings, ai: { ...defaultTranslationSettings.ai, apiKey: 'test-key' },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openReader() {
  render(<App />);
  const file = new File([bytes], 'Phase B.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  return screen.findByRole('main', { name: 'PDF pages' });
}

describe('Phase B reading and study controls', () => {
  it('renders Markdown as safe elements and loads KaTeX only for formulas', async () => {
    const tick = String.fromCharCode(96);
    const fence = tick.repeat(3);
    const plain = [
      '# Heading', '## Subheading', '### Detail', '',
      '- **Bold**', '* *Italic*', '', '3. First', '4. Second', '',
      '> A quotation', '', 'Use ' + tick + 'x < y' + tick + ' and keep $5 or $10 as currency.',
      'Leave ' + tick + '$$x$$' + tick + ' as code.',
      '<img src=x onerror=alert(1)>', '', fence + 'js', '<script>unsafe()</script>', fence,
    ].join('\n');
    const { container, rerender } = render(<StudyResponse content={plain} />);
    expect(screen.getByRole('heading', { name: 'Heading', level: 1 })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Subheading', level: 2 })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Detail', level: 3 })).toBeVisible();
    expect(container.querySelector('ul strong')).toHaveTextContent('Bold');
    expect(container.querySelector('ul em')).toHaveTextContent('Italic');
    expect(container.querySelector('ol')).toHaveAttribute('start', '3');
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(container.querySelector('blockquote')).toHaveTextContent('A quotation');
    expect(screen.getByText('x < y').tagName).toBe('CODE');
    expect(container.querySelector('pre code')).toHaveTextContent('<script>unsafe()</script>');
    expect(container.querySelector('img, script, .math-inline, .math-block')).toBeNull();
    expect(container).toHaveTextContent('$5 or $10');
    expect(loadMath).not.toHaveBeenCalled();

    rerender(<StudyResponse content={[
      'It costs $5 and shows $x^2$. Keep $ y $ as text.', '', 'Formula: $$E=mc^2$$', '',
      fence + 'latex', '\\frac{1}{2}', fence, '', '$$\\frac{$$',
    ].join('\n')} />);
    expect(container.querySelector('.math-block > code')).toHaveTextContent('E=mc^2');
    await waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(3));
    expect(container.querySelector('.math-inline annotation')).toHaveTextContent('x^2');
    expect(container.querySelector('.math-block annotation')).toHaveTextContent('E=mc^2');
    expect(container.querySelectorAll('.math-block annotation')[1]).toHaveTextContent('\\frac{1}{2}');
    expect(container.querySelector('.math-block > code')).toHaveTextContent('\\frac{');
    expect(container).toHaveTextContent('It costs $5');
    expect(container).toHaveTextContent('Keep $ y $ as text.');
    expect(loadMath).toHaveBeenCalledOnce();
  });

  it('sorts words and saves, cancels, undoes, and redoes edits to both fields', async () => {
    const documentId = await sha256(bytes);
    await Promise.all([
      { id: 'z', word: 'Zebra', pageNumber: 2, updatedAt: 30 },
      { id: 'a', word: 'Apple', updatedAt: 20 },
      { id: 'b', word: 'Banana', pageNumber: 1, updatedAt: 10 },
    ].map((entry) => vocabStorage.save({
      ...entry, normalized: entry.word.toLowerCase(), documentId, summaryZh: 'Original meaning', createdAt: 1,
    })));
    await openReader();
    fireEvent.click(await screen.findByRole('tab', { name: 'Vocabulary' }));
    const inspector = within(screen.getByRole('tabpanel', { name: 'Vocabulary' }));
    await inspector.findByRole('heading', { name: 'Banana' });
    const words = () => inspector.getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent);
    const sort = inspector.getByRole('combobox', { name: 'Sort vocabulary' });
    expect(words()).toEqual(['Zebra', 'Apple', 'Banana']);
    fireEvent.change(sort, { target: { value: 'alpha' } });
    expect(words()).toEqual(['Apple', 'Banana', 'Zebra']);
    fireEvent.change(sort, { target: { value: 'page' } });
    expect(words()).toEqual(['Banana', 'Zebra', 'Apple']);
    fireEvent.change(sort, { target: { value: 'recent' } });
    expect(words()).toEqual(['Zebra', 'Apple', 'Banana']);

    fireEvent.click(inspector.getByRole('button', { name: 'Edit Banana' }));
    const meaning = inspector.getByRole('textbox', { name: 'Meaning' });
    expect(meaning).toHaveFocus();
    fireEvent.change(meaning, { target: { value: 'Discard me' } });
    fireEvent.keyDown(meaning, { key: 'Escape' });
    expect(inspector.queryByRole('textbox', { name: 'Meaning' })).toBeNull();
    expect(await vocabStorage.get('b')).toMatchObject({ summaryZh: 'Original meaning' });

    fireEvent.click(inspector.getByRole('button', { name: 'Edit Banana' }));
    fireEvent.change(inspector.getByRole('textbox', { name: 'Meaning' }), { target: { value: 'Updated meaning' } });
    fireEvent.change(inspector.getByRole('textbox', { name: 'Context note' }), { target: { value: 'My study note' } });
    fireEvent.click(inspector.getByRole('button', { name: 'Save' }));
    expect(await inspector.findByText('My study note')).toBeVisible();
    expect(await vocabStorage.get('b')).toMatchObject({ summaryZh: 'Updated meaning', contextualNote: 'My study note' });
    expect(words()[0]).toBe('Banana');

    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toHaveAttribute('title', expect.stringContaining('word edit'));
    fireEvent.click(undo);
    await waitFor(async () => expect(await vocabStorage.get('b')).toMatchObject({
      summaryZh: 'Original meaning', contextualNote: undefined,
    }));
    expect(inspector.queryByText('My study note')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(await inspector.findByText('Updated meaning')).toBeVisible();
    expect(await vocabStorage.get('b')).toMatchObject({ contextualNote: 'My study note' });
  });

  it('changes placement color, keeps the sticky tool locked across placements, and exports filtered notes', async () => {
    const documentId = await sha256(bytes);
    await annotationStorage.save({
      id: 'highlight', documentId, pageNumber: 1, kind: 'highlight', color: 'mint',
      rects: [{ x: .1, y: .1, width: .2, height: .03 }], quote: 'Unrelated highlight', comment: '', createdAt: 1, updatedAt: 1,
    });
    const viewer = await openReader();
    const toolbar = within(screen.getByRole('group', { name: 'Annotation tools' }));
    fireEvent.click(toolbar.getByRole('button', { name: 'Annotation color: Amber' }));
    const colors = within(screen.getByRole('group', { name: 'Annotation color: Amber' }));
    const mint = colors.getByRole('button', { name: 'Mint' });
    await waitFor(() => expect(mint).toBeEnabled());
    fireEvent.click(mint);
    expect(toolbar.getByRole('button', { name: 'Annotation color: Mint' })).toBeVisible();

    const noteTool = toolbar.getByRole('button', { name: 'Place sticky note' });
    await waitFor(() => expect(noteTool).toBeEnabled());
    fireEvent.doubleClick(noteTool);
    const continuous = screen.getByRole('button', { name: 'Continuous' });
    expect(continuous).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(continuous);
    expect(continuous).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(continuous);

    const placement = viewer.querySelector('.annotation-placement')!;
    vi.spyOn(placement, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
    function place(x: number, y: number) {
      const point = { pointerId: 1, button: 0, clientX: x, clientY: y };
      fireEvent.pointerDown(placement, point);
      fireEvent.pointerUp(placement, point);
    }
    place(50, 80);
    const editor = await screen.findByRole('textbox', { name: 'Comment on sticky note' });
    fireEvent.change(editor, { target: { value: 'Keep first note' } });
    place(90, 120);
    const secondEditor = await screen.findByRole('textbox', { name: 'Comment on sticky note' });
    expect(secondEditor).not.toBe(editor);
    fireEvent.change(secondEditor, { target: { value: 'Keep second note' } });
    expect(noteTool).toHaveAttribute('aria-pressed', 'true');
    expect(viewer.querySelector('.annotation-placement')).toBe(placement);
    fireEvent.keyDown(secondEditor, { key: 'Escape' });
    expect(toolbar.getByRole('button', { name: 'Select text' })).toHaveAttribute('aria-pressed', 'true');
    expect(placement).not.toBeInTheDocument();
    await waitFor(async () => expect((await annotationStorage.list(documentId)).filter(({ kind }) => kind === 'note'))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ color: 'mint', comment: 'Keep first note' }),
        expect.objectContaining({ color: 'mint', comment: 'Keep second note' }),
      ])));

    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
    const notes = within(screen.getByRole('tabpanel', { name: 'Notes' }));
    const types = within(notes.getByRole('group', { name: 'Filter annotations by type' }));
    expect(notes.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(types.getByRole('button', { name: 'Sticky note' }));
    expect(notes.getAllByRole('listitem')).toHaveLength(2);
    expect(notes.queryByText('Unrelated highlight')).toBeNull();
    fireEvent.change(notes.getByRole('searchbox', { name: 'Search notes' }), { target: { value: 'second' } });
    fireEvent.click(notes.getByRole('button', { name: 'Markdown export options' }));
    const exportMenu = () => within(screen.getByRole('group', { name: 'Markdown export options' }));
    expect(exportMenu().getByRole('button', { name: 'Download filtered .md' })).toBeEnabled();
    fireEvent.click(exportMenu().getByRole('button', { name: 'Copy filtered Markdown' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Keep second note')));
    const [markdown] = writeText.mock.calls[0];
    expect(markdown).not.toMatch(/Keep first note|Unrelated highlight/);

    const createUrl = vi.fn((_blob: Blob) => 'blob:filtered-notes');
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = createUrl;
      static revokeObjectURL() {}
    });
    const downloaded = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloaded(this.download);
    });
    fireEvent.click(notes.getByRole('button', { name: 'Markdown export options' }));
    fireEvent.click(exportMenu().getByRole('button', { name: 'Download filtered .md' }));
    await waitFor(() => expect(downloaded).toHaveBeenCalledWith('Phase B-notes-filtered.md'));
    const downloadedMarkdown = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(createUrl.mock.calls[0][0]);
    });
    expect(downloadedMarkdown).toBe(markdown);
  });

  it('previews, clamps, and persists both sidebar widths with pointer and keyboard controls', async () => {
    const viewer = await openReader();
    const workspace = viewer.closest<HTMLElement>('.workspace')!;
    const left = screen.getByRole('separator', { name: 'Resize navigation sidebar' });
    const right = screen.getByRole('separator', { name: 'Resize reader inspector' });
    const capture = vi.fn();
    Object.assign(left, { setPointerCapture: capture });
    fireEvent.pointerDown(left, { pointerId: 4, button: 0, clientX: 260 });
    expect(capture).toHaveBeenCalledWith(4);
    fireEvent.pointerMove(left, { pointerId: 9, clientX: 310 });
    expect(left).toHaveAttribute('aria-valuenow', '260');
    fireEvent.pointerMove(left, { pointerId: 4, clientX: 310 });
    expect(left).toHaveAttribute('aria-valuenow', '310');
    expect(workspace.style.getPropertyValue('--left-resize-width')).toBe('310px');
    expect(await readerStorage.readPreferences()).toMatchObject({ leftSidebarWidth: 260 });
    fireEvent.pointerUp(left, { pointerId: 4, clientX: 310 });
    expect(workspace.style.getPropertyValue('--left-width')).toBe('310px');
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ leftSidebarWidth: 310 }));

    fireEvent.keyDown(right, { key: 'ArrowLeft' });
    expect(right).toHaveAttribute('aria-valuenow', '336');
    fireEvent.pointerDown(right, { pointerId: 4, button: 0, clientX: 1104 });
    fireEvent.pointerMove(right, { pointerId: 4, clientX: 200 });
    expect(right).toHaveAttribute('aria-valuenow', '600');
    fireEvent.pointerUp(right, { pointerId: 4, clientX: 200 });
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ rightInspectorWidth: 600 }));
    const backup = await createWorkspaceBackup();
    expect(parseWorkspaceBackup(JSON.stringify(backup)).data.readerPreferences).toMatchObject({
      leftSidebarWidth: 310, rightInspectorWidth: 600,
    });

    fireEvent.doubleClick(left);
    fireEvent.doubleClick(right);
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({
      leftSidebarWidth: 260, rightInspectorWidth: 320,
    }));
    fireEvent.keyDown(viewer, { key: 'F', shiftKey: true });
    expect(screen.queryByRole('separator', { name: 'Resize navigation sidebar' })).toBeNull();
    expect(screen.queryByRole('separator', { name: 'Resize reader inspector' })).toBeNull();
  });

  it('closes the three native dialogs on backdrop clicks and keeps secret labels and values intact', async () => {
    render(<App />);
    const open = async (button: string, title: string) => {
      fireEvent.click(screen.getByRole('button', { name: button }));
      const dialog = await screen.findByRole('dialog', { name: title });
      vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 50, 300, 250));
      fireEvent.click(dialog, { clientX: 100, clientY: 100 });
      expect(dialog).toBeVisible();
      return dialog;
    };
    const close = (dialog: HTMLElement) => {
      fireEvent.click(dialog, { clientX: 25, clientY: 25 });
      expect(dialog).not.toBeInTheDocument();
    };
    const toggle = (dialog: HTMLElement, label: string, value: string) => {
      const modal = within(dialog);
      const input = modal.getByLabelText(label);
      expect(input).toHaveAttribute('type', 'password');
      fireEvent.change(input, { target: { value } });
      fireEvent.click(modal.getByRole('button', { name: 'Show ' + label }));
      expect(modal.getByLabelText(label)).toBe(input);
      expect(input).toHaveAttribute('type', 'text');
      expect(input).toHaveValue(value);
      fireEvent.click(modal.getByRole('button', { name: 'Hide ' + label }));
      expect(input).toHaveAttribute('type', 'password');
      expect(input).toHaveValue(value);
    };
    close(await open('Keyboard shortcuts', 'Keyboard shortcuts'));
    const translation = await open('Translation settings', 'Translation settings');
    toggle(translation, 'API key', 'sk-example');
    close(translation);

    const backup = await open('Backup & sync', 'Workspace backup & sync');
    const provider = await within(backup).findByLabelText('Sync provider');
    fireEvent.change(provider, { target: { value: 'github-gist' } });
    toggle(backup, 'GitHub personal access token', 'gist-example');
    fireEvent.change(provider, { target: { value: 'webdav' } });
    toggle(backup, 'WebDAV password', 'dav-example');
    close(backup);
  });

  it('returns from a mobile outline jump with one tap and exposes forward history in the compact menu', async () => {
    width = 390;
    const viewer = await openReader();
    const mobile = within(await screen.findByRole('navigation', { name: 'Mobile reading controls' }));
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(mobile.getByRole('button', { name: 'Outline' }));
    expect(screen.queryByRole('separator', { name: 'Resize navigation sidebar' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Chapter two/ }));
    expect(viewer).toHaveAttribute('data-page', '2');
    const back = screen.getByRole('button', { name: 'Back' });
    expect(back).toHaveClass('mobile-history-back');
    fireEvent.click(back);
    expect(viewer).toHaveAttribute('data-page', '1');
    expect(back).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View options' }));
    const menu = within(screen.getByRole('group', { name: 'View options' }));
    expect(menu.getByRole('button', { name: 'Back' })).toBeDisabled();
    fireEvent.click(menu.getByRole('button', { name: 'Forward' }));
    expect(viewer).toHaveAttribute('data-page', '2');
    expect(screen.getByRole('button', { name: 'Back' })).toBeVisible();
  });
});
