// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { annotationStorage, bookmarkStorage, getDatabase, readerStorage, vocabStorage } from '../src/core/storage/db';
import { pruneTombstones } from '../src/core/storage/tombstones';
import type { OpenDocument } from '../src/store/readerState';
import { useAnnotationActions } from '../src/store/useAnnotationStore';
import { createBookmarkStore } from '../src/store/useBookmarkStore';
import { createHistoryStore } from '../src/store/useHistoryStore';
import { createVocabStore } from '../src/store/useVocabStore';
import { closeSettings, openSettings, runPaletteAction } from './shellHelpers';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: async () => undefined,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: ({ opened }: { opened: OpenDocument }) => {
    const annotations = useAnnotationActions();
    return <main aria-label="PDF pages" data-doc={opened.docMeta.name}>
      <button type="button" onClick={() => void annotations.create({
        documentId: opened.docMeta.id, pageNumber: 1, kind: 'highlight', color: 'amber',
        rects: [{ x: 0.1, y: 0.1, width: 0.2, height: 0.03 }], quote: 'Passage', comment: '',
      })}>Create test highlight</button>
    </main>;
  },
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'), db.clear('documentBlobs'), db.clear('annotations'),
    db.clear('vocab'), db.clear('bookmarks'), db.clear('settings'),
  ]);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openPdf(name: string, payload: number) {
  const bytes = new Uint8Array([payload]);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-doc', name));
}

function toolbarButton(name: 'Undo' | 'Redo') {
  return within(screen.getByRole('group', { name: 'Annotation tools' })).getByRole('button', { name });
}

