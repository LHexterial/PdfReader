// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup,
} from '../src/core/storage/backup';
import { clozeRotationStorage, getDatabase, knownWordsStorage, readerStorage, vocabStorage } from '../src/core/storage/db';
import { mergeWorkspaceSnapshots } from '../src/core/storage/syncMerge';
import { serializeSyncSnapshot } from '../src/core/sync/types';
import { entryContexts, primaryContext, withContexts } from '../src/core/vocab/contextsRead';
import { contextKey, mergeContexts, mergeGlossary, mergeKnownWords } from '../src/core/vocab/mergePhase22';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import type { DocumentGlossary, KnownWordRecord, PdfDocumentMeta, VocabContext, VocabEntry, WorkspaceBackupV1 } from '../src/types';

vi.mock('../src/core/pdf/loadPdf', () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 1, getOutline: async () => [], getPage: async () => ({
        getViewport: () => ({ width: 500, height: 700, rotation: 0 }),
      }),
    }),
    destroy: vi.fn(async () => undefined),
  }),
}));

beforeEach(async () => {
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings'), db.clear('vocab')]);
});

const entry: VocabEntry = {
  id: 'e', word: 'Desk', normalized: 'desk', summaryZh: '书桌', contextSentence: 'My DESK.',
  createdAt: 1, updatedAt: 2, documentId: 'a', documentName: 'A', pageNumber: 1,
  rects: [{ x: 0, y: 0, height: 0.1, width: 0.1 }],
};
const saved = entryContexts(entry)[0];
const seen: VocabContext = { ...saved, id: 'b', documentId: 'b', sentence: 'The desk.', source: 'seen', primary: false, addedAt: 5 };
const word: KnownWordRecord = { lemma: 'desk', at: 1, source: 'reader' };
const term = { id: 't', term: 'LLM', source: 'detected' as const };
const glossary: DocumentGlossary = { algorithm: 1, items: [term] };
const doc: PdfDocumentMeta = {
  id: 'a', name: 'A', lastOpenedAt: 1, size: 4, numPages: 1, lastPage: 1, glossary,
  level: { coverage: 1, band: 'easy', computedAt: 1, knownVersion: 3, tier: 'gre', sampled: false, hardWords: [], recognised: 500 },
};
function snapshot(data: Partial<WorkspaceBackupV1['data']>): WorkspaceBackupV1 {
  return {
    version: 1, format: 'lexipdf-workspace-backup', appVersion: '0.13.0', exportedAt: 2, includesApiKey: false,
    data: { documents: [], vocab: [], annotations: [], ...data },
  };
}

it('reads legacy sentences without mutation and mirrors the selected primary', () => {
  expect(saved).toMatchObject({ wordStart: 3, wordLength: 4, source: 'saved', primary: true });
  expect(entryContexts(entry)[0].id).toBe(saved.id);
  expect(entryContexts({ ...entry, word: 'desks' })[0].wordStart).toBe(3);
  expect(entryContexts({ ...entry, contextSentence: 'Other.' })[0].wordStart).toBe(-1);
  expect(entryContexts({ ...entry, contextSentence: undefined })).toEqual([]);
  expect(entry).not.toHaveProperty('contexts');
  const list = [seen, saved];
  expect(entryContexts(withContexts(entry, list))).toBe(list);
  expect(primaryContext(list)).toBe(saved);
  expect(withContexts(entry, [seen])).toEqual({ ...entry, contexts: [seen], contextSentence: seen.sentence });
  expect(withContexts(entry, []).contextSentence).toBeUndefined();
});

it('orders protected contexts and deduplicates by sentence before cutting to five', () => {
  expect(contextKey('  MY  42 desk。')).toBe('my desk');
  const others = ['One', 'Two', 'Three', 'Four'].map((sentence, i) => ({ ...seen, sentence, addedAt: 10 + i }));
  const manual = { ...seen, source: 'manual' as const, sentence: 'Manual' };
  const newer = { ...seen, primary: true };
  const result = mergeContexts([saved, ...others], [manual, newer, { ...seen, sentence: 'My desk!' }]);
  expect(result.map((c) => c.sentence)).toEqual(['The desk.', 'Manual', 'My DESK.', 'Four', 'Three']);
  expect(result.filter((c) => c.primary)).toEqual([newer]);
  expect(mergeContexts([seen], [{ ...seen, addedAt: 8 }])[0].addedAt).toBe(8);
  expect(saved.primary).toBe(true);
});

