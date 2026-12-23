// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { annotationStorage, DB_NAME, DB_VERSION, getDatabase, readerStorage, vocabStorage } from '../src/core/storage/db';
import { exportAnnotationsMarkdown, exportVocabAnkiTsv, exportVocabCsv, exportVocabMarkdown } from '../src/core/storage/exporters';
import { createAnnotationStore } from '../src/store/useAnnotationStore';
import { createVocabStore } from '../src/store/useVocabStore';
import type { AnnotationRecord, VocabEntry } from '../src/types';

const highlight: AnnotationRecord = {
  id: 'mark', documentId: 'paper', pageNumber: 2, kind: 'highlight', color: 'mint',
  rects: [{ x: .1, y: .2, width: .15, height: .02 }],
  quote: 'First line\r\n\r\n第二行', comment: 'Read again.', createdAt: 2, updatedAt: 2,
};
const word: VocabEntry = {
  id: 'first', word: 'Cache', normalized: 'cache', lemma: 'cache', phonetic: '/kæʃ/', audioUrl: 'https://example.com/cache.mp3',
  summaryZh: '缓存, "暂存"\r\n备用', contextualNote: 'context\t<word> & note', contextSentence: 'It says "Cache."',
  documentId: 'paper', documentName: 'Paper, "A".pdf', pageNumber: 2, rects: highlight.rects, createdAt: 1, updatedAt: 1,
};

beforeEach(async () => {
  const db = await getDatabase();
  await Promise.all([db.clear('annotations'), db.clear('vocab'), db.clear('documents'), db.clear('documentBlobs')]);
});

