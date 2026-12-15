# WP4 · Tiers, known words and reading level (engines)

Generated two independent offline packs from the owner’s ECDICT CSV and added MIT attribution in NOTICE.
Added cached tier lookups, known-word parsing, persistence and history, and idle reading-level scans.
WP6 and WP8 can consume the modules below. This work order adds no UI or runtime mount.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| WP4 shows groups by mask | Used the approved compact v1 format documented in the generator | Front-coding separately within groups took 63,369 B gzip. Global sorting and a separate mask palette retain every eligible lemma. |
| Plan W3 uses one suggestion preference | Used tier independently, default CET-4 | R14 keeps levels stable when suggestions are off. |
| Brief §8 calls for commits | Left the worktree uncommitted | Owner instruction for this sandbox. |

## Open questions

None outstanding. The owner approved the compact format, WeakMap threshold tracking and desk undo. The CSV has no local licence file to compare against NOTICE. No external material was downloaded.

## Contracts

Consumed WP1’s TierLevel, KnownWordRecord, VocabEntry, ReadingLevel, PageTextModel, PageTextSource, knownWordsStorage.get/put, TierSource and setKnownSource unchanged. The store uses createExternalState.enqueue and HistoryActions. The scanner uses readerIdle with an AbortSignal.

WP8 should mount useKnownWords(), call attachKnownHistory(history) in an effect returning its cleanup, and call setKnownVocabulary(entries, matureAsKnown) when either input changes. Wait for ready before export or scanning. Use loadKnownWords(true) to refresh after an external restore or sync. Actions await the initial load themselves. markKnown defaults to reader. Pass a normalized lemma from tiers.lemmaFor, and announceKnown after marking on the page. Active documents use captureRecord. Desk actions use showToast with a direct undo callback.

Import counts valid rows as recognised and deduplicates lemmas before storage. importLemmas counts new explicit records including reactivated tombstones. Clear and export operate on explicit records. Mature cards independently contribute to known even after clearing or unmarking, per the WP4 union rule. No action changes review state.

WP8 publishes createTierSource via setTierSource only when suggestions are enabled. WP6 can call meanings.get(lemma) for the final local fallback. Loading tiers alone never requests meanings. Use glossTier as tier for scans, irrespective of suggestGlosses. WP8 owns the initial delay and cancellation. A copied or deserialised level has no WeakMap entry and is stale. A computed level retains its original thresholds and effective known size.

**src/core/vocab/wordTiers.ts**

```ts
import type { TierLevel } from '../../types';
import type { TierSource } from '../../store/wordMarkSources';
export interface WordTiers {
    rank(lemma: string): TierLevel | undefined;
    band(lemma: string): 0 | 1 | 2 | 3 | 4;
    above(lemma: string, level: TierLevel): boolean;
    atOrBelow(lemma: string, level: TierLevel): boolean;
    lemmaFor(word: string): string;
}
export type TierMeanings = ReadonlyMap<string, string>;
export declare function loadWordTiers(): Promise<WordTiers>;
export declare function loadTierMeanings(): Promise<TierMeanings>;
export declare function createTierSource(level: TierLevel, tiers: WordTiers, meanings: TierMeanings): TierSource;
export declare function lookupShortMeaning(normalized: string, canonicalLemma: string): Promise<string | undefined>;
```

> Post-WP4 review updates: `68089ed` excluded band-1 (top-2,000) words from `createTierSource.above`; Phase 22 design review added optional `lemmaFor` to `TierSource`/`createTierSource` (stopping common words like `interest`/`finally`/`mother` from falling through to rarer suffix stems) and exported `lookupShortMeaning` for lazy on-demand fallback.

**src/core/vocab/knownWords.ts**

```ts
import type { KnownWordRecord, VocabEntry } from '../../types';
import type { WordTiers } from './wordTiers';
export declare function effectiveKnown(records: readonly KnownWordRecord[], entries: readonly VocabEntry[], matureAsKnown: boolean): Set<string>;
export declare function validLemma(word: string): boolean;
export declare function parseKnownList(text: string, tiers?: Pick<WordTiers, 'lemmaFor'>): {
    lemmas: string[];
    recognised: number;
    skipped: number;
};
export declare function formatKnownList(records: readonly KnownWordRecord[]): string;
```

**src/store/useKnownWords.tsx**

