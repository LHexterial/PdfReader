import 'fake-indexeddb/auto';
import { annotationStorage, readerStorage } from '../src/core/storage/db';
import { expect, it, vi } from 'vitest';
import { budget } from './budget';
import { createCatalogueEngine } from '../src/core/search/catalogue';
import type { AnnotationRecord, CatalogueKind } from '../src/types';
import { createLibrary200, libraryNow } from './fixtures/library200';

const all: CatalogueKind[] = ['note', 'highlight', 'context', 'word', 'bookmark', 'term', 'document', 'heading'];
const queries = [
  'label', 'smoothing', 'smoothed', 'smoo', '"label smoothing"', 'attention', 'att', '校准', '误差', '校准误差',
  '机器学习', '机器', '阅读灯', 'ydd', 'zyl', 'jx', 'retrieval', 'models', 'learning', 'model training',
  'distribution', 'targets', 'baseline', 'sparse attention', 'error', 'abstract', 'metric', 'Appendix', 'LLM', 'geometry',
  '"target distribution"', 'inference', '检索', '语言模型', '视觉感知', '预测', 'algorithm', 'calibr', 'predict', 'smooth ',
  'feature', 'training', 'encoder', 'embeddings', 'attention heads', '数据', '验证', '优化', '实验', '"校准误差"',
];
it('builds and searches library200 within the time and map budgets', async () => {
  const source = createLibrary200();
  expect(new Set(source.vocab.map(v => v.normalized)).size).toBe(5000);
  expect(source.cachedIds).toHaveLength(160);
  const slices: number[] = [];
  const engine = createCatalogueEngine({ source, now: () => libraryNow, onSlice: ms => slices.push(ms) });
  const start = performance.now();
  await engine.ready();
  const build = performance.now() - start;
  const times = [];
  for (const q of queries) {
    const before = performance.now();
    await engine.search(q, all, 20);
    times.push(performance.now() - before);
  }
  times.sort((a, b) => a - b);
  const median = (times[24] + times[25]) / 2;
  // Typed blocks at byteLength + 48 B/map slot + 24 B/id header + 2 B/code unit
  // + 160 B/dictionary term + 24 B/row for index, head and free-list slots.
  const stats = engine.stats();
  console.log({ build, slices: slices.length, max: Math.max(...slices), median, p95: times[47], ...stats });
  expect(stats.records).toBe(25300);
  expect(stats.mapBytes).toBeLessThanOrEqual(8 * 1024 * 1024);
  expect(times).toHaveLength(50);
  expect(median).toBeLessThanOrEqual(budget(15));
  expect(build).toBeLessThanOrEqual(budget(200));
  expect(slices.length).toBeGreaterThan(1);
  expect(Math.max(...slices)).toBeLessThanOrEqual(budget(8));
});

const doc = { id: 'd', name: '阅读灯', numPages: 4, lastPage: 1, size: 1, lastOpenedAt: libraryNow };
const annotation: AnnotationRecord = { id: 'a', documentId: doc.id, pageNumber: 2, color: 'rose',
  kind: 'highlight', rects: [{ x: 0, y: 0.5, width: 1, height: 0.1 }], quote: 'alpha', comment: '',
  createdAt: 1, updatedAt: 1 };

it('shares a lazy build, updates annotation kinds and deletes a document', async () => {
  const source = vi.fn(() => ({ documents: [doc], cachedIds: ['d'] }));
  const engine = createCatalogueEngine({ source });
  expect(source).not.toHaveBeenCalled();
  await Promise.all([engine.ready(), engine.ready()]);
  engine.upsertAnnotation(annotation);
  const search = (q: string) => engine.search(q, all, 5);
  expect((await search('alpha'))[0]).toMatchObject({ key: 'highlight:a', cached: true, documentName: doc.name,
    page: 2, colour: 'rose', rect: [0, 0.5, 1, 0.1] });
  engine.upsertAnnotation({ ...annotation, comment: 'obsolete' });
  expect((await search('alpha')).map(r => r.key)).toEqual(['note:a']);
  engine.upsertAnnotation({ ...annotation, comment: 'replacement' });
  expect(await search('obsolete')).toEqual([]);
  expect((await search('replacement'))[0]).toMatchObject({ secondary: 'replacement', snippet: 'alpha' });
  engine.removeAnnotation('a');
  expect(await search('alpha')).toEqual([]);
  engine.upsertAnnotation(annotation);
  engine.upsertBookmark({ id: 'b', title: 'alpha', pageNumber: 3, documentId: 'd', createdAt: 1, updatedAt: 1 });
  expect((await search('ydd'))[0].marks).toEqual([[0, 3]]);
  engine.removeDocument('d');
  expect(engine.stats().records).toBe(0);
  expect(await search('alpha')).toEqual([]);
  expect(source).toHaveBeenCalledTimes(1);
});

