import { resolveAmbience } from '../src/store/readerState';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { annotationStorage, bookmarkStorage, DB_VERSION, defaultSyncSettings, getDatabase, syncStorage, translationStorage, vocabStorage } from '../src/core/storage/db';
import { mergeWorkspaceSnapshots, TOMBSTONE_TTL_MS } from '../src/core/storage/syncMerge';
import { serializeSyncSnapshot } from '../src/core/sync/types';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { DEFAULT_PREFERENCES } from '../src/store/readerState';
import type { AnnotationRecord, BookmarkRecord, PdfDocumentMeta, VocabEntry, WorkspaceBackupV1 } from '../src/types';

const now = Date.UTC(2026, 10, 26);
const updatedAt = now - 1000;
const times = { createdAt: updatedAt - 1000, updatedAt };
const note: AnnotationRecord = {
  ...times, id: 'note-a', documentId: 'doc', pageNumber: 1, kind: 'highlight', color: 'amber',
  quote: 'Local quote', comment: 'Local note', rects: [],
};
const word: VocabEntry = { ...times, id: 'word-a', word: 'Robust', normalized: 'robust', summaryZh: '稳健的' };
const bookmark: BookmarkRecord = { ...times, id: 'bookmark-a', documentId: 'doc', pageNumber: 1, title: 'Local bookmark' };
const doc: PdfDocumentMeta = {
  id: 'doc', name: 'Reference.pdf', size: 100, numPages: 5, lastOpenedAt: updatedAt,
  lastPage: 2, scale: 1, importedPdfAnnotIds: ['x', 'y'], pdfAnnotationsSuppressed: true,
};

function snapshot(data: Partial<WorkspaceBackupV1['data']> = {}, at = updatedAt): WorkspaceBackupV1 {
  return {
    format: 'lexipdf-workspace-backup', version: 1, appVersion: '0.4.0', exportedAt: at, includesApiKey: false,
    data: { documents: [], annotations: [], vocab: [], bookmarks: [], ...data },
  };
}

beforeEach(async () => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const db = await getDatabase();
  await Promise.all((['documents', 'documentBlobs', 'annotations', 'vocab', 'bookmarks', 'settings'] as const)
    .map((store) => db.clear(store)));
});

afterEach(() => vi.restoreAllMocks());

describe('workspace sync merge', () => {
  it('selects the latest record from either device and merges document progress, import IDs, and preferences', () => {
    const local = snapshot({
      documents: [doc], annotations: [note, { ...note, id: 'local-only' }], vocab: [word], bookmarks: [bookmark],
      readerPreferences: { ...DEFAULT_PREFERENCES, theme: 'sepia' },
    });
    const remote = snapshot({
      documents: [{ ...doc, lastPage: 4, scale: 1.6, lastOpenedAt: now, importedPdfAnnotIds: ['z', 'y'], pdfAnnotationsSuppressed: false }],
      annotations: [{ ...note, comment: 'Remote edit', updatedAt: now }, { ...note, id: 'remote-only' }],
      vocab: [{ ...word, id: 'word-b', summaryZh: '强健的', updatedAt: now }],
      bookmarks: [{ ...bookmark, title: 'Old bookmark', updatedAt: updatedAt - 1 }],
      readerPreferences: { ...DEFAULT_PREFERENCES, theme: 'dark' },
    }, now);

    const merged = mergeWorkspaceSnapshots(local, remote, now);
    expect(merged).toEqual(mergeWorkspaceSnapshots(remote, local, now));
    expect(merged.data.annotations.map(({ id }) => id)).toEqual(['local-only', 'note-a', 'remote-only']);
    expect(merged.data.annotations.find(({ id }) => id === note.id)?.comment).toBe('Remote edit');
    expect(merged.data.vocab).toEqual([remote.data.vocab[0]]);
    expect(merged.data.bookmarks).toEqual([bookmark]);
    expect(merged.data.documents).toEqual([{
      ...remote.data.documents[0], importedPdfAnnotIds: ['x', 'y', 'z'], pdfAnnotationsSuppressed: true,
    }]);
    expect(merged.data.readerPreferences?.theme).toBe('dark');
  });

  it('resolves equal timestamps consistently when devices have different values', () => {
    const local = snapshot({ annotations: [note], readerPreferences: { ...DEFAULT_PREFERENCES, theme: 'light' } });
    const remote = snapshot({
      annotations: [{ ...note, comment: 'Second edit' }], readerPreferences: { ...DEFAULT_PREFERENCES, theme: 'sepia' },
    });
    expect(mergeWorkspaceSnapshots(local, remote, now)).toEqual(mergeWorkspaceSnapshots(remote, local, now));
  });

  it('prevents deletions resurfacing, restores edits at or after deletion, and prunes expired tombstones', () => {
    const original = snapshot({ annotations: [note], vocab: [word], bookmarks: [bookmark] });
    const deleted = snapshot({
      tombstones: {
        annotations: { [note.id]: now, expired: now - TOMBSTONE_TTL_MS - 1, boundary: now - TOMBSTONE_TTL_MS },
        vocab: { [word.normalized]: now },
        bookmarks: { [bookmark.id]: now },
      },
    });
    const merged = mergeWorkspaceSnapshots(deleted, {
      ...original, data: { ...original.data, tombstones: { annotations: { [note.id]: updatedAt }, vocab: {}, bookmarks: {} } },
    }, now);
    expect(merged.data).toMatchObject({
      annotations: [], vocab: [], bookmarks: [],
      tombstones: {
        annotations: { [note.id]: now, boundary: now - TOMBSTONE_TTL_MS },
        vocab: { [word.normalized]: now }, bookmarks: { [bookmark.id]: now },
      },
    });
    expect(merged.data.tombstones?.annotations).not.toHaveProperty('expired');
    expect(mergeWorkspaceSnapshots(merged, original, now)).toEqual(merged);

    const edited = snapshot({
      annotations: [{ ...note, updatedAt: now }],
      vocab: [{ ...word, id: 'new-word-id', updatedAt: now + 1 }],
      bookmarks: [{ ...bookmark, updatedAt: now }],
    });
    const revived = mergeWorkspaceSnapshots(merged, edited, now);
    expect(revived.data).toMatchObject(edited.data);
    expect(revived.data.tombstones).toEqual({ annotations: { boundary: now - TOMBSTONE_TTL_MS }, vocab: {}, bookmarks: {} });
  });
});

