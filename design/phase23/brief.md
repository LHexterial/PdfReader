# Phase 23 implementation brief: a library that remembers (v0.14.0)

**Status:** ready for delegation, 2026-12-14. Nothing is built yet. Phase 23 starts only after Phase 22 has closed (its WP11 merged and reviewed).
**Fix-up:** after the lead's review on 2026-12-17, [`fixup.md`](fixup.md) adds rulings R33–R43 and work orders FX0–FX3. Where they disagree with this brief, the fix-up wins.
**Target release:** v0.14.0
**Author role:** design and technical lead. Agents implement the work. The lead then reviews the result against this brief.
**Companion files:**
- [`work-orders.md`](work-orders.md): one self-contained work order (WP) per agent.
- [`delegation.md`](delegation.md): the order to hand them out in, branches, merge rules, and the prompt for each agent.
- [`copy/strings.md`](copy/strings.md): every new en / zh-CN string, already written. Agents don't write copy.
- [`README.md`](README.md) and [`manifest.json`](manifest.json): the design kit (icons, art, tokens, component CSS, motion) and how to use it.
- [`plans/23-phase23-library-and-desk-search.md`](../../plans/23-phase23-library-and-desk-search.md): the feature plan. This brief turns it into work packages.

> **Agents: read in this order.**
> 1. This brief, all of it. §2 settles where the plan, the kit and the code disagree. §4 has the rules every work order must follow.
> 2. Your work order in [`work-orders.md`](work-orders.md), plus the work orders you depend on.
> 3. The plan sections your work order cites. Read the plan for **what** a feature does. Where the plan and this brief disagree, **this brief wins** (§2).
> 4. Kit [`README.md`](README.md) §2–§6 and the `components/*.next.css` file for your surface. Open the review board (§9) and keep it beside the app.
> 5. [Style guide](../STYLE_GUIDE.md) §0 (quick rules), §4.5 (stable layout), §6.3 (stacking), §7 (icons), §9 (illustration), §10.4 (popovers), §12 (motion), §13 (copy), §14 (accessibility), §17 (definition of done).
>
> When this brief and the code disagree, the code wins for **token values and existing APIs**, and this brief wins for **placement, behaviour and copy**. Report every disagreement in your evidence notes (§7). Don't guess.

---

## 1. Purpose and scope

Phase 23 gives every document a place and makes everything the reader wrote findable again. Two features share one new foundation:

| Feature | In one sentence | Plan |
| --- | --- | --- |
| **Foundation: search tokens, full-text index, catalogue** | The app keeps a local index of every cached document's text and an in-memory catalogue of everything the reader wrote, and ranks both with one query engine | §3.3–§3.5, W0 |
| **F4 The Library** | Every document (on this device or not) as a card with progress, time read, counts and level; pins, collections, sort, filters, a reading log, and a way back for files that aren't here | W1 |
| **F5 Search the whole desk** | `Ctrl/⌘ + Shift + F` searches notes, words, terms, bookmarks, headings, names and full text across documents, with a preview and exact landing | W2 |
| Release | Shortcuts, hints, What's New, style guide v1.7 | W3 |

**Direction** (plan §1). *Everything you've read is one step away, and everything you wrote about it can be found again.* The desk stays calm: the Library is one step further and never in the way. The Library is honest about this device: it always says what's here, what isn't, and how to bring it back. In search, **your words come first**: what the reader wrote ranks above what the author wrote.

