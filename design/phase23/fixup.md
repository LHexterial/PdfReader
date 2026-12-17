# Phase 23 fix-up: review findings before release (v0.14.0)

**Status:** ready for delegation, 2026-12-17. The design lead reviewed `phase23-library` at `b35921d` against [the brief](brief.md), [the work orders](work-orders.md) and the kit. This file turns the review's findings into four work orders (FX0–FX3). v0.14.0 has not shipped, so the version stays `0.14.0` and What's New is unchanged.

**Companion files:** [brief.md](brief.md) (everything in it still applies), [work-orders.md](work-orders.md), [delegation.md](delegation.md), [copy/strings.md](copy/strings.md).

> **Agents: read in this order.**
> 1. This file, all of it. §1 lists the findings. §2 has new rulings R33–R43, which **add to or override** the brief's rulings where they say so. §3 has every new string.
> 2. Your work order in §5.
> 3. The brief, §2 to §4 and §7 to §8. Its rules, budgets, file bans and evidence duty all still apply, as amended in §4 here.
>
> Where this file and the brief disagree, **this file wins**. Where this file and the code disagree on token values or existing APIs, the code wins: report it in your notes.

---

## 1. Findings this fix-up closes

| # | Priority | Finding | Closed by |
| --- | --- | --- | --- |
| H1 | High | Desk-search rows centre the match in a 160-character window, but rows are one line, so the `<mark>` is cut off. Full-text rows for *label smoothing* read "…. Retrieval-augmented generation grounds answers in docum…". The Library card's snippet line has the same shape | R33 · FX1, FX2 |
| H2 | High | Wall-clock budget assertions fail under the default `npx vitest run`. The lead saw 2 failures in 3 runs: catalogue build 214 ms against 200; 500-document render 155 ms against 100. WP11 was only green with `--maxWorkers=6` | §4.1 · FX0 |
| M1 | Medium | The hero shows only on *All* (R3). Leaving *All* removes the 240px slot, and the tab strip jumps up under the pointer | R34 · FX2 |
| M2 | Medium | The entry-JS budget counted only `index-*.js`. Code moved into preloaded chunks (`lemmatizer` 2,690 B, `middleEllipsis` 827 B) and the preloaded `db` chunk grew by 3,376 B, none of it counted. First-load code grew about 10,068 B, against a budget of 6,144 | R38 · FX3 |
| M3 | Medium | Each collection's ⋯ button sits inside `role="tablist"`. Collection tabs lack `aria-controls`. The selection count is a `role="status"` node that mounts already filled in, so it's often not announced, and clearing the selection is never announced | R35, R37 · FX2 |
| M4 | Medium | *Full text* and *This document* results land on the page with no marker, because neither carries a rect | R36 · FX1 |
| M5 | Medium | The "CLS = 0, Firefox verified" lines in WP2 and WP6–WP10 measured nothing, because Firefox has no `layout-shift` entries. Budget exceptions and test edits were approved by an "architect", and not recorded as owner answers | §4.2 · all |
| L1 | Low | The **+** sits at the far right (`margin-left: auto`). The kit puts it right after the last tab. This deviation isn't listed | R35 · FX2 |
| L2 | Low | The preview header shows the page but not the section (WP9 §4) | R42 · FX1 |
| L3 | Low | Copy gaps. The delete-collection Undo toast reuses `library.collections.deleteBody`. A missing collection toasts `library.collections.label` ("Collections"). `library.hint` asks the reader to drag onto a tab before any collection exists | §3 · FX2 |
| L4 | Low | At ≤ 760px the kit hides `.library-status`, so `library.cacheUse` (R27) disappears on narrow windows | R39 · FX2 |
| L5 | Low | When kept files fill the cache, a newly opened unkept PDF isn't stored (R16 read literally), and nothing tells the reader | R40 · FX3 |
| L6 | Low | Keys typed right after `Ctrl/⌘ + Shift + F`, before the lazy palette mounts, are lost | R41 · FX1 |
| L7 | Nit | Snippets can begin `…. ` (an ellipsis followed by the previous sentence's full stop) | R33 · FX1 |

The lead confirmed these in the code, in the running app at 1440 and 760 wide in Paper and Dark, and against the review board. Everything else in the review held, and stays as it is.

## 2. Rulings

### 2.1 Search

| # | Topic | Ruling | Why |
| --- | --- | --- | --- |
| R33 | Row snippets (H1, L7) | Engines keep the ≤ 160-character window (the preview uses it). **Rows** show a trimmed copy. New pure helper `rowSnippet(snippet: string, marks: [number, number][], lead = 24): { snippet; marks }` in `src/core/search/query.ts`:<br>• If the first mark starts more than `lead` characters after the snippet's start (not counting a leading `…`), cut so that at most `lead` characters precede it. Latin and digits cut at a word boundary, never inside a word. Han and other unspaced scripts cut at a character, never inside a surrogate pair. Prefix `…` and shift every mark.<br>• After any cut (here or in the engines' builders), drop leading punctuation and spaces, so a snippet never begins `…. ` or `…, `.<br>Used by `DeskSearchResults` rows (all kinds) and the Library card's snippet line. Not used by the preview | The match is the reason the row exists. The board shows rows starting a few words before it |
| R36 | Landing for *Full text* and *This document* (M4) | Enter on a `text` or `match` result opens the page as now. Then, once that document's runtime exists (≤ 2 s; otherwise keep the page-only landing), resolve a rect and show the existing landing marker with its pulse, as note landings do.<br>• **The rect:** the paragraph from Phase 22's `loadPageText(doc, instance, page)` whose text contains the first verified match. Use the same `parseQuery` / `matchesTerm` rules as the snippet, and take the first paragraph in reading order.<br>• **New pure helper** `src/core/search/landing.ts`: `landingRect(model: PageTextModel, query: string): NormalizedRect \| undefined`.<br>• Shift + Enter does the same in the new split window.<br>• **Uncached results** keep `openFileToGo`, which then lands the same way.<br>No contract change (`DeskResult` and `FullTextHit` stay as frozen). The preview still never loads a PDF | A page-level jump makes the reader scan the page for what they just found |
| R41 | Typeahead (L6) | `openDeskSearch` starts a short capture: a `window` `keydown` listener in the **capture** phase, live until the palette input takes focus or 1,000 ms pass, whichever is first.<br>• It records printable keys (`key.length === 1`, no Ctrl, ⌘ or Alt, not composing, not repeat) and calls `preventDefault()` on them.<br>• `CommandPalette` reads them once on mount through `takeDeskSearchRequest()`, appended to the request's `query` (no new export).<br>• Entry JS for this ≤ 256 B | Desk search is a "start typing" surface. The palette chunk is lazy by design (brief §4.1.1) and must stay lazy |
| R42 | Preview "where" (L2) | The preview header shows `search.where` ("p. {page} · {section}"), with the section from `sectionAt(flattenSections(outline, numPages, 3), page)` (`src/core/pdf/outlineSections.ts`). The outline is the open tab's runtime outline if there is one, else the document's stored `inferredOutline`. With no section, it falls back to `vocab.pageShort` as now. No PDF is loaded for this | WP9 §4 asked for page and section. The data is already in memory |

