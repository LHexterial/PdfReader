// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { catalogue, commandsWithoutDocument, get, list, menuCommands, runCommand } from '../src/core/commands/catalogue';
import type { CommandName } from '../src/core/commands/types';
import { register } from '../src/core/commands/registry';
import { CommandError } from '../src/core/phase28Contracts';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { enMessages as en } from '../src/i18n/en';
import { zhCNMessages as zhCN } from '../src/i18n/zh-CN';
import { placeholdersView } from '../src/store/placeholdersView';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { platformShortcut } from '../src/utils/platformKeys';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 20,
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
  PdfViewer: () => <main className="reader-scroll" aria-label="PDF pages" tabIndex={-1} />,
}));

/** Plan §4, plus WP1's two selection steps. */
const planned = [
  'sentence_at', 'paragraph_at', 'span_for_quote', 'resolve_location', 'drop_placeholder', 'lift_placeholder',
  'go_to_placeholder', 'clear_placeholders', 'get_color_meanings', 'plan_annotation_pass', 'start_second_pass',
  'recent_lookups', 'format_quote', 'page_preview', 'open_lookup_history', 'edit_meanings',
  'grow_selection', 'shrink_selection',
];
const paletteLabels = {
  resolve_location: 'Go to page, section or figure…',
  drop_placeholder: 'Drop placeholder here',
  go_to_placeholder: 'Go to placeholder {n}',
  clear_placeholders: 'Clear placeholders',
  start_second_pass: 'Second pass through my highlights',
  open_lookup_history: 'Lookup history',
  edit_meanings: 'Edit highlight colour meanings',
};
const ctx = { documentId: 'doc', locale: 'en' };

