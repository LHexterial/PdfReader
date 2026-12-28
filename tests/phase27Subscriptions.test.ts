import { createRequire } from 'node:module';
import { afterEach, expect, it, vi } from 'vitest';
import { requestReply, type Completion, type Exchange } from '../src/core/assistant/chat';
import { tools } from '../src/core/assistant/document';
import type { OpenDocument } from '../src/store/readerState';

vi.mock('../src/core/pdf/paragraphCache', () => ({
  scanPageLayout: async (_pdf: unknown, _instance: number, page: number) => ({ paragraphs: [{ index: 0, text: 'Sample ' + page }] }),
}));

const require = createRequire(import.meta.url);
const { createSession } = require('../desktop/subscriptions/session.cjs');
const { offlineCheck } = require('../desktop/subscriptions/offline.cjs');
const { personalMethod, receiveTurn } = require('../desktop/subscriptions/acp.cjs');
const model = 'sample';
const models = [{ slug: model, display_name: 'Sample', visibility: 'list' }, { slug: 'hidden', visibility: 'hide' }];
const messages = [{ role: 'user', content: 'Example' }];
const config = { enabled: true, baseUrl: 'https://example.invalid', model: 'other', apiKey: 'api-canary' };
const doc = { instance: 1, docMeta: { id: 'local-id', name: 'local-canary.pdf' }, pdfDoc: { numPages: 2 } } as OpenDocument;
const delta = (text: string) => ({ type: 'response.output_text.delta', delta: text });
const done = (...output: unknown[]) => ({ type: 'response.completed', response: { status: 'completed', output, usage: { total_tokens: 42 } } });
const call = (name: string, args: unknown) => ({ type: 'function_call', name, arguments: JSON.stringify(args), call_id: 'call1' });
function stream(...events: unknown[]) {
  const bytes = new TextEncoder().encode(events.map(e => 'data: ' + JSON.stringify(e) + '\r\n\r\n').join(''));
  return new Response(new ReadableStream({ start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  } }));
}
async function connected(transport: () => Promise<Response>) {
  const session = createSession();
  const close = vi.fn();
  const list = await session.connect(async () => ({ models, transport, close }));
  expect(list).toEqual([{ model, label: 'Sample' }]);
  return { session, close, complete: ((messages, options) =>
    session.run('turn', model, messages, options)) as Completion };
}
afterEach(() => vi.unstubAllGlobals());

it('uses only built-in examples and returns no account or sample payloads', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  expect(await offlineCheck()).toEqual({ responses: true, acp: true });
  expect(fetcher).not.toHaveBeenCalled();
});

it('runs cited tool rounds through the existing assistant with UTF-8 streaming and no API fallback', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const transport = vi.fn().mockResolvedValueOnce(stream(done(call('read_page', { page: 2 }))))
    .mockResolvedValueOnce(stream(delta('结果'), delta(' [p. 2]'), done({ type: 'message' })));
  const { complete } = await connected(transport);
  const turn: Exchange = { state: 'pending', answer: '', question: 'Explain page 1' };
  const update = vi.fn();
  const answer = await requestReply(config, [], turn, new AbortController().signal, update,
    { doc, current: 1, jump: vi.fn() }, doc, complete);
  expect(answer).toBe('结果 [p. 2]');
  expect(update).toHaveBeenCalledWith('结果');
  expect(turn.sources?.map(s => s.page)).toEqual([1, 2]);
  expect(transport).toHaveBeenCalledTimes(2);
  const body = transport.mock.calls[1][0];
  expect(body).toMatchObject({ model, store: false, stream: true });
  expect(body.input.at(-1)).toMatchObject({ type: 'function_call_output', call_id: 'call1' });
  expect(body.input.at(-1).output).toContain('Sample 2');
  expect(JSON.stringify(body)).not.toMatch(/api-canary|local-canary|local-id|example.invalid/);
  expect(fetcher).not.toHaveBeenCalled();
});

it('resolves grounded proposals without exposing any reading tools for a selection', async () => {
  const rect = { x: .1, y: .1, width: .4, height: .04 };
  const transport = vi.fn().mockResolvedValue(stream(done(call('propose_highlights', { items: [
    { sourceId: 's1', quote: 'Sample', color: 'sky', comment: '' },
  ] }))));
  const { complete } = await connected(transport);
  const turn: Exchange = { state: 'pending', answer: '', question: 'Highlight this',
    attachment: { page: 1, text: 'Sample', selection: [rect] } };
  await requestReply(config, [], turn, new AbortController().signal, vi.fn(), undefined, doc, complete);
  expect(turn.batch?.items[0]?.mark?.draft.rects).toEqual([rect]);
  expect(transport.mock.calls[0][0].tools.every((t: { name: string }) => t.name.startsWith('propose_'))).toBe(true);
});