describe('IndexedDB workspace snapshots', () => {
  it('records deletes, tolerates same-millisecond writes, and clears tombstones on re-save', async () => {
    const db = await getDatabase();
    expect(db.version).toBe(DB_VERSION);
    await db.put('settings', { annotations: { expired: now - TOMBSTONE_TTL_MS - 1 }, vocab: {}, bookmarks: {} }, 'tombstones');
    await Promise.all([annotationStorage.save({ ...note, updatedAt: now }), vocabStorage.save(word), bookmarkStorage.save(bookmark)]);
    await Promise.all([annotationStorage.remove(note.id), vocabStorage.remove(word.id), bookmarkStorage.remove(bookmark.id)]);
    const removed = await createWorkspaceBackup();
    expect(removed.data).toMatchObject({
      annotations: [], vocab: [], bookmarks: [],
      tombstones: { annotations: { [note.id]: now + 1 }, vocab: { robust: now }, bookmarks: { [bookmark.id]: now } },
    });
    const localKey = 'local-secret';
    await translationStorage.writeSettings({
      ...defaultTranslationSettings, ai: { ...defaultTranslationSettings.ai, apiKey: localKey },
    });
    await Promise.all([
      annotationStorage.save({ ...note, updatedAt: now }),
      vocabStorage.save({ ...word, word: ' ROBUST ', id: 'new-word' }),
      bookmarkStorage.save(bookmark),
    ]);
    const saved = await createWorkspaceBackup();
    expect(saved.data.tombstones).toEqual({ annotations: {}, vocab: {}, bookmarks: {} });
    expect(mergeWorkspaceSnapshots(removed, saved, now).data).toMatchObject({
      annotations: [{ id: note.id }], vocab: [{ id: 'new-word' }], bookmarks: [{ id: bookmark.id }],
    });
    expect((await translationStorage.readSettings())?.ai.apiKey).toBe(localKey);
  });

  it('round-trips tombstones, applies them on restore, and parses legacy v1 files', async () => {
    const legacy = snapshot({ annotations: [note] });
    expect(parseWorkspaceBackup(JSON.stringify(legacy)).data.tombstones).toBeUndefined();
    await restoreWorkspaceBackup(legacy);
    expect(await annotationStorage.get(note.id)).toEqual(note);

    const deletion = snapshot({ tombstones: { annotations: { [note.id]: now }, vocab: {}, bookmarks: {} } });
    await restoreWorkspaceBackup(parseWorkspaceBackup(JSON.stringify(deletion)));
    expect(await annotationStorage.get(note.id)).toBeUndefined();
    expect((await createWorkspaceBackup()).data.tombstones).toEqual(deletion.data.tombstones);
  });

  it('keeps the local AI key and strips AI keys and sync credentials from cloud payloads', async () => {
    const config = {
      ...defaultSyncSettings,
      backend: 'github-gist' as const,
      githubGist: { ...defaultSyncSettings.githubGist, token: 'local-pat' },
      webdav: { url: 'https://example.test/reading.json', username: 'reader', password: 'local-dav-password' },
    };
    await syncStorage.writeSettings(config);
    await translationStorage.writeSettings({
      ...defaultTranslationSettings, ai: { ...defaultTranslationSettings.ai, apiKey: 'local-ai-secret' },
    });
    const translationSettings = {
      ...defaultTranslationSettings, targetLang: 'fr', ai: { ...defaultTranslationSettings.ai, apiKey: 'remote-ai-secret' },
    };
    const remote = { ...snapshot({ translationSettings }, now + 10), includesApiKey: true };
    const { snapshot: merged } = await applyWorkspaceSync(remote, now);

    expect(merged.includesApiKey).toBe(false);
    expect(merged.data.translationSettings?.ai).not.toHaveProperty('apiKey');
    expect(await translationStorage.readSettings()).toMatchObject({ targetLang: 'fr', ai: { apiKey: 'local-ai-secret' } });
    expect(await syncStorage.readSettings()).toEqual(config);

    const withExtras = { ...remote, sync: config, data: { ...remote.data, sync: config } };
    const payload = serializeSyncSnapshot(withExtras);
    expect(payload).not.toMatch(/apiKey|remote-ai-secret|local-ai-secret|local-pat|local-dav-password|"sync"/);
    expect(JSON.parse(payload)).toMatchObject({ includesApiKey: false, data: { translationSettings: { targetLang: 'fr' } } });
    expect(JSON.stringify(await createWorkspaceBackup({ includeApiKey: true }))).not.toMatch(/local-pat|local-dav-password/);
  });
});

