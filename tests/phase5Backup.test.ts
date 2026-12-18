import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup,
} from '../src/core/storage/backup';
import {
  annotationStorage, bookmarkStorage, getDatabase, readerStorage, translationStorage, vocabStorage,
} from '../src/core/storage/db';
import { exportAnnotationsMarkdown } from '../src/core/storage/exporters';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { AnnotationRecord, BookmarkRecord, PdfDocumentMeta, VocabEntry } from '../src/types';

beforeEach(async () => {
  const db = await getDatabase();
  await Promise.all([
    db.clear('documents'),
    db.clear('documentBlobs'),
    db.clear('annotations'),
    db.clear('vocab'),
    db.clear('bookmarks'),
    db.clear('settings'),
  ]);
});

const sampleDoc: PdfDocumentMeta = {
  id: 'doc-a', name: 'Paper.pdf', size: 1234, numPages: 10, lastPage: 4, lastOpenedAt: 1000,
};

const sampleNote: AnnotationRecord = {
  id: 'n-1', documentId: 'doc-a', pageNumber: 2, kind: 'highlight', color: 'amber',
  rects: [{ x: 0.1, y: 0.2, width: 0.4, height: 0.05 }],
  quote: 'Attention is all you need.', comment: 'Classic quote', createdAt: 1000, updatedAt: 2000,
};

const sampleWord: VocabEntry = {
  id: 'v-1', word: 'Resilient', normalized: 'resilient', summaryZh: '有韧性的',
  documentId: 'doc-a', documentName: 'Paper.pdf', pageNumber: 2, createdAt: 1000, updatedAt: 2000,
};

const sampleBookmark: BookmarkRecord = {
  id: 'b-1', documentId: 'doc-a', pageNumber: 5, title: 'Architecture', createdAt: 1000, updatedAt: 2000,
};

describe('Phase 5 workspace backup & restore', () => {
  it('exports structured snapshot with API key redacted by default and optional inclusion', async () => {
    await readerStorage.saveDocument(sampleDoc, new Uint8Array([1, 2, 3]));
    await annotationStorage.save(sampleNote);
    await vocabStorage.save(sampleWord);
    await bookmarkStorage.save(sampleBookmark);
    await translationStorage.writeSettings({
      ...defaultTranslationSettings,
      ai: { enabled: true, baseUrl: 'https://api.example/v1', model: 'gpt-x', apiKey: 'sk-secret-123' },
    });

    const redacted = await createWorkspaceBackup();
    expect(redacted.format).toBe('lexipdf-workspace-backup');
    expect(redacted.includesApiKey).toBe(false);
    expect(redacted.data.translationSettings?.ai.apiKey).toBe('');
    expect(redacted.data.annotations).toHaveLength(1);
    expect(redacted.data.vocab).toHaveLength(1);
    expect(redacted.data.bookmarks).toHaveLength(1);

    const withKey = await createWorkspaceBackup({ includeApiKey: true });
    expect(withKey.includesApiKey).toBe(true);
    expect(withKey.data.translationSettings?.ai.apiKey).toBe('sk-secret-123');
  });

  it('rejects invalid backup JSON or unsupported versions', () => {
    expect(() => parseWorkspaceBackup('not json')).toThrow();
    expect(() => parseWorkspaceBackup(JSON.stringify({ format: 'other', version: 1, data: {} }))).toThrow();
    expect(() => parseWorkspaceBackup(JSON.stringify({ format: 'lexipdf-workspace-backup', version: 99, data: {} }))).toThrow();
  });

  it('round-trips the zoom step preference through backup and restore', async () => {
    await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, zoomStepPercent: 3 });
    const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
    await readerStorage.writePreferences(DEFAULT_PREFERENCES);
    await restoreWorkspaceBackup(backup, 'replace');
    expect(await readerStorage.readPreferences()).toMatchObject({ zoomStepPercent: 3 });
  });

  it('merges by updatedAt while preserving local records and local API key, and supports full replace mode', async () => {
    await annotationStorage.save(sampleNote);
    await annotationStorage.save({ ...sampleNote, id: 'n-local-only', comment: 'Local only', updatedAt: 1500 });
    await vocabStorage.save(sampleWord);
    await translationStorage.writeSettings({
      ...defaultTranslationSettings,
      ai: { enabled: true, baseUrl: 'https://api.example/v1', model: 'gpt-x', apiKey: 'sk-keep-me' },
    });

    const incoming = parseWorkspaceBackup(JSON.stringify({
      format: 'lexipdf-workspace-backup',
      version: 1,
      exportedAt: 5000,
      appVersion: '0.2.0',
      includesApiKey: false,
      data: {
        documents: [sampleDoc],
        annotations: [
          { ...sampleNote, comment: 'Newer from backup', updatedAt: 4000 },
          { ...sampleNote, id: 'n-incoming', comment: 'Brand new', updatedAt: 3000 },
        ],
        vocab: [
          { ...sampleWord, id: 'v-other-id', summaryZh: '坚韧的（新版）', updatedAt: 4000 },
        ],
        bookmarks: [sampleBookmark],
        translationSettings: {
          ...defaultTranslationSettings,
          targetLang: 'ja',
          ai: { enabled: true, baseUrl: 'https://api.example/v1', model: 'gpt-x', apiKey: '' },
        },
      },
    }));

    // Merge mode
    await restoreWorkspaceBackup(incoming, 'merge');
    const mergedNotes = await annotationStorage.listAll();
    expect(mergedNotes).toHaveLength(3);
    expect(mergedNotes.find((n) => n.id === 'n-1')?.comment).toBe('Newer from backup');
    expect(mergedNotes.find((n) => n.id === 'n-local-only')?.comment).toBe('Local only');

    const mergedVocab = await vocabStorage.list();
    expect(mergedVocab).toHaveLength(1);
    expect(mergedVocab[0].summaryZh).toBe('坚韧的（新版）');

    const settings = await translationStorage.readSettings();
    expect(settings?.targetLang).toBe('ja');
    expect(settings?.ai.apiKey).toBe('sk-keep-me');

    // Replace mode
    await restoreWorkspaceBackup(incoming, 'replace');
    const replacedNotes = await annotationStorage.listAll();
    expect(replacedNotes.map((n) => n.id).sort()).toEqual(['n-1', 'n-incoming']);
    expect((await translationStorage.readSettings())?.ai.apiKey).toBe('sk-keep-me');
  });
});

