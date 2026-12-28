import { afterEach, expect, it, vi } from 'vitest';
import { chatMessages, requestReply, type Completion, type Exchange } from '../src/core/assistant/chat';
import type { Reading } from '../src/core/assistant/document';
import type { ViewAccess } from '../src/core/assistant/tools/view';
import { sanitizeChats } from '../src/core/storage/chats';
import { streamChatCompletion } from '../src/core/translation/aiProvider';
import { withTimeout } from '../src/core/translation/providerHttp';

const config = { enabled: true, baseUrl: 'https://fixture.invalid', apiKey: '', model: 'fixture' };
const signal = () => new AbortController().signal;
const doc = { instance: 1, docMeta: { id: 'sample' }, pdfDoc: { numPages: 20 } } as Reading['doc'];
const exchange = (): Exchange => ({ question: 'Please help', state: 'pending', answer: '' });
const call = (name: string, args = '{}') => ({ id: name, function: { name, arguments: args } });
const view = (): ViewAccess => ({
  pages: 20, isCurrent: () => true, desktop: false, locale: 'en', control: vi.fn(() => ({ text: 'Page 1' })),
});
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const response = new Response(new ReadableStream<Uint8Array>({ start(c) { controller = c; }, cancel }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  const push = (line: string) => controller.enqueue(new TextEncoder().encode('data: ' + line + '\n\n'));
  return { push, cancel, send(delta: object, finish_reason?: string) {
    push(JSON.stringify({ choices: [{ delta, finish_reason }] }));
  } };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('allows five minutes of steady progress, including reasoning and tool fragments', async () => {
  vi.useFakeTimers();
  const { send, push } = stream();
  const onEnd = vi.fn();
  const reply = streamChatCompletion(config, [], { onEnd });
  await vi.advanceTimersByTimeAsync(179_000);
  send({ reasoning_content: 'working' });
  await vi.advanceTimersByTimeAsync(50_000);
  send({ tool_calls: [call('get_view_state')] });
  for (let i = 0; i < 6; i++) {
    await vi.advanceTimersByTimeAsync(50_000);
    send({ content: '字' });
  }
  send({}, 'stop');
  push('[DONE]');
  await expect(reply).resolves.toBe('字'.repeat(6));
  expect(onEnd).toHaveBeenCalledExactlyOnceWith('stop');
  expect(vi.getTimerCount()).toBe(0);
});

it.each([false, true])('expires after first-response or silence budget, ignoring empty events (started=%s)', async started => {
  vi.useFakeTimers();
  const { send, cancel } = stream();
  const onEnd = vi.fn();
  const failure = expect(streamChatCompletion(config, [], { onEnd })).rejects.toMatchObject({ name: 'TimeoutError' });
  send(started ? { content: 'progress' } : { role: 'assistant' });
  await vi.advanceTimersByTimeAsync((started ? 60_000 : 180_000) - 1);
  send({});
  expect(cancel).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await failure;
  expect(cancel).toHaveBeenCalledOnce();
  expect(onEnd).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps a fixed deadline on non-streaming calls and never revives an aborted timer', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  const fixed = expect(streamChatCompletion({ ...config, streaming: false }, [])).rejects.toMatchObject({ name: 'TimeoutError' });
  await vi.advanceTimersByTimeAsync(60_000);
  await fixed;
  const parent = new AbortController();
  let late!: () => void;
  const abort = expect(withTimeout(parent.signal, { first: 10, silence: 20 }, (_, touch) => {
    late = touch;
    return new Promise(() => {});
  })).rejects.toMatchObject({ name: 'AbortError' });
  parent.abort();
  await abort;
  late();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([['stop', 'stop'], ['length', 'length'], ['tool_calls', 'tools'], ['function_call', 'tools'],
  ['other', 'unknown'], [undefined, 'unknown']])('normalizes JSON ending %s once', async (finish_reason, expected) => {
  const onEnd = vi.fn();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ choices: [{ message: { content: 'ok' }, finish_reason }] })));
  await expect(streamChatCompletion(config, [], { onEnd })).resolves.toBe('ok');
  expect(onEnd).toHaveBeenCalledExactlyOnceWith(expected);
});

it('rejects the whole cut-off round, even complete calls before an incomplete call and a trailing usage event', async () => {
  const { send, push } = stream();
  const turn = exchange();
  const access = view();
  const result = requestReply(config, [], turn, signal(), vi.fn(), undefined, doc, undefined, access);
  send({ content: 'Partial', tool_calls: [call('split_view', '{"direction":"vertical"}'), call('go_to', '{"page":')] });
  send({}, 'length');
  push('{"choices":[],"usage":{}}');
  push('[DONE]');
  await expect(result).resolves.toBe('Partial');
  expect(access.control).not.toHaveBeenCalled();
  expect(turn.receipts).toEqual([{ name: 'split_view', state: 'skipped' }, { name: 'go_to', state: 'skipped' }]);
  expect(turn.truncated).toBe(true);
  const saved = sanitizeChats([{ documentId: 'doc', drafts: [''], messages: [[turn]] }]);
  expect(saved[0].messages[0][0].truncated).toBe(true);
  expect(JSON.stringify(saved)).not.toContain('split_view');
});

