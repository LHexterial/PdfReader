// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectionAnnotationActions } from '../src/components/translation/SelectionAnnotationActions';
import { AnnotationProvider } from '../src/store/useAnnotationStore';
import { TranslationProvider } from '../src/store/useTranslationStore';
import { ReaderProvider } from '../src/store/useReaderStore';
import { VocabProvider } from '../src/store/useVocabStore';
import { copyToClipboard } from '../src/utils/clipboard';
import { useCleanCopy } from '../src/components/viewer/useCleanCopy';
import type { PageTextLayout } from '../src/core/pdf/paragraphCache';
import { cleanCopiedText } from '../src/core/text/cleanCopy';
import { readPdfSelection } from '../src/utils/selection';
import { annotateCopyLines, collectCopyLines, textLayerPageHeight } from '../src/utils/copyLines';

const doc = {} as PDFDocumentProxy;

/** A PDF.js-like text layer: positioned spans, <br> at line ends, page height 1000 units. */
function page(number: number, lines: [string, number][]) {
  const spans = lines.map(([text, top]) =>
    `<span role="presentation" style="left: 10%; top: ${top}%; --font-height: 10px">${text}</span><br role="presentation">`).join('');
  return `<div class="pdf-page" data-page-number="${number}"><span class="page-badge">Page ${number}</span>`
    + `<div class="textLayer" style="height: 1000px; --scale-factor: 1">${spans}</div></div>`;
}

function Reader({ enabled = true, hidden = false }: { enabled?: boolean; hidden?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useCleanCopy({ root, doc, docInstance: 1, enabled });
  return <div>
    <div hidden={hidden}><div ref={root} className="reader" dangerouslySetInnerHTML={{ __html:
      page(1, [['Neural networks learn an algo-', 50], ['rithm from data.', 51.6], ['12', 96]])
      + page(2, [['13', 3], ['It generalises', 10], ['well.', 11.6]]) }} /></div>
    <aside><input defaultValue="sidebar text" /><textarea defaultValue="editor text" /><select><option>Choose</option></select><p className="sidebar-note">A note in the sidebar</p></aside>
  </div>;
}

function select(start: Node, startOffset: number, end: Node, endOffset: number) {
  const range = document.createRange();
  range.setStart(start, startOffset);
  range.setEnd(end, endOffset);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  return range;
}

function copy(target: EventTarget = document.body) {
  const data = new Map<string, string>();
  const event = new Event('copy', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => data.set(type, value) } });
  target.dispatchEvent(event);
  return { data, prevented: event.defaultPrevented };
}

const textOf = (selector: string, index = 0) => document.querySelectorAll(selector)[index].firstChild!;

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
});

describe('Phase 15 copy event', () => {
  it('reads the page height PDF.js writes into the layer size', () => {
    const layer = document.createElement('div');
    Object.defineProperty(layer, 'style', { value: { height: 'round(down, var(--total-scale-factor) * 792px, var(--scale-round-y))' } });
    expect(textLayerPageHeight(layer)).toBe(792);
  });

  it('puts clean text on the clipboard for a selection across pages', () => {
    render(<Reader />);
    const spans = '.textLayer span';
    select(textOf(spans, 0), 7, textOf(spans, 5), 5);
    const { data, prevented } = copy();
    expect(prevented).toBe(true);
    expect(data.get('text/plain')).toBe('networks learn an algorithm from data.\n\nIt generalises well.');
    expect(data.get('text/html')).toBe('<p>networks learn an algorithm from data.</p><p>It generalises well.</p>');
  });

  it('skips page badges between pages when collecting lines', () => {
    render(<Reader />);
    const range = select(textOf('.textLayer span', 1), 0, textOf('.textLayer span', 4), 7);
    const lines = collectCopyLines(range)!;
    expect(lines.map(({ text, page }) => [text, page])).toEqual([
      ['rithm from data.', 1], ['12', 1], ['13', 2], ['It gene', 2],
    ]);
    expect(lines[0].top).toBeCloseTo(0.516);
    expect(lines[0].height).toBeCloseTo(0.01);
  });

  it('leaves copies outside the text layers alone', () => {
    render(<Reader />);
    select(textOf('.sidebar-note'), 0, textOf('.sidebar-note'), 6);
    expect(copy().prevented).toBe(false);
    // A selection that starts in the PDF but ends in the sidebar is not a PDF selection either.
    select(textOf('.textLayer span'), 0, textOf('.sidebar-note'), 6);
    expect(copy().prevented).toBe(false);
  });

  it('does nothing when clean copy is off', () => {
    render(<Reader enabled={false} />);
    select(textOf('.textLayer span', 0), 0, textOf('.textLayer span', 1), 5);
    expect(copy().prevented).toBe(false);
  });
});