**Owner decisions that bind this phase** (don't reopen them):
- No sound, ambience or speech features of any kind.
- Android is on hold. Nothing touches `android-port/`. Design for desktop (keyboard, pointer, wide and split windows). Keep the mobile web layout from regressing: ≤ 760px gets the simple fallbacks each work order names.
- No built-in sample document. Onboarding stays the short First steps card. Phase 23 adds two one-time hints, not a tour.
- Plan decisions D1–D8 stand as written. D1 is refined by R1 and D4 by R24.

**Non-goals** (plan §11): syncing reading sessions or the index; OCR; semantic or embedding search; smart collections or saved searches; importing other apps' libraries; *Cite this paper* (Phase 24); phone layouts.

## 2. Rulings: where the plan, the kit and the code disagree

The plan was written before the kit was drawn, and both were written before this survey of the code. These rulings are final for implementation. **An agent who follows the plan where a ruling says otherwise has made a deviation.**

### 2.1 The desk and the Library

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R1 | Desk recents | "One row of cards, 3–6 on desktop widths" | The desk keeps its **rows** (`.recent-row`), capped at **5**. With ≥ 4 documents, the heading's count becomes the link `library.link` (kit `desk-link.next.css`). With ≤ 3 the desk is unchanged (snapshot). When the desk filter matches more than 5, a line `library.moreInLibrary` under the list opens the Library with the query already in its search field | Recents are rows today, not cards. A card row would redesign the desk, which plan §1.1 rules out |
| R2 | Desk ↔ Library | A "content swap" with "the header search field in place" | `WelcomeScreen` renders the lazy `LibraryView` **in place of** its desk content, inside the same welcome card. There's no route and no shared element. The incoming view fades in (kit `.library-view[data-state="entering"]`), and the outgoing one is removed at once. **← Desk**, `Esc` (once selection and search are clear) and opening a document return to the desk | The desk and Library search fields do different things. A morph between them would promise a continuity that isn't there |
| R3 | Hero | "≥ 760px wide, with ≥ 1 document" | The hero shelf shows on the **All** tab only, at ≥ 760px, with ≥ 1 document. Collection and Pinned tabs have no hero. An empty collection shows `EmptyCollectionIllustration` instead | One drawing per view (style guide §9) |
| R4 | `anim-shelf-arrange` | Plays the first time the library holds ≥ 3 documents | **Superseded** by the kit's `anim-library-shelf` (exported as `ornaments/art/library-shelf.svg`), which is drawn from `hero-library-shelf`'s own geometry, so the still and the animation are one drawing. It plays once ever (ornament memory id `library-shelf`), the first time the Library opens with ≥ 3 documents. Every other mount passes `still` | The Phase 18 animation is a different shelf, and would jump to the hero at its last frame. WP11's resolution updates the Phase 21 disposition table |
| R5 | Card → reader transition | A new View Transition, plus a frame strip `motion/library-open.html` | **Reuse the desk's.** Library cards render the same `.recent-thumb[data-document-id]` as desk rows, so `deskCommit` in `App.tsx` finds them and runs the existing `lexipdf-doc-hero` transition with its existing fallbacks. No new transition code. No frame strip | It already exists and is tested. A second one would double the risk for the same effect |
| R6 | Pin mark | ◆ glyph; `ribbon-drop` motif at 12px when pinned | The kit's **lozenge**, `pin-lozenge.svg` (10 × 10, `--pin-ink`), with the kit's `.library-pin` set/leave motion. It's not a ribbon, because ribbons mean bookmarks, and not a pushpin, because pushpins mean pinned peeks | Each mark keeps one meaning across the app |
| R7 | Finished mark | Not specified | `welcome.finished` with a small ink check (`Check` at `--icon-sm`, `currentColor`), **never clay**. The lozenge is the card's one clay mark | One clay touch per card |
| R8 | `finishedAt` | Written where Phase 21 detects a first finish | Phase 21 stores the finish as `ReadingSession.finishedDocument`, which is device-local and pruned to the newest 200 sessions. Add `PdfDocumentMeta.finishedAt`. WP1 writes it (only if absent) when a session is stored with `finishedDocument: true`. *Finished* = `finishedAt` set, **or** any stored session with `finishedDocument`, **or** progress ≥ 98 %. Merge: the earlier value wins | Finishing should sync, and the session flag can't |
| R9 | Card reflow | FLIP with `--dur-3`, `float-away` for leaving cards, stagger 8 | `useFlipItems(listRef, order, 2, true)` from `src/utils/slidingIndicator.ts`: staying cards translate over `--dur-2`, new ones rise in. Cards that leave a filtered or sorted list are **removed at once**. Only a removal (R10) floats away. Only mounted (visible) cards animate | That's the existing primitive and its timing. Leaving cards animating under a moving list reads as noise |
| R10 | Removal | "The existing removal, with its Undo toast" | `removeRecent` deletes at once and has **no** Undo today. Add **deferred removal** (`src/store/pendingRemoval.ts`, WP4). The card floats away and the toast `library.removed` offers `history.undo` (via `showToast` with `action`). The delete runs when the toast closes or the next removal starts. If the page closes first, the document stays: nothing is lost. The desk's ✕ uses the same helper. The menu item `library.menu.remove` has **no ellipsis**, because no dialog opens | The plan assumed an Undo that doesn't exist. Deleting first and restoring later would have to rebuild blobs and annotations |
| R11 | Reading log | An inline expansion under the card | An **anchored popover** from the card menu (kit `.reading-log`). On windows ≤ 760px it's the existing bottom sheet | An expansion inside a windowed list changes row heights and shifts every card below it |
| R12 | Library keys | Global keys in the view | The Library handles its keys on its own root element and calls `preventDefault()`, so `getReaderShortcut` (which returns early on `defaultPrevented`) never sees them. `[` / `]` move between collection tabs only while focus is inside the Library | `[` / `]` are previous and next page in the reader |

### 2.2 Data

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R13 | Collections list storage | `ReaderPreferences.collections` | Its own settings key **`libraryCollections`** (a map by id) and its own snapshot field **`data.collections?`**, merged per id by `updatedAt`, with `removedAt` as a soft delete. `ReaderPreferences.library` (sort and view) stays a preference | Reader preferences merge as one value by `exportedAt`. A rename on one device would wipe a new collection on another |
| R14 | Document meta merge | `pinned` by `pinnedAt`, `collections` by `collectionsUpdatedAt` | `mergeDocument` takes a whole winner by `lastOpenedAt` today. WP1 merges the new fields **per field** on top of the winner: `pinned` / `pinnedAt` by `pinnedAt`; `collections` by `collectionsUpdatedAt`; `finishedAt` and `addedAt` by the earlier value. `keepCached` is **stripped** from snapshots and backups, and an import keeps this device's value | Otherwise opening a document on one device would undo a pin made on another |
| R15 | Date added | A sort option with no source field | New `PdfDocumentMeta.addedAt`, written on the first save of a document id and never overwritten. Readers fall back to `lastOpenedAt` when it's absent | The sort needs a value. Older documents get a reasonable one without a migration |
| R16 | Keep on this device | Kept documents are skipped by eviction | `enforceBlobBudget` (`db.ts`) evicts unkept documents first, oldest `lastOpenedAt` first. Only if kept documents alone still exceed the budget does it evict kept ones, oldest first. `readerStorage` then emits `keptEvicted(ids)` through a small listener API (WP1), and WP8 shows `library.keptEvicted` | The plan's rule, with an observable signal instead of a toast inside the storage layer |
| R17 | Index eviction | "Evicted together with its PDF" | Every path that deletes a blob (eviction, removal, *Remove from this device*) deletes the `textIndex` record **in the same transaction**. WP1 widens those transactions to include `textIndex` | One code path, no orphaned index records |
| R18 | Search tokenizer name | `tokenize()` in `src/core/search/tokenize.ts` | Phase 22 already exports `tokenize(text, sentences)` from `src/core/text/tokens.ts`. The search tokenizer is **`searchTokens(text, field)`**. It reuses `getLemmaCandidates` (`src/core/text/lemmatizer.ts`) and `TextSegmenter`, so lemmas agree with word marks. WP1 writes it and freezes its output (plan §7) | No two functions called `tokenize` with different meanings |
| R19 | Full-text scoring | BM25 per field | Page-level postings have no term frequency. Full text uses BM25 with **tf = 1 per page**, with length normalisation from `pageLengths`. The snippet stage then reads the candidate pages' text, checks every word and phrase, and drops pages without a verified match | The format stays small (plan §3.3). Verification keeps Han bigram and lemma noise out of results |

### 2.3 Search

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R20 | Preview crop | `peekRender` crop for cached documents | `peekRender` needs a loaded PDF.js document. Documents **open in a tab** (any window) get the crop. Other cached documents show the matched page's text in serif, from the index. Uncached ones show the snippet, `search.notHere` and the crosshatch strip. Previewing never loads a PDF | Loading a document to preview a result would cost more than opening it |
| R21 | Palette size | 880px in desk scopes, preview at ≥ 1100px | As the plan. The *Commands* scope stays **exactly** as today, at 640px. The width swaps at once on a scope change and is never animated. Kit `desk-search.next.css` Part A | Nothing moves under the pointer |
| R22 | Scope chips | "Tab cycles scope chips" | `role="radiogroup"` with radios at `tabindex="-1"`. **Tab / Shift + Tab** in the input change scope; a click works too; ↑ ↓ stay with the results. The change is announced with `search.scopeAnnounce` | One focus stop. Arrow keys keep meaning "results" |
| R23 | *This document* scope | Not specified | Uses the existing `searchDocument` (`src/core/pdf/search.ts`) on the active document, results as rows with page folios. The chip is hidden when no document is open | It already finds every occurrence, with positions, and needs no index |
| R24 | Shortcuts | D4: `L` on the desk; D5: `Ctrl/⌘ + Shift + F`; `Ctrl/⌘ + F` escalates | **L** opens the Library only while the welcome desk is the active view and focus isn't in a text field. With a document active, **L** stays *lamp*. `Ctrl/⌘ + Shift + F` opens desk search in *Everything* from anywhere except an open dialog. **`Ctrl/⌘ + F`:** the first press focuses and selects document search (as today); a second press while document search is focused opens desk search in *Everything* with that query | Keeps every existing key's meaning |
| R25 | Recent searches | The last 8 desk queries | localStorage `lexipdf-desk-searches`, 8 entries, desk scopes only (never *Commands*). A query is stored when a result is opened or copied, not on every keystroke | Half-typed queries would fill the list |

### 2.4 Kit, copy and release

| # | Topic | Plan says | Ruling | Why |
| --- | --- | --- | --- | --- |
| R26 | Empty collection art | `spot-parallel` at 64px | The kit's `EmptyCollectionIllustration` at 132 × 99 in the Library panel | Kit |
| R27 | Cache use | Shown on hover of *Not on this device* | When the *Not on this device* filter is pressed, the toolbar's right-hand text shows `library.cacheUse` **in place of** `library.count`. It's not shown on hover | Hover-only text is unreachable by keyboard and touch |
| R28 | Indexing status art | `loop-writing` at 16px | As the plan, at 16px in the full-text group header, looping only while work runs. Settings › Reading shows the kit's `spot-text-index` above the switch (120 × 90) | Kit |
| R29 | First-use hints | W3 | Rendered by the surface owners through `useOnceHint` (Phase 22). WP1 adds the ids `'library' \| 'desk-search'`. WP6 shows `library.hint` the first time the Library opens with ≥ 1 document. WP9 shows `search.hint` the first time a desk scope opens | Same pattern as Phase 22 R21 |
| R30 | Style guide version | "v1.6" | **v1.7**. Phase 22 shipped v1.6 | — |
| R31 | `crosshatch` motif | "Unlocked" | Exported as a **lazy** motif, `src/components/ornaments/motifs/crosshatch.css`, imported only by the Library and the desk-search preview. It's never in entry CSS | Same as the other motifs |
| R32 | *Cite this paper* | In the card menu once Phase 24 ships | Not built. No placeholder item | Phase 24 |

## 3. Architecture

### 3.1 Module map and owners

`NEW` files are created by the named work order. `CHANGED` files are edited only by the named work order (§5.3 lists the few exceptions). "Stub" means WP1 creates the file with its final props, returning `null` or a minimal fallback, and the named order replaces the body.

```
src/types/
  pdf.ts               CHANGED  WP1  PdfDocumentMeta.pinned?, pinnedAt?, collections?, collectionsUpdatedAt?, keepCached?,
                                     finishedAt?, addedAt?; ReaderPreferences.library?, indexFullText?
  library.ts           NEW      WP1  LibraryCollection, LibrarySort, LibraryFilter, LibraryPreferences, LibraryCardModel, ReadingLogEntry
  search.ts            NEW      WP1  SearchField, SearchToken, CatalogueKind, CatalogueRecord, DeskScope, DeskQuery, DeskResult,
                                     DeskGroup, FullTextHit, TextIndexRecord, TEXT_INDEX_ALGORITHM, IndexProgress,
                                     CatalogueEngine, FullTextEngine
  backup.ts            CHANGED  WP1  data.collections?
src/App.tsx            CHANGED  WP1  mounts <DeskRuntime /> once (lazy, idle); registers its palette opener with deskSearchView
src/core/search/
  tokenize.ts          NEW      WP1  searchTokens (R18), frozen output
  textIndex.ts         NEW      WP2  encode / decode, caps, partial records (pure)
  textIndexWorker.ts   NEW      WP2  module worker: tokens, postings, gzip
  textIndexer.ts       NEW      WP2  scheduler: which document, when, pause / resume
  textIndexClient.ts   NEW      WP2  implements FullTextEngine (candidates, verified snippets, status)
  catalogue.ts         NEW      WP3  implements CatalogueEngine (build, incremental updates, release)
  query.ts             NEW      WP3  parse, BM25, boosts, phrases, prefix, snippets (pure)
  deskSearch.ts        NEW      WP5  facade: scope → groups, from the two engines and searchDocument
  recentSearches.ts    NEW      WP5  R25
src/core/library/
  mergeLibrary.ts      NEW      WP1  mergeLibraryMeta, mergeCollections (pure)
  libraryModel.ts      NEW      WP4  cards from documents, sessions, vocab, annotations; sort; filter (pure)
  collections.ts       NEW      WP4  create, rename, move, delete, assign, caps (pure)
  reattach.ts          NEW      WP4  hash check and blob re-attach for a ghost document
src/core/storage/
  db.ts                CHANGED  WP1  DB v5 textIndex store + textIndexStorage; 'libraryCollections' key + collectionsStorage;
                                     keepCached eviction (R16); coupled index deletion (R17); keptEvicted listeners; addedAt (R15)
  syncMerge.ts         CHANGED  WP1  field-level meta merge (R14); collections merge (R13); strip keepCached
  backup.ts            CHANGED  WP1  data.collections; keepCached excluded; import keeps the local keepCached
src/store/
  libraryView.ts       NEW      WP1  entry seam: openLibrary, closeLibrary, useLibraryRoute
  deskSearchView.ts    NEW      WP1  entry seam: openDeskSearch, registerPaletteOpener, takeDeskSearchRequest
  onceHints.ts         CHANGED  WP1  ids 'library' | 'desk-search' (R29)
  useReaderStore.tsx, readerState.ts  CHANGED  WP1  patchDocumentMeta accepts the new meta fields
  useReadingSessionStore.tsx          CHANGED  WP1  writes finishedAt (R8)
  useLibrary.ts        NEW      WP4  view state and actions (tab, sort, filters, query, selection, view; pin, assign, keep)
  pendingRemoval.ts    NEW      WP4  deferred removal with Undo (R10)
  useDeskSearch.ts     NEW      WP5  query state, debounce, cancellation, readiness, Show all
src/components/library/
  DeskRuntime.tsx      NEW      WP1  lazy host rendering the two runtimes below
  IndexerRuntime.tsx   stub     WP1 → WP2  drives textIndexer from app state
  CacheNotices.tsx     stub     WP1 → WP8  keptEvicted toast
  LibraryView.tsx      NEW      WP6  (lazy) the view: header, hero, tabs slot, toolbar, windowed list / grid
  LibraryCard.tsx      NEW      WP6
  ReadingLog.tsx       NEW      WP6
  library.css          NEW      WP6  kit library-view + library-card (minus the parts below), lazy
  CollectionTabs.tsx   stub     WP1 → WP7  (stub renders the All tab only)
  CollectionsPopover.tsx stub   WP1 → WP7
  CollectionTabs.css   NEW      WP7  kit collection-tabs + .collections-popover, lazy
  LibraryCardDrop.tsx  stub     WP1 → WP8  drop target, Open file… flow, different-file dialog
  LibraryCardDrop.css  NEW      WP8  .library-card-crops, lazy
src/components/layout/
  WelcomeScreen.tsx    CHANGED  WP6  link, 5-row cap, more line, deferred ✕, renders LibraryView; WP10 adds L (wave 4)
  CommandPalette.tsx   CHANGED  WP9  scopes, desk groups, preview column
  CommandPalette.css   CHANGED  WP9  kit desk-search Part A
  DeskSearchResults.tsx NEW     WP9  (lazy) rows, groups, preview
  deskSearch.css       NEW      WP9  kit desk-search Part B, lazy
  shellActions.tsx     CHANGED  WP9  palette commands: Search everything, Open library, Library › each collection
  SettingsDialog.tsx   CHANGED  WP2  Settings › Reading › Search index
  ShortcutsModal.tsx   CHANGED  WP10
src/utils/shortcuts.ts, src/store/useReaderShortcuts.ts  CHANGED  WP10  Ctrl/⌘ + Shift + F, Ctrl/⌘ + F escalation
src/styles/app.css     CHANGED  WP6  kit desk-link.next.css only
src/styles/tokens.css, src/i18n/*, src/components/icons/*, src/components/ornaments/art/*,
src/components/ornaments/motifs/crosshatch.css  CHANGED/NEW  WP0
tests/fixtures/library200.ts  NEW  WP3  200 documents, 10,000 notes, 5,000 words (shared by WP3, WP5, WP6)
```

### 3.2 The seams (contracts frozen by WP1)

Parallel work is possible because engines and surfaces meet only through these contracts. WP1 builds them first, and everyone codes against them. Changing a contract after WP1 merges needs the owner's agreement, recorded under **Open questions**.

**Document and library types.**

```ts
// src/types/pdf.ts — PdfDocumentMeta (additive)
pinned?: boolean;
pinnedAt?: number;              // set on pin and on unpin; merge key (R14)
collections?: string[];         // collection ids, ≤ 12, no duplicates
collectionsUpdatedAt?: number;  // merge key for the whole array (R14)
keepCached?: boolean;           // device-local; never in snapshots or backups
finishedAt?: number;            // first finish (R8); earlier wins
addedAt?: number;               // first save of this id (R15); earlier wins
// ReaderPreferences (additive)
library?: LibraryPreferences;
indexFullText?: boolean;        // D2; absent = true

// src/types/library.ts
export type LibrarySort = 'recent' | 'progress' | 'time' | 'name' | 'due' | 'added';
export type LibraryFilter = 'in-progress' | 'finished' | 'not-here';
export interface LibraryPreferences { sort: LibrarySort; view: 'list' | 'grid' }   // default { sort: 'recent', view: 'list' }
export interface LibraryCollection {
  id: string;                   // 'c_' + 10 base36 chars
  name: string;                 // trimmed, 1–40 characters, unique case-insensitively among live collections
  order: number;
  createdAt: number;
  updatedAt: number;
  removedAt?: number;           // soft delete (R13); kept 90 days, then dropped by the merge
}
export interface ReadingLogEntry { startedAt: number; activeSeconds: number; pages: number }
export interface LibraryCardModel {
  meta: PdfDocumentMeta;
  cached: boolean;              // a blob is on this device
  progress: number;             // 0–1, from lastPage / numPages
  finished: boolean;            // R8
  secondsOnDevice: number;      // sum of ReadingSession.activeSeconds for this id
  lastReadAt: number;           // lastOpenedAt
  addedAt: number;              // addedAt ?? lastOpenedAt
  notes: number;                // annotations of this document
  words: number;                // vocab entries whose primary context is in this document
  due: number;                  // of those, due now
  collections: string[];        // live ids only (removed ids dropped)
}
```

**Search types.**

```ts
// src/types/search.ts
export const TEXT_INDEX_ALGORITHM = 1;
export type SearchField = 'name' | 'heading' | 'note' | 'quote' | 'word' | 'context' | 'term' | 'bookmark' | 'text';
export interface SearchToken { term: string; start: number; end: number; lemma?: string; han?: boolean }
export type CatalogueKind = 'note' | 'highlight' | 'word' | 'context' | 'term' | 'bookmark' | 'heading' | 'document';
export interface CatalogueRecord {
  id: string;                   // `${kind}:${source id}[:${n}]`, stable across rebuilds
  kind: CatalogueKind;
  documentId?: string;          // absent for desk-wide terms and words without a document
  page?: number;
  rect?: [number, number, number, number];   // page-relative 0–1, for the landing marker
  fields: Partial<Record<SearchField, string>>;
  colour?: string;              // highlight colour token name, for the row dot
  updatedAt: number;
}
export type DeskScope = 'commands' | 'everything' | 'document' | 'notes' | 'words' | 'full-text';
export interface DeskQuery { text: string; scope: DeskScope; activeDocumentId?: string; limitPerGroup?: number }
export interface DeskResult {
  key: string;
  kind: CatalogueKind | 'text' | 'match';    // 'match' = This document scope
  documentId?: string;
  documentName?: string;
  page?: number;
  rect?: [number, number, number, number];
  snippet: string;              // plain text, ≤ 160 characters
  marks: [number, number][];    // ranges in snippet to wrap in <mark>
  secondary?: string;           // a note's comment or a word's meaning
  colour?: string;
  cached: boolean;
  score: number;
}
export interface DeskGroup { id: 'notes' | 'words' | 'terms' | 'bookmarks' | 'headings' | 'documents' | 'full-text' | 'document'; total: number; results: DeskResult[] }
export interface FullTextHit { documentId: string; page: number; score: number; snippet: string; marks: [number, number][] }
export interface IndexProgress { done: number; total: number; running: boolean; enabled: boolean; partial: string[]; bytes: number }
export interface TextIndexRecord {      // exactly plan §3.3, plus `partial`
  documentId: string; algorithm: number; pdfHash: string; pages: number; builtAt: number;
  postings: Uint8Array; vocabulary: string[]; pageLengths: Uint16Array; texts: Blob;
  partial?: { indexedPages: number };
}
export interface CatalogueEngine {
  ready(): Promise<void>;                                            // builds on first call, in idle slices
  search(text: string, kinds: readonly CatalogueKind[], limit: number, signal?: AbortSignal): Promise<DeskResult[]>;
  byDocument(text: string, signal?: AbortSignal): Promise<Map<string, DeskResult>>;   // best hit per document (Library search)
  release(): void;                                                   // schedules the 5-minute release (plan §3.4)
}
export interface FullTextEngine {
  search(text: string, limit: number, signal?: AbortSignal): Promise<{ hits: FullTextHit[]; total: number; documents: number }>;
  pageText(documentId: string, page: number): Promise<string | undefined>;   // for the preview (R20)
  progress(): IndexProgress;
  subscribe(listener: () => void): () => void;
}
```

**The search tokenizer.** `searchTokens(text: string, field: SearchField): SearchToken[]` (WP1, R18). Latin words are NFKC-normalised and lower-cased, with `lemma` from `getLemmaCandidates()[0]` when it differs. Han runs become overlapping bigrams (a single character when the run is one character), with `han: true`. Digit runs are one token. Pinyin initials are added only for `name` and `heading`, using `pinyinInitial` from `src/utils/fuzzyMatch.ts` (the palette's helper). Its output for the fixture in `tests/phase23Tokenize.test.ts` is frozen at the end of this phase (plan §7).

**Entry seams** (both are tiny and live in the entry chunk):

```ts
// src/store/libraryView.ts
export function openLibrary(options?: { collection?: string; query?: string }): void;
export function closeLibrary(): void;
export function useLibraryRoute(): { open: boolean; collection?: string; query?: string; nonce: number };

// src/store/deskSearchView.ts
export function openDeskSearch(options: { scope: Exclude<DeskScope, 'commands'>; query?: string }): void;
export function registerPaletteOpener(open: () => void): () => void;      // App.tsx registers openCommandPalette
export function takeDeskSearchRequest(): { scope: DeskScope; query: string } | undefined;   // CommandPalette reads it once on open
```

**Storage accessors** (WP1, `db.ts`):

```ts
export const textIndexStorage: {
  get(documentId: string): Promise<TextIndexRecord | undefined>;
  put(record: TextIndexRecord): Promise<void>;          // rejects past the per-record and total caps (plan §3.3)
  delete(documentId: string): Promise<void>;
  clear(): Promise<void>;                               // Remove index
  sizes(): Promise<{ count: number; bytes: number; partial: string[] }>;
  ids(): Promise<string[]>;
};
export const collectionsStorage: { get(): Promise<Record<string, LibraryCollection>>; put(map: Record<string, LibraryCollection>): Promise<void> };
export function onKeptEvicted(listener: (ids: string[]) => void): () => void;   // R16
```

**Reader store.** `patchDocumentMeta(documentId, patch)` (Phase 22) accepts `pinned`, `pinnedAt`, `collections`, `collectionsUpdatedAt`, `keepCached` and `finishedAt` too. It updates open documents, the recents list and IndexedDB through the existing queued write path. Library actions (WP4) call only this.

### 3.3 Data flow

```
 documents + blobs (db) ─┐
 reading sessions ───────┼─► libraryModel (WP4) ─► useLibrary (WP4) ─► LibraryView / LibraryCard (WP6)
 annotations, vocab ─────┘                              │  ▲                 │  ├─ CollectionTabs, CollectionsPopover (WP7)
 collectionsStorage (WP1) ─► collections (WP4) ─────────┘  │                 │  └─ LibraryCardDrop (WP8) ─► reattach (WP4)
                                                           └─ catalogue.byDocument (Library search)
 page text model (Phase 22) ─► textIndexer (WP2) ─► worker (WP2) ─► textIndexStorage (WP1)
 stores (annotations, vocab, glossary, bookmarks, outlines, documents) ─► catalogue (WP3)
 catalogue (WP3) + textIndexClient (WP2) + searchDocument ─► deskSearch (WP5) ─► useDeskSearch (WP5) ─► DeskSearchResults (WP9)
 enforceBlobBudget (WP1) ─► onKeptEvicted ─► CacheNotices (WP8)
```

### 3.4 Storage, sync and backup

As plan §3.6, with R13–R17. **IndexedDB goes to version 5** (a new `textIndex` store, key `documentId`, nothing migrated). The workspace snapshot stays at `version: 1`, and new fields are optional. WP1 implements and tests every row. Feature work orders only call the accessors.

| Data | Where | Sync | Backup | Merge |
| --- | --- | --- | --- | --- |
| `pinned`, `pinnedAt` | `documents` | yes | yes | By `pinnedAt` |
| `collections`, `collectionsUpdatedAt` | `documents` | yes | yes | By `collectionsUpdatedAt` |
| `finishedAt`, `addedAt` | `documents` | yes | yes | The earlier value |
| `keepCached` | `documents` | **no** (stripped) | **no** | Import keeps the local value |
| Collections list | `settings.libraryCollections` | yes (`data.collections?`) | yes | Per id by `updatedAt`; `removedAt` is a soft delete; tombstones older than 90 days are dropped |
| Library view prefs | `ReaderPreferences.library` | yes | yes | Existing preference merge |
| Full-text index | `textIndex` (v5) | no | no | Rebuilt from the PDF |
| Catalogue | memory | — | — | — |
| Recent searches | localStorage `lexipdf-desk-searches` | no | no | — |
| One-time hints | localStorage (Phase 22 `onceHints`) | no | no | — |

**Upgrade.** A v0.13 tab open during the upgrade is closed by the existing `blocking()` handler. A v0.13 client opening a v5 database is refused by IndexedDB, as usual. `tests/phase23Db.test.ts` (WP1) opens a populated v4 database at v5 and checks that every store still holds its data.

## 4. Rules for every work order

Breaking a rule is a defect even when the feature works.

### 4.1 Product rules

1. **The desk stays calm.** With ≤ 3 documents the desk is pixel-identical to v0.13. Nothing in the Library or desk search runs or loads until it's opened, except the indexer (§4.4).
2. **Honest about this device.** Every card says whether its file is here. Reading time always says *on this device*. A ghost card always says how to bring its file back.
3. **Your words first.** Notes, words, terms and bookmarks rank above full text with the plan's boosts. In *Everything*, groups appear in this order: notes, words, terms, bookmarks, headings, documents, full text.
4. **The reader decides.** Nothing is pinned, collected, kept, removed or re-attached without the reader's action. Indexing is background work the reader can switch off and delete.
5. **Clay is the reader's own mark:** the pin lozenge, the drop rule on a tab, a pressed filter's bar, the current tab's top bar. Search highlights use `--search-mark-bg`, never clay.

### 4.2 Stable layout

Nothing in this phase inserts rows or columns into the shell grid (style guide §4.5). Every new element reserves its box before its content arrives:
- The Library lives inside the welcome card. The hero's 240px slot is reserved in CSS before the art loads.
- Card heights are fixed (76px, or 96px with a snippet). The windowed list never measures. The selection bar takes the toolbar's 40px row.
- The palette's width changes only on a scope change, at once. The preview column's 320px is reserved while a crop renders. Group headers keep their height while the indexing line changes.
- **CLS = 0** for every interaction in a work order's acceptance list (snippet in §9).

### 4.3 Loading and weight

**Baseline:** the Phase 22 close-out numbers in `design/phase22/evidence/WP11/notes.md`. WP0 re-measures them on `phase23-library` and records them, and that measurement is the official Phase 23 baseline.

| Budget | Limit | Checked by |
| --- | --- | --- |
| Entry CSS | ≤ **132,960 B** (hard). Phase 23 growth ≤ **2,688 B**: WP0 tokens ≤ 1,792, WP6 desk link ≤ 896, everyone else 0. If the Phase 22 close-out leaves less room than that, WP0 stops and asks | `tests/phase17Details.test.tsx`, build output |
| Entry JS | Phase 23 growth ≤ **6,144 B**: WP1 ≤ 2,560, WP4 ≤ 512 (`pendingRemoval` only), WP6 ≤ 1,024, WP9 ≤ 1,024, WP10 ≤ 512, others 0. `< 500,000 B` stays hard | `tests/phase6Pwa.test.ts`, build output |
| Library chunk (view, cards, tabs, popovers, model, its CSS) | ≤ **28 kB** gzip | build output |
| Desk-search chunk (results, facade, query, catalogue) | ≤ **18 kB** gzip | build output |
| Indexer worker | ≤ **10 kB** gzip | build output |
| Any other new lazy chunk | ≤ 12 kB gzip | build output |
| Service worker `CORE_ASSETS` | No Phase 23 lazy chunk or worker listed | `tests/phase6Pwa.test.ts`, `dist/index.html` |

- Keep `libraryModel`, collections, catalogue, query, the indexer, the worker and the crosshatch motif **out of the entry chunk**. Reach them with dynamic `import()`.
- One static import from a shell module pulls a chunk into the precache. Check `dist/index.html` after every build.
- Icon factories must keep the kit's `/*#__PURE__*/` annotations. Phase 22 WP0 found that dropping them adds about 1,400 B to entry JS.

### 4.4 Performance

Plan §3.7 applies in full. In practice:

| Work | Where | Budget |
| --- | --- | --- |
| Library first render, 500 documents | after data | ≤ 100 ms. Windowed list, 12 rows over-scan. Thumbnails are the CSS-drawn `recent-thumb`: no canvas, no PDF.js |
| Catalogue search, 10,000 records | per keystroke, after the 120 ms debounce | ≤ 15 ms |
| Full-text search, 200 indexed documents | per query | ≤ 60 ms to candidate pages, ≤ 40 ms more for the first 20 snippets |
| Background indexing | idle slices (`readerIdle()`) | No main-thread long task > 50 ms. Pauses within 16 ms of input. One document at a time. Never while `isAnyPaneScrolling()` |
| Catalogue build | idle slices | ≤ 200 ms total for the fixture, no slice > 8 ms; released 5 minutes after the palette and Library close |
| PDF canvas | — | **Zero** extra `PdfPage` canvas draws while the Library, palette or indexer are active. Existing render-count tests pass **unedited** |

### 4.5 Motion

- All motion is in the kit's `motion/phase23.next.css` (kit README §3). Copy each rule into the stylesheet of the component that uses it, **with its reduced-motion block**. Don't create a shared Phase 23 motion file in `src/`.
- Reuse `float-rise` / `float-away` (app.css), `m-*` ornament motions, `DropZoneArt` and the existing sliding indicator. Never copy `motion/existing-keyframes.board.css` into `src/`.
- Durations and curves come only from `motion.css` tokens (`tests/phase15MotionTokens.test.ts`). Animate opacity, transform and clip-path only.
- Both reduced-motion paths (`html[data-motion="reduced"]` and the system setting while Motion follows the system) show the end state at once, and leaving nodes are removed at once.
- No sound. Ever.

### 4.6 Colour, type and shape

- Colours only from tokens. WP0 folds `tokens/phase23.next.css` into `tokens.css`, with the high-contrast and forced-colours overrides. **No hex in components.** WP0's `tests/phase23Guards.test.ts` enforces this over every Phase 23 file in §3.1.
- No new radii, font sizes, weights above 560, z-index values outside the §6.3 bands, or off-grid spacing without `/* optical */` (ratchet: `node design/phase19/tools/spacing-audit.mjs` must not grow).
- **Serif** for content: titles, snippets, log dates, the preview text. **Sans** for controls, meta lines, counts, folios, chips and hints.
- Icons: kit icons and the lucide icons kit README §2 lists, `currentColor`, `--icon-sm` (16) in menus, chips and rows, `--icon-md` (20) in the header. No stars. `Sparkles` is AI only, and nothing in this phase is AI.

### 4.7 Accessibility

- The card list is a `listbox` with `aria-multiselectable="true"`. Cards are `option`s with roving focus. The ⋯ button is `tabindex="-1"`, and the menu opens with **ContextMenu** or **Shift + F10** too. Selection changes announce `library.selected`.
- Collection tabs are the existing `IndexTabs` (`role="tablist"`). A tab that's a valid drop target has `aria-dropeffect="copy"` while dragging. Every drag action also has a keyboard path (`T` → Collections…).
- Desk-search rows are `option`s in a `listbox`, with `aria-activedescendant` from the input (as the palette does today). The preview column is `aria-hidden`, because the row already says everything the preview shows. Scope changes are announced (R22).
- Art is `aria-hidden`. Ghost cards say *Not on this device* in text, not only in hatching.
- Every new control is reachable by keyboard, has a visible focus ring and an accessible name, and has a hit area ≥ 32 × 32 (44 on coarse pointers). Run `design/phase18/tools/hit-audit.js` on each surface you change.
- Contrast: `python3 design/phase23/tools/contrast.py` must pass (69 pairs). If you touch any pair, rerun `node design/phase16/tools/contrast.mjs` and `node design/phase17/tools/contrast-depth.mjs` too.

### 4.8 Copy

- **Every new string is already written** in [`copy/strings.md`](copy/strings.md). WP0 adds all of them to `src/i18n/en.ts` and `zh-CN.ts`. No other work order edits the i18n files, except WP11 for the `whatsNew.*` values.
- If you need a string that isn't in the table, stop and ask. If the owner isn't available, add nothing: use the nearest existing key and list the gap under **Open questions**.
- 书架 is *Library* and 分组 is *collection*, everywhere. Chinese strings never end with `。` and keep a space between CJK and Latin letters or digits. Toasts end with `.` in English and nothing in Chinese.
- Numbers, sizes and dates are formatted by the caller: `Intl.NumberFormat` for counts, `formatBytes` (`src/utils/format.ts`) for sizes, `lastOpenedLabel()` (exported by `WelcomeScreen.tsx`) for relative dates.

### 4.9 Data safety

- Every write goes through the existing queued stores and the WP1 accessors. No component writes IndexedDB directly.
- No migration rewrites user data. New fields are optional and read with fallbacks (`addedAt ?? lastOpenedAt`).
- Destructive actions are undoable: *Remove from library* (R10), *Delete collection* (Undo toast; documents stay in the library), *Remove index* (rebuildable; a confirmation line, no Undo).
- A re-attached file must match the document's id (sha256 of its bytes). A mismatch never overwrites anything.
- The index holds PDF text, which is untrusted. Snippets are rendered as text with `<mark>` elements built from ranges, **never** as HTML.

### 4.10 Files you must not touch

- `android-port/`, `public/`, `design/phase16/`–`design/phase22/` (read-only references), `vite.config.ts` (the worker uses Vite's `new Worker(new URL(…), { type: 'module' })` form, which needs no config), `tsconfig.json`, `package.json` and `package-lock.json` (Phase 23 adds no dependencies; WP11 alone bumps the version).
- The PDF rendering path in `PdfPage.tsx`.
- `design/phase23/` is the kit. Work orders don't edit it, except WP0 (export output) and every work order's own `evidence/WP<n>/`.
- **Owner changes in flight.** If `git status` shows modified files you didn't change when you start (other than the untracked `.claude/` and `android-port/`), stop and ask. Never revert, reformat or commit someone else's changes.

### 4.11 Integrating kit assets

- **Icons.** WP0 appends the seven exports from `icons/LexiIconsPhase23.tsx` to `src/components/icons/index.tsx`, keeping `/*#__PURE__*/`.
- **Art.** WP0 runs `node design/phase23/tools/export-to-app.mjs --to-app`. It writes three SVGs to `src/components/ornaments/art/`, the lazy motif `src/components/ornaments/motifs/crosshatch.css`, and a snippet file `src/components/icons/EmptyIllustrations.phase23.txt`. WP0 pastes the snippet's component into `EmptyIllustrations.tsx` and **deletes the `.txt` file**. Never hand-edit exported files. Change the kit's generators and re-export instead, with owner approval.
- **Use.** Import art with `?raw` inside lazy components and render it with `<Ornament svg=… name=… still={…} />`. The container sets `color`, `--ornament-paper`, `--ornament-accent` and `--ornament-shadow` from tokens. One drawing per view, never in a list row (the pin lozenge is a glyph, not a drawing), always `aria-hidden`.
- **Component CSS.** Fold each `components/*.next.css` into the target in §3.1. Drop the `.next` comments, keep the markup contract comment short, and keep selectors and token names unchanged, so the board and the app stay comparable.

## 5. Work orders and sequencing

### 5.1 The work orders

| WP | Title | Wave | Depends on | Plan |
| --- | --- | --- | --- | --- |
| **0** | Kit assets and copy | 1 | — | §5, Appendix A |
| **1** | Contracts, storage and the search tokenizer | 1 | — | §3.2, §3.3 (format), §3.6 |
| 2 | Full-text index and Settings › Search index | 2 | 1 | §3.3, W0 |
| 3 | Catalogue and ranking | 2 | 1 | §3.4, §3.5 |
| 4 | Library engine | 2 | 1 | §3.2, W1 (model, collections, removal, re-attach) |
| 5 | Desk search engine | 2 (merges last) | 1; 2 and 3 for its end-to-end test | W2 (behaviour) |
| 6 | Library view, cards and the desk link | 3 | 0, 4 | W1 (surfaces) |
| 7 | Collections UI | 3 | 0, 4 | W1 (collections) |
| 8 | Ghost cards and keeping files | 3 | 0, 4 | W1 (ghost, keep) |
| 9 | Desk search in the palette | 3 | 0, 5 | W2 (surfaces) |
| 10 | Shortcuts | 4 | 6, 9 | W2 opening, D4, D5 |
| **11** | Close-out and cross-check | 5 | all | W3, release, verification |

### 5.2 Waves

```
 wave 1   WP0 ─┐
          WP1 ─┴─► merge both
 wave 2   WP2 · WP3 · WP4 · WP5        (parallel; merge WP2 and WP3 first, WP5 last)
 wave 3   WP6 · WP7 · WP8 · WP9        (parallel; merge WP6 first)
 wave 4   WP10
 wave 5   WP11
```

- **Wave 1** has no visible change. WP0 and WP1 touch disjoint files.
- **Wave 2** builds engines, tested in isolation. Only WP2 shows anything (the Settings section). WP5 codes against the `CatalogueEngine` and `FullTextEngine` contracts with fakes, then merges `phase23-library` into its branch after WP2 and WP3 have merged and adds its end-to-end test.
- **Wave 3** builds every surface. WP7 and WP8 replace stubs that WP6 mounts, so the three can run side by side. Merge WP6 first so WP7 and WP8 can take their screenshots inside the real view (they merge `phase23-library` into their branch first).
- WP10 runs after wave 3 because its keys open surfaces WP6 and WP9 build. WP11 is last.

### 5.3 Shared files

Most files have exactly one owner (§3.1). These have more than one, in **separate, named blocks** or **different waves**:

| File | Owners | Rule |
| --- | --- | --- |
| `src/i18n/en.ts`, `zh-CN.ts` | WP0; WP11 (`whatsNew.*` values only) | Nobody else |
| `src/components/layout/WelcomeScreen.tsx` | WP6 (wave 3); WP10 adds the `L` key handler (wave 4) | Different waves |
| `src/components/library/CollectionTabs.tsx`, `CollectionsPopover.tsx`, `LibraryCardDrop.tsx`, `IndexerRuntime.tsx`, `CacheNotices.tsx` | WP1 creates stubs with frozen props; WP7, WP8 and WP2 replace the bodies | Props don't change without the owner |
| `src/components/layout/shellActions.tsx` | WP9 adds palette commands | WP10 doesn't edit it: its keys call `openDeskSearch` and `openLibrary` |
| `src/types/*`, `db.ts`, `syncMerge.ts`, `backup.ts`, `App.tsx` | WP1 | Later orders that need a contract change ask the owner |
| `tests/fixtures/library200.ts` | WP3 creates it | WP5 and WP6 import it and don't edit it |
| Older tests | The order whose change makes the test wrong | List each edit in your notes. Render-count and page-geometry tests are never edited |

### 5.4 Tests

Each work order adds its own files, named `tests/phase23<Area>.test.ts(x)`, as its work order lists. The plan §9 table maps to them. Every order also runs the **whole** suite three times in a row, all green.

## 6. Definition of done for the phase

1. `npx tsc --noEmit`, `npm run build` and `npx vitest run` pass, the full suite three times in a row.
2. §4.3 budgets hold. Each work order records entry JS and CSS before and after, and its new chunks.
3. Plan §8 acceptance criteria 1–12 all hold, as restated in WP11's checklist.
4. CLS = 0 for every interaction in the work orders' acceptance lists.
5. Paper, Sepia and Dark at 1440 × 900 (and 1024 × 768 or 760 wide where stated), in English and Chinese, match the work orders and the review board. Both reduced-motion paths show end states. High contrast and forced colours keep every mark legible or replace it with text.
6. `python3 design/phase23/tools/contrast.py`, `node design/phase16/tools/contrast.mjs` and `node design/phase17/tools/contrast-depth.mjs` exit 0. `hit-audit.js` reports nothing new under 32px. The spacing ratchet doesn't grow.
7. Guards pass: no hex in components, no stars or sparkles in new art, no sound or speech code, `android-port/` untouched, en and zh-CN key sets equal, no `。` at the end of a Chinese string, no `innerHTML` / `dangerouslySetInnerHTML` in Phase 23 files.
8. WP11 is done: version `0.14.0`, What's New, style guide v1.7 (Library card, collection tabs, palette scopes, crosshatch's home, the pin lozenge), kit README marked implemented, `resolutions/23-phase23-resolution.md` written in Chinese like the others.

## 7. Evidence each work order leaves for review

Each work order commits a folder:

```
design/phase23/evidence/WP<n>/
  notes.md                        what was built, deviations, sizes, performance, CLS, tests
  <state>--<theme>--<locale>.png  1440 × 900 unless stated; theme ∈ paper|sepia|dark; locale ∈ en|zh
  <state>--reduced.png            for anything with motion: the end state under reduced motion
  <state>--hc.png                 where the work order asks for high contrast or forced colours
  <state>--board-vs-app.png       where the work order asks for a board comparison: board crop left, app crop right
```

- Screenshots come from the real app (`npm run dev`, the `vite-dev` entry in `.claude/launch.json`) at 1×, not from the review board.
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
  <the measurements your work order asks for. "Not applicable" if none>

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

**Branches.** The owner creates the integration branch `phase23-library` from the reviewed Phase 22 close-out tip. Each work order runs on `phase23/wp<n>-<slug>` (names in `delegation.md`), cut from `phase23-library` after the previous wave has merged, and merges back with `--no-ff` when its evidence is complete. WP11 runs on `phase23-library` itself. Each agent works in its own worktree. Two agents never share a working folder.

**Commits.** Follow the repository's style (`feat(phase23): …`, `fix(phase23): …`, `test(phase23): …`, `docs(phase23): …`), one commit per coherent step. Never push, force-push, rebase shared branches or open pull requests unless the owner asks. End commit messages with the attribution lines your harness requires.

**Decisions you may make.** Implementation details inside your own files: component structure, hooks, internal state, helper names, test technique.

**Decisions you may not make alone.** Anything that changes what the reader sees or keeps: placement, size, colour, motion, trigger, copy, defaults, keys, data shape, merge rules, ranking weights, or any §4 rule. If the brief is ambiguous, contradicts the code, or can't be met, **stop and ask the owner**, and write the question under **Open questions**. If you go ahead anyway, the choice goes in **Deviations** with your reason.

**Other work orders' files.** Don't edit them. If you need a change there, write it in your notes and tell the owner.

**Commands** (from the repository root):

```bash
npm run dev
```

```bash
npx tsc --noEmit
```

```bash
npx vitest run tests/phase23<Area>.test.ts
```

```bash
npx vitest run
```

```bash
npm run build
```

```bash
python3 design/phase23/tools/contrast.py && node design/phase16/tools/contrast.mjs && node design/phase17/tools/contrast-depth.mjs
```

```bash
node design/phase19/tools/spacing-audit.mjs
```

The hit-target audit is a console snippet: paste `design/phase18/tools/hit-audit.js` into the console of the running app, on each surface you changed.

**Done** means your acceptance criteria hold, your tests and the whole suite pass (three runs), the build passes within budget, and your evidence folder is complete.

## 9. Evidence toolkit

**The review board.** Start the `phase17-board` entry of `.claude/launch.json` (it serves the repository root on port 5299), then open `http://127.0.0.1:5299/design/phase23/mockups/index.html`. **Screens** shows fifteen full screens at a real window width (1440, 1024 or 760), in any theme and either language; *Open full size* opens one alone. **Slow ×4** stretches motion, and **Reduced motion** sets the reduced path. A single screen is `frame.html?scene=<id>&theme=<light|sepia|dark>&locale=<en|zh-CN>`, and the scene ids are listed in kit README §5.

**A clean slate.** In the console on the app's origin:

```js
localStorage.clear();
for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
location.reload();
```

**A library to look at.** Generate a set of PDFs (below), open them all with **Open** (multi-select works), then in the console mark some as read so cards differ:

```js
const db = await new Promise((ok, no) => { const r = indexedDB.open('lexipdf-db'); r.onsuccess = () => ok(r.result); r.onerror = no; });
const tx = db.transaction('documents', 'readwrite');
const store = tx.objectStore('documents');
const all = await new Promise((ok) => { const r = store.getAll(); r.onsuccess = () => ok(r.result); });
all.forEach((d, i) => store.put({ ...d, lastPage: Math.max(1, Math.round(d.numPages * [0.1, 0.62, 1, 0.34, 0.07][i % 5])), pinned: i < 2, pinnedAt: i < 2 ? Date.now() : undefined }));
tx.oncomplete = () => location.reload();
```

To make a ghost card, delete a blob in DevTools › Application › IndexedDB › `documentBlobs`. Note every such edit in your evidence.

**Test PDFs.** Run from the repository root so `pdf-lib` resolves. It writes `<count>` small papers with distinct titles and shared phrases (*label smoothing*, *attention*, *calibration*), plus Chinese text in every third one. **Never commit the PDFs.**

```bash
node --input-type=module -e "
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { writeFileSync, mkdirSync } from 'node:fs';
const [count, dir] = [Number(process.argv[1]), process.argv[2]];
mkdirSync(dir, { recursive: true });
const topics = ['Label smoothing and calibration', 'Attention over long inputs', 'Residual paths in deep networks', 'Retrieval for question answering', 'Typography for screen reading'];
const lines = ['We apply label smoothing of value 0.1, which hurts perplexity but improves accuracy.', 'Attention weights are computed per head and averaged over layers.', 'Calibration error falls when the confidence penalty is used.', 'A residual connection adds the input to the output of each block.', 'Retrieval-augmented generation grounds answers in documents.'];
for (let n = 1; n <= count; n++) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const title = topics[n % topics.length] + ' ' + n;
  doc.setTitle(title);
  for (let p = 1; p <= 6 + (n % 5); p++) {
    const page = doc.addPage([595, 842]);
    page.drawText(p === 1 ? title : 'Section ' + p, { x: 72, y: 770, size: 16, font });
    for (let k = 0; k < 8; k++) page.drawText(lines[(n + p + k) % lines.length], { x: 72, y: 730 - k * 22, size: 11, font });
  }
  writeFileSync(dir + '/paper-' + String(n).padStart(2, '0') + '.pdf', await doc.save());
}
" 24 /tmp/lexipdf-phase23
```

Use 24 documents for most evidence, and 200 (in a test, through `tests/fixtures/library200.ts`) for the budgets. Use one real paper (any arXiv PDF you have locally) and one Chinese PDF for full-text evidence, because generated text has no ligatures, hyphenation or Han text.

**Layout shift.** Paste before the interaction, interact, then read the sum. It must be 0:

```js
window.__shifts = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) window.__shifts.push({ value: entry.value, sources: entry.sources?.map((s) => s.node) });
}).observe({ type: 'layout-shift', buffered: false });
// …interact…
window.__shifts.reduce((sum, { value }) => sum + value, 0);
```

**Long tasks.** Paste, then let the indexer run over 24 documents while you scroll a document for 30 seconds:

```js
window.__long = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) window.__long.push({ ms: Math.round(entry.duration), at: Math.round(entry.startTime) });
}).observe({ type: 'longtask', buffered: false });
// …later…
window.__long.filter(({ ms }) => ms > 50);
```

Any entry must be explained in `notes.md` and shown not to come from Phase 23 code. Use a Performance profile to attribute it.

**Themes, language, motion, contrast.** Settings › General (theme, language, Motion › Reduced). DevTools › Rendering emulates `prefers-reduced-motion: reduce` (with Motion following the system), `prefers-contrast: more` and `forced-colors: active`.

**Reaching states that take time or luck.** You may make **temporary local edits** that are never committed: lower the indexer's 10 s and 30 s delays, shrink the cache budget with `saveDocument`'s `maxTotalBytes`, set the clock with `vi.setSystemTime` in tests, delay a lazy `import()` to check reserved space. List every such edit in `notes.md` and run `git diff` before each commit.

## 10. How the lead will review

So that nothing in the review surprises you, the lead will:
1. Read every `evidence/WP<n>/notes.md`, starting with **Deviations** and **Open questions**.
2. Diff `phase23-library` against its starting commit, file by file, against the ownership in §3.1 and §5.3. An edit outside your lane is a finding even when it's harmless.
3. Check each ruling in §2, each rule in §4, and each acceptance line in the work orders, in the running app, in three themes and both languages.
4. Run the budgets, the guards, the contrast tools and the three-run suite.
5. Compare every kit-derived surface with the review board, screen by screen.
