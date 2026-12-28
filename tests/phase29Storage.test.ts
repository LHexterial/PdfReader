import 'fake-indexeddb/auto';
import { sanitizeSessionWindows, validateLayoutNode } from '../src/core/layouts/serialize';
import type { DeskLayout, DeskLayoutsSync, LayoutNode } from '../src/core/phase29Contracts';
import { applyWorkspaceSync, createWorkspaceBackup, parseWorkspaceBackup, restoreWorkspaceBackup } from '../src/core/storage/backup';
import { deskLayoutsStorage, layoutSaveError, mergeDeskLayouts, sanitizeDeskLayout, sanitizeDeskLayouts } from '../src/core/storage/deskLayoutsStorage';
import { openDB, type StoreNames } from 'idb';
import { describe, expect, it } from 'vitest';
import { DB_NAME, DB_VERSION, getDatabase, libraryPreferences, readerStorage, type LexiDatabase } from '../src/core/storage/db';
import { paperLinksStorage } from '../src/core/storage/paperLinksStorage';
import { LINKS_ALGORITHM, type PaperLinksRecord } from '../src/core/phase29Contracts';
import { buildCards } from '../src/core/library/libraryModel';
import type { AnnotationRecord } from '../src/types';

const doc = (id: string) => ({ id, name: id, lastPage: 1, numPages: 2, size: 1, lastOpenedAt: 1 });
const links = (documentId: string): PaperLinksRecord => ({
  documentId, algorithm: LINKS_ALGORITHM, identity: { source: 'detected', title: '河流' }, builtAt: 1, refs: [],
});

it('preserves all nine populated v5 stores and their indexes when adding paperLinks', async () => {
  const old = await openDB(DB_NAME, 5, { upgrade(db) {
    db.createObjectStore('documents', { keyPath: 'id' }).createIndex('byLastOpened', 'lastOpenedAt');
    db.createObjectStore('textIndex', { keyPath: 'documentId' });
    db.createObjectStore('annotations').createIndex('byDocumentId', 'documentId');
    db.createObjectStore('bookmarks').createIndex('byDocumentId', 'documentId');
    db.createObjectStore('vocab').createIndex('byNormalized', 'normalized');
    for (const name of ['settings', 'translationCache', 'customDict', 'documentBlobs']) db.createObjectStore(name);
  } });
  const names = Array.from(old.objectStoreNames);
  for (const name of names) {
    if (name === 'documents') await old.put(name, doc('legacy'));
    else if (name === 'textIndex') await old.put(name, { documentId: 'legacy', texts: new Blob(['text']) });
    else await old.put(name, name === 'documentBlobs' ? Uint8Array.of(1) : { documentId: 'legacy', normalized: name }, 'legacy');
  }
  const rows = await Promise.all(names.map(name => old.getAll(name)));
  old.close();
  const db = await getDatabase();
  expect(db.version).toBe(DB_VERSION);
  expect(db.transaction('paperLinks').store.keyPath).toBe('documentId');
  expect(await Promise.all(names.map(name => db.getAll(name as StoreNames<LexiDatabase>)))).toEqual(rows);
  expect(await db.getFromIndex('documents', 'byLastOpened', 1)).toEqual(doc('legacy'));
  for (const name of ['annotations', 'bookmarks'] as const) {
    expect(await db.countFromIndex(name, 'byDocumentId', 'legacy')).toBe(1);
  }
  expect(await db.countFromIndex('vocab', 'byNormalized', 'vocab')).toBe(1);
});

it('keeps the largest prefix fitting both the UTF-8 and entry caps without modifying input', async () => {
  await readerStorage.saveDocument(doc('large'), Uint8Array.of(1));
  const record = links('large');
  record.refs = Array.from({ length: 450 }, (_, i) => ({ page: i + 1, top: 0, norm: '文"'.repeat(100) }));
  await paperLinksStorage.put(record);
  const saved = (await paperLinksStorage.get('large'))!;
  const length = saved.refs.length;
  expect(length).toBeGreaterThan(0);
  expect(saved.refs).toEqual(record.refs.slice(0, length));
  expect(Buffer.byteLength(JSON.stringify(saved))).toBeLessThanOrEqual(48 * 1024);
  expect(Buffer.byteLength(JSON.stringify({ ...record, refs: record.refs.slice(0, length + 1) }))).toBeGreaterThan(48 * 1024);
  expect(record.refs).toHaveLength(450);
  for (const ref of record.refs) ref.norm = 'a';
  await paperLinksStorage.put(record);
  expect((await paperLinksStorage.get('large'))?.refs).toHaveLength(400);
  expect((await paperLinksStorage.getMany(['none', 'large'])).map(found => found?.documentId)).toEqual([undefined, 'large']);
  record.identity.title = '文'.repeat(20000);
  await expect(paperLinksStorage.put(record)).rejects.toThrow('paper-links-cap');
  await paperLinksStorage.delete('large');
  expect(await paperLinksStorage.get('large')).toBeUndefined();
});

