// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { StrictMode } from 'react';
import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { getDatabase, readerStorage, vocabStorage } from '../src/core/storage/db';
import { entryContexts, primaryContext } from '../src/core/vocab/contextsRead';
import { getGlossExposureSnapshot, resetGlossExposureForTests } from '../src/store/glossExposure';
import { createHistoryStore } from '../src/store/useHistoryStore';
import { ReaderContext, type ReaderStoreValue } from '../src/store/useReaderStore';
import { createTranslationStore } from '../src/store/useTranslationStore';
import { createVocabStore, notifyLookupContext, useVocabActions, VocabProvider } from '../src/store/useVocabStore';
import { emitSavedGlossSeen } from '../src/store/wordMarkSources';
import type { SelectionPayload } from '../src/types';

vi.mock('../src/core/translation/router', () => ({
  TranslationRouter: class { cancel() {} setCustomCount() {} async translate() { return { text: 'Desk' }; } },
}));

const rects = [{ x: 0.3, y: 0.1, width: 0.1, height: 0.05 }];
const draft = { word: 'Desk', summaryZh: '书桌', contextSentence: 'My desk.', pageNumber: 2,
  documentId: 'a', documentName: 'A.pdf', rects };
const selection: SelectionPayload = {
  text: 'Desk', cleanedText: 'Desk', contextSentence: 'A desk stood by the window.', pageNumber: 3,
  normalizedRects: rects, isSingleWord: true, anchorRect: new DOMRect(),
};
const seen = { normalized: 'desk', documentId: 'c', pageNumber: 4, rects,
  sentence: 'Both desks were painted red.', wordStart: 5, wordLength: 5 };

beforeEach(async () => {
  await (await getDatabase()).clear('vocab');
  resetGlossExposureForTests();
});

it('captures through select and the seen bus once per mount without changing exposure counting', async () => {
  const docMeta = { id: 'b', name: 'B.pdf' };
  const reader = { state: { opened: { docMeta }, tabs: [{ documentId: 'b', docMeta }] },
    recents: [{ id: 'c', name: 'C.pdf' }] } as ReaderStoreValue;
  const { result, unmount } = renderHook(useVocabActions, {
    wrapper: ({ children }) => <StrictMode><ReaderContext.Provider value={reader}>
      <VocabProvider>{children}</VocabProvider>
    </ReaderContext.Provider></StrictMode>,
  });
  const store = result.current;
  await store.load();
  notifyLookupContext(selection);
  await store.toggle(draft);
  const entry = store.getSnapshot().entries[0];
  expect(entry.contexts).toEqual([expect.objectContaining({
    source: 'saved', primary: true, documentId: 'a', documentName: 'A.pdf', pageNumber: 2,
    sentence: draft.contextSentence, wordStart: 3, wordLength: 4, rects,
  })]);
  resetGlossExposureForTests({ desk: { count: 3, lastCountedDay: '2020-02-02' } });
  createTranslationStore().select(selection);
  emitSavedGlossSeen(seen);
  emitSavedGlossSeen({ ...seen, documentId: 'd' });
  emitSavedGlossSeen({ ...seen, documentId: 'e', sentence: 'Both desks were painted.' });
  emitSavedGlossSeen({ ...seen, sentence: 'This desk is new.' });
  await store.update(entry, {}); // drain earlier queued captures
  const saved = await vocabStorage.get(entry.id);
  expect(saved?.contexts).toMatchObject([
    { source: 'saved' },
    { source: 'lookup', documentId: 'b', documentName: 'B.pdf', wordStart: 2, wordLength: 4, rects },
    { source: 'seen', documentId: 'c', documentName: 'C.pdf', wordStart: 5, wordLength: 5, rects },
  ]);
  expect(saved?.contextSentence).toBe(draft.contextSentence);
  expect(getGlossExposureSnapshot().desk.count).toBe(0);
  unmount();
  notifyLookupContext({ ...selection, contextSentence: 'The desk fell.' }, 'z');
  emitSavedGlossSeen({ ...seen, documentId: 'y', sentence: 'This desk is heavy.' });
  await store.update(entry, {});
  expect(await vocabStorage.list()).toEqual([saved]);
  resetGlossExposureForTests();
});

