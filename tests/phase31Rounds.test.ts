import { expect, it, vi } from 'vitest';
import { requestReply, type Exchange } from '../src/core/assistant/chat';
import type { Reading } from '../src/core/assistant/document';
import { sanitizeChats } from '../src/core/storage/chats';
import { assistantTransport } from './fixtures/assistantTransport';

vi.mock('../src/core/pdf/paragraphCache', () => ({
  scanPageLayout: async (_doc: unknown, _instance: number, page: number) =>
    ({ paragraphs: [{ index: 0, text: 'Paragraph ' + page }] }),
}));

const config = { enabled: true, baseUrl: 'https://fixture.invalid', model: 'sample', apiKey: '' };
function setup(...steps: Parameters<typeof assistantTransport>) {
  const { requests, complete } = assistantTransport(...steps);
  const reading: Reading = {
    doc: { instance: 1, docMeta: { id: 'doc' }, pdfDoc: { numPages: 3 } } as Reading['doc'],
    current: 1, jump: vi.fn(),
  };
  const turn: Exchange = { question: 'Bookmark page 1', answer: '', state: 'pending' };
  const run = () => requestReply(config, [], turn, new AbortController().signal, vi.fn(), reading, reading.doc, complete);
  return { run, requests, turn, reading };
}
const read = { id: 'read', function: { name: 'read_page', arguments: '{"page":2}' } };
const bookmark = (sourceId: string) => ({ id: 'mark', function: {
  name: 'propose_bookmarks', arguments: JSON.stringify({ items: [{ sourceId, title: 'Result' }] }),
} });

it('accepts interleaved fragments but only anchors to excerpts already supplied', async () => {
  const { run, turn, requests } = setup({ chunks: [
    [{ index: 1, ...bookmark('s2') }],
    [{ index: 0, id: 'read', function: { name: 'read_page', arguments: '{"page":' } }],
    [{ index: 0, function: { arguments: '2}' } }],
  ] }, { chunks: [[{ ...bookmark('s9'), id: 'again' }]] });
  await run();
  // The guess is sent back once with the reason. A second miss ends the turn.
  expect(requests).toHaveLength(2);
  expect(requests[1].messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringContaining('Use a sourceId already returned to you') });
  expect(turn.sources?.map(s => s.page)).toEqual([1, 2]);
  expect(turn.batch).toBeUndefined();
  expect(turn.invalidProposal).toBe(true);
  expect(turn.receipts).toMatchObject([{ state: 'found', count: 1 }, { state: 'invalid', count: 0 }]);
});

it('allows a later round to use the delivered result and strips receipts on storage', async () => {
  const { run, turn, requests } = setup({ chunks: [[read]] }, { chunks: [[bookmark('s2')]] });
  await run();
  expect(requests[1].messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'read',
    content: expect.stringContaining('Paragraph 2') });
  expect(turn.batch?.items[0]?.source.page).toBe(2);
  expect(turn.receipts).toMatchObject([{ state: 'found' }, { state: 'validated' }]);
  expect(sanitizeChats([{ documentId: 'doc', drafts: [''], messages: [[turn]] }])[0].messages[0][0])
    .not.toHaveProperty('receipts');
});

it('rejects all calls before reading on a duplicate ID or an unauthorized action', async () => {
  for (const other of [read, { id: 'nav', function: { name: 'go_to', arguments: '{"page":2}' } }]) {
    const { run, turn, reading } = setup({ chunks: [[read, other]] });
    await expect(run()).rejects.toThrow(/unauthorized/);
    expect(turn.sources).toHaveLength(1);
    expect(turn.receipts).toEqual([{ name: '', state: 'rejected', count: 2 }]);
    expect(reading.jump).not.toHaveBeenCalled();
  }
});

it('reports tool fallback and never retries a timeout or service failure as text', async () => {
  const { run, turn, requests } = setup({ error: 'unsupported' }, { text: 'Plain text' });
  await expect(run()).resolves.toBe('Plain text');
  expect(turn.receipts).toEqual([{ name: '', state: 'fallback' }]);
  expect(requests[1].tools).toBeUndefined();
  for (const error of ['timeout', 'failure'] as const) {
    const failed = setup({ error });
    await expect(failed.run()).rejects.toThrow();
    expect(failed.requests).toHaveLength(1);
    expect(failed.turn.batch).toBeUndefined();
  }
});
