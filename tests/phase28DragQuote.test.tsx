// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AnnotationsPanel } from '../src/components/annotations/AnnotationsPanel';
import { MarginNote } from '../src/components/viewer/marginNotes/MarginNote';
import { useDragQuote } from '../src/components/viewer/useDragQuote';
import { formatQuote as command } from '../src/core/commands/quote';
import { QUOTE_MIME } from '../src/core/phase28Contracts';
import { annotationStorage } from '../src/core/storage/db';
import { quoteHtml } from '../src/core/text/dragQuote';
import { loadQuoteSource, peekQuoteSource } from '../src/core/text/quote';
import { registerPlaceholderPane } from '../src/store/placeholderPanes';
import { DEFAULT_AMBIENCE, DEFAULT_PREFERENCES, initialState } from '../src/store/readerState';
import type { OpenDocument } from '../src/store/readerState';
import { AnnotationProvider, useAnnotationActions } from '../src/store/useAnnotationStore';
import { ReaderContext } from '../src/store/useReaderStore';
import type { ReaderStoreValue } from '../src/store/useReaderStore';
import type { AnnotationRecord, QuoteFormat, ReaderPreferences } from '../src/types';

const rects = [{ x: .1, y: .2, width: .3, height: .02 }];
let sequence = 0;

function document_(info: Record<string, unknown> = { Author: 'Ada Lovelace', Title: 'Notes', CreationDate: 'D:1843' }) {
  return {
    instance: ++sequence, rawBytes: new Uint8Array(), pages: [], outline: [],
    pdfDoc: { getPageLabels: vi.fn(async () => ['i', 'ii', '1']), getMetadata: vi.fn(async () => ({ info })) },
    docMeta: { id: `drag${sequence}`, name: 'Paper.pdf', size: 1, numPages: 3, lastPage: 1, lastOpenedAt: 1 },
  } as unknown as OpenDocument;
}

function transfer() {
  const data = new Map<string, string>([['text/plain', 'what the browser prepared']]);
  let card: HTMLElement | undefined;
  return {
    effectAllowed: 'uninitialized', data,
    clearData: () => data.clear(),
    setData: (type: string, value: string) => { data.set(type, value); },
    setDragImage(node: HTMLElement) { expect(node.isConnected).toBe(true); card = node; },
    get card() { return card; },
  };
}

function Shell({ opened, locale = 'en', quoteFormat = 'plain', children }: {
  opened: OpenDocument; locale?: ReaderPreferences['locale']; quoteFormat?: QuoteFormat; children: ReactNode;
}) {
  const preferences = { ...DEFAULT_PREFERENCES, locale,
    ambience: { ...DEFAULT_AMBIENCE, paper: { ...DEFAULT_AMBIENCE.paper, quoteFormat } } };
  const state = { ...initialState(preferences), opened };
  const store = { state, getReaderState: () => state, goToPage: vi.fn(), updateOpenedDocMeta: vi.fn(), setPreferences: vi.fn() };
  return <ReaderContext.Provider value={store as unknown as ReaderStoreValue}>
    <AnnotationProvider><div className="app-shell">{children}</div></AnnotationProvider>
  </ReaderContext.Provider>;
}

const note = (documentId: string, patch: Partial<AnnotationRecord> = {}): AnnotationRecord => ({
  id: 'n1', documentId, pageNumber: 2, kind: 'highlight', color: 'sky', rects, createdAt: 1, updatedAt: 1,
  quote: 'A line that the type-\nsetter broke.', comment: 'Why <b>?</b>', ...patch,
});
const ready = (opened: OpenDocument) => loadQuoteSource(opened.pdfDoc, 1, opened.docMeta.name, 'en');
const noCards = () => expect(document.querySelectorAll('.drag-quote')).toHaveLength(0);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const box = () => [new DOMRect(10, 20, 100, 10)] as unknown as DOMRectList;
  Range.prototype.getClientRects = box;
  Range.prototype.getBoundingClientRect = () => new DOMRect(10, 20, 100, 10);
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  cleanup();
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
});