```ts
import type { KnownWordRecord, VocabEntry } from '../types';
import type { HistoryActions } from './useHistoryStore';
type Records = Record<string, KnownWordRecord>;
type Source = KnownWordRecord['source'];
export interface KnownState {
    ready: boolean;
    records: Readonly<Records>;
    known: ReadonlySet<string>;
}
export declare function attachKnownHistory(actions: HistoryActions): () => void;
export declare function setKnownVocabulary(vocabulary: readonly VocabEntry[], matureAsKnown: boolean): void;
export declare function loadKnownWords(reload?: boolean): Promise<void>;
export declare function useKnownWords(): KnownState;
export declare function knownVersion(): number;
export declare function exportText(): string;
export declare function markKnown(lemma: string, source?: Source): Promise<void>;
export declare function markUnknown(lemma: string): Promise<void>;
export declare function clearAll(): Promise<void>;
export declare function importLemmas(lemmas: readonly string[]): Promise<number>;
```

**src/core/vocab/readingLevel.ts**

```ts
import type { PageTextModel, PageTextSource, ReadingLevel, TierLevel } from '../../types';
import type { WordTiers } from './wordTiers';
export declare const STOP_WORDS: ReadonlySet<string>;
interface Settings {
    tier?: TierLevel;
    comfortableFrom: number;
    easyFrom: number;
}
export interface ReadingOptions extends Settings {
    known: ReadonlySet<string>;
    tiers: WordTiers;
}
export declare function wordsToKnowFirst(counts: ReadonlyMap<string, number>, options: ReadingOptions): string[];
export declare function computeReadingLevel(pages: AsyncIterable<PageTextModel> | PageTextModel[], options: ReadingOptions, signal: AbortSignal): Promise<ReadingLevel>;
export declare function samplePages(numPages: number): {
    pages: number[];
    sampled: boolean;
};
export declare function scanReadingLevel(source: PageTextSource, options: ReadingOptions, signal: AbortSignal): Promise<ReadingLevel>;
export declare function isStale(level: ReadingLevel, current: Settings & {
    knownVersion: number;
}): boolean;
```

## Sizes

Clean HEAD 8699c1f and WP4 produced the same index-Dq23o3n1.js and index-Bncn6mNd.css. CORE_ASSETS unchanged, yes. The entire dist/sw.js SHA-256 was identical. Neither pack name appears in dist/index.html, the entry JS or dist/sw.js. The normal build emits no WP4 chunks until WP8 imports the engines. Measured the dynamic imports separately with an in-memory Vite production build using configFile false, write false, rolldownOptions.input set to src/core/vocab/wordTiers.ts and preserveEntrySignatures strict.

| Asset | Before B | After B | Gzip B | Growth B |
| --- | ---: | ---: | ---: | ---: |
| Entry JS | 215617 | 215617 | — | 0 |
| Entry CSS | 128419 | 128419 | — | 0 |
| wordTiers.json | — | 99166 | 56291 | — |
| tierMeanings.json | — | 211571 | 90403 | — |
| wordTiers-B3IlwmPy.js | — | 99204 | 56314 | — |
| tierMeanings-ePmPmG-U.js | — | 211609 | 90462 | — |

Ran the following command twice on the final generator. Both runs produced the following table and matched the same SHA-256 digests.

```text
node scripts/build-word-tiers.mjs /home/LXshow/data/ecdict/ecdict.csv
lemmas 18994 meanings 9338
cet4 3745
cet6 5267
ielts 4548
toefl 6653
gre 7241
band 0 3122
band 1 1713
band 2 2436
band 3 3927
band 4 7796
wordTiers.json 99166 B raw 56291 B gzip
tierMeanings.json 211571 B raw 90403 B gzip
287f42d6e1658e8548ee6a295237285af9b9130032093e959ad9ac36d97651fb  src/data/tierMeanings.json
c622659529d6472bfb225d9bbf9baff851f62973a528ee947a466dd80bdb9a82  src/data/wordTiers.json
```

The generator compares the decoded stream against all input masks before writing. A separate Python csv.DictReader pass over the local CSV independently matched all 18,994 decoded lemma and mask pairs. The fixture test also re-encodes the complete dictionary and codes.

### Twenty manual checks

Read word, tag, frq, translation and exchange directly from the owner’s CSV. First sense shows the trimmed source meaning even where WP4 excludes it from the pack. A dash means absent. The self-reference 0:read survives. The plan example stochastic has no tier tag and frq 30519, so it does not qualify.

