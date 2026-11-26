// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';

const seen = vi.hoisted(() => ({ destroy: vi.fn(async () => undefined) }));

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 4,
      getOutline: async () => null,
      getPage: async (pageNumber: number) => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0 }),
        getTextContent: async () => ({ items: [{ str: pageNumber === 3 ? 'A unique signal here.' : 'A page.' }] }),
      }),
    }),
    destroy: seen.destroy,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main aria-label="PDF pages" />,
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 15));
  vi.unstubAllGlobals();
});

describe('reader workbench', () => {
  it('loads the sample with its fallback outline, supports jumping, and resumes saved history', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Your reading desk.' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Open sample' }));
    await screen.findByRole('main', { name: 'PDF pages' });
    expect(screen.getByRole('heading', { name: 'Document details' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Retrieval and context/ }));
    const page = screen.getByRole('textbox', { name: 'Page number' });
    expect(page).toHaveValue('3');

    fireEvent.click(screen.getByRole('button', { name: 'Close document' }));
    const recent = await screen.findByRole('button', { name: /Resume .*page 3/ });
    fireEvent.click(recent);
    await screen.findByRole('main', { name: 'PDF pages' });
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('3');
    fireEvent.change(screen.getByRole('textbox', { name: 'Page number' }), { target: { value: '50' } });
    fireEvent.submit(screen.getByRole('textbox', { name: 'Page number' }).closest('form')!);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('4');
  });

  it('searches the document, reports the result, and jumps on Enter', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Open sample' }));
    await screen.findByRole('main', { name: 'PDF pages' });
    fireEvent.click(screen.getByRole('button', { name: 'Find in document' }));
    const query = screen.getByRole('searchbox');
    fireEvent.change(query, { target: { value: 'SIGNAL' } });
    // Enter during debounce starts extraction immediately.
    fireEvent.submit(query.closest('form')!);
    expect(await screen.findByText('1 match')).toBeVisible();
    const sidebar = screen.getByRole('complementary', { name: 'Document navigation' });
    expect(within(sidebar).getByText('signal', { selector: 'mark' })).toBeVisible();
    fireEvent.submit(query.closest('form')!);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('3');
    expect(screen.getByText('1 of 1 matches')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(query).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled();
  });

  it('persists the dark paper toggle, and validates files dropped anywhere in the workspace', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Reading theme' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    const invert = screen.getByRole('checkbox', { name: 'Invert PDF colors' });
    expect(invert).toBeChecked();
    fireEvent.click(invert);
    expect(container.querySelector('.app-shell')).toHaveAttribute('data-theme', 'dark');
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({
      theme: 'dark', darkPdfInvert: false,
    }));

    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.drop(container.querySelector('.app-shell')!, { dataTransfer: { types: ['Files'], files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PDF file');
  });
});