it('allows same-day manual sentences, mirrors the main one and undoes exact removal and redo', async () => {
  const history = createHistoryStore();
  history.setActiveDocument('a');
  const store = createVocabStore(history);
  await store.save(draft);
  const entry = store.getSnapshot().entries[0];
  const read = async () => {
    const saved = (await vocabStorage.get(entry.id))!;
    expect(saved.contextSentence).toBe(primaryContext(entryContexts(saved))?.sentence);
    return saved.contexts!;
  };
  await store.addManualContext(entry, 'Two desks fit here.', draft);
  expect(history.getSnapshot().toast).toMatchObject({ key: 'vocab.contextAdded', params: { word: 'Desk' } });
  const second = (await read())[1];
  expect(second).toMatchObject({ source: 'manual', wordStart: 4, wordLength: 5 });
  await store.addManualContext(entry, 'That desk is green.', draft);
  await store.makeMainContext(entry, second.id);
  const before = await read();
  expect(before[1].primary).toBe(true);
  await store.removeContext(entry, second.id);
  const after = await read();
  expect(after.map(c => c.id)).toEqual([before[0].id, before[2].id]);
  expect(after[0].primary).toBe(true);
  expect(history.getSnapshot()).toMatchObject({ undoLabel: { key: 'history.actionRemoveContext' },
    toast: { key: 'vocab.contextRemoved', action: { labelKey: 'history.undoAction' } } });
  await history.undo();
  expect(await read()).toStrictEqual(before);
  await history.redo();
  expect(await read()).toStrictEqual(after);
  await history.undo();
  for (const sentence of ['Her desk moved.', 'Polish your desk.', 'Our desk broke.']) {
    await store.addManualContext(entry, sentence, draft);
  }
  expect(await read()).toHaveLength(5);
  expect(history.getSnapshot().toast?.key).toBe('vocab.contextFull');
  history.dispose();
  store.dispose();
});

it('reads legacy entries without rewriting and keeps deleted-document text without links', async () => {
  const entry = await vocabStorage.save({ ...draft, normalized: 'desk', createdAt: 1, updatedAt: 1, id: 'old' });
  const store = createVocabStore();
  await store.load();
  expect((await vocabStorage.get(entry.id))?.contexts).toBeUndefined();
  const legacy = entryContexts(store.getSnapshot().entries[0])[0];
  await store.addManualContext(entry, 'Clean the desk.', { documentId: 'b', pageNumber: 3 });
  await readerStorage.removeDocument('a');
  await store.update(entry, { summaryZh: '桌子' });
  await store.reload();
  const [first, second] = store.getSnapshot().entries[0].contexts!;
  expect(first).toMatchObject({ id: legacy.id, sentence: legacy.sentence, documentName: 'A.pdf' });
  expect(first).not.toHaveProperty('documentId');
  expect(first).not.toHaveProperty('rects');
  expect(second.documentId).toBe('b');
  await store.removeContext(entry, first.id);
  await store.removeContext(entry, second.id);
  expect(await vocabStorage.get(entry.id)).toMatchObject({ contexts: [], contextSentence: undefined });
  store.dispose();
});

it('unlinks live entries and contexts as soon as removal commits', async () => {
  const { result, unmount } = renderHook(useVocabActions, { wrapper: VocabProvider });
  try {
    await result.current.save(draft);
    await readerStorage.removeDocument('a');
    const [entry] = result.current.getSnapshot().entries;
    for (const source of [entry, entry.contexts![0]]) {
      expect(source.documentId).toBeUndefined();
      expect(source.rects).toBeUndefined();
      expect(source.documentName).toBe(draft.documentName);
    }
    expect(entry.contextSentence).toBe(draft.contextSentence);
  } finally { unmount(); }
});
