import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import {
  colorMeaningsStorage, mergeColorMeanings, sanitizeColorMeanings, subscribeColorMeanings,
} from '../src/core/storage/colorMeanings';
import { getDatabase, readerStorage, readingStatsStorage } from '../src/core/storage/db';
import { mergeWorkspaceSnapshots } from '../src/core/storage/syncMerge';
import { serializeSyncSnapshot } from '../src/core/sync/types';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import { LOOKUP_HISTORY_CAP, LOOKUP_HISTORY_DAYS } from '../src/core/phase28Contracts';
import type { ColorMeaningsRecord, LookupRecord } from '../src/core/phase28Contracts';
import type { WorkspaceBackupV1 } from '../src/types';

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 21, 9);

async function clearDatabase() {
  const db = await getDatabase();
  await Promise.all((['documents', 'documentBlobs', 'annotations', 'vocab', 'bookmarks', 'settings'] as const)
    .map((store) => db.clear(store)));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now });
  await clearDatabase();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A fresh lookup-history module, so its in-memory cache and write clock start empty. */
async function freshLookups() {
  vi.resetModules();
  const module = await import('../src/core/storage/lookupHistory');
  const backup = await import('../src/core/storage/backup');
  return { ...module, backup };
}

const lookup = (overrides: Partial<LookupRecord> = {}): LookupRecord => ({
  id: 'l_0000000001', term: 'robust', surface: 'Robust', documentId: 'doc', documentName: 'Paper.pdf', page: 3,
  source: 'dictionary', count: 1, firstAt: now - DAY, lastAt: now - DAY, ...overrides,
});

