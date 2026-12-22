import { LOOKUP_HISTORY_CAP, LOOKUP_HISTORY_DAYS } from '../phase28Contracts';
import type { LookupRecord, LookupSource, ShouldRecordLookup } from '../phase28Contracts';
import type { NormalizedRect, SelectionPayload, TranslationResult } from '../../types';
import { getDatabase } from './db';

/*
 * Device-local lookup history (brief R19, R20, §3.3): the settings key `lookupHistory`, never synced, and in backups
 * only with reading statistics. The caps hold on every write, and writes are coalesced to one per 2 s, so a burst of
 * lookups costs one IndexedDB write. Recording is the translation store's job (WP11), not components'.
 */

export const LOOKUP_WRITE_INTERVAL_MS = 2000;
const DAY_MS = 86_400_000;
const SURFACE_MAX = 64;
const SENTENCE_MAX = 240;
const SOURCES: readonly LookupSource[] = ['dictionary', 'online', 'ai'];

const MAX_WORDS = 4;
const MAX_HAN = 8;

/**
 * A term, not a passage: at most 64 characters, at most 4 space-separated words, at most 8 Han characters in all,
 * and no sentence break inside. Mixed terms such as "GPU 加速" or "Transformer 模型" count, as bilingual papers use
 * them; a Chinese clause or an English sentence doesn't.
 */
export const shouldRecordLookup: ShouldRecordLookup = (cleanedText) => {
  const text = cleanedText.trim();
  // Numbers and symbols are not terms.
  if (!/\p{L}/u.test(text)) return false;
  if (text.length > SURFACE_MAX || text.split(/\s+/).length > MAX_WORDS) return false;
  if ((text.match(/\p{Script=Han}/gu)?.length ?? 0) > MAX_HAN) return false;
  // Full-width marks end a Chinese sentence anywhere; ASCII ones only when more text follows ("e.g." is fine).
  return !/[。！？；]|[.!?;]\s+\S/u.test(text);
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

function cleanRect(raw: unknown): NormalizedRect | undefined {
  if (!isObject(raw)) return undefined;
  const { x, y, width, height } = raw;
  return [x, y, width, height].every((n) => typeof n === 'number' && n >= 0 && n <= 1)
    ? { x: x as number, y: y as number, width: width as number, height: height as number } : undefined;
}

function cleanRecord(raw: unknown): LookupRecord | undefined {
  if (!isObject(raw)) return undefined;
  const { id, term, surface, documentId, documentName, page, source, count, firstAt, lastAt } = raw;
  if (typeof id !== 'string' || !/^l_[0-9a-z]{10}$/.test(id) || !isText(term) || !isText(surface) || !isText(documentId)
    || typeof documentName !== 'string' || !Number.isInteger(page) || (page as number) < 1
    || !SOURCES.includes(source as LookupSource) || !Number.isInteger(count) || (count as number) < 1
    || !isTime(firstAt) || !isTime(lastAt) || firstAt > lastAt) return undefined;
  const rect = cleanRect(raw.rect);
  const sentence = isText(raw.sentence) ? raw.sentence.slice(0, SENTENCE_MAX) : undefined;
  return {
    id, term, surface: surface.normalize('NFKC').slice(0, SURFACE_MAX), documentId, documentName, page: page as number,
    ...(rect ? { rect } : {}), ...(sentence ? { sentence } : {}),
    source: source as LookupSource, count: count as number, firstAt, lastAt,
  };
}

const byRecency = (a: LookupRecord, b: LookupRecord) => b.lastAt - a.lastAt || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0);

/** Valid records, one per term, newest first, none older than 180 days, at most 500. */
export function sanitizeLookups(raw: unknown, now = Date.now()): LookupRecord[] {
  if (!Array.isArray(raw)) return [];
  return mergeLookups(raw.flatMap((item) => cleanRecord(item) ?? []), [], now);
}

/** One record per term: the newer lookup's fields, its sentence if it has one, the larger count and the first time. */
function combine(a: LookupRecord, b: LookupRecord): LookupRecord {
  const [older, newer] = b.lastAt > a.lastAt || (b.lastAt === a.lastAt && b.count > a.count) ? [a, b] : [b, a];
  const sentence = newer.sentence ?? older.sentence;
  return {
    ...newer, id: older.firstAt <= newer.firstAt ? older.id : newer.id,
    ...(sentence ? { sentence } : {}),
    count: Math.max(a.count, b.count), firstAt: Math.min(a.firstAt, b.firstAt),
  };
}

