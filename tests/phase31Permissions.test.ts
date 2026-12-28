// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createChatSession } from '../src/store/chatSession';
import type { OpenDocument } from '../src/store/readerState';
import { requestsAutoHighlight } from '../src/core/assistant/tools/policy';
import { resolveBatch } from '../src/core/assistant/batch';
import { prepareBatch, autoHighlightHistory, undoAutoHighlights } from '../src/core/storage/assistantBatch';
import { getDatabase } from '../src/core/storage/db';

const ai = { enabled: true, baseUrl: 'https://example.invalid', model: 'fixture', apiKey: '' };
const meta = { id: 'one', name: 'one.pdf', numPages: 1, lastOpenedAt: 1, size: 50, lastPage: 1 };
const doc = { instance: 3, docMeta: meta, pdfDoc: { numPages: 1 } } as OpenDocument;
const rect = { x: .1, y: .1, width: .1, height: .1 };
const sources = ['First', 'Second'].map(text => ({ page: 1, text, selection: [rect] }));
const request = { name: 'propose_highlights', arguments: JSON.stringify({ items: sources.map((s, i) =>
  ({ quote: s.text, sourceId: 's' + (i + 1), color: 'sky', comment: '' })) }) };

beforeEach(async () => {
  const db = await getDatabase();
  for (const table of ['annotations', 'assistantProposals', 'settings', 'conversations'] as const) await db.clear(table);
  await db.put('documents', meta);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('keeps full control in one conversation and drops it on expiry or service change', async () => {
  const chat = createChatSession(meta.id);
  await chat.loaded;
  vi.useFakeTimers();
  chat.setReadOnly(true);
  expect(chat.enableHighlights(doc, ai)).toBe(true);
  vi.advanceTimersByTime(30 * 60_000);
  expect(chat.getSnapshot()).toMatchObject({ readOnly: true, fullUntil: undefined });
  chat.enableHighlights(doc, ai);
  chat.configure(ai, { ...ai, model: 'other' });
  expect(chat.getSnapshot().fullUntil).toBeUndefined();
  chat.enableHighlights(doc, ai);
  chat.open();
  expect(chat.getSnapshot().fullUntil).toBeUndefined();
});

it('requires a clear instruction and does not replay old or quoted requests', () => {
  expect(requestsAutoHighlight('高亮本页重点')).toBe(true);
  for (const q of ['不要高亮本页重点', '解释「高亮本页重点」', 'Preview highlights', 'Highlight this page and delete notes'])
    expect(requestsAutoHighlight(q)).toBe(false);
});

it('blocks navigation in read-only mode and cancels in-flight responses on downgrade', async () => {
  const chat = createChatSession(meta.id);
  await chat.loaded;
  const jump = vi.fn();
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ choices: [{ message: {
    tool_calls: [{ id: 'nav', type: 'function', function: { name: 'go_to', arguments: '{"page":1}' } }],
  } }] }));
  vi.stubGlobal('fetch', fetcher);
  const reading = { doc, current: 1, navigationOnly: true, jump };
  chat.setReadOnly(true);
  chat.setDraft('Go to page 1');
  await chat.send(ai, false, reading, doc);
  expect(fetcher).not.toHaveBeenCalled();
  chat.enableHighlights(doc, ai);
  const pending = chat.send(ai, false, reading, doc);
  chat.downgrade();
  await pending;
  expect(chat.getSnapshot().turns.at(-1)?.state).toBe('stopped');
  expect(jump).not.toHaveBeenCalled();
});

async function prepare() {
  const batch = (await resolveBatch(doc, sources, [request]))!;
  const controller = new AbortController();
  const ids = batch.items.map(item => item!.id);
  const write = await prepareBatch(batch, new Set(ids), '', () => doc, controller.signal);
  return { controller, write, ids };
}

it('rolls back an automatic batch if the grant expires before commit', async () => {
  const { controller, write } = await prepare();
  controller.abort();
  await expect(write('apply')).rejects.toThrow();
  expect(await (await getDatabase()).count('annotations')).toBe(0);
  expect(await autoHighlightHistory(meta.id)).toEqual([]);
});

it('recovers from the local receipt across sessions without deleting subsequent edits', async () => {
  const { write, ids } = await prepare();
  await write('apply');
  const db = await getDatabase();
  const first = (await db.get('annotations', ids[0]))!;
  await db.put('annotations', { ...first, comment: 'My edit', updatedAt: first.updatedAt + 1 }, first.id);
  const chat = createChatSession(meta.id);
  await chat.loaded;
  expect(chat.getSnapshot().fullUntil).toBeUndefined();
  const [receipt] = await autoHighlightHistory(meta.id);
  await expect(undoAutoHighlights('other', receipt.id)).rejects.toThrow();
  expect(await undoAutoHighlights(meta.id, receipt.id)).toBe(1);
  expect(await db.getAll('annotations')).toMatchObject([{ id: first.id, comment: 'My edit' }]);
  await expect(undoAutoHighlights(meta.id, receipt.id)).rejects.toThrow();
});

it('prevents repeated automatic writes for the same text and location', async () => {
  const first = await prepare();
  await first.write('apply');
  const second = await prepare();
  await expect(second.write('apply')).rejects.toThrow();
  expect(await (await getDatabase()).count('annotations')).toBe(2);
  expect(await autoHighlightHistory(meta.id)).toHaveLength(1);
});

it('discards cancelled continuations and a previous confirmation cannot settle a new task', async () => {
  const chat = createChatSession(meta.id);
  await chat.loaded;
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ choices: [{ message: { tool_calls: [
    { id: 'change', type: 'function', function: { name: 'set_reading_preferences', arguments: '{"theme":"dark"}' } },
    { id: 'next', type: 'function', function: { name: 'continue_after_review', arguments: '{"steps":"Read next"}' } },
  ] } }] })));
  const ask = async () => {
    chat.setDraft('Darken the reader, and then read.');
    await chat.send(ai, false, undefined, doc, {
      pages: 1, isCurrent: () => true, locale: 'en', desktop: false,
      control: () => ({ text: 'Review', review: { current: () => true, step: { name: 'set_reading_preferences', args: { theme: 'dark' } } } }),
    });
    return chat.getSnapshot().turns.at(-1)!;
  };
  const first = await ask();
  expect(first.next?.steps).toBe('Read next');
  chat.resolveViewReview(first, 'Cancelled');
  expect(chat.settle(first.messageId, 'Cancelled', false)).toBe(false);
  expect(chat.getSnapshot().turns.at(-1)?.next).toBeUndefined();
  const second = await ask();
  chat.resolveViewReview(second, 'Done');
  expect(chat.settle(first.messageId, 'Old task')).toBe(false);
  expect(second.next?.outcomes).toEqual([]);
  expect(chat.settle(second.messageId, 'Done')).toBe(true);
  expect(second.next?.outcomes).toEqual(['Done']);
  chat.configure(ai, { ...ai, model: 'replacement' });
  expect(chat.getSnapshot().turns.at(-1)?.next).toBeUndefined();
  expect(chat.settle(second.messageId, 'Late response')).toBe(false);
});
