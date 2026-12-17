# FX2 · Library fixes

The Library reserves its shelf for the visit. An empty collection swaps in one centred drawing.
The tab strip keeps its focus, order and geometry. Selection changes use a persistent polite region.
The cache line stays visible on narrow windows. Collection feedback, hints and search snippets use the approved copy and helper.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Keep existing assertions | Updated three obsolete shelf assertions in phase23Library | Owner approved the R34 expectations for Pinned, returning to All and removing the last card |
| R33 default lead of 24 | Grid uses 0. List keeps 24 | Owner approved after the last marked word ended 242.25 px into a 170 px line |

## Open questions

None pending. FX0 was already merged at `afe53d7`. The owner authorized merging FX1 locally into `phase23-library` at `3472a39` and fast-forwarding the isolated FX2 branch to it before consuming R33. FX2 remains unmerged. FX3 owns the first-load reduction.

## Contracts

- No public prop, store, schema or translation changes. LibraryView keeps the initial All, non-narrow, nonempty decision. At 760 px the existing narrow predicate takes precedence as specified in FX2. A wide visit retains the mounted shelf while narrow. The existing ornament memory and motion preferences govern playback. Live membership counts distinguish an empty collection from a populated collection with no search results.
- CollectionTabs keeps the IndexTabs id convention. Only the selected tab controls `collections-panel`, which names that tab with `aria-labelledby`. The action button anchors CollectionPanel to the selected tab. Only tabs and the temporary name editor enter the strip. The dialog owns its own keystrokes.
- The status box remains mounted on narrow screens even during selection. A separate visually hidden root status starts empty. The visible count has no status role. Reserving the count and Unpin widths keeps the selection buttons still.
- The drop handler displays the missing-collection key returned by assign. The confirmation retains deleteBody. The toast uses deleted with the old name and the same queued Undo. The library hint keeps one spend id for both messages.
- LibraryCard consumes FX1 rowSnippet and renders plain text and mark ranges. The original hit is unchanged. Filter changes replace the result boxes while retaining the document ids used by useFlipItems.

## Sizes

Production builds from `3472a39` and FX2, raw bytes and gzip level 6 per file.

| Asset | Before B | After B | After gzip B |
| --- | ---: | ---: | ---: |
| Entry JS | 227305 | 227369 | 74158 |
| Entry CSS | 131047 | 131047 | 29542 |
| LibraryView JS | 47293 | 48572 | 15661 |
| LibraryView CSS | 18805 | 20003 | 4247 |
| LibraryCardDrop JS | 5994 | 5994 | 2762 |
| LibraryCardDrop CSS | 695 | 695 | 338 |

Library total 22393 → 23008 B gzip, below 28 kB. No new chunk. The 50 CORE_ASSETS entries match in order after normalizing content hashes. No lazy Library, query or worker asset was added to the precache. R38 first-load JS went from 759409 to 759473 B. The entry dependency map now references query, tokenize and fuzzyMatch for the lazy Library import. This adds 64 B. Against the lead's provisional 749093 B baseline, Phase 23 still needs a 2188 B reduction for FX3.

## Performance

Strict fix-up §4.1 command, 55/55 tests in five files, 3.40 s. Times are milliseconds, rounded after measurement.

```sh
LEXIPDF_PERF=1 npx vitest run tests/phase23Catalogue.test.ts tests/phase23FullText.test.ts tests/phase23DeskSearchEngine.test.ts tests/phase23LibraryModel.test.ts tests/phase23Library.test.tsx --maxWorkers=1
```

| Measurement | Observed ms | Limit ms |
| --- | ---: | ---: |
| Render 500 documents, 22 mounted | 24.6 | 100 |
| Build 200 card models | 2.06 | 30 |
| Catalogue build | 76.182 | 200 |
| Longest of 17 slices | 3.510 | 8 |
| Median catalogue query | 0.757 | 15 |
| Full-text candidates, 600 pages | 1.590 | 60 |
| First 20 snippets | 4.019 | 40 |
| Desk maximum catalogue | 0.776 | 15 |
| Desk maximum candidates | 1.313 | 60 |
| Desk maximum snippets | 3.651 | 40 |
| Desk maximum combined full text | 3.842 | 100 |

## Layout shift

Chromium 158.0.8127.0, Playwright, Vite dev app at 1×. A PerformanceObserver collected layout-shift values, hadRecentInput and source nodes. All entries counted, including input. For each interaction the harness also read the strip top, every tab and add button x, panel linkage, focus, artwork and horizontal overflow. Resize and view setup settled before each sequence.

| Interaction | CLS total |
| --- | ---: |
| All → Pinned → Thesis (8) → NLP course (0) → All | 0 |
| Not on this device on and off | 0 |
| Same sequence of tabs after scrolling 200 px at 1440 | 0 |
| Space, Shift + Down twice, Escape | 0 |
| Inline add and cancel, menu paths, F2 and cancel, Delete and cancel, Alt + Right and Left, Home, End and arrows | 0 |
| Drag first card to Typography, open that group, delete it and Undo | 0 |

Paper, Sepia and Dark × en and zh-CN × three sizes × list and grid × normal, app reduced and OS reduced with system preference. Across 108 cases the five tab samples and two cache samples per case had no layout-shift entries. The x coordinates stayed fixed within each sequence. A preliminary grid filter clear recorded 0.397337 with recent input on retained cards. Replacing the filtered boxes in both motion modes fixed it. Before scroll preservation a short collection reset the strip from 181 to 381 px even with zero shift entries. No settled horizontal overflow. Two early samples under heavy parallel test load caught a 90 px overhang during the grid-to-list transition. Rechecked after settling the view separately from the interaction. Normal wide swaps ran p23-fade-in and p23-fade-out. Both reduced paths showed the end state immediately.

