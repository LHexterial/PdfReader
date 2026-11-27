import type { PageParagraph, ParagraphTranslation, TranslationSettings } from '../../types';
import { paragraphHash } from '../pdf/extractParagraphs';
import { translationStorage } from '../storage/db';
import { aiEndpoint, isAiConfigured, streamParagraphTranslation } from './aiProvider';
import { fetchMachineTranslation } from './onlineProviders';

const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export async function translatePageParagraph(
  paragraph: PageParagraph, documentId: string, settings: TranslationSettings,
  onDelta: (translatedText: string) => void, signal: AbortSignal,
): Promise<ParagraphTranslation> {
  const { id: paragraphId, pageNumber, text } = paragraph;
  const { ai, targetLang, enableOnlineFallback } = settings;
  const useAi = ai.enabled && isAiConfigured(ai);
  const source = useAi ? 'ai' : 'online-mt';
  const model = useAi ? [aiEndpoint(ai.baseUrl), ai.model.trim()] : ['mymemory'];
  const key = JSON.stringify(['paragraph-v1', documentId, pageNumber, await paragraphHash(text), targetLang, model]);
  signal.throwIfAborted();
  const cached = await translationStorage.readCache(key).catch(() => undefined);
  signal.throwIfAborted();
  if (cached?.summaryZh && cached.source === source && Date.now() - cached.timestamp < CACHE_MAX_AGE) {
    return { paragraphId, translatedText: cached.summaryZh, source: 'cache' };
  }
  if (!useAi && !enableOnlineFallback) {
    return { paragraphId, translatedText: '', source, error: 'unavailable' };
  }

  const translatedText = useAi
    ? await streamParagraphTranslation(ai, text, targetLang, (_, accumulated) => onDelta(accumulated), signal)
    : await fetchMachineTranslation(text, targetLang, signal);
  signal.throwIfAborted();
  if (!translatedText) return { paragraphId, translatedText: '', source, error: 'failed' };
  await translationStorage.writeCache(key, {
    query: text, cleanedText: text, summaryZh: translatedText, meanings: [], source, isWord: false, timestamp: Date.now(),
  }).catch(() => {});
  return { paragraphId, translatedText, source };
}
