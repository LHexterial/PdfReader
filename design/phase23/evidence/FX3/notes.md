# FX3 · First load, the cache notice and close-out

FX3 started with a delegated agent, which stopped when it ran out of credits. The design lead (Claude) finished it on `phase23-library` on 2026-12-17, reviewing the agent's uncommitted work first. FX0, FX1 and FX2 were already merged (`afe53d7`, `3472a39`, `d0669d8`).

## State inherited

The agent left 20 modified files and one new file, none committed, and screenshots with no notes. Each piece was reviewed, then kept, changed or reverted.

| Agent's change | Decision | Why |
| --- | --- | --- |
| Moved the text-index storage into a lazy `src/core/storage/textIndexStorage.ts`. `saveDocument`, `removeDocument` and eviction still delete from the `textIndex` store inside their own transactions. Import paths were updated in the indexer, client, `DeskSearchResults`, `textIndex.saveIndexWithCap` and three tests. | Kept | This is FX3 cut (a). R17 holds: `phase23Db` passes, and its kept-cache test is unedited. |
| `router.ts` loads `onlineProviders` on demand (−1,944 B from first load) | Kept | Cut (d). It only runs on network lookups, which were already asynchronous. |
| R40: `onCacheSkipped`, `CacheNotices` toast, and tests in `phase23Db` and `phase23Ghost` | Kept, plus a fix to `db.ts` (below) | Matches R40. Skips that happen before the notice host mounts are buffered and delivered when it subscribes. |
| R38 guard in `tests/phase6Pwa.test.ts` (it ran a second production build) | Kept; the build is now shared and the ceiling re-set | Two builds running in parallel with the timing tests made the suite less stable. |
| `TopBar.tsx` inline width and a negative margin, `.theme-menu` translate in `app.css`, `.document-tab` translate in `annotations.css`, and an `EmptyState` key in `LeftSidebar.tsx` | **Reverted** | Phase 23 never touched these files (`git diff 9a35897` is empty for all four). The shifts FX1 handed over already existed in v0.13. Because a transform does not count in layout-shift scoring, the theme-button change hid the jump from CLS while the button still visibly moved. It also dropped the desk-delta centring rule, and the document-tab change visibly moved the connected tab down 5px. See Deviations. |
| `LibraryCard`: re-mount `.library-card-text` when counts appear | **Replaced** | Re-mounting hides the title jump from CLS but not from the eye. The counts line is now always reserved (`min-height: var(--leading-xs)` in `library.css`), so the title never moves. |
| `LibraryView`: re-mount the filter group and status line when the sort changes; reduced-motion card keys include the view; focus restore depends on `view`; `CollectionTabs` editor and **+** keys include `tabs.length` | Kept | This is the box-replacement technique the owner approved in FX2 ("Replace moved boxes on editor and order changes"). The sort chip's label width changes with the reader's own choice, and the replaced boxes keep focus and order. Listed under Deviations so the technique stays visible. |
| `STYLE_GUIDE.md` §10.15 for R33, R34, R35 and R39 | Kept, plus one line on cards | |

## Work completed in this session

1. **First-load attribution and cuts (R38).**
   - The seven Phase 23 icons (`PinMark`, `Collections`, `KeepOnDevice`, `NotOnDevice`, `ReadingLog`, `DeskSearch`, `TextIndex`) were compiled into the entry. Because the entry imports `icons/index.tsx` for other icons, the whole module lands in the entry chunk, even though only lazy chunks use these seven.
   - They now live in `src/components/icons/library.tsx`. They are unchanged, and `design/phase23/tools/build-icons.mjs` now points to that file. Only the lazy Library, palette, results and log modules import them, and they load as a 706 B gzip lazy chunk that is not precached.
   - Saving: 1,965 B of first-load JS.
2. **Eviction defect found while verifying R40.**
   - Before deciding that an unkept incoming PDF could not fit beside the kept ones, `enforceBlobBudget` evicted every unkept cached file. A reader near the limit could lose all their unkept cached files and still not have the new PDF stored.
   - The decision is now made up front, and only when kept files exist. With no kept files, the newest PDF is still cached even if it alone exceeds the budget, as `tests/storage.test.ts` requires.
   - New regression test in `phase23Db`.
