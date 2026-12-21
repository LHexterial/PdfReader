// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { getReaderShortcut } from '../src/utils/shortcuts';

/* Phase 28 R9, R10 · the new keys, matched by position where the layout changes the character. */

const { runs } = vi.hoisted(() => ({ runs: [] as [string, unknown, unknown][] }));
const spy = (name: string) => ({ run: async (args: unknown, ctx: unknown) => { runs.push([name, args, ctx]); } });
vi.mock('../src/core/commands/selection', () => ({
  sentenceAt: spy('sentence_at'), paragraphAt: spy('paragraph_at'), spanForQuote: spy('span_for_quote'),
  growSelection: spy('grow_selection'), shrinkSelection: spy('shrink_selection'),
}));
vi.mock('../src/core/commands/placeholders', () => ({
  dropPlaceholder: spy('drop_placeholder'), liftPlaceholder: spy('lift_placeholder'),
  goToPlaceholder: spy('go_to_placeholder'), clearPlaceholders: spy('clear_placeholders'),
}));
vi.mock('../src/core/commands/annotations', () => ({
  getColorMeanings: spy('get_color_meanings'), planAnnotationPass: spy('plan_annotation_pass'),
  startSecondPass: spy('start_second_pass'),
}));
vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 3,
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
  PdfViewer: () => <main className="reader-scroll" aria-label="PDF pages" tabIndex={-1}>
    <div className="pdf-page" data-page-number="1"><div className="textLayer"><span>Signal and noise.</span></div></div>
    <p>Outside the page text.</p>
  </main>,
}));

