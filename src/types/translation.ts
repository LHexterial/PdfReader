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
  /** Phase 15 · the selection as clean copy would paste it: joined lines, rejoined words, paragraphs. */
  copyText?: string;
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
  /** Dedicated model for area recognition. Defaults to the primary model. */
  visionModel?: string;
  /** Defaults to true for settings saved before streaming was introduced. */
  streaming?: boolean;
}

export type StudyPromptPreset = 'grammar' | 'explain' | 'expressions';

export interface StudyTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  preset?: StudyPromptPreset;
  pending?: boolean;
  error?: string;
}

export interface PageParagraph {
  id: string;
  pageNumber: number;
  index: number;
  text: string;
  rect: NormalizedRect;
}

export interface ParagraphTranslation {
  outdated?: boolean;
  glossaryTerms?: string[];
  paragraphId: string;
  translatedText: string;
  source: 'ai' | 'online-mt' | 'cache';
  pending?: boolean;
  error?: string;
}

export type VisionTaskMode = 'auto' | 'formula' | 'ocr-chart';

export interface AreaVisionResult {
  id: string;
  documentId: string;
  pageNumber: number;
  rect: NormalizedRect;
  mode: VisionTaskMode;
  imageDataUrl: string;
  content: string;
  latex?: string;
  annotationId?: string;
  pending: boolean;
  error?: string;
}

export interface TranslationSettings {
  targetLang: string;
  autoPopupOnSelect: boolean;
  enableOnlineFallback: boolean;
  /** Study sheets open when the AI starts one. On when absent, as in settings saved before there were sheets. */
  openSheets?: boolean;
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
  glossaryTerms?: string[];
  glossaryHash?: string;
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