describe('registry', () => {
  it('registers a descriptor for every planned command, once', () => {
    expect(list().map(({ name }) => name).sort()).toEqual([...planned].sort());
    expect(new Set(catalogue.map(({ name }) => name)).size).toBe(catalogue.length);
    for (const descriptor of catalogue) {
      expect(descriptor.name).toMatch(/^[a-z]+(?:_[a-z]+)+$/);
      expect(get(descriptor.name)).toBe(descriptor);
      expect(en).toHaveProperty([descriptor.labelKey]);
      expect(zhCN).toHaveProperty([descriptor.labelKey]);
      expect(['read', 'navigate', 'session', 'write']).toContain(descriptor.effect);
    }
    expect(() => register(catalogue[0])).toThrow(/already registered/);
    expect(get('missing')).toBeUndefined();
  });

  it('lists the palette commands with their copy, shortcuts and icons', () => {
    const palette = Object.fromEntries(catalogue.filter(({ palette }) => palette).map((d) => [d.name, en[d.labelKey as keyof typeof en]]));
    expect(palette).toEqual(paletteLabels);
    expect(get('start_second_pass')).toMatchObject({ shortcut: 'Shift + H', icon: 'SecondPass' });
    expect(get('drop_placeholder')).toMatchObject({ shortcut: 'M', icon: 'Placeholder' });
    expect(get('go_to_placeholder')?.shortcut).toBe("'");
    expect([...commandsWithoutDocument].every((name) => get(name))).toBe(true);
    const icons = new Set(catalogue.flatMap(({ icon }) => icon ?? []));
    expect([...icons].sort()).toEqual(['ColorMeanings', 'DragQuote', 'Hash', 'History', 'Placeholder', 'SecondPass']);
  });

  it('loads each stub lazily; a stub throws CommandError and runCommand swallows it quietly', async () => {
    const errors = vi.spyOn(console, 'error');
    const warnings = vi.spyOn(console, 'warn');
    for (const descriptor of catalogue) {
      const command = await descriptor.load();
      expect(command.run).toBeTypeOf('function');
      if (!menuCommands.has(descriptor.name as CommandName) && !['sentence_at', 'paragraph_at', 'span_for_quote', 'grow_selection', 'shrink_selection', 'resolve_location', 'page_preview', 'format_quote', 'edit_meanings', 'get_color_meanings', 'recent_lookups', 'open_lookup_history'].includes(descriptor.name)) {
        await expect(command.run(undefined, ctx)).rejects.toEqual(new CommandError('invalid', 'not implemented'));
      }
      if (!['get_color_meanings', 'recent_lookups'].includes(descriptor.name)) await expect(runCommand(descriptor.name, undefined, ctx)).resolves.toBeUndefined();
    }
    await expect(runCommand('missing', undefined, ctx)).rejects.toThrow(/Unknown command/);
    expect(errors).not.toHaveBeenCalled();
    expect(warnings).not.toHaveBeenCalled();
  });

  it('keeps command code away from translation and AI modules (R11)', () => {
    const folder = join(process.cwd(), 'src/core/commands');
    for (const file of readdirSync(folder)) {
      const source = readFileSync(join(folder, file), 'utf8');
      const imports = [...source.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map(([, path]) => path);
      for (const path of imports) expect(path, `${file} imports ${path}`).not.toMatch(/translation|\bai\b|aiClient|llm/i);
    }
  });
});

describe('palette rows', () => {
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

  async function openPalette() {
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const palette = await screen.findByRole('dialog', { name: 'Command palette' });
    return { palette, input: within(palette).getByRole('combobox') };
  }
  function option(palette: HTMLElement, text: RegExp) {
    return within(palette).getAllByRole('option').find((row) => text.test(row.textContent ?? ''));
  }
  async function closePalette(palette: HTMLElement) {
    fireEvent(palette, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull());
  }

  it('lists every palette command; on the desk only the document-free ones can run', async () => {
    render(<App />);
    await screen.findByLabelText('Select a PDF');
    const { palette, input } = await openPalette();
    for (const [label, enabled] of [
      [/^Second pass through my highlights/, false], [/^Drop placeholder here/, false], [/^Clear placeholders/, false],
      [/^Next placeholder/, false], [/^Go to page, section or figure/, false], [/^Lookup history/, true],
      [/^Edit highlight colour meanings/, true],
    ] as const) {
      fireEvent.change(input, { target: { value: label.source.slice(1, 12) } });
      const row = option(palette, label);
      expect(row, String(label)).toBeDefined();
      if (enabled) expect(row).not.toHaveAttribute('aria-disabled');
      else expect(row).toHaveAttribute('aria-disabled', 'true');
      if (!enabled) expect(row).toHaveTextContent('open a document first');
    }
    fireEvent.change(input, { target: { value: 'second pass' } });
    expect(option(palette, /^Second pass/)!.querySelector('kbd')?.textContent).toBe(platformShortcut('Shift + H'));
    await closePalette(palette);
  });

  it('greys the placeholder rows until one exists, then lists one row per placeholder', async () => {
    render(<App />);
    const bytes = new Uint8Array([9]);
    const file = new File([bytes], 'Rows.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
    fireEvent.change(await screen.findByLabelText('Select a PDF'), { target: { files: [file] } });
    await screen.findByRole('main', { name: 'PDF pages' });

    let { palette, input } = await openPalette();
    fireEvent.change(input, { target: { value: 'placeholder' } });
    for (const label of [/^Next placeholder/, /^Clear placeholders/]) {
      const row = option(palette, label)!;
      expect(row).toHaveAttribute('aria-disabled', 'true');
      expect(row).toHaveTextContent('No placeholders. Press M to keep your place.');
    }
    expect(option(palette, /^Drop placeholder here/)).not.toHaveAttribute('aria-disabled');
    await closePalette(palette);

    const documentId = (await readerStorage.listDocuments())[0].id;
    act(() => {
      placeholdersView.drop(documentId, 4, 0.5, 20);
      placeholdersView.drop(documentId, 12, 0.5, 20);
    });
    ({ palette, input } = await openPalette());
    fireEvent.change(input, { target: { value: 'placeholder' } });
    expect(option(palette, /^Go to placeholder 1/)).toHaveTextContent('Page 4');
    expect(option(palette, /^Go to placeholder 2/)).toHaveTextContent('Page 12');
    expect(option(palette, /^Next placeholder/)).toBeUndefined();
    expect(option(palette, /^Clear placeholders/)).not.toHaveAttribute('aria-disabled');

    // Following a slot closes the palette.
    const errors = vi.spyOn(console, 'error');
    fireEvent.click(option(palette, /^Go to placeholder 2/)!);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('status', { name: /error/i })).toBeNull();
    expect(errors).not.toHaveBeenCalled();
    act(() => { placeholdersView.clear(documentId); });
  });
});

describe('menu seams', () => {
  beforeEach(async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
    localStorage.clear();
    const db = await getDatabase();
    await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  });

  afterEach(() => {
    (menuCommands as Set<CommandName>).delete('start_second_pass');
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function openMore() {
    render(<App />);
    const bytes = new Uint8Array([11]);
    const file = new File([bytes], 'Menu.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
    fireEvent.change(await screen.findByLabelText('Select a PDF'), { target: { files: [file] } });
    await screen.findByRole('main', { name: 'PDF pages' });
    fireEvent.click(screen.getAllByRole('button', { name: 'More' })[0]);
    return document.querySelector<HTMLElement>('[data-presence="open"] > .more-menu-panel')!;
  }

  it('shows the live Placeholders submenu and hides the Second pass stub', async () => {
    const panel = await openMore();
    await act(async () => { await import('../src/components/layout/CommandMenuRows'); });
    expect(await within(panel).findByRole('button', { name: 'Placeholders' })).toBeEnabled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Reading aids' }));
    const aids = screen.getByRole('group', { name: 'Reading aids' });
    expect(within(aids).queryByRole('switch', { name: 'Second pass' })).toBeNull();
    expect(within(aids).queryByRole('button', { name: 'Second pass' })).toBeNull();
  });

  it('adds the Placeholders submenu and the Second pass row once their commands land', async () => {
    for (const name of ['drop_placeholder', 'go_to_placeholder', 'lift_placeholder', 'clear_placeholders', 'start_second_pass'] as const) {
      (menuCommands as Set<CommandName>).add(name);
    }
    const panel = await openMore();
    const trigger = await within(panel).findByRole('button', { name: 'Placeholders' });
    expect(trigger.querySelector('svg')).not.toBeNull();
    fireEvent.click(trigger);
    const submenu = screen.getByRole('group', { name: 'Placeholders' });
    const drop = await within(submenu).findByRole('button', { name: 'Drop placeholder' });
    expect(drop).toBeEnabled();
    expect(drop).toHaveAttribute('aria-keyshortcuts', 'M');
    for (const name of ['Next placeholder', 'Lift placeholder', 'Clear placeholders']) {
      const row = within(submenu).getByRole('button', { name });
      expect(row).toBeDisabled();
      expect(row).toHaveAttribute('data-tip-detail', 'No placeholders. Press M to keep your place.');
    }

    fireEvent.click(within(panel).getByRole('button', { name: 'Reading aids' }));
    const aids = screen.getByRole('group', { name: 'Reading aids' });
    const pass = await within(aids).findByRole('switch', { name: 'Second pass', checked: false });
    expect(pass).toHaveAccessibleDescription(en['aids.preview.secondPass']);
    expect(pass).toHaveAttribute('aria-keyshortcuts', 'Shift+H');
    const errors = vi.spyOn(console, 'error');
    fireEvent.click(pass);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(document.querySelector('[data-presence="open"] > .more-menu-panel')).toBeNull();
    expect(errors).not.toHaveBeenCalled();
  });
});


describe('stubs', () => {
  it('renders no label without a selection and keeps the popover styles in separate sheets (R30)', async () => {
    const { SelectionUnitLabel } = await import('../src/components/translation/SelectionUnitLabel');
    const { ColorHintLine } = await import('../src/components/translation/ColorHintLine');
    const { LookupTimesLine } = await import('../src/components/translation/LookupTimesLine');
    const { PlaceholderSlips } = await import('../src/components/viewer/PlaceholderSlips');
    const { PassChip } = await import('../src/components/viewer/pass/PassChip');
    const { container } = render(<>
      <SelectionUnitLabel selection={{} as never} />
      <ColorHintLine hint={false} />
      <LookupTimesLine query="term" />
      <PlaceholderSlips documentId="doc" pageNumber={1} side="right" />
      <PassChip documentId="doc" paneId="pane" />
    </>);
    expect(container).toBeEmptyDOMElement();
    for (const [component, sheet] of [
      ['translation/SelectionUnitLabel.tsx', 'selectionUnitLabel.css'], ['translation/ColorHintLine.tsx', 'colorHintLine.css'],
      ['translation/LookupTimesLine.tsx', 'lookupTimesLine.css'], ['viewer/PlaceholderSlips.tsx', 'placeholders.css'],
    ]) {
      const folder = join(process.cwd(), 'src/components', component.split('/')[0]);
      expect(readFileSync(join(folder, component.split('/')[1]), 'utf8')).toContain(`import './${sheet}';`);
      if (sheet === 'placeholders.css') {
        expect(readFileSync(join(folder, sheet), 'utf8')).toContain('.placeholder-slip');
        continue;
      }
      if (sheet === 'lookupTimesLine.css') {
        expect(readFileSync(join(folder, sheet), 'utf8')).toContain('.popover-times');
        continue;
      }
      if (sheet === 'selectionUnitLabel.css' || sheet === 'colorHintLine.css') {
        expect(readFileSync(join(folder, sheet), 'utf8')).toContain(sheet === 'colorHintLine.css' ? '.color-legend' : '.selection-unit');
        continue;
      }
      expect(readFileSync(join(folder, sheet), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim()).toBe('');
    }
    cleanup();
  });
});