### 2.2 Library

| # | Topic | Ruling | Why |
| --- | --- | --- | --- |
| R34 | The hero slot (M1). **Amends R3** | Whether the Library has a hero slot is decided **once, when it opens**. It has one if it opens on *All* at ≥ 760px with ≥ 1 document. The slot then stays for the whole visit, across tab changes, filters, search and selection, until the Library closes.<br>• **Its content:** the shelf (still after its one play, R4). While the current tab is an **empty collection**, the slot holds `EmptyCollectionIllustration` instead (132 × 99, centred in the slot), and the panel shows only the `library.empty.collection` text. The two cross-fade with the kit's `p23-fade-in` (`--dur-2`, opacity only). Under either reduced-motion path they swap at once.<br>• **No slot:** when the Library opens on *Pinned* or a collection (palette, `openLibrary({ collection })`), or narrow. Then an empty collection shows its drawing in the panel, as now.<br>• Crossing 760px while open shows or hides the slot. That is a resize, not an interaction.<br>Still one drawing per view | The tab strip must not move when a tab is clicked (brief §4.2, R21's principle) |
| R35 | Collection tab controls (M3, L1). **Amends WP7 §1** | • **Per-tab ⋯:** removed. `role="tablist"` holds only `role="tab"` children, plus the inline name field while adding or renaming (kit contract).<br>• **One actions button** (`IconButton`, `Ellipsis`, label `library.menuAria` with the collection's name, `aria-haspopup="menu"`) sits at the **end** of `.collection-tabs-row` (`margin-left: auto`). It shows only while the current tab is a live collection, and opens the existing collection menu anchored to the selected tab. Appearing at the end of the row moves nothing.<br>• **Order in the row:** tabs, **+** directly after the last tab (as the kit and board show; remove its `margin-left: auto`), then the actions button.<br>• **`aria-controls`:** the selected tab gets `aria-controls="collections-panel"`, as `IndexTabs` does.<br>• **Keys:** right-click, ContextMenu, Shift + F10, F2, Delete and Alt + ← / → on a tab are unchanged | ARIA allows only tabs in a tablist. A single button outside the strip keeps the pointer path |
| R37 | Selection announcements (M3) | `LibraryView` renders one visually hidden `aria-live="polite"` region that is **always mounted**, at the root and outside the toolbar row. It announces `library.selected` whenever the selection count changes to a non-zero value, and `library.selection.cleared` when it goes to zero. The visible count in the selection bar loses `role="status"` | A live region must exist before its text changes |
| R39 | Cache use on narrow windows (L4). **Supersedes** the kit's `@media (max-width: 760px) { .library-status { display: none } }` | At ≤ 760px, `.library-status` moves to its own line under the toolbar (`min-height: 24px`, `--text-xs`, `--muted`, right-aligned). It is always present, showing `library.count` normally and `library.cacheUse` while *Not on this device* is pressed. Its box never appears or disappears with the filter | R27 and brief §4.1.2: always say what's on this device |
| R40 | A file that couldn't be kept (L5) | When `saveDocument` does not cache an **unkept** PDF because kept documents alone fill the budget (the `cache = false` branch of `enforceBlobBudget`), it emits the id through a new listener API beside R16's: `onCacheSkipped(listener: (ids: string[]) => void): () => void` in `db.ts`, called after commit as `onKeptEvicted` is. `CacheNotices` shows `library.notCached` with the document's name, once per id per page load | Brief §4.1.2. The behaviour is right; the silence isn't |
| R43 | First-use hint copy (L3) | Show `library.hintStart` while there are no live collections, and `library.hint` once there is ≥ 1. One hint id (`'library'`), same spending rules (dismiss, first pin, first drag) | Don't suggest a drag that has nowhere to go |

### 2.3 Platform

| # | Topic | Ruling | Why |
| --- | --- | --- | --- |
| R38 | First-load budget (M2). **Replaces** brief §4.3's entry-JS row for Phase 23 | **First-load JS** means the entry `index-*.js` plus every JS file `dist/index.html` preloads, **excluding** the two locale dictionaries (`en-*.js` and the zh-CN `message-*.js`), measured in raw bytes.<br>• **Baseline:** the lead measured 749,093 B at `9a35897`. FX3 re-measures it and uses its own figure.<br>• **Budget:** Phase 23 growth ≤ **8,192 B**. It's raised from 6,144 because WP1's storage contracts must load with `db.ts` (+3,073 B in that module).<br>• **Current:** about 10,068 B, so FX3 cuts at least ≈ 1,900 B (plus whatever FX1's R41 adds).<br>• **Lock:** a new case in `tests/phase6Pwa.test.ts` asserts the ceiling. The ceiling is the measured result after FX3's cuts, rounded **up** to the next 256 B, and never above baseline + 8,192.<br>• **If 8,192 can't be reached** without changing behaviour, stop and ask the owner, with the attribution table (§5, FX3 step 2) | Budgets must measure what the reader downloads before the desk appears |

