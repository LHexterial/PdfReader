import type { AiProviderConfig, TranslationSettings } from '../../types';

export const targetLanguages = {
  'zh-CN': 'Chinese (Simplified)',
  'zh-TW': 'Chinese (Traditional)',
  ja: 'Japanese',
  ko: 'Korean',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
} as const;

export const providerPresets = {
  OpenAI: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  DeepSeek: { baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash' },
  OpenRouter: { baseUrl: 'https://openrouter.ai/api/v1', model: '' },
  Ollama: { baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' },
} satisfies Record<string, Partial<AiProviderConfig>>;

export const defaultTranslationSettings: TranslationSettings = {
  targetLang: 'zh-CN',
  autoPopupOnSelect: true,
  enableOnlineFallback: true,
  ai: { enabled: false, baseUrl: '', apiKey: '', model: '', visionModel: '', streaming: true },
};

export function targetLanguageName(code: string) {
  return targetLanguages[code as keyof typeof targetLanguages] ?? code;
}
