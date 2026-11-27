// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { exportAnnotatedPdf } from '../src/core/pdf/exportPdf';
import { createSamplePdf } from '../src/core/pdf/samplePdf';
import { annotationStorage, getDatabase } from '../src/core/storage/db';
import type { AnnotationRecord } from '../src/types';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 4,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: vi.fn(async () => undefined),
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: ({ opened }: { opened: { docMeta: { pdfAnnotationsSuppressed?: boolean } } }) => (
    <main aria-label="PDF pages" data-suppressed={String(Boolean(opened.docMeta.pdfAnnotationsSuppressed))} />
  ),
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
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

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 20));
  vi.unstubAllGlobals();
});

describe('Phase 5 UI: native PDF annotation import & workspace backup modal', () => {
  it('detects native PDF annotations on open, imports them via banner, and suppresses native canvas rendering', async () => {
    const sample = await createSamplePdf();
    const seeded: AnnotationRecord = {
      id: 'ext-note-1',
      documentId: 'seed',
      pageNumber: 1,
      kind: 'note',
      color: 'mint',
      rects: [{ x: 0.2, y: 0.2, width: 0, height: 0 }],
      quote: '',
      comment: 'Imported from Acrobat',
      createdAt: 100,
      updatedAt: 100,
    };
    const annotatedBytes = await exportAnnotatedPdf(sample, [seeded]);
    const file = new File([annotatedBytes], 'annotated.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => annotatedBytes.buffer.slice(annotatedBytes.byteOffset, annotatedBytes.byteOffset + annotatedBytes.byteLength),
    });

    render(<App />);
    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept*=".pdf"]')!;
    fireEvent.change(input, { target: { files: [file] } });

    const viewer = await screen.findByRole('main', { name: 'PDF pages' });
    expect(viewer).toHaveAttribute('data-suppressed', 'false');

    expect(await screen.findByText('Found 1 annotation in this PDF.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Import to LexiPDF' }));

    await waitFor(() => {
      expect(screen.getByRole('main', { name: 'PDF pages' })).toHaveAttribute('data-suppressed', 'true');
    });
    const saved = await annotationStorage.listAll();
    expect(saved).toHaveLength(1);
    expect(saved[0].comment).toBe('Imported from Acrobat');
  });

  it('opens workspace backup modal, previews a snapshot, and restores notes cleanly', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Backup & sync' }));
    expect(await screen.findByRole('dialog', { name: 'Workspace backup & sync' })).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Local Backup' }));

    const backupJson = JSON.stringify({
      format: 'lexipdf-workspace-backup',
      version: 1,
      exportedAt: Date.now(),
      appVersion: '0.2.0',
      includesApiKey: false,
      data: {
        documents: [],
        annotations: [{
          id: 'restored-1',
          documentId: 'doc-z',
          pageNumber: 1,
          kind: 'highlight',
          color: 'sky',
          rects: [{ x: 0.1, y: 0.1, width: 0.2, height: 0.05 }],
          quote: 'Restored quote',
          comment: 'Restored note',
          createdAt: 100,
          updatedAt: 100,
        }],
        vocab: [],
        bookmarks: [],
      },
    });
    const backupFile = new File([backupJson], 'snapshot.lexipdf.json', { type: 'application/json' });
    Object.defineProperty(backupFile, 'text', { value: async () => backupJson });

    const fileInput = screen.getByLabelText(/Choose \.lexipdf\.json file/i);
    fireEvent.change(fileInput, { target: { files: [backupFile] } });

    expect(await screen.findByRole('button', { name: 'Restore workspace' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Restore workspace' }));

    expect(await screen.findByText(/Restored 1 notes/)).toBeVisible();
    expect(await annotationStorage.listAll()).toHaveLength(1);
  });
});
