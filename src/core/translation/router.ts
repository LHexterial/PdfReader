import { createTranslator, formatLocalizedMessage, messageFromError } from '../../i18n/message';
import type { LocalizedMessage } from '../../i18n/message';
import type { TranslationResult, TranslationSettings } from '../../types';
import { cleanPdfText, isSingleWord, wordQuery } from '../text/cleanPdfText';
import { getLemmaCandidates } from '../text/lemmatizer';
import { translationStorage } from '../storage/db';
import { aiEndpoint, isAiConfigured, translateWithAi } from './aiProvider';
import { customDictionary } from './customDict';

export interface TranslationRequest {
  documentId?: string;
  text: string;
  contextSentence?: string;
  settings: TranslationSettings;
  useAi?: boolean;
  refresh?: boolean;
}

export interface TranslationObserver {
  onResult: (result: TranslationResult) => void;
  onIssue?: (message: string) => void;
  onLocalizedIssue?: (message: LocalizedMessage) => void;
  onStreamPreview?: (preview: string) => void;
}

const loadOnlineProviders = () => import('./onlineProviders');
const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const MEMORY_LIMIT = 250;
const english = createTranslator('en');

let lexiconPromise: Promise<typeof import('./coreLexicon')> | undefined;
const loadCoreLexicon = () => (lexiconPromise ??= import('./coreLexicon').catch((error) => {
  lexiconPromise = undefined;
  throw error;
}));

function asCached(value: TranslationResult): TranslationResult {
  const cachedSource = value.source === 'cache' ? value.cachedSource : value.source;
  return { ...value, source: 'cache', cachedSource };
}

export class TranslationRouter {
  private controller?: AbortController;
  private memory = new Map<string, TranslationResult>();
  private mayHaveCustomWords = true;

  setCustomCount(count: number) {
    this.mayHaveCustomWords = count !== 0;
  }

  cancel() {
    this.controller?.abort();
    this.controller = undefined;
  }

  invalidate() {
    this.cancel();
    this.memory.clear();
  }

  private remember(key: string, value: TranslationResult) {
    this.memory.delete(key);
    this.memory.set(key, value);
    if (this.memory.size > MEMORY_LIMIT) this.memory.delete(this.memory.keys().next().value!);
  }

  private async cached(key: string, signal: AbortSignal) {
    const value = this.memory.get(key) ?? await translationStorage.readCache(key).catch(() => undefined);
    signal.throwIfAborted();
    if (!value || !Array.isArray(value.meanings) || Date.now() - value.timestamp >= CACHE_MAX_AGE
      || !['online-dict', 'online-mt', 'ai'].includes(value.source)) return;
    this.remember(key, value);
    return asCached(value);
  }