describe('source', () => {
  it('reads from memory only once a load has finished, with the printed label', async () => {
    const { pdfDoc } = document_();
    expect(peekQuoteSource(pdfDoc, 2, 'Paper.pdf', 'en')).toBeUndefined();
    await loadQuoteSource(pdfDoc, 1, 'Paper.pdf', 'en');
    expect(peekQuoteSource(pdfDoc, 2, 'Paper.pdf', 'en')).toEqual({ author: 'Ada Lovelace', year: undefined, title: 'Notes', page: 'ii' });
    await loadQuoteSource(pdfDoc, 3, 'Paper.pdf', 'en');
    expect(pdfDoc.getMetadata).toHaveBeenCalledOnce();
  });
});

describe('html', () => {
  it('escapes every character that means something in HTML', () => {
    const html = quoteHtml({ text: `<script>alert("x")</script> & 'y'`, comment: '<img onerror=1>',
      source: { author: '<b>A</b>', title: `"T"`, page: '<i>' } });
    expect(html).toBe('<blockquote><p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p></blockquote>'
      + '<p>— <cite>&lt;b&gt;A&lt;/b&gt;, &quot;T&quot;</cite>, p. &lt;i&gt;</p><p>&lt;img onerror=1&gt;</p>');
    const host = document.createElement('div');
    host.innerHTML = html;
    expect(host.querySelector('script, img, b, i')).toBeNull();
  });

  it('keeps paragraphs and lines of display math apart, and leaves the credit out without a source', () => {
    expect(quoteHtml({ text: 'One.\n\na = b\nc = d', comment: ' ' })).toBe('<blockquote><p>One.</p><p>a = b<br>c = d</p></blockquote>');
  });
});

