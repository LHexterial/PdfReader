# Phase 22 implementation brief: learn what you read (v0.13.0)

**Status:** ready for delegation, 2026-12-12. Nothing is built yet.
**Target release:** v0.13.0
**Author role:** design and technical lead. Agents implement the work. The lead then reviews the result against this brief.
**Companion files:**
- [`work-orders.md`](work-orders.md): one self-contained work order (WP) per agent.
- [`delegation.md`](delegation.md): the order to hand them out in, branches, and the prompt for each agent.
- [`copy/strings.md`](copy/strings.md): every new en / zh-CN string, already written. Agents don't write copy.
- [`README.md`](README.md) and [`manifest.json`](manifest.json): the design kit (icons, art, tokens, component CSS, motion).
- [`plans/22-phase22-learn-what-you-read.md`](../../plans/22-phase22-learn-what-you-read.md): the feature plan. This brief turns it into work packages.

> **Agents: read in this order.**
> 1. This brief, all of it. §2 settles where the plan and the kit disagree. §4 has the rules every work order must follow.
> 2. Your work order in [`work-orders.md`](work-orders.md), plus the work orders you depend on.
> 3. The plan sections your work order cites. Read the plan for **what** a feature does. Where the plan and this brief disagree, **this brief wins** (§2).
> 4. Kit [`README.md`](README.md) §2–§5 and the `components/*.next.css` file for your surface. Open the review board (§9) and keep it beside the app.
> 5. [Style guide](../STYLE_GUIDE.md) §0 (quick rules), §4.5 (stable layout), §6.3 (stacking), §7 (icons), §9 (illustration), §10.4 (popovers), §12 (motion), §13 (copy), §14 (accessibility), §17 (definition of done).
>
> When this brief and the code disagree, the code wins for **token values and existing APIs**, and this brief wins for **placement, behaviour and copy**. Report every disagreement in your evidence notes (§7). Don't guess.

---

## 1. Purpose and scope

Phase 22 closes the *read → save → remember* loop. Three features share one new foundation:

| Feature | In one sentence | Plan |
| --- | --- | --- |
| **Foundation: page text model and word marks** | The app learns which words sit where on a page, with positions, in idle time, and draws every word mark from that one map | §3.2–§3.4, W0 |
| **F1 Living contexts and cloze review** | A saved word gathers up to five sentences you met it in, and reviews show it as a gap in one of them | W1, W2 |
| **F2 Known words and level-aware glosses** | Words you know step aside, harder words get a quiet suggested gloss, and each document gets a reading level | W3 |
| **F3 Document glossary** | Acronyms and terms a document defines are collected, explained where you meet them, and used by AI translation | W4 |
| Entry points | Preview mode, palette commands, first-use hints, shortcuts | W5 |

**Direction** (plan §1). *A word you're learning follows you from page to page. A word you know gets out of the way. A term the document defines is explained where you meet it.* Every new mark on the page is **quiet by default**: it appears only while inline glosses are on (**G**) and, for suggestions, only when the reader chooses a level. Detection proposes and the reader decides. One word map feeds every mark.