## 3. New strings

FX0 appends this table to [`copy/strings.md`](copy/strings.md) as a new section `## Fix-up (FX0)` (before `## Release (WP11)`), then adds every row to `src/i18n/en.ts` and `src/i18n/zh-CN.ts` with exactly these values. `tests/phase23Assets.test.ts` then checks them like every other row. Conventions are those at the top of `strings.md`.

| Key | English | 简体中文 |
| --- | --- | --- |
| `library.collections.deleted` | Deleted “{name}”. Its documents stay in the library. | 已删除分组“{name}”，其中的文档仍在书架上 |
| `library.collections.missing` | That collection no longer exists. | 这个分组已不存在 |
| `library.hintStart` | Press P to pin a document. Use + to start a collection. | 按 P 置顶文档，点 + 新建分组 |
| `library.selection.cleared` | Selection cleared | 已取消选择 |
| `library.notCached` | {name} wasn’t saved on this device: the files you keep fill the space. | 你保留的文件已占满空间，“{name}”未保存到本机 |
| `search.where` | p. {page} · {section} | 第 {page} 页 · {section} |

Uses:
- `library.collections.deleted`: the Undo toast after deleting a collection. It replaces the `deleteBody` reuse in `deleteCollectionWithUndo`. `deleteBody` stays in the confirmation dialog.
- `library.collections.missing`: the error toast when assigning to a collection that is gone. It replaces `library.collections.label` in `useLibrary.assign`.
- The other four are used by R43, R37, R40 and R42.