it.each(['input', 'textarea', 'select'])('leaves focused %s and its copy events alone with a PDF selection active', (selector) => {
  render(<Reader />);
  const field = document.querySelector<HTMLElement>(selector)!;
  select(textOf('.textLayer span'), 0, textOf('.textLayer span', 1), 5);
  expect(copy(field).prevented).toBe(false);
  field.focus();
  expect(copy(document.body).prevented).toBe(false);
  expect(copy(field).data.size).toBe(0);
});

it('lets legacy clipboard copies use their temporary textarea with a live PDF selection', async () => {
  render(<Reader />);
  select(textOf('.textLayer span'), 0, textOf('.textLayer span', 1), 5);
  const execCommand = vi.fn((command: string) => {
    expect(command).toBe('copy');
    const temporary = document.querySelector<HTMLTextAreaElement>('body > textarea[readonly]')!;
    expect(temporary.value).toBe('"Quoted text" (Paper, p. 1)');
    expect(copy(temporary)).toMatchObject({ prevented: false, data: new Map() });
    return true;
  });
  Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
  try {
    expect(await copyToClipboard('"Quoted text" (Paper, p. 1)')).toBe(true);
    expect(execCommand).toHaveBeenCalledOnce();
    expect(document.querySelector('body > textarea[readonly]')).toBeNull();
  } finally {
    Reflect.deleteProperty(document, 'execCommand');
  }
});

it('leaves external elements and hidden reader workspaces alone', () => {
  const view = render(<Reader />);
  select(textOf('.textLayer span'), 0, textOf('.textLayer span', 1), 5);
  expect(copy(document.querySelector('.sidebar-note')!).prevented).toBe(false);
  view.rerender(<Reader hidden />);
  expect(copy().prevented).toBe(false);
});

it('uses the first positioned content span for a line after whitespace and unplaced text', () => {
  render(<Reader />);
  const span = document.querySelector('.textLayer span')!;
  const layer = span.parentElement!;
  layer.prepend(document.createTextNode(' '), document.createTextNode('Unplaced '));
  const range = select(layer.firstChild!, 0, span.firstChild!, 6);
  const [line] = collectCopyLines(range)!;
  expect(line).toMatchObject({ left: 0.1, top: 0.5, text: 'Unplaced Neural' });
});

it.each([
  ['Copy as quote', '"Clean text" (Paper, p. 1)'],
  ['Copy original text', 'Raw text'],
])('announces Copied on success from %s', async (label, copied) => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  try {
    render(<ReaderProvider><TranslationProvider><AnnotationProvider><VocabProvider>
      <SelectionAnnotationActions
        selection={{
          text: 'Raw text', cleanedText: 'Raw text', copyText: 'Clean text', pageNumber: 1, isSingleWord: false,
          normalizedRects: [], contextSentence: 'Raw text', anchorRect: new DOMRect(0, 0, 10, 10),
        }}
        document={{ id: 'paper', name: 'Paper.pdf', size: 1, numPages: 1, lastOpenedAt: 1, lastPage: 1 }}
        pending={false} dismiss={() => {}} canOpenInspector={false} />
    </VocabProvider></AnnotationProvider></TranslationProvider></ReaderProvider>);
    fireEvent.click(screen.getByRole('button', { name: label }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied'));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(copied);
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('keeps the same layout-aware paragraph text for shortcuts, quotes and saved selections', () => {
  render(<Reader />);
  const firstText = textOf('.textLayer span', 0);
  const secondText = textOf('.textLayer span', 1);
  const range = select(firstText, 0, secondText, secondText.textContent!.length);
  const page = document.querySelector('.pdf-page')!;
  vi.spyOn(page, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 1000));
  Object.assign(range, { getClientRects: () => [new DOMRect(60, 500, 100, 10), new DOMRect(60, 516, 100, 10)] });
  const layout: PageTextLayout = {
    paragraphs: [
      { text: firstText.textContent!, pageNumber: 1, index: 1, rect: { x: 0.1, y: 0.5, width: 0.4, height: 0.01 } },
      { text: secondText.textContent!, pageNumber: 1, index: 2, rect: { x: 0.1, y: 0.516, width: 0.4, height: 0.01 } },
    ],
  };
  const layoutOf = () => layout;
  const copied = cleanCopiedText(annotateCopyLines(collectCopyLines(range)!, layoutOf));
  const selection = readPdfSelection(window.getSelection(), layoutOf)!;
  expect(copied.text).toBe('Neural networks learn an algo-\n\nrithm from data.');
  expect(selection.copyText).toBe(copied.text);
  expect(readPdfSelection()?.copyText).toBe('Neural networks learn an algorithm from data.');
});
