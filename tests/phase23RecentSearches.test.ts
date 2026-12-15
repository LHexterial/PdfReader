import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clear, list, remember } from '../src/core/search/recentSearches';

const key = 'lexipdf-desk-searches';
const data = new Map<string, string>();
const storage = {
  getItem: (id: string) => data.get(id) ?? null,
  setItem: vi.fn((id: string, value: string) => data.set(id, value)),
  removeItem: (id: string) => data.delete(id),
};

beforeEach(() => {
  data.clear();
  storage.setItem.mockClear();
  vi.stubGlobal('localStorage', storage);
});
afterEach(() => { vi.unstubAllGlobals(); });

it('persists trimmed desk searches and clears only the desk key', () => {
  data.set('other', 'keep');
  expect(remember('  attention ', 'notes')).toEqual(['attention']);
  expect(data.get(key)).toBe('["attention"]');
  expect(list()).toEqual(['attention']);
  clear();
  expect(list()).toEqual([]);
  expect([...data.keys()]).toEqual(['other']);
});

it('keeps eight newest entries and promotes a repeat with its new casing', () => {
  for (let i = 0; i < 9; i++) remember(String(i));
  remember('attention');
  remember('latest');
  remember('Attention');
  expect(list()).toEqual(['Attention', 'latest', '8', '7', '6', '5', '4', '3']);
});

it('never writes commands or blank queries', () => {
  remember('open', 'commands');
  remember('   ');
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(list()).toEqual([]);
});

it('validates and bounds stored data', () => {
  for (const bad of ['{', 'null', '{}', '42']) {
    data.set(key, bad);
    expect(list()).toEqual([]);
  }
  data.set(key, JSON.stringify([null, ' ', 4, ' ok ', ...'123456789']));
  expect(list()).toEqual(['ok', ...'1234567']);
});

it('survives quota errors and unavailable storage', () => {
  storage.setItem.mockImplementationOnce(() => { throw new DOMException('full', 'QuotaExceededError'); });
  expect(remember('desk')).toEqual(['desk']);
  expect(list()).toEqual([]);
  vi.stubGlobal('localStorage', undefined);
  expect(list()).toEqual([]);
  expect(remember('desk')).toEqual(['desk']);
  expect(clear).not.toThrow();
});
