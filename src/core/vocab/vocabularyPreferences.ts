import type { GlossaryTerm, VocabularyPreferences } from '../../types';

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

export function sanitizeTermFields(raw: Partial<GlossaryTerm>): Partial<GlossaryTerm> {
  const fields: Partial<GlossaryTerm> = {};
  if (typeof raw.term === 'string' && raw.term.trim()) fields.term = raw.term.trim().slice(0, 80);
  if (typeof raw.expansion === 'string') fields.expansion = raw.expansion.slice(0, 160);
  if (typeof raw.translation === 'string') fields.translation = raw.translation.slice(0, 80);
  if (Number.isInteger(raw.firstPage) && raw.firstPage! > 0) fields.firstPage = raw.firstPage;
  if (typeof raw.firstTop === 'number' && raw.firstTop >= 0 && raw.firstTop <= 1) fields.firstTop = raw.firstTop;
  return fields;
}

export function sanitizeTerms(raw: unknown): GlossaryTerm[] {
  if (!Array.isArray(raw)) return [];
  const terms: GlossaryTerm[] = [];
  for (const item of raw) {
    if (!item || typeof item.id !== 'string' || !item.id || !['reader', 'detected'].includes(item.source)) continue;
    const fields = sanitizeTermFields(item);
    if (fields.term) terms.push({ ...fields, id: item.id, term: fields.term, source: item.source });
  }
  return terms;
}

export function learningPreferences(raw: { vocabulary?: unknown; glossary?: unknown }) {
  return {
    ...(raw.vocabulary && typeof raw.vocabulary === 'object' && !Array.isArray(raw.vocabulary)
      ? { vocabulary: resolveVocabulary(raw.vocabulary) } : {}),
    ...(Array.isArray(raw.glossary) ? { glossary: sanitizeTerms(raw.glossary).slice(0, 200) } : {}),
  };
}
