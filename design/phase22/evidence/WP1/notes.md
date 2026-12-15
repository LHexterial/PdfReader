# WP1 · Contracts and storage
Added the learning types, reader action, mark sources, hints and review options under src/types, src/store and src/components.
Implemented context, glossary and known-word merging, device-local levels and rotation, and transactional document unlinking under src/core.
The idle runtime renders two empty lazy components. No controls or page marks changed.

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| Plan §3.5 lists fewer reading-level fields and the plan uses one suggestion preference | Added tier and recognised, and separated glossTier from suggestGlosses | Brief §3.2 and rulings R13–R14 govern the frozen types. |
| Plan §3.6 changes the paragraph cache key | Added optional glossaryHash to TranslationResult, the existing cache value type | R10 keeps paragraph-v1. WP5 owns the cache logic. |
| WP1 lists a single optional-argument deck function | Also supplied a no-argument overload | VocabPanel uses openReviewDeck directly as its click handler. The overload preserves that call without changing WP7’s file. |
| The shared storage adapter accepts only annotation and outline patches | Extended the concrete readerStorage method in db.ts | The shared platform file is outside WP1 ownership. Existing adapter calls still type-check. |
| Use this worktree for the commits | Used a temporary Git index and local Git metadata with this worktree, then advanced only phase22/wp1-contracts to the same commits | The worktree metadata was mounted read-only and Git could not create index.lock. |

## Open questions
- Should WP5 retain the paragraph and sentence for MarkTerm.definedAt in memory? Asked the owner. **Resolved (WP5 + design review):** `GlossaryTerm` stays frozen with `firstPage`/`firstTop` only; `useGlossary` keeps `definedAt` in memory and `restoreDefinitionPositions` merges restored positions lazily by term id.
- Can the worktree index be made writable? Asked the owner. **Resolved:** branch merged cleanly into `phase22-learn` (`55c9c8f`); during Phase 22 design review, `readerStorage.removeDocument` was also extended to unlink legacy v0.12 entries (`contexts === undefined`) and notify in-memory `useVocabStore`, and `saveDocument` preserves existing `glossary`/`level` when omitted.

## Contracts
The following declarations use the source signatures. The type barrel re-exports vocab, glossary, text, pdf, translation and backup.

**src/types/vocab.ts**
```ts
export type TierLevel = 'cet4' | 'cet6' | 'ielts' | 'toefl' | 'gre';
export interface VocabularyPreferences {
  clozeTyping: boolean;          // default false
  suggestGlosses: boolean;       // default false
  glossTier?: TierLevel;         // the reader's level; undefined = never chosen (treated as 'cet4' for levels)
  matureAsKnown: boolean;        // default true; FSRS stability ≥ 90 days counts as known
  showReadingLevel: boolean;     // default true
  comfortableFrom: number;       // default 95, range 90–99
  easyFrom: number;              // default 98, range 95–100, always > comfortableFrom
  describeGlosses: boolean;      // default false; aria-description on text-layer words
}
export interface ReadingLevel {
  coverage: number;              // 0–1
  band: 'easy' | 'comfortable' | 'demanding';
  computedAt: number;
  knownVersion: number;          // size of the effective known set when computed (R13)
  tier: TierLevel;               // the tier used (R13)
  sampled: boolean;
  /** Up to 20 lemmas, most frequent in the document first. Empty when fewer than 300 words were recognised. */
  hardWords: string[];
  recognised: number;            // counted tokens; < 300 → no marker, dotted rule
}

export interface VocabContext {
  id: string;
  sentence: string;            // cleaned, at most 400 characters (cut at word boundaries with "…")
  /** Where the word sits inside sentence, for the cloze. */
  wordStart: number; wordLength: number;
  documentId?: string;         // absent once the document is deleted (D6)
  documentName: string;
  pageNumber: number;
  rects?: NormalizedRect[];
  addedAt: number;
  source: 'saved' | 'seen' | 'lookup' | 'manual';
  /** The reader chose this context as the main one. */
  primary?: boolean;
}

export interface KnownWordRecord { lemma: string; source: 'reader' | 'import'; at: number; removedAt?: number }
```

VocabEntry gains the following field.

```ts
contexts?: VocabContext[];
```

**src/types/glossary.ts**

```ts
export interface GlossaryTerm {
  id: string;                  // stable: hash of normalized term
  term: string;                // "LLM", "attention"
  expansion?: string;          // "Large Language Model"
  translation?: string;        // reader's preferred translation
  firstPage?: number; firstTop?: number;
  source: 'detected' | 'reader';
}
export interface DocumentGlossary {
  algorithm: number;           // TERMS_ALGORITHM; a different value means detect again
  items: GlossaryTerm[];
  edits?: { changed?: Record<string, Partial<GlossaryTerm>>; changedAt?: Record<string, number>; removed?: string[] };
}
```