describe('selection', () => {
  function Reader({ opened, pages = ['A sentence worth keeping.'] }: { opened: OpenDocument; pages?: string[] }) {
    const root = { current: null as HTMLDivElement | null };
    function Pages() {
      useDragQuote(root, opened);
      return <div className="reader-scroll" ref={(node) => { root.current = node; }}>
        {pages.map((text, index) => <div className="pdf-page" data-page-number={index + 2} key={index}>
          <div className="textLayer"><span role="presentation">{text}</span></div>
        </div>)}
        <p>Elsewhere</p>
      </div>;
    }
    return <Pages />;
  }
  function select(container: HTMLElement) {
    for (const page of container.querySelectorAll('.pdf-page')) page.getBoundingClientRect = () => new DOMRect(0, 0, 200, 400);
    const spans = container.querySelectorAll('.textLayer span');
    const range = document.createRange();
    range.setStart(spans[0].firstChild!, 0);
    const last = spans[spans.length - 1].firstChild!;
    range.setEnd(last, last.textContent!.length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    return spans[0];
  }

  it.each([
    ['plain', 'en', '"A sentence worth keeping." (Ada Lovelace, p. ii)', 'Ada Lovelace, p. ii'],
    ['markdown', 'en', '> A sentence worth keeping.\n>\n> — Ada Lovelace, *Notes*, p. ii', 'Ada Lovelace, p. ii'],
    ['plain', 'zh-CN', '“A sentence worth keeping.”（Ada Lovelace, p. ii）', 'Ada Lovelace，第 ii 页'],
  ] as const)('carries a %s quote in %s with its page and rects', async (quoteFormat, locale, plain, credit) => {
    const opened = document_();
    await ready(opened);
    const { container } = render(<Shell {...{ opened, locale, quoteFormat }}><Reader opened={opened} /></Shell>);
    const dataTransfer = transfer();
    fireEvent.dragStart(select(container), { dataTransfer });
    expect(dataTransfer.effectAllowed).toBe('copy');
    expect(dataTransfer.data.get('text/plain')).toBe(plain);
    expect(dataTransfer.data.get('text/html')).toContain('<cite>Ada Lovelace, Notes</cite>, p. ii');
    expect(JSON.parse(dataTransfer.data.get(QUOTE_MIME)!)).toEqual({
      documentId: opened.docMeta.id, page: 2, quote: 'A sentence worth keeping.',
      rects: [{ x: .05, y: .05, width: .5, height: expect.closeTo(.025) }],
    });
    expect(dataTransfer.card!.querySelector('q')!.textContent).toBe('A sentence worth keeping.');
    expect(dataTransfer.card!.querySelector('cite')!.textContent).toBe(credit);
    expect(dataTransfer.card!.closest('.app-shell')).not.toBeNull();
    // No `dragend` is needed, so a page that unmounts mid-drag leaves nothing either.
    act(() => { vi.runAllTimers(); });
    noCards();
  });

  it('drops the cleaned text alone when the source is not in memory yet, and has it for the next drag', async () => {
    const opened = document_();
    const { container } = render(<Shell opened={opened}><Reader opened={opened} pages={['ﬁrst line']} /></Shell>);
    const span = select(container);
    const first = transfer();
    fireEvent.pointerDown(span);
    fireEvent.dragStart(span, { dataTransfer: first });
    expect(first.data.get('text/plain')).toBe('first line');
    expect(first.data.get('text/html')).toBe('<blockquote><p>first line</p></blockquote>');
    expect(first.card!.querySelector('cite')).toBeNull();
    await act(async () => { await ready(opened); });
    const second = transfer();
    fireEvent.dragStart(span, { dataTransfer: second });
    expect(second.data.get('text/plain')).toBe('"first line" (Ada Lovelace, p. ii)');
  });

  it('takes a whole quote across pages, with the rects of the first', async () => {
    const opened = document_();
    await ready(opened);
    const { container } = render(<Shell opened={opened}><Reader opened={opened} pages={['It starts here', 'and ends there.']} /></Shell>);
    const dataTransfer = transfer();
    fireEvent.dragStart(select(container), { dataTransfer });
    const payload = JSON.parse(dataTransfer.data.get(QUOTE_MIME)!);
    expect(payload).toMatchObject({ page: 2, quote: 'It starts here and ends there.' });
    expect(payload.rects).toHaveLength(1);
  });

  it('leaves every other drag to the browser', () => {
    const opened = document_();
    const { container } = render(<Shell opened={opened}><Reader opened={opened} /></Shell>);
    const dataTransfer = transfer();
    fireEvent.dragStart(container.querySelector('.textLayer span')!, { dataTransfer });
    select(container);
    fireEvent.dragStart(container.querySelector('p')!, { dataTransfer });
    expect([...dataTransfer.data]).toEqual([['text/plain', 'what the browser prepared']]);
    noCards();
  });
});

describe('notes', () => {
  async function panel(opened: OpenDocument, records: AnnotationRecord[]) {
    for (const record of records) await annotationStorage.save(record);
    let actions!: ReturnType<typeof useAnnotationActions>;
    function Notes() {
      actions = useAnnotationActions();
      return <AnnotationsPanel opened={opened} />;
    }
    const view = render(<Shell opened={opened}><Notes /></Shell>);
    await act(async () => { await actions.openDocument(opened.docMeta.id); });
    return view.container;
  }

  it('drags a row with its comment, colour and id', async () => {
    const opened = document_();
    await ready(opened);
    const container = await panel(opened, [note(opened.docMeta.id)]);
    const row = container.querySelector<HTMLElement>('.note-card')!;
    expect(row.draggable).toBe(true);
    expect(row.querySelector('.quote-grip')!.getAttribute('data-tip')).toBe('Drag to quote');
    const dataTransfer = transfer();
    fireEvent.dragStart(row, { dataTransfer });
    expect(dataTransfer.data.get('text/plain')).toBe('"A line that the typesetter broke." (Ada Lovelace, p. ii)');
    expect(dataTransfer.data.get('text/html')).toMatch(/p\. ii<\/p><p>Why &lt;b&gt;\?&lt;\/b&gt;<\/p>$/);
    expect(JSON.parse(dataTransfer.data.get(QUOTE_MIME)!)).toEqual({
      documentId: opened.docMeta.id, page: 2, rects, quote: 'A line that the typesetter broke.', annotationId: 'n1' });
    expect(dataTransfer.card!.dataset.color).toBe('sky');
    act(() => { vi.runAllTimers(); });
    noCards();
  });

  it('fetches the source on press too, for a row that appeared under a resting pointer', async () => {
    const opened = document_();
    const container = await panel(opened, [note(opened.docMeta.id)]);
    fireEvent.pointerDown(container.querySelector('.note-card')!, { pointerType: 'mouse' });
    await ready(opened);
    expect(opened.pdfDoc.getMetadata).toHaveBeenCalledOnce();
    expect(peekQuoteSource(opened.pdfDoc, 2, 'Paper.pdf', 'en')?.author).toBe('Ada Lovelace');
  });

  it('leaves the comment field and touch scrolling alone', async () => {
    const opened = document_();
    const container = await panel(opened, [note(opened.docMeta.id)]);
    const row = container.querySelector<HTMLElement>('.note-card')!;
    const press = (selector: string, pointerType: string) => {
      fireEvent.pointerDown(row.querySelector(selector)!, { pointerType });
      return row.draggable;
    };
    expect(press('textarea', 'mouse')).toBe(false);
    expect(press('.study-quote button', 'mouse')).toBe(true);
    expect(press('.study-quote button', 'touch')).toBe(false);
    expect(press('.quote-grip', 'touch')).toBe(true);
  });

  it('has nothing to drag on a mark without a quote', async () => {
    const opened = document_();
    const container = await panel(opened, [note(opened.docMeta.id, { kind: 'note', quote: '' })]);
    expect(container.querySelector('.note-card')!.hasAttribute('draggable')).toBe(false);
    expect(container.querySelector('.quote-grip')).toBeNull();
  });

  it('drags a margin note by its grip', async () => {
    const opened = document_();
    await ready(opened);
    const idle = { editing: false, full: false, clipped: false, edit() {}, exit() {}, expand() {}, remove() {} };
    const { container } = render(<Shell opened={opened}><MarginNote note={note(opened.docMeta.id)} {...idle} /></Shell>);
    expect(container.querySelector<HTMLElement>('.margin-note')!.draggable).toBeFalsy();
    const dataTransfer = transfer();
    fireEvent.dragStart(container.querySelector('.quote-grip')!, { dataTransfer });
    expect(JSON.parse(dataTransfer.data.get(QUOTE_MIME)!).annotationId).toBe('n1');
  });
});

describe('format_quote', () => {
  it('formats a highlight or a passage, and says what is wrong otherwise', async () => {
    const opened = document_();
    const documentId = opened.docMeta.id;
    await annotationStorage.save(note(documentId));
    const ctx = { documentId, locale: 'en' };
    await expect(command.run({ quote: 'x', page: 1 }, ctx)).rejects.toMatchObject({ code: 'no-document' });
    const release = registerPlaceholderPane(() => ({
      documentId, count: 3, name: 'Paper.pdf', read: () => undefined, height: () => 1, jump() {}, back() {},
      source: { doc: opened.pdfDoc, docInstance: 1, rotation: 0, suppressMarkupAnnotations: false },
    }));
    await expect(command.run({ annotationId: 'n1' }, ctx)).resolves.toBe('"A line that the typesetter broke." (Ada Lovelace, p. ii)');
    await expect(command.run({ quote: 'Two\nlines', page: 3, format: 'markdown' }, ctx)).resolves.toBe('> Two lines\n>\n> — Ada Lovelace, *Notes*, p. 1');
    await expect(command.run({ annotationId: 'gone' }, ctx)).rejects.toMatchObject({ code: 'not-found' });
    await expect(command.run({ quote: 'x', page: 9 }, ctx)).rejects.toMatchObject({ code: 'invalid' });
    await expect(command.run({ quote: ' ', page: 1 }, ctx)).rejects.toMatchObject({ code: 'invalid' });
    release();
  });
});
