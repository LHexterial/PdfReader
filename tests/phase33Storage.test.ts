import 'fake-indexeddb/auto';
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanPages, mergePages, newPage, QUOTE_LIMIT, revise, textBlock, visible } from '../src/core/notebook/model';
import { expiresAt, replyContent, sourceText, toNotebookPage, type Sheet, type SheetBlock } from '../src/core/sheet/model';

const DB = 'lexipdf-db';
const DAY = 86_400_000;
const doc = (id: string) => ({ id, name: id + '.pdf', lastPage: 1, numPages: 2, size: 1, lastOpenedAt: 1 });
const written = (id: string, text: string, more: Partial<SheetBlock> = {}): SheetBlock =>
  ({ ...replyContent(text), id, author: 'ai', edited: 0, order: 0, updatedAt: 0, ...more });

/** A window of its own: fresh modules, so its own connection, queue and unsaved edits. */
async function openWindow() {
  vi.resetModules();
  const db = await import('../src/core/storage/db');
  return { ...db, ...await import('../src/core/sheet/storage'), backup: await import('../src/core/storage/backup') };
}
const windows: Awaited<ReturnType<typeof openWindow>>[] = [];
async function start() { const w = await openWindow(); windows.push(w); return w; }

beforeEach(() => { vi.useRealTimers(); });
afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const w of windows.splice(0)) { await w.flushSheets().catch(() => {}); (await w.getDatabase()).close(); }
  await deleteDB(DB);
});

/** The schema of each version as it shipped, written out so a change to db.ts can't hide a broken upgrade. */
const added: Record<number, (db: IDBPDatabase, store: (name: string) => { createIndex(name: string, key: string): unknown }) => void> = {
  1: db => {
    db.createObjectStore('documents', { keyPath: 'id' }).createIndex('byLastOpened', 'lastOpenedAt');
    for (const name of ['documentBlobs', 'annotations', 'vocab', 'translationCache', 'settings']) db.createObjectStore(name);
  },
  2: db => { db.createObjectStore('customDict'); },
  3: db => { db.createObjectStore('bookmarks'); },
  4: (_db, store) => {
    store('annotations').createIndex('byDocumentId', 'documentId');
    store('bookmarks').createIndex('byDocumentId', 'documentId');
    store('vocab').createIndex('byNormalized', 'normalized');
  },
  5: db => { db.createObjectStore('textIndex', { keyPath: 'documentId' }); },
  6: db => { db.createObjectStore('paperLinks', { keyPath: 'documentId' }); },
  8: db => {
    db.createObjectStore('conversations', { keyPath: 'documentId' });
    db.createObjectStore('conversationMessages');
    db.createObjectStore('notebookPages', { keyPath: 'id' });
    db.createObjectStore('assistantProposals', { keyPath: 'id' }).createIndex('byDocumentId', 'documentId');
  },
};
/** `closes` is what every released version does when a newer one wants to upgrade. */
async function oldVersion(version: number, closes = true) {
  const db: IDBPDatabase = await openDB(DB, version, {
    upgrade(db, _old, _new, tx) {
      for (const [v, add] of Object.entries(added)) if (Number(v) <= version) add(db, name => tx.objectStore(name) as never);
    },
    blocking() { if (closes) db.close(); },
  });
  for (const name of db.objectStoreNames) {
    const row = name === 'documentBlobs' ? Uint8Array.of(1, 2) : { ...doc('legacy'), documentId: 'legacy', normalized: name };
    await (db.transaction(name).store.keyPath ? db.put(name, row) : db.put(name, row, 'legacy'));
  }
  return db;
}
const contents = (db: IDBPDatabase, names: string[]) => Promise.all(names.map(async name => ({
  name, rows: await db.getAll(name), keys: await db.getAllKeys(name), indexes: [...db.transaction(name).store.indexNames],
})));