it('syncs library clocks and collections but never uploads or overwrites local cache choices', async () => {
  const db = await getDatabase();
  const item = { id: 'c_1234567890', name: 'Paper', order: 0, ...times };
  await db.put('documents', { ...doc, pinned: true, pinnedAt: now, keepCached: true, finishedAt: 3 });
  await db.put('settings', { [item.id]: item }, 'libraryCollections');
  const removed = { ...item, removedAt: now };
  const remote = snapshot({ collections: [removed], documents: [
    { ...doc, keepCached: false, lastOpenedAt: now, pinned: false, pinnedAt: 1, finishedAt: 5, collections: [item.id], collectionsUpdatedAt: now },
    { ...doc, id: 'other', keepCached: true },
  ] });
  const result = await applyWorkspaceSync(remote, now);
  expect(serializeSyncSnapshot(remote)).not.toContain('keepCached');
  expect(JSON.stringify(result)).not.toContain('keepCached');
  expect(await db.get('documents', doc.id)).toMatchObject({ keepCached: true, pinned: true, finishedAt: 3, collections: [item.id] });
  expect(await db.get('documents', 'other')).not.toHaveProperty('keepCached');
  expect(await db.get('settings', 'libraryCollections')).toEqual({ [item.id]: removed });
});

it('syncs margin settings and the latest citation edit or clear independent of progress', () => {
  const record = { type: 'article', title: 'A', authors: [], key: 'a', edited: [], updatedAt: 1 } as const;
  const prefs = { ...DEFAULT_PREFERENCES, notesRoom: true, ambience: { ...resolveAmbience({}),
    paper: { ...resolveAmbience({}).paper, marginNotes: 'ticks' as const } } };
  for (const time of [1, 3]) {
    const citation = { ...record, authors: [], edited: [], updatedAt: time };
    const clear = { cleared: true, updatedAt: 2 } as const;
    const a = snapshot({ documents: [{ ...doc, citation }] });
    const b = snapshot({ documents: [{ ...doc, lastOpenedAt: 1, citation: clear }], readerPreferences: prefs }, now);
    for (const [x,y] of [[a,b],[b,a]]) {
      const { data } = mergeWorkspaceSnapshots(x,y,now);
      expect(data.documents[0].citation).toEqual(time === 1 ? clear : citation);
      expect(data.readerPreferences).toEqual(prefs);
    }
  }
});
