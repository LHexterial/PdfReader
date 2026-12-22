// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES, resolveBufferBarMode } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { splitNameTail } from '../src/utils/middleEllipsis';
import { closeSettings, deskHeading, menuAction, openSettings, runMenuAction } from './shellHelpers';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 6,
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
  PdfViewer: ({ opened }: { opened: OpenDocument }) => <main aria-label="PDF pages" data-doc={opened.docMeta.name} />,
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openPdf(name: string) {
  const bytes = new TextEncoder().encode(name);
  const file = new File([bytes], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer.slice(0) });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await waitFor(() => expect(screen.getAllByRole('main', { name: 'PDF pages' })
    .some((reader) => reader.dataset.doc === name)).toBe(true));
}

const tablist = () => screen.getByRole('tablist', { name: 'Open documents' });
const popover = () => screen.findByRole('dialog', { name: 'Open documents' });
const filterFrom = (panel: HTMLElement) => within(panel).getByRole('searchbox', { name: 'Filter open documents' });

describe('Phase 17 open documents bar', () => {
  it.each([
    ['always', true, true], ['auto', false, true], ['never', false, false],
  ] as const)('uses %s on desktop and keeps the focus and desk bars', async (mode, one, two) => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, bufferBar: mode });
    const { container } = render(<App />);
    const shell = container.querySelector('.app-shell');
    const expectBar = (visible: boolean) => {
      expect(shell).toHaveAttribute('data-tabs', String(visible));
      expect(Boolean(screen.queryByRole('tablist', { name: 'Open documents' }))).toBe(visible);
    };
    expectBar(false);
    await openPdf('Alpha.pdf');
    expectBar(one);
    await openPdf('Beta.pdf');
    expectBar(two);

    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    expectBar(true);
    fireEvent.click(screen.getByRole('button', { name: 'Exit focus mode' }));
    expectBar(two);

    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    expectBar(true);
    expect(screen.getByRole('heading', { name: deskHeading })).toBeVisible();
    fireEvent.click(within(tablist()).getByRole('tab', { name: 'Alpha.pdf' }));
    expectBar(two);
  });

  it('preserves compact touch visibility when the mode is always or never', async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media === '(pointer: coarse)', media, addEventListener() {}, removeEventListener() {},
    }));
    render(<App />);
    await openPdf('Alpha.pdf');
    expect(screen.queryByRole('tablist', { name: 'Open documents' })).toBeNull();
    await openPdf('Beta.pdf');
    expect(within(tablist()).getAllByRole('tab')).toHaveLength(2);

    await openSettings();
    fireEvent.click(screen.getByRole('tab', { name: 'Reading' }));
    const modes = within(await screen.findByRole('group', { name: 'Open documents bar' }));
    fireEvent.click(modes.getByRole('button', { name: 'Never' }));
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ bufferBar: 'never' }));
    closeSettings();
    expect(within(tablist()).getAllByRole('tab')).toHaveLength(2);
  });

  it('applies Settings › Reading immediately and preserves the mode across backup and restore', async () => {
    const { container } = render(<App />);
    await openPdf('Alpha.pdf');
    expect(tablist()).toBeVisible();
    await openSettings();
    fireEvent.click(screen.getByRole('tab', { name: 'Reading' }));
    const modes = within(await screen.findByRole('group', { name: 'Open documents bar' }));
    expect(modes.getByRole('button', { name: 'Always' })).toHaveAttribute('aria-pressed', 'true');
    const shell = container.querySelector('.app-shell');
    for (const [label, mode] of [['When 2+ open', 'auto'], ['Always', 'always'], ['Never', 'never']] as const) {
      fireEvent.click(modes.getByRole('button', { name: label }));
      expect(shell).toHaveAttribute('data-tabs', String(mode === 'always'));
      await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ bufferBar: mode }));
      const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
      expect(backup.data.readerPreferences?.bufferBar).toBe(mode);
    }
    closeSettings();
    expect(screen.queryByRole('tablist', { name: 'Open documents' })).toBeNull();
    const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
    await readerStorage.writePreferences(DEFAULT_PREFERENCES);
    await restoreWorkspaceBackup(backup);
    expect(await readerStorage.readPreferences()).toMatchObject({ bufferBar: 'never' });
    const invalidBackup = parseWorkspaceBackup(JSON.stringify({
      ...backup, data: { ...backup.data, readerPreferences: { ...backup.data.readerPreferences, bufferBar: 'invalid' } },
    }));
    expect(invalidBackup.data.readerPreferences).not.toHaveProperty('bufferBar');
    expect(resolveBufferBarMode(invalidBackup.data.readerPreferences!)).toBe('always');
  });

  it('keeps the distinguishing end of a name outside the truncated head, starting at a word boundary', () => {
    expect(splitNameTail('paper-final-v2.pdf')).toEqual(['paper-', 'final-v2.pdf']);
    expect(splitNameTail('paper-final-v3.pdf')).toEqual(['paper-', 'final-v3.pdf']);
    expect(splitNameTail('The Architecture of Modern Document Intelligence'))
      .toEqual(['The Architecture of Modern Document ', 'Intelligence']);
    expect(splitNameTail('深度学习中的注意力机制与记忆网络综述论文.pdf')).toEqual(['深度学习中的注意力机制与记忆网络', '综述论文.pdf']);
    expect(splitNameTail('Short.pdf')).toEqual(['Short.pdf', '']);
  });

  it('shows the connected tab cap, page icons, reading progress, and split-window marker', async () => {
    const { container } = render(<App />);
    await openPdf('Alpha.pdf');
    const alpha = within(tablist()).getByRole('tab', { name: 'Alpha.pdf' });
    const alphaTab = alpha.closest('.document-tab')!;
    expect(alpha).toHaveTextContent(/^Alpha\.pdf$/);
    expect(alphaTab).toHaveAttribute('data-active', 'true');
    expect(alphaTab.querySelector('.document-tab-cap')).toHaveAttribute('aria-hidden', 'true');
    expect(alpha.querySelector<SVGElement>('[d="M14 3v5h5z"]')?.style.fill).toBe('var(--icon-accent, var(--accent))');
    expect(container.querySelector<HTMLElement>('.app-shell')?.style.getPropertyValue('--tabs-desk-offset')).toBe('260px');

    const page = screen.getByRole('textbox', { name: 'Page number' });
    fireEvent.change(page, { target: { value: '3' } });
    fireEvent.submit(page.closest('form')!);
    expect(alphaTab.querySelector('.document-tab-progress i')).toHaveStyle({ transform: 'scaleX(0.5)' });

    runMenuAction('Split vertically');
    const name = 'A long filename with enough words to require middle truncation.pdf';
    await openPdf(name);
    const beta = within(tablist()).getByRole('tab', { name, selected: true });
    expect(beta).toHaveAttribute('data-tip', name);
    // The tail (version, extension) stays outside the part CSS truncates, so the ellipsis lands in the middle.
    expect(beta.querySelector('.middle-ellipsis-tail')).toHaveTextContent(/^truncation\.pdf$/);
    expect(beta.querySelector('.middle-ellipsis')).toHaveTextContent(name);
    expect(beta.closest('.document-tab')?.querySelector('.document-tab-cap')).toBeInTheDocument();
    expect(alphaTab).toHaveAttribute('data-in-window', 'true');
    expect(alpha).toHaveAttribute('aria-description', 'Visible in another window');
    expect(alpha.querySelector('[d="M14 3v5h5"]')).toBeInTheDocument();
  });
});