it('keeps links through blob eviction but removes them with the document even if a worker finishes late', async () => {
  await readerStorage.saveDocument(doc('source'), Uint8Array.of(1));
  await paperLinksStorage.put(links('source'));
  await readerStorage.saveDocument(doc('new'), Uint8Array.of(2), { maxTotalBytes: 1 });
  expect(await readerStorage.getDocumentBytes('source')).toBeUndefined();
  expect(await paperLinksStorage.list()).toContainEqual(links('source'));
  await readerStorage.removeDocument('source');
  expect(await paperLinksStorage.get('source')).toBeUndefined();
  await paperLinksStorage.put(links('source'));
  expect(await paperLinksStorage.get('source')).toBeUndefined();
});

it('keeps the old view and sort when the shelf switch is absent or malformed', () => {
  const prefs = { sort: 'added', view: 'grid' };
  for (const shelf of [true, false, undefined, 'yes']) {
    expect(libraryPreferences({ ...prefs, shelf }, false).library)
      .toStrictEqual(typeof shelf === 'boolean' ? { ...prefs, shelf } : prefs);
  }
});

it('tallies only highlight colours on each card, even when the PDF is uncached', () => {
  const note: AnnotationRecord = { id: 'a', documentId: 'a', kind: 'highlight', color: 'mint',
    pageNumber: 1, rects: [], quote: '', comment: '', createdAt: 1, updatedAt: 1 };
  const cards = buildCards({ documents: [doc('a'), doc('b')], sessions: [], cachedIds: [], collections: [], vocab: [],
    annotations: [note, { ...note, id: 'b' }, { ...note, id: 'c', color: 'rose' }, { ...note, id: 'd', kind: 'note' }] });
  expect(cards[0]).toMatchObject({ notes: 4, colors: { mint: 2, rose: 1 } });
  expect(cards[1].colors).toEqual({});
});

