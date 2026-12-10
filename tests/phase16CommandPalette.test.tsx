// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { readRecentCommands } from '../src/components/layout/CommandPalette';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { fuzzyMatch, pinyinInitial } from '../src/utils/fuzzyMatch';
import { platformShortcut } from '../src/utils/platformKeys';
import { getReaderShortcut } from '../src/utils/shortcuts';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getOutline: async () => [{ title: '目录面板', dest: [1], items: [] }],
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
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const nextFrame = () => act(async () => { await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))); });

describe('fuzzy matching', () => {
  it('ranks a prefix above a word start above a mid-word substring', () => {
    const prefix = fuzzyMatch('Reading lamp', 'read')!;
    const word = fuzzyMatch('Toggle reading lamp', 'read')!;
    const inside = fuzzyMatch('Spreadsheet', 'read')!;
    expect(prefix.score).toBeGreaterThan(word.score);
    expect(word.score).toBeGreaterThan(inside.score);
    expect(prefix.indices).toEqual([0, 1, 2, 3]);
  });

  it('matches Latin word initials and Chinese pinyin initials in order', () => {
    expect(fuzzyMatch('Split vertically', 'sv')?.indices).toEqual([0, 6]);
    expect(pinyinInitial('阅')).toBe('y');
    expect(fuzzyMatch('阅读灯', 'ydd')?.indices).toEqual([0, 1, 2]);
    expect(fuzzyMatch('阅读灯', 'dy')).toBeUndefined();
    expect(fuzzyMatch('Fit width', 'xyz')).toBeUndefined();
  });

  it('classifies the start and tail of each supported pinyin initial in ICU order', () => {
    const collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin');
    const samples = [
      '吖奥', '丷簿', '嚓错', '咑堕', '妸贰', '发馥', '旮过', '哈或', '丌郡', '咔阔', '垃略', '呣暮',
      '拏糯', '喔沤', '妑瀑', '七群', '呥弱', '仨锁', '他拓', '屲雾', '夕训', '丫运', '帀做',
    ].flatMap((pair, index) => [...pair].map((char) => [char, 'abcdefghjklmnopqrstwxyz'[index]] as const));
    expect(samples.map(([char]) => char).toSorted(collator.compare)).toEqual(samples.map(([char]) => char));
    for (const [char, initial] of samples) expect(pinyinInitial(char), char).toBe(initial);
  });

  it('keeps late l readings separate from the full m range', () => {
    for (const char of '拉栏令论录路绿略') expect(pinyinInitial(char), char).toBe('l');
    for (const char of '妈麻马木目') expect(pinyinInitial(char), char).toBe('m');
  });

  it('prints platform-true shortcuts', () => {
    expect(platformShortcut('Ctrl / ⌘ + K')).toBe('Ctrl + K');
  });
});

describe('Phase 16 command palette', () => {
  it('opens with Ctrl+K even from a text field, and closes back to where focus was', async () => {
    render(<App />);
    const search = await screen.findByRole('searchbox', { name: 'Search recent documents' });
    search.focus();
    expect(getReaderShortcut(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))).toEqual({ command: 'command-palette' });
    fireEvent.keyDown(search, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    const input = within(palette).getByRole('combobox', { name: 'Command palette' });
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-activedescendant');
    // Actions that need an open PDF stay listed but can't run from the desk.
    fireEvent.change(input, { target: { value: 'fit wid' } });
    const fit = within(palette).getAllByRole('option')[0];
    expect(fit).toHaveTextContent(/^Fit width/);
    expect(fit).toHaveAttribute('aria-disabled', 'true');

    fireEvent.keyDown(input, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull());
    await nextFrame();
    expect(search).toHaveFocus();
  });

  it('runs the active option, remembers it and lists it first next time', async () => {
    render(<App />);
    await screen.findByRole('searchbox', { name: 'Search recent documents' });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    let palette = await screen.findByRole('dialog', { name: 'Command palette' });
    let input = within(palette).getByRole('combobox');
    fireEvent.change(input, { target: { value: 'keyb' } });
    const option = within(palette).getAllByRole('option')[0];
    expect(option).toHaveTextContent('Keyboard shortcuts');
    expect(option).toHaveAttribute('aria-selected', 'true');
    expect(Array.from(option.querySelectorAll('mark'), (mark) => mark.textContent).join('')).toBe('Keyb');
    fireEvent.keyDown(input, { key: 'Enter' });
    await nextFrame();
    const shortcuts = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    await nextFrame();
    const activeTab = within(shortcuts).getByRole('tab', { name: 'Shortcuts', selected: true });
    expect(activeTab).toHaveAttribute('id', 'settings-nav-shortcuts');
    expect(activeTab).toHaveFocus();
    expect(readRecentCommands()).toEqual(['action:shortcuts']);
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    palette = await screen.findByRole('dialog', { name: 'Command palette' });
    input = within(palette).getByRole('combobox');
    const actions = within(palette).getByRole('group', { name: 'Actions' });
    const first = within(actions).getAllByRole('option')[0];
    expect(first).toHaveTextContent(/Keyboard shortcuts/);
    expect(within(first).getByText('Recent')).toBeVisible();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(within(actions).getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent(palette, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull());
  });

  it('returns to the palette start when its own command is selected', async () => {
    render(<App />);
    await screen.findByRole('searchbox', { name: 'Search recent documents' });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    const input = within(palette).getByRole('combobox');
    fireEvent.change(input, { target: { value: 'command palette' } });
    fireEvent.click(within(palette).getByRole('option', { name: /Command palette/ }));
    expect(palette).toBeVisible();
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it.each(['click', 'Enter'])('opens the native file picker synchronously on %s', async (gesture) => {
    render(<App />);
    await screen.findByRole('searchbox', { name: 'Search recent documents' });
    const picker = screen.getByLabelText('Select a PDF');
    const click = vi.spyOn(picker, 'click').mockImplementation(() => {});
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    const input = within(palette).getByRole('combobox');
    const open = within(palette).getByRole('option', { name: /^Open local PDF/ });
    if (gesture === 'click') fireEvent.click(open);
    else fireEvent.keyDown(input, { key: 'Enter' });
    expect(click).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull();
  });

  it('finds Chinese actions, settings and outline entries by pinyin initials', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'zh-CN' });
    render(<App />);
    const picker = await screen.findByLabelText('选择 PDF 文件');
    const file = new File(['%PDF'], '示例.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([0x25]).buffer });
    fireEvent.change(picker, { target: { files: [file] } });
    await screen.findByRole('main', { name: 'PDF pages' });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: '命令面板' });
    const input = within(palette).getByRole('combobox');
    for (const [query, label, highlighted] of [
      ['ydd', /阅读灯/, '阅读灯'], ['lwyd', /论文阅读/, '论文阅读'],
      ['mlmb', /目录面板/, '目录面板'], ['ml', /目录面板/, '目录'],
    ] as const) {
      fireEvent.change(input, { target: { value: query } });
      const option = within(palette).getByRole('option', { name: label });
      expect(Array.from(option.querySelectorAll('mark'), (mark) => mark.textContent).join('')).toBe(highlighted);
    }
  });
});