describe('Phase 17 open documents list', () => {
  it('opens from the rail and supports filtering, wrapping, switching, removal, and focus restoration', async () => {
    render(<App />);
    await openPdf('Alpha.pdf');
    await openPdf('Beta.pdf');
    await openPdf('Gamma.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Hide navigation' }));
    const rail = within(screen.getByRole('navigation', { name: 'Navigation rail' }));
    const trigger = rail.getByRole('button', { name: 'Open documents' });
    expect(trigger.querySelector('.rail-badge')).not.toBeInTheDocument();
    expect(rail.getAllByRole('button').map((button) => button.getAttribute('aria-label')))
      .toEqual(['Open documents', 'Outline', 'Pages', 'Bookmarks', 'Search', 'Open local PDF']);

    fireEvent.click(trigger);
    let panel = await popover();
    let input = filterFrom(panel);
    const selected = () => within(panel).getByRole('option', { selected: true });
    expect(input).toHaveFocus();
    expect(selected()).toHaveTextContent('Gamma.pdf');
    expect(selected()).toHaveAttribute('data-current', 'true');
    expect(selected().querySelectorAll('.buffer-thumb i')).toHaveLength(3);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(selected()).toHaveTextContent('Alpha.pdf');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(selected()).toHaveTextContent('Gamma.pdf');

    fireEvent.change(input, { target: { value: 'unmatched' } });
    expect(within(panel).getByRole('status')).toHaveTextContent('No matching documents');
    fireEvent.change(input, { target: { value: 'ALPH' } });
    expect(within(panel).getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(input, { key: 'Delete' });
    expect(selected()).toHaveTextContent('Alpha.pdf');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(panel).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(within(tablist()).getByRole('tab', { name: 'Alpha.pdf', selected: true })).toBeVisible();

    await openSettings();
    fireEvent.click(screen.getByRole('tab', { name: 'Reading' }));
    const modes = within(await screen.findByRole('group', { name: 'Open documents bar' }));
    fireEvent.click(modes.getByRole('button', { name: 'Never' }));
    closeSettings();
    expect(trigger.querySelector('.rail-badge')).toHaveTextContent(/^3$/);

    fireEvent.click(trigger);
    panel = await popover();
    input = filterFrom(panel);
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(selected()).toHaveTextContent('Gamma.pdf');
    fireEvent.keyDown(input, { key: 'Delete' });
    expect(selected()).toHaveTextContent('Beta.pdf');
    expect(within(panel).queryByRole('option', { name: /Gamma/ })).toBeNull();
    fireEvent.change(input, { target: { value: 'Beta' } });
    fireEvent.keyDown(input, { key: 'Backspace', altKey: true });
    expect(within(panel).queryByRole('option', { name: /Beta/ })).toBeNull();
    expect(trigger.querySelector('.rail-badge')).toHaveTextContent('1');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(panel).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    panel = await popover();
    input = filterFrom(panel);
    fireEvent.change(input, { target: { value: 'Alpha' } });
    const listbox = within(panel).getByRole('listbox');
    listbox.focus();
    fireEvent.keyDown(listbox, { key: 'Delete' });
    expect(within(panel).getByRole('status')).toHaveTextContent('Open a PDF to see it here.');
    await waitFor(async () => expect(await readerStorage.readPreferences()).toMatchObject({ leftSidebarOpen: false }));
  });

  it('shows All N on overflow and hides it when the tab list fits again', async () => {
    render(<App />);
    await openPdf('Alpha.pdf');
    await openPdf('Beta.pdf');
    expect(screen.queryByRole('button', { name: 'All 2' })).toBeNull();
    const list = tablist();
    Object.defineProperties(list, { clientWidth: { configurable: true, value: 120 }, scrollWidth: { value: 240 } });
    fireEvent.scroll(list);
    expect(list).toHaveAttribute('data-overflow-right', 'true');
    const trigger = screen.getByRole('button', { name: 'All 2' });
    fireEvent.click(trigger);
    const panel = await popover();
    expect(filterFrom(panel)).toHaveFocus();
    fireEvent.pointerDown(document.body);
    expect(panel).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    Object.defineProperty(list, 'clientWidth', { value: 240 });
    fireEvent.resize(window);
    expect(screen.queryByRole('button', { name: 'All 2' })).toBeNull();
  });

  it('opens from More with a count and an anchor that restores focus, even from the desk', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', bufferBar: 'never' });
    render(<App />);
    expect(menuAction('Switch open document…')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    await openPdf('Alpha.pdf');
    await openPdf('Beta.pdf');
    expect(menuAction('Switch open document…').querySelector('.menu-badge')).toHaveTextContent(/^2$/);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    const item = menuAction('Switch open document…');
    expect(item.querySelector('.menu-badge')).not.toBeInTheDocument();
    expect(item).not.toHaveAttribute('aria-keyshortcuts');
    fireEvent.click(item);
    const panel = await popover();
    const input = filterFrom(panel);
    fireEvent.change(input, { target: { value: 'Alpha' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(panel).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More' })).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Alpha.pdf', level: 1 })).toBeVisible();
  });

  it('clamps the open documents list to a small viewport', async () => {
    vi.stubGlobal('innerWidth', 320);
    vi.stubGlobal('innerHeight', 240);
    render(<App />);
    await openPdf('Alpha.pdf');
    const item = menuAction('Switch open document…');
    const trigger = screen.getByRole('button', { name: 'More' });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this === trigger) return new DOMRect(304, 80, 28, 28);
      if (this.classList.contains('buffer-list-popover')) return new DOMRect(0, 0, 300, 180);
      return new DOMRect();
    });
    fireEvent.click(item);
    const panel = await popover();
    expect(panel).toHaveStyle({ left: '12px', top: '52px', 'max-width': '304px' });
    expect(panel.style.getPropertyValue('--buffer-viewport-height')).toBe('224px');
  });
});

it('puts open documents first in the palette, marks the current document, and deduplicates recents', async () => {
  render(<App />);
  await openPdf('Archived.pdf');
  fireEvent.click(screen.getByRole('button', { name: 'Close Archived.pdf' }));
  await openPdf('Alpha.pdf');
  await openPdf('Beta.pdf');
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
  const palette = await screen.findByRole('dialog', { name: 'Command palette' });
  const groups = within(palette).getAllByRole('group');
  expect(groups.slice(0, 3).map((group) => group.firstElementChild?.textContent))
    .toEqual(['Open documents', 'Actions', 'Recent documents']);
  const documents = within(groups[0]);
  expect(documents.getByRole('option', { name: /Beta\.pdf.*Page 1 of 6.*Current/ }))
    .toContainElement(documents.getByText('Current'));
  expect(within(groups[2]).getAllByRole('option')).toHaveLength(1);
  expect(within(groups[2]).getByRole('option', { name: /Archived\.pdf/ })).toBeVisible();
  fireEvent.click(documents.getByRole('option', { name: /Alpha\.pdf/ }));
  await waitFor(() => expect(within(tablist()).getByRole('tab', { name: 'Alpha.pdf', selected: true })).toBeVisible());
});
