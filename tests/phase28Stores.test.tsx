// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Placeholder } from '../src/core/phase28Contracts';
import { annotationStorage, getDatabase } from '../src/core/storage/db';
import { endPass, getPass, getPassColors, setPassColors, startPass, togglePass } from '../src/store/passView';
import {
  placeholdersView, sanitizePlaceholders, sanitizeSessionPlaceholders, TAB_SESSION_KEY, TABS_CHANGED_EVENT,
} from '../src/store/placeholdersView';
import { endSkim, getSkim, startSkim } from '../src/store/skimView';
import { GHOST_ANNOTATION_MS, GHOST_RECTS_PER_PAGE } from '../src/store/annotationGhosts';
import { createAnnotationStore } from '../src/store/useAnnotationStore';
import { ReaderProvider, useReaderStore } from '../src/store/useReaderStore';
import type { AnnotationRecord } from '../src/types';

const { loadPdf } = vi.hoisted(() => ({
  loadPdf: vi.fn((_bytes: Uint8Array) => ({
    promise: Promise.resolve({
      numPages: 12,
      getOutline: async () => null,
      getPage: async () => ({
        getViewport: () => ({ width: 612, height: 792, rotation: 0, viewBox: [0, 0, 612, 792] }),
        getTextContent: async () => ({ items: [] }),
        getAnnotations: async () => [],
      }),
    }),
    destroy: vi.fn(async () => undefined),
  })),
}));
vi.mock('../src/core/pdf/loadPdf', () => ({ loadPdf }));

const session = () => JSON.parse(localStorage.getItem(TAB_SESSION_KEY) ?? 'null');
const slip = (slot: 1 | 2 | 3, page: number, extra: Partial<Placeholder> = {}) =>
  ({ id: `p${slot}`, documentId: 'ignored', slot, page, y: 0.5, createdAt: slot, ...extra });

beforeEach(async () => {
  localStorage.clear();
  // Forget whatever an earlier test left in memory: no tab is open.
  window.dispatchEvent(new CustomEvent(TABS_CHANGED_EVENT, { detail: [] }));
  const db = await getDatabase();
  await Promise.all((['documents', 'documentBlobs', 'annotations', 'settings'] as const).map((store) => db.clear(store)));
});

afterEach(() => {
  cleanup();
  endSkim();
  endPass();
  vi.useRealTimers();
});

describe('placeholders', () => {
  it('sanitizes: three at most, unique slots, pages in range when known, y within the page', () => {
    const raw = [
      slip(2, 4), slip(2, 5), slip(1, 40), { ...slip(3, 2), y: 1.2 }, slip(3, 1, { id: '' }), 'junk', null,
      slip(3, 9),
    ];
    expect(sanitizePlaceholders(raw, 'doc').map(({ slot, page, documentId }) => [slot, page, documentId]))
      .toEqual([[1, 40, 'doc'], [2, 4, 'doc'], [3, 9, 'doc']]);
    expect(sanitizePlaceholders(raw, 'doc', 12).map(({ slot }) => slot)).toEqual([2, 3]);
    expect(sanitizePlaceholders([slip(1, 1), slip(2, 2), slip(3, 3), { ...slip(1, 4), slot: 4 }], 'doc')).toHaveLength(3);
    expect(sanitizePlaceholders({ 0: slip(1, 1) }, 'doc')).toEqual([]);
    expect(sanitizeSessionPlaceholders({ a: [slip(1, 2)], b: [], c: 'x' })).toEqual({
      a: [{ ...slip(1, 2), documentId: 'a' }],
    });
    expect(sanitizeSessionPlaceholders(['x'])).toEqual({});
  });

  it('fills free slots, replaces the oldest when full and reports it, lifts, clears and restores', () => {
    localStorage.setItem(TAB_SESSION_KEY, JSON.stringify({ documentIds: ['doc'], activeDocumentId: 'doc', deskOpen: false }));
    const changes = vi.fn();
    const stop = placeholdersView.subscribe(changes);
    const first = placeholdersView.drop('doc', 3, 0.25, 12, 100)!;
    const second = placeholdersView.drop('doc', 5, 1.4, 12, 200)!;
    placeholdersView.drop('doc', 7, -1, 12, 300);
    expect(first.replaced).toBeUndefined();
    expect(second.placeholder).toMatchObject({ slot: 2, y: 1 });
    expect(placeholdersView.list('doc').map(({ slot, page, y }) => [slot, page, y])).toEqual([[1, 3, 0.25], [2, 5, 1], [3, 7, 0]]);
    expect(placeholdersView.drop('doc', 13, 0.5, 12)).toBeUndefined();

    const full = placeholdersView.drop('doc', 9, 0.5, 12, 400)!;
    expect(full.replaced).toEqual(first.placeholder);
    expect(full.placeholder).toMatchObject({ slot: 1, page: 9 });
    expect(session().placeholders.doc.map(({ page }: Placeholder) => page)).toEqual([9, 5, 7]);

    expect(placeholdersView.lift('doc', 2)).toEqual(second.placeholder);
    expect(placeholdersView.lift('doc', 2)).toBeUndefined();
    const cleared = placeholdersView.clear('doc');
    expect(cleared.map(({ slot }) => slot)).toEqual([1, 3]);
    expect(placeholdersView.list('doc')).toEqual([]);
    expect(session().placeholders).toBeUndefined();
    placeholdersView.restore('doc', cleared);
    expect(placeholdersView.list('doc')).toEqual(cleared);
    expect(changes).toHaveBeenCalledTimes(7);  // three drops, the full drop, one lift, clear, restore
    stop();
  });

  it('writes only tabs the session restores, and forgets a document when its tab closes', () => {
    placeholdersView.drop('loose', 2, 0.5);
    expect(localStorage.getItem(TAB_SESSION_KEY)).toBeNull();
    expect(placeholdersView.list('loose')).toHaveLength(1);

    // The reader store wrote a session that now restores the tab: the event persists what was dropped before.
    localStorage.setItem(TAB_SESSION_KEY, JSON.stringify({ documentIds: ['loose'], activeDocumentId: 'loose', deskOpen: false }));
    window.dispatchEvent(new CustomEvent(TABS_CHANGED_EVENT, { detail: ['loose'] }));
    expect(session().placeholders.loose).toHaveLength(1);

    const changes = vi.fn();
    const stop = placeholdersView.subscribe(changes);
    window.dispatchEvent(new CustomEvent(TABS_CHANGED_EVENT, { detail: [] }));
    expect(changes).toHaveBeenCalledTimes(1);
    localStorage.removeItem(TAB_SESSION_KEY);
    expect(placeholdersView.list('loose')).toEqual([]);
    stop();
  });
});

