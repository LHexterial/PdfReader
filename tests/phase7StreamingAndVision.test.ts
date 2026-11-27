import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzePdfAreaWithVision, extractLatexBlock, readSseDeltaStream, streamChatCompletion,
  streamParagraphTranslation, streamStudyFollowUp, translateWithAi,
} from '../src/core/translation/aiProvider';

const config = { enabled: true, baseUrl: 'https://api.deepseek.com', apiKey: 'test-key', model: 'reader' };
const encoder = new TextEncoder();
const data = (content: unknown) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] });
const json = (content: unknown) => Response.json({ choices: [{ message: { content } }] });

function eventStream(chunks: string[]) {
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } });
}

afterEach(() => vi.unstubAllGlobals());

describe('Phase 7 OpenAI-compatible streaming', () => {
  it('decodes UTF-8 across byte chunks, supports array and multiline events, and stops at DONE', async () => {
    const source = ': heartbeat\r\n' + data('译😀') + '\r\n' + data([{ text: '文 ' }, { text: '继续' }])
      + '\n\ndata: {"choices":[\ndata: {"delta":{"content":"!"}}]}\n\ndata: [DONE]\n' + data('ignored') + '\n';
    const bytes = encoder.encode(source);
    const cancel = vi.fn();
    const response = new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        const boundary = source.indexOf('译');
        controller.enqueue(bytes.slice(0, boundary + 1));
        controller.enqueue(bytes.slice(boundary + 1, boundary + 6));
        controller.enqueue(bytes.slice(boundary + 6));
      },
      cancel,
    }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
    const onDelta = vi.fn();
    await expect(readSseDeltaStream(response, onDelta)).resolves.toBe('译😀文 继续!');
    expect(onDelta.mock.calls).toEqual([['译😀'], ['文 继续'], ['!']]);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('reads a JSON body once and honors explicit non-streaming mode', async () => {
    const onDelta = vi.fn();
    await expect(readSseDeltaStream(json([{ text: 'first ' }, { text: 'second' }]), onDelta)).resolves.toBe('first second');
    expect(onDelta.mock.calls).toEqual([['first second']]);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json('one result'));
    vi.stubGlobal('fetch', fetcher);
    const callback = vi.fn();
    await expect(streamChatCompletion({ ...config, streaming: false }, [{ role: 'user', content: 'Hi' }], {
      onDelta: callback,
    })).resolves.toBe('one result');
    const [, request] = fetcher.mock.calls[0];
    expect(JSON.parse(String(request?.body))).toMatchObject({ stream: false, thinking: { type: 'disabled' } });
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer test-key');
    expect(callback.mock.calls).toEqual([['one result', 'one result']]);
  });

  it('retries a provider that explicitly rejects streaming and accepts a mislabeled JSON reply', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ error: { message: 'Streaming is unavailable.' } }, { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: 'fallback' } }] })));
    vi.stubGlobal('fetch', fetcher);
    const onDelta = vi.fn();
    await expect(streamChatCompletion(config, [{ role: 'user', content: 'Hi' }], { onDelta })).resolves.toBe('fallback');
    expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).stream)).toEqual([true, false]);
    expect(onDelta.mock.calls).toEqual([['fallback', 'fallback']]);
  });

  it('aborts a stalled body reader and stops delivery immediately', async () => {
    const cancel = vi.fn();
    const controller = new AbortController();
    const response = new Response(new ReadableStream<Uint8Array>({
      start(stream) { stream.enqueue(encoder.encode(data('partial') + '\n')); },
      cancel,
    }));
    const onDelta = vi.fn();
    const reading = readSseDeltaStream(response, onDelta, controller.signal);
    await vi.waitFor(() => expect(onDelta).toHaveBeenCalledWith('partial'));
    controller.abort();
    await expect(reading).rejects.toMatchObject({ name: 'AbortError' });
    expect(onDelta).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('previews an incomplete structured translation and decodes split JSON escape sequences', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(eventStream([
      data('{"summary') + '\n',
      data('Zh":"逐') + '\n',
      data('字\\u00') + '\n',
      data('21\\n\\\"测试') + '\n',
      data('\\\"","meanings":[],"synonyms":["phrase"]}') + '\n',
      'data: [DONE]\n',
    ]));
    vi.stubGlobal('fetch', fetcher);
    const preview = vi.fn();
    await expect(translateWithAi(config, 'a phrase', 'The phrase was clear.', 'zh-CN', undefined, preview))
      .resolves.toMatchObject({ summaryZh: '逐字!\n"测试"', meanings: [], synonyms: ['phrase'] });
    expect(preview.mock.calls).toEqual([['逐'], ['逐字'], ['逐字!\n"测试'], ['逐字!\n"测试"']]);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).stream).toBe(true);
  });

  it('sends cited context and conversation history, and streams pure paragraph translations', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(eventStream([data('Main ') + '\n', data('clause')]))
      .mockResolvedValueOnce(eventStream([data('Texto ') + '\n', data('traducido.') + '\n']));
    vi.stubGlobal('fetch', fetcher);
    const reply = vi.fn();
    await expect(streamStudyFollowUp(config, {
      selectedText: 'stable', contextSentence: 'The sequence remains stable.', targetLang: 'fr', history: [
        { id: '1', role: 'user', content: 'Explain it.' },
        { id: '2', role: 'assistant', content: 'An adjective.' },
        { id: '3', role: 'assistant', content: 'unfinished', pending: true },
      ],
    }, 'What is the clause?', reply)).resolves.toBe('Main clause');
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.messages[0].content).toContain('French');
    expect(JSON.parse(body.messages[1].content)).toEqual({
      selectedText: 'stable', contextSentence: 'The sequence remains stable.',
    });
    expect(body.messages.slice(2)).toEqual([
      { role: 'user', content: 'Explain it.' }, { role: 'assistant', content: 'An adjective.' },
      { role: 'user', content: 'What is the clause?' },
    ]);
    expect(reply.mock.calls).toEqual([['Main ', 'Main '], ['clause', 'Main clause']]);

    const translation = vi.fn();
    await expect(streamParagraphTranslation(config, 'The whole paragraph.', 'es', translation)).resolves.toBe('Texto traducido.');
    const request = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(request.messages[0].content).toContain('Spanish');
    expect(request.messages[1]).toEqual({ role: 'user', content: 'The whole paragraph.' });
    expect(translation).toHaveBeenLastCalledWith('traducido.', 'Texto traducido.');
  });
});

