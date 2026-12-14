import { passageGlossary } from '../glossary/glossaryPrompt';
import type { PageParagraph, ParagraphTranslation, TranslationSettings } from '../../types';
import { getParagraphHash } from '../pdf/extractParagraphs';
import { translationStorage } from '../storage/db';
import { aiEndpoint, isAiConfigured, streamParagraphTranslation } from './aiProvider';
import { fetchMachineTranslation } from './onlineProviders';

const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

async function paragraphCacheKey(paragraph: PageParagraph, documentId: string, settings: TranslationSettings) {
  const { ai, targetLang } = settings;
  const useAi = ai.enabled && isAiConfigured(ai);
  const source = useAi ? 'ai' : 'online-mt';
  const model = useAi ? [aiEndpoint(ai.baseUrl), ai.model.trim()] : ['mymemory'];
  const key = JSON.stringify([
    'paragraph-v1', documentId, paragraph.pageNumber, await getParagraphHash(paragraph), targetLang, model,
  ]);
  return { key, source, glossary: useAi ? passageGlossary(documentId, paragraph.text) : undefined } as const;
}

async function readParagraphCache(
  paragraphId: string, { key, source, glossary }: Awaited<ReturnType<typeof paragraphCacheKey>>,
): Promise<ParagraphTranslation | undefined> {
  const cached = await translationStorage.readCache(key).catch(() => undefined);
  if (cached?.summaryZh && cached.source === source) {
    const outdated = glossary && (cached.glossaryHash ?? '') !== glossary.hash;
    if (!glossary && Date.now() - cached.timestamp >= CACHE_MAX_AGE) return;
    return {
      paragraphId, translatedText: cached.summaryZh, source: 'cache',
      ...(outdated && { outdated: true }),
      ...(glossary && cached.glossaryTerms?.length && { glossaryTerms: cached.glossaryTerms }),
    };
  }
}

export async function readCachedParagraphTranslation(
  paragraph: PageParagraph, documentId: string, settings: TranslationSettings,
): Promise<ParagraphTranslation | undefined> {
  return readParagraphCache(paragraph.id, await paragraphCacheKey(paragraph, documentId, settings));
}

export async function translatePageParagraph(
  paragraph: PageParagraph, documentId: string, settings: TranslationSettings,
  onDelta: (translatedText: string) => void, signal: AbortSignal, options?: { refresh?: boolean },
): Promise<ParagraphTranslation> {
  const { id: paragraphId, text } = paragraph;
  const { ai, targetLang, enableOnlineFallback } = settings;
  const cache = await paragraphCacheKey(paragraph, documentId, settings);
  const { key, source, glossary } = cache;
  signal.throwIfAborted();
  const cached = !options?.refresh && await readParagraphCache(paragraphId, cache);
  signal.throwIfAborted();
  if (cached) return cached;
  const useAi = source === 'ai';
  if (!useAi && !enableOnlineFallback) {
    return { paragraphId, translatedText: '', source, error: 'unavailable' };
  }

  const translatedText = useAi
    ? await streamParagraphTranslation(ai, text, targetLang, (_, accumulated) => onDelta(accumulated), signal, glossary?.block)
    : await fetchMachineTranslation(text, targetLang, signal);
  signal.throwIfAborted();
  if (!translatedText) return { paragraphId, translatedText: '', source, error: 'failed' };
  const used = glossary?.ids.length ? { glossaryTerms: glossary.ids } : {};
  await translationStorage.writeCache(key, {
    ...used, ...(glossary && { glossaryHash: glossary.hash }),
    query: text, cleanedText: text, summaryZh: translatedText, meanings: [], source, isWord: false, timestamp: Date.now(),
  }).catch(() => {});
  return { paragraphId, translatedText, source, ...used };
}
