import type { PageTextModel, PageTextSource, ReadingLevel, TierLevel } from '../../types';
import { readerIdle } from '../pdf/paragraphCache';
import type { WordTiers } from './wordTiers';

export const STOP_WORDS: ReadonlySet<string> = new Set(`
a an the this that these those each either neither some any all both every no other another such
i me my mine myself we us our ours ourselves you your yours yourself yourselves
he him his himself she her hers herself it its itself they them their theirs themselves
who whom whose which what when where why how there here
be am is are was were been being have has had having do does did doing
can could may might must shall should will would ought not
and or but nor yet so because if then else than as though although unless while whereas
of in on to at by for from with about into through during before after above below
between among under over out up down off against across along around without within until since
also just very too only even more most less much many few
don't doesn't didn't isn't aren't wasn't weren't can't won't wouldn't shouldn't couldn't
`.trim().split(/\s+/));

interface Settings {
  tier?: TierLevel;
  comfortableFrom: number;
  easyFrom: number;
}
export interface ReadingOptions extends Settings {
  known: ReadonlySet<string>;
  tiers: WordTiers;
}

const thresholds = new WeakMap<ReadingLevel, Pick<Settings, 'comfortableFrom' | 'easyFrom'>>();
const difficulty = { cet4: 0, cet6: 1, ielts: 2, toefl: 3, gre: 4 };

export function wordsToKnowFirst(counts: ReadonlyMap<string, number>, options: ReadingOptions): string[] {
  const { tiers, tier = 'cet4', known } = options;
  return [...counts.keys()]
    .filter(word => !known.has(word) && tiers.band(word) !== 1 && tiers.above(word, tier))
    .sort((a, b) => counts.get(b)! - counts.get(a)!
      || difficulty[tiers.rank(b)!] - difficulty[tiers.rank(a)!]
      || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, 20);
}

export async function computeReadingLevel(
  pages: AsyncIterable<PageTextModel> | PageTextModel[], options: ReadingOptions, signal: AbortSignal,
): Promise<ReadingLevel> {
  const { tiers, known, tier = 'cet4', comfortableFrom, easyFrom } = options;
  let recognised = 0, covered = 0;
  const counts = new Map<string, number>();
  const resolved = new Map<string, string>();
  signal.throwIfAborted();
  for await (const page of pages) {
    signal.throwIfAborted();
    for (const { tokens } of page.paragraphs) {
      for (const { normalized } of tokens) {
        if (STOP_WORDS.has(normalized) || !/^\p{Script=Latin}+(?:['-]\p{Script=Latin}+)*$/u.test(normalized)) continue;
        let lemma = resolved.get(normalized);
        if (!lemma) {
          lemma = tiers.lemmaFor(normalized);
          resolved.set(normalized, lemma);
        }
        if (STOP_WORDS.has(lemma)) continue;
        recognised++;
        if (known.has(lemma) || tiers.atOrBelow(lemma, tier) || tiers.band(lemma) === 1) covered++;
        else if (tiers.above(lemma, tier)) counts.set(lemma, (counts.get(lemma) ?? 0) + 1);
      }
    }
  }
  signal.throwIfAborted();
  const coverage = recognised ? covered / recognised : 0;
  const level: ReadingLevel = {
    coverage, recognised, tier, knownVersion: known.size, computedAt: Date.now(), sampled: false,
    band: coverage >= easyFrom / 100 ? 'easy' : coverage >= comfortableFrom / 100 ? 'comfortable' : 'demanding',
    hardWords: recognised < 300 ? [] : wordsToKnowFirst(counts, options),
  };
  thresholds.set(level, { comfortableFrom, easyFrom });
  return level;
}

export function samplePages(numPages: number): { pages: number[]; sampled: boolean } {
  const sampled = numPages > 300;
  const pages = Array.from({ length: sampled ? 60 : numPages },
    (_, i) => 1 + (sampled ? Math.round(i * (numPages - 1) / 59) : i));
  return { pages, sampled };
}

export async function scanReadingLevel(source: PageTextSource, options: ReadingOptions, signal: AbortSignal): Promise<ReadingLevel> {
  const { pages, sampled } = samplePages(source.numPages);
  async function* models() {
    for (const number of pages) {
      await readerIdle(signal);
      signal.throwIfAborted();
      const model = await source.load(number, signal);
      await readerIdle(signal);
      signal.throwIfAborted();
      yield model;
    }
  }
  const level = await computeReadingLevel(models(), options, signal);
  level.sampled = sampled;
  return level;
}

export function isStale(level: ReadingLevel, current: Settings & { knownVersion: number }): boolean {
  const original = thresholds.get(level);
  return !original || level.tier !== (current.tier ?? 'cet4')
    || original.comfortableFrom !== current.comfortableFrom || original.easyFrom !== current.easyFrom
    || Math.abs(current.knownVersion - level.knownVersion) * 100 > 2 * level.knownVersion;
}