it('commutes for both merges across 200 seeded pairs with ties and collisions', () => {
  let seed = 2201;
  const random = (limit: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * limit);
  };
  const contexts = () => Array.from({ length: random(9) }, () => ({
    ...seen, sentence: String.fromCharCode(97 + random(8)) + ' desk' + random(3), id: String(random(4)),
    primary: random(4) === 0, addedAt: random(5), source: (['saved', 'seen', 'manual', 'lookup'] as const)[random(4)],
  }));
  const words = () => Array.from({ length: random(9) }, () => ({
    ...word, lemma: ['desk', 'book', 'pen'][random(3)], at: random(5), removedAt: random(2) ? random(6) : undefined,
  }));
  for (let i = 0; i < 200; i++) {
    const [a, b, x, y] = [contexts(), contexts(), words(), words()] as const;
    expect(mergeContexts(a, b)).toEqual(mergeContexts(b, a));
    expect(mergeKnownWords(x, y)).toEqual(mergeKnownWords(y, x));
  }
});

it('merges detections by algorithm then open time and resolves reader edits and removals per id', () => {
  const reader = { ...term, id: 'r', source: 'reader' as const };
  const a = { ...glossary, items: [term, reader], edits: {
    changed: { t: { translation: 'old' } }, changedAt: { t: 1, r: 3 }, removed: ['t', 'r', 'x'],
  } };
  const b = { algorithm: 2, items: [{ ...term, expansion: 'new' }], edits: {
    changed: { t: { translation: 'new' }, r: { term: 'reader' } }, changedAt: { t: 2, r: 2 },
  } };
  const result = mergeGlossary(a, b, 10, 1);
  expect(result).toEqual(mergeGlossary(b, a, 1, 10));
  expect(result?.items).toEqual([b.items[0], { ...reader, term: 'reader' }]);
  expect(result?.edits?.removed).toEqual(['r', 'x']);
  expect(result?.edits?.changed?.t.translation).toBe('new');
  expect(mergeGlossary(a, { ...b, algorithm: 1 }, 10, 1)?.items[0]).toEqual(term);
  expect(mergeGlossary(undefined, b, 1, 2)).toBe(b);
});

it('sanitises both settings maps on read and write and honours newer known-word removals', async () => {
  await knownWordsStorage.put({ desk: word, 字: { ...word, lemma: '字' }, bad: { ...word, lemma: 'bad', at: Infinity } });
  await clozeRotationStorage.put({ e: 'c', empty: '' });
  const db = await getDatabase();
  expect(await db.get('settings', 'knownWords')).toEqual({ desk: word });
  expect(await db.get('settings', 'clozeRotation')).toEqual({ e: 'c' });
  await db.put('settings', { desk: { ...word, removedAt: NaN } }, 'knownWords');
  await db.put('settings', { e: '', other: 'c' }, 'clozeRotation');
  expect(await knownWordsStorage.get()).toEqual({});
  expect(await clozeRotationStorage.get()).toEqual({ other: 'c' });
  const removed = { ...word, removedAt: 5 };
  expect(mergeKnownWords([removed], [{ ...word, at: 4 }])).toEqual([removed]);
  expect(mergeKnownWords([removed], [{ ...word, at: 6 }])).toEqual([{ ...word, at: 6 }]);
});