3. **The guard.**
   - `phase6Pwa` now builds once and shares the output between the PWA precache check and the R38 sum. A failed build now reports its stderr and signal.
   - Ceiling: 755,200 B.
4. **Strict benchmarks have a script.** `npm run test:perf` runs fix-up §4.1's command exactly, so the original limits stay enforceable with one command. The default suite keeps the ×4 headroom.
5. **Card counts line reserved** (above), and §10.15 updated.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| FX1 handed "shell shifts on first open and across documents" to FX3 | Recorded, not changed | Desk → reader produced one entry of 0.0089 (top bar end, wordmark, document tab strip). Switching documents produced 0.00003 per switch. These come from the v0.13 top bar and document tabs, which Phase 23 did not change. Fixing them means redesigning the reader chrome, so it belongs in its own change. See Open questions. |
| Fix-up §4.2: count every layout-shift entry | Kept the FX2 box-replacement keys for sort, filters and view switches | Owner-approved in FX2. The movement is a direct result of the reader's own choice, and focus is preserved. |
| R38 cut (b): `pendingRemoval.ts` to ≤ 512 B | Not done (851 B) | The phase is at +5,975 B against 8,192 B. Shrinking it would risk the synchronous hide and Undo for no budget need. |
| Fix-up §4.3 desk-search chunk ≤ 18 kB gzip | **Over budget; accepted by the owner.** See "Search chunk budget" below | The fix-ups need this code, and the extra icon bytes left the entry |

### Search chunk budget (accepted deviation)

Fix-up §4.3 set the desk-search code at ≤ 18 kB gzip. FX0–FX2 read that as 18 KiB (18,432 B). Read strictly, 18,000 B, with everything the first search downloads counted, the budget is exceeded.

| What is counted | gzip B | Against 18,000 | Against 18,432 |
| --- | ---: | ---: | ---: |
| Listed members (results JS+CSS, `query`, `catalogue`, `tokenize`, `textIndexClient`) | 18,167 | +167 | −265 |
| Plus the shared Phase 23 icon chunk the results import | 18,873 | +873 | +441 |
| `landing` (only when a result is opened, not on first search) | 298 | — | — |

Where it comes from:
- **The fix-up's own work.** R33 row snippets, R36 landing and R42 section preview took the members from about 17.65 kB to 18.17 kB. `landing` was split out as §4.3 allows.
- **The icons.** Two of the seven icons in the shared 706 B chunk are used by search results. They moved out of the entry, so this is not new weight for the reader: first-load JS fell by 1,965 B, and the icons now load only when Library or search opens.

The owner accepted this on 2026-12-17. A later phase should start from 18,873 B (members plus icons) as the search figure.

### The first-load guard is a ratchet (intentional)

The guard in `tests/phase6Pwa.test.ts` asserts ≤ 755,200 B, which is 132 B above this build (755,068 B). R38 asked for exactly that: the measured result after FX3's cuts, rounded up to the next 256 B.
- **Why so tight.** The guard is a ratchet, not an allowance. Any first-load growth fails the suite, so every byte added to the entry or its preloads becomes a visible decision. Phase 23 lost about 10 kB of first-load growth before the review because no guard was in place.
- **What it does not hold back.** Phase 23 used 5,975 B of its 8,192 B budget. The unused 2,217 B (up to 757,285 B) is not carried over. Lazy chunks, workers, CSS and locale dictionaries are not counted, so most feature work never meets this guard.
- **How later phases change it.**
  1. A phase that must add first-load code sets its own first-load budget in its brief.
  2. It measures, then raises the ceiling in the same change, rounding up to the next 256 B.
  3. It records the old figure, the new one and the reason, in the test comment and its evidence notes.
  4. The `< 500,000 B` entry ceiling and the v0.13 baseline stay as they are.

## Open questions

None. The owner accepted the v0.13 shell shift as a separate change after the release.

