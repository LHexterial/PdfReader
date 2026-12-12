# Phase 22 plan: learn what you read — living contexts, known words and the document glossary (v0.13.0)

> **Status: draft for the owner's review, 2026-12-11.** Nothing is built. Decisions marked *assumed* follow the recommendations of `plans/proposal-functional-features.md` (revision 2), which the owner accepted in direction. They can be changed in review (§6).
> **Where it comes from:** proposal features F1, F2 and F3, plus the shared page text model (proposal §4).
> **Scope: desktop first.** `android-port/` stays paused, and nothing here is designed for phones. The mobile web layout must not regress: new surfaces stay usable at `≤ 760px` with the simpler fallbacks named in each section.
> **Constraints unchanged:** Local-First; main entry `< 500 kB`; entry CSS ≤ 132,960 B; zero extra `PdfPage` canvas redraws; en / zh-CN aligned with no Chinese full stops; `prefers-reduced-motion` and Settings › Motion respected; **no sound, ambience or speech features** (the existing single-word pronunciation stays as it is); no built-in sample document; durations and curves only from `motion.css`, colours only from `tokens.css`, sizes from `--control-*`, gaps from `--space-*`, layers from `--z-*`. Layout stays stable (style guide §4 *Stable layout*): nothing here inserts rows or columns into the shell grid.
> **Follows:** Phase 21 (v0.12, the design-kit integration). Phase 22 starts from `main` after Phase 21 is merged.

---

## 0. Why this phase

The loop LexiPDF is built around is *read → save → remember*. Phase 20 closed the last step with FSRS review, but three gaps remain:

| # | Gap | Evidence |
| --- | --- | --- |
| G1 | A saved word keeps **one** sentence forever, and every review shows the same face | `VocabEntry.contextSentence`; `ReviewDeck.tsx` has a single card face |
| G2 | A saved word's gloss appears **only at the spot it was saved**. Meeting the same word on another page or in another document shows nothing | `GlossLayer.tsx` places each entry at `entry.rects[0]`, filtered to `entry.documentId` and `entry.pageNumber` |
| G3 | The app never learns what the reader already knows, so it can't help with an unfamiliar document | `knownWords` / `wordTiers`: 0 references; `coreLexicon.ts` holds 816 entries |
| G4 | Acronyms are defined once and then left to memory, and AI translations of the same term vary across a document | No term detection; the translation prompts in `aiProvider.ts` carry no glossary; the paragraph cache key (`paragraph-v1`) has no glossary component |

All three features below need the same thing first: **knowing which words are where on a page**, with positions. That is the foundation work (W0).

---

## 1. Direction: the words of what you read

> **A word you're learning follows you from page to page. A word you know gets out of the way. A term the document defines is explained where you meet it.**

1. **Quiet by default.** Every new mark on the page is off until the reader turns it on, or appears only where the reader already asked for glosses (**G**).
2. **The reader decides.** Detection proposes (*detected*, *suggested*), and the reader confirms, edits or dismisses. Nothing is graded, saved or translated on the reader's behalf.
3. **One word model.** Saved words, known words, suggested glosses and glossary terms all come from one per-page word map, so they can never disagree about where a word is.

---

## 2. Decisions (assumed, open to review)

| # | Decision | Assumed outcome | Alternative |
| --- | --- | --- | --- |
| D1 | Where vocabulary settings live | A new **Vocabulary** category in Settings (review, glosses, known words, typed answers), its own lazy pane | Spread across *Reading* and *Papers* |
| D2 | Do saved words gloss **beyond the spot they were saved**? | **Yes**: at the first occurrence on every page, in every document, as long as **G** is on. This is what makes F1's sightings and F2's hierarchy coherent | Keep the saved spot only; then sightings need a separate mechanism |
| D3 | Meanings for suggested glosses | Ship a **short-meanings pack** (lemma → a short zh-CN gloss of at most 10 characters) for tiered words, generated from ECDICT, lazy-loaded only when suggestions are on, ≤ 160 kB gzip | No pack: suggestions appear only for words the existing route can define (core lexicon, custom dictionary, online if enabled). With 816 core entries, most suggestions would be missing |
| D4 | Glossary location | Sidebar **Outline** tab with the text switcher *Contents · Glossary* | Vocabulary inspector tab |
| D5 | *I know this* key | **K**, only while the lookup popover is open (like **1–5** for highlights) | No key |
| D6 | Contexts from a deleted document | Kept as text, without a link | Removed with the document |
| D7 | Version | `0.13.0`, What's New updated | — |

---

## 3. Architecture

### 3.1 Module map

```
 src/core/text/
   tokens.ts          NEW  word tokens per paragraph (Intl.Segmenter 'word'), lemma candidates
   sentences.ts       NEW  sentence spans per paragraph (Intl.Segmenter 'sentence' + abbreviation guard)
   terms.ts           NEW  first-definition detector (pure)
 src/core/pdf/
   pageText.ts        NEW  PageTextModel: paragraphs → sentences → tokens, cached per page
 src/core/vocab/
   contexts.ts        NEW  context capture, dedupe, replacement, cloze offsets (pure)
   wordMarks.ts       NEW  per-page word map: saved / suggested / term marks (pure)
   knownWords.ts      NEW  known-word set, import parser, maturity rule (pure)
   readingLevel.ts    NEW  coverage estimate and level bands (pure)
   wordTiers.ts       NEW  lazy loader for tier bits and the short-meanings pack
   fsrs.ts            unchanged (presentation-only changes in the deck)
 src/components/viewer/
   wordGeometry.ts    NEW  token → normalised rects from the rendered text layer (DOM Range)
   GlossLayer.tsx     CHANGED  renders saved, suggested and term marks from wordMarks
   TermPeek.tsx       NEW  (lazy) the term peek card body
 src/components/vocab/
   ReviewDeck.tsx     CHANGED  card faces: meaning / cloze / preview
   ClozeCard.tsx      NEW
   VocabPanel.tsx     CHANGED  contexts row, A–Z groups and thumb index
 src/components/layout/
   GlossaryPanel.tsx  NEW  (lazy) Outline › Glossary
   VocabularySettings.tsx NEW (lazy) Settings › Vocabulary
 src/store/
   useWordMarks.ts    NEW  subscribes GlossLayer to word marks for one page
   useKnownWords.tsx  NEW  known-word store (IndexedDB + sync)
   useGlossary.ts     NEW  per-document glossary store
 scripts/
   build-word-tiers.mjs NEW  offline generator; outputs are committed
 src/data/
   wordTiers.json     NEW  generated, lazy chunk
   tierMeanings.json  NEW  generated, lazy chunk (D3)
```