describe('Phase 5 Markdown export presets', () => {
  it('formats Standard, Obsidian, and Outline presets accurately', () => {
    const notes = [sampleNote];
    const standard = exportAnnotationsMarkdown('Paper.pdf', notes, 'standard');
    expect(standard).toContain('# Notes for Paper.pdf');
    expect(standard).toContain('## Page 2');
    expect(standard).toContain('### Highlight · Amber');

    const obsidian = exportAnnotationsMarkdown('Paper.pdf', notes, 'obsidian');
    expect(obsidian).toMatch(/^---\n/);
    expect(obsidian).toContain('title: "Paper.pdf"');
    expect(obsidian).toContain('> [!quote] Page 2 · Highlight (Amber)');
    expect(obsidian).toContain('> #p2');

    const outline = exportAnnotationsMarkdown('Paper.pdf', notes, 'outline');
    expect(outline).toContain('- **p.2** (Highlight) "Attention is all you need." — Classic quote');
  });
});

it('backs up library preferences and ignores a foreign cache flag even on replace', async () => {
  const library = { sort: 'added', view: 'grid' } as const;
  await readerStorage.writePreferences({ ...DEFAULT_PREFERENCES, library, indexFullText: false });
  await readerStorage.saveDocument({ ...sampleDoc, keepCached: true }, new Uint8Array(1));
  const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
  expect(backup.data.readerPreferences).toMatchObject({ library, indexFullText: false });
  expect(backup.data.documents[0]).not.toHaveProperty('keepCached');
  backup.data.documents[0].keepCached = false;
  await restoreWorkspaceBackup(backup, 'replace');
  expect((await readerStorage.getDocument(sampleDoc.id))?.keepCached).toBe(true);
});

it('keeps a newer citation clear from a backup with older reading progress', async () => {
  await readerStorage.saveDocument({ ...sampleDoc, citation: { cleared: true, updatedAt: 4 } }, new Uint8Array(1));
  const file = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
  await readerStorage.saveDocument({ ...sampleDoc, lastOpenedAt: 2000 }, new Uint8Array(1));
  await readerStorage.updateDocumentMeta(sampleDoc.id, { citation: { cleared: true, updatedAt: 2 } });
  await restoreWorkspaceBackup(file, 'merge');
  expect(await readerStorage.getDocument(sampleDoc.id)).toMatchObject({ lastOpenedAt: 2000, citation: { cleared: true, updatedAt: 4 } });
});