**src/types/text.ts**

```ts
import type { NormalizedRect } from './translation';

export interface PageTextModel {
  pageNumber: number;
  /** Same order and rects as extractPageLayout's paragraphs. */
  paragraphs: TextParagraph[];
}
export interface TextParagraph {
  index: number;
  text: string;              // cleaned prose text (cleanPdfText), the same string the lamp and bilingual view use
  rect: NormalizedRect;
  sentences: TextSpan[];     // offsets into text
  tokens: TextToken[];       // word-like tokens only
}
export interface TextSpan { start: number; end: number }
export interface TextToken extends TextSpan {
  surface: string;           // as printed, NFKC
  normalized: string;        // normalizeVocabWord(surface)
  lemmas: string[];          // getLemmaCandidates(normalized), most likely first
  sentence: number;          // index into sentences
}

export interface PageTextSource {
  numPages: number;
  load(pageNumber: number, signal: AbortSignal): Promise<PageTextModel>;
}
```

**Additive fields** in src/types/pdf.ts, backup.ts and translation.ts

```ts
// PdfDocumentMeta
glossary?: DocumentGlossary;
level?: ReadingLevel;

// ReaderPreferences
vocabulary?: VocabularyPreferences;
glossary?: GlossaryTerm[];

// WorkspaceBackupV1.data
knownWords?: KnownWordRecord[];

// TranslationResult (also the translationCache value)
glossaryTerms?: string[];
glossaryHash?: string;

// ParagraphTranslation
outdated?: boolean;
glossaryTerms?: string[];
```

**src/core/vocab/vocabularyPreferences.ts**

```ts
export const DEFAULT_VOCABULARY: VocabularyPreferences = {
  clozeTyping: false, suggestGlosses: false, matureAsKnown: true, showReadingLevel: true,
  comfortableFrom: 95, easyFrom: 98, describeGlosses: false,
};

export function resolveVocabulary(prefs?: Partial<VocabularyPreferences>): VocabularyPreferences;
```

**src/core/vocab/contextsRead.ts**

```ts
export function entryContexts(entry: VocabEntry): VocabContext[];
export function primaryContext(contexts: readonly VocabContext[]): VocabContext | undefined;
export function withContexts(entry: VocabEntry, contexts: VocabContext[]): VocabEntry;
```

**src/core/vocab/mergePhase22.ts**

```ts
export function contextKey(sentence: string): string;
export function mergeContexts(a: readonly VocabContext[], b: readonly VocabContext[]): VocabContext[];
export function mergeEntryContexts(winner: VocabEntry, a: VocabEntry, b: VocabEntry): VocabEntry;
export function mergeKnownWords(a: readonly KnownWordRecord[], b: readonly KnownWordRecord[]): KnownWordRecord[];
export function mergeGlossary(
  a: DocumentGlossary | undefined, b: DocumentGlossary | undefined, aOpenedAt: number, bOpenedAt: number,
): DocumentGlossary | undefined;
```

**src/store/wordMarkSources.ts**

```ts
export interface TierSource {
  level: TierLevel;                              // the reader's glossTier
  above(lemma: string): boolean;                 // lemma has a tier tag and its easiest tag is above `level`
  meaning(lemma: string): string | undefined;    // short meaning (≤ 10 characters)
}
export interface MarkTerm { id: string; term: string; tokens: string[]; caseSensitive: boolean; definedAt?: { page: number; paragraph: number; sentence: number } }
export interface SavedGlossSeen { normalized: string; documentId: string; pageNumber: number; sentence: string; wordStart: number; wordLength: number; rects: NormalizedRect[] }
export interface KnownAnnouncement { lemma: string; documentId?: string; pageNumber?: number; rects?: NormalizedRect[] }
export interface TermPeekHandler { open(termId: string, documentId: string, anchor: DOMRect, trigger: 'pointer' | 'focus'): void; close(): void }

interface WordMarkInputs {
  known: ReadonlySet<string>;
  tier: TierSource | undefined;
  terms: readonly MarkTerm[];
  version: number;
}

export function setKnownSource(known: ReadonlySet<string>): void;
export function setTierSource(source: TierSource | undefined): void;
export function setDocumentTerms(documentId: string, terms: readonly MarkTerm[]): void;
export function getWordMarkInputs(documentId: string): WordMarkInputs;
export function subscribeWordMarkInputs(listener: () => void): () => void;
export function announceKnown(event: KnownAnnouncement): void;
export function subscribeKnownAnnouncements(listener: (event: KnownAnnouncement) => void): () => void;
export function emitSavedGlossSeen(event: SavedGlossSeen): void;
export function subscribeSavedGlossSeen(listener: (event: SavedGlossSeen) => void): () => void;
export function registerTermPeekHandler(handler?: TermPeekHandler): void;
export function getTermPeekHandler(): TermPeekHandler | undefined;
```

