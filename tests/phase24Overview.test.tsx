// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PaperOverview from '../src/components/layout/PaperOverview';
import { detectedCitations } from '../src/core/pdf/detectedCitations';
import { referenceKey, type ReferenceEntry, type ReferenceIndex } from '../src/core/pdf/referenceIndex';
import { closeCite, useCiteRequest } from '../src/store/citeView';
import { getOutlineMode, resetGlossaryViewForTests } from '../src/store/glossaryView';
import { registerSidebarWriter, usePagesView } from '../src/store/pagesView';
import { DEFAULT_PREFERENCES, initialState, type OpenDocument } from '../src/store/readerState';
import { resetReadingPaceForTests } from '../src/store/readingPace';
import { endSkim, getSkim } from '../src/store/skimView';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import type { DetectedCitation } from '../src/types/citation';
import type { GlossaryTerm, OutlineItem } from '../src/types';
import { expectedAbstract, outline as headings } from './fixtures/paperLayout';

const fake = vi.hoisted(() => ({
  detected: undefined as DetectedCitation | undefined,
  index: undefined as ReferenceIndex | undefined,
  terms: [] as GlossaryTerm[],
  firstPages: 0,
  abstract: undefined as { text: string; pageNumber: number; paragraphs: number[] } | undefined,
}));
vi.mock('../src/core/pdf/abstract', async original => {
  const real = await original<typeof import('../src/core/pdf/abstract')>();
  return { ...real, extractAbstract: (...args: Parameters<typeof real.extractAbstract>) => fake.abstract ?? real.extractAbstract(...args) };
});
vi.mock('../src/core/pdf/citationMeta', async original => ({
  ...await original<typeof import('../src/core/pdf/citationMeta')>(),
  loadFirstPages: async () => { fake.firstPages++; return { lines: [], info: {} }; },
  detectCitation: () => fake.detected,
}));
vi.mock('../src/core/pdf/referenceIndex', async original => ({
  ...await original<typeof import('../src/core/pdf/referenceIndex')>(),
  getReferenceIndex: () => new Promise<ReferenceIndex>(resolve => { if (fake.index) resolve(fake.index); }),
}));
vi.mock('../src/core/pdf/pageText', async () => {
  const { paperLayout: pages } = await import('./fixtures/paperLayout');
  const { splitSentences } = await import('../src/core/text/sentences');
  const { tokenize } = await import('../src/core/text/tokens');
  return {
    loadPageText: async (_doc: unknown, _instance: number, page: number) => ({
      pageNumber: page,
      paragraphs: pages[page - 1].paragraphs.map(p => {
        const sentences = splitSentences(p.text);
        return { ...p, sentences, tokens: tokenize(p.text, sentences) };
      }),
    }),
  };
});
vi.mock('../src/store/useGlossary', () => ({ useGlossary: () => fake.terms }));
vi.mock('../src/components/layout/ReadingLevel', () => ({ ReadingLevelRow: () => <div data-testid="level" /> }));

const record = (authors: string[], extra: Partial<DetectedCitation['record']> = {}): DetectedCitation => ({
  record: { type: 'inproceedings', title: 'Attention Over Long Inputs', authors, key: 'k', ...extra }, found: ['title'],
});
const entry = (kind: ReferenceEntry['kind'], label: string, pageNumber: number, top: number): [string, ReferenceEntry] =>
  [referenceKey(kind, label), { kind, label, pageNumber, top }];
const index = (): ReferenceIndex => {
  const entries = new Map([
    entry('figure', '1', 2, .3), entry('figure', '2', 4, .3), entry('table', '1', 5, .1),
    entry('reference', '2', 8, .3), entry('reference', '1', 8, .2),
  ]);
  return {
    entries, get size() { return entries.size; },
    figures: [...entries.values()].filter(e => e.kind !== 'reference').map(e => ({
      key: referenceKey(e.kind, e.label), kind: e.kind as 'figure', label: e.label, caption: '', pageNumber: e.pageNumber, top: e.top,
    })),
  };
};
const outline: OutlineItem[] = headings.map((h, i) => ({ id: `h${i}`, title: h.title, pageNumber: h.pageNumber, top: h.top, items: [] }));

let goToPage: ReturnType<typeof vi.fn>;
let setLeftTab: ReturnType<typeof vi.fn>;
let sequence = 0;

function Probe({ documentId }: { documentId: string }) {
  const view = usePagesView(documentId);
  const cite = useCiteRequest();
  return <output data-testid="probe">{`${view.mode}:${view.filter}:${cite?.documentId ?? ''}`}</output>;
}