describe('Phase 7 multimodal requests', () => {
  it.each([
    ['formula', ' vision-only ', 'vision-only', 'standard LaTeX'],
    ['ocr-chart', ' ', 'reader', 'labeled axes'],
    ['auto', undefined, 'reader', 'Identify whether'],
  ] as const)('sends an image in %s mode with model override or fallback', async (mode, visionModel, model, instruction) => {
    const output = 'Formula\n\x60\x60\x60latex\n\\frac{a}{b}\n\x60\x60\x60';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(eventStream([data(output)]));
    vi.stubGlobal('fetch', fetcher);
    const onDelta = vi.fn();
    const url = 'data:image/png;base64,eHl6';
    await expect(analyzePdfAreaWithVision({ ...config, visionModel }, url, mode, 'zh-CN', onDelta)).resolves.toBe(output);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ model, stream: true });
    expect(body.messages[0].content).toContain(instruction);
    expect(body.messages[1].content).toEqual([
      { type: 'text', text: expect.any(String) }, { type: 'image_url', image_url: { url, detail: 'high' } },
    ]);
    expect(onDelta).toHaveBeenCalledWith(output, output);
    expect(extractLatexBlock(output)).toBe('\\frac{a}{b}');
    expect(extractLatexBlock('Before $$x^2 + y^2$$ after')).toBe('x^2 + y^2');
    expect(extractLatexBlock('Price $5 and `bare`')).toBeUndefined();
  });
});
