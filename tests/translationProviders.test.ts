import { testAiConnection } from '../src/core/translation/testConnection';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiEndpoint, isAiConfigured, parseAiResponse, translateWithAi } from '../src/core/translation/aiProvider';
import { fetchMachineTranslation, fetchOnlineDictionary, myMemoryChunks } from '../src/core/translation/onlineProviders';

const config = { enabled: true, baseUrl: 'https://provider.example/v1/', model: 'reading-model', apiKey: 'example-key' };
const response = (content: unknown) => Response.json({ choices: [{ message: { content } }] });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('OpenAI-compatible translation', () => {
  it('accepts a base URL or full endpoint and supports keyless local providers', () => {
    expect(aiEndpoint(config.baseUrl)).toBe('https://provider.example/v1/chat/completions');
    expect(aiEndpoint('http://localhost:11434/v1/chat/completions/')).toBe('http://localhost:11434/v1/chat/completions');
    expect(aiEndpoint('https://provider.example')).toBe('https://provider.example/chat/completions');
    expect(() => aiEndpoint('ftp://provider.example')).toThrow(/HTTP/);
    expect(() => aiEndpoint('https://user:secret@provider.example/v1')).toThrow(/credentials/);
    expect(isAiConfigured({ ...config, baseUrl: 'https://api.openai.com/v1', apiKey: '' })).toBe(false);
    expect(isAiConfigured({ ...config, baseUrl: 'http://localhost:11434/v1', apiKey: '' })).toBe(true);
  });

  it('parses JSON fences, drops malformed data, and rejects a missing main translation', () => {
    const content = '\x60\x60\x60JSON\n' + JSON.stringify({
      summaryZh: ' 算法 ', phonetic: '/ˈælɡərɪðəm/', contextualNote: '按步骤求解',
      sentenceTranslation: '这个算法有效。', synonyms: ['procedure', 1, ''], meanings: [
        42, { partOfSpeech: 'noun', zh: '算法', examples: ['An efficient algorithm.', null] }, {},
      ],
    }) + '\n\x60\x60\x60';
    expect(parseAiResponse(content)).toMatchObject({
      summaryZh: '算法', phonetic: '/ˈælɡərɪðəm/', contextualNote: '按步骤求解',
      sentenceTranslation: '这个算法有效。', synonyms: ['procedure'],
      meanings: [{ partOfSpeech: 'noun', zh: '算法', examples: ['An efficient algorithm.'] }],
    });
    expect(parseAiResponse('{"summaryZh":"算法","partOfSpeech":"noun"}').meanings).toMatchObject([{ partOfSpeech: 'noun' }]);
    for (const invalid of ['{}', '{"summaryZh":" "}', '[]', 'not JSON']) expect(() => parseAiResponse(invalid)).toThrow();
  });

  it('sends the cited PDF sentence, language, model, and bearer key with a POST', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(response([{ type: 'text', text: '{"summaryZh":"结构"}' }]));
    vi.stubGlobal('fetch', request);
    const controller = new AbortController();
    expect(await translateWithAi(config, 'structure', 'The structure is stable.', 'zh-CN', controller.signal))
      .toMatchObject({ summaryZh: '结构' });
    const [url, init] = request.mock.calls[0];
    expect(url).toBe('https://provider.example/v1/chat/completions');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer example-key');
    const body = JSON.parse(init?.body as string);
    expect(body.model).toBe('reading-model');
    expect(body.messages[0].content).toContain('Chinese (Simplified)');
    expect(JSON.parse(body.messages[1].content)).toEqual({ selectedText: 'structure', contextSentence: 'The structure is stable.' });
  });

  it('tests the configured completion endpoint and surfaces provider or empty-response failures', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response('OK'))
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(response(' '));
    vi.stubGlobal('fetch', request);
    await expect(testAiConnection({ ...config, apiKey: '' })).resolves.toBeUndefined();
    expect(new Headers(request.mock.calls[0][1]?.headers).has('Authorization')).toBe(false);
    await expect(testAiConnection(config)).rejects.toThrow(/401/);
    await expect(testAiConnection(config)).rejects.toThrow(/empty response/);
  });
});

describe('free online providers', () => {
  it('combines Dictionary API definitions, examples, phonetics, audio and synonyms', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json([
      { phonetics: [{ text: '/kæʃ/', audio: '' }, { audio: '//media.example/word.mp3' }],
        meanings: [{ partOfSpeech: 'noun', synonyms: ['store'], definitions: [
          { definition: 'A store.', example: 'Warm the cache.', synonyms: ['store', 'reserve'] },
          { definition: 'A store.' }, {},
        ] }] },
    ]));
    vi.stubGlobal('fetch', request);
    expect(await fetchOnlineDictionary('cache')).toEqual({
      phonetic: '/kæʃ/', audioUrl: 'https://media.example/word.mp3',
      meanings: [{ partOfSpeech: 'noun', en: 'A store.', examples: ['Warm the cache.'] }],
      synonyms: ['store', 'reserve'],
    });
    expect(request.mock.calls[0][0]).toBe('https://api.dictionaryapi.dev/api/v2/entries/en/cache');
    request.mockResolvedValueOnce(new Response('', { status: 404 }));
    await expect(fetchOnlineDictionary('unknown')).resolves.toBeUndefined();
  });

  it('splits MyMemory queries at UTF-8 limits, keeps their order and decodes entities', async () => {
    const message = 'text 的 emoji 😀 '.repeat(85).trim();
    const chunks = myMemoryChunks(message);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join(' ')).toBe(message);
    expect(chunks.every((chunk) => new TextEncoder().encode(chunk).length <= 500)).toBe(true);
    const request = vi.fn<typeof fetch>().mockImplementation(async () =>
      Response.json({ responseStatus: 200, responseData: { translatedText: 'A &amp; B &#x4E2D;' } }));
    vi.stubGlobal('fetch', request);
    expect(await fetchMachineTranslation(message, 'fr')).toBe(chunks.map(() => 'A & B 中').join(' '));
    expect(request.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('q'))).toEqual(chunks);
    expect(new URL(String(request.mock.calls[0][0])).searchParams.get('langpair')).toBe('en|fr');
  });

  it('rejects provider quota errors and cancels both parent-aborted and timed-out fetches', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ responseStatus: 429, responseData: { translatedText: 'quota exceeded' } }))
      .mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal('fetch', request);
    await expect(fetchMachineTranslation('sentence', 'zh-CN')).rejects.toThrow(/unavailable/);
    const controller = new AbortController();
    const cancelled = fetchOnlineDictionary('cache', controller.signal);
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);

    vi.useFakeTimers();
    const timedOut = expect(fetchMachineTranslation('sentence', 'zh-CN')).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(6000);
    await timedOut;
    expect(request.mock.calls[2][1]?.signal?.aborted).toBe(true);
  });
});
