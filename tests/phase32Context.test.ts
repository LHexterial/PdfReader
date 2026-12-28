import { afterEach, expect, it, vi } from 'vitest';
import { requestReply, type Exchange } from '../src/core/assistant/chat';
import { chatMessages, ContextLimitError, excerpts, readEvidence } from '../src/core/assistant/context';
import { invoke, type Reading } from '../src/core/assistant/document';
import { sanitizeChats } from '../src/core/storage/chats';
import { assistantTransport } from './fixtures/assistantTransport';

const pages = vi.hoisted(() => new Map<number, string[]>());
vi.mock('../src/core/pdf/paragraphCache', () => ({
  scanPageLayout: async (_: unknown, _instance: number, page: number) => ({
    paragraphs: (pages.get(page) ?? []).map((text, index) => ({ index, text, pageNumber: page,
      rect: { x: 0, y: index / 100, width: 1, height: 0.01 } })),
  }),
}));
const config = { enabled: true, baseUrl: 'https://fixture.invalid', apiKey: '', model: 'fixture' };
const reading: Reading = {
  doc: { instance: 1, docMeta: { id: 'sample' }, pdfDoc: { numPages: 6 }, outline: [] } as unknown as Reading['doc'],
  current: 2, jump: vi.fn(),
};
const signal = new AbortController().signal;
const question = 'What does page 6 say about the pilot?';
const turn = (): Exchange => ({ question, answer: '', state: 'pending' });
const pair = (n: number): Exchange => ({ question: 'Question ' + n, answer: 'Answer ' + n, state: 'complete' });
const tooLong = () => Response.json({ error: { code: 'context_length_exceeded', message: 'too many tokens' } }, { status: 400 });
const answer = () => Response.json({ choices: [{ message: { content: 'Result' } }],
  usage: { prompt_tokens: 18, completion_tokens: 4, total_tokens: 22, debug: 'private' } });
const call = { id: 'page', function: { name: 'read_page', arguments: '{"page":6}' } };
afterEach(() => { vi.unstubAllGlobals(); pages.clear(); });

it('includes every page paragraph in order with IDs and local regions in both initial and tool requests', async () => {
  const text = Array.from({ length: 30 }, (_, i) => 'Paragraph ' + i);
  text[3] = 'x'.repeat(4200) + 'pilot cohort';
  text[29] = 'pilot outcome';
  pages.set(6, text);
  for (const lazy of [false, true]) {
    const current = turn();
    const { requests, complete } = assistantTransport(...lazy ? [{ chunks: [[call]] }] : [], { text: 'OK' });
    await requestReply(config, [], current, signal, vi.fn(), { ...reading, lazy }, reading.doc, complete);
    const body = JSON.parse(String(requests.at(-1)!.messages.at(-1)!.content));
    expect(body.pageCount).toBe(6);
    expect(body.coverage).toContain('page paragraphs');
    expect(body.excerpts).toEqual(text.map((value, i) => ({ sourceId: 's' + (i + 1), page: 6, text: value, kind: 'passage' })));
    expect(current.sources?.[29]).toMatchObject({ page: 6, paragraph: 29, rect: { y: .29 } });
  }
});

it('links hits to the section and adjacent paragraphs across pages with offset IDs and no duplicates', async () => {
  pages.set(1, ['Methods', ...Array.from({ length: 18 }, (_, i) => 'Ordinary ' + i), 'Before the trial.']);
  pages.set(2, ['Pilot sample.', 'Pilot criteria.', 'After the trial.']);
  const found = await invoke(reading, 'search_document', '{"query":"pilot"}', question, signal);
  const items = excerpts(found!, 7);
  expect(items).toHaveLength(5);
  const byId = (id?: string) => items.find(item => item.sourceId === id)?.text;
  const hit = items.find(item => item.text === 'Pilot sample.')!;
  expect(byId(hit.heading)).toBe('Methods');
  expect(byId(hit.before)).toBe('Before the trial.');
  expect(byId(hit.after)).toBe('Pilot criteria.');
  expect(items.every(item => Number(item.sourceId!.slice(1)) > 7)).toBe(true);
});

it('limits search to twelve ranked anchors, including in single-page documents', async () => {
  pages.set(1, Array.from({ length: 30 }, (_, i) => 'pilot ' + i));
  for (const numPages of [1, 6]) {
    const doc = { ...reading.doc, pdfDoc: { numPages } } as Reading['doc'];
    const found = await invoke({ ...reading, doc }, 'search_document', '{"query":"pilot"}', question, signal);
    expect(found?.filter(s => s.context)).toHaveLength(12);
    expect(found?.at(-1)?.text).toBe('pilot 12');
  }
});