describe('the database upgrade', () => {
  it.each([1, 2, 3, 4, 5, 6, 8])('adds only the sheets to version %i and keeps every row', async version => {
    const old = await oldVersion(version);
    const names = [...old.objectStoreNames];
    const before = await contents(old, names);
    expect(before.every(store => store.rows.length === 1)).toBe(true);
    old.close();
    const app = await start();
    const db = await app.getDatabase() as unknown as IDBPDatabase;
    expect(db.version).toBe(app.DB_VERSION);
    expect([...db.objectStoreNames]).toHaveLength(15);
    for (const [i, store] of (await contents(db, names)).entries()) {
      expect(store).toEqual({ ...before[i], indexes: expect.arrayContaining(before[i].indexes) });
    }
    expect(db.transaction('studySheets').store.keyPath).toBe('id');
    expect([...db.transaction('studySheets').store.indexNames]).toEqual(['byDocumentId']);
    if (version === 8) {
      expect([...db.objectStoreNames].filter(name => !names.includes(name))).toEqual(['studySheets']);
    }
  });

  it('upgrades once when two windows start together, and both can write', async () => {
    (await oldVersion(8)).close();
    const [a, b] = [await start(), await start()];
    const [one, two] = await Promise.all([a.getDatabase(), b.getDatabase()]);
    expect([one.version, two.version]).toEqual([a.DB_VERSION, a.DB_VERSION]);
    a.saveSheet(a.newSheet('legacy', 'From A'));
    b.saveSheet(b.newSheet('legacy', 'From B'));
    await Promise.all([a.flushSheets(), b.flushSheets()]);
    expect((await a.loadSheets('legacy')).map(s => s.title).sort()).toEqual(['From A', 'From B']);
  });

  it('lets an old window finish its write, then closes it instead of letting it write to the new version', async () => {
    const old = await oldVersion(8);
    const write = old.put('notebookPages', { id: 'late', title: 'Typed in the old window' });
    const app = await start();
    const db = await app.getDatabase();
    await write;
    expect(await db.get('notebookPages', 'late')).toMatchObject({ title: 'Typed in the old window' });
    await expect((async () => old.put('notebookPages', { id: 'x' }))()).rejects.toThrow();
    await expect(openDB(DB, 8)).rejects.toMatchObject({ name: 'VersionError' });
  });

  it('waits for an old window that doesn’t close, without losing anything', async () => {
    const old = await oldVersion(8, false);
    const app = await start();
    let opened = false;
    const waiting = app.getDatabase().then(db => { opened = true; return db; });
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(opened).toBe(false);
    await old.put('notebookPages', { id: 'late' });
    old.close();
    expect(await (await waiting).get('notebookPages', 'late')).toEqual({ id: 'late' });
  });
});