it('undoes annotation creation, color and one debounced edit, then restores a deleted note from its toast', async () => {
  render(<App />);
  await openPdf('Notes.pdf', 1);
  expect(toolbarButton('Undo')).toBeDisabled();
  fireEvent.click(await screen.findByRole('tab', { name: 'Notes' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create test highlight' }));
  const editor = () => screen.getByRole('textbox', { name: 'Comment on highlight' });
  const color = () => screen.getByRole('combobox', { name: /color of highlight/i });
  await waitFor(() => expect(editor()).toHaveValue(''));
  const [record] = await annotationStorage.listAll();
  expect(toolbarButton('Undo')).toHaveAttribute('data-tip', expect.stringContaining('annotation creation'));

  fireEvent.change(color(), { target: { value: 'mint' } });
  await waitFor(() => expect(color()).toHaveValue('mint'));
  const save = vi.spyOn(annotationStorage, 'update');
  fireEvent.change(editor(), { target: { value: 'First part' } });
  fireEvent.change(editor(), { target: { value: 'First part and last part' } });
  expect(editor()).toHaveValue('First part and last part');
  expect(save).not.toHaveBeenCalled();
  await waitFor(async () => expect(await annotationStorage.get(record.id))
    .toMatchObject({ comment: 'First part and last part', color: 'mint' }));
  expect(save).toHaveBeenCalledTimes(1);

  fireEvent.click(toolbarButton('Undo'));
  await waitFor(() => expect(editor()).toHaveValue(''));
  expect(color()).toHaveValue('mint');
  fireEvent.click(toolbarButton('Undo'));
  await waitFor(() => expect(color()).toHaveValue('amber'));
  fireEvent.click(toolbarButton('Undo'));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Comment on highlight' })).toBeNull());
  expect(toolbarButton('Undo')).toBeDisabled();

  fireEvent.click(toolbarButton('Redo'));
  await waitFor(() => expect(toolbarButton('Undo')).toHaveAttribute('data-tip', expect.stringContaining('annotation creation')));
  fireEvent.click(toolbarButton('Redo'));
  await waitFor(() => expect(color()).toHaveValue('mint'));
  fireEvent.click(toolbarButton('Redo'));
  await waitFor(() => expect(editor()).toHaveValue('First part and last part'));

  fireEvent.change(editor(), { target: { value: 'Final text saved before deletion' } });
  fireEvent.click(screen.getByRole('button', { name: 'Delete highlight' }));
  await screen.findByText('Annotation deleted.');
  const db = await getDatabase();
  const deletedAt = pruneTombstones(await db.get('settings', 'tombstones')).annotations[record.id];
  expect(deletedAt).toBeGreaterThan(record.updatedAt);
  expect(await annotationStorage.get(record.id)).toBeUndefined();
  const settings = await openSettings();
  const toast = settings.querySelector<HTMLElement>('.modal-toast-layer .history-toast-host')!;
  expect(toast).toBeInTheDocument();
  fireEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
  expect(settings).toHaveAttribute('open');
  closeSettings();
  await waitFor(() => expect(editor()).toHaveValue('Final text saved before deletion'));
  expect(await annotationStorage.get(record.id)).toMatchObject({ id: record.id, color: 'mint' });
  expect((await annotationStorage.get(record.id))!.updatedAt).toBeGreaterThanOrEqual(deletedAt);
  expect(pruneTombstones(await db.get('settings', 'tombstones')).annotations).not.toHaveProperty(record.id);
});

it('replays bookmark creation, rename and both deletion paths', async () => {
  const history = createHistoryStore();
  const bookmarks = createBookmarkStore(history);
  try {
    history.setActiveDocument('a');
    await bookmarks.openDocument('a');
    const bookmark = (await bookmarks.togglePage('a', 1, 'Page 1'))!;
    await bookmarks.rename(bookmark, 'Introduction');
    await bookmarks.togglePage('a', 1, 'Page 1');
    expect(history.getSnapshot().toast?.key).toBe('history.deletedBookmark');
    expect(await bookmarkStorage.get(bookmark.id)).toBeUndefined();
    await history.undo();
    expect(bookmarks.getSnapshot().bookmarks[0].title).toBe('Introduction');
    await history.undo();
    expect(bookmarks.getSnapshot().bookmarks[0].title).toBe('Page 1');
    await history.undo();
    expect(bookmarks.getSnapshot().bookmarks).toEqual([]);
    await history.redo();
    await history.redo();
    expect(await bookmarkStorage.get(bookmark.id)).toMatchObject({ title: 'Introduction' });
    await history.redo();
    expect(await bookmarkStorage.get(bookmark.id)).toBeUndefined();
    await history.undo();
    await bookmarks.remove(bookmark);
    await history.undo();
    expect(await bookmarkStorage.get(bookmark.id)).toMatchObject({ title: 'Introduction' });
  } finally {
    history.dispose();
  }
});

it('replays vocabulary save and both deletion paths using the active document for an unscoped word', async () => {
  const history = createHistoryStore();
  const vocab = createVocabStore(history);
  try {
    const word = { word: 'Architecture', summaryZh: '建筑' };
    history.setActiveDocument('a');
    await vocab.toggle(word);
    const [entry] = await vocabStorage.list();
    await vocab.toggle(word);
    expect(history.getSnapshot().toast?.key).toBe('history.deletedWord');
    expect(vocab.isSaved(word.word)).toBe(false);
    await history.undo();
    expect(await vocabStorage.get(entry.id)).toMatchObject(word);
    await history.undo();
    expect(vocab.isSaved(word.word)).toBe(false);
    await history.redo();
    expect(vocab.isSaved(word.word)).toBe(true);
    await history.redo();
    expect(await vocabStorage.list()).toEqual([]);
    await history.undo();
    await vocab.remove(entry);
    expect(vocab.isSaved(word.word)).toBe(false);
    await history.undo();
    expect(await vocabStorage.get(entry.id)).toMatchObject(word);
  } finally {
    vocab.dispose();
    history.dispose();
  }
});

it('isolates edits by document and discards a closed tab’s redo stack', async () => {
  render(<App />);
  await openPdf('Alpha.pdf', 1);
  fireEvent.keyDown(document, { key: 'b' });
  await waitFor(() => expect(toolbarButton('Undo')).toBeEnabled());
  await openPdf('Beta.pdf', 2);
  expect(toolbarButton('Undo')).toBeDisabled();
  fireEvent.keyDown(document, { key: 'b' });
  await waitFor(() => expect(toolbarButton('Undo')).toBeEnabled());
  fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
  await waitFor(() => expect(toolbarButton('Redo')).toBeEnabled());
  const documents = await readerStorage.listDocuments();
  const idOf = (name: string) => documents.find((doc) => doc.name === name)!.id;
  expect(await bookmarkStorage.list(idOf('Alpha.pdf'))).toHaveLength(1);
  expect(await bookmarkStorage.list(idOf('Beta.pdf'))).toHaveLength(0);

  fireEvent.click(screen.getByRole('button', { name: 'Close Beta.pdf' }));
  await waitFor(() => expect(toolbarButton('Undo')).toBeEnabled());
  await openPdf('Beta.pdf', 2);
  expect(toolbarButton('Undo')).toBeDisabled();
  expect(toolbarButton('Redo')).toBeDisabled();
});

it('clears both history stacks after restoring a workspace backup', async () => {
  render(<App />);
  await openPdf('Notes.pdf', 1);
  for (let i = 0; i < 2; i++) {
    fireEvent.click(screen.getByRole('button', { name: 'Create test highlight' }));
    await waitFor(async () => expect(await annotationStorage.listAll()).toHaveLength(i + 1));
  }
  fireEvent.click(toolbarButton('Undo'));
  await waitFor(() => expect(toolbarButton('Redo')).toBeEnabled());
  expect(toolbarButton('Undo')).toBeEnabled();
  await runPaletteAction('Backup & sync');
  const dialog = await screen.findByRole('dialog', { name: 'Workspace backup & sync' });
  fireEvent.click(within(dialog).getByRole('tab', { name: 'Local backup' }));
  const json = JSON.stringify({
    format: 'lexipdf-workspace-backup', version: 1, exportedAt: Date.now(), appVersion: '0.4.0', includesApiKey: false,
    data: { documents: [], annotations: [], vocab: [], bookmarks: [] },
  });
  const file = new File([json], 'snapshot.lexipdf.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => json });
  fireEvent.change(within(dialog).getByLabelText(/Choose \.lexipdf\.json file/i), { target: { files: [file] } });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Restore workspace' }));
  await within(dialog).findByText(/Restored 0 notes/);
  expect(toolbarButton('Undo')).toBeDisabled();
  expect(toolbarButton('Redo')).toBeDisabled();
  await act(async () => fireEvent.keyDown(document, { key: 'z', ctrlKey: true }));
  expect(await annotationStorage.listAll()).toHaveLength(1);
});