export function mergeLookups(a: readonly LookupRecord[], b: readonly LookupRecord[], now = Date.now()): LookupRecord[] {
  const byTerm = new Map<string, LookupRecord>();
  for (const record of [...a, ...b]) {
    const previous = byTerm.get(record.term);
    byTerm.set(record.term, previous ? combine(previous, record) : record);
  }
  const oldest = now - LOOKUP_HISTORY_DAYS * DAY_MS;
  return [...byTerm.values()].filter((record) => record.lastAt >= oldest).sort(byRecency).slice(0, LOOKUP_HISTORY_CAP);
}

function newId() {
  return 'l_' + Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => (n % 36).toString(36)).join('');
}

export interface LookupInput {
  term: string;
  surface: string;
  documentId: string;
  documentName: string;
  page: number;
  rect?: NormalizedRect;
  sentence?: string;
  source: LookupSource;
}

/** One key per term, so "Robust", "robust," and a line-wrapped phrase share a record. */
export function lookupTerm(text: string) {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim()
    .replace(/^["'“‘([{«]+|["'”’)\]}».,!?;:，。；：！？、]+$/g, '').toLowerCase();
}

/*
 * *Keep lookup history*. It stays on this device, like the history: were it a synced preference, another device could
 * switch recording back on here.
 */
const KEEP_KEY = 'lexipdf-keep-lookups';
let keepFallback = true;
const keepListeners = new Set<() => void>();

export const lookupKeeping = {
  get(): boolean {
    try {
      return localStorage.getItem(KEEP_KEY) !== 'off';
    } catch { return keepFallback; }
  },
  set(keep: boolean) {
    keepFallback = keep;
    try {
      if (keep) localStorage.removeItem(KEEP_KEY);
      else localStorage.setItem(KEEP_KEY, 'off');
    } catch { /* The choice holds for this session. */ }
    for (const listener of [...keepListeners]) listener();
  },
  subscribe(listener: () => void) {
    keepListeners.add(listener);
    return () => { keepListeners.delete(listener); };
  },
};

const RESULT_SOURCE: Partial<Record<TranslationResult['source'], LookupSource>> = {
  offline: 'dictionary', 'custom-dict': 'dictionary', 'online-dict': 'online', 'online-mt': 'online', ai: 'ai',
};

const recorded = new WeakSet<SelectionPayload>();
/** Whether this selection's lookup is already counted. */
export const isRecorded = (selection: SelectionPayload) => recorded.has(selection);

/** Records a page selection's lookup if it is a term and the reader keeps a history (R19). */
export async function recordSelection(
  selection: SelectionPayload, result: TranslationResult, document: { id: string; name: string },
) {
  const source = RESULT_SOURCE[result.cachedSource ?? result.source];
  const term = lookupTerm(result.cleanedText);
  if (!source || !term || !lookupKeeping.get() || !shouldRecordLookup(result.cleanedText)) return;
  await lookupHistory.record({
    term, surface: result.cleanedText.replace(/\s+/g, ' ').trim(), documentId: document.id, documentName: document.name,
    page: selection.pageNumber, rect: selection.normalizedRects[0], sentence: selection.contextSentence, source,
  });
  recorded.add(selection);
}

type Listener = (records: readonly LookupRecord[]) => void;
const listeners = new Set<Listener>();
let cache: LookupRecord[] | undefined;
let loading: Promise<LookupRecord[]> | undefined;
/** Changes since the last write that storage must not bring back: removed ids, and a clear's time. */
let removed = new Set<string>();
let clearedAt: number | undefined;
let dirty = false;
/** What storage held when this tab last read or wrote it: each term and its last lookup. */
let base = new Map<string, number>();
const remember = (records: readonly LookupRecord[]) => { base = new Map(records.map(({ term, lastAt }) => [term, lastAt])); };
let lastWrite = -Infinity;
let timer: ReturnType<typeof setTimeout> | undefined;
let writing: Promise<void> = Promise.resolve();
let flushOnHide = false;

function load(): Promise<LookupRecord[]> {
  if (cache) return Promise.resolve(cache);
  loading ??= getDatabase().then((db) => db.get('settings', 'lookupHistory'))
    // Without storage the history lasts for the session. A later write merges with whatever is stored.
    .catch(() => undefined).then((raw) => {
    if (!cache) remember(cache = sanitizeLookups(raw));
    return cache;
  }).finally(() => { loading = undefined; });
  return loading;
}

function changed(records: LookupRecord[]) {
  cache = mergeLookups(records, []);
  for (const listener of [...listeners]) listener(cache);
  dirty = true;
  if (!flushOnHide && typeof window !== 'undefined') {
    flushOnHide = true;
    window.addEventListener('pagehide', () => { void lookupHistory.flush(); });
  }
  if (timer !== undefined) return;
  const wait = lastWrite + LOOKUP_WRITE_INTERVAL_MS - Date.now();
  if (wait <= 0) void write();
  else timer = setTimeout(() => { void write(); }, wait);
}

/**
 * Reads what another tab may have stored and keeps it, unless this tab removed or cleared it since. The other way
 * round, a record this tab hasn't touched that storage no longer has was removed or cleared in another tab.
 */
function write(): Promise<void> {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  if (!dirty || !cache) return writing;
  // Taken now, not when the queued write runs, so a burst in one tick still writes once.
  dirty = false;
  lastWrite = Date.now();
  const records = cache;
  const gone = removed;
  const cleared = clearedAt;
  removed = new Set();
  clearedAt = undefined;
  writing = writing.then(async () => {
    const tx = (await getDatabase()).transaction('settings', 'readwrite');
    const store = tx.objectStore('settings');
    const raw = sanitizeLookups(await store.get('lookupHistory'));
    const there = new Set(raw.map(({ term }) => term));
    const kept = records.filter(({ term, lastAt }) => there.has(term) || base.get(term) !== lastAt);
    const stored = raw.filter((record) => !gone.has(record.id) && (cleared === undefined || record.lastAt > cleared));
    const merged = mergeLookups(stored, kept);
    await Promise.all([store.put(merged, 'lookupHistory'), tx.done]);
    remember(merged);
    if (cache !== records) return;
    cache = merged;
    // Another tab's changes came in with this write.
    if (merged.length !== records.length || merged.some(({ term, count }, i) => term !== records[i].term || count !== records[i].count)) {
      for (const listener of [...listeners]) listener(cache);
    }
  }).catch(() => { /* Lookup history is optional: a failed write leaves the reader unaffected. */ });
  return writing;
}

export const lookupHistory = {
  /** Newest first. */
  async list(): Promise<LookupRecord[]> {
    return [...await load()];
  },
  /** Records a lookup, merging a repeat of the same term into its record. Returns the stored record. */
  async record(input: LookupInput, now = Date.now()): Promise<LookupRecord> {
    const records = await load();
    const sentence = isText(input.sentence) ? input.sentence.slice(0, SENTENCE_MAX) : undefined;
    const fresh: LookupRecord = {
      id: newId(), term: input.term, surface: input.surface.normalize('NFKC').slice(0, SURFACE_MAX),
      documentId: input.documentId, documentName: input.documentName, page: input.page,
      ...(input.rect ? { rect: input.rect } : {}), ...(sentence ? { sentence } : {}),
      source: input.source, count: 1, firstAt: now, lastAt: now,
    };
    const previous = records.find((record) => record.term === input.term);
    const kept = sentence ?? previous?.sentence;
    const next: LookupRecord = previous ? {
      ...fresh, id: previous.id, ...(kept ? { sentence: kept } : {}),
      count: previous.count + 1, firstAt: Math.min(previous.firstAt, now),
    } : fresh;
    changed([next, ...records.filter((record) => record !== previous)]);
    return next;
  },
  /** Removing and clearing write at once: closing the tab right after must not bring anything back. */
  async remove(id: string): Promise<void> {
    const records = await load();
    if (!records.some((record) => record.id === id)) return;
    removed.add(id);
    changed(records.filter((record) => record.id !== id));
    await write();
  },
  async clear(now = Date.now()): Promise<void> {
    await load();
    clearedAt = now;
    removed.clear();
    changed([]);
    await write();
  },
  /** Restores a backup's lookups: merged with these by term, or replacing them. */
  async restore(records: readonly LookupRecord[], mode: 'merge' | 'replace', now = Date.now()): Promise<void> {
    const current = await load();
    if (mode === 'replace') {
      clearedAt = now;
      removed = new Set(current.map((record) => record.id));
    }
    changed(mode === 'replace' ? [...records] : mergeLookups(current, records, now));
    await write();
  },
  /** Shows what other tabs changed. Does nothing while this tab has a change of its own to write: that merges. */
  async refresh(): Promise<void> {
    if (!cache || dirty) return;
    await writing;
    const before = cache;
    const stored = sanitizeLookups(await (await getDatabase()).get('settings', 'lookupHistory'));
    if (dirty || cache !== before || JSON.stringify(stored) === JSON.stringify(before)) return;
    remember(cache = stored);
    for (const listener of [...listeners]) listener(cache);
  },
  /** The records in memory, if storage has been read. */
  peek(): readonly LookupRecord[] | undefined {
    return cache;
  },
  /** Writes a pending change now. */
  flush(): Promise<void> {
    return write();
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
