# Phase 23 plan: a library that remembers — the Library and search across the desk (v0.14.0)

> **Implemented in v0.14.0, 2026-12-17.** See the [resolution](../resolutions/23-phase23-resolution.md) and [verification record](../design/phase23/evidence/WP11/notes.md). The implementation brief is [`design/phase23/brief.md`](../design/phase23/brief.md), with work orders, a delegation guide, every string and the design kit beside it. Where this plan and the brief disagree, **the brief wins** (its §2 rulings R1–R32). Decisions D1–D8 (§2) stand as written; D1 is refined by R1 and D4 by R24.
> **Where it comes from:** proposal features F4 (the Library) and F5 (search the whole desk), plus the shared local text index (proposal §4).
> **Scope: desktop first.** `android-port/` stays paused. New views stay usable at `≤ 760px` with the fallbacks named in each section; the mobile web layout must not regress.
> **Constraints unchanged:** Local-First; main entry `< 500 kB`; entry CSS ≤ 132,960 B; zero extra `PdfPage` canvas redraws; en / zh-CN aligned with no Chinese full stops; `prefers-reduced-motion` and Settings › Motion respected; **no sound, ambience or speech features**; no built-in sample document; tokens only from `tokens.css` / `motion.css`; stable layout (style guide §4).
> **Follows:** Phase 22 (v0.13). Uses its page text model, `VocabContext`, `GlossaryTerm` and `ReadingLevel`.

---

## 0. Why this phase

| # | Gap | Evidence |
| --- | --- | --- |
| G1 | *Recent reading* is a flat list sorted by last opened, with a name filter. There's no way to pin, group or sort documents, or to see reading time | `WelcomeScreen.tsx` (`matchingRecents` filters by name only) |
| G2 | Documents that came through sync but whose file isn't on this device can't be told apart from cached ones at a glance, and the way back (open the same file) isn't explained | `cachedRecentIds` in the reader store; no dedicated state on the card |
| G3 | The 250 MiB cache evicts by recency; a document the reader cares about can disappear from the device | `MAX_TOTAL_CACHED_PDF_BYTES` eviction in `db.ts` |
| G4 | Search is per document. Notes, highlights, words and their contexts, terms, bookmarks and outlines can't be searched across documents, and the full text of other PDFs can't be searched at all | `search.ts`; `CommandPalette.tsx` groups: buffers, actions, outline, bookmarks, recents, settings |
| G5 | Kit art `hero-library-shelf` and `anim-shelf-arrange` is reserved for a Library view, and `crosshatch` is held until the app has an *unavailable region* | Phase 21 brief §8 |

---

## 1. Direction: a library that remembers

> **Everything you've read is one step away, and everything you wrote about it can be found again.**

1. **The desk stays calm.** The welcome desk keeps its greeting and its first row of recent documents. The Library is one step further, never in the way.
2. **Honest about this device.** The Library always says what is here and what isn't, and how to bring it back.
3. **Your words first.** In search, what the reader wrote (notes, words, terms) ranks above what the author wrote.

---

## 2. Decisions (assumed, open to review)