describe('annotation and vocabulary persistence', () => {
  it('updates only edited note fields, isolates documents, and retains notes and words when removing a recent PDF', async () => {
    await readerStorage.saveDocument({
      id: 'paper', name: 'Paper.pdf', numPages: 2, lastPage: 1, size: 3, lastOpenedAt: 5,
    }, Uint8Array.of(1, 2, 3));
    await annotationStorage.save(highlight);
    await annotationStorage.save({ ...highlight, id: 'other', documentId: 'different' });
    await vocabStorage.save(word);
    expect(await annotationStorage.list('paper')).toEqual([highlight]);
    expect(await annotationStorage.update('mark', { comment: 'Updated 中文', color: 'violet' }))
      .toMatchObject({ ...highlight, comment: 'Updated 中文', color: 'violet', updatedAt: expect.any(Number) });
    await readerStorage.removeDocument('paper');
    expect(await readerStorage.getDocumentBytes('paper')).toBeUndefined();
    const { documentId: _docId, rects: _rects, ...retainedWord } = word;
    expect(await vocabStorage.get(word.id)).toEqual(retainedWord);
    expect((await annotationStorage.get('mark'))?.comment).toBe('Updated 中文');
    await annotationStorage.remove('mark');
    expect(await annotationStorage.update('mark', { comment: 'Late edit' })).toBeUndefined();
    expect(await annotationStorage.list('paper')).toEqual([]);
    expect(await annotationStorage.list('different')).toHaveLength(1);
  });

  it('deduplicates concurrent writes by normalized word and preserves the original key and creation timestamp', async () => {
    const [first, second] = await Promise.all([
      vocabStorage.save(word),
      vocabStorage.save({ ...word, id: 'second', word: ' “ＣＡＣＨＥ.” ', normalized: 'ignored',
        summaryZh: '更新', createdAt: 9, updatedAt: 10 }),
    ]);
    expect(first).toEqual(word);
    expect(second).toMatchObject({ id: 'first', normalized: 'cache', summaryZh: '更新', createdAt: 1, updatedAt: 10 });
    expect(await vocabStorage.list()).toEqual([second]);
    await vocabStorage.remove(second.id);
    expect(await vocabStorage.list()).toEqual([]);
  });

  it.each([1, 2])('uses the existing external-key stores from database version %d without deleting legacy values', async (version) => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.resetModules();
    try {
      const original = await openDB(DB_NAME, version, { upgrade(db) {
        db.createObjectStore('documents', { keyPath: 'id' }).createIndex('byLastOpened', 'lastOpenedAt');
        for (const name of ['documentBlobs', 'settings', 'translationCache', 'annotations', 'vocab']) db.createObjectStore(name);
        if (version === 2) db.createObjectStore('customDict');
      } });
      await original.put('annotations', { page: 2 }, 'legacy-note');
      await original.put('vocab', { term: 'legacy' }, 'legacy-word');
      original.close();
      const migrated = await import('../src/core/storage/db');
      const db = await migrated.getDatabase();
      try {
        expect(db.version).toBe(DB_VERSION);
        expect(db.transaction('annotations').store.keyPath).toBeNull();
        expect(db.transaction('vocab').store.keyPath).toBeNull();
        expect(await migrated.annotationStorage.list('paper')).toEqual([]);
        expect(await migrated.vocabStorage.list()).toEqual([]);
        await migrated.annotationStorage.save(highlight);
        await migrated.vocabStorage.save(word);
        expect(await migrated.annotationStorage.get('mark')).toEqual(highlight);
        expect(await migrated.vocabStorage.get('first')).toEqual(word);
        expect(await db.get('annotations', 'legacy-note')).toEqual({ page: 2 });
        expect(await db.get('vocab', 'legacy-word')).toEqual({ term: 'legacy' });
      } finally {
        db.close();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('external study stores', () => {
  it('ignores stale document loads and persists rapid edits without dropping fields or reviving deleted notes', async () => {
    await annotationStorage.save(highlight);
    const store = createAnnotationStore();
    onTestFinished(() => store.dispose());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    await Promise.all([store.openDocument('paper'), store.openDocument('different')]);
    expect(store.getSnapshot()).toMatchObject({ documentId: 'different', annotations: [], ready: true });
    await store.openDocument('paper');
    await Promise.all([store.update(highlight, { comment: 'First' }), store.update(highlight, { color: 'rose' }),
      store.update(highlight, { comment: 'Latest' })]);
    expect(store.getSnapshot().annotations).toEqual(await annotationStorage.list('paper'));
    expect(store.getSnapshot().annotations[0]).toMatchObject({ comment: 'Latest', color: 'rose' });
    await Promise.all([store.remove(highlight), store.update(highlight, { comment: 'Late edit' })]);
    expect(store.getSnapshot().annotations).toEqual([]);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    store.setTool('note');
    expect(listener).not.toHaveBeenCalled();
  });

  it('tracks saved words case insensitively and persists the inline gloss setting', async () => {
    const settings = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => settings.get(key) ?? null,
      setItem: (key: string, value: string) => settings.set(key, value),
    } });
    try {
      const store = createVocabStore();
      await store.toggle(word);
      expect(store.isSaved('CACHE')).toBe(true);
      store.setInlineGloss(true);
      const reopened = createVocabStore();
      await reopened.load();
      expect(reopened.getSnapshot()).toMatchObject({ showInlineGloss: true, entries: [expect.objectContaining({ word: 'Cache' })] });
      await reopened.toggle({ ...word, word: 'cache' });
      expect(reopened.isSaved('Cache')).toBe(false);
      expect(await vocabStorage.list()).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('study exports', () => {
  it('escapes Markdown headings and includes ordered page groups, labels, multiline quotes and comments', () => {
    const markdown = exportAnnotationsMarkdown('Paper [A]', [
      { ...highlight, id: 'late', pageNumber: 10, kind: 'area', color: 'rose', quote: '', comment: '图表' },
      highlight, { ...highlight, id: 'first', kind: 'note', quote: '', comment: 'Earlier', createdAt: 1 },
    ]);
    expect(markdown).toBe([
      '# Notes for Paper \\[A\\]', '## Page 2', '### Sticky note · Mint', 'Earlier', '### Highlight · Mint',
      '> First line\n>\n> 第二行', 'Read again.', '## Page 10', '### Area · Rose', '图表',
    ].join('\n\n') + '\n');
  });

  it('handles Cyrillic and CJK, embedded line breaks, tabs, and markup in imported Anki fields', () => {
    const [separator, html, tags, columns, record, trailing] = exportVocabAnkiTsv([
      { ...word, word: 'Кэш' },
    ]).split('\n');
    expect([separator, html, tags, columns]).toEqual([
      '#separator:Tab', '#html:true', '#tags column:3', '#columns:Front\tBack\tTags',
    ]);
    expect(record.split('\t')).toEqual([
      'Кэш<br>/kæʃ/',
      '缓存, &quot;暂存&quot;<br>备用<br>context&#9;&lt;word&gt; &amp; note<br>It says &quot;Cache.&quot;<br>Paper, &quot;A&quot;.pdf · p. 2',
      'LexiPDF',
    ]);
    expect(trailing).toBe('');
  });

  it('encodes an Excel-friendly UTF-8 BOM and RFC 4180 quoted fields and records', () => {
    expect(exportVocabCsv([word, { ...word, word: 'untethered', phonetic: undefined, documentName: undefined,
      pageNumber: undefined }])).toBe(
      '\uFEFFWord,Lemma,Phonetic,Meaning,Context note,Original sentence,Document,Page\r\n'
      + 'Cache,cache,/kæʃ/,"缓存, ""暂存""\r\n备用",context\t<word> & note,"It says ""Cache.""","Paper, ""A"".pdf",2\r\n'
      + 'untethered,cache,,"缓存, ""暂存""\r\n备用",context\t<word> & note,"It says ""Cache.""",,\r\n',
    );
  });

  it('includes word, pronunciation, meaning, original quotation and source in Markdown', () => {
    expect(exportVocabMarkdown([{ ...word, word: '*Cache*' }])).toContain(
      '## \\*Cache\\*\n\n/kæʃ/\n\n缓存, "暂存"\r\n备用\n\ncontext\t<word> & note\n\n> It says "Cache."\n\n'
      + '*Source* Paper, "A".pdf · p. 2',
    );
    expect(exportVocabMarkdown([])).toBe('# Vocabulary\n');
  });
});
