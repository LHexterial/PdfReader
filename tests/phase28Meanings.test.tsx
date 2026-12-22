// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AnnotationPopover } from '../src/components/annotations/AnnotationPopover';
import { AnnotationsPanel } from '../src/components/annotations/AnnotationsPanel';
import { ColorDot } from '../src/components/annotations/ColorDot';
import ColorMeaningsEditor from '../src/components/annotations/ColorMeaningsEditor';
import { SettingsHost } from '../src/components/layout/SettingsHost';
import { ColorHintLine } from '../src/components/translation/ColorHintLine';
import { runCommand } from '../src/core/commands/catalogue';
import type { ColorMeanings } from '../src/core/phase28Contracts';
import { announceColorMeanings, colorMeaningsStorage } from '../src/core/storage/colorMeanings';
import { annotationStorage } from '../src/core/storage/db';
import * as clipboard from '../src/utils/clipboard';
import { registerPlaceholderPane } from '../src/store/placeholderPanes';
import { saveColorMeanings } from '../src/store/meaningsView';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions, useAnnotationStore } from '../src/store/useAnnotationStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import { TranslationProvider } from '../src/store/useTranslationStore';
import type { AnnotationRecord, QuoteFormat, ReaderPreferences } from '../src/types';

let sequence = 0;
function document_() {
  return {
    instance: ++sequence, rawBytes: new Uint8Array(), pages: [], outline: [],
    pdfDoc: { getPageLabels: vi.fn(async () => ['i', 'ii']), getMetadata: vi.fn(async () => ({ info: { Author: 'Ada Lovelace', Title: 'Notes' } })) },
    docMeta: { id: `meaning${sequence}`, name: 'Paper.pdf', size: 1, numPages: 2, lastPage: 1, lastOpenedAt: 1 },
  } as unknown as OpenDocument;
}
const note = (documentId: string, patch: Partial<AnnotationRecord> = {}): AnnotationRecord => ({
  id: 'n1', documentId, pageNumber: 2, kind: 'highlight', color: 'amber', quote: 'A line that the type-\nsetter broke.',
  comment: '', rects: [{ x: .1, y: .2, width: .3, height: .02 }], createdAt: 1, updatedAt: 1, ...patch,
});

function Shell({ opened, locale = 'en', quoteFormat = 'plain', children }: {
  opened?: OpenDocument; locale?: ReaderPreferences['locale']; quoteFormat?: QuoteFormat; children: ReactNode;
}) {
  const preferences = { ...DEFAULT_PREFERENCES, locale,
    ambience: { ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, quoteFormat } } };
  const state = { ...initialState(preferences), opened };
  const store = { state, getReaderState: () => state, goToPage: vi.fn(), updateOpenedDocMeta: vi.fn(), setPreferences: vi.fn() };
  return <ReaderContext.Provider value={store as unknown as ReaderStoreValue}>
    <AnnotationProvider><div className="app-shell">{children}</div></AnnotationProvider>
  </ReaderContext.Provider>;
}

const field = (color: string) => screen.getByRole<HTMLInputElement>('textbox', { name: `Meaning of ${color}` });
const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });
const stored = async () => (await colorMeaningsStorage.read())?.meanings;
const names = (meanings: ColorMeanings) => act(() => saveColorMeanings(meanings));