No other new copy. If a work order needs a string that isn't here, stop and ask (brief §4.8).

## 4. Rules that change for this fix-up

### 4.1 Timing assertions (H2)

- A new helper `tests/budget.ts` exports `PERF = process.env.LEXIPDF_PERF === '1'` and `budget(ms: number): number`. That returns `ms` when `PERF`, else `ms * 4`.
- **Every wall-clock assertion** in `tests/phase23*.test.ts(x)` uses `expect(x).toBeLessThanOrEqual(budget(N))`, where `N` is the brief's number. That covers the catalogue (build, slice, query), full text (candidates, snippets), the desk-search engine table, the library model, and the 500-document render.
- Counts, slice counts and memory estimates are not timings and keep their exact assertions.
- **The default suite** (`npx vitest run`, no flags) must pass three runs in a row on the developer machine, with nothing else changed.
- **The budget run** proves the real numbers, and each FX's notes record it:

```bash
LEXIPDF_PERF=1 npx vitest run tests/phase23Catalogue.test.ts tests/phase23FullText.test.ts tests/phase23DeskSearchEngine.test.ts tests/phase23LibraryModel.test.ts tests/phase23Library.test.tsx --maxWorkers=1
```

### 4.2 Evidence (M5)

- **Layout shift is measured only in a Chromium-based browser** (`PerformanceObserver({ type: 'layout-shift' })`, brief §9 snippet). Record every entry, including those with `hadRecentInput`, and the sum must be 0. Firefox may be used for screenshots and behaviour, never for CLS or long tasks.
- Each notes file has an **Approvals** table: what was asked, who answered (the owner by name, or "lead review 2026-12-17" for rulings in this file), and the answer. A change approved by anyone else is a deviation.
- Screenshots come from the real app at 1×, as in brief §7. Board comparisons put the board crop left and the app crop right.

### 4.3 Budgets for the fix-up

| Budget | Limit |
| --- | --- |
| First-load JS (R38) | Phase 23 growth ≤ 8,192 B, locked by `tests/phase6Pwa.test.ts` |
| Entry CSS | +0 B for FX0–FX3, except FX2's R39 line (≤ 128 B). Hard cap 132,960 B |
| Library chunk (JS + CSS, with `LibraryCardDrop`) | ≤ 28 kB gzip (now ≈ 22.4) |
| Desk-search chunk (results, facade, query, catalogue, tokenize, client) | ≤ 18 kB gzip (now ≈ 17.65; R33, R36 and R42 must fit, or move into their own lazy chunk ≤ 12 kB) |
| `CORE_ASSETS` | No Phase 23 lazy chunk or worker added |

## 5. Work orders

Waves and branches. Each work order is cut from `phase23-library` after its wave's dependencies have merged, and merges back with `--no-ff` once its evidence is complete. The worktree, commit-style and attribution rules are those in [delegation.md](delegation.md).