| # | Decision | Assumed outcome | Alternative |
| --- | --- | --- | --- |
| D1 | Library vs Recent reading | **Beside**: the desk keeps one row of recents and a *Library · N* link | Replace the recent list |
| D2 | Full-text index default | **On** (it never leaves the device), with a switch in Settings › Reading | Off |
| D3 | Do collections sync? | **Yes** | Device-local |
| D4 | Library shortcut | **No global shortcut.** `Ctrl/⌘ + Shift + O` opens the bookmarks manager in Chrome and the Library window in Firefox. The Library opens from the desk, the palette and `L` on the welcome desk (where **L** has no reader meaning) | A different chord |
| D5 | Search shortcut | **`Ctrl/⌘ + Shift + F`** opens the palette in desk-search scope (no conflict in Chrome, Edge or Firefox on Windows / Linux; on macOS it isn't a system shortcut) | Palette only |
| D6 | Unavailable documents | Unlock the held `crosshatch` motif for ghost cards (the "locked or unavailable region" the brief reserved it for) | Dashed hairline only |
| D7 | Reading time | Shown as *on this device* (sessions are device-local by design) | Sync session totals (changes Phase 14's privacy stance) |
| D8 | Version | `0.14.0`, What's New updated | — |

---

## 3. Architecture

### 3.1 Module map

```
 src/core/library/
   libraryModel.ts      NEW  pure: cards from documents + sessions + vocab + annotations; sort, filter
   collections.ts       NEW  pure: collection CRUD, ordering, merge
 src/core/search/
   tokenize.ts          NEW  shared tokenizer: Latin words (lowercase, NFKC, lemma), Han bigrams, digits
   catalogue.ts         NEW  in-memory index of structured records (notes, words, contexts, terms, bookmarks, outlines, names)
   textIndex.ts         NEW  per-document full-text postings format, encode / decode
   textIndexWorker.ts   NEW  worker: tokenise page texts, build postings, gzip page texts
   textIndexer.ts       NEW  main-thread scheduler: which document, when, pause / resume
   query.ts             NEW  parse (words, "phrases", prefix), BM25, field boosts, snippets
 src/core/storage/
   db.ts                CHANGED  DB_VERSION 5: textIndex store; byCollection-free (collections are on meta)
 src/components/library/
   LibraryView.tsx      NEW  (lazy) the view
   LibraryCard.tsx      NEW
   CollectionTabs.tsx   NEW
   ReadingLog.tsx       NEW
 src/components/layout/
   CommandPalette.tsx   CHANGED  scope chips, desk-search groups, preview column
   DeskSearchResults.tsx NEW (lazy) result rows and preview
   WelcomeScreen.tsx    CHANGED  Library link, row limit
 src/store/
   useLibrary.ts        NEW  view state (collection, sort, filters, selection)
   useDeskSearch.ts     NEW  query state, debounced search, index readiness
```

### 3.2 Data model

```ts
// PdfDocumentMeta (additive)
pinned?: boolean;
pinnedAt?: number;
collections?: string[];           // collection ids
collectionsUpdatedAt?: number;    // last-writer-wins for the array
keepCached?: boolean;             // exempt from cache eviction
finishedAt?: number;              // set when progress first reaches the end (Phase 21's "finished" moment)

// ReaderPreferences (additive)
collections?: LibraryCollection[];
export interface LibraryCollection { id: string; name: string; order: number; createdAt: number; updatedAt: number; removedAt?: number }
library?: { sort: LibrarySort; view: 'list' | 'grid' };
export type LibrarySort = 'recent' | 'progress' | 'time' | 'name' | 'due' | 'added';
```

- `finishedAt` is written where Phase 21 already detects a first finish (the seal press). If Phase 21 stores that moment differently, the plan follows its field instead of adding one.
- Collections are capped at 32, and a document at 12 collections.
- **Reading time** is never stored: `libraryModel` sums `ReadingSession.activeSeconds` by `documentId` from `readingStatsStorage.readSessions()`. The newest 200 sessions are kept today, so very old reading time drops off; the card says *on this device* and the reading log shows the sessions it knows.

### 3.3 The full-text index

```ts
// textIndex store, key = documentId
interface TextIndexRecord {
  documentId: string;
  algorithm: number;                 // TEXT_INDEX_ALGORITHM; a change rebuilds
  pdfHash: string;                   // must match the cached blob's id
  pages: number;
  builtAt: number;
  /** term → sorted page numbers (delta-encoded varints in one Uint8Array per term block). */
  postings: Uint8Array;
  vocabulary: string[];              // sorted terms; postings blocks follow the same order
  /** Per-page token counts, for BM25 length normalisation. */
  pageLengths: Uint16Array;
  /** gzip(JSON array of page texts), for snippets and phrase checks. */
  texts: Blob;
}
```

- **Granularity is the page**, not the offset: postings stay small (typically 3–6 % of the cleaned text), and snippets and phrase matches are found at query time inside the few candidate pages' decompressed text.
- **Text source:** the Phase 22 page text model's paragraphs (so running heads and page numbers are already excluded), joined per page.
- **Compression:** `CompressionStream('gzip')`, available in all supported browsers. If it's missing, texts are stored uncompressed and the size cap applies.
- **Caps:** at most 2 MiB per document record and 64 MiB in total. The index is evicted together with its PDF (same transaction as the blob eviction in `db.ts`), and when the PDF is removed. A document whose record would exceed the cap is indexed for its first pages up to the cap and marked `partial`.
- **Never synced, never in backups.** It's rebuilt from the PDF.

**Building** (`textIndexer.ts`):

| When | What |
| --- | --- |
| A document is opened | Its index is built in the background if missing or stale, after the first 10 s of reading, one page per idle slice (`readerIdle()`), text through `loadPageText` |
| The reader is on the welcome desk or the Library, or idle for 30 s in the reader | The next cached, unindexed document is loaded (pdf.js, no rendering) and indexed, one at a time, newest first |
| Any input (scroll, key, pointer) | The background document pauses within one slice; the open document continues only in idle slices |

- Tokenising and postings encoding run in `textIndexWorker.ts` (a module worker), so the main thread only fetches text. The pdf.js document used for background indexing is destroyed when done.
- **Progress** is visible only where it matters: the palette's full-text group shows *Indexing 4 of 23 documents* with the existing `loop-writing` drawing at 16px, which loops only while work runs (Phase 18 rule).

### 3.4 The structured catalogue

- Built in memory when the palette or the Library search first opens, from IndexedDB: documents (names), annotations (quote, comment), bookmarks (titles), outlines (PDF and inferred), vocabulary (word, meaning, note, every context sentence), glossary terms (term, expansion, translation; per document and desk-wide).
- **Incremental:** the stores already notify subscribers. The catalogue applies changes record by record (add, update, remove) instead of rebuilding.
- **Size:** for 10,000 annotations and 5,000 words the catalogue stays under 8 MB of memory and builds in under 200 ms in idle slices. It's released 5 minutes after the palette and Library are closed.

### 3.5 Query and ranking (`query.ts`)

- **Syntax:** words (all must match), `"exact phrases"`, a prefix match on the last word while typing (`smoo` → *smoothing*), and nothing else. No operators to learn.
- **Tokens:** the shared tokenizer: Latin words NFKC-lowercased with lemma candidates (so *smoothed* finds *smoothing*'s lemma *smooth*), Han text as overlapping bigrams (single characters for one-character queries), and pinyin initials only for document names and outline titles (as the palette already does).
- **Score:** BM25 (k1 1.2, b 0.75) per field, then field boosts: note comment ×3, highlight quote ×2.2, saved word ×2.5, word context ×1.6, glossary term ×2.2, bookmark ×1.8, outline heading ×1.5, document name ×1.5, full text ×1. A recency tiebreaker favours documents opened in the last 30 days.
- **Snippets:** up to 160 characters around the best window of matches, cut at word boundaries, matches wrapped in `<mark>` with the search-highlight colours (`--pdf-match`).

### 3.6 Storage, sync and backup

| Data | Store | Sync | Backup |
| --- | --- | --- | --- |
| `pinned`, `collections`, `keepCached`, `finishedAt` | `documents` | Yes (`keepCached` **no**: it's about this device's cache) | Yes (without `keepCached`) |
| Collections list, library view prefs | reader preferences | Yes | Yes |
| Full-text index | `textIndex` (new, DB v5) | No | No |
| Catalogue | memory | No | No |

- **Merge:** `pinned` by `pinnedAt`; `collections` by `collectionsUpdatedAt`; collections list per id by `updatedAt` with `removedAt` as a soft delete (documents keep stale ids, which the model ignores).
- **DB v5 upgrade:** creates `textIndex`. Nothing else is migrated. A v0.13 client opening a v5 database is blocked by IndexedDB versioning as usual; the existing `blocking()` handler closes old connections.

### 3.7 Performance budget

| Work | Budget |
| --- | --- |
| Library first render with 500 documents | ≤ 100 ms after data (virtualised list, 12 rows over-scan) |
| Library thumbnails | Existing preview cache; no `PdfPage` canvases |
| Catalogue search, 10,000 records | ≤ 15 ms per keystroke (after the 120 ms debounce) |
| Full-text search, 200 indexed documents | ≤ 60 ms to candidate pages, ≤ 40 ms more for snippets of the first 20 hits |
| Background indexing | No long task > 50 ms on the main thread; pauses within 16 ms of input |
| Lazy chunks | Library ≤ 28 kB gzip; desk search (palette additions) ≤ 18 kB gzip; worker ≤ 10 kB gzip |

---

## 4. Workstreams

### W0 · Index foundation (no UI)

`tokenize.ts`, `textIndex.ts` (encode / decode with round-trip tests), `textIndexWorker.ts`, `textIndexer.ts` (scheduling, pause, caps, eviction coupling), DB v5, `catalogue.ts`, `query.ts`. Settings › Reading gains *Index the full text of cached documents* (D2) with *Remove index* (frees the store; turning the switch on again rebuilds).

### W1 · The Library (F4)

**Entry points:**

- **Welcome desk:** *Recent reading* shows one row only (at most as many cards as fit, 3–6 on desktop widths). The heading's count becomes a link, **Library · 23 →**, in sans `--text-sm`, `--accent-ink` on hover. With fewer than four documents the link is hidden and the desk is unchanged.
- **Command palette:** *Open library* (and each collection as *Library › Thesis*).
- **On the welcome desk only:** **L** opens the Library (D4).

**Layout** (a desk view, the same desk card as the welcome screen, so opening it is a content swap, not a new window):

```
 ┌─────────────────────────────────────────────────────────────────────────┐
 │  ← Desk                                         ⌕ Search the library  / │  header row, --control-md
 │                                                                          │
 │   [hero-library-shelf 640 × 240, ≥ 760px wide, with ≥ 1 document]        │  reserved height in CSS
 │                                                                          │
 │  All 23 │ Pinned 3 │ Thesis 8 │ NLP course 5 │ +                         │  collection index tabs
 │  ─────────────────────────────────────────────────────────────────────── │
 │  Sort: Recently read ▾   In progress · Finished · Not on this device     │  sans --text-sm; filters are toggles
 │                                                                          │
 │  ┌────┐ Attention Is All You Need                         ◆   ⋯         │  serif --text-lg title
 │  │ ▤▤ │ 62% · 1 h 40 min on this device · last Tuesday                   │  sans --text-sm --muted
 │  │ ▤▤ │ 14 notes · 9 words · 3 due · Comfortable                         │  sans --text-xs --quiet
 │  └────┘                                                                  │
 │  ┌╳╳╳╳┐ Deep Residual Learning                                ⋯         │  crosshatch preview (D6)
 │  │╳╳╳╳│ Not on this device · open or drop the file to continue           │
 │  └╳╳╳╳┘                                                                  │
 └─────────────────────────────────────────────────────────────────────────┘
```

- **List view** (default) as above; **grid view** (toggle in the header, remembered) shows larger previews in a responsive grid (min 168px columns) with the title and one meta line.
- **Card contents:** preview (the existing `recent-thumb`), title (serif, middle-truncated with `MiddleEllipsisText`), progress, reading time *on this device*, last read (relative), counts (notes, words saved from it, words due from it), reading level band (Phase 22), and the pin mark (◆ in `--accent`, the one clay mark on the card).
- **Hover / focus** reveals **◆** (pin), **⋯** (menu). The menu: *Open*, *Open in split window*, *Pin / Unpin*, *Collections…*, *Keep on this device* (check), *Reading log*, *Cite this paper* (once Phase 24 ships; hidden before), *Remove from library…* (the existing removal, with its Undo toast).
- **Collections:** index tabs (Phase 19 grammar) with counts. **+** adds a collection inline (an input in the tab row; **Enter** saves, **Esc** cancels). Right-click or **⋯** on a tab: *Rename*, *Move left / right*, *Delete…* (documents stay in the library). Dragging a card onto a tab adds it to that collection; the tab shows a 2px clay underline while it's a valid drop target.
- **Collections editor** (*Collections…*): a small popover with checkboxes for each collection and *New collection…*; with several cards selected, checkboxes show mixed state.
- **Sort:** *Recently read · Progress · Time read · Name · Words due · Date added*. **Filters:** *In progress* (1–97 %), *Finished* (`finishedAt` or ≥ 98 %), *Not on this device*; combinable, shown as pressed toggles (the Phase 17 recessed state).
- **Search the library:** filters cards by name, collection names, and (through the catalogue) notes, words and terms. A card that matches by content shows a one-line serif snippet under its meta with the matched part marked. **/** focuses the field.
- **Reading log:** an inline expansion under the card: a list of sessions (date, start time, minutes, pages), newest first, at most 20 with *Show all*. A sans `--text-xs` note: *Reading sessions stay on this device.*
- **Ghost cards** (documents without a cached blob): `crosshatch` at the motif's standard alpha fills the preview, the meta line reads *Not on this device · open or drop the file to continue*. Dropping a PDF on the card (crop marks close in, as on the desk) or opening it from **⋯ › Open file…** checks the hash: a match re-attaches the blob and opens the document at its synced position; a mismatch shows *This is a different file* and offers *Open as a new document*.
- **Keep on this device:** documents with `keepCached` are skipped by eviction. If kept documents alone exceed the budget, eviction proceeds anyway and a toast explains which kept document was removed. The Library header shows the cache use on hover of the filter *Not on this device* (*186 MB of 250 MB used on this device*).
- **Empty states:** no documents → the welcome desk's existing empty state; an empty collection → *Drag documents here, or use Collections… on a card* with the `spot-parallel` spot art at 64px.

**Keyboard:**

| Key | Action |
| --- | --- |
| ↑ ↓ (list) / arrows (grid) | Move focus between cards (roving tabindex) |
| Enter | Open |
| Shift + Enter | Open in a split window (when a document is already open) |
| P | Pin / unpin |
| T | Collections… |
| Space / Shift + ↑↓ | Toggle selection / extend selection |
| Ctrl/⌘ + A | Select all visible |
| Delete | Remove from library… (confirm with Undo toast) |
| / | Focus search |
| [ / ] | Previous / next collection tab |
| Esc | Clear selection, then back to the desk |

**Motion (W1):**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Desk ↔ Library | Open / back | cross-fade of desk content; the header search field stays in place | `--dur-3`, `--ease-standard` | At once |
| Hero shelf | View opens | `m-fade` | `--dur-3` | At once |
| `anim-shelf-arrange` | First time the library holds ≥ 3 documents (ornament memory `library-shelf`) | its drawn animation, once ever | as authored | Still frame |
| Card → reader | Open | View Transition: card preview → first page (`view-transition-name` on both) | `--dur-4`, `--ease-enter` | Cross-fade `--dur-2`; nothing where View Transitions are unsupported |
| Collection tab underline | Tab change | existing sliding indicator | `--dur-2` | At once |
| Card list reflow | Sort / filter change | FLIP translate of cards that stay, `float-rise` for new, `float-away` for leaving | `--dur-3` / `--dur-2` × exit factor, `--stagger` up to 8 cards | At once |
| Pin mark | Pin | `ribbon-drop` motif at 12px, once | `--dur-3` | At once |
| Drop target tab | Drag over | underline opacity | `--dur-1` | Same |

**Narrow windows (≤ 760px):** no hero; collections become a horizontally scrolling tab row; grid view becomes two columns; the card menu opens as the existing bottom sheet.

### W2 · Search the whole desk (F5)

**Opening:**

- `Ctrl/⌘ + Shift + F` (D5) opens the palette in **desk-search scope**. In the reader, `Ctrl/⌘ + F` keeps opening document search; pressing it again while document search is focused moves to desk search (one chord to learn).
- In the palette, **Tab** cycles scope chips; **Shift + Tab** goes back. Chips: *Commands* (today's palette, default when opened with `Ctrl/⌘ + K`) · *Everything* · *This document* · *Notes* · *Words* · *Full text*.

**Layout** (desk-search scopes only; the *Commands* scope is unchanged):

```
 ┌───────────────────────────────────────────────────────────────────────────────┐
 │ ⌕ label smoothing                                                              │
 │ Commands · Everything · This document · Notes · Words · Full text              │  chips, sans --text-sm
 ├──────────────────────────────────────────────┬────────────────────────────────┤
 │ Notes (2)                                    │  Attention Is All You Need     │  preview column
 │ ● “…we apply label smoothing of value        │  p. 8 · 5.4 Regularization     │  (≥ 1100px window)
 │    0.1, which hurts perplexity…”  Attention·8│  ┌──────────────────────────┐ │
 │    your note: compare with Müller et al.     │  │  rendered page region     │ │  peekRender crop
 │ Words (1)                                    │  │  with the match marked    │ │
 │   smoothing · 平滑 — “…label smoothing…” ·2  │  └──────────────────────────┘ │
 │ Full text (5 in 3 documents)                 │  Enter open · ⇧Enter split     │
 │   “…label smoothing improves calibration…”   │                                │
 │                    When Does LS Help · p. 2  │                                │
 │   Show all 5                                 │                                │
 └──────────────────────────────────────────────┴────────────────────────────────┘
```

- In desk-search scopes the palette is 880px wide (instead of its usual width) with a 320px preview column on windows ≥ 1100px; narrower windows show the list only. The width is set when the scope is entered (instant swap with a cross-fade), never animated, so nothing moves under the pointer.
- **Groups** (in *Everything*): *Notes* (highlights with or without comments, sticky notes), *Words* (saved words, then contexts), *Terms*, *Bookmarks*, *Headings*, *Documents*, *Full text*. Each shows 3 results with *Show all N* (Enter on it expands that group in place). Single-kind scopes show up to 50 results.
- **Rows:** serif snippet (`--text-md`) with matches marked; a trailing folio chip *Short title · p. 8*; a colour dot for highlights; for words, the meaning in `--muted`; for notes with comments, the comment as a second line prefixed *your note:*.
- **Preview column:** for cached documents, a `peekRender` crop of the page region around the match (the Phase 13 peek renderer, so no `PdfPage` canvas), the document title, page and section; for uncached documents, the snippet in serif with *Not on this device* and the crosshatch strip.
- **Index status:** in the *Full text* group header, *Indexing 4 of 23 documents* while building (see §3.3); *Full text is off · Turn on* when D2's switch is off.
- **Empty results:** *Nothing found for “…”* with, if full text is off or incomplete, a hint naming why.

**Keys and actions:**

| Key | Action |
| --- | --- |
| ↑ ↓ | Move through results; the preview follows after 120 ms |
| Enter | Open at the exact spot (landing marker, `↩ Back` marker at the origin) |
| Shift + Enter | Open in a split window beside the current document |
| Alt + Enter | Copy the snippet as a quote (`quote.ts`, the configured quote format) |
| Tab / Shift + Tab | Next / previous scope |
| Esc | Close (first clears the query, as today) |

- **Uncached results:** Enter offers *Open the file to go there* (file picker; a hash match opens and jumps; a mismatch explains).
- **Recent searches:** the last 8 desk queries appear under the field when it's empty (device-local, clearable with *Clear recent searches*).

**Motion (W2):**

| Element | Trigger | Property | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Scope change | Tab / click | chip sliding indicator; list cross-fade | `--dur-2` | At once |
| Results update | Typing | no per-row animation; the list swaps after the debounce | — | — |
| Preview crop | Selection settles | opacity | `--dur-2`, `--ease-standard` | At once |
| Group expand | *Show all* | rows `float-rise`, `--stagger` up to 6 rows | `--dur-2` | At once |
| Arrival in the document | Enter | existing jump easing and landing marker | existing | existing |

### W3 · Release

Shortcuts reference (`Ctrl/⌘ + Shift + F`, Library keys, **L** on the desk); First-use hints (the first time the Library opens: *Drag a document onto a tab to collect it. Press P to pin.*; the first desk search: *Tab changes what you search.*); snapshots; `0.14.0`; What's New; style guide v1.6 (Library card, collection tabs, palette scopes, crosshatch's new home); `resolutions/23-*.md`.

---

## 5. Design assets (`design/phase23/`)

| Path | What it is |
| --- | --- |
| `mockups/index.html` | Desk with the Library link; Library list and grid in three themes, at 1440 and 1024 wide; ghost card; collection editing; reading log; palette in each scope with and without the preview column; indexing state; empty states |
| `motion/library-open.html` | Card → page View Transition frame strip |
| `copy/strings.md` | All new strings, en / zh-CN |

Kit assets unlocked: `hero-library-shelf`, `anim-shelf-arrange` (reserved for this view) and `crosshatch` (held for an unavailable region). Phase 21's disposition table is updated in the resolution.

---

## 6. Order of work

| PR | Contents | Depends on | Size |
| --- | --- | --- | --- |
| A | **W0** tokenizer, text index format, worker, indexer, DB v5, catalogue, query; Settings switch | Phase 22 merged | M–L |
| B | **W1** Library view, cards, collections, sort / filter, reading log, ghost cards, keep on device, desk link | A (library search), Phase 22 (`level`) | M |
| C | **W2** palette scopes, desk-search groups, preview column, actions | A | M |
| D | **W3** release | B, C | S |

B and C can run in parallel after A.

**Task breakdown:**

- **A:** tokenizer (Latin lemma, Han bigrams) · postings encode / decode + round-trip tests · worker protocol (`index-page`, `finish`, `abort`) · indexer scheduler with pause / resume and idle detection · caps and partial records · eviction coupling in `db.ts` · DB v5 upgrade test · catalogue build + incremental updates · BM25, boosts, phrase and prefix matching · snippet extraction · Settings switch + *Remove index*.
- **B:** meta fields + merge rules + backup tests · `libraryModel` (aggregation, sort, filter) · `LibraryView` with virtualised list / grid · `LibraryCard` + menu · collection tabs (add, rename, reorder, delete, drop) · collections popover with mixed state · selection model + keys · reading log · ghost card + hash re-attach · `keepCached` eviction rule + toast · desk link + **L** · hero and shelf animation with ornament memory · View Transition.
- **C:** `Ctrl/⌘ + Shift + F` in `getReaderShortcut` (its modifier branch returns early on Shift today, except for `z`, so the new chord is added before that return) · scope chips + Tab cycling · `useDeskSearch` (debounce, cancellation, readiness) · grouped rows + *Show all* · preview column with `peekRender` crops · uncached flow · Alt + Enter quote · recent searches · `Ctrl/⌘ + F` escalation · index status line.
- **D:** hints, shortcuts table, snapshots, release documents.

---

## 7. Dependencies

- **Incoming:** Phase 22's `PageTextModel` (text source), `VocabContext` and `GlossaryTerm` (catalogue fields), `ReadingLevel` (cards). Phase 21's kit assets and ornament memory.
- **Outgoing:** Phase 24's *Cite this paper* appears in the card menu once it ships. Phase 25's Ask uses `textIndex` postings for candidate pages and the shared tokenizer; the notebook (if approved) uses desk search to find passages (`Ctrl/⌘ + Enter` is reserved for *Send to notebook*).
- **Frozen at the end of this phase:** `TextIndexRecord` format and `TEXT_INDEX_ALGORITHM = 1`, `tokenize()` output, catalogue record kinds.

---

## 8. Acceptance criteria

1. Typecheck, all tests and build pass; main entry `< 500 kB`; entry CSS ≤ 132,960 B; lazy chunks within §3.7.
2. The welcome desk with 3 or fewer documents is unchanged (snapshot); with more, it shows one row and *Library · N*.
3. The Library lists every document (cached and not), sorts and filters as specified, and renders 500 documents within budget; keyboard operation covers every action in the key table.
4. Collections can be created, renamed, reordered, deleted and assigned (menu, drag, multi-select); they survive reload and sync between two profiles; deleting a collection keeps its documents.
5. A ghost card re-attaches the right file by hash and opens at the synced position; the wrong file is refused with an explanation.
6. A kept document survives cache pressure that evicts unkept ones; the exceptional case shows its toast.
7. Reading time equals the sum of the document's stored sessions and is labelled *on this device*.
8. `Ctrl/⌘ + Shift + F` finds a note's comment in another document, a saved word's context, a glossary term and a full-text phrase in an indexed document; Enter lands on the spot with the landing marker; Shift + Enter opens a split window; uncached results explain how to get there.
9. Full-text indexing of 50 cached papers completes in the background with no main-thread long task > 50 ms, pauses within one slice of input, respects the caps, and is removed with its PDF.
10. Searches return within §3.7's budgets on the 200-document benchmark fixture.
11. Zero extra `PdfPage` canvas draws while the Library, palette or indexer are active; CLS 0 when opening the Library and switching scopes.
12. Three themes pass the contrast matrix for cards, chips and marks; en / zh-CN aligned; no `android-port/` changes; no sound or speech features.

## 9. Tests

| File | Covers |
| --- | --- |
| `phase23Tokenize.test.ts` | Latin lemmas, Han bigrams, digits, NFKC, pinyin initials for names |
| `phase23TextIndex.test.ts` | Encode / decode round trip, caps and partial records, algorithm bump rebuild, eviction coupling |
| `phase23Indexer.test.ts` | Scheduling order, pause within a slice (fake clock), worker abort, background document cleanup |
| `phase23Query.test.ts` | BM25 values on a fixture, boosts, phrases, prefix, snippets, recency tiebreak |
| `phase23Catalogue.test.ts` | Build from stores, incremental add / update / remove, memory release |
| `phase23LibraryModel.test.ts` | Aggregated time from sessions, counts, sort and filter combinations, finished rule |
| `phase23Library.test.tsx` | View, keys, selection, collections UI and drag, ghost card flow, keep-on-device, empty states, desk link and **L** |
| `phase23Collections.test.ts` | CRUD, ordering, caps, merge by timestamps and soft delete |
| `phase23DeskSearch.test.tsx` | Scope cycling, groups and *Show all*, preview selection, Enter / Shift + Enter / Alt + Enter, uncached flow, recent searches, `Ctrl/⌘ + F` escalation |
| `phase23Db.test.ts` | DB v4 → v5 upgrade keeps all data |
| `phase10SyncMerge.test.ts`, `phase5Backup.test.ts` (extended) | New meta fields, `keepCached` excluded from snapshots |
| Benchmark fixture `tests/fixtures/library200.ts` | 200 synthetic documents, 10,000 notes, 5,000 words |
| Browser check | Library list / grid, ghost card, palette scopes with preview in three themes; CLS 0; View Transition fallback |

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| Background indexing competes with reading | Only in idle slices and on the desk; pauses on input; one document at a time; switchable |
| IndexedDB quota pressure from the index | Caps per document and in total; evicted with the PDF; *Remove index* |
| Lemma-based matching surprises ("smoothed" finds "smooth") | Exact matches score higher than lemma matches; quoted phrases are exact |
| Han bigrams give noisy matches | Phrase checks on candidate pages; snippets only show real matches |
| The palette becomes two products | Scopes are explicit chips; *Commands* stays the default from `Ctrl/⌘ + K` and looks exactly as today |
| View Transitions vary by browser | Cross-fade fallback; nothing where unsupported |
| Session pruning (200 newest) under-reports reading time | Labelled *on this device*; the reading log shows what's known; raising the cap is a separate decision |

## 11. Non-goals

- Syncing reading sessions or the text index;
- OCR of scanned PDFs for the index;
- Semantic (embedding) search;
- Smart collections or saved searches;
- Importing libraries from other apps (Zotero, Mendeley);
- Phone-specific layouts and `android-port/`.

---

## Appendix A · New strings (excerpt)

| Key | en | zh-CN |
| --- | --- | --- |
| `library.title` | Library | 书架 |
| `library.link` | Library · {count} | 书架 · {count} |
| `library.allTab` | All | 全部 |
| `library.pinnedTab` | Pinned | 已置顶 |
| `library.newCollection` | New collection | 新建分组 |
| `library.collectionsMenu` | Collections… | 分组… |
| `library.timeOnDevice` | {time} on this device | 本机阅读 {time} |
| `library.notHere` | Not on this device · open or drop the file to continue | 不在本机 · 打开或拖入原文件即可继续 |
| `library.differentFile` | This is a different file | 这是另一个文件 |
| `library.keepHere` | Keep on this device | 保留在本机 |
| `library.readingLog` | Reading log | 阅读记录 |
| `library.sessionsLocal` | Reading sessions stay on this device | 阅读记录只保存在本机 |
| `library.filterFinished` | Finished | 已读完 |
| `search.scopeEverything` | Everything | 全部 |
| `search.scopeFullText` | Full text | 全文 |
| `search.yourNote` | your note: {text} | 你的笔记：{text} |
| `search.indexing` | Indexing {done} of {total} documents | 正在建立索引 {done} / {total} |
| `search.openFileToGo` | Open the file to go there | 打开原文件后跳转 |
| `prefs.indexFullText` | Index the full text of cached documents | 为已缓存文档建立全文索引 |