## Contracts

- No changes to the public `DeskResult`, `FullTextHit`, `PageTarget` or store APIs.
- `textIndexStorage` keeps its API and moves to `src/core/storage/textIndexStorage.ts`.
- `db.ts` adds `onCacheSkipped(listener): () => void`, which fires after commit. Ids skipped before the first subscriber are delivered when it subscribes.
- `LexiDatabase` is now exported as a type, for the storage split.
- Icons: the Phase 23 icons import from `components/icons/library`. The Phase 16 and Phase 22 icons stay in `components/icons`.

## Sizes

Raw bytes from `vite build`. "First-load JS" is fix-up R38's set: the entry plus every preloaded JS file in `dist/index.html`, minus the `en-*.js` and `message-*.js` locale chunks. Both builds came from this machine and this toolchain.

| Build | First-load JS B | gzip B | Entry JS B | Entry CSS B |
| --- | ---: | ---: | ---: | ---: |
| v0.13 `9a35897` (re-measured) | 749,093 | 239,728 | 223,503 | 128,904 |
| FX2 merged `d0669d8` (FX2 notes) | 759,473 | — | 227,369 | 131,047 |
| Agent's uncommitted FX3 | 757,194 | 242,366 | 225,782 | — |
| **Final** | **755,068** | **241,786** | **223,614** | **131,047** |

Phase 23 growth: **+5,975 B**, against a budget of 8,192 (R38). The guard locks 755,200 B. Entry CSS stays under the 132,960 B cap.

Attribution, per source module, of first-load bytes against v0.13 (source-map build; the totals include source-map comments):

| Module | Δ B | Note |
| --- | ---: | --- |
| `src/core/storage/db.ts` | +2,405 | WP1 contracts, minus text-index storage, plus R40 |
| `WelcomeScreen.tsx` | +1,497 | WP6 desk link and the "more in the Library" row |
| `pendingRemoval.ts` | +851 | WP4 deferred removal |
| Rolldown runtime and glue | +657 | Two new shared chunks |
| `middleEllipsis.ts` | +454 | Now a shared chunk (entry and Library) |
| `deskSearchView.ts` | +412 | R41 typeahead capture |
| `App.tsx`, `useReadingSessionStore.tsx`, `shellActions.tsx`, `libraryView.ts`, `useReaderShortcuts.ts`, `useReaderStore.tsx`, `router.ts` | +1,851 | Shortcuts, session time, palette commands |
| `src/components/icons/index.tsx` | 0 | Was +1,965, moved to the lazy `library.tsx` |
| `onlineProviders.ts` | −1,944 | Lazy since FX3 |
| `shortcuts.ts`, `useVocabStore.tsx` | −292 | |

`lemmatizer` and `middleEllipsis` became preloaded chunks (cut c) because lazy Phase 23 modules (`tokenize`, `LibraryView`) now share them with the entry. Rolldown hoists a shared module into its own chunk. The bytes were already in first load, and the split costs only import glue. Both chunks are precached as first-load files. No lazy Phase 23 chunk was added to `CORE_ASSETS`: 34 entries against v0.13's 32, the two additions being those shared chunks.

Lazy chunks, gzip level 6:

| Chunk set | gzip B | Budget |
| --- | ---: | ---: |
| Library (`LibraryView` JS+CSS, `LibraryCardDrop` JS+CSS) | 23,053 | 28,672 |
| Phase 23 icons (`library-*.js`, shared by Library and search) | 706 | own chunk ≤ 12,288 |
| Desk search (results JS+CSS, `query`, `catalogue`, `tokenize`, `textIndexClient`) | 18,167 | 18,432 |
| `landing` (loads only when a result lands) | 298 | own chunk ≤ 12,288 |

## Performance

`npm run test:perf` (`LEXIPDF_PERF=1`, `--maxWorkers=1`, the original limits): 5 files, 55 tests, all passed.

