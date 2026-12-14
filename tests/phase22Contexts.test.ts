import { expect, it, vi } from 'vitest';
import {
  addManual, captureContext, contextKey, isDifferent, locateWord, removeContext, restoreContext, setPrimary, trimSentence,
} from '../src/core/vocab/contexts';
import type { VocabContext } from '../src/types';

function item(id: string, addedAt = 0, source: VocabContext['source'] = 'seen'): VocabContext {
  return { id, sentence: 'Word ' + id, wordStart: 0, wordLength: 4, source, addedAt,
    documentId: id, documentName: id, pageNumber: 1 };
}

it('folds punctuation, digits and whitespace and rejects set similarity at exactly 0.8', () => {
  expect(contextKey('  WoRd—2,   A!')).toBe('word a');
  const kept = [item('other'), item('a b c d')];
  expect(isDifferent('Other word 4.', kept)).toBe(false);
  expect(isDifferent('a a b C word', kept)).toBe(false);
  expect(isDifferent('a b word x', kept)).toBe(true);
  expect(captureContext(kept, item('a b c d!'), 1)).toEqual({ contexts: kept, result: 'duplicate' });
});

it('locates the first matching token or lemma in original UTF-16 coordinates', () => {
  expect(locateWord('😀 oﬃce office', { normalized: 'office' })).toEqual({ wordStart: 3, wordLength: 4 });
  expect(locateWord('Outran ran run', { normalized: 'runs', lemma: 'run' })).toEqual({ wordStart: 7, wordLength: 3 });
  expect(locateWord('skylight', { normalized: 'light' })).toEqual({ wordStart: -1, wordLength: 0 });
});

it('trims on whole words at either end or both, retaining the selected occurrence', () => {
  const filler = '😀 café '.repeat(80);
  for (const [left, right] of [[filler, ''], ['', filler], [filler, filler], ['', '']]) {
    const text = left + 'oﬃce' + (right && ' ' + right.trim());
    const result = trimSentence(text, left.length, 4);
    expect(result.sentence.length).toBeLessThanOrEqual(400);
    expect(result.sentence.slice(result.wordStart, result.wordStart + result.wordLength)).toBe('oﬃce');
    expect(result.sentence.startsWith('…')).toBe(!!left);
    expect(result.sentence.endsWith('…')).toBe(!!right);
    expect(result.sentence.replaceAll('…', '').split(' ').every(word => ['😀', 'café', 'oﬃce'].includes(word))).toBe(true);
  }
});

it('limits automatic captures per document until local midnight and allows manual additions', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 5, 1, 23, 59, 59));
    const saved = captureContext([], item('a', 0, 'saved'), Date.now()).contexts;
    expect(saved[0]).toMatchObject({ primary: true, addedAt: Date.now() });
    const candidate = { ...item('b'), documentId: 'a' };
    for (const source of ['seen', 'lookup'] as const) {
      expect(captureContext(saved, { ...candidate, source }, Date.now()).result).toBe('daily-limit');
    }
    expect(captureContext(saved, item('b'), Date.now()).result).toBe('added');
    expect(addManual(saved, candidate, Date.now()).contexts[1].source).toBe('manual');
    vi.advanceTimersByTime(1000);
    expect(captureContext(saved, candidate, Date.now()).result).toBe('added');
  } finally { vi.useRealTimers(); }
});

it('evicts only the oldest automatic context and refuses a sixth protected one', () => {
  const kept = [item('a', 0, 'saved'), item('b', 1, 'manual'), { ...item('c', 2), primary: true },
    item('d', 4), item('e', 3, 'lookup')];
  const next = addManual(kept, item('f'), 5);
  expect(next.result).toBe('replaced');
  expect(next.contexts.map(c => c.id)).toEqual(['a', 'b', 'c', 'd', 'f']);
  expect(captureContext(next.contexts, item('g'), 6).contexts.map(c => c.id)).toEqual(['a', 'b', 'c', 'f', 'g']);
  const full = addManual(next.contexts, item('g'), 6).contexts;
  expect(addManual(full, item('h'), 7).result).toBe('full');
  expect(captureContext(full, item('h'), 7).result).toBe('full');
  expect(kept[4].id).toBe('e');
});

it('changes main without reordering and promotes the first survivor on removal', () => {
  const kept = [{ ...item('a'), primary: true }, item('b')];
  const next = setPrimary(kept, 'b');
  expect(next.map(c => c.primary)).toEqual([false, true]);
  expect(setPrimary(next, 'missing')).toBe(next);
  expect(removeContext(next, 'missing')).toBe(next);
  expect(removeContext(next, 'b')).toEqual([kept[0]]);
  expect(removeContext(next, 'a')).toEqual([next[1]]);
  expect(removeContext([kept[0]], 'a')).toEqual([]);
});

it('restores the original position, flags and id while preserving later captures', () => {
  const before = [item('a'), { ...item('b'), primary: true }, item('c')];
  const later = [...removeContext(before, 'b'), item('d')];
  expect(restoreContext(later, before, 'b')).toStrictEqual([...before, item('d')]);
});
