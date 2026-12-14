// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { passageGlossary, termId } from '../src/core/glossary/glossaryPrompt';
import { mergeGlossary } from '../src/core/vocab/mergePhase22';
import { addTerm, applyDetection, editTerm, getGlossary, removeTerm, restoreDefinitionPositions, setUseEverywhere, syncGlossary } from '../src/store/useGlossary';
import { createHistoryStore } from '../src/store/useHistoryStore';
import { getWordMarkInputs } from '../src/store/wordMarkSources';
import type { DocumentGlossary } from '../src/types';

const reader = { patchDocumentMeta: vi.fn(), setPreferences: vi.fn() };
const history = createHistoryStore();
const id = termId('LM');
const term = { term: 'LM', id, expansion: 'Local Map', source: 'detected' as const,
  firstPage: 2, firstTop: .5, definedAt: { page: 2, paragraph: 4, sentence: 1 } };
const latest = (): DocumentGlossary => reader.patchDocumentMeta.mock.lastCall![1].glossary;

beforeEach(() => {
  history.setActiveDocument('a');
  syncGlossary(reader, history, [{ id: 'a' }, { id: 'b' }]);
});
afterEach(() => {
  syncGlossary(reader, history, []);
  history.clearAll();
});

it('publishes positions only in memory and preserves edits and additions across detection', () => {
  const added = addTerm('a', { term: '  Blue   sky ', translation: '天' });
  expect(latest().algorithm).toBe(0);
  expect(history.getSnapshot().toast?.key).toBe('glossary.addedToast');
  expect(addTerm('a', { term: 'blue sky' })).toBeUndefined();
  expect(history.getSnapshot().toast?.key).toBe('glossary.duplicate');
  applyDetection('a', [term]);
  expect(latest().items[0]).not.toHaveProperty('definedAt');
  editTerm('a', id, { translation: '图' });
  applyDetection('a', [{ ...term, firstPage: 7, expansion: 'Local Maps' }]);
  expect(getGlossary('a')).toMatchObject([{ firstPage: 7, expansion: 'Local Maps', translation: '图' }, { id: added }]);
  expect(getWordMarkInputs('a').terms).toMatchObject([
    { caseSensitive: true, definedAt: term.definedAt }, { caseSensitive: false, tokens: ['Blue', 'sky'] },
  ]);
  expect(passageGlossary('a', 'LM').ids).toEqual([id]);
});

it('records removal, undo and redo on the merge clock without overwriting later edits', async () => {
  applyDetection('a', [term]);
  editTerm('a', id, { translation: '图' });
  const edited = latest();
  removeTerm('a', id);
  const removed = latest();
  expect(removed.edits!.changedAt![id]).toBeGreaterThan(edited.edits!.changedAt![id]);
  expect(history.getSnapshot()).toMatchObject({ toast: { key: 'glossary.removed' }, undoLabel: { key: 'history.actionRemoveTerm' } });
  applyDetection('a', [term]);
  expect(getGlossary('a')).toEqual([]);
  addTerm('a', { term: 'rain' });
  await history.undo();
  expect(getGlossary('a')).toMatchObject([{ translation: '图' }, { term: 'rain' }]);
  expect(mergeGlossary(removed, latest(), 1, 2)?.edits?.removed).toEqual([]);
  await history.redo();
  expect(getGlossary('a')).toMatchObject([{ term: 'rain' }]);
});

it('prefers document entries over shared terms and clears closed pages', () => {
  applyDetection('a', [term]);
  setUseEverywhere({ ...term, translation: '图' }, true);
  expect(getGlossary('a')[0].translation).toBeUndefined();
  expect(getGlossary('b')[0]).toMatchObject({ translation: '图' });
  expect(getGlossary('b')[0]).not.toHaveProperty('firstPage');
  editTerm('b', id, { translation: '地图' });
  setUseEverywhere(term, false);
  expect(getGlossary('b')[0].translation).toBe('地图');
  expect(reader.setPreferences).toHaveBeenLastCalledWith({ glossary: [] });
  syncGlossary(reader, history, []);
  expect(getWordMarkInputs('a').terms).toEqual([]);
});

it('recovers the defining sentence on reopen without persisting offsets', async () => {
  applyDetection('a', [term]);
  const glossary = latest();
  syncGlossary(reader, history, []);
  syncGlossary(reader, history, [{ id: 'a', glossary }]);
  const writes = reader.patchDocumentMeta.mock.calls.length;
  const load = vi.fn(async (pageNumber: number) => ({ pageNumber, paragraphs: [
    { index: 4, text: 'Intro. Local Map (LM)', sentences: [{ start: 0, end: 6 }, { start: 7, end: 21 }],
      tokens: [], rect: { x: 0, y: .5, width: 1, height: .2 } },
  ] }));
  await restoreDefinitionPositions('a', { numPages: 300, load }, new AbortController().signal);
  expect(load).toHaveBeenCalledExactlyOnceWith(2, expect.any(AbortSignal));
  expect(getWordMarkInputs('a').terms[0].definedAt).toEqual(term.definedAt);
  expect(reader.patchDocumentMeta).toHaveBeenCalledTimes(writes);
});
