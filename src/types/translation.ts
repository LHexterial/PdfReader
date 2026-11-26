export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AnchorRect {
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface SelectionPayload {
  text: string;
  cleanedText: string;
  isSingleWord: boolean;
  pageNumber: number;
  contextSentence: string;
  anchorRect: AnchorRect;
  normalizedRects: NormalizedRect[];
}

export interface AiProviderConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface TranslationSettings {
  targetLang: string;
  autoPopupOnSelect: boolean;
  enableOnlineFallback: boolean;
  ai: AiProviderConfig;
}

export type TranslationSource = 'cache' | 'custom-dict' | 'offline' | 'online-dict' | 'online-mt' | 'ai';

export interface TranslationMeaning {
  partOfSpeech?: string;
  zh?: string;
  en?: string;
  examples?: string[];
}

export interface TranslationResult {
  query: string;
  cleanedText: string;
  lemma?: string;
  phonetic?: string;
  audioUrl?: string;
  summaryZh: string;
  contextualNote?: string;
  sentenceTranslation?: string;
  meanings: TranslationMeaning[];
  synonyms?: string[];
  source: TranslationSource;
  cachedSource?: Exclude<TranslationSource, 'cache'>;
  isWord: boolean;
  contextSentence?: string;
  timestamp: number;
}

export interface DictEntry {
  word: string;
  phonetic?: string;
  pos?: string;
  zh: string;
  en?: string;
}
