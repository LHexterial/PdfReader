// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { menuAction, runMenuAction } from './shellHelpers';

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
    destroy: async () => undefined,
  }),
}));

vi.mock('../src/components/viewer/PdfViewer', () => ({
  PdfViewer: () => <main aria-label="PDF pages" tabIndex={-1} />,
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', leftSidebarOpen: false, rightInspectorOpen: false });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openReader(name = 'A rather long conference paper on reading interfaces and attention.pdf') {
  const view = render(<App />);
  const file = new File(['%PDF'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
  return view.container;
}

describe('Phase 16 shell', () => {
  it('collapses the navigation sidebar to an icon rail that reopens it on the chosen tab', async () => {
    await openReader();
    const rail = await screen.findByRole('navigation', { name: 'Navigation rail' });
    expect(rail.closest('.workspace')).toHaveAttribute('data-rail', 'true');
    for (const name of ['Outline', 'Pages', 'Bookmarks', 'Search', 'Open local PDF']) {
      expect(within(rail).getByRole('button', { name })).toBeVisible();
    }
    fireEvent.click(within(rail).getByRole('button', { name: 'Bookmarks' }));
    const sidebar = await screen.findByRole('complementary', { name: 'Document navigation' });
    expect(within(sidebar).getByRole('tab', { name: 'Bookmarks' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('navigation', { name: 'Navigation rail' })).toBeNull();
  });

  it('keeps every former top bar action reachable from the More menu with its shortcut', async () => {
    await openReader();
    const expected: Array<[string, string?]> = [
      ['Open local PDF', 'Control+O Meta+O'], ['Find in document'], ['Command palette'],
      ['Jump back'], ['Jump forward'], ['Show navigation'], ['Show inspector'],
      ['Fit width', 'W'], ['Fit page', 'F'], ['Fit column', 'Shift+W'], ['Trim margins'], ['Two-page view'], ['Rotate clockwise', 'R'],
      ['Reading lamp', 'L'], ['Reading ruler', 'Shift+L'], ['Enter focus mode', 'Shift+F'], ['Bookmark this page', 'B'],
      ['Split vertically'], ['Split horizontally'], ['Export annotated PDF'],
      ['Settings'], ['Translation settings'], ['Backup & sync'], ['Keyboard shortcuts', '?'],
      ['Reading desk'], ['Close document'],
    ];
    for (const [label, keys] of expected) {
      const action = menuAction(label);
      if (keys) expect(action).toHaveAttribute('aria-keyshortcuts', expect.stringContaining(keys.split(' ')[0]));
    }
    expect(menuAction('Keyboard shortcuts')).toHaveAttribute('aria-haspopup', 'dialog');
    const top = screen.getByRole('banner');
    for (const gone of ['Find in document', 'Close document', 'Split vertically']) {
      expect(top.querySelector(`[aria-label="${gone}"]:not(.more-menu-panel *)`)).toBeNull();
    }
  });

  it('toggles trim margins and the current bookmark from the menu and palette', async () => {
    await openReader();
    const pagePill = screen.getByRole('group', { name: 'Page and zoom controls' });
    expect(within(pagePill).getByRole('button', { name: 'Bookmark this page' })).toHaveAttribute('aria-pressed', 'false');
    expect(menuAction('Trim margins')).toHaveAttribute('aria-pressed', 'false');
    runMenuAction('Trim margins');
    expect(menuAction('Trim margins')).toHaveAttribute('aria-pressed', 'true');
    runMenuAction('Bookmark this page');
    expect(await within(pagePill).findByRole('button', { name: 'Remove page bookmark' })).toHaveAttribute('aria-pressed', 'true');

    const runPalette = async (name: string) => {
      fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
      const palette = await screen.findByRole('dialog', { name: 'Command palette' });
      fireEvent.change(within(palette).getByRole('combobox'), { target: { value: name } });
      const option = within(palette).getByRole('option', { name: new RegExp(name, 'i') });
      expect(option).not.toHaveAttribute('aria-disabled');
      fireEvent.click(option);
      await waitFor(() => expect(palette).not.toBeInTheDocument());
    };
    await runPalette('Trim margins');
    await waitFor(async () => expect((await readerStorage.readPreferences())?.trimMargins).toBe(false));
    await runPalette('Remove page bookmark');
    expect(await within(pagePill).findByRole('button', { name: 'Bookmark this page' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the document name in the serif title with a middle ellipsis and the full name on hover', async () => {
    const name = 'A rather long conference paper on reading interfaces and attention that keeps going on.pdf';
    await openReader(name);
    const title = screen.getByRole('heading', { level: 1, name });
    expect(title).toHaveAttribute('title', name);
    // The head truncates with CSS at any width while the tail (version, extension) stays visible.
    expect(title.querySelector('.middle-ellipsis-head')?.textContent).toBe(name.slice(0, -'going on.pdf'.length));
    expect(title.querySelector('.middle-ellipsis-tail')).toHaveTextContent(/^going on\.pdf$/);
    expect(title.textContent).toBe(name);
  });

  it('keeps the quiet pill and its portaled controls usable in focus mode', async () => {
    const container = await openReader();
    const pill = container.querySelector<HTMLElement>('.annotation-pill')!;
    expect(pill).not.toHaveAttribute('data-quiet');
    expect(within(pill).getByRole('group', { name: 'Annotation tools' })).toBeInTheDocument();
    const placementTools = ['Draw area annotation', 'Area AI', 'Place sticky note'];
    const wide = within(pill.querySelector<HTMLElement>('.wide-annotation-tools')!);
    await waitFor(() => expect(wide.getByRole('button', { name: placementTools[0] })).toBeEnabled());
    runMenuAction('Enter focus mode');
    expect(pill).toHaveAttribute('data-quiet', 'true');
    const css = readFileSync('src/styles/app.css', 'utf8');
    const hiddenSelector = css.match(/(\.annotation-pill\[data-quiet\][^{]*)\{\s*opacity:\s*0\b/)?.[1].trim();
    expect(hiddenSelector).toBeDefined();
    expect(pill.matches(hiddenSelector!)).toBe(true);
    for (const name of placementTools) expect(wide.getByRole('button', { name })).toBeDisabled();
    const trigger = within(pill).getByRole('button', { name: 'Annotation tools' });
    trigger.focus();
    fireEvent.click(trigger);
    const panel = document.querySelector<HTMLElement>('.compact-annotation-tools-panel')!;
    const compact = within(panel);
    for (const name of placementTools) expect(compact.getByRole('button', { name })).toBeDisabled();
    const gloss = compact.getByRole('button', { name: 'Inline word gloss' });
    gloss.focus();
    expect(pill).not.toContainElement(panel);
    expect(pill.matches(':focus-within')).toBe(false);
    expect(pill).toHaveAttribute('data-quiet', 'true');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(pill.matches(hiddenSelector!)).toBe(false);
    expect(compact.getByRole('group', { name: /Annotation color:/ })).toBeInTheDocument();
    expect(compact.getByRole('button', { name: 'Export annotated PDF' })).toBeEnabled();
    fireEvent.click(gloss);
    expect(wide.getByRole('button', { name: 'Inline word gloss' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    expect(pill).not.toHaveAttribute('data-quiet');
    for (const name of placementTools) expect(wide.getByRole('button', { name })).toBeEnabled();
  });
});
