import type {
  AnnotationRecord, BookmarkRecord, CatalogueEngine, CatalogueKind, CatalogueRecord, DeskResult,
  GlossaryTerm, NormalizedRect, OutlineItem, PdfDocumentMeta, SearchField, SearchToken, VocabEntry,
} from '../../types';
import { readerIdle } from '../pdf/paragraphCache';
import { isAnyPaneScrolling, isAnyPaneZooming } from '../../components/viewer/scrollActivity';
import { annotationStorage, bookmarkStorage, readerStorage, subscribeDocumentRemoved, vocabStorage } from '../storage/db';
import { entryContexts, primaryContext } from '../vocab/contextsRead';
import { bm25Score, buildSnippet, matchesPhrases, matchesTerm, parseQuery, phrasePatterns } from './query';
import { searchTokens } from './tokenize';

export interface CatalogueData {
  documents?: readonly PdfDocumentMeta[];
  cachedIds?: Iterable<string>;
  annotations?: readonly AnnotationRecord[];
  vocab?: readonly VocabEntry[];
  bookmarks?: readonly BookmarkRecord[];
  deskGlossary?: readonly GlossaryTerm[];
  pdfOutlines?: Record<string, readonly OutlineItem[]>;
  records?: readonly CatalogueRecord[];
}
interface Store<T> {
  getSnapshot(): T;
  subscribe(listener: () => void): () => void;
}
interface Scope { documentId?: string; ready?: boolean }
export interface CatalogueStoreHandles {
  annotations?: Store<Scope & { annotations: readonly AnnotationRecord[] }>;
  bookmarks?: Store<Scope & { bookmarks: readonly BookmarkRecord[];
    bookmarksByDoc?: Readonly<Record<string, readonly BookmarkRecord[]>> }>;
  vocab?: Store<{ entries: readonly VocabEntry[]; ready?: boolean }>;
  reader?: Store<{
    recents: readonly PdfDocumentMeta[];
    cachedRecentIds: ReadonlySet<string>;
    state: { preferences: { glossary?: GlossaryTerm[] };
      tabs: readonly { documentId: string; runtime?: { outline: OutlineItem[] } | null }[] };
  }>;
}
export interface CatalogueOptions extends CatalogueData {
  source?: CatalogueData | (() => CatalogueData | Promise<CatalogueData>);
  stores?: CatalogueStoreHandles;
  now?: () => number;
  releaseMs?: number;
  onSlice?: (ms: number) => void;
}
type Row = CatalogueRecord & { secondary?: string };
async function readDatabase(): Promise<CatalogueData> {
  const [documents, cachedIds, annotations, vocab, bookmarks, preferences] = await Promise.all([
    readerStorage.listDocuments(), readerStorage.listCachedDocumentIds(), annotationStorage.listAll(),
    vocabStorage.list(), bookmarkStorage.listAll(), readerStorage.readPreferences(),
  ]);
  // Deleted documents can leave annotation and bookmark rows behind.
  const ids = new Set(documents.map(d => d.id));
  return { documents, cachedIds, annotations: annotations.filter(a => ids.has(a.documentId)),
    bookmarks: bookmarks.filter(b => ids.has(b.documentId)), vocab, deskGlossary: preferences?.glossary };
}

const rect = (r?: NormalizedRect): Row['rect'] => r && [r.x, r.y, r.width, r.height];
const line = (top?: number): Row['rect'] => top === undefined ? undefined : [0, top, 1, 0.04];

// One node per occurrence. Forward/back links traverse a term, reverse links
// traverse a record, so deletion costs only the number of tokens in that row.
// A negative previous link points to the owning dictionary entry at list head.
const BLOCK = 4096, STRIDE = 5;
const RECORD = 0, PREV = 1, NEXT = 2, REVERSE = 3, LENGTH = 4;
interface Field {
  name: SearchField;
  count: number;
  length: number;
  terms: Map<string, Posting>;
}
interface Posting {
  term: string;
  lemma?: string;
  field: Field;
  slot: number;
  head: number;
}
class Inverted {
  fields = new Map<SearchField, Field>();
  blocks: Int32Array[] = [];
  heads: number[] = [];
  dictionary: (Posting | undefined)[] = [undefined];
  vacancies: number[] = [];
  next = 1;
  free = 0;
  // Whitespace separates independent tokenizer runs. Cache only during construction.
  cache?: Map<string, SearchToken[]> = new Map();