it('unlinks only matching contexts in the document deletion transaction', async () => {
  await readerStorage.saveDocument(doc, new Uint8Array([1]));
  await vocabStorage.save(withContexts(entry, [saved, seen]));
  const tx = vi.spyOn(IDBDatabase.prototype, 'transaction');
  try {
    await readerStorage.removeDocument('a');
    expect(tx).toHaveBeenCalledWith(expect.arrayContaining(['documents', 'documentBlobs', 'vocab']), 'readwrite');
  } finally { tx.mockRestore(); }
  const { documentId: _, rects: _rects, ...unlinked } = saved;
  expect((await vocabStorage.get('e'))?.contexts).toStrictEqual([unlinked, seen]);
  expect(await readerStorage.getDocument('a')).toBeUndefined();
  expect(await readerStorage.getDocumentBytes('a')).toBeUndefined();
});

it('patches the open document, recents and queued storage and removes level on null', async () => {
  const { result, unmount } = renderHook(useReaderStore, { wrapper: ReaderProvider });
  try {
    const file = new File(['test'], 'test.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new Uint8Array([1]).buffer });
    await act(async () => result.current.openFiles([file]));
    const id = result.current.state.opened!.docMeta.id;
    act(() => {
      result.current.patchDocumentMeta(id, { level: doc.level });
      result.current.patchDocumentMeta(id, { glossary });
    });
    expect(result.current.state.opened?.docMeta).toMatchObject({ glossary, level: doc.level });
    expect(result.current.recents[0]).toMatchObject({ glossary, level: doc.level });
    await waitFor(async () => expect(await readerStorage.getDocument(id)).toMatchObject({ glossary, level: doc.level }));
    act(() => result.current.patchDocumentMeta(id, { level: null }));
    expect(result.current.state.opened?.docMeta).not.toHaveProperty('level');
    expect(result.current.recents[0]).not.toHaveProperty('level');
    await waitFor(async () => expect(await readerStorage.getDocument(id)).not.toHaveProperty('level'));
  } finally { unmount(); }
});

it('imports v0.11 and v0.12 records and preserves the primary for a v0.12 reader', async () => {
  for (const appVersion of ['0.11.0', '0.12.0']) {
    await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify({ ...snapshot({ vocab: [entry] }), appVersion })), 'replace');
    expect(await vocabStorage.get('e')).toEqual(entry);
  }
  await vocabStorage.save({ ...entry, contexts: [seen] });
  const parsed = JSON.parse(JSON.stringify(await createWorkspaceBackup()));
  delete parsed.data.knownWords;
  delete parsed.data.vocab[0].contexts;
  expect(parsed.data.vocab[0].contextSentence).toBe(seen.sentence);
});

it('strips every level and local rotation from backup and sync while preserving local levels on sync', async () => {
  await readerStorage.replaceDocuments([doc, { ...doc, id: 'b' }]);
  await clozeRotationStorage.put({ e: 'c' });
  const remote = snapshot({ documents: [{ ...doc, id: 'c' }, { ...doc, lastOpenedAt: 3 }] });
  const backup = await createWorkspaceBackup();
  const sync = await applyWorkspaceSync(remote, 4);
  for (const item of [backup, sync.snapshot, JSON.parse(serializeSyncSnapshot(remote)), mergeWorkspaceSnapshots(backup, remote)]) {
    expect(item.data).not.toHaveProperty('clozeRotation');
    for (const meta of item.data.documents) expect(meta).not.toHaveProperty('level');
  }
  expect((await readerStorage.getDocument('a'))?.level).toEqual(doc.level);
  expect((await readerStorage.getDocument('b'))?.level).toEqual(doc.level);
  expect((await readerStorage.getDocument('c'))?.level).toBeUndefined();
  expect(await clozeRotationStorage.get()).toEqual({ e: 'c' });
});

