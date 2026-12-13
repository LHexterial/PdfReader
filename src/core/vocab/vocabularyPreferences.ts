import type { VocabularyPreferences } from '../../types';

export const DEFAULT_VOCABULARY: VocabularyPreferences = {
  clozeTyping: false, suggestGlosses: false, matureAsKnown: true, showReadingLevel: true,
  comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
};

export function resolveVocabulary(prefs?: Partial<VocabularyPreferences>): VocabularyPreferences {
  const result = { ...DEFAULT_VOCABULARY };
  for (const key of ['clozeTyping', 'suggestGlosses', 'matureAsKnown', 'showReadingLevel', 'describeGlosses'] as const) {
    if (typeof prefs?.[key] === 'boolean') result[key] = prefs[key];
  }
  const tier = prefs?.glossTier;
  if (tier && ['cet4', 'cet6', 'ielts', 'toefl', 'gre'].includes(tier)) result.glossTier = tier;
  const { comfortableFrom, easyFrom } = prefs ?? {};
  result.comfortableFrom = Math.min(99, Math.max(90, Number.isFinite(comfortableFrom) ? comfortableFrom! : 95));
  result.easyFrom = Math.min(100, Math.max(95, result.comfortableFrom + 1, Number.isFinite(easyFrom) ? easyFrom! : 98));
  return result;
}