  add(index: number, row: Row) {
    let head = 0;
    for (const key in row.fields) {
      const name = key as SearchField;
      const text = row.fields[name];
      if (!text) continue;
      let field = this.fields.get(name);
      if (!field) {
        field = { name, count: 0, length: 0, terms: new Map() };
        this.fields.set(name, field);
      }
      const chunks = text.split(/\s+/u);
      let length = 0;
      const before = head;
      for (const chunk of chunks) {
        if (!chunk) continue;
        const key = name === 'name' || name === 'heading' ? ' ' + chunk : chunk;
        let tokens = this.cache?.get(key);
        if (!tokens) {
          tokens = searchTokens(chunk, name);
          if (this.cache && this.cache.size < 4096) this.cache.set(key, tokens);
        }
        length += tokens.length;
        for (const { term, lemma } of tokens) {
          let posting = field.terms.get(term);
          if (!posting) {
            const slot = this.vacancies.pop() ?? this.dictionary.length;
            posting = { term, lemma, field, slot, head: 0 };
            this.dictionary[slot] = posting;
            field.terms.set(term, posting);
          }
          const node = this.free || this.next++;
          const block = this.blocks[node >>> 12] ??= new Int32Array(BLOCK * STRIDE);
          const offset = (node % BLOCK) * STRIDE;
          if (this.free) this.free = block[offset + NEXT];
          block[offset + RECORD] = index;
          block[offset + PREV] = -posting.slot;
          block[offset + NEXT] = posting.head;
          block[offset + REVERSE] = head;
          if (posting.head) this.set(posting.head, PREV, node);
          posting.head = head = node;
        }
      }
      for (let n = head; n !== before; n = this.get(n, REVERSE)) this.set(n, LENGTH, length);
      field.count++;
      field.length += length;
    }
    this.heads[index] = head;
  }

  get(n: number, column: number) { return this.blocks[n >>> 12][n % BLOCK * STRIDE + column]; }
  set(n: number, column: number, value: number) { this.blocks[n >>> 12][n % BLOCK * STRIDE + column] = value; }

  remove(index: number, row: Row) {
    for (let n = this.heads[index]; n; n = this.get(n, REVERSE)) {
      const prev = this.get(n, PREV), next = this.get(n, NEXT);
      if (prev > 0) this.set(prev, NEXT, next);
      else {
        const posting = this.dictionary[-prev]!;
        posting.head = next;
        if (!next) {
          posting.field.terms.delete(posting.term);
          this.dictionary[-prev] = undefined;
          this.vacancies.push(-prev);
        }
      }
      if (next) this.set(next, PREV, prev);
      this.set(n, NEXT, this.free);
      this.free = n;
    }
    this.heads[index] = 0;
    for (const key in row.fields) {
      const name = key as SearchField, text = row.fields[name];
      if (!text) continue;
      const field = this.fields.get(name)!;
      field.count--;
      field.length -= searchTokens(text, name).length;
    }
  }
}

function diff<T extends { id: string }>(current: Map<string, T>, items: readonly T[], put: (item: T) => void,
  drop: (id: string) => void, scope?: string) {
  const seen = new Set<string>();
  for (const item of items) {
    seen.add(item.id);
    if (current.get(item.id) !== item) put(item);
  }
  for (const [id, item] of current) {
    if (!seen.has(id) && (!scope || ('documentId' in item && item.documentId === scope))) drop(id);
  }
}

// Live mutations finish synchronously. The initial build can yield between children.
function drain(work: Generator<void>) {
  while (!work.next().done) { /* consume */ }
}