describe('desk layout sync', () => {
  const day = 86400000;
  const leaf: LayoutNode = { kind: 'leaf', documentId: 'paper', anchor: { page: 4, x: .5, y: .3 },
    fitMode: 'manual', scale: 1.5, viewMode: 'double', rotation: 90, placeholders: [{ slot: 1, page: 3, y: .2 }] };
  const split = (first: LayoutNode, second: LayoutNode): LayoutNode =>
    ({ kind: 'split', direction: 'vertical', first, second, ratio: .47 });
  const layout = (n: number): DeskLayout => ({
    id: 'd_' + n.toString(36).padStart(10, '0'), name: 'Thesis', order: n, tree: split(leaf, { ...leaf, documentId: 'other' }),
    activeLeaf: 1, panels: { sidebar: 'rail', sidebarTab: 'outline', inspector: true, inspectorTab: 'notes' },
    positions: true, createdAt: 0, updatedAt: n,
  });
  const data = (...layouts: DeskLayout[]): DeskLayoutsSync => ({ layouts, marks: [] });
  const stale = layout(1);
  const deletion = { ...stale, removedAt: day };
  const compact = { id: stale.id, removedAt: day };
  const deleted = data(deletion);
  const offline = data(stale);

  it('checks viewport anchors, placeholder slots, active pane and tree bounds', () => {
    expect(sanitizeDeskLayout({ ...stale, name: '  Thesis  ', injected: true })).toEqual(stale);
    for (const change of [{ name: ' ' }, { name: 'x'.repeat(41) }, { activeLeaf: 2 }, { tree: null },
      { panels: {} }, { id: 'bad' }, { removedAt: NaN }, { updatedAt: -1 }]) {
      expect(sanitizeDeskLayout({ ...stale, ...change })).toBeUndefined();
    }
    const four = split(stale.tree, stale.tree);
    expect(validateLayoutNode(four)).toEqual(four);
    expect(validateLayoutNode(split(four, leaf))).toBeUndefined();
    expect(validateLayoutNode({ ...four, ratio: 1 })).toMatchObject({ ratio: .82 });
    expect(validateLayoutNode({ ...four, ratio: NaN })).toBeUndefined();
    expect(validateLayoutNode({ ...leaf, anchor: { page: 0, y: 1 } })).toBeUndefined();
    const mark = { slot: 2, page: 1, y: .5 };
    expect(validateLayoutNode({ ...leaf, placeholders: [mark, mark] })).toBeUndefined();
    expect(sanitizeSessionWindows({ tree: four, activeLeaf: 3 })).toEqual({ tree: four, activeLeaf: 3 });
    expect(sanitizeSessionWindows({ tree: four, activeLeaf: -1 })).toBeUndefined();
  });

  it('compacts at 90 days and prevents resurrection after 120 days offline', () => {
    expect(mergeDeskLayouts(deleted, offline, 91 * day - 1)).toEqual(deleted);
    const result = mergeDeskLayouts(deleted, data(), 91 * day);
    expect(result).toEqual({ layouts: [], marks: [compact] });
    expect(mergeDeskLayouts(offline, result, 120 * day)).toEqual(result);
    expect(mergeDeskLayouts(offline, result, 401 * day - 1)).toEqual(result);
    expect(mergeDeskLayouts(offline, result, 401 * day)).toEqual(data());
  });

  it('can revive a stale copy after the mark was forgotten at 400 days', () => {
    const forgotten = mergeDeskLayouts(deleted, data(layout(2)), 401 * day);
    const revived = mergeDeskLayouts(forgotten, offline, 500 * day);
    expect(revived).toEqual(data(stale, layout(2)));
    expect(mergeDeskLayouts(offline, revived, 500 * day)).toEqual(revived);
  });

  it('keeps an edit made after removal, and resolves equal clocks deterministically', () => {
    const edited = data({ ...stale, updatedAt: 30 * day });
    const marks = mergeDeskLayouts(deleted, data(), 120 * day);
    expect(mergeDeskLayouts(edited, marks, 120 * day)).toEqual(edited);
    expect(mergeDeskLayouts(deleted, edited, 31 * day)).toEqual(edited);
    expect(mergeDeskLayouts(deleted, data({ ...stale, updatedAt: day }), day)).toEqual(deleted);
    const changed = data({ ...stale, positions: false });
    expect(mergeDeskLayouts(offline, changed, day)).toEqual(mergeDeskLayouts(changed, offline, day));
    expect(mergeDeskLayouts(offline, data(), day)).toEqual(offline);
  });

  it('retains the newest 200 compact marks after resolving all conflicts', () => {
    const many = data(...Array.from({ length: 201 }, (_, i) => ({ ...layout(i), removedAt: day + i })));
    const result = mergeDeskLayouts(many, data(layout(0)), 120 * day);
    expect(result.layouts).toEqual([]);
    expect(result.marks).toHaveLength(200);
    expect(result.marks.at(-1)).toEqual({ id: stale.id, removedAt: day + 1 });
  });

  it('keeps 30 same-named records and applies the 24 limit only to new saves', () => {
    const all = Array.from({ length: 100 }, (_, i) => layout(i));
    const result = mergeDeskLayouts(data(...all.slice(0, 20)), data(...all.slice(20, 30)), day);
    expect(result.layouts).toEqual(all.slice(0, 30));
    expect(layoutSaveError(result.layouts, 'More')).toBe('layouts.full');
    expect(layoutSaveError(result.layouts, 'More', stale.id)).toBeUndefined();
    expect(layoutSaveError(result.layouts.slice(6), 'New')).toBe('layouts.full');
    expect(layoutSaveError(result.layouts.slice(7), 'New')).toBeUndefined();
    expect(layoutSaveError(result.layouts.slice(7), ' THESIS ')).toBe('layouts.duplicateName');
    expect(sanitizeDeskLayouts(data(...all)).layouts).toEqual(all.slice(4));
  });

  it('restores a dropped field after a v0.16 push, before the offline device returns', async () => {
    await deskLayoutsStorage.write(deleted);
    const { snapshot } = await applyWorkspaceSync(null, 2 * day);
    const legacy = structuredClone(snapshot);
    delete legacy.data.deskLayouts;
    legacy.appVersion = '0.16.0';
    const restored = await applyWorkspaceSync(legacy, 120 * day);
    expect(restored.snapshot.data.deskLayouts).toEqual({ layouts: [], marks: [compact] });
    await deskLayoutsStorage.write(offline);
    const sync = await applyWorkspaceSync(restored.snapshot, 120 * day);
    expect(sync.localChanged).toBe(true);
    expect(await deskLayoutsStorage.read()).toEqual({ layouts: [], marks: [compact] });
    expect((await applyWorkspaceSync(sync.snapshot, 120 * day)).localChanged).toBe(false);
  });

  it('round-trips split layouts and compact marks, excluding derived links from backups', async () => {
    const payload = { layouts: [layout(2)], marks: [{ id: stale.id, removedAt: Date.now() - 100 * day }] };
    await deskLayoutsStorage.write(payload);
    const backup = parseWorkspaceBackup(JSON.stringify(await createWorkspaceBackup()));
    expect(backup.data.deskLayouts).toEqual(payload);
    expect(backup.data).not.toHaveProperty('paperLinks');
    await deskLayoutsStorage.write(data(layout(3)));
    await restoreWorkspaceBackup(backup, 'merge');
    expect((await deskLayoutsStorage.read()).layouts).toEqual([layout(2), layout(3)]);
    await restoreWorkspaceBackup(backup, 'replace');
    expect(await deskLayoutsStorage.read()).toEqual(payload);
    delete backup.data.deskLayouts;
    await restoreWorkspaceBackup(backup, 'merge');
    expect(await deskLayoutsStorage.read()).toEqual(payload);
  });
});
