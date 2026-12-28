// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { collectCalls, requestReply } from '../src/core/assistant/chat';
import { invoke, mentionsPaper, type Reading } from '../src/core/assistant/document';
import { readSseDeltaStream, type ChatCall } from '../src/core/translation/aiProvider';
import { saveChats } from '../src/core/storage/chats';
import { createChatSession } from '../src/store/chatSession';

const config = { enabled: true, model: 'reader', baseUrl: 'https://provider.example/v1', apiKey: 'test' };
const reading: Reading = { doc: { pdfDoc: { numPages: 2 }, outline: [] } as unknown as Reading['doc'], current: 1, jump: vi.fn() };
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());

it('keeps interleaved streamed arguments separate and bounds call indices', async () => {
  const calls: ChatCall[] = [];
  const chunk = (index: number, args: string) => 'data: ' + JSON.stringify({ choices: [{ delta: {
    tool_calls: [{ index, function: { arguments: args } }],
  } }] }) + '\n\n';
  const response = new Response(chunk(0, '{"page":') + chunk(1, '{"query":') + chunk(0, '1}') + chunk(1, '"q"}'));
  await readSseDeltaStream(response, vi.fn(), signal, value => collectCalls(calls, value));
  expect(calls.map(c => c.function.arguments)).toEqual(['{"page":1}', '{"query":"q"}']);
  expect(() => collectCalls(calls, [{ index: 8 }])).toThrow();
});

it('only navigates to a valid page expressly requested by the reader', async () => {
  expect(mentionsPaper('这篇研究的样本量？')).toBe(true);
  expect(mentionsPaper('什么是混杂变量？')).toBe(false);
  await invoke(reading, 'go_to', '{"page":2}', 'summarize this paper', signal);
  await invoke(reading, 'go_to', '{"page":2}', 'open page 1', signal);
  await invoke(reading, 'go_to', '{"page":3}', 'open page 3', signal);
  await invoke(reading, 'go_to', '{"page":2,"path":"x"}', 'open page 2', signal);
  expect(reading.jump).not.toHaveBeenCalled();
  await invoke(reading, 'go_to', '{"page":2}', '跳转到第2页', signal);
  expect(reading.jump).toHaveBeenCalledExactlyOnceWith(2);
  await expect(invoke(reading, 'go_to', '{"page":2}', 'open page 2', AbortSignal.abort())).rejects.toThrow();
});

it('retries an unsupported tools request once with plain text', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('unsupported tools', { status: 400 }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'No such page' } }] }));
  vi.stubGlobal('fetch', fetcher);
  const answer = await requestReply(config, [], { question: 'page 3', answer: '', state: 'pending' }, signal, vi.fn(), reading);
  expect(answer).toBe('No such page');
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).not.toHaveProperty('tools');
});

it('restores interrupted history without replay or cross-document access', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  await saveChats([{ documentId: 'one', drafts: ['draft'], messages: [[{
    question: 'first', answer: 'partial', state: 'pending',
    attachment: { page: 1, text: '', image: 'data:image/png;base64,temporary' },
  }]] }], 'replace');
  const first = createChatSession('one');
  const other = createChatSession('two');
  await Promise.all([first.loaded, other.loaded]);
  expect(first.getSnapshot()).toMatchObject({ contextStart: 1, draft: 'draft', turns: [{ state: 'stopped', answer: 'partial' }] });
  expect(first.getSnapshot().turns[0].attachment).not.toHaveProperty('image');
  expect(other.getSnapshot().turns).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
});

it('refreshes an open session after a restore and waits for explicit continuation', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ choices: [{ message: { content: 'ok' } }] }));
  vi.stubGlobal('fetch', fetcher);
  const chat = createChatSession('open');
  await chat.loaded;
  await saveChats([{ documentId: 'open', drafts: ['restored draft', ''], messages: [[{
    question: 'old question', answer: 'old answer', state: 'complete',
  }], [{ question: 'archived', answer: 'text', state: 'complete' }]] }], 'replace');
  await chat.reload();
  expect(chat.getSnapshot().draft).toBe('restored draft');
  expect(fetcher).not.toHaveBeenCalled();
  await chat.send(config);
  expect(fetcher.mock.calls[0][1]?.body).not.toContain('old answer');
  chat.resume();
  chat.setDraft('continue');
  await chat.send(config);
  expect(fetcher.mock.calls[1][1]?.body).toContain('old answer');
  chat.remove(0);
  expect(chat.getSnapshot().history).toHaveLength(0);
});