class CatalogueIndex {
  inverted = new Inverted();
  rows: (Row | undefined)[] = [];
  ids = new Map<string, number>();
  free: number[] = [];
  documents = new Map<string, PdfDocumentMeta>();
  annotations = new Map<string, AnnotationRecord>();
  vocab = new Map<string, VocabEntry>();
  bookmarks = new Map<string, BookmarkRecord>();
  glossary = new Map<string, GlossaryTerm>();
  outlines = new Map<string, readonly OutlineItem[]>();
  cachedIds = new Set<string>();

  removeRecord = (id: string) => {
    const index = this.ids.get(id);
    if (index === undefined) return;
    this.inverted.remove(index, this.rows[index]!);
    this.ids.delete(id);
    this.rows[index] = undefined;
    this.free.push(index);
  };

  upsertRecord = (row: Row) => {
    if (this.ids.has(row.id)) this.removeRecord(row.id);
    const index = this.free.pop() ?? this.rows.length;
    this.ids.set(row.id, index);
    this.rows[index] = row;
    this.inverted.add(index, row);
  };

  removeAnnotation = (id: string) => {
    this.annotations.delete(id);
    this.removeRecord('highlight:' + id);
    this.removeRecord('note:' + id);
  };

  upsertAnnotation = (a: AnnotationRecord) => {
    if (this.annotations.has(a.id)) this.removeAnnotation(a.id);
    this.annotations.set(a.id, a);
    const kind = a.kind === 'note' || a.comment.trim() ? 'note' : 'highlight';
    const fields: Row['fields'] = {};
    if (a.quote) fields.quote = a.quote;
    if (a.comment.trim()) fields.note = a.comment;
    this.upsertRecord({ id: kind + ':' + a.id, kind, fields, secondary: fields.note,
      documentId: a.documentId, page: a.pageNumber, rect: rect(a.rects[0]), colour: a.color, updatedAt: a.updatedAt });
  };

  removeVocab = (id: string) => {
    const old = this.vocab.get(id);
    if (old) entryContexts(old).forEach((c, i) => this.removeRecord(`context:${id}:${c.id || i}`));
    this.removeRecord('word:' + id);
    this.vocab.delete(id);
  };

  upsertVocab = (entry: VocabEntry) => {
    if (this.vocab.has(entry.id)) this.removeVocab(entry.id);
    this.vocab.set(entry.id, entry);
    const contexts = entryContexts(entry), main = primaryContext(contexts);
    const secondary = entry.summaryZh;
    this.upsertRecord({ id: 'word:' + entry.id, kind: 'word', fields: { word: entry.word, note: secondary },
      documentId: main?.documentId, page: main?.pageNumber, rect: rect(main?.rects?.[0]), secondary, updatedAt: entry.updatedAt });
    contexts.forEach((c, i) => {
      if (c.sentence) this.upsertRecord({ id: `context:${entry.id}:${c.id || i}`, kind: 'context',
        fields: { context: c.sentence }, documentId: c.documentId, page: c.pageNumber, rect: rect(c.rects?.[0]),
        secondary, updatedAt: c.addedAt || entry.updatedAt });
    });
  };

  removeBookmark = (id: string) => {
    this.bookmarks.delete(id);
    this.removeRecord('bookmark:' + id);
  };
  upsertBookmark = (b: BookmarkRecord) => {
    this.bookmarks.set(b.id, b);
    this.upsertRecord({ id: 'bookmark:' + b.id, kind: 'bookmark', documentId: b.documentId,
      page: b.pageNumber, fields: { bookmark: b.title }, updatedAt: b.updatedAt });
  };

  term(t: GlossaryTerm, documentId?: string, updatedAt = 0) {
    this.upsertRecord({ id: `term:${documentId ?? 'desk'}:${t.id}`, kind: 'term', documentId,
      fields: { term: [t.term, t.expansion, t.translation].filter(Boolean).join(' · ') },
      page: t.firstPage, rect: line(t.firstTop), secondary: t.expansion || t.translation, updatedAt });
  }