| Measurement | ms | Limit |
| --- | ---: | ---: |
| Catalogue build, 25,300 records, 14 slices | 64.8 | 200 |
| Longest slice | 4.30 | 8 |
| Median catalogue query (P95 2.76) | 0.47 | 15 |
| Full-text candidates, 200 documents / 600 pages | 1.68 | 60 |
| First 20 snippets | 4.32 | 40 |
| 200 card models | 2.55 | 30 |
| 500-document render, 22 mounted | 25.0 | 100 |
| Desk search, worst catalogue / candidates / snippets / full text | 0.78 / 1.27 / 3.55 / 3.74 | 15 / 60 / 40 / 100 |

Catalogue map: 7,030,694 B estimated, against a cap of 8,388,608.

## Layout shift

Chromium only. The observer recorded every `layout-shift` entry, `hadRecentInput` included.

**Headless Chromium** (Playwright, `@sparticuz/chromium`), 1440 × 900 at 1×, Paper, English. Clean profile, the 24 papers from brief §9, two pins, then a collection of six and an empty one created through the UI.

| Interaction (WP6–WP10 acceptance lists) | CLS total |
| --- | ---: |
| Open the Library | 0 |
| Add a collection (+, type, Enter) | 0 |
| Clear the selection | 0 |
| Select one card, then extend by two (Space, Shift + Down × 2) | 0 |
| Rename a collection (F2, Escape) | 0 |
| All → Pinned → Thesis (6) → Empty shelf (0) → All; strip top constant at 416px | 0 |
| Sort by Name, then Recently read | 0 |
| Filters on and off: In progress, Not on this device | 0 |
| Pin and unpin (P twice) | 0 |
| Grid, then list | 0 |
| Open and close the reading log | 0 |
| Close the Library (Escape) | 0 |
| Cold Ctrl + Shift + F then type at once (the input held "label smoothing") | 0 |
| Tab through all scopes | 0 |
| Show all, then move the preview with ↓ three times | 0 |

**The app's Chromium pane**, with the same data loaded by a simulated file drop. Each combination: tab sequence, the cache filter, and desk search with *label smoothing*.

| Theme · language · width · motion | Tab-strip top | Entries | Rows with a visible mark | Cache line |
| --- | ---: | ---: | ---: | --- |
| Paper · en · 1440 · full | 416 | 0 | 3/3 | toolbar |
| Paper · en · 760 · full | 180 | 0 | 3/3 | own line, 24px |
| Paper · zh-CN · 1440 · reduced | 416 | 0 | 3/3 | toolbar |
| Sepia · en · 1440 · reduced | 416 | 0 | 3/3 | toolbar |
| Sepia · zh-CN · 1440 · full | 416 | 0 | 3/3 | toolbar |
| Dark · en · 1440 · full | 416 | 0 | 3/3 | toolbar |
| Dark · zh-CN · 1440 · full | 416 | 0 | 3/3 | toolbar |
| Dark · zh-CN · 760 · full | 180 | 0 | 3/3 | own line, 24px |

- **Narrow window.** At 760 × 1000, *Not on this device* swapped "24 documents" for "141.5 KB of 250 MB used on this device". The line stayed at y 284, 24px high, and the list top stayed at 360.
- **Not measured here: the reader shell, v0.13 behaviour** (see Deviations).
  - Desk → reader: one entry of 0.008911 (`document-tabs-list`, `top-bar-end`, `wordmark`), `hadRecentInput` false.
  - Inside an open document: a *This document* or *Full text* landing produced no entries.

## Redraws

The viewer and `src/core/pdf` are unchanged since v0.13 (`git diff 9a35897` is empty).

In the pane, `HTMLCanvasElement.getContext` was counted during a full-text landing on paper-07 page 5 (2 → 5):
- before Enter: 1 context, the detached 444 × 303 preview crop (R20);
- after Enter, including the landing pulse: 0.

A plain page-input jump over the same distance also created 0. The desk-search `getDocument` and paint spies in `phase23DeskSearch` are unedited and pass.

## Findings cross-check

