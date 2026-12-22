// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { clearPaneScrolling, markPaneScrolling, resetScrollActivity } from '../src/components/viewer/scrollActivity';
import { LINKS_ALGORITHM, type LinksRequest, type PaperLinksRecord } from '../src/core/phase29Contracts';
import { extractRecord } from '../src/core/links/references';
import { createTextIndexer } from '../src/core/search/textIndexer';
import { TEXT_INDEX_ALGORITHM, type TextIndexRecord } from '../src/types/search';
import { loadPdf } from '../src/core/pdf/loadPdf';
import { readerStorage } from '../src/core/storage/db';
import { library29 } from './fixtures/library29';

const { links, indexes } = vi.hoisted(() => ({
  links: new Map<string, PaperLinksRecord>(), indexes: new Map<string, TextIndexRecord>(),
}));
const pages = Array<string>(30).fill('Body text');
pages[20] = 'References';
pages[21] = '[1] Lee, J. 2021. A study.';
pages[22] = 'Appendix A';
const docs = ['open', 'cached'].map((id, i) => ({ id, name: id + '.pdf', lastOpenedAt: 2 - i }));
vi.mock('../src/core/storage/db', () => ({ readerStorage: {
  listDocuments: async () => docs, listCachedDocumentIds: vi.fn(async () => docs.map(d => d.id)),
  getDocument: async (id: string) => docs.find(d => d.id === id), getDocumentBytes: async () => new Uint8Array(1),
} }));
vi.mock('../src/core/storage/paperLinksStorage', () => ({ paperLinksStorage: {
  get: async (id: string) => links.get(id), put: async (r: PaperLinksRecord) => links.set(r.documentId, r),
} }));
vi.mock('../src/core/storage/textIndexStorage', () => ({ textIndexStorage: {
  get: async (id: string) => indexes.get(id), put: async (r: TextIndexRecord) => indexes.set(r.documentId, r),
  sizes: async () => ({ bytes: 1, partial: [], count: indexes.size }),
} }));
vi.mock('../src/core/pdf/loadPdf', () => ({ loadPdf: vi.fn() }));
vi.mock('../src/core/pdf/pageText', () => ({
  loadPageText: async (_: unknown, __: unknown, n: number) => ({ paragraphs: [{ text: pages[n - 1] }] }),
}));