  *headings(id: string, items: readonly OutlineItem[], remove = false, inferred = false): Generator<void> {
    const doc = this.documents.get(id);
    const edits = inferred ? doc?.inferredOutline?.edits : undefined;
    for (const item of items) {
      const key = `heading:${id}:${item.id}`;
      if (!inferred && item.source === 'inferred') continue;
      if (remove) this.removeRecord(key);
      else {
        if (edits?.removed?.includes(item.id)) continue;
        this.upsertRecord({ id: key, documentId: id, kind: 'heading', page: item.pageNumber ?? undefined,
          rect: line(item.top), fields: { heading: edits?.renamed?.[item.id] ?? item.title },
          updatedAt: edits?.renamedAt?.[item.id] ?? doc?.lastOpenedAt ?? 0 });
      }
      yield;
      if (item.items.length) yield* this.headings(id, item.items, remove, inferred);
    }
  }

  *pdfOutline(id: string, items: readonly OutlineItem[]) {
    const old = this.outlines.get(id);
    if (old === items) return;
    if (old) yield* this.headings(id, old, true);
    if (items.length) this.outlines.set(id, items);
    else this.outlines.delete(id);
    yield* this.headings(id, items);
  }
  setPdfOutline = (id: string, items: readonly OutlineItem[]) => drain(this.pdfOutline(id, items));

  *document(doc: PdfDocumentMeta) {
    const { id, inferredOutline, glossary } = doc;
    const old = this.documents.get(id);
    this.documents.set(id, doc);
    this.upsertRecord({ id: 'document:' + id, kind: 'document', documentId: id,
      fields: { name: doc.name }, updatedAt: doc.lastOpenedAt });
    yield;
    if (old?.glossary !== glossary) {
      for (const t of old?.glossary?.items ?? []) this.removeRecord(`term:${id}:${t.id}`);
      const edits = glossary?.edits;
      for (const t of glossary?.items ?? []) {
        if (!edits?.removed?.includes(t.id)) this.term({ ...t, ...edits?.changed?.[t.id] }, id,
          edits?.changedAt?.[t.id] ?? doc.lastOpenedAt);
        yield;
      }
    }
    if (old?.inferredOutline !== inferredOutline) {
      if (old?.inferredOutline) yield* this.headings(id, old.inferredOutline.items, true, true);
      if (inferredOutline && !inferredOutline.hidden) yield* this.headings(id, inferredOutline.items, false, true);
    }
  }
  upsertDocument = (doc: PdfDocumentMeta) => drain(this.document(doc));

  removeDocument = (id: string) => {
    this.documents.delete(id);
    this.cachedIds.delete(id);
    this.outlines.delete(id);
    for (const row of this.rows) if (row?.documentId === id) this.removeRecord(row.id);
    for (const [key, a] of this.annotations) if (a.documentId === id) this.annotations.delete(key);
    for (const [key, b] of this.bookmarks) if (b.documentId === id) this.bookmarks.delete(key);
  };

  syncDocuments = (items: readonly PdfDocumentMeta[], cached?: Iterable<string>) => {
    diff(this.documents, items, this.upsertDocument, this.removeDocument);
    if (cached) this.cachedIds = new Set(cached);
  };
  syncAnnotations = (items: readonly AnnotationRecord[], scope?: string) =>
    diff(this.annotations, items, this.upsertAnnotation, this.removeAnnotation, scope);
  syncVocab = (items: readonly VocabEntry[]) => diff(this.vocab, items, this.upsertVocab, this.removeVocab);
  syncBookmarks = (items: readonly BookmarkRecord[], scope?: string) =>
    diff(this.bookmarks, items, this.upsertBookmark, this.removeBookmark, scope);
  syncGlossary = (items: readonly GlossaryTerm[]) => diff(this.glossary, items, t => {
    this.glossary.set(t.id, t);
    this.term(t);
  }, id => {
    this.glossary.delete(id);
    this.removeRecord('term:desk:' + id);
  });