```
 wave 1   FX0  copy + timing helper                 phase23/fx0-copy-and-budgets
 wave 2   FX1  search fixes  ·  FX2  library fixes   phase23/fx1-search · phase23/fx2-library     (parallel)
 wave 3   FX3  first load, cache notice, close-out   on phase23-library itself
```

| File | Owner in the fix-up |
| --- | --- |
| `design/phase23/copy/strings.md`, `src/i18n/en.ts`, `src/i18n/zh-CN.ts`, `tests/budget.ts`, timing lines in `tests/phase23*.test.ts(x)` | FX0 |
| `src/core/search/query.ts`, `src/core/search/textIndexClient.ts` (the snippet cut only), new `src/core/search/landing.ts`, `src/components/layout/DeskSearchResults.tsx`, `src/components/layout/deskSearch.css`, `src/components/layout/CommandPalette.tsx`, `src/store/deskSearchView.ts`, `src/components/library/LibraryCardDrop.tsx` (`openFileToGo` landing only) | FX1 |
| `src/components/library/{LibraryView,LibraryCard,CollectionTabs}.tsx`, `src/components/library/{library,CollectionTabs}.css`, `src/store/useLibrary.ts` | FX2 |
| `src/core/storage/db.ts`, `src/components/library/CacheNotices.tsx`, `tests/phase6Pwa.test.ts`, entry modules for size cuts (FX3 §Specification 1), `design/STYLE_GUIDE.md`, `resolutions/23-phase23-resolution.md`, `design/phase23/evidence/FX*/` | FX3 |

FX2's Library card snippet imports FX1's `rowSnippet`. FX2 does that step **last**, after FX1 has merged and FX2 has merged `phase23-library` into its branch. Every other FX2 step is independent.

---

### FX0 · Copy and timing helper

**Goal.** Put the six strings in, and make the default suite deterministic, so FX1 and FX2 can prove three green runs.

**Depends on.** Nothing.

**Specification.** §3 and §4.1, exactly.

**Steps**
1. Cut `phase23/fx0-copy-and-budgets`.
2. Append §3's table to `strings.md` as described. Add the keys to both locales, grouped beside their neighbours (`library.collections.*`, `library.hint`, `library.selected`, `library.keptEvicted`, `search.folio`).
3. Write `tests/budget.ts`. Convert every timing assertion listed in §4.1. Change **nothing else** in those tests: no functional assertion is loosened, removed or reordered.
4. Run the default suite three times, then the budget run once.

**Files.** Those in the ownership table. Touch nothing else.

**Acceptance**
- `phase23Assets` passes with the six new rows. The en and zh-CN key sets are equal, and no Chinese value ends with `。`.
- `npx vitest run` passes three runs in a row with no flags. The budget run passes, and its numbers are in the notes.
- Entry JS and CSS change by 0 B. (The strings land in the locale chunks; record their growth.)

**Tests.** The existing files, edited only as §4.1 says. List every edited line in the notes.

**Evidence.** `evidence/FX0/notes.md` (brief §7 skeleton plus **Approvals**), with the three run summaries and the budget run's numbers.

---

### FX1 · Search fixes

**Goal.** Rows show why they matched, results land on the words, the preview says where, and nothing typed is lost.

**Depends on.** FX0.

**Specification**
1. **R33.**
   - Add `rowSnippet` to `query.ts`. Apply it in `ResultContent` (every kind, including recent-search rows, which have no marks and are unchanged).
   - Fix the leading-punctuation cut in both `buildSnippet` (`query.ts`) and `snippet` (`textIndexClient.ts`).
   - The preview keeps the full snippet and the page text.
2. **R36.**
   - Write `landing.ts` (pure).
   - In `DeskSearchResults.activate`, for `text` and `match` rows: open as now, then wait for the tab's runtime (subscribe to the reader store, or reuse an existing "runtime ready" signal; give up after 2 s), load the page text model, and call `goToPage(page, rect, true)` in the window that opened it.
   - The same applies after `openFileToGo` re-attaches and opens (change only its landing call in `LibraryCardDrop.tsx`).
   - Never call `loadPageText` for a document that isn't open.