describe('tab session v2', () => {
  function renderReader() {
    let reader!: ReturnType<typeof useReaderStore>;
    function Probe() {
      reader = useReaderStore();
      return null;
    }
    return { ...render(<ReaderProvider><Probe /></ReaderProvider>), get reader() { return reader; } };
  }
  const pdfFile = (name: string, seed: number) => {
    const bytes = new Uint8Array([seed]);
    const file = new File([bytes], name, { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { configurable: true, value: async () => bytes.buffer });
    return file;
  };

  it('keeps placeholders across a reload, drops a closed tab\'s entry, and restores an old session', async () => {
    const first = renderReader();
    await act(async () => {
      await first.reader.openFiles([pdfFile('Alpha.pdf', 1), pdfFile('Beta.pdf', 2)]);
      await first.reader.flushProgress();
    });
    const [alpha, beta] = first.reader.state.tabs.map((tab) => tab.documentId);
    await waitFor(() => expect(session()?.documentIds).toEqual([alpha, beta]));
    act(() => {
      placeholdersView.drop(alpha, 3, 0.4, 12);
      placeholdersView.drop(beta, 8, 0.6, 12);
    });
    expect(Object.keys(session().placeholders)).toEqual([alpha, beta]);
    first.unmount();
    window.dispatchEvent(new CustomEvent(TABS_CHANGED_EVENT, { detail: [] }));

    const second = renderReader();
    await waitFor(() => expect(second.reader.state.tabs.map((tab) => tab.documentId)).toEqual([alpha, beta]));
    expect(placeholdersView.list(alpha, 12).map(({ page }) => page)).toEqual([3]);
    expect(placeholdersView.list(beta, 12).map(({ page }) => page)).toEqual([8]);

    const betaTab = second.reader.state.tabs.find((tab) => tab.documentId === beta)!;
    act(() => second.reader.closeTab(betaTab.tabId));
    await waitFor(() => expect(session().documentIds).toEqual([alpha]));
    expect(Object.keys(session().placeholders)).toEqual([alpha]);
    expect(placeholdersView.list(beta)).toEqual([]);
    second.unmount();

    // A v0.15 session (no field) still restores its tabs, and an unreadable field is ignored.
    localStorage.setItem(TAB_SESSION_KEY, JSON.stringify({ documentIds: [alpha], activeDocumentId: alpha, deskOpen: false }));
    window.dispatchEvent(new CustomEvent(TABS_CHANGED_EVENT, { detail: [] }));
    const third = renderReader();
    await waitFor(() => expect(third.reader.state.tabs.map((tab) => tab.documentId)).toEqual([alpha]));
    expect(placeholdersView.list(alpha)).toEqual([]);
    third.unmount();
    localStorage.setItem(TAB_SESSION_KEY, JSON.stringify({
      documentIds: [alpha], activeDocumentId: alpha, deskOpen: false, placeholders: 'broken',
    }));
    window.dispatchEvent(new CustomEvent(TABS_CHANGED_EVENT, { detail: [] }));
    const fourth = renderReader();
    await waitFor(() => expect(fourth.reader.state.tabs.map((tab) => tab.documentId)).toEqual([alpha]));
    expect(placeholdersView.list(alpha)).toEqual([]);
  });
});

describe('skim and second pass (R16)', () => {
  it('never run together', () => {
    startSkim('pane-a');
    startPass('pane-a', 'doc');
    expect(getSkim()).toBeNull();
    expect(getPass()).toMatchObject({ paneId: 'pane-a', documentId: 'doc' });
    startSkim('pane-b');
    expect(getPass()).toBeNull();
    expect(getSkim()?.paneId).toBe('pane-b');
    togglePass('pane-b');
    expect(getSkim()).toBeNull();
    togglePass('pane-b');
    expect(getPass()).toBeNull();
  });

  it('keeps a colour filter per document for the session', () => {
    expect(getPassColors('doc')).toBeUndefined();
    setPassColors('doc', ['amber', 'rose']);
    setPassColors('other', ['sky']);
    expect(getPassColors('doc')).toEqual(['amber', 'rose']);
    setPassColors('doc', undefined);
    expect(getPassColors('doc')).toBeUndefined();
    expect(getPassColors('other')).toEqual(['sky']);
  });
});

describe('ink ghosts', () => {
  // The rules load lazily with the reader; let that import resolve (setImmediate isn't faked).
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  const mark = (id: string, extra: Partial<AnnotationRecord> = {}): AnnotationRecord => ({
    id, documentId: 'doc', pageNumber: 1, kind: 'highlight', color: 'amber',
    rects: [{ x: 0.1, y: 0.1, width: 0.3, height: 0.02 }], comment: '', quote: id, createdAt: 1, updatedAt: 1, ...extra,
  });

  it('keeps leaving and recoloured records for 320 ms, in memory only', async () => {
    const t0 = Date.UTC(2026, 11, 21, 9);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: t0 });
    await annotationStorage.save(mark('a'));
    await annotationStorage.save(mark('b'));
    const store = createAnnotationStore();
    await store.openDocument('doc');
    const [a, b] = store.getSnapshot().annotations;
    const writes = vi.spyOn(IDBObjectStore.prototype, 'put');

    await store.update(b, { color: 'rose' });
    await settle();
    expect(store.getSnapshot().recolouredAnnotations).toEqual([{ id: 'b', previous: 'amber', at: t0 }]);
    await store.remove(a);
    await settle();
    expect(store.getSnapshot().leavingAnnotations).toEqual([{ record: a, at: t0 }]);
    // Ghosts are never written: no put carries a ghost's fields.
    expect(writes.mock.calls.flat().some((value) => /"(previous|record)":/.test(JSON.stringify(value ?? null)))).toBe(false);

    vi.advanceTimersByTime(GHOST_ANNOTATION_MS - 1);
    expect(store.getSnapshot().leavingAnnotations).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toMatchObject({ leavingAnnotations: [], recolouredAnnotations: [] });

    // Undo of a create, and a sync tombstone or recolour while the document is open.
    const { id: _id, createdAt: _created, updatedAt: _updated, ...draft } = mark('c');
    const created = await store.create(draft);
    await store.remove(created!);
    await settle();
    expect(store.getSnapshot().leavingAnnotations.map(({ record }) => record.id)).toEqual([created!.id]);
    vi.advanceTimersByTime(GHOST_ANNOTATION_MS);
    await annotationStorage.removeMany(['b']);
    await annotationStorage.save(mark('d', { color: 'sky' }));
    await store.reload();
    await annotationStorage.save(mark('d', { color: 'violet', updatedAt: 5 }));
    await store.reload();
    await settle();
    expect(store.getSnapshot().leavingAnnotations.map(({ record }) => record.id)).toEqual(['b']);
    expect(store.getSnapshot().recolouredAnnotations).toEqual([{ id: 'd', previous: 'sky', at: t0 + 2 * GHOST_ANNOTATION_MS }]);

    await store.openDocument('other');
    expect(store.getSnapshot()).toMatchObject({ leavingAnnotations: [], recolouredAnnotations: [] });
    expect(writes.mock.calls.flat().some((value) => /"(previous|record)":/.test(JSON.stringify(value ?? null)))).toBe(false);
    writes.mockRestore();
  });

  it(`caps leaving rects at ${GHOST_RECTS_PER_PAGE} per page`, async () => {
    const rects = Array.from({ length: 150 }, (_, index) => ({ x: 0.1, y: index / 200, width: 0.3, height: 0.004 }));
    await annotationStorage.save(mark('big', { rects }));
    await annotationStorage.save(mark('big2', { rects }));
    await annotationStorage.save(mark('small', { rects: rects.slice(0, 40) }));
    await annotationStorage.save(mark('other-page', { pageNumber: 2, rects }));
    const store = createAnnotationStore();
    await store.openDocument('doc');
    for (const record of [...store.getSnapshot().annotations]) await store.remove(record);
    await settle();
    const leaving = store.getSnapshot().leavingAnnotations.map(({ record }) => record);
    const pageOne = leaving.filter(({ pageNumber }) => pageNumber === 1);
    expect(pageOne.reduce((sum, record) => sum + record.rects.length, 0)).toBeLessThanOrEqual(GHOST_RECTS_PER_PAGE);
    expect(pageOne.map(({ id }) => id)).toContain('small');
    expect(pageOne).toHaveLength(2);
    expect(leaving.filter(({ pageNumber }) => pageNumber === 2)).toHaveLength(1);
  });
});
