import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DB_NAME, DB_VERSION, getDatabase, readerStorage, translationStorage } from '../src/core/storage/db';
import { customDictionary, parseDictionary } from '../src/core/translation/customDict';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { TranslationResult } from '../src/types';

const cached: TranslationResult = {
  query: 'test', cleanedText: 'test', isWord: true, timestamp: Date.now(),
  source: 'online-mt', summaryZh: '测试', meanings: [],
};

describe('dictionary parsing and storage', () => {
  beforeEach(async () => {
    await Promise.all([customDictionary.clear(), translationStorage.clearCache()]);
  });

  it('parses JSON lists, word maps, normalized keys, and duplicate definitions', () => {
    expect(parseDictionary('[{"word":" CACHＥ ","translation":"初始"},{"word":"cache","zh":"缓存","definition":"Stored data","partOfSpeech":"n."},{"word":"empty"}]', 'json'))
      .toEqual([{ word: 'cache', zh: '缓存', en: 'Stored data', pos: 'n.', phonetic: undefined }]);
    expect(parseDictionary('{"Router":"路由器","criterion":{"zh":"准则","phonetic":"/kraɪˈtɪriən/"}}', 'json'))
      .toMatchObject([{ word: 'router', zh: '路由器' }, { word: 'criterion', zh: '准则', phonetic: '/kraɪˈtɪriən/' }]);
    expect(() => parseDictionary('true', 'json')).toThrow(/array/);
  });

  it('parses ECDICT and CSV fields with a BOM, escaped quotes, commas, and embedded newlines', () => {
    const ecdict = '\uFEFFword,phonetic,definition,translation,pos,collins\r\n'
      + 'cache,kæʃ,"A ""store"", or buffer","n. 缓存\\nv. 缓存",n.,3\r\n'
      + 'array,əˈreɪ,"A row\r\nof items",数组,n.,4\r\n,\r\n';
    expect(parseDictionary(ecdict, 'csv')).toMatchObject([
      { word: 'cache', phonetic: 'kæʃ', en: 'A "store", or buffer', zh: 'n. 缓存\nv. 缓存', pos: 'n.' },
      { word: 'array', en: 'A row\r\nof items', zh: '数组' },
    ]);
    expect(parseDictionary('word,zh\nlexicon,词库', 'csv')).toMatchObject([{ word: 'lexicon', zh: '词库' }]);
    expect(() => parseDictionary('word,definition\nterm,definition', 'csv')).toThrow(/columns/);
    expect(() => parseDictionary('word,zh\nterm,"missing end', 'csv')).toThrow(/unclosed/);
  });

  it('merges imports atomically, prioritizes exact forms, and leaves provider cache independent', async () => {
    await translationStorage.writeCache('key', cached);
    expect(await customDictionary.import('{"test":"测试","runner":"跑步者","run":"运行"}', 'json'))
      .toEqual({ imported: 3, count: 3 });
    expect(await translationStorage.readCache('key')).toEqual(cached);
    expect(await customDictionary.import('word,zh\nrunner,运行者', 'csv')).toEqual({ imported: 1, count: 3 });
    expect(await customDictionary.lookup(['RUNNER', 'run'])).toMatchObject({ word: 'runner', zh: '运行者' });
    await expect(customDictionary.import('word,zh\nrunner,"unfinished', 'csv')).rejects.toThrow();
    expect(await customDictionary.count()).toBe(3);
    expect(await customDictionary.lookup(['runner'])).toMatchObject({ zh: '运行者' });
    await translationStorage.writeCache('key', cached);
    await translationStorage.clearCache();
    expect(await customDictionary.count()).toBe(3);
    expect(await translationStorage.readCache('key')).toBeUndefined();
    await translationStorage.writeCache('key', cached);
    await customDictionary.clear();
    expect(await customDictionary.count()).toBe(0);
    expect(await translationStorage.readCache('key')).toEqual(cached);
  });

  it('imports enough entries to span multiple IndexedDB write batches', async () => {
    const entries = Array.from({ length: 1003 }, (_, index) => ({ word: `term-${index}`, zh: '术语' }));
    expect(await customDictionary.import(JSON.stringify(entries), 'json')).toEqual({ imported: 1003, count: 1003 });
    expect(await customDictionary.lookup(['term-1002'])).toMatchObject({ zh: '术语' });
  });
});

describe('version 1 migration', () => {
  afterEach(async () => {
    const db = await getDatabase();
    await Promise.all([db.clear('documents'), db.clear('documentBlobs'), db.clear('settings')]);
  });

  it('upgrades existing reader data and stores translation settings alongside reader preferences', async () => {
    // Simulate an existing installation in a fresh factory without changing the module's cached browser instance.
    const { IDBFactory } = await import('fake-indexeddb');
    const { vi } = await import('vitest');
    const preferences = { ...DEFAULT_PREFERENCES, theme: 'sepia' as const };
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.resetModules();
    try {
      const legacy = await openDB(DB_NAME, 1, { upgrade(db) {
        db.createObjectStore('documents', { keyPath: 'id' }).createIndex('byLastOpened', 'lastOpenedAt');
        for (const name of ['documentBlobs', 'settings', 'translationCache', 'annotations', 'vocab']) db.createObjectStore(name);
      } });
      await legacy.put('settings', preferences, 'reader');
      await legacy.put('documentBlobs', Uint8Array.of(1, 2, 3), 'paper');
      await legacy.put('documents', { id: 'paper', lastOpenedAt: 10, lastPage: 7 });
      await legacy.put('annotations', { page: 7 }, 'note');
      legacy.close();
      const migrated = await import('../src/core/storage/db');
      const db = await migrated.getDatabase();
      expect(db.version).toBe(DB_VERSION);
      expect(db.objectStoreNames.contains('customDict')).toBe(true);
      expect(db.objectStoreNames.contains('bookmarks')).toBe(true);
      expect(await migrated.readerStorage.getDocumentBytes('paper')).toEqual(Uint8Array.of(1, 2, 3));
      expect(await migrated.readerStorage.listDocuments()).toMatchObject([{ id: 'paper', lastPage: 7 }]);
      expect(await db.get('annotations', 'note')).toEqual({ page: 7 });
      const settings = { ...defaultTranslationSettings, autoPopupOnSelect: false, targetLang: 'ja' };
      await migrated.translationStorage.writeSettings(settings);
      expect(await migrated.translationStorage.readSettings()).toEqual(settings);
      expect(await migrated.readerStorage.readPreferences()).toEqual(preferences);
      db.close();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(await readerStorage.readPreferences()).toBeUndefined();
  });
});