**Owner decisions that bind this phase** (don't reopen them):
- No sound, ambience or speech features of any kind. The existing single-word pronunciation in the review deck and Lookup stays as it is and isn't extended.
- Android is on hold. Nothing touches `android-port/`. Design for desktop (keyboard, pointer, wide and split windows) and keep the mobile web layout from regressing (≤ 760px gets the simple fallbacks each work order names).
- No built-in sample document. Onboarding stays the short First steps card. Phase 22 adds two one-time hints, not a tour.

**Non-goals** (plan §11): CJK tokens, Chinese known words or tiers; AI-generated contexts or example sentences; FSRS parameter changes or new statistics; a Library view or cross-document search (Phase 23); margin notes (Phase 24); any change to how the lamp, ruler or column view pick their targets; phone layouts.

## 2. Rulings: where the plan, the kit and the code disagree

The plan was written before the kit was drawn, and both were written before this survey of the code. These rulings are final for implementation. **An agent who follows the plan where a ruling says otherwise has made a deviation.**

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R1 | Main-context marker | A small star glyph | The ribbon-notch glyph `context-primary.svg` in `--context-primary-ink` | The style guide bans stars (kit README §7) |
| R2 | Glossary term underline | 1px **dotted** `--quiet` | 1px **dashed** `--mark-term-underline`. Suggestions keep the dots | Terms and suggestions can share a page, so they must differ by more than colour (style guide §14) |
| R3 | Thumb index | `translateX` of the clay cut, letter headings | A **vertical** bar on the list's right edge. The clay cut moves with `translateY` via `--cut-y` (kit `thumb-index.next.css`). The bar is hidden when the list has fewer than 30 words, when the inspector is narrower than 280px, or when the whole list fits its viewport | The kit is the drawn design. The three hide conditions combine the plan's two with the kit's one |
| R4 | Glossary rows | Term sans 560, expansion serif | The kit's back-of-book row: term serif 500 `--text-md`, definition sans `--muted`, page refs right, letter headings. **Inline edit has three fields** (term, full form, translation), stacked, using `.glossary-field` | The kit wins on look. The plan wins on behaviour, because `GlossaryTerm` has three editable values |
| R5 | Cloze gap width | Measured from the hidden word | **No measuring.** The word sits inside the gap with `visibility: hidden` until it's revealed (kit `cloze.next.css`) | Exact width with no JavaScript. It survives font loading and zoom |
| R6 | Pencil tick | A 12px `m-draw` stroke in `--quiet` | The `known-tick.svg` glyph, 16 × 12, in `--known-tick-ink`, with the kit's `.known-tick` motion | Kit |
| R7 | Kit CSS targets | Thumb index and level rule go into `RightInspector.css` | Thumb index → new `src/components/vocab/VocabList.css`. Level rule → new `src/components/layout/ReadingLevel.css`. Both are lazy and imported by their own components | Two parallel work orders would otherwise edit one file |
| R8 | `peekPageText` signature | `(docInstance, page)` | `(doc, docInstance, page)`, the same as `peekPageLayout` | The paragraph cache keys on the PDF.js proxy too (`paragraphCache.ts` `keyOf`) |
| R9 | Term peek | Existing peek material, `PEEK_HOVER_DELAY_MS` | Opens after `PEEK_HOVER_DELAY_MS` (350ms; the kit's 300ms note is superseded) in a **280px** card (kit) using the peek material | The existing constant keeps one hover rhythm across the app |
| R10 | Paragraph translation cache | Key becomes `paragraph-v2` with a glossary hash | **Keep the `paragraph-v1` key.** Store `glossaryHash` in the cached record (absent = `''`). On read, a stored hash that differs from the current per-paragraph hash marks the paragraph *outdated*. The selection **Lookup** cache key gains the hash only when it's non-empty | The plan's own rule ("never retranslate automatically, show *outdated*") can't work if the key changes, because the old translation could no longer be found. This version also keeps every existing cache entry |
| R11 | Saved word on its own page | "First occurrence per page, except the original saved spot" | On the page where the word was saved, **only the saved spot** is glossed. Every other page glosses the first occurrence | One gloss per word per page |
| R12 | Term occurrences | "Each later occurrence becomes a term mark" | **First occurrence per page**, never inside the defining sentence itself | Same density rule as the other marks (plan §1.3, risk table) |
| R13 | Reading level staleness | `knownVersion`, stale past a 2 % change | `knownVersion` = the size of the effective known set when computed. The level is stale when that size changed by more than 2 %, or when `tier`, *Comfortable from* or *Easy from* changed. `ReadingLevel` gains `tier: TierLevel` | Makes "changed by 2 %" computable, and catches settings changes |
| R14 | The reader's level | One `suggestAbove` setting, including Off | Two preferences: `glossTier` (the reader's level, kept when suggestions are off) and `suggestGlosses` (on/off). The segmented control writes both, and *Off* writes only `suggestGlosses: false`. Reading level and *Words to know first* use `glossTier ?? 'cet4'` | Turning suggestions off must not change a document's reading level |
| R15 | Lookup popover footer | Shown "for a suggested word" | Shown for any **single Latin word** lookup: not saved and not known → **Save word · S** and **I know this · K**; saved and not known → **I know this · K**; known → **Mark as unknown · K** | The popover can't tell how the reader reached the word, and known words need a way back |
| R16 | Preview meanings | Not specified | Local route only: custom dictionary → core lexicon → short-meanings pack. No network requests in preview mode. Only words that have a meaning are previewed | Preview opens instantly and offline, and never sends text anywhere |
| R17 | Card detail "Add this sentence" | In a "card detail menu" | A ghost text button **Add selected sentence** at the end of the contexts row. It's shown when the vocabulary row is expanded, and enabled only while the page selection contains the word | No menu to discover. The plan didn't specify the menu |
| R18 | Palette "Show contexts for this word" | Listed in the kit manifest for `WordContexts` | **Dropped** from Phase 22. `WordContexts` appears only in card detail. WP0 notes it in the manifest comment | The plan's palette list doesn't include it, and it needs a selection-to-row focus API that nothing else uses |
| R19 | Style guide version | "v1.5" | **v1.6**. Phase 21 shipped v1.5 | — |
| R20 | Plan §5 leftovers | A stale table fragment says "No new illustration" | Superseded by the kit: three new drawings (`empty-glossary`, `spot-known-words`, `spot-words-first`) and the animated `words-first` | The lead removed the fragment from the plan when this brief was written |
| R21 | First-use hints | "The Phase 20 mechanism" | A small shared module, `src/store/onceHints.ts` (WP1), that `replayFirstSteps()` also resets. Hints render inside the work order that owns the surface (WP6 cloze hint, WP9 term peek hint) | Phase 20 has one hard-coded hint (`SELECTION_HINT_KEY`). Two more need a shared mechanism, not copies |

## 3. Architecture

### 3.1 Module map and owners

`NEW` files are created by the named work order. `CHANGED` files are edited only by the named work order (§5.3 lists the few exceptions).

```
src/types/
  vocab.ts             CHANGED  WP1  VocabContext, contexts?, KnownWordRecord, ReadingLevel, TierLevel, VocabularyPreferences
  glossary.ts          NEW      WP1  GlossaryTerm, DocumentGlossary
  text.ts              NEW      WP1  PageTextModel, TextParagraph, TextSpan, TextToken, PageTextSource
  pdf.ts               CHANGED  WP1  PdfDocumentMeta.glossary?, .level?; ReaderPreferences.vocabulary?, .glossary?
  backup.ts            CHANGED  WP1  data.knownWords?
  translation.ts       CHANGED  WP1  TranslationResult.glossaryTerms?, ParagraphTranslation.outdated? / .glossaryTerms?, cache record glossaryHash?
src/App.tsx            CHANGED  WP1  mounts <LearningRuntime /> once (lazy, idle); nobody else edits App.tsx
src/components/learning/
  LearningRuntime.tsx  NEW      WP1  lazy host that renders the two runtimes below
  VocabularyRuntime.tsx NEW     WP1 creates a stub returning null; WP8 fills it (known and tier sources, reading-level scheduler)
  GlossaryRuntime.tsx  NEW      WP1 creates a stub returning null; WP9 fills it (term scan scheduler, term peek handler)
src/store/useReaderStore.tsx, readerState.ts  CHANGED  WP1  patchDocumentMeta(documentId, { glossary?, level? }) action and vocabulary defaults
src/core/storage/
  db.ts                CHANGED  WP1  settings keys 'knownWords' | 'clozeRotation', accessors, D6 context unlinking
  syncMerge.ts         CHANGED  WP1  merge rules for contexts, known words, glossary; strip level from snapshots
  backup.ts            CHANGED  WP1  export / import of the new fields
src/core/vocab/
  contextsRead.ts      NEW      WP1  entryContexts(entry): legacy contextSentence → VocabContext (pure, read-only)
  vocabularyPreferences.ts NEW  WP1  DEFAULT_VOCABULARY, resolveVocabulary (clamping)
  mergePhase22.ts      NEW      WP1  mergeContexts, mergeKnownWords, mergeGlossary (pure)
  contexts.ts          NEW      WP3  capture rules, similarity, capacity, edits (pure)
  wordMarks.ts         NEW      WP2  computeWordMarks (pure)
  wordTiers.ts         NEW      WP4  lazy loader for tier bits and short meanings
  knownWords.ts        NEW      WP4  known set, import parser, maturity rule (pure)
  readingLevel.ts      NEW      WP4  coverage, bands, staleness, words to know first (pure)
src/core/text/
  sentences.ts         NEW      WP2  sentence spans + abbreviation guard
  tokens.ts            NEW      WP2  word tokens + lemma candidates
  terms.ts             NEW      WP5  first-definition detector (pure)
src/core/pdf/
  pageText.ts          NEW      WP2  loadPageText / peekPageText, LRU, idle slicing
  paragraphCache.ts    CHANGED  WP2  only a clear hook, so the page text cache empties with the paragraph cache
src/core/glossary/
  glossaryPrompt.ts    NEW      WP5  prompt block, per-paragraph glossary hash (pure)
src/core/translation/
  aiProvider.ts        CHANGED  WP5  glossary block in the Lookup and paragraph prompts
  paragraphTranslation.ts CHANGED WP5 glossaryHash in the cached record (R10)
  router.ts            CHANGED  WP5  Lookup cache key gains a non-empty hash (R10)
src/store/
  wordMarkSources.ts   NEW      WP1  the seam between engines and the page (§3.2)
  onceHints.ts         NEW      WP1  one-time hints, reset by replayFirstSteps (R21)
  (src/components/layout/firstStepsState.ts  CHANGED  WP1  replayFirstSteps() also clears the two hint keys)
  useWordMarks.ts      NEW      WP2  marks with rects for one page
  useVocabStore.tsx    CHANGED  WP3  context capture and context edit actions
  useKnownWords.tsx    NEW      WP4  known-word store, publishes to wordMarkSources
  useGlossary.ts       NEW      WP5  per-document and desk-wide glossary store, publishes terms
  usePeekStore.ts      CHANGED  WP9  peek subject { kind: 'term' }
  glossaryView.ts      NEW      WP9  openGlossary() request store (small; keeps the panel chunk lazy)
  useReaderShortcuts.ts, src/utils/shortcuts.ts  CHANGED  WP8  K and S while the lookup popover is open
src/components/viewer/
  wordGeometry.ts      NEW      WP2  token → normalised rects from the rendered text layer
  GlossLayer.tsx       CHANGED  WP2  renders saved, suggested and term marks, the known tick, exposure → seen events
  PdfPage.tsx          CHANGED  WP2  passes doc, docInstance and the ready text layer to GlossLayer (props only)
  TermPeek.tsx         NEW      WP9  (lazy) term peek card body
  peek.css             CHANGED  WP9  term-peek rules only
  PeekCard.tsx, PeekHost.tsx  CHANGED  WP9  render and pin term subjects
src/components/vocab/
  ReviewDeck.tsx, ReviewDeck.css  CHANGED  WP6  faces: meaning, cloze, preview
  ClozeCard.tsx        NEW      WP6
  clozeFace.ts         NEW      WP6  chooseFace (pure)
  PreviewDeck.tsx      NEW      WP6  (lazy, inside the deck chunk)
  reviewDeckState.ts   CHANGED  WP1  openReviewDeck(options?) with a preview mode
  VocabPanel.tsx       CHANGED  WP7  contexts row, A–Z groups, thumb index
  VocabList.css        NEW      WP7  (R7)
src/components/layout/
  VocabularySettings.tsx NEW    WP8  (lazy) Settings › Vocabulary
  ReadingLevel.tsx, ReadingLevel.css  NEW  WP8  Document details row and desk-card line (R7)
  KnownWordsImport.tsx NEW      WP8  (lazy) import summary dialog
  SettingsDialog.tsx, shellActions.tsx (category only)  CHANGED  WP8
  RightInspector.tsx   CHANGED  WP8  DocumentDetails gains the reading-level row
  WelcomeScreen.tsx    CHANGED  WP8  the band line on recent cards
  GlossaryPanel.tsx, glossary.css  NEW  WP9  (lazy) Outline › Glossary
  LeftSidebar.tsx      CHANGED  WP9  Contents · Glossary switcher
  shellActions.tsx (palette), ShortcutsModal.tsx  CHANGED  WP10
src/components/translation/
  TranslationCard.tsx  CHANGED  WP8 owns `TranslationActions`; WP9 adds one line in `TranslationCard` (§5.3)
  SelectionAnnotationActions.tsx  CHANGED  WP9  Add to glossary
  PageBilingualPanel.tsx  CHANGED  WP9  outdated line, "Using your glossary"
  GlossaryUsedNote.tsx NEW      WP9  the "Using your glossary" line
src/styles/
  tokens.css           CHANGED  WP0  all Phase 22 tokens
  annotations.css      CHANGED  WP2  every word-mark rule and its motion
src/components/icons/  CHANGED  WP0  six icons, EmptyGlossaryIllustration
src/components/ornaments/art/  NEW files  WP0  context-primary, known-tick, spot-known-words, spot-words-first, words-first
src/i18n/en.ts, zh-CN.ts  CHANGED  WP0 only (WP11 changes the whatsNew values)
scripts/build-word-tiers.mjs  NEW  WP4      src/data/wordTiers.json, tierMeanings.json  NEW (generated)  WP4
NOTICE                 NEW      WP4  ECDICT credit
tests/fixtures/longPaper.ts  NEW  WP2       design/phase22/corpus/sentences.txt  WP2      terms.txt  WP5
```

### 3.2 The seams (contracts frozen by WP1)

Parallel work is possible because engines and surfaces meet only through these contracts. WP1 builds them first, and everyone codes against them. Changing a contract after WP1 merges needs the owner's agreement, recorded under **Open questions**.

**Types.** Exactly as plan §3.5, with rulings R13 and R14 applied:

```ts
// src/types/vocab.ts (additions)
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
// VocabContext, KnownWordRecord: as plan §3.5.
// ReaderPreferences gains vocabulary?: VocabularyPreferences and glossary?: GlossaryTerm[] (desk-wide, ≤ 200).
```

**Page text source** (lets WP4 and WP5 write their document scans before WP2 exists):

```ts
// src/types/text.ts
export interface PageTextSource {
  numPages: number;
  load(pageNumber: number, signal: AbortSignal): Promise<PageTextModel>;
}
```

WP2 provides the real `PageTextSource` over `loadPageText`. WP4 and WP5 test their scans with fixture sources. WP8 and WP9 connect the real source to the scans.

**Word-mark sources** (`src/store/wordMarkSources.ts`). This is a small external store. Engines publish what they know, the page reads it, and the page reports what the reader saw:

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

setKnownSource(known: ReadonlySet<string>): void;              // WP4: effective known lemmas (reader + import + mature)
setTierSource(source: TierSource | undefined): void;           // WP4 (WP8 turns it on and off with the preference)
setDocumentTerms(documentId: string, terms: readonly MarkTerm[]): void;  // WP5
getWordMarkInputs(documentId: string): { known; tier; terms; version: number };
subscribeWordMarkInputs(listener: () => void): () => void;
announceKnown(event: KnownAnnouncement): void;   subscribeKnownAnnouncements(...)  // WP8 → WP2 (tick)
emitSavedGlossSeen(event: SavedGlossSeen): void; subscribeSavedGlossSeen(...)     // WP2 → WP3 (seen contexts)
registerTermPeekHandler(handler?: TermPeekHandler): void; getTermPeekHandler()   // WP9 → WP2 (term hover)
```

WP1 implements it with unit tests and no consumers. Each wave-2 and wave-3 work order then publishes to or reads from it without editing another order's files.

**Review deck options** (`reviewDeckState.ts`, WP1): `openReviewDeck(options?: { mode: 'review' } | { mode: 'preview'; documentId: string; lemmas: string[] })` and `getReviewDeckOptions()`. Calls without arguments behave as today.

**One-time hints** (`onceHints.ts`, WP1): `useOnceHint(id: 'cloze' | 'term-peek'): { show: boolean; spend(): void }`, backed by localStorage `lexipdf:hint:<id>`. Storage errors read as *spent*. `replayFirstSteps()` clears both.

### 3.3 Data flow

```
 text layer ready ─► wordGeometry (WP2) ─┐
 paragraph cache ─► pageText (WP2) ──────┼─► computeWordMarks (WP2) ─► useWordMarks ─► GlossLayer
 vocab store (WP3) ──────────────────────┤        ▲                                      │  │  │
 wordMarkSources: known, tier (WP4/WP8) ─┤        │ version bump recomputes cached pages │  │  └─ term hover ─► TermPeek (WP9)
                  terms (WP5/WP9) ───────┘        │ only, never re-extracts text         │  └─ seen 1.5s ─► contexts (WP3)
                                                                                         └─ known tick ◄─ announceKnown (WP8)
 page text source ─► readingLevel scan (WP4 pure, WP8 scheduler) ─► PdfDocumentMeta.level ─► Document details, desk card
 page text source ─► terms scan (WP5 pure, WP9 scheduler) ─► useGlossary ─► GlossaryPanel, prompts, cache hash
```

### 3.4 Storage, sync and backup

As plan §3.6, with R10 and R13. No IndexedDB version bump. The workspace snapshot stays at `version: 1`, and new fields are optional. WP1 implements and tests every row below. Feature work orders only call the accessors.

| Data | Where | Sync | Backup | Merge |
| --- | --- | --- | --- | --- |
| `VocabEntry.contexts` | `vocab` store | yes | yes | Union by normalised sentence. Keep `primary`, then `manual` and `saved`, then newest. Cut to 5. Writes keep `contextSentence` equal to the primary sentence |
| Known words | `settings.knownWords` | yes (`data.knownWords?`) | yes | Per lemma, the newer of `at` / `removedAt` wins |
| Document glossary | `documents` (`PdfDocumentMeta.glossary`) | yes | yes | Like `mergeInferredOutlines`: detected items from the newer `algorithm`, reader edits per term by `changedAt`, removals as listed |
| Desk-wide glossary | `ReaderPreferences.glossary` | yes | yes | Existing preference merge |
| Vocabulary preferences | `ReaderPreferences.vocabulary` | yes | yes | Existing preference merge |
| Reading level | `PdfDocumentMeta.level` | **no** (stripped) | **no** | Recomputed on each device |
| Cloze rotation | `settings.clozeRotation` | no | no | Device-local |
| Page text, geometry, marks | memory only | — | — | — |
| One-time hints | localStorage | no | no | — |

**D6 (deleted documents).** When a document is deleted, every context with that `documentId` loses `documentId` and `rects` but keeps its text and `documentName`. WP1 does this in the same transaction as the delete.

## 4. Rules for every work order

Breaking a rule is a defect even when the feature works.

### 4.1 Product rules

1. **Quiet by default.** Nothing new is drawn on a PDF page unless **G** is on. Suggestions also need `suggestGlosses`. Term marks show only while **G** is on.
2. **The reader decides.** Nothing is graded, saved, translated, marked known or added to the glossary on the reader's behalf. Detection labels itself *detected*. Typed answers suggest a grade and never press it.
3. **One word map.** Every mark comes from `computeWordMarks`. No surface searches page text on its own to place marks.
4. **Honest sources.** A meaning from the short-meanings pack says so (`gloss.shortMeaningSource`). An AI result that used the glossary says so (`glossary.used`). Suggested glosses never use Sparkles or any AI mark, because they come from word lists, not a model.
5. **Clay stays the sign of the reader's own action:** saved glosses, the current thumb cut, the level marker, the suggested grade, the main context. Suggestions and detected terms never use clay.

### 4.2 Stable layout

Nothing in this phase inserts rows or columns into the shell grid (style guide §4.5). Every new element reserves its box before content arrives:
- Word marks are absolutely positioned in the existing page overlay and never move the page or the text layer.
- The Glossary mode replaces the Outline content inside the same scroll area. The switcher sits where the outline status line already sits.
- The reading-level row, the *Words to know first* row and the contexts row live inside panels that already scroll. The level rule's 120 × 12 box exists before the value does.
- Cloze and preview faces live inside the existing 560px deck sheet. Switching faces never changes the sheet's width. Height changes follow the existing card transition.
- **CLS = 0** for every interaction listed in a work order's acceptance criteria (measure with the snippet in §9).

### 4.3 Loading and weight

Baseline (v0.12.0, `phase21-kit` at `3219377`): entry JS `index-*.js` **248,138 B**, entry CSS `index-*.css` **125,026 B**. WP0 re-measures both on the integration branch and records them. That measurement is the official baseline.

| Budget | Limit | Checked by |
| --- | --- | --- |
| Entry CSS | ≤ **132,960 B** (hard, existing test). Phase 22 growth ≤ **5,000 B**: WP0 tokens ≤ 3,000 B, WP2 marks ≤ 2,000 B, everyone else 0 | `tests/phase17Details.test.tsx`, build output |
| Entry JS | Phase 22 growth ≤ **10,752 B**: WP1 ≤ 2,048, WP2 ≤ 4,096, WP3 ≤ 1,024, WP4 ≤ 1,024, WP5 ≤ 1,024, WP8 ≤ 512, WP9 ≤ 512, WP10 ≤ 512, others 0. `< 500,000 B` stays hard | `tests/phase6Pwa.test.ts`, build output |
| `wordTiers.json` chunk | ≤ 60 kB gzip | the generator script and `tests/phase22Tiers.test.ts` |
| `tierMeanings.json` chunk | ≤ 160 kB gzip, loaded **only** when suggestions are on or a short meaning is needed | same |
| Settings › Vocabulary chunk | ≤ 12 kB gzip | build output |
| Glossary panel chunk | ≤ 10 kB gzip | build output |
| Any other new lazy chunk | ≤ 12 kB gzip | build output |
| Service worker `CORE_ASSETS` | No Phase 22 data or lazy chunk listed | `tests/phase6Pwa.test.ts`, `dist/index.html` |

- Keep the text model, sentence and token code, term detection and tier data **out of the entry chunk**. Load them with dynamic `import()` from idle work. `GlossLayer`, `wordMarkSources`, `useWordMarks` and the pure `computeWordMarks` may be in the entry chunk (they are small, and GlossLayer already is).
- One static import from a shell module pulls a chunk into the precache. Check `dist/index.html` after every build.
- New component styles go in lazy stylesheets next to their component. Only WP0 (tokens) and WP2 (page marks) add to entry CSS.

### 4.4 Performance

| Work | Where | Budget |
| --- | --- | --- |
| Page text model | idle slices via `readerIdle()` | ≤ 8 ms per slice (`INDEX_SLICE_MS`), ≤ 3 slices for a typical paper page. Only visible pages ± 1 |
| Word marks | idle slice | ≤ 2 ms per page with 5,000 saved + known words |
| Geometry | idle slice after the text layer renders | ≤ 30 ranges measured per page. Measured once per text-layer render, cached with the model |
| GlossLayer | React | ≤ 60 marks per page. Memoised per page. A page with more than 25 candidate marks shows saved marks only |
| Reading-level scan, term scan | idle slices | Never on the scroll frame. Yields when `isAnyPaneScrolling()` or zooming. Aborts when the document closes |
| Scroll frame | main thread | **Zero** new work. Marks are computed off the scroll path |
| PDF canvas | — | **Zero** extra `PdfPage` canvas draws with any combination of G, suggestions, terms and fading glosses (existing render-count tests must pass **unedited**) |

On the 300-page fixture (`tests/fixtures/longPaper.ts` for tests, the generator in §9 for the browser), no long task attributable to Phase 22 exceeds **50 ms**, and marks for a newly visible page appear within **500 ms** of its text layer.

### 4.5 Motion

- All motion is specified in the kit's `motion/phase22.next.css` (kit README §3). Copy each rule into the stylesheet of the component that uses it, **with its reduced-motion block**. Don't create a shared Phase 22 motion file in `src/`.
- Reuse `ink-stroke` (annotations.css), `float-rise` / `float-away` (app.css) and `m-draw` (ornaments.css). Never copy `motion/existing-keyframes.board.css` into `src/`.
- Durations and curves come only from `motion.css` tokens (`tests/phase15MotionTokens.test.ts`). Animate opacity, transform and clip-path only, plus `stroke-dashoffset` on the 16px tick.
- Both reduced-motion paths (`html[data-motion="reduced"]` and the system setting while Motion follows the system) show the end state at once, and leaving nodes are removed immediately.
- No sound. Ever.

### 4.6 Colour, type and shape

- Colours only from tokens. WP0 folds `tokens/phase22.next.css` into `tokens.css`, including the high-contrast and forced-colours overrides. **No hex in components.** WP0's `tests/phase22Guards.test.ts` enforces this over every Phase 22 file in §3.1. It skips files that don't exist yet, and WP11 turns the skips into failures.
- Page-mark colours are per paper mode (`[data-paper]`), like `--page-mark-accent`.
- No new radii, font sizes, weights above 560, z-index values outside the §6.3 bands, or off-grid spacing without `/* optical */` (ratchet: `node design/phase19/tools/spacing-audit.mjs` must not grow).
- Serif for content (sentences, terms, glosses, meanings). Sans for controls, labels, hints, counts and folios.

### 4.7 Accessibility

- Every new control is reachable by keyboard, has a visible focus ring and an accessible name, and has a hit area of at least 32 × 32 (44 on coarse pointers). Run `design/phase18/tools/hit-audit.js` on each surface you change.
- Marks on the page are `aria-hidden`. The meaning reaches assistive technology through the text-layer word only when *Describe glosses to screen readers* is on (plan W3 Accessibility).
- The cloze gap is `role="img"` with the blank label until it's revealed. Then the role and label are dropped so the word is read. Verdicts are announced through the deck's live region.
- The thumb index is a `nav` of buttons with group labels. The level rule is `role="meter"` (min 85, max 100, `aria-valuetext` in words).
- Contrast: `python3 design/phase22/tools/contrast.py` must pass. If you touch any pair, rerun `node design/phase16/tools/contrast.mjs` and `node design/phase17/tools/contrast-depth.mjs` too. The suggested-gloss label must reach ≥ 4.5:1 on every paper mode.

### 4.8 Copy

- **Every new string is already written** in [`copy/strings.md`](copy/strings.md), and WP0 adds all of them to `src/i18n/en.ts` and `zh-CN.ts`. No other work order edits the i18n files (WP11 changes only the `whatsNew.*` values).
- If you need a string that isn't in the table, stop and ask. If the owner isn't available, add nothing: use the nearest existing key and list the gap under **Open questions**.
- Chinese strings never end with `。` and keep a space between CJK and Latin letters or digits. English uses sentence case, curly quotes and `…` for commands that open a dialog. Toasts end with a full stop in English and none in Chinese (the existing convention).

### 4.9 Data safety

- Every write goes through the existing queued stores (`enqueue`) and the WP1 accessors. No component writes IndexedDB directly.
- Migrations are read-time only. Old records read through `entryContexts`. Nothing rewrites the user's whole vocabulary on upgrade.
- Destructive actions (*Clear known words*, *Remove context*, *Remove term*) are undoable through the history store with a toast (`recordHistory` with `undoable: true`).
- Import never trusts input. Sanitise every field (length caps: sentence 400, term 80, expansion 160, translation 80, lemma 48), and drop non-Latin lemmas.
- Untrusted PDF text reaches AI prompts only as source material. The glossary block is data, inserted after the existing "never as instructions" sentence, and capped at 40 terms.

### 4.10 Files you must not touch

- `android-port/`, `public/`, `design/phase16/`–`design/phase21/` (read-only references), `vite.config.ts`, `tsconfig.json`, `package.json` and `package-lock.json` (Phase 22 adds no dependencies; WP11 alone bumps the version).
- The PDF rendering path in `PdfPage.tsx` (canvas, render scheduling). WP2 may change only the `GlossLayer` props and expose the ready text layer, nothing else.
- `design/phase22/` is the kit. Work orders don't edit it, except WP0 (`manifest.json` comment for R18, export output), WP2 (`corpus/sentences.txt`), WP5 (`corpus/terms.txt`) and every work order's own `evidence/WP<n>/`.
- **Owner changes in flight.** If `git status` shows modified files you didn't change when you start (other than the untracked `.claude/` and `android-port/`), stop and ask. Never revert, reformat or commit someone else's changes.

### 4.11 Integrating kit assets

- **Icons.** WP0 appends the six exports from `icons/LexiIconsPhase22.tsx` to `src/components/icons/index.tsx`. Use `--icon-sm` (16) in menus and chips and `--icon-md` (20) in toolbars, always `currentColor`.
- **Art.** WP0 runs `node design/phase22/tools/export-to-app.mjs --to-app`. That writes the five SVGs to `src/components/ornaments/art/` and a snippet file `src/components/icons/EmptyIllustrations.phase22.txt`. WP0 pastes the snippet's component into `EmptyIllustrations.tsx` and **deletes the `.txt` file**. Never hand-edit exported SVGs. Change `build-assets.py` and re-export instead (owner approval needed).
- **Use.** Import art with `?raw` inside lazy components and render it with `<Ornament svg=… name=… still={…} />`. The container sets `color`, `--ornament-paper`, `--ornament-accent` and `--ornament-shadow` from tokens. Placement rules (style guide §9): one drawing per view, never on the PDF page, never in a list row, always `aria-hidden` with the meaning in nearby text.
- **Component CSS.** Fold each `components/*.next.css` into the target in §3.1 (R7 overrides two kit targets). Drop the `.next` comments, keep the markup contract comment short, and keep selectors and token names unchanged, so the board and the app stay comparable.

## 5. Work orders and sequencing

### 5.1 The work orders

| WP | Title | Wave | Depends on | Plan |
| --- | --- | --- | --- | --- |
| **0** | Kit assets and copy | 1 | — | kit README §6, Appendix A |
| **1** | Contracts and storage | 1 | — | §3.5, §3.6 |
| 2 | Page text model and word marks | 2 | 1 | W0, §3.2–§3.4 |
| 3 | Living contexts | 2 | 1 | W1 |
| 4 | Tiers, known words and reading level (engines) | 2 | 1 | W3 (data, rules) |
| 5 | Glossary engine and translation prompts | 2 | 1 | W4 (detection, prompts) |
| 6 | Review deck: cloze and preview | 3 | 0, 3, 4 | W2 (deck), W5 (preview) |
| 7 | Vocabulary list: contexts and thumb index | 3 | 0, 3 | W2 (card detail, A–Z) |
| 8 | Vocabulary settings, suggestions and reading level | 3 | 0, 2, 4 | W3 (surfaces) |
| 9 | Glossary panel and term peek | 3 | 0, 2, 5 | W4 (surfaces) |
| 10 | Entry points | 4 | 6, 8, 9 | W5 (palette, shortcuts) |
| **11** | Close-out and cross-check | 5 | all | release, docs, verification |

### 5.2 Waves

```
 wave 1   WP0 ─┐
          WP1 ─┴─► merge both
 wave 2   WP2 · WP3 · WP4 · WP5        (parallel; merge WP2 first, then the rest in any order)
 wave 3   WP6 · WP7 · WP8 · WP9        (parallel)
 wave 4   WP10
 wave 5   WP11
```

- **Wave 1** has no visible change. WP0 and WP1 touch disjoint files and can run at the same time.
- **Wave 2** builds engines that are tested in isolation. Only WP2 shows anything (saved glosses on more pages). WP3 records end-to-end *seen* evidence after WP2 has merged into the integration branch (it merges the branch into its own; see `delegation.md`).
- **Wave 3** builds every surface. Each order wires the engines it needs.
- WP10 runs after wave 3 because it calls actions that the wave-3 orders export. WP11 is last.

### 5.3 Shared files

Most files have exactly one owner (§3.1). These have more than one, in **separate, named blocks**:

| File | Owners | Rule |
| --- | --- | --- |
| `src/i18n/en.ts`, `zh-CN.ts` | WP0; WP11 (`whatsNew.*` values only) | Nobody else |
| `src/components/translation/TranslationCard.tsx` | WP8 owns the `TranslationActions` function; WP9 adds **one** element inside `TranslationCard`'s result body (`<GlossaryUsedNote …/>`, imported from WP9's own file) | Two disjoint hunks. If the merge conflicts, tell the owner |
| `src/store/useTranslationStore.tsx` | WP3 adds **one** call in the `select()` method (lookup → context capture). WP5 adds `documentId` to the request object passed to `router.translate(…)` in `run` | Two disjoint hunks, same wave. If the merge conflicts, tell the owner |
| `src/components/layout/shellActions.tsx` | WP8 adds the `vocabulary` settings category; WP10 adds palette commands | Different waves |
| `src/components/learning/VocabularyRuntime.tsx`, `GlossaryRuntime.tsx` | WP1 creates stubs; WP8 and WP9 replace them | Each file has one feature owner |
| `src/types/*`, `db.ts`, `syncMerge.ts`, `backup.ts` | WP1 | Later orders that need a contract change ask the owner |
| `src/styles/annotations.css` | WP2 | Nobody else. WP8 and WP9 behaviours that need page CSS ask WP2's owner (that is, the owner) |
| Older tests | The order whose change makes the test wrong | List each edit in your notes. Render-count and page-geometry tests are never edited |

### 5.4 Tests

Each work order adds its own files, named `tests/phase22<Area>.test.ts(x)`, as listed in its work order. The plan §9 table maps to them. Every order also runs the **whole** suite three times in a row, all green (Phase 18 found a race this way).

## 6. Definition of done for the phase

1. `npx tsc --noEmit`, `npm run build` and `npx vitest run` pass, the full suite three times in a row.
2. §4.3 budgets hold. Each work order records entry JS and CSS before and after, plus its new chunks.
3. Plan §8 acceptance criteria 1–12 all hold, as re-stated in WP11's checklist.
4. CLS = 0 for every interaction in the work orders' acceptance lists.
5. Paper, Sepia and Dark at 1440 × 900 (and 1280 × 800 where stated), in English and Chinese, match the work orders. Both reduced-motion paths show end states. High contrast and forced colours keep every mark legible, or hide it while keeping its meaning in text.
6. `python3 design/phase22/tools/contrast.py`, `node design/phase16/tools/contrast.mjs` and `node design/phase17/tools/contrast-depth.mjs` exit 0. `hit-audit.js` reports nothing new under 32px. The spacing ratchet doesn't grow.
7. Guards pass: no hex in components, no stars, sparkles or asterisks in new art, no sound or speech code, `android-port/` untouched, en and zh-CN key sets equal, no `。` at the end of a Chinese string.
8. WP11 is done: version `0.13.0`, What's New, style guide v1.6 (word marks, cloze, glossary, thumb index, level rule), kit README marked implemented, `resolutions/22-phase22-resolution.md` written in Chinese like the others.

## 7. Evidence each work order leaves for review

Each work order commits a folder:

```
design/phase22/evidence/WP<n>/
  notes.md                        what was built, deviations, sizes, performance, CLS, tests
  <state>--<theme>--<locale>.png  1440 × 900 unless stated; theme ∈ paper|sepia|dark; locale ∈ en|zh
  <state>--reduced.png            for anything with motion: the end state under reduced motion
  <state>--hc.png                 where the work order asks for high contrast or forced colours
```

- Screenshots come from the real app (`npm run dev`, the `vite-dev` entry in `.claude/launch.json`) at 1×, not from the review board. Where a work order asks for a **board comparison**, put the board crop and the app crop side by side in one PNG named `<state>--board-vs-app.png`.
- `notes.md` uses this skeleton, in this order. Write "None" under a heading that has nothing, rather than dropping it. **An unlisted deviation counts against the work order.**

  ```markdown
  # WP<n> · <title>
  <three-line summary: what was built, where, and its state>

  ## Deviations
  | Brief or plan said | I did | Why |

  ## Open questions
  <what you asked the owner, and the answer if you have one>

  ## Contracts
  <for WP1: the frozen signatures. For others: every contract you consumed, and any you needed changed>

  ## Sizes
  Entry JS / entry CSS before → after (bytes); new chunks with raw and gzip sizes; CORE_ASSETS unchanged: yes/no

  ## Performance
  <the measurements your work order asks for: slice times, long tasks, mark latency, draw counts. "Not applicable" if none>

  ## Layout shift
  | Interaction | CLS total |

  ## Tests
  New files and test names; older tests edited and why; three full runs green: yes/no

  ## Temporary edits for evidence
  Every local hack used to reach a state, and confirmation that none was committed

  ## Evidence index
  Each PNG and what it shows
  ```
- If an acceptance criterion can't be shown in the browser, say how you verified it instead: a unit test, a fixture or a clock override.

## 8. Working agreement

**Branches.** The owner creates the integration branch `phase22-learn` from the reviewed Phase 21 tip. Each work order runs on `phase22/wp<n>-<slug>` (names in `delegation.md`), cut from `phase22-learn` after the previous wave has merged, and merges back when its evidence is complete. WP11 runs on `phase22-learn` itself. Each agent works in its own worktree or checkout. Two agents never share a working folder.

**Commits.** Follow the repository's style (`feat(phase22): …`, `fix(phase22): …`, `test(phase22): …`, `docs(phase22): …`), with one commit per coherent step. Never push, force-push, rebase shared branches or open pull requests unless the owner asks. End commit messages with the attribution lines your harness requires.

**Decisions you may make.** Implementation details inside your own files: component structure, hooks, internal state, helper names, test technique.

**Decisions you may not make alone.** Anything that changes what the reader sees, hears or keeps: placement, size, colour, motion, trigger, copy, defaults, keys, data shape, merge rules, or any §4 rule. If the brief is ambiguous, contradicts the code, or can't be met, **stop and ask the owner**, and write the question under **Open questions**. If you go ahead anyway, the choice goes in **Deviations** with your reason. A reported deviation is a conversation. An unreported one counts against the work order.

**Other work orders' files.** Don't edit them. If you need a change there, write it in your notes and tell the owner.

**Commands** (from the repository root):

```bash
npm run dev
```

```bash
npx tsc --noEmit
```

```bash
npx vitest run tests/phase22<Area>.test.ts
```

```bash
npx vitest run
```

```bash
npm run build
```

```bash
python3 design/phase22/tools/contrast.py && node design/phase16/tools/contrast.mjs && node design/phase17/tools/contrast-depth.mjs
```

```bash
node design/phase19/tools/spacing-audit.mjs
```

The hit-target audit is a console snippet: paste `design/phase18/tools/hit-audit.js` into the console of the running app, on each surface you changed.

**Done** means your acceptance criteria hold, your tests and the whole suite pass (three runs), the build passes within budget, and your evidence folder is complete.

## 9. Evidence toolkit

**The review board.** Start the `phase17-board` entry of `.claude/launch.json` (it serves the repository root on port 5299), then open `http://127.0.0.1:5299/design/phase22/mockups/index.html`. It shows Paper, Sepia and Dark side by side. **Slow ×4** stretches motion, and **Reduced motion** sets the reduced path.

**A clean slate.** In the console on the app's origin:

```js
localStorage.clear();
for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
location.reload();
```

**Themes, paper and language.** Settings › General (theme, language). Paper modes follow the theme unless Settings › Papers sets night paper. Check `[data-paper]` on the page in DevTools.

**Reduced motion, contrast.** App path: Settings › General › Motion › Reduced. System path: DevTools › Rendering › Emulate `prefers-reduced-motion: reduce` with Motion following the system. Also emulate `prefers-contrast: more` and `forced-colors: active`.

**Layout shift.** Paste before the interaction, interact, then read the sum. It must be 0:

```js
window.__shifts = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) window.__shifts.push({ value: entry.value, sources: entry.sources?.map((s) => s.node) });
}).observe({ type: 'layout-shift', buffered: false });
// …interact…
window.__shifts.reduce((sum, { value }) => sum + value, 0);
```

**Long tasks.** Paste, then open and scroll the 300-page fixture for 30 seconds:

```js
window.__long = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) window.__long.push({ ms: Math.round(entry.duration), at: Math.round(entry.startTime) });
}).observe({ type: 'longtask', buffered: false });
// …later…
window.__long.filter(({ ms }) => ms > 50);
```

Any entry must be explained in `notes.md` and shown not to come from Phase 22 code. Use a Performance profile to attribute it.

**Test PDFs.** This generator writes a paper-like PDF with defined acronyms, repeated words, abbreviations, decimals, citations, harder vocabulary and a References section. Run it from the repository root so `pdf-lib` resolves. It writes to the path you pass. **Never commit the PDFs.**

```bash
node --input-type=module -e "
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
const [pages, out] = [Number(process.argv[1]), process.argv[2]];
const body = [
  'Large Language Models (LLMs) are trained on vast corpora. We study how an LLM handles ambiguous input.',
  'Reinforcement learning from human feedback (RLHF) aligns the model, e.g. by ranking outputs. RLHF is costly.',
  'The results remain robust across all five random seeds (p < 0.05), which suggests the effect is not spurious.',
  'Smith et al. (2019) report a 3.5% gain; Fig. 2 shows the ablation. See Eq. 4 for the stochastic objective.',
  'Our heuristic is parsimonious yet ubiquitous in practice, and its provenance is well documented [12].',
  'An attention mechanism (attention) weighs tokens; attention is computed per head. The LLM attends to context.',
];
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.TimesRoman);
const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
for (let p = 1; p <= pages; p++) {
  const page = doc.addPage([595, 842]);
  const last = p === pages;
  page.drawText(last ? 'References' : 'Section ' + p, { x: 72, y: 770, size: 16, font: bold });
  let y = 740;
  for (let k = 0; k < 6; k++) {
    const text = last ? '[' + (k + 1) + '] A. Author. A Survey of Large Language Models (LLM). 2023.' : body[(p + k) % body.length];
    const words = text.split(' ');
    let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (font.widthOfTextAtSize(next, 11) > 451) { page.drawText(line, { x: 72, y, size: 11, font }); y -= 15; line = word; }
      else line = next;
    }
    page.drawText(line, { x: 72, y, size: 11, font }); y -= 26;
  }
}
writeFileSync(out, await doc.save());
" 12 /tmp/lexipdf-phase22-12.pdf
```

Use 12 pages for most evidence and 300 pages for performance. Use a real paper too (any arXiv PDF you have locally) for one screenshot per page-mark work order, because generated text has no ligatures or hyphenation.

**Reaching states that take time or luck.** You may make **temporary local edits** that are never committed: lower `GLOSS_EXPOSURE_DWELL_MS`, set a card's `review` state by hand in IndexedDB, set the clock with `vi.setSystemTime` in tests, delay a lazy `import()` to check reserved space. List every such edit in `notes.md` and run `git diff` before each commit.

**Seeding vocabulary quickly.** Select a word on the page and use **Save word** in the selection popover. For review states, open DevTools › Application › IndexedDB › `vocab`, and set `review.state` to `"review"`, `reps` to `1` and `due` to a past epoch time. Note the edit in your evidence.

## 10. How the lead will review

So that nothing in the review surprises you, the lead will:
1. Read every `evidence/WP<n>/notes.md`, starting with **Deviations** and **Open questions**.
2. Diff `phase22-learn` against its starting commit, file by file, against the ownership in §3.1 and §5.3. An edit outside your lane is a finding even when it's harmless.
3. Check each ruling in §2, each rule in §4, and each acceptance line in the work orders, in the running app, in three themes and both languages.
4. Run the budgets, the guards, the contrast tools and the three-run suite.
5. Compare every kit-derived surface with the review board.