3. **R42.** The preview header uses `search.where` with the section, or `vocab.pageShort`.
4. **R41.**
   - Capture in `deskSearchView.ts`: start in `openDeskSearch`; stop on the palette's focus, or after 1,000 ms.
   - `takeDeskSearchRequest()` returns `{ scope, query: request.query + typed }`. `CommandPalette` already reads it once on mount, so no change there beyond placing the caret at the end.
   - Ctrl/⌘ + K is out of scope.
5. Keep R20, R21 and R22 exactly as they are. *Commands* scope is untouched.

**Files.** FX1's rows in the ownership table. Touch nothing else.

**Acceptance**
- **Rows.** For *label smoothing* on the brief §9 test set, every full-text row shows the marked words in the visible line at 1440 and 1024 wide.
  - A note whose quote is 300 characters with the match at character 250 shows the mark in its row.
  - Han text: `两个字` deep in a long Chinese line shows its mark, and the cut never splits a surrogate pair.
  - No snippet starts with `…` followed by punctuation.
- **Landing.** Enter on a *Full text* row lands with the landing marker on the paragraph containing the match. The same holds for *This document* rows, for Shift + Enter into a split, and for an uncached row after re-attaching. If the document's runtime doesn't arrive within 2 s, the page-only landing still happens and nothing throws.
- **Preview.** The preview shows "p. 4 · Section 4" (or the inferred heading) when an outline exists, and "p. 4" when none does. Previewing still never calls `getDocument` (the existing spy test passes unedited).
- **Typeahead.** Pressing Ctrl/⌘ + Shift + F and typing *label* immediately, on a cold start with the chunk not yet loaded, puts *label* in the input. Entry JS for R41 ≤ 256 B.
- **Layout and size.** CLS = 0 (Chromium) for scope change, Show all, preview update and landing. The desk-search chunk fits §4.3.
- The default suite is green three times. The budget run passes.

**Tests**
- `tests/phase23Query.test.ts` (add): `rowSnippet` for Latin, Han, a surrogate pair, a mark at the start (unchanged), and the punctuation cut.
- `tests/phase23Landing.test.ts` (new): `landingRect` on a hand-built page text model (first paragraph wins, phrase across a line break, no match returns undefined).
- `tests/phase23DeskSearch.test.tsx` (add):
  - the row shows the mark;
  - Enter on a text row calls `goToPage` with a rect once the runtime appears;
  - Enter falls back to page-only after 2 s (fake timers);
  - the preview shows `search.where`;
  - typed-ahead keys reach the input.

**Evidence**
- `evidence/FX1/notes.md`.
- `palette-everything--paper--en.png`, `palette-everything--dark--zh.png` (rows with visible marks).
- `palette-everything--board-vs-app.png`.
- `landing-fulltext--paper--en.png` (the marker on the paragraph).
- `preview-where--paper--en.png`.

---

### FX2 · Library fixes

**Goal.** The tab strip stays still, the tab strip is valid ARIA, selection is announced, narrow windows keep the cache line, and the copy says the right thing.

**Depends on.** FX0. Its card-snippet step also needs FX1 merged.

**Specification**
1. **R34.**
   - `LibraryView` decides `heroSlot` once on mount (initial tab `all`, not narrow, ≥ 1 card) and keeps it in state for the visit. The viewport subscription still hides it at ≤ 760px.
   - `Shelf` stays mounted while the slot exists.
   - On an empty collection tab, the slot renders `EmptyCollectionIllustration` (still, `aria-hidden`) in place of the shelf, and the panel shows only `library.empty.collection`. Without a slot, the empty state is unchanged.
   - Remove the hero condition `tab === 'all'` from `showHero` and from the window's `layoutKey`, and keep the row-offset logic stable.
2. **R35.**
   - In `CollectionTabs.tsx`, remove the per-tab ⋯. Add the single actions button after **+**, shown when `current` is a live collection, opening the existing `CollectionPanel` anchored to the selected tab's button.
   - Selected tab: `aria-controls="collections-panel"`.
   - `CollectionTabs.css`: **+** loses `margin-left: auto`, and the actions button gets it.
   - Props stay frozen (brief §3.2).