const read = vi.fn((page: number) => ({ items: [{ str: pages[page - 1], transform: [10, 0, 0, 10, 40, 650] }] }));
const pdfDoc = { numPages: 30, getMetadata: async () => ({ info: {} }),
  getPage: async (page: number) => ({
    view: [0, 0, 612, 792], getTextContent: async () => read(page), cleanup() {},
    getAnnotations: async () => [{ url: 'https://doi.org/10.1234/LOCAL' }],
  }),
} as unknown as PDFDocumentProxy;
const view = { deskOpen: false, libraryOpen: false, opened: { id: 'open', instance: 1, pdfDoc } };
const terminate = vi.fn();
const post = vi.fn();
function worker() {
  return { terminate, postMessage(this: Worker, request: Extract<LinksRequest, { kind: 'extract' }>) {
    post(request.documentId, indexes.has(request.documentId));
    this.onmessage?.(new MessageEvent('message', { data: { kind: 'extracted', record: extractRecord(request) } }));
  } } as unknown as Worker;
}
let indexer: ReturnType<typeof createTextIndexer>;
async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('CompressionStream', undefined);
  vi.stubGlobal('fetch', vi.fn());
  links.clear();
  indexes.clear();
  vi.mocked(loadPdf).mockReturnValue({ promise: Promise.resolve(pdfDoc), destroy: async () => {} } as ReturnType<typeof loadPdf>);
  indexer = createTextIndexer({ idle: async () => {}, workerFactory: () => undefined, linksWorkerFactory: worker });
  indexer.update(view);
});
afterEach(() => {
  indexer.setEnabled(false);
  resetScrollActivity();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('saves text first, reuses its heading and pauses for scrolling and background quiet time', async () => {
  indexer.setEnabled(true);
  await advance(9999);
  expect(read).not.toHaveBeenCalled();
  markPaneScrolling('other', 3000);
  await advance(100);
  expect(read).not.toHaveBeenCalled();
  clearPaneScrolling('other');
  await advance(100);
  expect(post).toHaveBeenCalledWith('open', true);
  expect(read.mock.calls.flat()).toEqual([1, 2, 21, 22, 23]);
  expect(links.get('open')).toMatchObject({ identity: { doi: '10.1234/local' }, refs: [{ page: 22, year: 2021 }] });
  window.dispatchEvent(new Event('wheel'));
  await advance(29999);
  expect(loadPdf).not.toHaveBeenCalled();
  await advance(1);
  expect(post).toHaveBeenLastCalledWith('cached', true);
  expect(terminate).toHaveBeenCalledTimes(2);
  expect(fetch).not.toHaveBeenCalled();
});

it('backfills older text indexes newest first, rebuilds a stale algorithm and skips current records', async () => {
  for (const { id } of docs) indexes.set(id, { documentId: id, pdfHash: id, algorithm: TEXT_INDEX_ALGORITHM,
    texts: new Blob([JSON.stringify(pages)]) } as TextIndexRecord);
  links.set('cached', { documentId: 'cached', algorithm: LINKS_ALGORITHM - 1 } as PaperLinksRecord);
  indexer.update({ deskOpen: true, libraryOpen: false });
  indexer.setEnabled(true);
  await advance(100);
  await advance(100);
  expect(post.mock.calls).toEqual([['open', true], ['cached', true]]);
  expect(links.get('cached')?.refs[0]?.page).toBe(22);
  indexer.update(view);
  await advance(31000);
  expect(post).toHaveBeenCalledTimes(2);
});

it('with full text off processes only the open PDF and cancels when the reader closes', async () => {
  indexer.setEnabled(false, true);
  await advance(9999);
  indexer.setEnabled(false);
  await advance(50);
  expect(read).not.toHaveBeenCalled();
  indexer.setEnabled(false, true);
  await advance(31000);
  expect([...links.keys()]).toEqual(['open']);
  expect(indexes.size).toBe(0);
  expect(readerStorage.listCachedDocumentIds).not.toHaveBeenCalled();
  expect(loadPdf).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('terminates a pending worker and ignores its late reply when the reader closes', async () => {
  const pending = worker();
  const send = vi.spyOn(pending, 'postMessage').mockImplementation(() => {});
  indexer = createTextIndexer({ idle: async () => {}, linksWorkerFactory: () => pending });
  indexer.update(view);
  indexer.setEnabled(false, true);
  await advance(10500);
  expect(send).toHaveBeenCalledOnce();
  indexer.setEnabled(false);
  await advance(10);
  expect(terminate).toHaveBeenCalledOnce();
  pending.onmessage?.(new MessageEvent('message', {
    data: { kind: 'extracted', record: { documentId: 'open' } },
  }));
  await advance(100);
  expect(links.size).toBe(0);
});

it.runIf(process.env.LEXIPDF_PERF)('times worker extraction for a 30-page document', () => {
  vi.useRealTimers();
  const lines = Array.from({ length: 8 }, (_, i) => library29[0].lines.slice(1)
    .map(line => ({ ...line, page: i + 23 }))).flat();
  const samples = Array.from({ length: 30 }, () => {
    const start = performance.now();
    const record = extractRecord({ kind: 'extract', documentId: 'perf', identity: { source: 'name' }, lines });
    const elapsed = performance.now() - start;
    expect(record.refs).toHaveLength(32);
    return elapsed;
  });
  console.info('30-page extraction max ms', Math.max(...samples));
  expect(Math.max(...samples)).toBeLessThanOrEqual(120);
});