beforeEach(async () => { await names({}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('editor', () => {
  it('saves a name as it is typed, trimmed, and removes it when the field is cleared', async () => {
    render(<Shell><ColorMeaningsEditor settings /></Shell>);
    fireEvent.focus(field('Amber'));
    type(field('Amber'), ' Claim ');
    await waitFor(async () => expect(await stored()).toEqual({ amber: 'Claim' }));
    expect(field('Amber').value).toBe(' Claim ');
    fireEvent.blur(field('Amber'));
    expect(field('Amber').value).toBe('Claim');
    type(field('Amber'), '');
    await waitFor(async () => expect(await stored()).toEqual({}));
  });

  it('refuses a repeated name with a hint and keeps the one from before the edit', async () => {
    await names({ amber: 'Claim', mint: 'Method' });
    render(<Shell><ColorMeaningsEditor settings /></Shell>);
    fireEvent.focus(field('Mint'));
    type(field('Mint'), 'Clai');
    type(field('Mint'), 'cLAIM');
    expect(screen.getByRole('status')).toHaveTextContent('Already used for Amber');
    expect(field('Mint')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Mint')).toHaveAccessibleDescription('Already used for Amber');
    await waitFor(async () => expect(await stored()).toEqual({ amber: 'Claim', mint: 'Method' }));
  });

  it('refuses a name over 24 characters and saves one of exactly 24', async () => {
    render(<Shell><ColorMeaningsEditor settings /></Shell>);
    fireEvent.focus(field('Sky'));
    type(field('Sky'), '長'.repeat(25));
    expect(screen.getByRole('status')).toHaveTextContent('Up to 24 characters');
    expect(await stored()).toEqual({});
    type(field('Sky'), '長'.repeat(24));
    expect(screen.queryByRole('status')).toBeNull();
    await waitFor(async () => expect(await stored()).toEqual({ sky: '長'.repeat(24) }));
  });

  it('waits for an input method to finish', async () => {
    const save = vi.spyOn(colorMeaningsStorage, 'write');
    render(<Shell locale="zh-CN"><ColorMeaningsEditor settings /></Shell>);
    const input = screen.getAllByRole<HTMLInputElement>('textbox')[0];
    fireEvent.compositionStart(input);
    const typing = createEvent.input(input, { target: { value: 'guan' }, isComposing: true });
    fireEvent(input, typing);
    expect(save).not.toHaveBeenCalled();
    expect(input.value).toBe('guan');
    fireEvent.input(input, { target: { value: '观点' }, isComposing: true });
    fireEvent.compositionEnd(input);
    await waitFor(async () => expect(await stored()).toEqual({ amber: '观点' }));
  });

  it('suggests five names only while there are none, and fills them only on a click', async () => {
    const { container } = render(<Shell><ColorMeaningsEditor settings /></Shell>);
    expect(container.querySelector('[data-ornament="spot-color-meanings"]')).not.toBeNull();
    expect(await stored()).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: /^Use Claim/ }));
    await waitFor(async () => expect(await stored()).toEqual(
      { amber: 'Claim', mint: 'Method', sky: 'Result', rose: 'Question', violet: 'Term' }));
    expect(screen.queryByRole('button', { name: /^Use Claim/ })).toBeNull();
    expect(container.querySelector('.ornament')).toBeNull();
    expect(field('Amber')).toHaveFocus();
  });

  it('shows what is stored when saving fails', async () => {
    await names({ amber: 'Claim' });
    render(<Shell><ColorMeaningsEditor settings /></Shell>);
    vi.spyOn(colorMeaningsStorage, 'write').mockRejectedValue(new Error('full'));
    fireEvent.focus(field('Amber'));
    type(field('Amber'), 'Thesis');
    fireEvent.blur(field('Amber'));
    await waitFor(() => expect(field('Amber').value).toBe('Claim'));
  });
});

describe('surfaces', () => {
  it('names a dot and shows its key, and leaves an unnamed dot as it was', async () => {
    await names({ amber: 'Claim' });
    render(<Shell><ColorDot color="amber" /><ColorDot color="mint" /></Shell>);
    const amber = screen.getByRole('button', { name: 'Amber · Claim' });
    expect(amber).toHaveAttribute('data-tip', 'Amber · Claim');
    expect(amber).toHaveAttribute('data-tip-keys', '1');
    const mint = screen.getByRole('button', { name: 'Mint' });
    expect(mint).not.toHaveAttribute('data-tip-keys');
    // Names from sync or a restore arrive without a reload.
    act(() => announceColorMeanings({ meanings: { mint: 'Method' }, updatedAt: 2 }));
    expect(mint).toHaveAccessibleName('Mint · Method');
    expect(amber).toHaveAccessibleName('Amber');
  });

  it('turns the one-time hint into the reader’s own legend', async () => {
    const { container, rerender } = render(<Shell><ColorHintLine hint={false} /></Shell>);
    expect(container.querySelector('.selection-hint')).toBeNull();
    rerender(<Shell><ColorHintLine hint /></Shell>);
    expect(screen.getByRole('note')).toHaveTextContent('1–5');
    await names({ amber: 'Claim', sky: 'Result' });
    rerender(<Shell><ColorHintLine hint={false} /></Shell>);
    expect(screen.getByRole('note')).toHaveTextContent(/^1 Claim3 Result$/);
  });

  it('answers get_color_meanings, and edit_meanings opens the field in Settings', async () => {
    const ctx = { documentId: undefined, locale: 'en' as const };
    expect(await runCommand('get_color_meanings', undefined, ctx)).toEqual({});
    await names({ amber: 'Claim' });
    expect(await runCommand('get_color_meanings', undefined, ctx)).toEqual({ amber: 'Claim' });
    const onCategory = vi.fn();
    render(<Shell><TranslationProvider><SettingsHost category={null} onCategory={onCategory} /></TranslationProvider></Shell>);
    await act(() => runCommand('edit_meanings', undefined, ctx));
    expect(onCategory).toHaveBeenCalledWith('papers');
    render(<Shell><ColorMeaningsEditor settings /></Shell>);
    await waitFor(() => expect(field('Amber')).toHaveFocus());
    cleanup();
    render(<Shell><ColorMeaningsEditor settings /></Shell>);
    await new Promise((done) => requestAnimationFrame(done));
    expect(field('Amber')).not.toHaveFocus();
  });
});

describe('Notes', () => {
  async function open(meanings: ColorMeanings) {
    await names(meanings);
    const opened = document_();
    const id = opened.docMeta.id;
    await annotationStorage.save(note(id));
    await annotationStorage.save(note(id, { id: 'n2', color: 'rose', quote: 'Another.', createdAt: 2 }));
    function Load() {
      const actions = useAnnotationActions();
      return <button onClick={() => void actions.openDocument(id)}>load</button>;
    }
    const view = render(<Shell opened={opened}><Load /><AnnotationsPanel opened={opened} /></Shell>);
    fireEvent.click(screen.getByText('load'));
    await waitFor(() => expect(view.container.querySelectorAll('.note-card')).toHaveLength(2));
    return view;
  }

  it('looks as before without meanings', async () => {
    const { container } = await open({});
    expect(container.querySelector('.meaning-tag')).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>('.note-filter-menu .popover-trigger')!);
    expect(document.querySelectorAll('.note-colors .annotation-color-button')).toHaveLength(5);
    expect(screen.queryByText('Edit meanings…')).toBeNull();
    expect(screen.queryByText('Group by meaning')).toBeNull();
  });

  it('tags rows, filters by name, finds by name and offers the editor in place', async () => {
    const { container } = await open({ amber: 'Claim' });
    expect([...container.querySelectorAll('.meaning-tag')].map(({ textContent }) => textContent)).toEqual(['Claim']);
    fireEvent.click(container.querySelector<HTMLElement>('.note-filter-menu .popover-trigger')!);
    const colors = document.querySelectorAll<HTMLElement>('.note-color-row');
    expect([...colors].map(({ textContent }) => textContent)).toEqual(['Claim', 'Mint', 'Sky', 'Rose', 'Violet']);
    fireEvent.click(colors[0]);
    expect(container.querySelectorAll('.note-card')).toHaveLength(1);
    fireEvent.click(screen.getByText('Edit meanings…'));
    // The panel stays open while the row that had the focus goes away.
    const panel = document.querySelector<HTMLElement>('.note-filter-menu-panel')!;
    const first = await within(panel).findByRole('textbox', { name: 'Meaning of Amber' });
    await waitFor(() => expect(first).toHaveFocus());
  });
});