**Reader actions and settings** in src/store/useReaderStore.tsx and src/core/storage/db.ts

```ts
patchDocumentMeta(documentId: string, patch: { glossary?: DocumentGlossary; level?: ReadingLevel | null }): void;

knownWordsStorage.get(): Promise<Record<string, KnownWordRecord>>;
knownWordsStorage.put(map: Record<string, KnownWordRecord>): Promise<void>;
clozeRotationStorage.get(): Promise<Record<string, string>>;
clozeRotationStorage.put(map: Record<string, string>): Promise<void>;
```

Pass `level: null` to remove a level. Omitted fields survive. Known-word map keys are lemmas. Rotation maps vocabulary IDs to context IDs. The snapshot array and mergeKnownWords use records. For removals WP5 should record edits.changedAt[id] on the same clock as edits. A strictly later timestamp on the unremoved side restores the term. Ties retain removal.

**src/components/vocab/reviewDeckState.ts and src/store/onceHints.ts**

```ts
type ReviewDeckOptions = { mode: 'review' } | { mode: 'preview'; documentId: string; lemmas: string[] };
export function openReviewDeck(): void;
export function openReviewDeck(options?: ReviewDeckOptions): void;
export function getReviewDeckOptions(): ReviewDeckOptions;
export function useOnceHint(id: 'cloze' | 'term-peek'): { show: boolean; spend(): void };
export function resetOnceHints(): void;
```

First steps replay clears lexipdf:hint:cloze and lexipdf:hint:term-peek. The runtime modules each use a default export with no props.

## Sizes
WP0’s baseline at 5bbb8234 matches this worktree’s clean build. Entry JS grew from 248,138 B to 249,140 B (+1,002 B). Entry CSS stayed at 125,026 B (+0 B).

CORE_ASSETS unchanged? No. The bundler split two synchronous helpers from shared code. No lazy runtime, merge chunk or learning data is in dist/index.html or in the generated service worker’s CORE_ASSETS.

| New chunk | Raw B | Gzip B | In CORE_ASSETS |
| --- | ---: | ---: | --- |
| GlossaryRuntime | 46 | 66 | No |
| LearningRuntime | 449 | 271 | No |
| VocabularyRuntime | 46 | 66 | No |
| contextsRead | 589 | 344 | Yes |
| mergePhase22 | 2,201 | 1,039 | No |
| syncMerge | 3,388 | 1,395 | No |
| tombstones | 587 | 347 | Yes |

## Performance
Not applicable. WP1 schedules no page work. The app test checks that neither runtime loads before the idle callback.

## Layout shift
| Interaction | CLS total |
| --- | --- |
| None | Not applicable |

## Tests
Type checking and production build passed. Both WP1 files passed three consecutive focused runs (18 tests). All three full runs passed, each with 1,496 tests across 111 files. No older tests edited. The seeded test uses 200 pairs per merge. IndexedDB tests use fake-indexeddb and inspect the transaction store list for D6.

Contrast passed for 47 Phase 22, 221 Phase 16 and 45 Phase 17 pairs. The spacing audit reported 38 optical values and zero unmarked declarations. New files passed the source guards. There are no new hit targets.

**tests/phase22Contracts.test.ts**

- defaults to quiet glosses and clamps thresholds, flags and tier
- keeps stable per-document snapshots and publishes each input revision synchronously
- isolates event listeners, unsubscribes and replaces the peek handler
- opens preview and returns to ordinary review on a no-argument open
- spends hints independently and resets mounted hints on First steps replay
- treats unavailable hint storage as spent on read and write
- loads both background runtimes only after the shell idle callback

**tests/phase22Storage.test.ts**

- reads legacy sentences without mutation and mirrors the selected primary
- orders protected contexts and deduplicates by sentence before cutting to five
- commutes for both merges across 200 seeded pairs with ties and collisions
- merges detections by algorithm then open time and resolves reader edits and removals per id
- sanitises both settings maps on read and write and honours newer known-word removals
- unlinks only matching contexts in the document deletion transaction
- patches the open document, recents and queued storage and removes level on null
- imports v0.11 and v0.12 records and preserves the primary for a v0.12 reader
- strips every level and local rotation from backup and sync while preserving local levels on sync
- round-trips two v0.13 profiles through backup, restore and sync
- bounds imported text and preferences and discards malformed fields

## Temporary edits for evidence
No application edits for evidence. The shared dependency symlink pointed to a read-only Vite cache. Used a writable copy of the same dependencies for builds and tests, then restored the symlink. No dependency files or temporary Git metadata committed.

## Evidence index
None. WP1 requires no screenshots.