  rank(text: string, now: number, kinds?: readonly CatalogueKind[]) {
    const query = parseQuery(text), patterns = phrasePatterns(query);
    const inv = this.inverted;
    const scores = new Map<number, number>();
    // Use one df for the union of all surface forms. A rare suffix or prefix
    // expansion must not get a second IDF bonus over the exact form.
    const freq = new Int32Array(this.rows.length);
    const touched: number[] = [];
    const lengths = new Int32Array(this.rows.length);
    for (const word of query.terms) {
      for (const field of inv.fields.values()) {
        touched.length = 0;
        for (const posting of field.terms.values()) {
          if (!matchesTerm(posting, word, query.prefix)) continue;
          const exact = posting.term === word.term;
          for (let n = posting.head; n; n = inv.get(n, NEXT)) {
            const i = inv.get(n, RECORD);
            if (!freq[i]) {
              touched.push(i);
              lengths[i] = inv.get(n, LENGTH);
            }
            // Sign records whether any occurrence was exact.
            freq[i] = exact || freq[i] < 0 ? -Math.abs(freq[i]) - 1 : freq[i] + 1;
          }
        }
        for (const i of touched) {
          const tf = freq[i];
          freq[i] = 0;
          if (kinds && !kinds.includes(this.rows[i]!.kind)) continue;
          const score = bm25Score(Math.abs(tf), touched.length, field.count, lengths[i],
            field.length / field.count, field.name, tf < 0);
          scores.set(i, (scores.get(i) ?? 0) + score);
        }
      }
    }
    const hits: { row: Row; recent: number; score: number }[] = [];
    for (const [index, score] of scores) {
      const row = this.rows[index]!;
      if (patterns.length && !matchesPhrases(Object.values(row.fields), patterns)) continue;
      const opened = row.documentId ? this.documents.get(row.documentId)?.lastOpenedAt : undefined;
      hits.push({ row, score, recent: Number(opened !== undefined && now - opened <= 30 * 86_400_000) });
    }
    hits.sort((a, b) => b.score - a.score || b.recent - a.recent || b.row.updatedAt - a.row.updatedAt);
    const result = ({ row, score }: typeof hits[number]): DeskResult => {
      const { id, kind, documentId, page, rect, colour, fields } = row;
      const field = (fields.quote ? 'quote' : fields.word ? 'word' : Object.keys(fields)[0]) as SearchField;
      return { key: id, kind, documentId, page, rect, colour, score,
        secondary: kind === 'note' && !fields.quote ? undefined
          : row.secondary ?? (kind === 'note' || kind === 'word' ? fields.note : undefined),
        documentName: documentId ? this.documents.get(documentId)?.name : undefined,
        cached: documentId === undefined || this.cachedIds.has(documentId),
        ...buildSnippet(fields[field] ?? '', query, 160, field) };
    };
    return { hits, result };
  }

  stats() {
    const inv = this.inverted;
    const postings = inv.blocks.length * BLOCK * STRIDE * 4;
    const slots = this.ids.size + this.documents.size + this.annotations.size + this.vocab.size
      + this.bookmarks.size + this.glossary.size + this.outlines.size + this.cachedIds.size;
    let keys = 0;
    for (const id of this.ids.keys()) keys += 24 + id.length * 2;
    for (const posting of inv.dictionary) if (posting) keys += 160 + posting.term.length * 2;
    return { records: this.ids.size, postings, mapBytes: postings + keys + slots * 48 + this.rows.length * 24 };
  }
}

type Mutations = Pick<CatalogueIndex, 'upsertRecord' | 'removeRecord' | 'upsertAnnotation' | 'removeAnnotation'
  | 'upsertVocab' | 'removeVocab' | 'upsertBookmark' | 'removeBookmark' | 'upsertDocument' | 'removeDocument'
  | 'syncDocuments' | 'syncAnnotations' | 'syncVocab' | 'syncBookmarks' | 'syncGlossary' | 'setPdfOutline'>;
export interface CatalogueUpdater extends Mutations {
  connectStores(stores: CatalogueStoreHandles): () => void;
  stats(): ReturnType<CatalogueIndex['stats']>;
}

