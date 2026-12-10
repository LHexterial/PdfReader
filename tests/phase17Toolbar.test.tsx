// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import {
  DEFAULT_TOOLBAR_ITEMS, MAX_TOOLBAR_VISIBLE, resolveToolbarItems, sanitizeToolbarPreferences, TOOLBAR_VERSION,
} from '../src/components/annotations/toolbarRegistry';
import { createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { ReaderPreferences } from '../src/types';
import { closeSettings, openSettings, runMenuAction, runPaletteAction } from './shellHelpers';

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
  PdfViewer: () => <main aria-label="PDF pages" />,
}));

const customizeAction = 'Customize toolbar…';
const trayTitle = 'Customize toolbar';
const pill = () => document.querySelector<HTMLElement>('.annotation-pill')!;
const tray = () => screen.getByRole('region', { name: trayTitle });
const tool = (name: string) => within(pill()).getByRole('button', { name });
const checkbox = (name: string) => within(tray()).getByRole('checkbox', { name });
const ids = () => Array.from(pill().querySelectorAll<HTMLElement>('[data-toolbar-item]'), (item) => item.dataset.toolbarItem);
const live = () => document.querySelector('.toolbar-edit-controls [aria-live="polite"]');
const settings = (items: string[]): ReaderPreferences => ({
  ...DEFAULT_PREFERENCES, locale: 'en', toolbar: { version: TOOLBAR_VERSION, items },
});

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('annotations')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openReader(items?: string[]) {
  if (items) await readerStorage.writePreferences(settings(items));
  render(<App />);
  const file = new File(['mock'], 'Toolbar.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode('mock').buffer });
  fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
}

function contextMenu() {
  fireEvent.contextMenu(pill());
  return within(document.querySelector<HTMLElement>('.toolbar-context-menu')!);
}

async function waitForTray() {
  await screen.findByRole('region', { name: trayTitle });
  expect(document.querySelector('.toolbar-edit-scrim')).toBeInTheDocument();
  expect(pill()).toHaveAttribute('data-editing', 'true');
  expect(pill()).not.toHaveAttribute('data-quiet');
}

async function editFromContextMenu() {
  fireEvent.click(contextMenu().getByRole('button', { name: customizeAction }));
  await waitForTray();
}

function escapeEditor() {
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(document.querySelector('.toolbar-edit-scrim')).toBeNull();
  expect(screen.queryByRole('region', { name: trayTitle })).toBeNull();
  expect(pill()).not.toHaveAttribute('data-editing');
}

async function readingSettings() {
  await openSettings();
  fireEvent.click(screen.getByRole('tab', { name: 'Reading' }));
  const heading = await screen.findByRole('heading', { name: 'Toolbar' });
  return within(heading.closest('section')!);
}

function mockPillRects() {
  const cells = [...pill().querySelectorAll<HTMLElement>('.toolbar-editor-cell')];
  const trailingCell = cells.at(-1)!;
  const idleWidth = (cells.length - 1) * 38 + 16;
  vi.spyOn(pill(), 'getBoundingClientRect').mockImplementation(() => trailingCell.childElementCount
    ? new DOMRect(-7, 400, idleWidth + 34, 46)
    : new DOMRect(10, 400, idleWidth, 46));
  cells.forEach((cell, index) => {
    vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue(new DOMRect(18 + index * 38, 406, cell === trailingCell ? 0 : 34, 34));
  });
  return trailingCell;
}

describe('Phase 17 customizable toolbar', () => {
  it('gives editor cells an explicit intrinsic width for Firefox and collapses the empty end slot', () => {
    const css = readFileSync(resolve(__dirname, '../src/components/annotations/ToolbarCustomizeTray.css'), 'utf8');
    const editorCell = css.match(/\.toolbar-editor-cell\s*\{([^}]*)\}/)?.[1];
    const emptyEndSlot = css.match(/\.toolbar-editor-cell:last-child:empty\s*\{([^}]*)\}/)?.[1];
    expect(editorCell).toMatch(/(?:^|\s)(?:width|inline-size):\s*var\(--control-md\);/);
    expect(editorCell).toMatch(/(?:^|\s)min-(?:width|inline-size):\s*var\(--control-md\);/);
    expect(emptyEndSlot).toMatch(/(?:^|\s)flex:\s*0 0 0px;/);
    expect(emptyEndSlot).toMatch(/(?:^|\s)(?:width|inline-size):\s*0;/);
    expect(emptyEndSlot).toMatch(/(?:^|\s)min-(?:width|inline-size):\s*0;/);
  });

  it('preserves the default history, select, wide and compact groups', async () => {
    await openReader();
    const tools = pill().querySelector('.top-annotation-tools')!;
    expect(pill()).not.toHaveAttribute('data-customized');
    expect(tools).not.toHaveAttribute('data-customized');
    expect(Array.from(tools.children, (child) => child.className.trim())).toEqual([
      'toolbar-history-actions', 'icon-button', 'wide-annotation-tools', 'popover compact-annotation-tools',
    ]);
    expect(tools.querySelectorAll('.toolbar-divider')).toHaveLength(2);
    const history = within(tools.querySelector<HTMLElement>('.toolbar-history-actions')!);
    expect(history.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Undo', 'Redo']);
    expect(tool('Select text')).toHaveAttribute('aria-pressed', 'true');
    expect(tool('Annotation tools')).toHaveAttribute('aria-expanded', 'false');
  });

  it('enters from the context menu, suppresses tool actions and finishes with Escape while the lamp is on', async () => {
    await openReader();
    await waitFor(() => expect(tool('Place sticky note')).toBeEnabled());
    expect(contextMenu().queryByRole('button', { name: 'Restore default' })).toBeNull();
    fireEvent.pointerDown(screen.getByRole('main', { name: 'PDF pages' }));
    expect(document.querySelector('.toolbar-context-menu')).toBeNull();
    contextMenu();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.toolbar-context-menu')).toBeNull();

    runMenuAction('Reading lamp');
    expect(pill()).toHaveAttribute('data-quiet', 'true');
    await editFromContextMenu();
    expect(pill().querySelectorAll('.toolbar-item-grip')).toHaveLength(DEFAULT_TOOLBAR_ITEMS.length);
    fireEvent.click(tool('Place sticky note'));
    fireEvent.doubleClick(tool('Draw area annotation'));
    expect(document.querySelector('.tool-mode-banner')).toBeNull();
    escapeEditor();
    expect(tool('Select text')).toHaveAttribute('aria-pressed', 'true');
    expect(pill()).toHaveAttribute('data-quiet', 'true');
  });

  it('enters from the command palette and Settings › Reading and closes when focus mode, desk or document changes', async () => {
    await openReader();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: 'Command palette' });
    fireEvent.change(input, { target: { value: 'customize toolbar' } });
    fireEvent.click(screen.getByRole('option', { name: customizeAction }));
    await waitForTray();
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull();
    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    expect(document.querySelector('.toolbar-edit-scrim')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Exit focus mode' }));

    fireEvent.click((await readingSettings()).getByRole('button', { name: 'Customize…' }));
    await waitForTray();
    expect(document.querySelector('.settings-dialog[open]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'LexiPDF' }));
    expect(document.querySelector('.toolbar-edit-scrim')).toBeNull();
    expect((await readingSettings()).getByRole('button', { name: 'Customize…' })).toBeDisabled();
    closeSettings();
    fireEvent.click(screen.getByRole('tab', { name: 'Toolbar.pdf' }));
    await editFromContextMenu();
    await runPaletteAction('Close document');
    expect(document.querySelector('.toolbar-edit-scrim')).toBeNull();
    expect(pill()).toBeNull();
  });

  it('toggles tools and adds repeatable dividers with announcements', async () => {
    await openReader();
    await editFromContextMenu();

    const lamp = checkbox('Reading lamp');
    expect(lamp).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(lamp);
    expect(lamp).toHaveAttribute('aria-checked', 'true');
    expect(lamp).toHaveClass('in-bar');
    expect(pill()).toHaveAttribute('data-customized', 'true');
    expect(pill().querySelector('.top-annotation-tools')).toHaveAttribute('data-customized', 'true');
    expect(ids()).toEqual([...DEFAULT_TOOLBAR_ITEMS, 'lamp']);
    expect(live()).toHaveTextContent('Added Reading lamp.');

    fireEvent.click(checkbox('Place sticky note'));
    expect(tool('Reading lamp')).toBeInTheDocument();
    expect(ids()).not.toContain('note');
    expect(live()).toHaveTextContent('Removed Place sticky note.');
    const addDivider = within(tray()).getByRole('button', { name: 'Divider' });
    fireEvent.click(addDivider);
    fireEvent.click(addDivider);
    expect(ids().filter((id) => id === 'divider')).toHaveLength(4);
    expect(live()).toHaveTextContent('Added Divider.');
  });

  it('reorders and removes pill items with the keyboard and retains editing focus', async () => {
    await openReader(['select', 'note', 'undo']);
    await editFromContextMenu();
    const note = tool('Place sticky note');
    note.focus();
    fireEvent.keyDown(note, { key: 'ArrowLeft', altKey: true });
    expect(ids()).toEqual(['note', 'select', 'undo']);
    expect(note).toHaveFocus();
    expect(live()).toHaveTextContent('Moved Place sticky note to position 1.');
    fireEvent.keyDown(note, { key: 'ArrowRight', altKey: true });
    expect(ids()).toEqual(['select', 'note', 'undo']);
    expect(live()).toHaveTextContent('Moved Place sticky note to position 2.');
    fireEvent.keyDown(note, { key: 'Delete' });
    expect(ids()).toEqual(['select', 'undo']);
    expect(tool('Undo')).toHaveFocus();
    expect(live()).toHaveTextContent('Removed Place sticky note.');
    fireEvent.keyDown(tool('Undo'), { key: 'Backspace' });
    expect(ids()).toEqual(['select']);
    expect(tool('Select text')).toHaveFocus();
  });

  it('drags from the tray into the pill, reorders by pointer and removes outside the pill', async () => {
    await openReader(['select', 'note', 'undo']);
    await editFromContextMenu();
    mockPillRects();
    const lamp = checkbox('Reading lamp');
    fireEvent.pointerDown(lamp, { pointerId: 1, isPrimary: true, clientX: 47, clientY: 310, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 50, clientY: 311 });
    expect(document.querySelector('.drag-ghost')).toBeNull();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 57, clientY: 424 });
    expect(document.querySelector('.drag-ghost')).toHaveStyle({ transform: 'translate3d(57px, 424px, 0) translate(-50%, -50%) rotate(-2deg)' });
    expect(pill().querySelectorAll('.toolbar-editor-cell')[1]).toContainElement(pill().querySelector('.drag-slot')!);
    expect(tool('Place sticky note')).toHaveStyle({ transform: 'translate3d(38px, 0px, 0)' });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 57, clientY: 424 });
    fireEvent.click(lamp);
    expect(ids()).toEqual(['select', 'lamp', 'note', 'undo']);
    expect(live()).toHaveTextContent('Added Reading lamp.');
    expect(document.querySelector('.drag-ghost')).toBeNull();

    mockPillRects();
    fireEvent.pointerDown(tool('Undo'), { pointerId: 2, isPrimary: true, clientX: 148, clientY: 424, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 20, clientY: 424 });
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 20, clientY: 424 });
    expect(ids()).toEqual(['undo', 'select', 'lamp', 'note']);

    mockPillRects();
    const note = tool('Place sticky note');
    fireEvent.pointerDown(note, { pointerId: 3, isPrimary: true, clientX: 148, clientY: 424, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 3, clientX: 148, clientY: 380 });
    expect(pill().querySelector('.drag-slot')).toBeNull();
    fireEvent.pointerUp(window, { pointerId: 3, clientX: 148, clientY: 380 });
    expect(ids()).toEqual(['undo', 'select', 'lamp']);
    expect(live()).toHaveTextContent('Removed Place sticky note.');

    mockPillRects();
    fireEvent.pointerDown(tool('Undo'), { pointerId: 4, isPrimary: true, clientX: 22, clientY: 424, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 22, clientY: 360 });
    fireEvent.pointerCancel(window, { pointerId: 4 });
    expect(ids()).toEqual(['undo', 'select', 'lamp']);
    expect(document.querySelector('.drag-ghost')).toBeNull();
  });

  it('appends from the tray through the expanded end slot and moves a pill tool to the end', async () => {
    await openReader(['select', 'note', 'undo']);
    await editFromContextMenu();
    let trailingCell = mockPillRects();
    expect(trailingCell).toBeEmptyDOMElement();

    const lamp = checkbox('Reading lamp');
    fireEvent.pointerDown(lamp, { pointerId: 1, isPrimary: true, clientX: 47, clientY: 310, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 134, clientY: 424 });
    expect(trailingCell.querySelector('.drag-slot')).toBeInTheDocument();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 150, clientY: 424 });
    expect(trailingCell.querySelector('.drag-slot')).toBeInTheDocument();
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 150, clientY: 424 });
    expect(ids()).toEqual(['select', 'note', 'undo', 'lamp']);
    expect(trailingCell).toBeEmptyDOMElement();
    expect(live()).toHaveTextContent('Added Reading lamp.');

    trailingCell = mockPillRects();
    const select = tool('Select text');
    fireEvent.pointerDown(select, { pointerId: 2, isPrimary: true, clientX: 35, clientY: 424, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 172, clientY: 424 });
    expect(trailingCell).toBeEmptyDOMElement();
    expect(trailingCell.previousElementSibling?.querySelector('.drag-slot')).toBeInTheDocument();
    expect(tool('Reading lamp')).toHaveStyle({ transform: 'translate3d(-38px, 0px, 0)' });
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 172, clientY: 424 });
    expect(ids()).toEqual(['note', 'undo', 'lamp', 'select']);
    expect(pill().querySelector('.drag-slot')).toBeNull();
    expect(select).toHaveFocus();
    expect(live()).toHaveTextContent('Moved Select text to position 4.');
  });

  it('keeps extra tools runnable in overflow and unavailable tools visible', async () => {
    const visible = ['undo', 'redo', 'select', 'area', 'area-ai', 'note', 'color', 'export', 'lamp', 'ruler', 'gloss',
      'fit-width', 'fit-page', 'history-back'];
    await openReader(visible);
    expect(pill()).toHaveAttribute('data-customized', 'true');
    expect(tool('Redo')).toBeDisabled();
    expect(tool('Jump back')).toBeDisabled();
    expect(within(pill()).queryByRole('button', { name: 'More toolbar tools' })).toBeNull();
    await editFromContextMenu();
    fireEvent.click(checkbox('Rotate clockwise'));
    fireEvent.click(checkbox('Jump forward'));
    fireEvent.click(checkbox('Switch open document…'));
    expect(ids()).toHaveLength(MAX_TOOLBAR_VISIBLE + 3);
    expect(within(tray()).getByText('17 / 14')).toBeVisible();
    fireEvent.click(within(tray()).getByRole('button', { name: 'Done' }));

    const overflow = tool('More toolbar tools');
    expect(within(pill()).getAllByRole('button')).toHaveLength(MAX_TOOLBAR_VISIBLE + 1);
    expect(within(pill()).getAllByRole('button').at(-1)).toBe(overflow);
    fireEvent.click(overflow);
    const menu = () => within(screen.getByRole('group', { name: 'More toolbar tools' }));
    expect(menu().getByRole('button', { name: 'Jump forward' })).toBeDisabled();
    fireEvent.click(menu().getByRole('button', { name: 'Rotate clockwise' }));
    await waitFor(async () => expect((await readerStorage.readPreferences())?.rotation).toBe(90));
    fireEvent.click(overflow);
    fireEvent.click(menu().getByRole('button', { name: 'Switch open document…' }));
    expect(await screen.findByRole('dialog', { name: 'Open documents' })).toBeInTheDocument();
    expect(overflow).toHaveAttribute('aria-expanded', 'false');

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(document, { key: 'F', shiftKey: true });
    expect(tool('Draw area annotation')).toBeDisabled();
    expect(tool('Place sticky note')).toBeDisabled();
  });

  it('sanitizes stored and imported layouts and round-trips the edited order through IndexedDB and backup', async () => {
    const db = await getDatabase();
    await db.put('settings', {
      ...settings(['unknown', 'select', 'select', 'divider', 'divider', 'undo']),
      toolbar: { version: TOOLBAR_VERSION, items: ['unknown', null, 'select', 'select', 'divider', 'divider', 'undo'] },
    } as unknown as ReaderPreferences, 'reader');
    expect(sanitizeToolbarPreferences({ version: 2, items: ['select'] })).toBeUndefined();
    expect(resolveToolbarItems({ version: 1, items: ['unknown'] })).toEqual(DEFAULT_TOOLBAR_ITEMS);
    expect((await readerStorage.readPreferences())?.toolbar?.items).toEqual(['select', 'divider', 'divider', 'undo']);
    await openReader();
    await editFromContextMenu();
    expect(ids()).toEqual(['select', 'divider', 'divider', 'undo']);
    fireEvent.click(checkbox('Reading ruler'));
    const items = ['select', 'divider', 'divider', 'undo', 'ruler'];
    await waitFor(async () => expect((await readerStorage.readPreferences())?.toolbar).toEqual({ version: 1, items }));
    const exported = await createWorkspaceBackup();
    expect(exported.data.readerPreferences?.toolbar?.items).toEqual(items);
    const imported = parseWorkspaceBackup(JSON.stringify({
      ...exported, data: { ...exported.data, readerPreferences: settings([...items, 'retired-tool', 'ruler']) },
    }));
    expect(imported.data.readerPreferences?.toolbar?.items).toEqual(items);
    cleanup();
    await readerStorage.writePreferences(DEFAULT_PREFERENCES);
    await restoreWorkspaceBackup(imported);
    expect((await readerStorage.readPreferences())?.toolbar?.items).toEqual(items);
    await openReader();
    await editFromContextMenu();
    expect(ids()).toEqual(items);
  });

  it('restores defaults and lets the toast restore the previous layout', async () => {
    const custom = ['lamp', 'note', 'undo'];
    await openReader(custom);
    await editFromContextMenu();
    fireEvent.click(within(tray()).getByRole('button', { name: 'Restore default' }));
    expect(ids()).toEqual(DEFAULT_TOOLBAR_ITEMS);
    expect(pill()).not.toHaveAttribute('data-customized');
    expect(live()).toHaveTextContent('Default toolbar restored.');
    expect(screen.getByText('Default toolbar restored.', { selector: '.history-toast-status span' })).toBeInTheDocument();

    const toast = () => within(document.querySelector<HTMLElement>('.history-toast-host')!);
    fireEvent.click(toast().getByRole('button', { name: 'Undo' }));
    expect(ids()).toEqual(custom);
    expect(live()).toHaveTextContent('Custom toolbar restored.');
    expect(pill()).toHaveAttribute('data-customized', 'true');
    escapeEditor();

    fireEvent.click(contextMenu().getByRole('button', { name: 'Restore default' }));
    expect(pill().querySelector('.toolbar-history-actions')).toBeInTheDocument();
    expect(pill()).not.toHaveAttribute('data-customized');
    expect(await screen.findByText('Default toolbar restored.', { selector: '.history-toast-status span' })).toBeInTheDocument();
    await waitFor(async () => expect(await readerStorage.readPreferences()).not.toHaveProperty('toolbar'));

    fireEvent.click(toast().getByRole('button', { name: 'Undo' }));
    fireEvent.click((await readingSettings()).getByRole('button', { name: 'Restore default' }));
    expect(document.querySelector('.settings-dialog[open]')).toBeNull();
    expect(pill().querySelector('.toolbar-history-actions')).toBeInTheDocument();
    fireEvent.click(toast().getByRole('button', { name: 'Undo' }));
    expect(pill()).toHaveAttribute('data-customized', 'true');
  });
});