| # | Status | Evidence |
| --- | --- | --- |
| H1 Row snippets hide the match | Fixed (FX1 `4fdeed3`, FX2 `61f9bc5`) | 50/50 full-text rows had the mark inside the row box in headless Chromium. 3/3 in all eight pane combinations. `palette-everything--paper--en.png` |
| H2 Timing assertions flaky | Fixed (FX0 `eb5aa37`, FX3 shared build and `test:perf`) | Strict run passes at the original limits. The default suite passed five runs in a row (see Tests) |
| M1 Tab strip jumps leaving All | Fixed (FX2 `1d9ea6c`) | Strip top constant (416 / 180) in every combination. CLS 0 |
| M2 Entry-only JS budget | Fixed (FX3) | +5,975 B over 749,093, locked at 755,200 by `phase6Pwa` |
| M3 Tablist ARIA, selection announcements | Fixed (FX2) | The tablist's children are tabs only. The selected tab has `aria-controls="collections-panel"`, and the panel is labelled by it. One root live region went "6 selected" → "Selection cleared". The actions button shows only on a collection |
| M4 No landing marker | Fixed (FX1 `4fdeed3`) | `paragraph-pulse` on paper-07 p. 5 from a *Full text* row. No extra canvas work |
| M5 Evidence process | Fixed (FX0–FX3) | Chromium-only CLS. Every notes file has an Approvals table naming the owner or the lead review |
| L1 **+** placement | Fixed (FX2) | **+** left edge 538, last tab right edge 534 (4px gap). Actions button at the far end |
| L2 Preview lacks section | Fixed (FX1) | "第 5 页 · Section 5" with an outline, "第 5 页" without |
| L3 Copy gaps | Fixed (FX0 strings, FX2 wiring) | `library.collections.deleted`, `library.collections.missing`, and `library.hintStart` before any collection exists |
| L4 Cache use hidden ≤ 760 | Fixed (FX2) | Own 24px line at 760, CLS 0 |
| L5 Silent not-cached | Fixed (FX3) | Toast with the document's name in en and zh-CN, once per id per page load. Kept files intact, and since the FX3 fix, unkept files intact too |
| L6 Typeahead lost | Fixed (FX1) | Trusted keys right after Ctrl + Shift + F on a cold load reached the input (pane and headless) |
| L7 `…. ` starts | Fixed (FX1) | Rows begin "…in documents." (`phase23Query`) |

| Ruling | Status |
| --- | --- |
| R33 row snippets lead with the match | Holds. Grid uses lead 0 (owner, FX2) |
| R34 hero slot for the visit; empty collection art in the slot | Holds |
| R35 one actions button outside the tablist; **+** after the last tab; `aria-controls` | Holds |
| R36 landing rect for text and match rows, 2 s fallback | Holds (FX1 tests and pane) |
| R37 persistent polite region | Holds |
| R38 first-load budget | Holds, +5,975 B |
| R39 narrow status line | Holds |
| R40 not-cached notice | Holds (FX3, with the eviction fix) |
| R41 typeahead | Holds, 248 B of entry (FX1) |
| R42 preview "where" | Holds |
| R43 first-use hint copy | Holds |

## Tests

- `npx tsc --noEmit` and `npm run build` passed.
- **Default `npx vitest run`, no flags:**
  - First attempts after my changes:
    - Two failures came from my first eviction change, which broke the v0.13 rule "with no kept files, the newest PDF is cached even if it alone exceeds the budget". I refined the change.
    - One `phase19SettingsAndThemes` zh-CN flake, the same one FX2 recorded.
    - One run under a load average of 20: `phase23Catalogue` took 1,130 ms against the 800 ms default ceiling, and `phase11Delights` timed out.
    - One run where the kernel killed a test worker (SIGKILL) during start-up. The machine has 14 GiB of RAM and was 6.9 GiB into swap. All 159 files that ran passed.
  - Final runs, in order:
    - run A passed;
    - run B failed: the production build inside `phase6Pwa` exited without output (not reproduced in eight standalone builds, so the test now reports stderr and the signal);
    - runs C, D, E, F and G passed in a row, 160 files and 2,029 tests each, in 13.2–14.3 s.