describe('annotation popover', () => {
  async function open(quoteFormat: QuoteFormat = 'plain', patch: Partial<AnnotationRecord> = {}) {
    const opened = document_();
    const id = opened.docMeta.id;
    await annotationStorage.save(note(id, patch));
    function Load() {
      const actions = useAnnotationActions();
      const { annotations } = useAnnotationStore();
      return <><button onClick={() => void actions.openDocument(id)}>load</button>
        {annotations[0] && <button onClick={() => actions.openPopover('n1', 2, new DOMRect(10, 10, 50, 10))}>open</button>}</>;
    }
    render(<Shell opened={opened} quoteFormat={quoteFormat}><Load /><AnnotationPopover documentId={id} layout="a" focusMode={false} /></Shell>);
    fireEvent.click(screen.getByText('load'));
    fireEvent.click(await screen.findByText('open'));
    // The reader registers its pane when it mounts; there is none here.
    release = registerPlaceholderPane(() => ({
      documentId: id, count: 2, name: 'Paper.pdf', read: () => undefined, height: () => 1, jump() {}, back() {},
      source: { doc: opened.pdfDoc, docInstance: 1, rotation: 0, suppressMarkupAnnotations: false },
    }));
  }
  let release: (() => void) | undefined;
  afterEach(() => { release?.(); });

  it('shows the meaning and swaps the note for the editor and back', async () => {
    await names({ amber: 'Claim' });
    await open();
    const card = document.querySelector<HTMLElement>('.annotation-popover')!;
    expect(card.querySelector('.meaning-tag')).toHaveTextContent('Claim');
    const edit = within(card).getByRole('button', { name: 'Edit meanings…' });
    fireEvent.click(edit);
    expect(await within(card).findByRole('textbox', { name: 'Meaning of Amber' })).toHaveValue('Claim');
    expect(card.querySelector('blockquote')).toBeNull();
    fireEvent.click(edit);
    expect(card.querySelector('blockquote')).not.toBeNull();
  });

  it('copies the highlight as a quote with its source, in the chosen format', async () => {
    const copy = vi.spyOn(clipboard, 'copyToClipboard').mockResolvedValue(true);
    await open('markdown');
    fireEvent.click(screen.getByRole('button', { name: 'Copy as quote' }));
    await waitFor(() => expect(copy).toHaveBeenCalledOnce());
    expect(copy.mock.calls[0][0]).toMatch(/^> A line that the typesetter broke\./);
    expect(copy.mock.calls[0][0]).toMatch(/Ada Lovelace.*p\. ii/);
  });

  it('has nothing to quote on a note without words', async () => {
    await open('plain', { kind: 'note', quote: '', comment: 'Mine' });
    expect(screen.queryByRole('button', { name: 'Copy as quote' })).toBeNull();
  });
});