it('never publishes incomplete, injected, or duplicate tool calls', async () => {
  const read = call('read_page', { page: 2 });
  const onCalls = vi.fn(() => true);
  for (const result of [
    stream({ type: 'response.function_call_arguments.delta', delta: '{}' }),
    stream({ type: 'response.incomplete' }), stream(done(read, read)), stream(done(call('runCommand', {}))),
    stream(done({ type: 'computer_call' })), stream(done({ ...read, status: 'in_progress' })),
  ]) {
    const { session } = await connected(async () => result);
    await expect(session.run('test', model, messages, { tools, onCalls })).rejects.toThrow();
  }
  expect(onCalls).not.toHaveBeenCalled();
});

it('invalidates a late mock grant on cancel, reconnects and does not auto-restore', async () => {
  const session = createSession();
  const close = vi.fn();
  const connect = session.connect(async () => ({ models, close }));
  session.disconnect();
  await expect(connect).rejects.toMatchObject({ name: 'AbortError' });
  expect(close).toHaveBeenCalledOnce();
  await expect(session.connect(async () => ({ models: [], close }))).rejects.toThrow('no_entitlement');
  await session.connect(async () => ({ models, close, transport: async () => stream(delta('OK'), done()) }));
  await expect(session.run('ok', model, messages)).resolves.toBe('OK');
  await expect(createSession().run('ok', model, messages)).rejects.toThrow('not_connected');
});

it.each(['cancel', 'disconnect'])('stops a pending stream on %s and ignores buffered results', async action => {
  const cancel = vi.fn();
  const { session } = await connected(async () => new Response(new ReadableStream({ cancel })));
  const onDelta = vi.fn();
  const answer = session.run('turn', model, messages, { onDelta });
  await expect(session.run('turn', model, messages)).rejects.toThrow('invalid_request');
  session[action]('turn');
  await expect(answer).rejects.toMatchObject({ name: 'AbortError' });
  expect(cancel).toHaveBeenCalledOnce();
  expect(onDelta).not.toHaveBeenCalled();
});

it('distinguishes quota and expired authorization, never retries using a saved API key', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const transport = vi.fn().mockResolvedValueOnce(new Response('secret', { status: 429 }))
    .mockResolvedValueOnce(new Response('secret', { status: 401 }));
  const { session, close, complete } = await connected(transport);
  const turn: Exchange = { question: 'Hello', answer: '', state: 'pending' };
  await expect(requestReply(config, [], turn, new AbortController().signal, vi.fn(), undefined, doc, complete))
    .rejects.toThrow('rate_limited');
  expect(close).not.toHaveBeenCalled();
  await expect(session.run('turn', model, messages)).rejects.toThrow('authorization_required');
  expect(close).toHaveBeenCalledOnce();
  await expect(session.run('turn', model, messages)).rejects.toThrow('not_connected');
  expect(fetcher).not.toHaveBeenCalled();
});

it('rejects oversized messages, unauthorized models and request ids before transport', async () => {
  const transport = vi.fn();
  const { session } = await connected(transport);
  await expect(session.run('a', 'hidden', messages)).rejects.toThrow('not_connected');
  await expect(session.run('../x', model, messages)).rejects.toThrow('invalid_request');
  await expect(session.run('a', model, [{ role: 'user', content: '字'.repeat(200000) }])).rejects.toThrow('request_too_large');
  expect(transport).not.toHaveBeenCalled();
});

it.each(['fs/read_text_file', 'fs/write_text_file', 'terminal/create', 'session/request_permission', 'mcp/call'])
  ('rejects ACP %s, cancels and discards later updates', method => {
    const emit = vi.fn();
    const turn = receiveTurn('one', 1, emit);
    const [denial, cancel] = turn.receive({ jsonrpc: '2.0', method, id: 7, params: { path: 'canary' } });
    expect(denial).toMatchObject({ id: 7, error: { code: -32601 } });
    expect(cancel).toMatchObject({ method: 'session/cancel', params: { sessionId: 'one' } });
    turn.receive({ jsonrpc: '2.0', id: 1, result: { stopReason: 'end_turn' } });
    expect(emit).not.toHaveBeenCalled();
  });

it('accepts only declared personal auth and text from the right ACP session', () => {
  expect(personalMethod({ authMethods: [{ id: 'cached' }] })).toBeNull();
  const emit = vi.fn();
  const turn = receiveTurn('one', 2, emit);
  for (const sessionId of ['other', 'one']) turn.receive({ jsonrpc: '2.0', method: 'session/update',
    params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: sessionId } } } });
  turn.receive({ jsonrpc: '2.0', id: 2, result: { stopReason: 'end_turn' } });
  expect(emit.mock.calls).toEqual([[{ type: 'delta', text: 'one' }], [{ type: 'done' }]]);
});
