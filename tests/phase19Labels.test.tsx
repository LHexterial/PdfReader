// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { enMessages } from '../src/i18n/en';
import { zhCNMessages } from '../src/i18n/zh-CN';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { preloadReaderWorkspace, settleReaderStorage } from './readerTestIsolation';
import { menuAction, runMenuAction } from './shellHelpers';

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
  PdfViewer: () => <main aria-label="PDF pages" tabIndex={-1} />,
}));

beforeEach(async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  localStorage.clear();
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('bookmarks')]);
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en', trimMargins: false,
    leftSidebarOpen: true, rightInspectorOpen: false });
  await preloadReaderWorkspace();
});

afterEach(async () => {
  cleanup();
  await settleReaderStorage();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openReader() {
  render(<App />);
  const file = new File(['%PDF'], 'Phase 19.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
  fireEvent.change(await screen.findByLabelText('Select a PDF'), { target: { files: [file] } });
  await screen.findByRole('main', { name: 'PDF pages' });
}

const toggleLabels = [
  ['Navigation panel', true], ['Inspector', false], ['Page bookmark', false], ['Focus mode', false],
  ['Trim margins', false], ['Two-page view', false], ['Reading lamp', false], ['Reading ruler', false],
  ['Inline word gloss', false], ['Auto-scroll', false],
] as const;

async function openPalette() {
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
  return within(await screen.findByRole('dialog', { name: 'Command palette' }));
}

function paletteOption(palette: Awaited<ReturnType<typeof openPalette>>, label: string, on: boolean) {
  fireEvent.change(palette.getByRole('combobox'), { target: { value: label } });
  const option = palette.getByRole('option', { name: new RegExp(`^${label}`) });
  expect(option.querySelector('.palette-label')).toHaveTextContent(label);
  expect(option.querySelector('.palette-state')).toHaveTextContent(on ? 'On' : 'Off');
  return option;
}

it('keeps More-menu switch labels stable as their state changes, while top-bar buttons describe the action', async () => {
  await openReader();
  for (const [label, on] of toggleLabels) {
    const row = menuAction(label);
    expect(row).toHaveAttribute('aria-pressed', String(on));
    expect(row.querySelector('.menu-switch')?.hasAttribute('data-on')).toBe(on);
  }

  const topBar = within(screen.getByRole('banner'));
  for (const [before, after, action, on] of [
    ['Hide navigation', 'Show navigation', 'Navigation panel', false],
    ['Show inspector', 'Hide inspector', 'Inspector', true],
    ['Bookmark this page', 'Remove page bookmark', 'Page bookmark', true],
  ] as const) {
    expect(topBar.getByRole('button', { name: before })).toBeInTheDocument();
    runMenuAction(action);
    expect(await topBar.findByRole('button', { name: after })).toHaveAttribute('aria-pressed', String(on));
    expect(menuAction(action)).toHaveAttribute('aria-pressed', String(on));
  }
});

it('shows the noun labels with palette state and can turn Focus mode on and off', async () => {
  await openReader();
  const palette = await openPalette();
  for (const [label, on] of toggleLabels) paletteOption(palette, label, on);
  fireEvent.click(paletteOption(palette, 'Focus mode', false));
  await waitFor(() => expect(document.querySelector('.app-shell')).toHaveAttribute('data-focus-mode', 'true'));
  fireEvent.click(paletteOption(await openPalette(), 'Focus mode', true));
  await waitFor(() => expect(document.querySelector('.app-shell')).not.toHaveAttribute('data-focus-mode'));
});

it('uses the same noun labels for toolbar catalog checkboxes', async () => {
  await openReader();
  runMenuAction('Customize toolbar…');
  const tray = within(await screen.findByRole('region', { name: 'Customize toolbar' }));
  for (const [label] of toggleLabels) {
    expect(tray.getByRole('checkbox', { name: label })).toHaveAttribute('aria-checked', String(label === 'Inline word gloss'));
  }
  fireEvent.click(tray.getByRole('checkbox', { name: 'Navigation panel' }));
  expect(tray.getByRole('checkbox', { name: 'Navigation panel' })).toBeChecked();
});

it('keeps the English and Chinese dictionaries aligned and the new switch translations exact', () => {
  expect(Object.keys(zhCNMessages).sort()).toEqual(Object.keys(enMessages).sort());
  expect(Object.values(zhCNMessages).some((value) => value.endsWith('。'))).toBe(false);
  for (const [key, en, zh] of [
    ['shell.navPanel', 'Navigation panel', '左侧导航'],
    ['shell.inspectorPanel', 'Inspector', '右侧面板'],
    ['shell.focusMode', 'Focus mode', '专注模式'],
    ['shell.pageBookmark', 'Page bookmark', '当前页书签'],
  ] as const) {
    expect(enMessages[key]).toBe(en);
    expect(zhCNMessages[key]).toBe(zh);
  }
});

it.each(['en', 'zh-CN'] as const)('shows pinyin help only in Chinese when using %s', async (locale) => {
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale });
  render(<App />);
  const title = (locale === 'en' ? enMessages : zhCNMessages)['palette.title'];
  const trigger = await within(screen.getByRole('search')).findByRole('button', { name: title });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: title });
  const hint = dialog.querySelector('.palette-pinyin');
  if (locale === 'en') expect(hint).toBeNull();
  else expect(hint).toHaveTextContent(zhCNMessages['palette.pinyinHint']);
});

it.each([['Linux', 'Ctrl'], ['MacIntel', '⌘']])('labels the welcome palette chip and formats both %s shortcuts', async (platform, modifier) => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  render(<App />);
  const composer = within(screen.getByRole('search'));
  expect(composer.getByRole('searchbox')).toHaveAttribute('placeholder', expect.stringContaining(`${modifier} + O`));
  const palette = composer.getByRole('button', { name: 'Command palette' });
  expect(palette).toHaveTextContent(`${modifier} + K`);
  expect(palette).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
  fireEvent.click(palette);
  expect(await screen.findByRole('dialog', { name: 'Command palette' })).toBeVisible();
});