describe('keeping sheets', () => {
  async function desk() {
    const app = await start();
    const db = await app.getDatabase();
    for (const id of ['A', 'B']) await db.put('documents', doc(id));
    return { ...app, db };
  }

  it('saves at most twice a second while text keeps arriving, and always the latest', async () => {
    const { saveSheet, newSheet, db } = await desk();
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    let sheet = newSheet('A', 'Power');
    const began = performance.now();
    for (let i = 0; performance.now() - began < 1250; i++) {
      sheet = revise(sheet, [written('k', 'Text ' + i)]);
      saveSheet(sheet);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    // A timer restarted by every change would not have saved at all yet.
    expect(put.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(put.mock.calls.length).toBeLessThanOrEqual((performance.now() - began) / 500);
    await vi.waitFor(async () => expect(await db.get('studySheets', sheet.id)).toEqual(sheet), { timeout: 1500 });
  });

  it('merges two windows by the later edit of each block and of the title', async () => {
    const a = await desk();
    const b = await start();
    const base = revise(a.newSheet('A', 'Draft'), ['one', 'two', 'three'].map((t, i) => written('k' + i, t)));
    a.saveSheet(base);
    await a.flushSheets();
    const [copy] = await b.loadSheets('A');
    const [one, two, three] = visible(copy);
    a.saveSheet(revise(base, [{ ...base.blocks[0], text: 'ONE' }, base.blocks[1], base.blocks[2]], 'Renamed'));
    b.saveSheet({ ...revise(copy, [one, { ...two, text: 'TWO', author: 'reader', edited: 5 }]), state: 'aside' });
    await a.flushSheets();
    await b.flushSheets();
    const [merged] = await a.loadSheets('A');
    expect(visible(merged).map(x => x.text)).toEqual(['ONE', 'TWO']);
    expect(visible(merged)[1]).toMatchObject({ author: 'reader', edited: 5 });
    expect(merged).toMatchObject({ title: 'Renamed', state: 'aside' });
    expect(three.text).toBe('three');
  });

  it('expires sheets 30 days after their last use and keeps the 20 used last, but never an open one', async () => {
    const { recentSheets, loadSheets, newSheet, db } = await desk();
    const now = Date.now();
    const put = (id: string, usedAt: number) => db.put('studySheets', { ...newSheet('A', id), id, usedAt } satisfies Sheet);
    await put('fresh', now - 30 * DAY + 60_000);
    await put('old', now - 30 * DAY - 1);
    await put('open', now - 90 * DAY);
    expect(expiresAt({ usedAt: now })).toBe(now + 30 * DAY);
    expect((await loadSheets('A')).map(s => s.id)).toEqual(['fresh']);
    expect((await recentSheets(['open'])).map(s => s.id)).toEqual(['fresh', 'open']);
    expect(await db.getAllKeys('studySheets')).toEqual(['fresh', 'open']);
    for (let i = 0; i < 20; i++) await put('n' + i, now - i);
    const kept = (await recentSheets(['open'])).map(s => s.id);
    expect(kept).toEqual([...Array.from({ length: 20 }, (_, i) => 'n' + i), 'open']);
    expect(await db.count('studySheets')).toBe(21);
  });

  it('removes a sheet for good, also with a write waiting', async () => {
    const { saveSheet, removeSheet, flushSheets, newSheet, db } = await desk();
    const sheet = newSheet('A');
    saveSheet(sheet);
    const writing = flushSheets();
    saveSheet({ ...sheet, title: 'Later' });
    await removeSheet(sheet.id);
    await writing;
    await flushSheets();
    expect(await db.count('studySheets')).toBe(0);
  });

  it('deletes a paper’s sheets with it, and a late save doesn’t bring one back', async () => {
    const { saveSheet, flushSheets, readerStorage, newSheet, db } = await desk();
    const [mine, other] = [newSheet('A'), newSheet('B')];
    saveSheet(mine); saveSheet(other);
    await flushSheets();
    await readerStorage.removeDocument('A');
    expect(await db.getAllKeys('studySheets')).toEqual([other.id]);
    saveSheet({ ...mine, title: 'Late' });
    await flushSheets();
    expect(await db.getAllKeys('studySheets')).toEqual([other.id]);
  });

  it('keeps the sheet and says so when the disk is full, then saves on the next change', async () => {
    const { saveSheet, flushSheets, sheetSaves, newSheet, db } = await desk();
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('Disk full', 'QuotaExceededError'); });
    const sheet = newSheet('A', 'Kept in memory');
    saveSheet(sheet);
    await expect(flushSheets()).rejects.toThrow('Disk full');
    expect(sheetSaves.getSnapshot().failed).toBe(true);
    full.mockRestore();
    const other = newSheet('B');
    saveSheet(other);
    await flushSheets();
    expect(sheetSaves.getSnapshot().failed).toBe(false);
    expect((await db.getAllKeys('studySheets')).sort()).toEqual([sheet.id, other.id].sort());
  });

  it('leaves sheets out of backup and sync until they are kept', async () => {
    const { saveSheet, flushSheets, backup, newSheet, db } = await desk();
    const { serializeSyncSnapshot } = await import('../src/core/sync/types');
    const anchors = [{ documentId: 'A', name: 'A.pdf', page: 6, quote: 'the exact words' }];
    const sheet = revise(newSheet('A', 'Secret title'), [written('k', 'Secret text', { anchors })]);
    saveSheet(sheet);
    await flushSheets();
    const before = await backup.createWorkspaceBackup();
    expect(JSON.stringify(before) + serializeSyncSnapshot(before)).not.toMatch(/Secret|studySheets/);
    await db.put('notebookPages', toNotebookPage(sheet));
    const after = await backup.createWorkspaceBackup();
    for (const text of [JSON.stringify(after), serializeSyncSnapshot(after)]) {
      expect(text).toContain('Secret text');
      expect(text).toContain('the exact words');
      expect(text).not.toMatch(/"author"|"edited"|"sentAt"/);
    }
    await backup.restoreWorkspaceBackup(backup.parseWorkspaceBackup(JSON.stringify(after)));
    expect(await db.count('studySheets')).toBe(1);
  });
});