describe('colour meanings (R17)', () => {
  it('sanitizes names: trimmed, 1–24 characters, no newlines, unique, known colours only', () => {
    expect(sanitizeColorMeanings({
      updatedAt: 5,
      meanings: {
        amber: '  Claim  ', mint: 'claim', sky: 'x'.repeat(25), rose: 'Two\nlines', violet: '方法', teal: 'Other',
      },
    })).toStrictEqual({ meanings: { amber: 'Claim', violet: '方法' }, updatedAt: 5 });
    expect(sanitizeColorMeanings({ updatedAt: 5, meanings: { amber: 'x'.repeat(24), mint: ' ', sky: 3 } }))
      .toStrictEqual({ meanings: { amber: 'x'.repeat(24) }, updatedAt: 5 });
    // Clearing every name is a change too, so an empty record with a time survives.
    expect(sanitizeColorMeanings({ updatedAt: 9, meanings: {} })).toStrictEqual({ meanings: {}, updatedAt: 9 });
    for (const raw of [undefined, null, 'x', [], { meanings: {} }, { meanings: {}, updatedAt: -1 },
      { meanings: {}, updatedAt: Infinity }, { meanings: [], updatedAt: 1 }]) {
      expect(sanitizeColorMeanings(raw)).toBeUndefined();
    }
  });

  it('merges by its own time, and equal times keep the first', () => {
    const a: ColorMeaningsRecord = { meanings: { amber: 'Claim' }, updatedAt: 2 };
    const b: ColorMeaningsRecord = { meanings: { amber: 'Method' }, updatedAt: 3 };
    expect(mergeColorMeanings(a, b)).toBe(b);
    expect(mergeColorMeanings(b, a)).toBe(b);
    expect(mergeColorMeanings(a, { ...b, updatedAt: 2 })).toBe(a);
    expect(mergeColorMeanings(undefined, a)).toBe(a);
    expect(mergeColorMeanings(a, undefined)).toBe(a);
    expect(mergeColorMeanings()).toBeUndefined();
  });

  it('stores the names under their own settings key and tells subscribers', async () => {
    const seen: (ColorMeaningsRecord | undefined)[] = [];
    const stop = subscribeColorMeanings((record) => seen.push(record));
    expect(await colorMeaningsStorage.read()).toBeUndefined();
    const saved = await colorMeaningsStorage.write({ amber: ' Claim ', mint: 'claim' });
    expect(saved).toStrictEqual({ meanings: { amber: 'Claim' }, updatedAt: now });
    expect(await colorMeaningsStorage.read()).toStrictEqual(saved);
    expect(await (await getDatabase()).get('settings', 'colorMeanings')).toStrictEqual(saved);
    expect(seen).toStrictEqual([saved]);
    stop();
    await colorMeaningsStorage.write({});
    expect(seen).toHaveLength(1);
  });

  it('travels as data.colorMeanings, never inside the reader preferences', async () => {
    await readerStorage.writePreferences(DEFAULT_PREFERENCES);
    await colorMeaningsStorage.write({ sky: 'Method' });
    const backup = await createWorkspaceBackup();
    expect(backup.data.colorMeanings).toStrictEqual({ meanings: { sky: 'Method' }, updatedAt: now });
    expect(JSON.stringify(backup.data.readerPreferences)).not.toMatch(/Method|meaning/i);
    const { snapshot } = await applyWorkspaceSync(null, now);
    expect(snapshot.data.colorMeanings).toStrictEqual(backup.data.colorMeanings);
    // The sync envelope keeps the field.
    expect(JSON.parse(serializeSyncSnapshot(snapshot)).data.colorMeanings).toStrictEqual(backup.data.colorMeanings);
  });

  it('survives a sync through a v0.15 peer, and the next v0.16 sync restores it', async () => {
    const preferences = { ...DEFAULT_PREFERENCES, theme: 'sepia' as const };
    await readerStorage.writePreferences(preferences);
    await colorMeaningsStorage.write({ amber: 'Claim', rose: 'Doubt' });
    const first = (await applyWorkspaceSync(null, now)).snapshot;

    // A v0.15 peer rebuilds `data` from the fields it knows, so the field is gone from what it pushes. It also
    // changed a preference, which must still win on its own time.
    const { colorMeanings: _dropped, ...known } = first.data;
    const v015: WorkspaceBackupV1 = {
      ...first, appVersion: '0.15.0', exportedAt: first.exportedAt + 10,
      data: { ...known, readerPreferences: { ...preferences, theme: 'dark' } },
    };
    expect(v015.data).not.toHaveProperty('colorMeanings');

    vi.setSystemTime(now + 60_000);
    const back = await applyWorkspaceSync(parseWorkspaceBackup(JSON.stringify(v015)), now + 60_000);
    expect(back.snapshot.data.colorMeanings).toStrictEqual({ meanings: { amber: 'Claim', rose: 'Doubt' }, updatedAt: now });
    expect(back.snapshot.data.readerPreferences?.theme).toBe('dark');
    expect(await colorMeaningsStorage.read()).toStrictEqual(first.data.colorMeanings);

    // A second v0.16 device that has never named a colour picks the names up from the restored remote.
    await clearDatabase();
    const other = await applyWorkspaceSync(parseWorkspaceBackup(JSON.stringify(back.snapshot)), now + 120_000);
    expect(other.localChanged).toBe(true);
    expect(await colorMeaningsStorage.read()).toStrictEqual(first.data.colorMeanings);
  });

  it('takes newer names from the remote, keeps newer local ones, and sanitizes what arrives', async () => {
    await colorMeaningsStorage.write({ amber: 'Local' });
    const seen: unknown[] = [];
    subscribeColorMeanings((record) => seen.push(record));
    const remote = (meanings: unknown, updatedAt: number) => parseWorkspaceBackup(JSON.stringify({
      format: 'lexipdf-workspace-backup', version: 1, exportedAt: 1, appVersion: '0.16.0', includesApiKey: false,
      data: { documents: [], annotations: [], vocab: [], bookmarks: [], colorMeanings: { meanings, updatedAt } },
    }));
    await applyWorkspaceSync(remote({ amber: 'Older' }, now - 1), now);
    expect(await colorMeaningsStorage.read()).toStrictEqual({ meanings: { amber: 'Local' }, updatedAt: now });
    expect(seen).toHaveLength(0);
    await applyWorkspaceSync(remote({ amber: ' Newer ', mint: 'newer', sky: 'Bad\r' }, now + 5), now);
    expect(await colorMeaningsStorage.read()).toStrictEqual({ meanings: { amber: 'Newer' }, updatedAt: now + 5 });
    expect(seen).toStrictEqual([{ meanings: { amber: 'Newer' }, updatedAt: now + 5 }]);
    expect(mergeWorkspaceSnapshots(remote({}, 1), remote({}, 2)).data.colorMeanings).toStrictEqual({ meanings: {}, updatedAt: 2 });
  });

  it('round-trips through a backup file, merging by time or replacing', async () => {
    await colorMeaningsStorage.write({ violet: 'Question' });
    const text = JSON.stringify(await createWorkspaceBackup());
    await clearDatabase();
    const restored = await restoreWorkspaceBackup(parseWorkspaceBackup(text));
    expect(restored.settingsApplied).toBe(true);
    expect(await colorMeaningsStorage.read()).toStrictEqual({ meanings: { violet: 'Question' }, updatedAt: now });

    vi.setSystemTime(now + 1000);
    await colorMeaningsStorage.write({ violet: 'Newer' });
    await restoreWorkspaceBackup(parseWorkspaceBackup(text), 'merge');
    expect((await colorMeaningsStorage.read())?.meanings).toStrictEqual({ violet: 'Newer' });
    await restoreWorkspaceBackup(parseWorkspaceBackup(text), 'replace');
    expect((await colorMeaningsStorage.read())?.meanings).toStrictEqual({ violet: 'Question' });
  });
});