- `npm run test:perf`: 5 files, 55 tests, passed.
- Audits:
  - Contrast: Phase 23 69/69 (on a scratch copy of the kit), Phase 16 221/221, Phase 17 45/45.
  - Spacing: 38 optical values, 0 unmarked.
- **Tests added:**
  - `phase23Db`: skipped ids after commit, from the agent; no needless eviction, mine.
  - `phase23Ghost`: one notice per id across remounts, from the agent.
  - `phase6Pwa`: the R38 ceiling, from the agent; the build is now shared, mine.
- **Edits to existing tests** (paths only):
  - `phase23Assets` imports the icons from `components/icons/library`.
  - `phase23Guards` adds `library.tsx`, `textIndexStorage.ts` and `landing.ts` to the audited sources.
  - `phase23Indexer` and `phase23DeskSearch` import `textIndexStorage` from its new module.
  - `phase6Pwa`'s precache test uses the shared build. Its assertions are unchanged.

## Temporary edits for evidence

None to the app. Test data was loaded through a simulated file drop and `readerStorage` in the dev server's own origin.
- **Files:** the 24 generated PDFs were copied into the git-ignored `node_modules/.cache/lexi-fixtures/` so the dev server could serve them. They are not committed.
- **Preferences:** theme, language and app motion were set by editing the `settings` record and reloading.
- **Cache budget:** to exercise R40, `saveDocument` was called with a small `maxTotalBytes` beside files marked as kept. The test documents were removed afterwards.
- **Outline:** an outline (Section 1–8) was written into paper-07's `inferredOutline` to exercise R42.
- **Scripts:** Playwright scripts and logs live outside the repository.
- **Not covered:** OS-level reduced motion was not emulated in this session (FX1 and FX2 covered it). No physical screen reader was used; I checked the accessibility tree and the live-region text.

## Evidence index

All PNGs are from the real app at 1×.

| PNG | Contents | Source |
| --- | --- | --- |
| `library-list--paper--en.png` | List rows with the reserved counts line, two pins, hero slot | FX3 (lead), headless Chromium |
| `palette-everything--paper--en.png` | *label smoothing*: marks visible in every row, preview "p. 5" | FX3 (lead), headless Chromium |
| `not-cached--paper--en.png`, `not-cached--paper--zh-CN.png` | R40 toast | FX3 agent; zh-CN checked by the lead |
| `library-empty-collection--paper--en.png`, `landing-fulltext--paper--en.png`, `note-han--dark--zh.png`, `palette-everything--1024--paper--en.png`, `palette-everything--dark--zh.png`, `palette--reduced.png`, `preview-where--paper--en.png` | Re-captures of FX1 and FX2 scenes | FX3 agent, 07:41–07:54 |

## Approvals

| What was asked | Who answered | Answer |
| --- | --- | --- |
| Take over FX3, fix anything left by FX0–FX2, verify H1–L7, run the final design review, commit to `phase23-library` without pushing or merging to `main` | LXshow (owner) | Yes, in the take-over request |
| Box replacement for sort, filter and view changes | LXshow, in FX2 | Approved then; kept |
| Revert the agent's shell edits; replace the card re-mount with a reserved line; move the icons out of the entry; fix the eviction order; share the build in `phase6Pwa`; add `test:perf` | lead review 2026-12-17 | Within fix-up scope (R38, R40, §4.1, §4.2). No budget exception needed |
| Reader-shell shift on desk → reader (v0.13) | LXshow (owner) | Accepted as a pre-existing deviation; handle as its own change after release |
| `pendingRemoval.ts` at 851 B (allowance 512) | LXshow (owner) | Accepted |
| Search chunk over 18 kB (18,167 B for the members, 18,873 B with shared icons) | LXshow (owner) | Accepted, documented above |
| First-load guard at 755,200 B (132 B headroom) | LXshow (owner) asked; lead confirmed | Intentional ratchet per R38; later phases raise it explicitly within their own budget |
| Merge `phase23-library` into `main` for v0.14.0, no push | LXshow (owner) | Approved |