it('maps primary and legacy contexts, edits terms and flattens visible headings', async () => {
  const engine = createCatalogueEngine({ documents: [doc] });
  await engine.ready();
  const search = (q: string) => engine.search(q, all, 10);
  const entry = { id: 'v', word: 'paper', normalized: 'paper', summaryZh: '论文', createdAt: 1, updatedAt: 3 };
  const c = { id: 'first', sentence: 'paper draft', documentName: doc.name, documentId: 'd', addedAt: 2,
    pageNumber: 1, wordStart: 0, wordLength: 5, source: 'saved' as const };
  engine.upsertVocab({ ...entry, contexts: [c, { ...c, id: 'second', pageNumber: 4, primary: true, sentence: 'paper submitted' }] });
  expect((await engine.search('论文', ['word'], 1))[0]).toMatchObject({ page: 4, secondary: '论文', snippet: 'paper' });
  expect((await search('draft'))[0]).toMatchObject({ key: 'context:v:first', page: 1, secondary: '论文' });
  engine.syncVocab([{ ...entry, contextSentence: 'legacy paper' }]);
  expect(await search('draft')).toEqual([]);
  expect((await search('legacy'))[0].key).toBe('context:v:saved:v');
  engine.removeVocab('v');
  expect(await search('paper')).toEqual([]);
  const term = { id: 't', term: 'LLM', expansion: 'language model', source: 'reader' as const };
  engine.syncGlossary([term]);
  expect((await search('LLM'))[0]).toMatchObject({ key: 'term:desk:t', cached: true });
  const item = { id: 'i', title: 'discarded', items: [], pageNumber: 3, top: 0.2 };
  const inferredOutline = { algorithm: 2, items: [item, { ...item, id: 'gone' }],
    edits: { renamed: { i: 'renamed' }, removed: ['gone'] } };
  engine.upsertDocument({ ...doc, inferredOutline, glossary: { algorithm: 1, items: [term, { ...term, id: 'gone', term: 'lost' }],
    edits: { changed: { t: { translation: '新词', firstTop: 0 } }, removed: ['gone'] } } });
  expect(await search('LLM')).toHaveLength(2);
  expect((await search('新词'))[0]).toMatchObject({ key: 'term:d:t', rect: [0, 0, 1, 0.04], secondary: 'language model' });
  expect(await search('lost')).toEqual([]);
  expect(await search('discarded')).toEqual([]);
  expect((await search('renamed'))[0].rect).toEqual([0, 0.2, 1, 0.04]);
  engine.setPdfOutline('d', [{ ...item, id: 'root', title: 'root', items: [{ ...item, id: 'nested', title: 'child' }] }]);
  engine.upsertDocument({ ...doc, inferredOutline: { ...inferredOutline, hidden: true } });
  expect(await search('renamed')).toEqual([]);
  expect((await search('child'))[0].key).toBe('heading:d:nested');
  engine.removeDocument('d');
  expect((await search('LLM')).map(r => r.key)).toEqual(['term:desk:t']);
  expect(engine.stats().records).toBe(1);
});

it('keeps the best hit per document and respects cancellation', async () => {
  const engine = createCatalogueEngine({ annotations: [annotation,
    { ...annotation, id: 'b', documentId: 'other' }, { ...annotation, id: 'c', kind: 'note', quote: '', comment: 'alpha' }] });
  const best = await engine.byDocument('alpha');
  expect(best.size).toBe(2);
  expect(best.get('d')).toMatchObject({ key: 'note:c', snippet: 'alpha', secondary: undefined });
  expect(best.get('other')?.key).toBe('highlight:b');
  await expect(engine.byDocument('alpha', AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
  await expect(engine.search('alpha', all, 1, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
});

it('diffs only the ready document and detaches live handles', async () => {
  const engine = createCatalogueEngine({ annotations: [annotation, { ...annotation, id: 'b', documentId: 'other' }] });
  let state = { documentId: 'd', ready: false, annotations: [] as AnnotationRecord[] };
  const listeners = new Set<() => void>();
  const disconnect = engine.connectStores({ annotations: {
    getSnapshot: () => state, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  } });
  const hits = () => engine.search('alpha', all, 10);
  expect(await hits()).toHaveLength(2);
  state = { ...state, ready: true, annotations: [{ ...annotation, comment: 'change' }] };
  listeners.forEach(fn => fn());
  expect(await engine.search('change', all, 10)).toHaveLength(1);
  state = { ...state, annotations: [] };
  listeners.forEach(fn => fn());
  expect((await hits()).map(r => r.documentId)).toEqual(['other']);
  disconnect();
  expect(listeners.size).toBe(0);
});

it('cancels release on reuse and rebuilds after five minutes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const source = vi.fn(() => ({ annotations: [annotation] }));
    const engine = createCatalogueEngine({ source });
    await engine.ready();
    engine.release();
    vi.advanceTimersByTime(299999);
    await engine.ready();
    vi.advanceTimersByTime(300000);
    expect(engine.stats().records).toBe(1);
    engine.release();
    vi.advanceTimersByTime(299999);
    expect(engine.stats().records).toBe(1);
    vi.advanceTimersByTime(1);
    expect(engine.stats().mapBytes).toBe(0);
    await engine.ready();
    expect(engine.stats().records).toBe(1);
    expect(source).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it('loads IndexedDB and follows committed removals', async () => {
  await readerStorage.saveDocument(doc, new Uint8Array([1]));
  await annotationStorage.save(annotation);
  const engine = createCatalogueEngine({ releaseMs: 0 });
  expect((await engine.search('alpha', all, 1))[0].cached).toBe(true);
  await readerStorage.removeDocument('d');
  expect(engine.stats().records).toBe(0);
  engine.release();
});
