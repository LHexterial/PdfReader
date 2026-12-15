import type { TierLevel } from '../../types';
import type { TierSource } from '../../store/wordMarkSources';
import { getLemmaCandidates } from '../text/lemmatizer';
import { normalizeVocabWord } from '../text/normalizeVocabWord';

export interface WordTiers {
  rank(lemma: string): TierLevel | undefined;
  band(lemma: string): 0 | 1 | 2 | 3 | 4;
  above(lemma: string, level: TierLevel): boolean;
  atOrBelow(lemma: string, level: TierLevel): boolean;
  lemmaFor(word: string): string;
}
export type TierMeanings = ReadonlyMap<string, string>;

let tiers: Promise<WordTiers> | undefined;
let meanings: Promise<TierMeanings> | undefined;

export function loadWordTiers(): Promise<WordTiers> {
  return tiers ??= import('../../data/wordTiers.json').then(({ default: data }): WordTiers => {
    const { dictionary, codes, palette, levels } = data;
    const words = new Map<string, number>();
    let word = '';
    for (const [token] of dictionary.matchAll(/[A-Z][a-z'-]+/g)) {
      word = word.slice(0, token.charCodeAt(0) - 65) + token.slice(1);
      words.set(word, palette[codes.charCodeAt(words.size) - 65]);
    }
    const index = (lemma: string) => {
      const bits = (words.get(lemma) ?? 0) & 31;
      return 31 - Math.clz32(bits & -bits); // -1 when only frequency is known
    };
    return {
      rank: lemma => levels[index(lemma)] as TierLevel | undefined,
      band: lemma => ((words.get(lemma) ?? 0) >> 5) as ReturnType<WordTiers['band']>,
      above: (lemma, level) => index(lemma) > levels.indexOf(level),
      atOrBelow(lemma, level) {
        const i = index(lemma);
        return i >= 0 && i <= levels.indexOf(level);
      },
      lemmaFor(word) {
        const normalized = normalizeVocabWord(word);
        return getLemmaCandidates(normalized).find(candidate => words.has(candidate)) ?? normalized;
      },
    };
  });
}

export function loadTierMeanings(): Promise<TierMeanings> {
  return meanings ??= import('../../data/tierMeanings.json').then(({ default: data }) => new Map(Object.entries(data.m)));
}

export function createTierSource(level: TierLevel, tiers: WordTiers, meanings: TierMeanings): TierSource {
  // Band 1 (top 2,000 words) counts as known in readingLevel.ts; never suggest them as above-level words
  // even when ECDICT lists an exam tag (e.g. "well" or "book") without a cet4 tag.
  return {
    level,
    lemmaFor: word => tiers.lemmaFor(word),
    above: lemma => tiers.band(lemma) !== 1 && tiers.above(lemma, level),
    meaning: lemma => meanings.get(lemma),
  };
}

export async function lookupShortMeaning(normalized: string, canonicalLemma: string) {
  const [tiers, meanings] = await Promise.all([loadWordTiers(), loadTierMeanings()]);
  return meanings.get(tiers.lemmaFor(normalized)) ?? meanings.get(canonicalLemma) ?? meanings.get(normalized);
}