function subscribe(index: CatalogueIndex, stores: CatalogueStoreHandles) {
  const cleanups: (() => void)[] = [];
  function watch<T>(store: Store<T> | undefined, apply: (snapshot: T, previous?: T) => void) {
    if (!store) return;
    let previous: T | undefined;
    const update = () => {
      const next = store.getSnapshot();
      apply(next, previous);
      previous = next;
    };
    cleanups.push(store.subscribe(update));
    update();
  }
  watch(stores.annotations, (s, p) => {
    if (s.ready !== false && (s.documentId || s.ready === undefined) &&
      (s.annotations !== p?.annotations || s.documentId !== p?.documentId || s.ready !== p?.ready))
      index.syncAnnotations(s.annotations, s.documentId);
  });
  watch(stores.vocab, (s, p) => {
    if (s.ready !== false && (s.entries !== p?.entries || s.ready !== p?.ready)) index.syncVocab(s.entries);
  });
  watch(stores.bookmarks, (s, p) => {
    if (s.bookmarksByDoc) {
      for (const [id, rows] of Object.entries(s.bookmarksByDoc)) {
        if (rows !== p?.bookmarksByDoc?.[id]) index.syncBookmarks(rows, id);
      }
    } else if (s.ready !== false && s.bookmarks !== p?.bookmarks) index.syncBookmarks(s.bookmarks, s.documentId);
  });
  watch(stores.reader, (s, p) => {
    if (s.recents !== p?.recents || s.cachedRecentIds !== p?.cachedRecentIds)
      index.syncDocuments(s.recents, s.cachedRecentIds);
    if (!p || s.state.preferences.glossary !== p.state.preferences.glossary)
      index.syncGlossary(s.state.preferences.glossary ?? []);
    if (s.state.tabs !== p?.state.tabs) {
      const open = new Set<string>();
      for (const t of s.state.tabs) if (t.runtime) {
        open.add(t.documentId);
        index.setPdfOutline(t.documentId, t.runtime.outline);
      }
      for (const id of index.outlines.keys()) if (!open.has(id)) index.setPdfOutline(id, []);
    }
  });
  return () => cleanups.forEach(stop => stop());
}

