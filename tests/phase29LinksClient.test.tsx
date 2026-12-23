// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LINKS_ALGORITHM, type LinksRequest, type PaperLinksRecord } from '../src/core/phase29Contracts';
import { identifyPaper, relatedOnDesk } from '../src/core/commands/links';
import { createLinksClient, linksClient, REBUILD_DELAY_MS } from '../src/core/links/linksClient';
import { matchConnections } from '../src/core/links/match';
import { useConnections } from '../src/core/links/useConnections';
import { getDatabase, readerStorage } from '../src/core/storage/db';
import { paperLinksStorage } from '../src/core/storage/paperLinksStorage';

const ctx = { locale: 'en' };
const record = (documentId: string, cites: string[] = [], doi = '10.1/' + documentId): PaperLinksRecord => ({
  documentId, algorithm: LINKS_ALGORITHM, builtAt: 1, identity: { source: 'detected', title: 'Paper ' + documentId, doi },
  refs: cites.map((id, i) => ({ label: String(i + 1), page: 7, top: .25, norm: '', doi: '10.1/' + id })),
});
async function store(entry: PaperLinksRecord, lastOpenedAt = 1) {
  const { documentId: id } = entry;
  if (!await readerStorage.getDocument(id)) {
    await readerStorage.saveDocument({ id, name: id + '.pdf', size: 1, numPages: 9, lastPage: 1, lastOpenedAt, addedAt: 1 }, new Uint8Array(1));
  }
  await paperLinksStorage.put(entry);
}
const requests = vi.fn();
const terminate = vi.fn();
const waiting: PaperLinksRecord[] = [];
let fail = false;
function worker() {
  return { terminate, postMessage(this: Worker, request: Exclude<LinksRequest, { kind: 'extract' }>) {
    requests(request.records.map(item => item.documentId));
    if (request.kind === 'records') { waiting.push(...request.records); return; }
    if (fail) { this.onerror?.(new ErrorEvent('error')); return; }
    const { cites, citedBy, builtAt } = matchConnections(waiting.splice(0).concat(request.records));
    const data = { kind: 'matched', graph: { cites: [...cites], citedBy: [...citedBy], builtAt } };
    queueMicrotask(() => this.onmessage?.(new MessageEvent('message', { data })));
  } } as unknown as Worker;
}
vi.stubGlobal('Worker', vi.fn(function () { return worker(); }));