  async translate(request: TranslationRequest, observer: TranslationObserver) {
    this.cancel();
    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;
    const { settings, useAi = false, refresh = false, contextSentence } = request;

    const cleaned = cleanPdfText(request.text);
    const token = wordQuery(cleaned);
    const isWord = isSingleWord(token);
    const cleanedText = isWord ? token : cleaned;
    if (!cleanedText) return;

    const common = {
      query: request.text, cleanedText, isWord, contextSentence, timestamp: Date.now(),
    };
    const queryKey = isWord ? cleanedText.toLowerCase() : cleanedText;
    const candidates = isWord ? getLemmaCandidates(cleanedText) : [];
    let local: TranslationResult | undefined;
    let dictionary: TranslationResult | undefined;
    let machine: TranslationResult | undefined;
    let ai: TranslationResult | undefined;
    let result: TranslationResult | undefined;

    const publish = () => {
      if (signal.aborted) return;
      const main = ai ?? local ?? machine ?? dictionary;
      if (!main?.source) return;
      result = {
        ...main, ...common,
        timestamp: main.timestamp ?? common.timestamp,
        source: main.source,
        lemma: local?.lemma ?? dictionary?.lemma,
        audioUrl: dictionary?.audioUrl,
        phonetic: ai?.phonetic ?? dictionary?.phonetic ?? local?.phonetic,
        summaryZh: main.summaryZh ?? '',
        meanings: [...(ai?.meanings ?? []), ...(local?.meanings ?? []), ...(dictionary?.meanings ?? [])],
        synonyms: [...new Set([...(ai?.synonyms ?? []), ...(dictionary?.synonyms ?? [])])],
      };
      observer.onResult(result);
    };

    const resolveTier = async (
      key: string,
      enabled: boolean,
      fetchTier: () => Promise<TranslationResult | undefined>,
    ) => {
      signal.throwIfAborted();
      if (!refresh) {
        const hit = await this.cached(key, signal);
        signal.throwIfAborted();
        if (hit) return hit;
      }
      if (!enabled) return;
      const next = await fetchTier();
      signal.throwIfAborted();
      if (next) {
        this.remember(key, next);
        void translationStorage.writeCache(key, next).catch(() => {});
      }
      return next;
    };

    const tolerate = async (operation: () => Promise<void>, report = false) => {
      try {
        await operation();
      } catch (error) {
        if (report && !signal.aborted) {
          reportAiIssue(messageFromError(error, { key: 'translate.aiConnectionHint' }));
        }
      }
    };

    function reportAiIssue(detail: LocalizedMessage) {
      const message: LocalizedMessage = { key: 'translate.aiFailed', params: { detail } };
      if (observer.onLocalizedIssue) observer.onLocalizedIssue(message);
      else observer.onIssue?.(formatLocalizedMessage(english, message));
    }

    try {
      if (isWord && /^zh(?:-CN)?$/i.test(settings.targetLang)) {
        const key = JSON.stringify(['local', queryKey]);
        const hit = !refresh && this.memory.get(key);
        if (hit) {
          this.remember(key, hit);
          local = asCached(hit);
        } else {
          // Avoid a storage round trip when there is no imported dictionary.
          const custom = this.mayHaveCustomWords
            ? await customDictionary.lookup(candidates).catch(() => undefined)
            : undefined;
          signal.throwIfAborted();
          let entry = custom;
          if (!entry) {
            const { lookupCoreWord } = await loadCoreLexicon();
            signal.throwIfAborted();
            entry = candidates.map(lookupCoreWord).find((word) => word !== undefined);
          }
          if (entry) {
            local = {
              ...common, source: custom ? 'custom-dict' : 'offline',
              lemma: entry.word, phonetic: entry.phonetic, summaryZh: entry.zh,
              meanings: [{ partOfSpeech: entry.pos, zh: entry.zh, en: entry.en }],
            };
            this.remember(key, local);
          }
        }
        if (local) publish();
      }

      const useNetwork = settings.enableOnlineFallback;
      const wantsAi = useAi || (settings.ai.enabled && (!isWord || Boolean(contextSentence)));
      const runAi = () => tolerate(async () => {
        if (!wantsAi) return;
        if (!isAiConfigured(settings.ai)) {
          if (useAi) reportAiIssue({ key: 'translate.aiConfigHint' });
          return;
        }
        const { passageGlossary } = await import('../glossary/glossaryPrompt');
        const { hash, block, ids } = passageGlossary(request.documentId, cleanedText + '\n' + (contextSentence ?? ''));
        const key = JSON.stringify(['ai-v1', settings.targetLang, aiEndpoint(settings.ai.baseUrl),
          settings.ai.model.trim(), cleanedText, contextSentence ?? '', ...(hash ? [hash] : [])]);
        ai = await resolveTier(key, true, async () => ({
          ...common, ...await translateWithAi(settings.ai, cleanedText, contextSentence ?? '', settings.targetLang, signal,
            observer.onStreamPreview, block),
          ...(ids.length && { glossaryTerms: ids }),
          source: 'ai',
        }));
        if (ai) publish();
      }, useAi);

      const runDictionary = () => tolerate(async () => {
        if (!isWord) return;
        const word = local?.lemma ?? candidates[0];
        const key = JSON.stringify(['dictionary-v1', word]);
        dictionary = await resolveTier(key, useNetwork, async () => {
          const details = await (await loadOnlineProviders()).fetchOnlineDictionary(word, signal);
          return details && { ...common, ...details, lemma: word, summaryZh: '', source: 'online-dict' };
        });
        if (dictionary) publish();
      });

      const runMachine = () => tolerate(async () => {
        if (local || ai || signal.aborted) return;
        const key = JSON.stringify(['mymemory-v1', settings.targetLang, queryKey]);
        machine = await resolveTier(key, useNetwork, async () => {
          const summaryZh = await (await loadOnlineProviders()).fetchMachineTranslation(cleanedText, settings.targetLang, signal);
          return summaryZh ? { ...common, summaryZh, meanings: [], source: 'online-mt' } : undefined;
        });
        if (machine) publish();
      });

      await Promise.all([
        runDictionary(),
        (async () => {
          await runAi();
          await runMachine();
        })(),
      ]);
      return signal.aborted ? undefined : result;
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (this.controller === controller) this.controller = undefined;
    }
  }
}