beforeEach(() => {
  runs.length = 0;
  window.getSelection()?.removeAllRanges();
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const key = (init: KeyboardEventInit) => getReaderShortcut(new KeyboardEvent('keydown', init));

function select(node: Node, collapsed = false) {
  const range = document.createRange();
  range.selectNodeContents(node);
  if (collapsed) range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

function textLayer() {
  document.body.innerHTML = `<div class="textLayer"><span>Signal and noise.</span></div><p>Outside.</p>`;
  return { inside: document.querySelector('.textLayer span')!, outside: document.querySelector('p')! };
}

describe('key matching', () => {
  const plain = [
    ['placeholder-toggle', { key: 'm', code: 'KeyM' }],
    ['toggle-second-pass', { key: 'H', code: 'KeyH', shiftKey: true }],
    ['placeholder-next', { key: "'", code: 'Quote' }],
    ['placeholder-previous', { key: '"', code: 'Quote', shiftKey: true }],
  ] as const;

  it.each(plain)('maps %s only outside editors, repeats, dialogs and window chords', (command, init) => {
    expect(key(init)).toEqual({ command });
    expect(getReaderShortcut(new KeyboardEvent('keydown', init), true)).toBeUndefined();
    for (const extra of [{ repeat: true }, { isComposing: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(key({ ...init, ...extra })).toBeUndefined();
    }
    for (const tag of ['input', 'textarea']) {
      const field = document.createElement(tag);
      document.body.append(field);
      field.focus();
      expect(key(init)).toBeUndefined();
      field.remove();
    }
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.append(editor);
    const inEditor = new KeyboardEvent('keydown', init);
    Object.defineProperty(inEditor, 'composedPath', { value: () => [editor] });
    expect(getReaderShortcut(inEditor)).toBeUndefined();
    const dialog = document.createElement('dialog');
    document.body.append(dialog);
    dialog.open = true;
    expect(key(init)).toBeUndefined();
  });

  it("matches ' by position on US and German layouts, not by the character", () => {
    // US: ' and Shift + ' (") sit on the Quote key.
    expect(key({ key: "'", code: 'Quote' })).toEqual({ command: 'placeholder-next' });
    expect(key({ key: '"', code: 'Quote', shiftKey: true })).toEqual({ command: 'placeholder-previous' });
    // German: the same key types ä / Ä.
    expect(key({ key: 'ä', code: 'Quote' })).toEqual({ command: 'placeholder-next' });
    expect(key({ key: 'Ä', code: 'Quote', shiftKey: true })).toEqual({ command: 'placeholder-previous' });
    // German ' is Shift + # (the Backslash position): no placeholder command.
    expect(key({ key: "'", code: 'Backslash', shiftKey: true })).toBeUndefined();
    expect(key({ key: "'", code: 'Backslash' })).toBeUndefined();
  });

  it('keeps M and Shift + H to their own modifiers', () => {
    expect(key({ key: 'M', code: 'KeyM', shiftKey: true })).toBeUndefined();
    expect(key({ key: 'h', code: 'KeyH' })).toBeUndefined();
    expect(key({ key: 'H', code: 'KeyH', shiftKey: true, repeat: true })).toBeUndefined();
  });

  it('grows and shrinks only a selection inside a text layer (R9)', () => {
    const { inside, outside } = textLayer();
    const grow = { key: 'ArrowRight', altKey: true, shiftKey: true };
    const shrink = { key: 'ArrowLeft', altKey: true, shiftKey: true };
    expect(key(grow)).toBeUndefined();
    select(inside);
    expect(key(grow)).toEqual({ command: 'select-grow' });
    expect(key(shrink)).toEqual({ command: 'select-shrink' });
    expect(key({ ...grow, repeat: true })).toBeUndefined();
    expect(key({ ...grow, ctrlKey: true })).toBeUndefined();
    expect(getReaderShortcut(new KeyboardEvent('keydown', grow), true)).toBeUndefined();
    // Alt + arrows without Shift keep their history meaning.
    expect(key({ key: 'ArrowLeft', altKey: true })).toEqual({ command: 'history-back' });
    select(inside, true);
    expect(key(grow)).toEqual({ command: 'select-grow' });
    select(outside);
    expect(key(grow)).toBeUndefined();
    expect(key(shrink)).toBeUndefined();
    const field = document.createElement('input');
    field.value = 'text';
    document.body.append(field);
    field.focus();
    select(inside);
    expect(key(grow)).toBeUndefined();
  });
});

describe('dispatch', () => {
  beforeEach(async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
    localStorage.clear();
    const db = await getDatabase();
    await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  });

  it('runs each key\'s command with the open document, and nothing on the desk', async () => {
    render(<App />);
    await screen.findByLabelText('Select a PDF');
    fireEvent.keyDown(document, { key: 'm', code: 'KeyM' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(runs).toEqual([]);

    const bytes = new Uint8Array([7]);
    const file = new File([bytes], 'Keys.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
    fireEvent.change(screen.getByLabelText('Select a PDF'), { target: { files: [file] } });
    await screen.findByRole('main', { name: 'PDF pages' });

    fireEvent.keyDown(document, { key: 'm', code: 'KeyM' });
    fireEvent.keyDown(document, { key: "'", code: 'Quote' });
    fireEvent.keyDown(document, { key: '"', code: 'Quote', shiftKey: true });
    fireEvent.keyDown(document, { key: 'H', code: 'KeyH', shiftKey: true });
    select(screen.getByText('Signal and noise.'));
    fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true, shiftKey: true });
    fireEvent.keyDown(document, { key: 'ArrowLeft', altKey: true, shiftKey: true });
    select(screen.getByText('Outside the page text.'));
    const outside = fireEvent.keyDown(document, { key: 'ArrowRight', altKey: true, shiftKey: true });
    expect(outside).toBe(true);  // not prevented: the browser keeps its own selection keys

    await waitFor(() => expect(runs).toHaveLength(6));
    expect(runs.map(([name, args]) => [name, args])).toEqual([
      ['drop_placeholder', { toggle: true }],
      ['go_to_placeholder', 'next'],
      ['go_to_placeholder', 'previous'],
      ['start_second_pass', { toggle: true }],
      ['grow_selection', undefined],
      ['shrink_selection', undefined],
    ]);
    expect(runs[0][2]).toMatchObject({ documentId: expect.any(String), locale: 'en' });
  });
});