describe('the model', () => {
  it('turns a reply’s text into notebook blocks and back', () => {
    expect(replyContent('## Why')).toEqual({ kind: 'heading', text: 'Why' });
    for (const text of ['### Detail', '- a\n- b', '| a |\n| - |', '## Head\nand text', '$$\nx\n$$']) {
      expect(replyContent(text)).toEqual({ kind: 'answer', text });
      expect(sourceText(replyContent(text))).toBe(text);
    }
    for (const text of ['## Why', '- item', '> said', 'plain']) expect(sourceText(textBlock(text))).toBe(text);
  });

  it('keeps a sheet as a page of its own, the same one each time, without overwriting later edits', () => {
    const empty: Sheet = { ...newPage('Power'), id: 's', documentId: 'A', state: 'open', createdAt: 1, usedAt: 1, blocks: [] };
    const blocks = [written('k0', '## Why'), written('k1', 'Text', { messageId: 'm1', sentAt: 4 })];
    const sheet = revise(revise(empty, [...blocks, written('k2', 'Deleted')]), blocks);
    const page = toNotebookPage(sheet);
    expect(page.blocks.map(b => [b.kind, b.text, b.messageId, b.origin])).toEqual([['heading', 'Why', undefined, undefined], ['answer', 'Text', 'm1', 'A']]);
    // The notebook finds a paper's own page by documentId. A kept sheet must not be taken for it.
    expect(page.documentId).toBeUndefined();
    expect(page.id).toBe('sheet-s');
    expect(cleanPages([page])[0].blocks).toHaveLength(2);
    const edited = revise(page, [page.blocks[0], { ...page.blocks[1], text: 'Edited in the notebook' }]);
    expect(visible(mergePages([edited], [toNotebookPage(sheet)])[0])[1].text).toBe('Edited in the notebook');
  });
});

describe('a citation’s quote', () => {
  const page = (quote?: unknown) => revise(newPage('N', 'A'), [{ ...textBlock('x'), id: 'k',
    anchors: [{ documentId: 'A', name: 'A', page: 6, quote } as never] }]);
  it('survives cleaning, up to 1,400 characters, and only as text', () => {
    const clean = (quote?: unknown) => cleanPages([page(quote)])[0].blocks[0].anchors![0];
    expect(clean('exact words')).toEqual({ documentId: 'A', name: 'A', page: 6, quote: 'exact words' });
    expect(clean('x'.repeat(2000)).quote).toHaveLength(QUOTE_LIMIT);
    expect(clean('x'.repeat(QUOTE_LIMIT - 1) + '😀').quote).toBe('x'.repeat(QUOTE_LIMIT - 1));
    for (const bad of [undefined, '', 5, { html: 1 }]) expect(clean(bad)).not.toHaveProperty('quote');
  });
  it('isn’t lost to a copy that went through an older version', () => {
    const ours = page('exact words');
    const older = structuredClone(ours);
    delete older.blocks[0].anchors![0].quote;
    for (const [a, b] of [[ours, older], [older, ours]]) {
      expect(mergePages([a], [b])[0].blocks[0].anchors![0].quote).toBe('exact words');
    }
  });
});
