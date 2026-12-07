import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translationStorage } from '../src/core/storage/db';
import { TranslationRouter } from '../src/core/translation/router';
import { customDictionary } from '../src/core/translation/customDict';
import { defaultTranslationSettings } from '../src/core/translation/settings';
import { createTranslator, formatLocalizedMessage } from '../src/i18n/message';
import type { LocalizedMessage } from '../src/i18n/message';
import type { TranslationResult } from '../src/types';

const offline = { ...defaultTranslationSettings, enableOnlineFallback: false };
const online = defaultTranslationSettings;
const contextual = { ...online, ai: { enabled: true, baseUrl: 'http://localhost:11434/v1', model: 'test', apiKey: '' } };
const resultSpy = () => vi.fn<(result: TranslationResult) => void>();
const aiResponse = (summaryZh: string) => Response.json({
  choices: [{ message: { content: JSON.stringify({ summaryZh, contextualNote: '上下文说明', sentenceTranslation: '整句译文' }) } }],
});
const mtResponse = (translatedText: string) => Response.json({ responseStatus: 200, responseData: { translatedText } });
const dictResponse = () => Response.json([{
  phonetics: [{ text: '/ɹʌn/', audio: 'https://audio.example/run.mp3' }],
  meanings: [{ partOfSpeech: 'verb', definitions: [{ definition: 'Move at speed.', synonyms: ['dash'] }] }],
}]);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(async () => { await Promise.all([customDictionary.clear(), translationStorage.clearCache()]); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('layered translation router', () => {
  it('emits the lemmatized offline result before enriching it through L1', async () => {
    const fetchResponse = deferred<Response>();
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(fetchResponse.promise);
    vi.stubGlobal('fetch', fetch);
    const router = new TranslationRouter();
    router.setCustomCount(0);
    const onResult = resultSpy();
    const running = router.translate({ text: ' RAN ', settings: online }, { onResult });
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
    expect(onResult.mock.calls[0][0]).toMatchObject({ cleanedText: 'RAN', lemma: 'run', source: 'offline' });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(String(fetch.mock.calls[0][0])).toMatch(/entries\/en\/run$/);
    fetchResponse.resolve(dictResponse());
    expect(await running).toMatchObject({
      summaryZh: '运行；运转；一次运行', source: 'offline', audioUrl: 'https://audio.example/run.mp3', synonyms: ['dash'],
    });
    expect(onResult.mock.lastCall?.[0].meanings).toHaveLength(2);
  });

  it('checks the imported dictionary first and uses exact entries before lemma variants', async () => {
    await customDictionary.import('{"RUN":"运转","ran":"跑过"}', 'json');
    const router = new TranslationRouter();
    const onResult = resultSpy();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await router.translate({ text: 'Ran', settings: offline }, { onResult }))
      .toMatchObject({ source: 'custom-dict', lemma: 'ran', summaryZh: '跑过' });
    expect(await router.translate({ text: 'running', settings: offline }, { onResult }))
      .toMatchObject({ source: 'custom-dict', lemma: 'run', summaryZh: '运转' });
    expect(await router.translate({ text: 'RAN', contextSentence: 'It ran for hours.', settings: offline }, { onResult }))
      .toMatchObject({ source: 'cache', cachedSource: 'custom-dict', contextSentence: 'It ran for hours.' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses MyMemory for a missing offline word and serves its persistent cache across routers', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (input) =>
      String(input).includes('dictionaryapi') ? new Response('', { status: 404 }) : mtResponse('示例译文'));
    vi.stubGlobal('fetch', fetch);
    const onResult = resultSpy();
    const text = 'unlistedterm';
    expect(await new TranslationRouter().translate({ text, settings: online }, { onResult }))
      .toMatchObject({ source: 'online-mt', summaryZh: '示例译文', isWord: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await new TranslationRouter().translate({ text, settings: offline }, { onResult }))
      .toMatchObject({ source: 'cache', cachedSource: 'online-mt', summaryZh: '示例译文' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('prioritizes contextual AI for phrases, segregates contexts, and can bypass the cache', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(aiResponse('第一处'))
      .mockResolvedValueOnce(aiResponse('第二处'))
      .mockResolvedValueOnce(aiResponse('重新翻译'));
    vi.stubGlobal('fetch', fetch);
    const router = new TranslationRouter();
    const onResult = resultSpy();
    const request = { text: 'the flow', contextSentence: 'Measure the flow of water.', settings: contextual };
    expect(await router.translate(request, { onResult })).toMatchObject({ source: 'ai', summaryZh: '第一处' });
    expect(await router.translate(request, { onResult }))
      .toMatchObject({ source: 'cache', cachedSource: 'ai', summaryZh: '第一处' });
    expect(await router.translate({ ...request, contextSentence: 'The flow of data is constant.' }, { onResult }))
      .toMatchObject({ source: 'ai', summaryZh: '第二处' });
    expect(await router.translate({ ...request, refresh: true }, { onResult }))
      .toMatchObject({ source: 'ai', summaryZh: '重新翻译' });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls.every(([url]) => String(url).endsWith('/chat/completions'))).toBe(true);
  });

  it('publishes a local word before AI and preserves it if contextual AI fails', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (input) =>
      String(input).includes('dictionaryapi') ? dictResponse() : new Response('', { status: 503 }));
    const router = new TranslationRouter();
    router.setCustomCount(0);
    vi.stubGlobal('fetch', fetch);
    const onResult = resultSpy();
    const onIssue = vi.fn();
    const result = await router.translate({ text: 'run', contextSentence: 'Run the program.', settings: contextual, useAi: true }, { onResult, onIssue });
    expect(result).toMatchObject({ source: 'offline', contextSentence: 'Run the program.' });
    expect(onResult.mock.calls[0][0].audioUrl).toBeUndefined();
    expect(onIssue).toHaveBeenCalledWith(expect.stringContaining('503'));
  });

  it('falls back to target-language MT when AI fails and separates languages in the cache', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(mtResponse('可行方案'))
      .mockResolvedValueOnce(mtResponse('solution viable'));
    vi.stubGlobal('fetch', fetch);
    const router = new TranslationRouter();
    const onResult = resultSpy();
    expect(await router.translate({ text: 'a viable solution', settings: contextual }, { onResult }))
      .toMatchObject({ source: 'online-mt', summaryZh: '可行方案' });
    expect(await router.translate({ text: 'a viable solution', settings: { ...online, targetLang: 'fr' } }, { onResult }))
      .toMatchObject({ source: 'online-mt', summaryZh: 'solution viable' });
    expect(new URL(String(fetch.mock.calls[2][0])).searchParams.get('langpair')).toBe('en|fr');
  });

  it.each([
    [() => new Response('', { status: 503 }), 'AI 翻译失败。服务提供方返回 HTTP 503 错误。'],
    [() => new Response('data: {"error":{"message":"Provider quota exceeded"}}\n\n'), 'AI 翻译失败。Provider quota exceeded'],
  ] as const)('formats AI failures in Chinese and preserves third-party detail', async (response, expected) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(response()));
    const onLocalizedIssue = vi.fn<(message: LocalizedMessage) => void>();
    await new TranslationRouter().translate({
      text: 'A phrase for translation.', settings: { ...contextual, enableOnlineFallback: false }, useAi: true,
    }, { onResult: resultSpy(), onLocalizedIssue });
    expect(onLocalizedIssue).toHaveBeenCalledOnce();
    expect(formatLocalizedMessage(createTranslator('zh-CN'), onLocalizedIssue.mock.calls[0][0])).toBe(expected);
  });

  it('cancels an older request and ignores a late response even when fetch ignores cancellation', async () => {
    const first = deferred<Response>();
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValueOnce(first.promise);
    vi.stubGlobal('fetch', fetch);
    const router = new TranslationRouter();
    router.setCustomCount(0);
    const stale = resultSpy();
    const latest = resultSpy();
    const oldRun = router.translate({ text: 'a slow request', settings: contextual }, { onResult: stale });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const signal = fetch.mock.calls[0][1]?.signal;
    const next = router.translate({ text: 'ephemeral', settings: offline }, { onResult: latest });
    expect(signal?.aborted).toBe(true);
    expect(await next).toMatchObject({ source: 'offline', cleanedText: 'ephemeral' });
    first.resolve(aiResponse('过时的结果'));
    expect(await oldRun).toBeUndefined();
    expect(stale).not.toHaveBeenCalled();
    const offlineAi = { ...contextual, ai: { ...contextual.ai, enabled: false }, enableOnlineFallback: false };
    expect(await router.translate({ text: 'a slow request', settings: offlineAi }, { onResult: latest })).toBeUndefined();
    expect(latest).toHaveBeenCalledTimes(1);
  });
});