it('round-trips two v0.13 profiles through backup, restore and sync', async () => {
  await vocabStorage.save(withContexts(entry, [saved]));
  await knownWordsStorage.put({ desk: word });
  await readerStorage.replaceDocuments([doc]);
  const profile = snapshot({
    vocab: [withContexts({ ...entry, id: 'other', updatedAt: 3 }, [seen])],
    documents: [{ ...doc, glossary: { ...glossary, algorithm: 2 } }],
    readerPreferences: { ...DEFAULT_PREFERENCES, glossary: [term] }, knownWords: [{ ...word, removedAt: 3 }],
  });
  const local = await createWorkspaceBackup();
  await restoreWorkspaceBackup(profile, 'merge');
  const merged = await createWorkspaceBackup();
  expect(merged.data.vocab[0].contexts).toMatchObject([{ id: saved.id }, { id: seen.id }]);
  expect(merged.data.knownWords).toEqual(profile.data.knownWords);
  expect(merged.data.documents[0].glossary?.algorithm).toBe(2);
  expect(merged.data.readerPreferences).toMatchObject({ glossary: [term], vocabulary: DEFAULT_PREFERENCES.vocabulary });
  await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify(local)), 'replace');
  const { snapshot: synced } = await applyWorkspaceSync({ ...profile, exportedAt: Date.now() + 100 }, Date.now());
  expect(synced.data.vocab[0]).toMatchObject({ id: 'other', contextSentence: saved.sentence });
  expect(synced.data.vocab[0].contexts).toHaveLength(2);
  expect(synced.data.knownWords).toEqual(profile.data.knownWords);
  expect((await knownWordsStorage.get()).desk.removedAt).toBe(3);
  expect(synced.data.documents[0].glossary?.algorithm).toBe(2);
});

it('bounds imported text and preferences and discards malformed fields', async () => {
  const long = 'z'.repeat(500);
  const item = { ...term, term: long, expansion: long, translation: long };
  const raw = snapshot({
    documents: [{ ...doc, glossary: { ...glossary, items: [item], edits: { changed: { t: item }, changedAt: { t: Infinity } } } }],
    readerPreferences: { ...DEFAULT_PREFERENCES, glossary: Array(201).fill(item) },
    vocab: [{ ...entry, lemma: '字', contexts: [{ ...saved, sentence: long, wordStart: 499 }, { ...seen, addedAt: NaN }] }],
    knownWords: [word, { ...word, lemma: '字' }, { ...word, lemma: long }],
  });
  const { data } = parseWorkspaceBackup(JSON.stringify(raw));
  expect(data.knownWords).toEqual([word]);
  expect(data.vocab[0]).not.toHaveProperty('lemma');
  expect(data.vocab[0].contexts).toHaveLength(1);
  expect(data.vocab[0].contextSentence).toHaveLength(400);
  expect(data.vocab[0].contexts?.[0].wordStart).toBe(-1);
  expect(data.documents[0].glossary?.edits?.changedAt).toEqual({});
  expect(data.documents[0].glossary?.edits?.changed?.t.translation).toHaveLength(80);
  expect(data.documents[0].glossary?.items[0].expansion).toHaveLength(160);
  expect(data.readerPreferences?.glossary).toHaveLength(200);
  await readerStorage.writePreferences(raw.data.readerPreferences!);
  const prefs = await readerStorage.readPreferences();
  expect(prefs?.glossary).toHaveLength(200);
  expect(prefs?.glossary?.[0].term).toHaveLength(80);
});

it('keeps a legacy sentence and source name after deleting its PDF', async () => {
  await vocabStorage.save({ ...entry, contexts: undefined });
  await readerStorage.removeDocument('a');
  const record = (await vocabStorage.get(entry.id))!;
  expect(record.documentId).toBeUndefined();
  expect(record.rects).toBeUndefined();
  const [context] = entryContexts(record);
  expect(context).toMatchObject({ sentence: entry.contextSentence, documentName: 'A', pageNumber: 1 });
  expect(context.documentId).toBeUndefined();
  expect(context.rects).toBeUndefined();
});

it('retains glossary and level when re-saving metadata without them', async () => {
  const bytes = new Uint8Array([1]);
  await readerStorage.saveDocument(doc, bytes);
  await readerStorage.saveDocument({ ...doc, name: 'Updated', glossary: undefined, level: undefined }, bytes);
  expect(await readerStorage.getDocument(doc.id)).toMatchObject({ name: 'Updated', glossary, level: doc.level });
});