beforeEach(async () => {
  const db = await getDatabase();
  await Promise.all([db.clear('documents'), db.clear('paperLinks'), db.clear('documentBlobs')]);
  fail = false;
  vi.clearAllMocks();
  await store(record('a', ['b']), 3);
  await store(record('b'), 2);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const only = { toFake: ['setTimeout', 'clearTimeout'] as ('setTimeout' | 'clearTimeout')[] };

it('reads nothing until something asks, then builds once for everyone', async () => {
  const list = vi.spyOn(paperLinksStorage, 'getMany');
  const client = createLinksClient(worker);
  await store(record('c'));
  expect(list).not.toHaveBeenCalled();
  const seen = [vi.fn(), vi.fn()];
  const stops = seen.map(client.subscribe);
  await waitFor(() => expect(seen[1]).toHaveBeenCalledTimes(1));
  expect(seen[0]).toHaveBeenCalledTimes(1);
  // The most recently opened first.
  expect(requests.mock.calls).toEqual([[['a', 'b', 'c']]]);
  expect(terminate).toHaveBeenCalledTimes(1);
  expect(client.graph()!.cites.get('a')).toMatchObject([{ to: 'b' }]);
  client.subscribe(vi.fn())();
  expect(requests).toHaveBeenCalledTimes(1);
  stops.forEach(stop => stop());
});

it('rebuilds two seconds after the last change, for a stored record and for a removed document', async () => {
  const client = createLinksClient(worker);
  await client.current();
  const seen = vi.fn();
  const stop = client.subscribe(seen);
  vi.useFakeTimers(only);
  await store(record('c', ['a']));
  await vi.advanceTimersByTimeAsync(REBUILD_DELAY_MS - 1);
  await store(record('d', ['a']));
  // Something else appearing meanwhile does not hurry it.
  client.subscribe(vi.fn())();
  await vi.advanceTimersByTimeAsync(REBUILD_DELAY_MS - 1);
  expect(requests).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await vi.waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
  expect(client.graph()!.citedBy.get('a')!.map(c => c.from).sort()).toEqual(['c', 'd']);
  await readerStorage.removeDocument('d');
  await vi.advanceTimersByTimeAsync(REBUILD_DELAY_MS);
  await vi.waitFor(() => expect(seen).toHaveBeenCalledTimes(2));
  expect(client.graph()!.citedBy.get('a')!.map(c => c.from)).toEqual(['c']);
  stop();
});

it('hands a large Library to the worker in parts, so that no single copy holds a frame', async () => {
  for (let i = 0; i < 120; i++) await store(record('n' + i, ['a']), -i);
  const client = createLinksClient(worker);
  const graph = await client.current();
  expect(requests.mock.calls.map(([ids]) => ids.length)).toEqual([50, 50, 22]);
  expect(requests.mock.calls[0][0].slice(0, 3)).toEqual(['a', 'b', 'n0']);
  expect(graph.citedBy.get('a')).toHaveLength(120);
  expect(terminate).toHaveBeenCalledTimes(1);
});

it('waits with a rebuild until something shows connections again', async () => {
  const client = createLinksClient(worker);
  await client.current();
  vi.useFakeTimers(only);
  await store(record('c', ['a']));
  await vi.advanceTimersByTimeAsync(REBUILD_DELAY_MS * 3);
  expect(requests).toHaveBeenCalledTimes(1);
  const seen = vi.fn();
  client.subscribe(seen);
  await vi.waitFor(() => expect(seen).toHaveBeenCalled());
  expect(client.graph()!.citedBy.has('a')).toBe(true);
});

it('keeps the last graph when the worker fails, and tries again', async () => {
  const client = createLinksClient(worker);
  const first = await client.current();
  fail = true;
  await store(record('c', ['a']));
  await expect(client.current()).rejects.toBeDefined();
  expect(client.graph()).toBe(first);
  fail = false;
  expect((await client.current()).citedBy.has('a')).toBe(true);
  expect(terminate).toHaveBeenCalledTimes(3);
});

it('gives a component its two lists, and the same ones until the graph changes', async () => {
  const { result, rerender } = renderHook(({ id }: { id?: string }) => useConnections(id), { initialProps: {} });
  expect(result.current).toEqual({ cites: [], citedBy: [], ready: false });
  await act(async () => { await Promise.resolve(); });
  expect(requests).not.toHaveBeenCalled();
  rerender({ id: 'a' });
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.cites).toMatchObject([{ to: 'b', page: 7, confidence: 'exact' }]);
  expect(result.current.citedBy).toEqual([]);
  const before = result.current;
  rerender({ id: 'a' });
  expect(result.current).toBe(before);
  rerender({ id: 'b' });
  expect(result.current.citedBy).toMatchObject([{ from: 'a' }]);
});

it('answers the two commands', async () => {
  await store(record('c', ['b', 'a']));
  expect(await identifyPaper.run('a', ctx)).toMatchObject({ title: 'Paper a', doi: '10.1/a' });
  expect(await relatedOnDesk.run('a', ctx)).toEqual({
    cites: [{ documentId: 'b', title: 'Paper b', confidence: 'exact', label: '1', page: 7, top: .25 }],
    citedBy: [{ documentId: 'c', title: 'Paper c', confidence: 'exact', label: '2', page: 7, top: .25 }],
  });
  await expect(relatedOnDesk.run('gone', ctx)).rejects.toMatchObject({ code: 'not-found' });
  await expect(identifyPaper.run(4, ctx)).rejects.toMatchObject({ code: 'invalid' });
  fail = true;
  await store(record('d'));
  await expect(relatedOnDesk.run('a', ctx)).rejects.toMatchObject({ code: 'aborted' });
  expect(linksClient.graph()!.cites.has('c')).toBe(true);
});