| Viewport | All top | Pinned | Populated | Empty | All again |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1440 × 900 | 381 | 381 | 381 | 381 | 381 |
| 1024 × 768 | 381 | 381 | 381 | 381 | 381 |
| 760 × 1000 | 121 | 121 | 121 | 121 | 121 |
| 1440 × 900, scrollTop 200 | 181 | 181 | 181 | 181 | 181 |

- In Paper en at 1440, tab x positions were 196, 257.422, 340.328, 420.359 and 530.703 px. Last tab right 644.688, plus left 648.688, actions left 1204. Both buttons measured 32 × 32. The 132 × 99 illustration at (650, 202.5) and the 1040 × 240 hero container shared centre (716, 252). The shelf artwork uses its existing 640 px width. Direct Ctrl + K → Library › NLP course had zero hero nodes and one panel drawing.
- At 760 the toolbar ended at y 204. The line stayed at (24, 204), 704 × 24, and the list started at 264 before and after toggling. Text changed from “24 documents” to “119.4 KB of 250 MB used on this device”. A separate 390 px check also showed the full cache text without horizontal overflow.
- The same root node went from empty through “1 selected”, “2 selected”, “3 selected” and “Selection cleared”. Chromium’s accessibility tree exposed a polite, atomic status. Checked live DOM and accessibility tree, without a physical screen reader.
- Click, right-click, ContextMenu and Shift + F10 all focused Rename in the same menu at (293.344, 241), 174 × 136, centred on Thesis. Escape restored its tab. The delete confirmation cancelled without closing the Library. Dragging assigned one card. The toast read `Deleted “Typography”. Its documents stay in the library.` Undo restored the tab and its membership.
- The deep note's last highlighted word ended at 242.25 of 872 px in list and 103.55 of 170 px in grid. The query was “label smoothing”.

## Tests

- `npx tsc --noEmit` and `npm run build` passed. The two focused files passed all 37 tests.
- Three consecutive unmodified `npx vitest run` passes, 160 files and 2022 tests each, in 13.36 s, 13.79 s and 14.15 s.
- Earlier attempts included UI timeouts while six Chromium sessions were active. A subsequent default run after two passes missed the phase22Perf slice-count check (4 vs 3) and catalogue build (1577.822 ms vs 800). One further attempt saw an English settings button while phase19SettingsAndThemes expected Chinese. Reran the unmodified suite without changing limits or workers.
- Contrast passed 69/69, 221/221 and 45/45 for Phase 23, 16 and 17 respectively. Spacing audit reported 38 optical values and 0 unmarked. Phase 18 hit audit returned no undersized controls on the populated desktop collection or 760 px cache view. Checked Dark zh-CN with increased contrast and forced colours.
- Added cases to phase23Library for persistent shelf, reciprocal panel naming and focus, direct opening, selection announcements, narrow status, hint eligibility, deep note ranges in both views and Escape in the confirmation. Only prior assertions changed were the three owner-approved R34 checks. No timing or render-count edits.
- Added cases to phase23CollectionsUi for ARIA children, selected controls, add and menu order, menu focus, deleted and missing toasts and focus after cancelling add or reordering. Existing grouping, pin, removal, Undo, drag, mixed assignment and storage tests ran unchanged.

## Temporary edits for evidence

No temporary application edits. Used local dependency copies in the isolated worktree and external Playwright and Chromium tooling. Used clean browser profiles, the 24 generated Phase 23 PDFs, titles from page text, two pins, eight Thesis members, two empty collections, a long note and four deleted test blobs. Wrote fixture data and preferences through the app's storage module and test IndexedDB. Disabled background indexing for this Library run. Started without groups for the Chinese first-use shot. Emulated OS motion and contrast through Chromium. The Phase 23 contrast generator ran on a scratch copy to keep kit reports untouched. Unset CODEX_THREAD_ID only for the strict reporter to show timings. No fixture files, scripts or dependency changes committed.

## Evidence index

| PNG | Contents |
| --- | --- |
| library-tabs-switch--paper--en.png | All and Thesis, two 1440 × 900 captures, same tab line |
| library-empty-collection--paper--en.png | Empty NLP course with one drawing in the reserved slot |
| library-tabs--board-vs-app.png | library-tabs board left, running app right. Inline field open. Board shows a simulated drag, app has the live editor and fixture counts |
| library-ghost--760--paper--en.png | Cache use at 760 × 1000 |
| library-hint-start--paper--zh.png | Chinese guidance without collections |
| library-empty-collection--reduced.png | Dark Chinese empty group with app motion reduced |

## Approvals

| What was asked | Who answered | Answer |
| --- | --- | --- |
| Shelf, collection actions, panel semantics, announcements, cache, copy and snippet | lead review 2026-12-17 | R33–R35, R37, R39, R43 and §3 |
| May FX1 be merged into integration and integration brought into FX2? | LXshow (owner, this session) | Both local dependency merges only. Leave FX2 unmerged |
| Replace the three contradictory shelf assertions? | LXshow | Yes, only those three |
| Keep the shared small-dialog styling? | LXshow | Yes, limit changes to FX2 |
| Use zero leading context on grid cards? | LXshow | Yes, grid only |
| Replace moved boxes on editor and order changes? | LXshow | Yes, stabilize within FX2 and preserve focus and animation |