| Lemma | CSV tag | frq | Band | First sense | Packed meaning |
| --- | --- | ---: | ---: | --- | --- |
| ability | zk gk cet4 ky toefl ielts | 783 | 1 | 能力 | — |
| abandon | gk cet4 cet6 ky toefl gre | 2182 | 2 | 放弃 | — |
| abstract | gk cet4 cet6 ky toefl ielts gre | 4007 | 2 | 抽象的 | — |
| abundant | gk cet4 ky toefl gre | 6223 | 3 | 丰富的 | — |
| abolish | gk cet6 ky toefl ielts gre | 7490 | 3 | 废止 | 废止 |
| ambiguous | gk cet6 ky toefl ielts gre | 7071 | 3 | 不明确的 | 不明确的 |
| fossil | cet6 ky toefl ielts | 5043 | 3 | 化石 | 化石 |
| hypothesis | cet6 ky toefl ielts gre | 3377 | 2 | 假设 | 假设 |
| robust | cet6 ky toefl ielts gre | 6419 | 3 | 健康的 | 健康的 |
| book | zk gk ielts | 241 | 1 | 书 | 书 |
| acclaim | ky toefl ielts gre | 12422 | 4 | 喝彩 | 喝彩 |
| obsolete | ky toefl ielts gre | 8876 | 3 | 荒废的 | 荒废的 |
| water | zk gk ielts | 226 | 1 | 水 | 水 |
| adroit | toefl gre | 26237 | 0 | 灵巧的 | 灵巧的 |
| acoustic | gre | 10194 | 4 | 听觉的 | 听觉的 |
| provenance | gre | 16671 | 4 | 起源 | 起源 |
| spurious | gre | 18432 | 4 | 假造的 | 假造的 |
| ubiquitous | gre | 8148 | 3 | 无所不在的 | 无所不在的 |
| read | zk gk | 337 | 1 | 读 | — |
| heuristic | — | 19996 | 4 | 启发式的 | — |

## Performance

No UI measurements apply. Fixture tests verify page selection, idle yields and cancellation. Scans wait for readerIdle before each load and again before counting in case scrolling or zooming began during extraction.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| None | Not applicable |

## Tests

**tests/phase22Tiers.test.ts**

- checks decimal gzip budgets and round trips every packed word and code
- matches twenty manually checked ECDICT masks, bands and first senses
- caches independent packs and resolves the easiest tier and inflections
- streams escaped quotes, multiline records, exact frequency cutoffs and exchange exclusions

**tests/phase22KnownWords.test.ts**

- reads TXT and multiline CSV, deduplicating recognised rows after lemmatisation
- unions mature cards at 90 days and exports only active records
- queues imports and writes sync tombstones, undo and redo in document history
- offers desk undo for marks and clear without a document
- publishes only successful writes and recovers the queue

**tests/phase22ReadingLevel.test.ts**

- counts Latin occurrences including unlisted words and excludes stop words and numbers
- includes exact band boundaries and suppresses hard words below 300
- orders by count, then hardest rank, then spelling and limits to twenty
- tracks thresholds by identity and uses strictly more than two percent
- scans all pages through 300 then sixty evenly spaced pages including endpoints
- stops after cancellation during load

No older tests edited. npx tsc --noEmit and npm run build passed. The four focused files including phase22Guards passed with 89 passing and 16 skips for absent later-wave files. Three consecutive VITEST_MAX_WORKERS=8 npx vitest run invocations passed, each with 124 files, 1,642 passing tests and the same 16 skips. Durations were 18.12, 18.07 and 18.28 seconds.

An earlier run failed because the sandbox denied spawnSync from the generator test. The final test calls the generator in process. That earlier run also saw an intermittent aria-disabled assertion in phase19SettingsAndThemes. It passed unchanged on focused rerun and all three subsequent runs. A separate optional declaration-only export to /tmp reported TS4058 in SplitWorkspace for PdfViewerProps. All four WP4 declarations were emitted and are reproduced above.

Phase 22 contrast passed 47 pairs, Phase 16 passed 221 and Phase 17 passed 45. The Phase 19 spacing audit reported 38 optical values and zero unmarked declarations.

## Temporary edits for evidence

None. The isolated Vite build stayed in memory. The generator test creates and removes its synthetic fixture in a temporary directory. No CSV or temporary output was added to the repository.

## Evidence index

None. WP4 has no visual surface or screenshot requirement.