describe('lookup history (R19, R20)', () => {
  it('records terms, mixed-script ones included, and never passages', async () => {
    const { shouldRecordLookup } = await freshLookups();
    for (const text of ['robust', 'state of the art', '  in  situ ', '注意力', '自然语言处理模型', "don't", 'e.g.',
      'GPU 加速', 'Transformer 模型', 'BERT模型', '注意力 机制', 'self-attention 机制', '大语言模型 LLM']) {
      expect(shouldRecordLookup(text), text).toBe(true);
    }
    for (const text of ['', '   ', 'one two three four five', '自然语言处理模型训练', '第二遍阅读。它按顺序', '为什么？',
      'GPU 加速 了 模型 训练', 'Transformer 模型在自然语言处理', 'It works. Really', 'x'.repeat(65)]) {
      expect(shouldRecordLookup(text), text).toBe(false);
    }
  });

  it('merges repeats by term: bumps the count, keeps the first time and the newest sentence', async () => {
    const { lookupHistory } = await freshLookups();
    const first = await lookupHistory.record({
      term: 'robust', surface: 'Robust', documentId: 'a', documentName: 'A.pdf', page: 2, source: 'dictionary',
      sentence: 'A robust method.',
    });
    expect(first).toMatchObject({ id: expect.stringMatching(/^l_[0-9a-z]{10}$/), count: 1, firstAt: now, lastAt: now });
    vi.setSystemTime(now + 5000);
    const second = await lookupHistory.record({
      term: 'robust', surface: 'robust', documentId: 'b', documentName: 'B.pdf', page: 7, source: 'online',
      sentence: 'Robust to noise.', rect: { x: 0.1, y: 0.2, width: 0.1, height: 0.02 },
    });
    expect(second).toMatchObject({ id: first.id, count: 2, firstAt: now, lastAt: now + 5000, documentId: 'b', page: 7,
      source: 'online', sentence: 'Robust to noise.' });
    vi.setSystemTime(now + 9000);
    expect(await lookupHistory.record({ term: 'robust', surface: 'Robust', documentId: 'b', documentName: 'B.pdf', page: 8,
      source: 'online' })).toMatchObject({ count: 3, sentence: 'Robust to noise.' });
    await lookupHistory.record({ term: 'naive', surface: 'naïve', documentId: 'b', documentName: 'B.pdf', page: 8, source: 'ai',
      sentence: 'x'.repeat(300) });
    const list = await lookupHistory.list();
    expect(list.map((r) => r.term)).toEqual(['naive', 'robust']);
    expect(list[0].sentence).toHaveLength(240);
    await lookupHistory.remove(first.id);
    expect((await lookupHistory.list()).map((r) => r.term)).toEqual(['naive']);
    await lookupHistory.clear();
    expect(await lookupHistory.list()).toEqual([]);
    await lookupHistory.flush();
    expect(await (await getDatabase()).get('settings', 'lookupHistory')).toEqual([]);
  });

  it('keeps the newest 500 records and nothing older than 180 days, on every write', async () => {
    const stored = Array.from({ length: 520 }, (_, i) => lookup({
      id: 'l_' + String(i).padStart(10, '0'), term: 'w' + i, lastAt: now - i * 1000, firstAt: now - i * 1000,
    }));
    stored.push(lookup({ id: 'l_old0000000', term: 'old', lastAt: now - (LOOKUP_HISTORY_DAYS + 1) * DAY, firstAt: 1 }));
    await (await getDatabase()).put('settings', stored as never, 'lookupHistory');
    const { lookupHistory } = await freshLookups();
    const list = await lookupHistory.list();
    expect(list).toHaveLength(LOOKUP_HISTORY_CAP);
    expect(list.at(-1)?.term).toBe('w499');
    expect(list.some((r) => r.term === 'old')).toBe(false);
    await lookupHistory.record({ term: 'new', surface: 'new', documentId: 'd', documentName: 'D', page: 1, source: 'dictionary' });
    await lookupHistory.flush();
    const written = await (await getDatabase()).get('settings', 'lookupHistory') as unknown as LookupRecord[];
    expect(written).toHaveLength(LOOKUP_HISTORY_CAP);
    expect([written[0].term, written.at(-1)?.term]).toEqual(['new', 'w498']);
  });

  it('writes at most once every 2 s, and never loses the last change', async () => {
    const { lookupHistory } = await freshLookups();
    const db = await getDatabase();
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    const writes = () => put.mock.calls.filter(([, key]) => key === 'lookupHistory').length;
    const input = (term: string) => ({ term, surface: term, documentId: 'd', documentName: 'D', page: 1, source: 'dictionary' as const });
    await lookupHistory.record(input('one'));
    await vi.waitFor(() => expect(writes()).toBe(1));
    for (const term of ['two', 'three', 'four']) {
      vi.advanceTimersByTime(300);
      await lookupHistory.record(input(term));
    }
    expect(writes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1100);
    await vi.waitFor(() => expect(writes()).toBe(2));
    expect((await db.get('settings', 'lookupHistory') as unknown as LookupRecord[]).map((r) => r.term))
      .toEqual(['four', 'three', 'two', 'one']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(writes()).toBe(2);
  });

  it('keeps another tab’s lookups when it writes, but not ones this tab removed', async () => {
    const { lookupHistory } = await freshLookups();
    const input = (term: string) => ({ term, surface: term, documentId: 'd', documentName: 'D', page: 1, source: 'dictionary' as const });
    const mine = await lookupHistory.record(input('mine'));
    await lookupHistory.flush();
    // Another tab writes straight to storage.
    const db = await getDatabase();
    const stored = await db.get('settings', 'lookupHistory') as unknown as LookupRecord[];
    await db.put('settings', [lookup({ id: 'l_other00000', term: 'other', lastAt: now, firstAt: now }), ...stored] as never, 'lookupHistory');
    await lookupHistory.remove(mine.id);
    await lookupHistory.record(input('later'));
    await lookupHistory.flush();
    expect((await db.get('settings', 'lookupHistory') as unknown as LookupRecord[]).map((r) => r.term).sort())
      .toEqual(['later', 'other']);
  });
});

describe('backups carry lookups only with reading statistics (R20)', () => {
  it('writes and restores lookups with the statistics, and leaves them out otherwise', async () => {
    const { lookupHistory, backup } = await freshLookups();
    await lookupHistory.record({ term: 'robust', surface: 'Robust', documentId: 'd', documentName: 'D.pdf', page: 4,
      source: 'dictionary', sentence: 'A robust method.' });
    await readingStatsStorage.writeGoal({ kind: 'minutes', target: 20 });

    const without = await backup.createWorkspaceBackup();
    expect(without.data).not.toHaveProperty('readingStats');
    expect(JSON.stringify(without)).not.toContain('robust');
    const synced = (await backup.applyWorkspaceSync(null, now)).snapshot;
    expect(JSON.stringify(synced)).not.toContain('robust');

    const withStats = await backup.createWorkspaceBackup({ includeReadingStats: true });
    expect(withStats.data.readingStats?.lookups?.map((r) => r.term)).toEqual(['robust']);
    const text = JSON.stringify(withStats);
    // Sync never carries lookups, even when a snapshot arrives with reading statistics: the merge drops them.
    expect(mergeWorkspaceSnapshots(synced, { ...synced, data: { ...synced.data, readingStats: withStats.data.readingStats } }).data)
      .not.toHaveProperty('readingStats');

    await lookupHistory.clear();
    await lookupHistory.flush();
    await backup.restoreWorkspaceBackup(backup.parseWorkspaceBackup(text));
    expect((await lookupHistory.list()).map((r) => [r.term, r.count, r.sentence])).toEqual([['robust', 1, 'A robust method.']]);

    // Merge keeps local lookups and takes the larger count; replace takes the file's list.
    vi.setSystemTime(now + 1000);
    await lookupHistory.record({ term: 'robust', surface: 'robust', documentId: 'd', documentName: 'D.pdf', page: 5, source: 'online' });
    await lookupHistory.record({ term: 'naive', surface: 'naive', documentId: 'd', documentName: 'D.pdf', page: 5, source: 'online' });
    await backup.restoreWorkspaceBackup(backup.parseWorkspaceBackup(text), 'merge');
    expect((await lookupHistory.list()).map((r) => [r.term, r.count, r.page])).toEqual([['naive', 1, 5], ['robust', 2, 5]]);
    await backup.restoreWorkspaceBackup(backup.parseWorkspaceBackup(text), 'replace');
    expect((await lookupHistory.list()).map((r) => [r.term, r.count, r.page])).toEqual([['robust', 1, 4]]);
    expect((await backup.parseWorkspaceBackup(JSON.stringify({ ...withStats, data: { ...withStats.data,
      readingStats: { sessions: [], lookups: [{ id: 'bad' }, lookup()] } } }))).data.readingStats?.lookups).toHaveLength(1);
  });
});