async function setup({ version = '1.7', currentPage = 1, citation, outlineItems = outline }: {
  version?: string | null; currentPage?: number; citation?: OpenDocument['docMeta']['citation']; outlineItems?: OutlineItem[];
} = {}) {
  const id = 'paper-' + sequence++;
  goToPage = vi.fn();
  setLeftTab = vi.fn();
  const state = { ...initialState({ ...DEFAULT_PREFERENCES, locale: 'en' }), currentPage };
  const store = { state, goToPage, setLeftTab } as unknown as ReaderStoreValue;
  const opened: OpenDocument = {
    instance: sequence, rawBytes: new Uint8Array(), outline: outlineItems, pages: [],
    pdfDoc: { numPages: 8, getMetadata: async () => ({ info: version ? { PDFFormatVersion: version } : {} }) } as unknown as PDFDocumentProxy,
    docMeta: { id, name: 'Long Inputs.pdf', size: 2_200_000, numPages: 8, lastOpenedAt: Date.UTC(2026, 11, 3, 12), lastPage: 1, citation },
  };
  const view = render(<ReaderContext.Provider value={store}>
    <main className="reader-scroll" data-window-id="pane" data-active-window="true" />
    <PaperOverview opened={opened} /><Probe documentId={id} />
  </ReaderContext.Provider>);
  await screen.findByRole('group', { name: 'About this document' });
  return { view, opened, id };
}

beforeEach(() => {
  fake.detected = record(['Ada Lovelace', 'Alan Turing', 'Grace Hopper'], { venue: 'NeurIPS', year: 2017, arxiv: '2401.01234' });
  fake.index = index();
  fake.terms = [];
  fake.firstPages = 0;
  fake.abstract = undefined;
  detectedCitations.clear();
  resetReadingPaceForTests();
  resetGlossaryViewForTests();
});
afterEach(() => {
  cleanup();
  endSkim();
  closeCite();
});

it('shows the detected title, authors, venue line and a closed abstract disclosure', async () => {
  await setup();
  expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Attention Over Long Inputs');
  expect(screen.getByText('Ada Lovelace, Alan Turing, Grace Hopper')).toHaveClass('overview-authors');
  expect(screen.getByText('NeurIPS · 2017 · arXiv 2401.01234')).toHaveClass('overview-venue');
  const disclosure = screen.getByRole('button', { name: 'Abstract' });
  expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  const text = document.getElementById(disclosure.getAttribute('aria-controls')!)!;
  expect(text).not.toBeVisible();
  expect(text).toHaveTextContent(expectedAbstract);
  fireEvent.click(disclosure);
  expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  expect(text).toBeVisible();
});

it('drops a label the fallback abstract paragraph still opens with', async () => {
  fake.abstract = { text: 'Abstract - Ever since the Turing Test was proposed, humans have explored language.', pageNumber: 1, paragraphs: [1] };
  await setup({ outlineItems: [] });
  const disclosure = screen.getByRole('button', { name: 'Abstract' });
  expect(document.getElementById(disclosure.getAttribute('aria-controls')!)!.textContent)
    .toBe('Ever since the Turing Test was proposed, humans have explored language.');
});

it('cuts the author line after three and falls back to the file name without metadata', async () => {
  fake.detected = record(['A One', 'B Two', 'C Three', 'D Four', 'E Five']);
  const first = await setup();
  expect(screen.getByText('A One, B Two, C Three and 2 more')).toBeInTheDocument();
  first.view.unmount();
  fake.detected = { record: { type: 'misc', title: '', authors: ['Not shown'], key: '', venue: 'Hidden' }, found: [] };
  await setup({ outlineItems: [] });
  expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Long Inputs');
  expect(document.querySelector('.overview-authors, .overview-venue')).toBeNull();
  // No abstract heading and no qualifying paragraph after the title block: the disclosure is left out.
});

it('prefers a stored citation and shares detection with Cite this paper', async () => {
  await setup({ citation: { ...record(['Stored Author']).record, title: 'Stored title', edited: ['title'], updatedAt: 2 } });
  expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Stored title');
  expect(fake.firstPages).toBe(0);
  cleanup();
  const { id } = await setup();
  expect(fake.firstPages).toBe(1);
  expect(detectedCitations.get(id)).toBe(fake.detected);
});