it('keeps recent complete pairs across 24k and 20 turns while respecting 48k', () => {
  const history = Array.from({ length: 55 }, (_, i) => ({ ...pair(i), answer: 'x'.repeat(1000) }));
  const messages = chatMessages(history, question);
  expect(messages[1].content).toBe('Question 8');
  expect(messages.slice(1).reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(48_000);
  expect(messages.at(-1)?.content).toBe(question);
});

it('shortens once after a tool round, keeping the exact question, tools, results and recent pairs', async () => {
  pages.set(6, ['pilot outcome']);
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ choices: [{ message: { tool_calls: [call] } }] }))
    .mockResolvedValueOnce(tooLong()).mockResolvedValueOnce(answer());
  vi.stubGlobal('fetch', fetcher);
  const current = turn();
  await expect(requestReply(config, [pair(1), pair(2)], current, signal, vi.fn(), { ...reading, lazy: true })).resolves.toBe('Result');
  const [, original, retry] = fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  expect(retry.messages).toEqual([original.messages[0], ...original.messages.slice(3)]);
  expect(retry.tools).toEqual(original.tools);
  expect(retry.messages.at(-1).content).toContain('pilot outcome');
  expect(current.receipts?.filter(r => r.state === 'shortened')).toHaveLength(1);
  expect(current.sizes).toHaveLength(3);
  expect(current.sizes![0].sources).toBe(0);
  expect(current.sizes![1].sources).toBeGreaterThan(0);
  expect(current.sizes![2].sources).toBe(current.sizes![1].sources);
  expect(current.sizes?.at(-1)).toMatchObject({ promptTokens: 18, completionTokens: 4, totalTokens: 22 });
  expect(current.sizes![2].history).toBeLessThan(current.sizes![1].history);
  const saved = sanitizeChats([{ documentId: 'doc', drafts: [''], messages: [[{ ...current,
    sizes: current.sizes?.map(size => ({ ...size, injected: 'private' })) }]] }]);
  expect(saved[0].messages[0][0].sizes).toEqual(current.sizes);
  expect(JSON.stringify(current.sizes)).not.toMatch(/private|pilot|Question/);
});

it.each([0, 4])('never falls back to removing tools or sources on repeated overflow (%i pairs)', async count => {
  pages.set(6, ['pilot outcome']);
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => tooLong());
  vi.stubGlobal('fetch', fetcher);
  await expect(requestReply(config, Array.from({ length: count }, (_, i) => pair(i)), turn(), signal, vi.fn(), reading))
    .rejects.toBeInstanceOf(ContextLimitError);
  expect(fetcher).toHaveBeenCalledTimes(count ? 2 : 1);
  for (const [, init] of fetcher.mock.calls) {
    const body = JSON.parse(String(init?.body));
    expect(body.tools.length).toBeGreaterThan(0);
    expect(body.messages.at(-1).content).toContain('pilot outcome');
    expect(body.messages.at(-1).content).toContain(question);
  }
});

it('records only numeric token counters from a stream usage trailer', async () => {
  const data = ['{"choices":[{"delta":{"content":"done"},"finish_reason":"stop"}]}',
    '{"choices":[],"usage":{"total_tokens":42,"prompt_tokens":"private","completion_tokens":-1}}', '[DONE]'];
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(data.map(row => 'data: ' + row + '\n\n').join(''))));
  const current = turn();
  await requestReply(config, [], current, signal, vi.fn());
  expect(current.sizes?.[0]).toEqual({ system: expect.any(Number), question: question.length,
    tools: 0, history: 0, images: 0, sources: 0, rounds: 0, totalTokens: 42 });
});

it('does not replay a partially streamed tool call on a later error', async () => {
  const fetcher = vi.fn().mockImplementation(async () => new Response(
    'data: ' + JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }] }) +
    '\n\ndata: {"error":{"code":"context_length_exceeded"}}\n\n'));
  vi.stubGlobal('fetch', fetcher);
  const current = turn();
  await expect(requestReply(config, [pair(1)], current, signal, vi.fn(), { ...reading, lazy: true }))
    .rejects.toBeInstanceOf(ContextLimitError);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(current.sources).toEqual([]);
});

it('keeps existing source IDs across overlapping searches including heading and neighbor links', () => {
  const known = [{ page: 1, paragraph: 2, text: 'match' }, { page: 1, paragraph: 0, text: 'title' }];
  const found = [{ ...known[0], context: { heading: 2, after: 1 } }, { page: 1, paragraph: 3, text: 'more' }, known[1]];
  const { sources, result } = readEvidence(known, found, false);
  expect(known).toHaveLength(2);
  expect(sources).toHaveLength(3);
  expect(result.sourceIdsInOrder).toEqual(['s1', 's3', 's2']);
  expect(result.links).toEqual([{ sourceId: 's1', heading: 's2', after: 's3' }]);
  expect(result.excerpts.map(s => s.text)).toEqual(['more']);
  expect(result.coverage).toContain('Search excerpts only');
  const { result: page } = readEvidence(sources, [known[1], known[0], found[1]], true);
  expect(page.sourceIdsInOrder).toEqual(['s2', 's1', 's3']);
  expect(page.excerpts).toEqual([]);
  expect(page.coverage).toContain('page paragraphs');
  expect(readEvidence(known, [{ ...known[0], text: 'match in full' }, { ...known[0], page: 2 }], false).sources).toHaveLength(4);
});

it('retries an empty response after a page lookup once without any tools', async () => {
  pages.set(6, ['A single passage.']);
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ choices: [{ message: { tool_calls: [call] } }] }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '' } }] }))
    .mockResolvedValueOnce(answer());
  vi.stubGlobal('fetch', fetcher);
  const current = turn();
  await expect(requestReply(config, [], current, signal, vi.fn(), { ...reading, lazy: true })).resolves.toBe('Result');
  const last = JSON.parse(fetcher.mock.calls[2][1].body);
  expect(last.tools).toBeUndefined();
  expect(last.messages.at(-1).content).toContain('A single passage.');
  expect(current.receipts?.map(r => r.state)).toEqual(['found', 'emptyRetry']);
  expect(current.sizes).toHaveLength(3);
});

it('never repeats the page read or a second empty answer', async () => {
  pages.set(6, ['Evidence']);
  const empty = () => Response.json({ choices: [{ message: { content: '' } }] });
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ choices: [{ message: { tool_calls: [call] } }] }))
    .mockImplementation(empty);
  vi.stubGlobal('fetch', fetcher);
  await expect(requestReply(config, [], turn(), signal, vi.fn(), { ...reading, lazy: true })).rejects.toMatchObject({
    localizedMessage: { key: 'translate.aiEmptyResponse' },
  });
  expect(fetcher).toHaveBeenCalledTimes(3);
});