### 3.2 The page text model (W0)

```ts
// src/core/pdf/pageText.ts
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
export function loadPageText(doc: PDFDocumentProxy, docInstance: number, page: number): Promise<PageTextModel>;
export function peekPageText(docInstance: number, page: number): PageTextModel | undefined;
```

- **Source:** `loadPageLayout` from `paragraphCache.ts` (which already caches `extractPageLayout`), so no second `getTextContent()` call. Paragraphs marked `noise` are skipped.
- **Sentences:** `Intl.Segmenter` (`TextSegmenter` from `segmenter.ts`) with `granularity: 'sentence'`, then a merge pass for false breaks after abbreviations (`et al.`, `e.g.`, `i.e.`, `Fig.`, `Eq.`, `No.`, `vs.`, initials such as `J. Smith`, and decimals). The list lives in `sentences.ts` with its tests.
- **Tokens:** `granularity: 'word'`, `isWordLike` only, Latin-script words of 2 or more letters. CJK text produces no tokens in this phase (the tiers and lexicon are English).
- **Cache:** an LRU keyed by `docInstance:page`, limit 24 pages (same as `PARAGRAPH_CACHE_LIMIT`), cleared with `clearDocumentParagraphCache`.
- **Scheduling:** built in idle slices of at most 8 ms (`INDEX_SLICE_MS`, as `referenceIndex.ts` does) for visible pages ±1, through `readerIdle()`. Never on the scroll frame.

### 3.3 Word geometry

Tokens have text offsets but no positions. Positions come from the **rendered text layer**, exactly as `textReferences.ts` already locates *Figure 3* and *[12]*:

- `wordGeometry.ts` maps each paragraph's cleaned text back onto the text layer's spans (the same grapheme-range technique as `search.ts` `indexText`), builds a DOM `Range` per needed token, reads `getClientRects()`, and converts them to **normalised page rects** (rotation-aware, using the same `lineBounds` logic as `textReferences.ts`).
- Only **needed** tokens are measured: those that a word mark asks for (§3.4), typically fewer than 30 per page.
- Normalised rects don't change with zoom, so each page is measured **once per text-layer render**, in an idle slice after the text layer appears. Results are cached with the page text model.
- Pages without a text layer (scans) produce no marks.

### 3.4 Word marks

```ts
// src/core/vocab/wordMarks.ts (pure)
export type WordMarkKind = 'saved' | 'suggested' | 'term';
export interface WordMark {
  kind: WordMarkKind;
  key: string;                 // vocab normalized, lemma, or term id
  paragraph: number; token: number;  // into PageTextModel (or a token range for multi-word terms)
  label?: string;              // the gloss text for saved / suggested
}
export function computeWordMarks(page: PageTextModel, inputs: {
  saved: ReadonlyMap<string, VocabEntry>;          // by normalized and by lemma
  known: ReadonlySet<string>;                      // lemmas
  tier?: { level: TierLevel; has(lemma: string, level: TierLevel): boolean; meaning(lemma: string): string | undefined };
  terms: readonly GlossaryTerm[];
}): WordMark[];
```

Rules, in priority order for one token:

1. **Term** (F3) if the token or token run matches a glossary term. Terms never also get a gloss.
2. **Saved** if its normalized form or any lemma matches a saved word. Only the **first occurrence per page** is marked, except the word's original saved spot, which keeps its gloss as today (G2 behaviour is preserved).
3. **Suggested** if suggestions are on, the lemma is above the chosen tier, it isn't known, it isn't saved and a meaning exists. First occurrence per page only.

The function is pure and runs in the same idle slice as the page text model. Changing the vocabulary, the known set, the tier or the glossary recomputes marks for cached pages only (no text re-extraction).

### 3.5 Data model

```ts
// src/types/vocab.ts (additive)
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
export interface VocabEntry {
  // …existing fields unchanged…
  contexts?: VocabContext[];   // at most 5
}

// src/types/glossary.ts (new)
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
// PdfDocumentMeta (additive): glossary?: DocumentGlossary; level?: ReadingLevel

// src/types/vocab.ts (new)
export interface KnownWordRecord { lemma: string; source: 'reader' | 'import'; at: number; removedAt?: number }
export interface ReadingLevel { coverage: number; band: 'easy' | 'comfortable' | 'demanding'; computedAt: number; knownVersion: number; sampled: boolean; hardWords: string[] }
```