it('keeps the counts row reserved until the index is ready, then links every count to its view', async () => {
  fake.index = undefined;
  fake.terms = [{ id: 't', term: 'LLM' }, { id: 'u', term: 'GPU' }] as GlossaryTerm[];
  const { view, id } = await setup();
  const counts = screen.getByRole('group', { name: 'In this document' });
  expect(counts).toHaveAttribute('aria-busy', 'true');
  expect(counts).toBeEmptyDOMElement();
  view.unmount();
  fake.index = index();
  const { id: ready } = await setup();
  const row = await screen.findByRole('group', { name: 'In this document' });
  await within(row).findByText('8 pages');
  expect(row.textContent).toBe('8 pages · 8 sections · 2 figures · 1 table · 2 references · 2 terms');
  const write = vi.fn();
  const unregister = registerSidebarWriter(() => ready, write);
  fireEvent.click(within(row).getByRole('button', { name: '1 table' }));
  expect(screen.getByTestId('probe')).toHaveTextContent('figures:table:');
  fireEvent.click(within(row).getByRole('button', { name: '2 figures' }));
  expect(screen.getByTestId('probe')).toHaveTextContent('figures:figure:');
  expect(write).toHaveBeenCalledWith({ leftSidebarOpen: true, leftTab: 'thumbnails' });
  unregister();
  fireEvent.click(within(row).getByRole('button', { name: '2 references' }));
  expect(goToPage).toHaveBeenCalledWith(8, { x: .08, y: .2, width: .84, height: .02 }, true);
  fireEvent.click(within(row).getByRole('button', { name: '2 terms' }));
  expect(getOutlineMode(ready)).toBe('glossary');
  expect(setLeftTab).toHaveBeenLastCalledWith('outline');
  fireEvent.click(within(row).getByRole('button', { name: '8 sections' }));
  expect(getOutlineMode(ready)).toBe('contents');
  expect(id).not.toBe(ready);
});

it('leaves zero counts out', async () => {
  fake.index = { entries: new Map(), figures: [], get size() { return 0; } };
  await setup({ outlineItems: [] });
  expect((await screen.findByRole('group', { name: 'In this document' })).textContent).toBe('8 pages');
});

it.each([
  [undefined, 1, undefined],
  [{ secondsPerPage: 120, samples: 4, updatedAt: 1 }, 1, undefined],
  [{ secondsPerPage: 120, samples: 5, updatedAt: 1 }, 1, 'About 16 min at your pace'],
  [{ secondsPerPage: 600, samples: 5, updatedAt: 1 }, 1, 'About 1 h 20 min at your pace'],
  [{ secondsPerPage: 120, samples: 9, updatedAt: 1 }, 5, 'About 8 min left at your pace'],
])('shows the reading time only with a settled pace (%j, page %i)', async (pace, currentPage, expected) => {
  if (pace) resetReadingPaceForTests(pace);
  await setup({ currentPage });
  const line = document.querySelector('.overview-time');
  if (expected) expect(line).toHaveTextContent(expected);
  else expect(line).toBeNull();
});

it('rounds long estimates to five minutes', async () => {
  resetReadingPaceForTests({ secondsPerPage: 593, samples: 5, updatedAt: 1 });
  await setup();
  expect(document.querySelector('.overview-time')).toHaveTextContent('About 1 h 20 min at your pace');
});

it('ends with the file line, with or without a PDF version', async () => {
  const first = await setup();
  expect(document.querySelector('.overview-file')!.textContent).toMatch(/^2\.\d MB · PDF 1\.7 · added Dec 3(, 2026)?$/);
  first.view.unmount();
  await setup({ version: null });
  expect(document.querySelector('.overview-file')!.textContent).toMatch(/^2\.\d MB · added Dec 3(, 2026)?$/);
  const group = screen.getByRole('group', { name: 'About this document' });
  expect(group.lastElementChild).toHaveClass('overview-file');
  expect(within(group).getByTestId('level')).toBeInTheDocument();
});

it('opens Cite this paper and starts skim from the actions row', async () => {
  const { id } = await setup();
  fireEvent.click(screen.getByRole('button', { name: 'Cite this paper' }));
  expect(screen.getByTestId('probe')).toHaveTextContent(`:${id}`);
  const skim = screen.getByRole('button', { name: /Skim this paper/ });
  expect(skim).toHaveAttribute('aria-keyshortcuts', 'Shift+S');
  act(() => { fireEvent.click(skim); });
  expect(getSkim()?.paneId).toBe('pane');
});

it('bounds shared citation results across a long library session', () => {
  for (let i = 0; i < 17; i++) detectedCitations.set(String(i), fake.detected!);
  expect(detectedCitations.size).toBe(16);
  expect(detectedCitations.has('0')).toBe(false);
  expect(detectedCitations.get('16')).toBe(fake.detected);
});