function idle(signal: AbortSignal) {
  if (typeof window !== 'undefined' &&
    (typeof window.requestIdleCallback === 'function' || isAnyPaneScrolling() || isAnyPaneZooming())) {
    return readerIdle(signal);
  }
  // Yield a real task on hosts without idle callbacks, independent of timer clamping.
  return new Promise<void>(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      port2.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

function* populate(index: CatalogueIndex, data: CatalogueData) {
  index.cachedIds = new Set(data.cachedIds);
  for (const doc of data.documents ?? []) yield* index.document(doc);
  for (const [id, items] of Object.entries(data.pdfOutlines ?? {})) yield* index.pdfOutline(id, items);
  for (const a of data.annotations ?? []) yield index.upsertAnnotation(a);
  for (const v of data.vocab ?? []) yield index.upsertVocab(v);
  for (const b of data.bookmarks ?? []) yield index.upsertBookmark(b);
  for (const t of data.deskGlossary ?? []) {
    index.glossary.set(t.id, t);
    yield index.term(t);
  }
  for (const r of data.records ?? []) yield index.upsertRecord(r);
}

export function createCatalogueEngine(options: CatalogueOptions = {}): CatalogueEngine & CatalogueUpdater {
  const injected = options.source ?? (Object.keys(options).some(k =>
    ['documents', 'annotations', 'vocab', 'bookmarks', 'deskGlossary', 'pdfOutlines', 'cachedIds', 'records'].includes(k))
    ? options : undefined);
  let index: CatalogueIndex | undefined;
  let controller: AbortController | undefined;
  let pending: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopRemoval: (() => void) | undefined;
  const connections = new Set<{ stores: CatalogueStoreHandles; stop?: () => void }>();
  const queue: ((i: CatalogueIndex) => void)[] = [];
  function update(fn: (i: CatalogueIndex) => void) {
    if (index) fn(index);
    else queue.push(fn);
  }
  async function build(signal: AbortSignal) {
    if (!injected) stopRemoval = subscribeDocumentRemoved(id => update(i => i.removeDocument(id)));
    const source = await (typeof injected === 'function' ? injected() : injected ?? readDatabase());
    signal.throwIfAborted();
    // Prefer hydrated snapshots to indexing the IndexedDB clones twice.
    // Subscribe after the build and reconcile any changes during the idle turns.
    const data = { ...source };
    for (const { stores } of connections) {
      const reader = stores.reader?.getSnapshot();
      const vocab = stores.vocab?.getSnapshot();
      if (reader) {
        data.documents = reader.recents;
        data.cachedIds = reader.cachedRecentIds;
        data.deskGlossary = reader.state.preferences.glossary;
      }
      if (vocab && vocab.ready !== false) data.vocab = vocab.entries;
    }
    const next = new CatalogueIndex();
    const work = populate(next, data);
    let done = false;
    while (!done) {
      await idle(signal);
      signal.throwIfAborted();
      const start = performance.now();
      do {
        done = !!work.next().done;
      } while (!done && performance.now() - start < 3.5);
      options.onSlice?.(performance.now() - start);
    }
    next.inverted.cache = undefined;
    for (const c of connections) c.stop = subscribe(next, c.stores);
    for (const change of queue.splice(0)) change(next);
    index = next;
  }
  function ready() {
    clearTimeout(timer);
    if (pending) return pending;
    controller = new AbortController();
    const { signal } = controller;
    return pending = build(signal).catch(error => {
      if (!signal.aborted) {
        pending = undefined;
        stopRemoval?.();
      }
      throw error;
    });
  }
  function connectStores(stores: CatalogueStoreHandles) {
    const connection = { stores, stop: index && subscribe(index, stores) };
    connections.add(connection);
    return () => {
      connections.delete(connection);
      connection.stop?.();
    };
  }
  if (options.stores) connectStores(options.stores);

  async function rank(text: string, signal?: AbortSignal, kinds?: readonly CatalogueKind[]) {
    signal?.throwIfAborted();
    await ready();
    signal?.throwIfAborted();
    return index!.rank(text, (options.now ?? Date.now)(), kinds);
  }
  return {
    ready, connectStores,
    stats: () => index?.stats() ?? { records: 0, postings: 0, mapBytes: 0 },
    async search(text, kinds, limit, signal) {
      const { hits, result } = await rank(text, signal, kinds);
      return hits.slice(0, Math.max(0, limit)).map(result);
    },
    async byDocument(text, signal) {
      const { hits, result } = await rank(text, signal);
      const best = new Map<string, DeskResult>();
      for (const hit of hits) {
        const id = hit.row.documentId;
        if (id && !best.has(id)) best.set(id, result(hit));
      }
      return best;
    },
    release() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const c of connections) { c.stop?.(); c.stop = undefined; }
        stopRemoval?.();
        controller?.abort();
        pending = index = undefined;
      }, options.releaseMs ?? 300_000);
    },
    upsertRecord: r => update(i => i.upsertRecord(r)),
    removeRecord: id => update(i => i.removeRecord(id)),
    upsertAnnotation: a => update(i => i.upsertAnnotation(a)),
    removeAnnotation: id => update(i => i.removeAnnotation(id)),
    upsertVocab: v => update(i => i.upsertVocab(v)),
    removeVocab: id => update(i => i.removeVocab(id)),
    upsertBookmark: b => update(i => i.upsertBookmark(b)),
    removeBookmark: id => update(i => i.removeBookmark(id)),
    upsertDocument: d => update(i => i.upsertDocument(d)),
    removeDocument: id => update(i => i.removeDocument(id)),
    syncDocuments: (docs, ids) => update(i => i.syncDocuments(docs, ids)),
    syncAnnotations: (a, id) => update(i => i.syncAnnotations(a, id)),
    syncVocab: v => update(i => i.syncVocab(v)),
    syncBookmarks: (b, id) => update(i => i.syncBookmarks(b, id)),
    syncGlossary: g => update(i => i.syncGlossary(g)),
    setPdfOutline: (id, items) => update(i => i.setPdfOutline(id, items)),
  };
}

const shared = createCatalogueEngine();
export const catalogueEngine: CatalogueEngine = shared;
export function connectCatalogueStores(stores: CatalogueStoreHandles): () => void {
  return shared.connectStores(stores);
}