- **Legacy compatibility.** An entry without `contexts` reads its `contextSentence` as one context with `source: 'saved'` (offsets found by a case-insensitive search, `-1` meaning "no cloze"). Writes keep `contextSentence` equal to the primary context's sentence, so v0.11–v0.12 clients still see a sentence.
- **Known words** are stored as `settings['knownWords']: Record<lemma, KnownWordRecord>`. Removal sets `removedAt` instead of deleting, so sync can merge last-writer-wins per lemma without a new tombstone kind.
- **The desk-wide glossary** (terms marked *for all documents*) lives in `ReaderPreferences.glossary?: GlossaryTerm[]`, at most 200 terms.
- **Cloze rotation** (which context was shown last) is device-local: `settings['clozeRotation']: Record<vocabId, contextId>`. It isn't synced, so review never churns sync.

### 3.6 Storage, sync and backup

| Data | IndexedDB | Sync | Backup | Merge rule |
| --- | --- | --- | --- | --- |
| `VocabEntry.contexts` | `vocab` | Yes | Yes | Union by normalised sentence; keep `primary` and `manual` first, then newest, cut to 5 |
| Known words | `settings.knownWords` | Yes | Yes | Per lemma, newest `at` / `removedAt` wins |
| Document glossary | `documents` (`PdfDocumentMeta.glossary`) | Yes | Yes | Like `mergeInferredOutlines`: detected items from the newer algorithm, reader edits per term by `changedAt` |
| Desk-wide glossary | reader preferences | Yes | Yes | Preference merge (existing) |
| Reading level | `documents` (`PdfDocumentMeta.level`) | No (stripped from snapshots) | No | Recomputed locally |
| Word-mark and geometry caches | memory only | No | No | — |
| Cloze rotation | `settings.clozeRotation` | No | No | — |

- No IndexedDB version bump: every new field lives in an existing store or a new `settings` key. The `settings` key union in `db.ts` gains `'knownWords' | 'clozeRotation'`.
- The workspace snapshot stays at `version: 1` with optional additions (`data.knownWords?`), as Phase 20 did for `review`. Regression tests cover: a v0.11 snapshot into v0.13, a v0.13 snapshot into a v0.11 reader (unknown fields ignored, `contextSentence` still present), and a round trip.
- The paragraph translation cache key becomes `paragraph-v2` with a **glossary hash** element (§4.3). Old `paragraph-v1` entries are left to expire under the existing `CACHE_MAX_AGE`.

### 3.7 Performance budget

| Work | Where | Budget |
| --- | --- | --- |
| Page text model per page | idle slices | ≤ 8 ms per slice; a typical paper page ≤ 3 slices |
| Word marks per page | idle slice | ≤ 2 ms for 5,000 saved + known words (Map lookups) |
| Geometry per page | idle slice after text layer | ≤ 30 ranges measured per page |
| GlossLayer render | React | marks per page ≤ 60; memoised per page; no canvas work |
| Lazy chunks | network / SW cache | `wordTiers.json` ≤ 60 kB gzip; `tierMeanings.json` ≤ 160 kB gzip; Settings › Vocabulary ≤ 12 kB gzip; Glossary panel ≤ 10 kB gzip |
| Scroll frame | main thread | **zero** new work: marks are computed off the scroll path and positioned with the existing overlay CSS |

A long-document check (the 300-page fixture proposed in Phase 20 W3, built in this phase as test-only `tests/fixtures/longPaper.ts`) verifies idle work never produces a long task above 50 ms.

---

## 4. Workstreams

### W0 · Page text model and word geometry (foundation, no UI)

Everything in §3.2–§3.4. Deliverables:

- `pageText.ts`, `sentences.ts`, `tokens.ts`, `wordGeometry.ts`, `wordMarks.ts`, with `useWordMarks(windowId, docInstance, page)` exposing marks with rects to `GlossLayer`.
- `GlossLayer` refactor: render from word marks instead of filtering entries by page. With only saved words and today's settings, the output must be **pixel-identical** at the saved spot (a snapshot test proves it), plus first-occurrence glosses on other pages (D2).
- A **sentence corpus** test fixture: 200 sentences from real paper text (abbreviations, citations, decimals, equations inline, hyphenation across lines) with expected boundaries.

### W1 · Living contexts (F1, capture)

**Capture rules** (`contexts.ts`, pure, called from the vocabulary store):

| Trigger | Source | Condition |
| --- | --- | --- |
| Saving a word | `saved` | Always: becomes the primary context |
| Looking up an already saved word | `lookup` | The lookup's sentence differs from every kept context |
| A saved word's gloss is **seen** | `seen` | The gloss chip is fully on screen for `GLOSS_EXPOSURE_DWELL_MS` (1,500 ms) while the tab is visible (the existing exposure observer in `GlossLayer`), **and** the sentence differs from every kept context |
| *Add this sentence* in the card detail menu | `manual` | Chosen by the reader from the page selection |

- **Different sentence** means: after normalisation (case, whitespace, punctuation, digits folded), the Jaccard similarity of word sets with every kept context is below 0.8. This stops near-duplicates from the same paper's abstract and introduction.
- **Capacity:** 5. When full, a new `seen` or `lookup` context replaces the oldest `seen` or `lookup` one. `saved`, `manual` and `primary` contexts are never replaced automatically. If all five are protected, the new context is dropped.
- **At most one new context per word per document per day**, so a word repeated across one paper doesn't fill the card with it.
- Exposure counting (fading glosses) is unchanged: both behaviours share one observer callback.
- When glosses are off (**G** off), nothing is seen and nothing is captured. That's intended: capture follows what the reader actually sees.

### W2 · Cloze cards and the card detail (F1, review)

**Faces** (`chooseFace(entry, now, rotation)`, pure):