3. **R37.** Add the always-mounted live region in `LibraryView`, and remove `role="status"` from `.library-selection-count`.
4. **R39.** Narrow status line in `library.css`. The ≤ 128 B allowance is for library.css only if any rule must sit in entry CSS. It shouldn't need to: `library.css` is lazy.
5. **R43 and §3 copy.**
   - `library.hintStart` versus `library.hint` in `LibraryView`.
   - `library.collections.deleted` (with `{ name }`) in `deleteCollectionWithUndo`.
   - `library.collections.missing` in `assign`.
6. **R33 (last step, after FX1 merges).** `LibraryCard`'s `Snippet` renders `rowSnippet(hit.snippet, hit.marks)`.

**Files.** FX2's rows in the ownership table. Touch nothing else.

**Acceptance**
- **R34.**
  - Open the Library on *All* at 1440 × 900, then click *Pinned*, a collection, an empty collection and *All* again. The tab strip's `getBoundingClientRect().top` is identical every time, and CLS = 0 (Chromium, input shifts included).
  - The empty collection shows the drawing in the slot and the text in the panel, never two drawings.
  - Opened directly on a collection through the palette: no slot, and the empty art sits in the panel.
- **R35.**
  - Running axe (or the ARIA rules in `tests/phase23CollectionsUi.test.tsx`) on the tab strip finds no non-tab child of the tablist.
  - Every keyboard path still works: right-click, ContextMenu, Shift + F10, F2, Delete, Alt + ← / →.
  - **+** sits directly after the last tab, as in board scene `library-tabs`.
- **R37.** Selecting one card, then three, then clearing updates the live region's text to *1 selected*, *3 selected*, *Selection cleared*. The region node is the same node throughout.
- **R39.** At 760 × 1000, pressing *Not on this device* shows `library.cacheUse` on the status line with CLS = 0.
- **Copy.** Deleting a collection toasts `library.collections.deleted` with Undo. The hint reads `library.hintStart` with no collections and `library.hint` with one.
- **Card snippet.** Library search for a phrase deep in a note shows the mark in the card's snippet line.
- The default suite is green three times. The Library chunk fits §4.3.

**Tests.** Add to the existing files; don't edit their other assertions:
- `tests/phase23Library.test.tsx`: the slot persists across tabs; the empty collection uses the slot; no slot when opened on a collection; the live region; the narrow status line.
- `tests/phase23CollectionsUi.test.tsx`: tablist children; `aria-controls`; the actions button shows only on a collection and opens the menu; **+** order; the deleted toast; the missing-collection toast.

**Evidence**
- `evidence/FX2/notes.md`.
- `library-tabs-switch--paper--en.png`: All and a collection side by side, with the strip aligned.
- `library-empty-collection--paper--en.png`: the art in the slot.
- `library-tabs--board-vs-app.png`.
- `library-ghost--760--paper--en.png`: the cache line on narrow.
- `library-hint-start--paper--zh.png`.

---

### FX3 · First load, the cache notice and close-out

**Goal.** Measure what the reader downloads, bring it inside R38, tell the reader when a file couldn't be kept, and re-verify the phase.

**Depends on.** FX0, FX1, FX2 merged. Runs on `phase23-library`.

**Specification**
1. **Attribution.**
   - Build both `9a35897` and the integration tip with `--sourcemap` into a scratch folder outside the repository.
   - For each first-load JS file, attribute bytes per source module (any source-map reader; `source-map-js` is already installed).
   - Write the table into the notes. The lead's measurement, for orientation:

   | Module | Δ bytes |
   | --- | ---: |
   | `src/core/storage/db.ts` (in `db-*.js`) | +3,073 |
   | `WelcomeScreen.tsx` | +1,477 |
   | `pendingRemoval.ts` | +851 (allowance 512) |
   | `App.tsx` | +340 |
   | `useReadingSessionStore.tsx` | +318 |
   | `shellActions.tsx` | +303 |
   | `libraryView.ts` | +286 |
   | `useReaderShortcuts.ts` | +251 |
   | `deskSearchView.ts` | +164 |
   | `lemmatizer`, `middleEllipsis` | split into new preloaded chunks |

