// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { CitationRecord } from '../src/types/citation';
import type { PdfDocumentMeta } from '../src/types';
import { sha256 } from '../src/utils/sha256';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 3,
      getOutline: async () => null,
      getPage: async () => ({ getViewport: () => ({ width: 600, height: 800, rotation: 0 }) }),
    }),
    destroy: async () => {},
  }),
}));

let reader!: ReaderStoreValue;
const edited: CitationRecord = {
  type: 'article', title: 'A Title the Reader Fixed', authors: ['Ada Lovelace'], year: 2024,
  key: 'lovelace2024title', edited: ['title'], updatedAt: 5000,
};

beforeEach(async () => {
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all(['documents', 'documentBlobs', 'settings'].map((store) => db.clear(store as 'documents')));
});

afterEach(cleanup);

function mount() {
  function Probe() {
    reader = useReaderStore();
    return null;
  }
  render(<ReaderProvider><Probe /></ReaderProvider>);
}

async function seed(citation: PdfDocumentMeta['citation']) {
  const bytes = Uint8Array.of(24);
  const file = new File([bytes], 'Paper.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  const id = await sha256(bytes);
  await readerStorage.saveDocument({ id, name: 'Paper.pdf', size: 1, numPages: 3, lastPage: 1, lastOpenedAt: 1 }, bytes);
  await readerStorage.updateDocumentMeta(id, { citation });
  return { file, id };
}

it('reopens a document with the citation the reader edited, in the tab and the recents (R26)', async () => {
  const { file, id } = await seed(edited);
  mount();
  await act(async () => { await reader.openFiles([file]); });
  expect(reader.state.opened?.docMeta.citation).toEqual(edited);
  expect(reader.recents.find((entry) => entry.id === id)?.citation).toEqual(edited);
  await waitFor(async () => expect((await readerStorage.getDocument(id))?.citation).toEqual(edited));
});

it('reopens a reset as a reset, so detection is shown and nothing older returns', async () => {
  const { file, id } = await seed({ cleared: true, updatedAt: 6000 });
  mount();
  await act(async () => { await reader.openFiles([file]); });
  expect(reader.state.opened?.docMeta.citation).toEqual({ cleared: true, updatedAt: 6000 });
  expect(reader.recents.find((entry) => entry.id === id)?.citation).toEqual({ cleared: true, updatedAt: 6000 });
});