| Card state | Face |
| --- | --- |
| `new`, `learning` | Meaning (today's card) |
| `review`, `relearning`, with at least one context that has offsets | **Cloze** on two of every three reviews (`reps % 3 !== 0`), otherwise meaning |
| Preview mode (W5) | Meaning, no grade buttons |

Cloze context choice: the context shown least recently (device-local rotation), skipping contexts whose sentence is shorter than 6 words.

**Cloze layout** (inside the existing deck sheet, L4 modal, 560 px):

```
 ┌─ Review words ───────────────────────────── 3 of 12 ─┐   ← existing header and progress line
 │                                                       │
 │   “The results remain ⎽⎽⎽⎽⎽⎽⎽⎽⎽ across all five        │   serif --text-xl / --leading-xl, --ink
 │    random seeds, which suggests …”                    │   gap: inline-block, width = word in the same font
 │                       r · 9 letters                   │   sans --text-xs, --quiet, centred under the gap
 │                                                       │
 │   Attention Is All You Need · p. 7                    │   folio chip (existing), --muted
 │                                                       │
 │            [ Show answer  Space ]                     │   existing primary button
 └───────────────────────────────────────────────────────┘
```

- The **gap** is an inline box with square corners and a 1px `--cloze-gap-rule` bottom rule (`--quiet`: `--strong-line` misses 3:1 for a mark that carries meaning). Its width is the hidden word's own: the word sits inside the gap with `visibility: hidden` until revealed, so its length is an honest hint with no measuring (see `design/phase22/components/cloze.next.css`). The sentence is cut to at most 2 lines on either side of the gap with `…`.
- **Back:** the word appears in the gap in `--accent-ink`, the meaning card (today's back) follows below with a hairline between.
- **Typed answers** (Settings › Vocabulary, off by default): the gap becomes an `<input>` with the same width, `--inset` fill, no border except the bottom rule. **Enter** checks: exact surface form or any lemma candidate is *right*; edit distance 1 on words of 6 or more letters is *close*; anything else is *missed*. The suggested grade gets a 2px clay underline: right → Good, close → Hard, missed → Again. The reader still presses a grade. An empty **Enter** just reveals.
- **Keys:** unchanged (**Space**, **1–4**, **Ctrl/⌘ + Z**), plus **J** (jump to this context: close the deck, open the document if cached, land with the Phase 13 marker; if it isn't the active document, open it in a new tab) and **C** (next context, cloze face only, before revealing).

**Card detail in the Vocabulary list** (the existing row expands):

```
  robust  /rəʊˈbʌst/                         ✎  🗑
  稳健的；鲁棒的
  Seen in 3 places
  [Attention · p. 7 ★]  [ResNet · p. 2]  [Survey · p. 14]   ⋯
```

- *Seen in N places* with folio chips; the primary one carries the ribbon-notch glyph (`design/phase22/assets/glyphs/context-primary.svg`, `--context-primary-ink`). Hover shows the sentence in a tooltip-sized card (serif, `--text-sm`). Click jumps (as **J**). The chip menu (**⋯**, or right-click): *Make main context*, *Remove*, *Copy sentence*.

**A–Z groups and the thumb index** (when the sort is *Alphabetical*):

- Letter headings (sans `--text-xs`, `--quiet`, sticky inside the list), and on the right edge the `thumb-index` art as a jump bar: one cut per letter group present, the current group's cut in clay (Phase 21 brief §8). The bar is hidden below 280px panel width and when the list is shorter than its viewport.
- Typing a letter while the list has focus (not in the search field) jumps to that group.

**Motion (W2):**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Word into the gap | Reveal | `clip-path` inset, the existing `ink-stroke` keyframes | `--dur-3`, `--ease-enter` | Appears at once |
| Meaning below | Reveal | opacity + 6px rise (as today's flip) | `--dur-3`, `--ease-enter`, delayed by `--stagger` × 2 | Opacity only |
| Typed-answer verdict | Enter | opacity of the underline | `--dur-2` | Same |
| Context chip removal | Remove | `float-away` | `--dur-2` × `--exit-factor` | At once |
| Thumb-index cut | Scroll | `transform: translateX` of the clay cut between cuts | `--dur-2`, `--ease-standard` | At once |

**Accessibility:** the gap is a `span` with `role="img"` and `aria-label` "blank, 9 letters, starts with r"; the typed field's label says the same; the verdict is announced through the deck's live region; the thumb index is a `nav` of buttons labelled by letter.

### W3 · Known words and level-aware glosses (F2)

**Tier data** (`scripts/build-word-tiers.mjs`, run by hand; outputs committed):

- Input: ECDICT CSV (MIT). Output `wordTiers.json`: `{ v: 1, levels: ['cet4','cet6','ielts','toefl','gre'], words: { [lemma]: bitmask } }` for lemmas tagged at any level, plus frequency-band bits for untagged lemmas with `frq` rank ≤ 20,000 (so a reader can choose *above the 5,000 most common words* later without new data).
- Output `tierMeanings.json` (D3): `{ [lemma]: "稳健的" }`, the first sense of `translation`, part-of-speech prefixes removed, cut to 10 characters, only for lemmas above CET-4.
- The script prints counts and sizes and fails if a size budget (§3.7) is exceeded. `README` and a new `NOTICE` credit ECDICT.

**Settings › Vocabulary** (new lazy pane; D1):

| Group | Control | Default |
| --- | --- | --- |
| Review | *Type the answer on cloze cards* (switch) | Off |
| Glosses | *Suggest glosses for words above*: segmented *Off · CET-6 · IELTS · TOEFL · GRE* | Off |
| | *Treat words I've reviewed for months as known* (switch; FSRS stability ≥ 90 days) | On |
| Known words | *N known words* · **Import list…** · **Export** · **Clear…** (confirm dialog with Undo toast) | — |
| Reading level | *Show reading level for documents* (switch) | On |
| | *Comfortable from* slider 90–99 %, *Easy from* slider 95–100 % | 95 % / 98 % |

The existing Phase 12 *Fading glosses* switch stays under Ambience; the Vocabulary pane links to it with one line.

**On the page:**

| Mark | Style |
| --- | --- |
| Saved gloss (today) | Unchanged: serif label above the word, fading if enabled |
| **Suggested gloss** | 1px dotted underline in `--quiet` at 60% alpha; label in serif `--text-xs`, `--quiet`, 85% of the saved label's opacity. No chip background |
| Known word | Nothing |

- Suggested glosses render only when **G** is on *and* a tier is chosen. Turning a tier on while **G** is off shows a one-time hint toast: *Suggested glosses appear when inline glosses are on (G)*.
- **The lookup popover** for a suggested word shows the meaning from the existing route first (custom dictionary → core lexicon → online if enabled), falling back to the short meaning. Its footer has two equal ghost buttons: **Save word** (**S**) and **I know this** (**K**, D5). The existing popover actions stay.
- **I know this:** the label of every suggested gloss for that lemma on visible pages fades (`--dur-3`), and a pencil tick (a 12px `m-draw` stroke in `--quiet`) draws once beside the word, then fades with it. An undo toast says *Marked “stochastic” as known · Undo*. Known words also apply to saved words: a saved word marked known moves to the fading-gloss *hidden, peeks on hover* state rather than losing its card.
- **Import list:** TXT or CSV, one word per line (first column for CSV), lemmatised on import, with a summary dialog (*1,204 words, 37 not recognised*). Export writes the same format.

**Reading level** (`readingLevel.ts`):

- Coverage = known-token occurrences ÷ all Latin word-token occurrences, where *known* = known words ∪ lemmas at or below the chosen tier ∪ the 2,000 most frequent lemmas ∪ mature cards. Stop words and numbers are excluded from both counts. Without a tier chosen, the baseline tier is CET-4.
- Computed when the browser is idle, after the document has been open for 10 seconds, over every page (or 60 evenly spaced pages above 300 pages, `sampled: true`). Stored on the document meta with `knownVersion`; it's stale when the known set has changed by more than 2 % since, and is then recomputed on the next open.
- **Bands:** ≥ *Easy from* → *Easy*; ≥ *Comfortable from* → *Comfortable*; otherwise *Demanding*.
- **Where it shows:** Document details (inspector footer) and the welcome desk's recent cards (as a sans `--text-xs` line, *Comfortable*). Never as a number on the desk card; the number (*about 97 % of words known*) appears in Document details, always with *about*.

```
  Document details
  ───────────────────────────────────────
  Reading level   ────────●──   Comfortable          ← 120px hairline rule, clay tick at coverage
                  about 97% of words known             between 85% and 100%
  Words to know first  (12)      Preview them
  ablation · stochastic · heuristic · …               ← serif, --muted, each a lookup button
```

- **Words to know first:** up to 20 lemmas above the tier, not known, ordered by frequency in this document, then rarity. Each is a button that opens the lookup popover at the word's first occurrence (jumping there). **Preview them** opens the review deck in preview mode (W5).

**Motion (W3):**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Suggested glosses appearing | Page marks ready | opacity 0 → target | `--dur-3`, `--ease-standard`, no stagger | At once |
| Known word | *I know this* | opacity → 0 (gloss and underline) | `--dur-3 × --exit-factor`, `--ease-exit`, after the tick's draw and hold (delay `--dur-3 × 2`; ≈ 650 ms in all) | At once |
| Pencil tick | *I know this* | `m-draw` stroke | `--dur-3` | Not drawn |
| Reading-level tick | Value computed | `transform: translateX` from the rule's start | `--dur-4`, `--ease-enter`, once per document per session | At once |

**Accessibility:** suggested glosses are `aria-hidden` (like today's glosses) but the underlying text-layer word carries `aria-description` "suggested gloss: 稳健的" only when the reader enables *Settings › Vocabulary › Announce glosses* (default off, to avoid noise). The reading-level rule is a `meter` with min 85, max 100.

### W4 · Document glossary (F3)

**Detection** (`terms.ts`, pure, `TERMS_ALGORITHM = 1`):

| Pattern | Example | Captured |
| --- | --- | --- |
| Long form, then acronym in parentheses | `Large Language Model (LLM)` | term `LLM`, expansion `Large Language Model` |
| Acronym, then long form in parentheses | `LLM (large language model)` | same |
| Chinese long form with full-width parentheses | `大语言模型（LLM）` | term `LLM`, expansion `大语言模型` |
| `X, or Y,` / `X, i.e. Y` with an acronym | `RL, or reinforcement learning,` | term `RL`, expansion `reinforcement learning` |

- **Acronym check:** the initials of the long form's content words must match the acronym's letters in order (allowing a skipped stop word and a plural *s*), as in the Schwartz–Hearst algorithm. This removes most false positives (`(see §3)`, `(2019)`, `(p < 0.05)`).
- Detection runs over the page text model in idle slices, once per document per algorithm version, and stops at the *References* heading (from the inferred or PDF outline).
- **Uses:** each later occurrence of the term in the document becomes a `term` word mark.

**Glossary panel** (Outline tab → *Contents · Glossary*; D4):

```
  Contents · Glossary
  ───────────────────────────────────────────
  ⌕ Filter terms
  LLM     Large Language Model        大语言模型   p. 3      ← term: sans --text-sm 560
  RLHF    Reinforcement Learning       —           p. 5         expansion: serif --text-sm
          from Human Feedback                                  translation: serif, --muted
  attention                            注意力  ✎     p. 2       chip: folio chip
  ── detected · may be incomplete ──                          ← same note style as the inferred outline
  + Add term
```

- Rows show the term, expansion, translation (or `—`) and the first-definition folio chip. Hover reveals **✎** (edit) and **⋯** (*Use in all documents*, *Remove*). Detected rows that haven't been edited show the inferred-outline note once at the bottom.
- **Edit in place:** **✎** or double-click turns the row into three inline fields (term, expansion, translation); **Enter** saves, **Esc** cancels, **Tab** moves between fields.
- **+ Add term** opens the same inline fields at the top. **Add to glossary** in the selection popover pre-fills the term with the selection.
- The switcher remembers the last mode per document. The Glossary mode is hidden when a document has no terms and the reader added none; *Add to glossary* still works and reveals it.

**Term peek** (a new peek subject `{ kind: 'term', termId }` in `usePeekStore.ts`):

- On the page, term occurrences get a 1px dotted underline in `--quiet` **only while G is on**. Hovering an occurrence for `PEEK_HOVER_DELAY_MS` opens a small peek card (the existing peek material, 280px wide): term (sans), expansion (serif `--text-md`), translation (serif, `--muted`), *First defined on p. 3* as a folio link. With **G** off, hovering does nothing, so reading stays clean.
- Keys inside the card follow peek conventions: **Enter** jumps to the definition, **P** pins (pinned term cards obey the three-per-window limit), **Esc** closes, **E** edits the term in the Glossary panel.

**Translations follow the glossary:**

- `paragraphTranslation.ts`, the Lookup translation in `aiProvider.ts` and (Phase 25) Ask add a block to the system prompt only when the passage contains at least one term with a translation: `Use these term translations exactly: LLM → 大语言模型; attention → 注意力.` At most 40 terms, those present in the passage first, then the desk-wide glossary.
- Online machine translation (MyMemory) can't take a glossary; the result shows no note.
- The cache key includes `glossaryHash` = hash of the sorted `term → translation` pairs **present in that paragraph**, so editing an unrelated term doesn't invalidate a paragraph.
- **Using your glossary** appears as a quiet sans `--text-xs` line under an AI result that used it; clicking it opens the Glossary panel filtered to the terms used.
- **Changing a translation** marks cached Page bilingual paragraphs containing that term as *outdated* (a `--quiet` line *Glossary changed · Translate again*), without retranslating anything automatically.

**Motion (W4):**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Switcher underline | *Contents* ↔ *Glossary* | existing sliding indicator | `--dur-2` | At once |
| Panel content | Mode change | cross-fade | `--dur-2` | At once |
| Row into edit mode | ✎ | opacity of fields | `--dur-2` | At once |
| Term peek | Hover | existing `peek-fade` | existing | existing |
| *Outdated* line | Glossary change | opacity | `--dur-3` | At once |

### W5 · Preview mode and entry points

- **Preview mode** of the review deck: opened from *Words to know first* or a palette entry *Preview words in this document*. It shows meaning cards for up to 20 words (saved and not saved), each with **Save** (**S**) and **I know this** (**K**) instead of grades, and **→ / Space** for the next card. Nothing touches FSRS. The progress line and end state reuse the deck's.
- **Command palette** additions (*Actions* group): *Preview words in this document*, *Open glossary*, *Add selection to glossary*, *Suggested glosses: On/Off* (with the state tag), *Vocabulary settings*.
- **First-use hints** (the Phase 20 mechanism, one flag each, reset by *Show first steps again*):
  - The first time a cloze card appears: *A sentence you met this word in. Type or recall it, then Space.*
  - The first time a glossary term peek opens: *Terms come from the document. Press E to edit one.*
- **Shortcuts reference** (**?**) gains **K**, **S**, **C**, **J** in their contexts.

---

## 5. Design assets (`design/phase22/`, prepared before implementation)

The asset library is ready: see [design/phase22/README.md](../design/phase22/README.md) for placement, behaviour,
timing and integration targets, and `design/phase22/manifest.json` for the same in machine-readable form.

| Path | What it is |
| --- | --- |
| `mockups/index.html` | Review board in Paper, Sepia and Dark: icons, glyphs, artwork, animated art; cloze front, back and typed answer; context chips; saved, suggested and term marks on a page in each paper mode; the popover footer; the thumb index; reading level; Glossary panel (read, edit, empty); term peek; every motion with Replay, Slow ×4 and Reduced motion; the contrast report |
| `icons/` | `Cloze`, `WordContexts`, `GlossSuggest`, `WordKnown`, `ReadingLevel`, `Glossary` (IconNode source, SVGs, `createLucideIcon` exports) |
| `assets/glyphs/` | Main-context ribbon, pencil tick, thumb cut and level rule (the last two are references for CSS) |
| `assets/artwork/`, `assets/animated/` | `empty-glossary`, `spot-known-words`, `spot-words-first`, and its drawn twin `anim-words-first` |
| `tokens/phase22.next.css`, `tokens/contrast.md` | New tokens per theme and per paper mode; 47 contrast pairs, all passing |
| `motion/phase22.next.css` | All §4 motion with reduced-motion fallbacks (replaces the planned `motion/cloze-reveal.html`: the board's Motion section shows it) |
| `components/*.next.css` | Word marks, cloze, thumb index, level rule, glossary, each naming its `src/` target |
| `copy/strings.md`, `corpus/sentences.txt`, `corpus/terms.txt` | Still to write, with W0 (§9) |

`thumb-index` (reserved in the Phase 18 kit) is the source of the thumb cut. Three new margin drawings join the
Phase 17–18 family; no other illustration is unlocked.

--- | --- |
| `mockups/index.html` | Review board: cloze front/back and typed answer (three themes), card detail with contexts, A–Z thumb index, suggested vs saved glosses on a real paper page at 100 % and 150 %, the lookup popover footer, Document details with reading level, Glossary panel (read, edit, empty), term peek |
| `motion/cloze-reveal.html` | Frame strip of the gap fill and the meaning rise |
| `copy/strings.md` | Every new en / zh-CN string, reviewed before implementation (§9) |
| `corpus/sentences.txt`, `corpus/terms.txt` | The test corpora with expected results |

No new illustration. `thumb-index` (reserved) is the only kit asset this phase unlocks.

---

## 6. Order of work

| PR | Contents | Depends on | Size |
| --- | --- | --- | --- |
| A | **W0** page text model, sentences, tokens, geometry, word marks; `GlossLayer` refactor with pixel-identical saved glosses; long-document fixture | Phase 21 merged | M |
| B | **W1 + W2** contexts capture, cloze faces, card detail, A–Z thumb index | A | M |
| C | **W4** glossary detection, panel, term peek, prompt and cache-key changes | A | M |
| D | **W3** tier generator and data, Settings › Vocabulary, suggested glosses, known words, reading level | A, C (terms are exempt) | M–L |
| E | **W5** preview mode, palette, hints, shortcuts; snapshots; `0.13.0`; What's New; style guide v1.5 (word marks, cloze, glossary); `resolutions/22-*.md` | B, C, D | S |

B and C can be built in parallel after A. Each PR carries its own tests and en / zh-CN strings.

**Task breakdown:**

- **A:** `sentences.ts` + corpus test · `tokens.ts` · `pageText.ts` + LRU + idle scheduling · `wordGeometry.ts` (port `textReferences` line logic) · `wordMarks.ts` · `useWordMarks` · `GlossLayer` render path · saved-spot snapshot test · `longPaper.ts` fixture · long-task check.
- **B:** types + legacy read/write · `contexts.ts` · capture hooks in `useVocabStore` (save, lookup, exposure) · sync merge + backup tests · `chooseFace` · `ClozeCard` (gap measurement, typed answer, verdict) · deck keys **J**/**C** · VocabPanel contexts row + chip menu · A–Z grouping + thumb index · a11y labels.
- **C:** `terms.ts` + corpus test · glossary store + merge · `GlossaryPanel` (switcher, rows, inline edit, add) · selection popover *Add to glossary* · peek subject `term` + `TermPeek` · prompt block in three prompt builders · `paragraph-v2` key + per-paragraph glossary hash · *outdated* marking · *Using your glossary* line.
- **D:** `build-word-tiers.mjs` + committed outputs + NOTICE · `wordTiers.ts` lazy loader · `knownWords.ts` + store + sync · Settings › Vocabulary pane · suggested marks in `wordMarks` · popover footer + **K**/**S** · tick and fade · import/export dialogs · `readingLevel.ts` + scheduling + Document details + desk card line · *Words to know first*.
- **E:** preview mode · palette entries · hints · shortcuts table · snapshot additions · release tasks.

---

## 7. Dependencies

- **Incoming:** Phase 21 merged (it owns the kit assets and the About pane; `thumb-index` is reserved for this phase).
- **Outgoing:** Phase 23 uses the page text model (full-text index) and searches contexts and glossary terms. Phase 24 uses sentences (skim), the reading level (paper overview) and terms (overview counts). Phase 25 uses paragraphs and sentences (Ask retrieval) and the glossary in the Ask prompt.
- **Data contracts frozen at the end of this phase** (later phases depend on them): `PageTextModel`, `VocabContext`, `GlossaryTerm`, `ReadingLevel`, the `term` peek subject.

---

## 8. Acceptance criteria

1. Typecheck, all tests and build pass; main entry `< 500 kB`; entry CSS ≤ 132,960 B; each new lazy chunk within §3.7.
2. **Zero** extra `PdfPage` canvas draws with any combination of **G**, suggestions, glossary marks and fading glosses on (draw-count tests).
3. With only saved words and Phase 21 settings, the saved-spot gloss renders pixel-identically to v0.12 (snapshot), and the same word is glossed at its first occurrence on other pages and in other cached documents.
4. On the 300-page fixture, no idle task exceeds 50 ms, scrolling at fit width shows no long animation frames attributable to this phase, and marks for a newly visible page appear within 500 ms of its text layer.
5. A saved word met in a second document, with its gloss on screen for 1.5 s, gains a context; the same sentence again doesn't add one; a sixth context replaces the oldest automatic one and never a saved, manual or primary one.
6. Reviewing a card in `review` state shows a cloze on two of three reviews, rotating contexts; typed answers accept inflections; grades remain the reader's choice; **J** lands on the exact sentence with the landing marker.
7. With *IELTS* suggestions on, each above-tier, unknown, unsaved word with a meaning is glossed once per page; *I know this* removes it across all documents immediately, with Undo; saved words keep their own gloss style.
8. Reading level appears in Document details with *about* and on desk cards as a band; it's recomputed after a known-word import changes coverage.
9. `Large Language Model (LLM)` and `大语言模型（LLM）` are detected; `(2019)` and `(see §3)` aren't; editing a term's translation makes the next AI Lookup and Page bilingual translation of a passage containing it use that translation; cached paragraphs containing it are marked *outdated*; unrelated cached paragraphs aren't.
10. Sync between two profiles merges contexts, known words and glossary edits as specified in §3.6; v0.11 ↔ v0.13 snapshot imports pass.
11. Every new control is reachable by keyboard and labelled; en / zh-CN aligned with no Chinese full stops; three themes pass the contrast matrix for the new marks (suggested gloss label ≥ 4.5:1 against the page in Paper, Sepia and Dark paper modes).
12. No `android-port/` changes; no sound or speech features; no sample document.

## 9. Tests

| File | Covers |
| --- | --- |
| `phase22Sentences.test.ts` | Corpus boundaries, abbreviation guard, decimals, citations, CJK passthrough |
| `phase22PageText.test.ts` | Model from layout fixtures, noise skipping, LRU, idle slicing (fake clock) |
| `phase22WordMarks.test.ts` | Priority rules, first occurrence per page, saved-spot preservation, lemma matching, recompute without re-extraction |
| `phase22Geometry.test.tsx` | Range-to-rect mapping in four rotations (jsdom with stubbed rects), measured-token limit |
| `phase22GlossLayer.test.tsx` | Saved-spot snapshot identical to v0.12; suggested style; draw counts unchanged |
| `phase22Contexts.test.ts` | Capture triggers, similarity threshold, capacity and protection, one-per-document-per-day, legacy `contextSentence` round trip, deleted documents |
| `phase22Cloze.test.tsx` | Face choice, rotation, gap width and label, typed verdicts, keys **J** / **C**, reduced motion, live-region text |
| `phase22VocabList.test.tsx` | Context chips and menu, A–Z grouping, thumb-index jumps and letter typing |
| `phase22KnownWords.test.ts` | Import parsing and lemmatising, maturity rule, sync merge per lemma, Undo |
| `phase22Tiers.test.ts` | Loader, budget check of committed files, tier comparisons |
| `phase22ReadingLevel.test.ts` | Coverage arithmetic, sampling, bands and thresholds, staleness |
| `phase22Terms.test.ts` | Corpus detection (precision ≥ 0.9, recall ≥ 0.8 on `corpus/terms.txt`), References cut-off, merge with edits |
| `phase22Glossary.test.tsx` | Panel modes, inline edit keys, add from selection, term peek keys, G gating |
| `phase22GlossaryPrompts.test.ts` | Prompt block contents and limit, `paragraph-v2` keys, per-paragraph hash, *outdated* marking |
| `phase22Preview.test.tsx` | Preview deck flow, no FSRS writes, **S** / **K** |
| `phase10SyncMerge.test.ts`, `phase5Backup.test.ts` (extended) | New fields' merge rules; old ↔ new snapshots |
| Browser check (snapshot script) | Cloze, card detail, glossary panel, suggested glosses at 100 % / 150 % in three themes; CLS 0 while toggling **G** and suggestions |

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| Text-layer mapping drifts from the cleaned paragraph text (ligatures, hyphenation, NFKC) | Reuse `search.ts`'s grapheme-range mapping; a token that can't be located produces no mark rather than a misplaced one; tests on ligature and hyphenation fixtures |
| Glossing saved words everywhere (D2) feels busy on dense pages | First occurrence per page only; fading glosses still apply; the reader can keep **G** off; a page with more than 25 marks shows saved marks only |
| The short-meanings pack is wrong or too terse | It's only a fallback after the existing route; the lookup popover always shows the full route's meaning first; the pack is regenerated by script |
| Tier data assumes exam English | Import your own known-word list; tiers stay off by default |
| Term detection false positives | Initial-letter matching, References cut-off, *detected* label, one-click removal |
| Prompt changes alter translation quality | The glossary block is added only when relevant and is short; a fixture compares prompts before and after |
| Cache-key change makes old paragraph translations unreachable | Accepted: they were time-limited anyway; documented in What's New |

## 11. Non-goals

- CJK word tokens, Chinese known words or Chinese tiers;
- Generating contexts or example sentences with AI;
- FSRS parameter optimisation or new review statistics;
- A Library view, cross-document search (Phase 23) or margin notes (Phase 24);
- Any change to how the lamp, ruler or column view pick their targets;
- Phone-specific layouts and `android-port/`.

---

## Appendix A · New strings (excerpt; the full list is `design/phase22/copy/strings.md`)

| Key | en | zh-CN |
| --- | --- | --- |
| `vocab.seenIn` | Seen in {count} places | 在 {count} 处见过 |
| `vocab.makeMain` | Make main context | 设为主语境 |
| `review.clozeHint` | {letter} · {count} letters | {letter} · {count} 个字母 |
| `review.clozeBlank` | Blank, {count} letters, starts with {letter} | 空格，{count} 个字母，首字母 {letter} |
| `review.typeAnswer` | Type the answer | 输入答案 |
| `review.nextContext` | Another sentence | 换一个句子 |
| `gloss.knowThis` | I know this | 我认识 |
| `gloss.markedKnown` | Marked “{word}” as known | 已将“{word}”标为认识 |
| `prefs.category.vocabulary` | Vocabulary | 生词 |
| `prefs.suggestAbove` | Suggest glosses for words above | 为以下水平以上的词提供注音 |
| `level.comfortable` | Comfortable | 适中 |
| `level.easy` | Easy | 轻松 |
| `level.demanding` | Demanding | 吃力 |
| `level.coverage` | about {percent} of words known | 约 {percent} 的词已认识 |
| `level.wordsFirst` | Words to know first | 先认识这些词 |
| `level.preview` | Preview them | 预习 |
| `glossary.tab` | Glossary | 术语 |
| `glossary.detected` | Detected · may be incomplete | 自动识别 · 可能不完整 |
| `glossary.add` | Add term | 添加术语 |
| `glossary.addSelection` | Add to glossary | 加入术语表 |
| `glossary.firstDefined` | First defined on p. {page} | 首次定义于第 {page} 页 |
| `glossary.used` | Using your glossary | 已按你的术语表翻译 |
| `glossary.outdated` | Glossary changed · Translate again | 术语表已更改 · 重新翻译 |