2. **Cuts**, with no behaviour change. Candidates, in order of expected yield:
   - (a) Move `textIndexStorage` and its helpers out of `db.ts` into a lazy `src/core/storage/textIndexStorage.ts` that imports `getDatabase`. `saveDocument`, `removeDocument` and eviction keep deleting from the `textIndex` store by name inside their own transactions (R17 holds). Update its importers' import paths: indexer, client, runtime, settings pane, `DeskSearchResults`, tests. An import-path-only edit in another lane is allowed here; list each one.
   - (b) Bring `pendingRemoval.ts` to ≤ 512 B without losing synchronous hide, Undo, or unload safety.
   - (c) Find out why `lemmatizer` and `middleEllipsis` became preloaded chunks, and whether a static import from a shell module can become dynamic.
   - (d) Anything else the attribution shows.

   Stop at ≤ 8,192 B of growth. If that isn't reachable, stop and ask (R38).
3. **The guard.** Add a case to `tests/phase6Pwa.test.ts` (an addition, not an edit) that sums the R38 set from the built `dist/index.html` and asserts the ceiling.
4. **R40.**
   - In `db.ts`, collect skipped ids in the `cache = false` branch, add `onCacheSkipped`, and emit after commit as `onKeptEvicted` does.
   - `CacheNotices` subscribes and toasts `library.notCached`, using the name from recents, else `readerStorage.getDocument`.
5. **Close-out.**
   - Re-run the cross-check for every finding in §1 and every ruling R33–R43, and write one line each (*holds* / *fixed in <commit>* / *open*).
   - Re-measure CLS in Chromium for every interaction in the WP6–WP10 acceptance lists, so the Firefox figures are replaced.
   - Style guide §10.15:
     - the hero slot for the visit (R34);
     - the collection actions button and **+** order (R35);
     - the narrow status line (R39);
     - row snippets lead with the match (R33).
   - Append a `## 修订（复核后）` section to `resolutions/23-phase23-resolution.md`, in Chinese, listing H1–L7 and how each was closed.

**Files.** FX3's rows in the ownership table, plus the import-path edits of step 2(a). Touch nothing else.

**Acceptance**
- First-load JS growth ≤ 8,192 B over FX3's measured baseline, locked by the new guard. Entry CSS ≤ 132,960 B. `CORE_ASSETS` gains no Phase 23 lazy chunk.
- R17 still holds: `tests/phase23Db.test.ts` passes unedited.
- With kept documents filling a small temporary budget, opening an unkept PDF toasts `library.notCached` once, naming it. Nothing is evicted.
- Brief §6 holds in full, with the R38 budget in place of the old entry row. The default suite is green three runs in a row. The budget run passes.
- Every §1 finding is *holds* or *fixed*. Any *open* line has an owner answer recorded under Approvals.

**Tests**
- `tests/phase6Pwa.test.ts` (add the R38 case).
- `tests/phase23Db.test.ts` (add): skipped-cache listener, committed only.
- `tests/phase23Ghost.test.tsx` (add): the `library.notCached` toast.

**Evidence**
- `evidence/FX3/notes.md`, with the attribution table, the before and after first-load figures, the Chromium CLS table, the cross-check table and Approvals.
- `not-cached--paper--en.png`.

## 6. Agent prompt

Hand each agent this, with `<n>` and `<slug>` filled in:

> You are implementing work order **FX<n>** of the LexiPDF Phase 23 fix-up. Read `design/phase23/fixup.md` in full first, then `design/phase23/brief.md` §2–§4 and §7–§8. Work in your own worktree on `phase23/fx<n>-<slug>`, cut from `phase23-library` (FX3 works on `phase23-library` itself). Touch only the files your work order lists. If the fix-up, the brief and the code disagree, or a ruling can't be met, stop and ask the owner, and record the question and answer under **Approvals** in `design/phase23/evidence/FX<n>/notes.md`. Measure layout shift only in a Chromium-based browser. Done means: your acceptance list holds, `npx tsc --noEmit` and `npm run build` pass, `npx vitest run` passes three runs in a row with no flags, the budget run in §4.1 passes, and your evidence folder is complete. Commit in the repository's style (`fix(phase23): …`, `test(phase23): …`, `docs(phase23): …`). Don't push, rebase shared branches or open pull requests.
