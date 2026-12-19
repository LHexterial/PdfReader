// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CiteDialog from '../src/components/layout/CiteDialog';
import { readerStorage } from '../src/core/storage/db';
import { mergeWorkspaceSnapshots } from '../src/core/storage/syncMerge';
import { parseSyncSnapshot, serializeSyncSnapshot } from '../src/core/sync/types';
import type { PdfDocumentMeta, WorkspaceBackupV1 } from '../src/types';

const getMetadata = vi.fn(async () => ({ info: { Title: 'Attention Over Long Inputs', Author: 'Ada Lovelace', CreationDate: 'D:20240101' } }));
const destroy = vi.fn(async () => {});
const pdfDoc = { getMetadata, numPages: 0, destroy };
const patchDocumentMeta = vi.fn(), getSnapshot = vi.fn(), loadPdf = vi.fn();
vi.mock('../src/core/pdf/loadPdf', () => ({ loadPdf: (...args: unknown[]) => loadPdf(...args) }));
vi.mock('../src/store/useReaderStore', () => ({
  useReaderActions: () => ({ patchDocumentMeta, getSnapshot }),
  useOptionalReaderActions: () => null, useOptionalReaderSelector: () => 'en',
}));

let id = 0;
let meta: PdfDocumentMeta;
function open(mode = 'open') {
  getSnapshot.mockReturnValue({
    state: { tabs: mode === 'open' ? [{ documentId: meta.id, docMeta: meta, runtime: { pdfDoc } }] : [] },
    recents: [meta], cachedRecentIds: new Set(mode === 'cached' ? [meta.id] : []),
  });
  return render(<CiteDialog documentId={meta.id} onClose={vi.fn()} />);
}
beforeEach(() => {
  meta = { id: String(++id), name: 'Study.pdf', size: 100, numPages: 1, lastPage: 1, scale: 1, lastOpenedAt: Date.now() };
  vi.spyOn(readerStorage, 'getDocumentBytes').mockResolvedValue(new Uint8Array([1]));
  vi.spyOn(readerStorage, 'updateDocumentMeta').mockResolvedValue(undefined);
  patchDocumentMeta.mockImplementation((id, patch) => readerStorage.updateDocumentMeta(id, patch));
  loadPdf.mockReturnValue({ promise: Promise.resolve(pdfDoc), destroy });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('detects on demand, previews and copies both formats without any storage write', async () => {
  const writeText = vi.fn();
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  open();
  const title = await screen.findByDisplayValue('Attention Over Long Inputs');
  expect(title.getAttribute('aria-description')).toContain('detected');
  screen.getByDisplayValue('Ada Lovelace');
  screen.getByDisplayValue('2024');
  for (const format of ['BibTeX', 'RIS']) {
    fireEvent.click(screen.getByText(format));
    const output = screen.getByLabelText('Citation preview').textContent;
    expect(output).toContain(format === 'RIS' ? 'TY  -' : '@misc');
    fireEvent.click(screen.getByLabelText('Copy as ' + format));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(output));
  }
  fireEvent.click(screen.getByText('Done'));
  expect(readerStorage.updateDocumentMeta).not.toHaveBeenCalled();
  expect(readerStorage.getDocumentBytes).not.toHaveBeenCalled();
  expect(destroy).not.toHaveBeenCalled();
});

function profile(doc: PdfDocumentMeta): WorkspaceBackupV1 {
  return { format: 'lexipdf-workspace-backup', version: 1, appVersion: '0.14.0', exportedAt: Date.now(), includesApiKey: false,
    data: { documents: [doc], annotations: [], vocab: [], bookmarks: [] } };
}

it('edits live, saves on Escape, reopens a synced edit and propagates a reset back', async () => {
  const other = profile({ ...meta, lastOpenedAt: meta.lastOpenedAt + 100 });
  open();
  const title = await screen.findByDisplayValue('Attention Over Long Inputs');
  fireEvent.change(title, { target: { value: 'New title' } });
  expect(title.hasAttribute('aria-description')).toBe(false);
  expect(screen.getByLabelText('Citation preview').textContent).toContain('New title');
  expect(readerStorage.updateDocumentMeta).not.toHaveBeenCalled();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  const patch = patchDocumentMeta.mock.calls[0][1];
  expect(patch.citation.edited).toEqual(['title']);
  const local = profile({ ...meta, ...patch });
  const remote = mergeWorkspaceSnapshots(other, parseSyncSnapshot(serializeSyncSnapshot(local)), Date.now());
  meta = remote.data.documents[0];
  cleanup();
  open();
  await screen.findByDisplayValue('New title');
  await waitFor(() => expect(screen.getByLabelText('Title').hasAttribute('disabled')).toBe(false));
  expect(getMetadata).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Use detected details'));
  screen.getByDisplayValue('Attention Over Long Inputs');
  fireEvent.click(screen.getByText('Done'));
  expect(patchDocumentMeta).toHaveBeenCalledTimes(2);
  const cleared = profile({ ...meta, ...patchDocumentMeta.mock.calls[1][1] });
  expect(mergeWorkspaceSnapshots(local, parseSyncSnapshot(serializeSyncSnapshot(cleared)), Date.now())
    .data.documents[0].citation).toMatchObject({ cleared: true });
});

it('loads cached bytes and releases only the background proxy on close', async () => {
  open('cached');
  screen.getByText('Reading the first pages…');
  await screen.findByDisplayValue('Ada Lovelace');
  expect(loadPdf).toHaveBeenCalledWith(new Uint8Array([1]));
  expect(destroy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Done'));
  await waitFor(() => expect(destroy).toHaveBeenCalledTimes(1));
});

it('destroys a pending library task on unmount', async () => {
  loadPdf.mockReturnValueOnce({ promise: new Promise(() => {}), destroy });
  const view = open('cached');
  await waitFor(() => expect(loadPdf).toHaveBeenCalled());
  view.unmount();
  expect(destroy).toHaveBeenCalledTimes(1);
});

it('keeps an unavailable record readable and does not overwrite it', async () => {
  meta.citation = { title: 'Stored', authors: [], type: 'misc', key: 'stored', edited: ['title'], updatedAt: 10 };
  open('uncached');
  await screen.findByText(/isn’t on this device/);
  screen.getByDisplayValue('Stored');
  fireEvent.click(screen.getByText('Done'));
  expect(patchDocumentMeta).not.toHaveBeenCalled();
});

it('releases a failed proxy, leaving blank fields editable without writing on close', async () => {
  getMetadata.mockRejectedValueOnce(new Error('Read failure'));
  open('cached');
  await screen.findByText(/Couldn’t read this file/);
  expect(destroy).toHaveBeenCalledTimes(1);
  expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('');
  fireEvent.click(screen.getByText('Done'));
  expect(patchDocumentMeta).not.toHaveBeenCalled();
});

it('saves manual details on Done and leaves no closing node under reduced motion', async () => {
  document.documentElement.dataset.motion = 'reduced';
  try {
    open('uncached');
    await screen.findByText(/isn’t on this device/);
    for (const [name, value] of Object.entries({ Authors: 'Ada Lovelace; Grace Hopper', Year: '2025', DOI: '10.1234/example' })) {
      fireEvent.change(screen.getByLabelText(name), { target: { value } });
    }
    fireEvent.click(screen.getByText('RIS'));
    expect(screen.getByLabelText('Citation preview').textContent).toContain('AU  - Hopper, Grace');
    fireEvent.click(screen.getByText('Done'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(patchDocumentMeta.mock.calls[0][1].citation).toMatchObject({
      authors: ['Ada Lovelace', 'Grace Hopper'], year: 2025, doi: '10.1234/example', edited: ['authors', 'year', 'doi'],
    });
  } finally { delete document.documentElement.dataset.motion; }
});