it('never repairs or executes a written action on length, even with no prose', async () => {
  const turn = exchange();
  const access = view();
  const complete = vi.fn<Completion>(async (_, options) => {
    options.onEnd?.('length');
    return '<｜DSML｜invoke name="go_to"><｜DSML｜parameter name="page" string="false">3</｜DSML｜parameter></｜DSML｜invoke>';
  });
  await expect(requestReply(config, [], turn, signal(), vi.fn(), undefined, doc, complete, access)).resolves.toBe('');
  expect(complete).toHaveBeenCalledOnce();
  expect(access.control).not.toHaveBeenCalled();
  expect(turn.receipts?.[0].state).toBe('skipped');
});

it('shares one ten-minute budget across four model rounds', async () => {
  vi.useFakeTimers();
  const steps = [call('get_view_state'), call('list_tabs'), call('go_to', '{"page":3}')];
  const complete = vi.fn<Completion>(async (_, options) => {
    await delay(151_000);
    const step = steps.shift();
    if (step) options.onCalls?.([step]);
    return step ? '' : 'Too late';
  });
  const failure = expect(requestReply(config, [], exchange(), signal(), vi.fn(), undefined, doc, complete, view()))
    .rejects.toMatchObject({ name: 'TimeoutError' });
  await vi.advanceTimersByTimeAsync(599_999);
  expect(complete).toHaveBeenCalledTimes(4);
  expect(complete.mock.calls[3][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await failure;
  expect(complete.mock.calls[3][1].signal?.aborted).toBe(true);
});

it('pauses for PDF confirmation, then charges only the remaining time', async () => {
  vi.useFakeTimers();
  const turn = exchange();
  const first: Completion = async (_, options) => {
    await delay(120_000);
    options.onCalls?.([call('request_pdf_access')]);
    return '';
  };
  const pending = requestReply(config, [], turn, signal(), vi.fn(), undefined, doc, first, { ...view(), askForPdf: true });
  await vi.advanceTimersByTimeAsync(120_000);
  await pending;
  expect(turn.next?.remainingMs).toBe(480_000);
  expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(3_600_000);
  const next = requestReply(config, [], exchange(), signal(), vi.fn(), undefined, doc,
    async () => { await delay(479_999); return 'Finished'; }, view(), turn.next);
  await vi.advanceTimersByTimeAsync(479_999);
  await expect(next).resolves.toBe('Finished');
  expect(vi.getTimerCount()).toBe(0);
});

it('stops at a length marker without waiting for a missing DONE or executing a direct page jump', async () => {
  const { send, cancel } = stream();
  const turn = { ...exchange(), question: '跳到第3页' };
  const jump = vi.fn();
  const result = requestReply(config, [], turn, signal(), vi.fn(), { doc, jump, current: 1, navigationOnly: true });
  send({ tool_calls: [call('go_to', '{"page":3}')] }, 'length');
  await expect(result).resolves.toBe('');
  expect(jump).not.toHaveBeenCalled();
  expect(turn.receipts).toEqual([{ name: 'go_to', state: 'skipped' }]);
  expect(cancel).toHaveBeenCalledOnce();
});

it('uses the fixed non-streaming deadline after a streaming rejection', async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn().mockResolvedValueOnce(new Response('stream not supported', { status: 400 }))
    .mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetcher);
  const result = expect(streamChatCompletion(config, [])).rejects.toMatchObject({ name: 'TimeoutError' });
  await vi.advanceTimersByTimeAsync(60_000);
  await result;
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('retains the prior round and its undo while skipping a later truncated jump', async () => {
  const access = view();
  const restore = vi.fn(() => true);
  access.control = vi.fn(() => ({ text: 'Split', restore }));
  const turn = exchange();
  let round = 0;
  const complete: Completion = async (_, options) => {
    if (!round++) options.onCalls?.([call('split_view', '{"direction":"vertical"}')]);
    else {
      options.onCalls?.([call('go_to', '{"page":3}')]);
      options.onEnd?.('length');
    }
    return '';
  };
  await requestReply(config, [], turn, signal(), vi.fn(), undefined, doc, complete, access);
  expect(access.control).toHaveBeenCalledOnce();
  expect(turn.receipts).toMatchObject([{ name: 'split_view', state: 'done' }, { name: 'go_to', state: 'skipped' }]);
  expect(await turn.restoreView?.()).toBe(true);
  expect(restore).toHaveBeenCalledOnce();
});

it('keeps the end of a long truncated answer inside the conversation budget', () => {
  const turns: Exchange[] = [{ ...exchange(), truncated: true, state: 'complete', answer: 'x'.repeat(25_000) + 'Last phrase' }];
  const messages = chatMessages(turns, 'Continue');
  expect(messages[2].content).toContain('Last phrase');
  expect(messages.slice(1).reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(24_000);
});
