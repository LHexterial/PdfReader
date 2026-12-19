# Phase 24 work orders

Each work order (WP) is written for **one agent**, and stands on its own once you have read [the brief](brief.md). Every work order inherits the rulings in brief §2, the rules in brief §4 and the evidence duty in brief §7. They aren't repeated here.

Every work order uses the same headings: **Goal · Depends on · Specification · Steps · Files · Acceptance · Tests · Evidence**. In them:
- Copy keys refer to [`copy/strings.md`](copy/strings.md).
- "Plan" means `plans/24-phase24-think-on-the-page.md`.
- "The paper" means the PDF from `design/phase24/tools/make-paper.mjs` (brief §9).

---

## WP0 · Copy, guards, fixtures and baseline

**Goal.** Put every string, guard and shared fixture that later work orders need in place, and record the official baseline. Ship **no visible change**.

**Depends on.** Nothing. Runs in wave 1 beside WP1, and the two touch disjoint files.

**Specification**

| Item | Target | Rule |
| --- | --- | --- |
| Copy | `src/i18n/en.ts`, `src/i18n/zh-CN.ts` | Every key in `copy/strings.md` with exactly the value given, grouped next to related keys. The `whatsNew.*` values stay as they are (WP12 changes them) |
| Guards | `tests/phase24Guards.test.ts` | Covers every Phase 24 source file in brief §3.1, hard-coded, where it exists:<br>• no hex colour outside comments;<br>• no `Sparkles` import;<br>• no `speechSynthesis`, `SpeechRecognition` or `new Audio(`;<br>• no `innerHTML` / `dangerouslySetInnerHTML`;<br>• no literal `ms` / `s` durations in CSS.<br>Missing files are skipped with `it.skipIf`, and WP12 removes the skips. It also asserts `git diff --name-only` against the phase's start commit touches nothing under `android-port/` (skipped when git is unavailable) |
| Copy fidelity | `tests/phase24Assets.test.ts` | Parses the tables in `copy/strings.md` itself (not a second hard-coded copy). Asserts every key exists in both locales with exactly the listed value. Rows marked *(WP12)* are skipped |
| Contrast | `design/phase24/tools/contrast.py` | A copy of `design/phase23/tools/contrast.py`, adapted. It reads `src/styles/tokens.css` and checks for Paper, Sepia and Dark, plus the high-contrast blocks:<br>• `--muted` / `--desk` ≥ 4.5;<br>• `--quiet` / `--desk` ≥ 4.5;<br>• `--ink` / `--desk` ≥ 4.5;<br>• the tick edge from brief R14 for all five annotation colours (computed with the `color-mix` formula) / `--desk` ≥ 3.<br>It exits non-zero on any failure |
| Shared fixture | `tests/fixtures/paperLayout.ts` | One 8-page two-column paper as data, mirroring the paper from `make-paper.mjs`: `PageTextLayout[]` (paragraphs with rects, `visualLines` with rects and font heights, `columnGutters`), the matching `IndexPage[]` lines (text, top, fontSize), an outline with `top` values, and the expected answers each later test needs (figures and their pages; citations per reference, counted by hand; abstract text; the skim blocks for page 3 in reading order). Deterministic, with no randomness |

**Steps**

1. Cut `phase24/wp0-copy-and-guards` from `phase24-think`. Run `npm run build`, and record entry JS, first-load JS (brief §4.3 definition), entry CSS and the `dist/index.html` preload list. **This is the official Phase 24 baseline.** Compare it with brief §4.3 and explain any difference.
2. Time the reference index build on `tests/fixtures/longPaper.ts` (300 pages) with a small script or test using `buildReferenceIndex` on the fixture's lines. Record the median of five runs. WP4's "no slower" budget is measured against it.
3. Add the strings. Run the existing i18n tests. The key sets must stay equal, and no Chinese string may end with `。`.
4. Write the two tests and the contrast script, and run them.
5. Write `paperLayout.ts`. Check it against the real paper by opening the PDF in the dev app and comparing paragraph and line positions with what `loadPageLayout` returns (a temporary console call, not committed). Commit the fixture **early** and on its own, because WP4, WP6, WP8, WP10 and WP11 import it.

**Files.** You own: `src/i18n/en.ts`, `src/i18n/zh-CN.ts`, `tests/phase24Assets.test.ts`, `tests/phase24Guards.test.ts`, `tests/fixtures/paperLayout.ts`, `design/phase24/tools/contrast.py`. Touch nothing else.

**Acceptance**
- No visible change. First-load JS and entry CSS each grow by 0 B. The locale chunks grow, and that's expected: they're outside the first-load definition.
- `npx tsc --noEmit`, the full suite (three runs) and `npm run build` pass. `contrast.py` passes.

**Tests.** `tests/phase24Assets.test.ts`, `tests/phase24Guards.test.ts`.

**Evidence.** `notes.md` with the baseline, the index timing, the contrast output and the test list. No screenshots.

---

## WP1 · Contracts, storage and seams

**Goal.** Freeze every contract in brief §3.2. Implement storage, sanitizing, sync and backup for every new field (brief §3.4, R1, R8, R26). Create the five entry seams and the two small store changes (R11, R20, R25). Ship **no visible change**.

**Depends on.** Nothing. Runs in wave 1 beside WP0.

**Specification**

1. **Types**, exactly as brief §3.2: additions to `src/types/pdf.ts`, the new `src/types/citation.ts` (including `isCitationRecord`), and re-exports from `src/types/index.ts`.
2. **Engine signatures.** Add the additive fields and types in `referenceIndex.ts` (`ReferenceEntry.caption?`, `text?`, `FigureEntry`, `ReferenceIndex.figures`) and `peekRender.ts` (`PeekCrop.left?`, `width?`). Give `figures` the value `[]` and leave every other body unchanged: WP4 fills them in. Create `src/core/phase24Contracts.ts`, holding the other pure-engine signatures of brief §3.2 as exported function types, with their input and output interfaces. For example: `export type LayoutMarginNotes = (items: readonly MarginInput[], opts: MarginLayoutOptions) => MarginPlacement[]`. The engine work orders annotate their exports with them (`export const layoutMarginNotes: LayoutMarginNotes = …`), so a signature can't drift silently.
3. **Preferences.**
   - `sanitizeAmbience` (`readerState.ts`) keeps `paper.marginNotes` when it's one of the three values. `ResolvedAmbience.paper.marginNotes` defaults to `'auto'`.
   - `db.ts`'s preference sanitizer and `backup.ts`'s `sanitizeReaderPreferences` keep `notesRoom` when it's a boolean.
   - Add a test that runs a v0.15 preferences object through a **copy** of today's (v0.14) `sanitizeReaderPreferences`, saved as a fixture function in the test file, and asserts every v0.14 field survives.
4. **Citation storage** (R26).
   - `sanitizeDocumentMeta` validates `citation` exactly as brief §3.4.
   - `mergeLibrary.ts` gains `mergeCitation(a?: …, b?: …)`, which returns the side with the later `updatedAt`. On a tie it prefers the record over the tombstone, then the lexically larger JSON (deterministic).
   - `syncMerge.ts`'s `mergeDocument` applies it on top of the winner, beside `mergeLibraryMeta`.
   - Backup export and import carry `citation` through documents. Import with **merge** uses `mergeCitation`, and **replace** takes the file's value.
5. **Annotation store** (R11). `update(record, change, options?)` gains `options.toast?: HistoryLabel`. When it's set and the edit is recorded, pass `{ toast: { ...options.toast, undoable: true } }` to `recordHistory`. Nothing else in the store changes.
6. **Peek store** (R20, R25). Add `referenceKey?` to the internal `PeekSubject` and `follow?` to `PinnedPeek`, plus `setPinnedFollow(id, follow)`. `sameSubject` also compares `referenceKey`.
7. **Seams.** Create `marginNotesView.ts`, `skimView.ts`, `pagesView.ts`, `citeView.ts` and `lampLit.ts` exactly as brief §3.2, as tiny external stores (`useSyncExternalStore`).
   - `toggleMarginNotes` reads and writes the preference through the reader store's `setPreferences`. The seam receives it by a `registerPreferenceWriter` call that `App.tsx` makes, so the seam doesn't import the store module.
   - `toggleSkim(undefined)` resolves the active pane through `getActiveReader()?.dataset.windowId`.
   - Ending skim when another pane becomes active is wired by WP2: `App.tsx` calls `endSkim()` when `activeWindowId` changes.
   - `openFigures` sets `leftSidebarOpen: true` and `leftTab: 'thumbnails'` through a registered writer, and sets the document's pages view to `'figures'` with the filter.
8. **Hints.** Extend the `useOnceHint` union with `'marginalia' | 'skim'`, and add both keys to `resetOnceHints`.
9. **First-load guard.** Build and measure. Raise `tests/phase6Pwa.test.ts`'s ceiling to the brief §4.3 baseline + 4,096, rounded up to 256, **in its own commit**, with the comment: `Phase 24 allowance (design/phase24/brief.md §4.3); WP12 ratchets this down.` Your own growth must be ≤ 1,536 B.

**Steps**

1. Cut `phase24/wp1-contracts`. **Commit the types first**, as their own commit. WP2–WP6 read them from that commit.
2. Write `tests/phase24Storage.test.ts` before changing the sanitizers and merges.
3. Make the preferences, citation, merge and backup changes.
4. Make the annotation-store and peek-store changes, with tests.
5. Add the seams and hints. Build, and record the first-load growth.
6. Make the guard commit.

**Files.** You own:
- `src/types/{pdf,citation,index}.ts`;
- `src/core/storage/{db,syncMerge,backup}.ts`, `src/core/library/mergeLibrary.ts`;
- `src/store/{readerState,useAnnotationStore,usePeekStore,onceHints,marginNotesView,skimView,pagesView,citeView,lampLit}.ts(x)`;
- the type-only additions in `src/core/pdf/{referenceIndex,peekRender}.ts`;
- `src/core/phase24Contracts.ts`, `tests/phase6Pwa.test.ts` (the ceiling line only) and your tests.

Touch nothing else. Wiring the seams into the shell is WP2's job.

**Acceptance**
- No visible change. First-load JS grows ≤ 1,536 B, and entry CSS by 0 B.
- A v0.15 snapshot merged on two devices resolves `citation` per R26 both ways, including a tombstone against an older record and a newer record against a tombstone.
- `notesRoom` and `marginNotes` survive backup, sync and reload. A v0.14 sanitizer keeps every other preference.
- `update(…, { toast })` shows the toast, and its *Undo* restores the comment.
- Your **Contracts** section matches brief §3.2 character for character, or you have the owner's written agreement to the change.

**Tests**
- `tests/phase24Storage.test.ts`: citation sanitizing (each invalid case), the merge table, backup round trips with merge and replace, preference fields, and the v0.14 compatibility case.
- `tests/phase24Seams.test.ts`:
  - toggling with the last mode remembered, including when localStorage throws;
  - the navigator and selection-note registries (last one wins, unregister restores the previous one);
  - skim start, end and toggle, and ending when the active pane changes;
  - `openFigures`;
  - `openCite` nonce;
  - `publishLit` and `useLit`.
- Additions to `phase10SyncMerge` and `phase5Backup` (add cases only).

**Evidence.** `notes.md` only, with the frozen contracts pasted under **Contracts**. No screenshots.

---

## WP2 · Shell wiring: mounts, keys, menus and settings

**Goal.** Give every Phase 24 surface its place in the shell, as a stub with frozen props, and wire every entry point (keys, menus, palette, settings, the zoom switch) to the seams. After WP2, each feature work order only fills a body.

**Depends on.** WP0, WP1. It merges **first** in wave 2.

**Specification**

1. **Stubs** with the exact props in brief §3.2:
   - `MarginNotesLayer`, `SkimLayer`, `SkimChip`, `LedgerRow`, `FollowTick`, `FiguresPanel`, `PaperOverview`, `CiteDialog`;
   - `CiteHost`, which renders `<CiteDialog>` lazily when `useCiteRequest()` has a request, and calls `closeCite` on close.

   Each surface stub lives in the file §3.1 names, is reached by `lazy(() => import(…))` from its mount point, and renders `null`. There are two exceptions:
   - `PaperOverview` renders today's `DocumentDetails` body, moved verbatim, so nothing changes yet.
   - `FiguresPanel` renders a box of the panel's final height with no content.
2. **`PdfViewer.tsx`.**
   - In each `.pdf-page-slot`, after `<PdfPage>` and the folio, mount:
     - `<MarginNotesLayer>` when the margin preference isn't `'off'`, the annotation store's document is this pane's document, and the store has at least one annotation with a comment or of kind `note`;
     - `<SkimLayer>` when this pane is skimming.
     - Both get `active` for pages in `visiblePages` ±1. Until WP3 lands, pass `mode: 'notes'`, `width: 0`, `side` from `data-spread-side` (left → `'left'`, else `'right'`).
     - Neither may sit inside the `PdfPage` memo boundary: the `pageRows` memo gains their inputs as dependencies, and `PdfPage`'s own props don't change.
   - Set `data-marginalia` on `.reader-scroll` to the pane's mode (or remove it) only after the margin chunk's module promise has resolved (R7).
   - Lamp gate (R33): `focusLayers && lampMode !== 'off' && !skimming`.
   - Read `useSkimming(paneId)` and pass the pane id to `SkimLayer`.
3. **Keys** (`shortcuts.ts`, `useReaderShortcuts.ts`). New commands:
   - `margin-note-or-toggle` (**N**, no modifiers, not repeat): the handler calls `runSelectionNote()`, and if that returns false, `toggleMarginNotes()`.
   - `next-margin-note` / `previous-margin-note` (**Alt + ↓ / Alt + ↑**, in the Alt branch, not in the window prefix): `navigateMarginNotes(±1)`, with `preventDefault` only when it returns true.
   - `toggle-skim` (**Shift + S**, in the Shift branch): `toggleSkim(undefined)`.
   - **L** (`toggle-lamp`) calls `endSkim()` first when the active pane skims (R33).
   - Every existing shortcut test must pass **unedited**.
4. **Menus and palette** (`shellActions.tsx`, `TopBar.tsx`, `AidPreview.tsx`).
   - **⋯ › Reading aids** gains *Notes in the margin* (`margin.toggle`, `PanelRightDashed`, toggle state = preference not `'off'`, keys `N`) and *Skim* (`skim.toggle`, `ListStart`, toggle state = the active pane is skimming, keys `Shift+S`, disabled without a document). Extend `AidId` and `AidPreview`'s map per R43.
   - Palette commands:
     - the same two toggles;
     - `figures.open` (`Images`, opens `openFigures()`);
     - `cite.menu` (`Quote`, opens `openCite(activeDocumentId)`);
     - `zoom.roomForNotes` (a toggle).
   - All palette commands need a document.
5. **Zoom menu** (R1). Directly under *Trim margins*, add a button with `MenuSwitch` (`zoom.roomForNotes`, title `zoom.roomForNotesHint`) toggling `notesRoom`. It doesn't affect the scale yet (WP3).
6. **Settings** (R8). In `AmbienceSettingsPanel.tsx`'s paper block, after *Page through columns*, add a three-way `TextSwitcher` (`ambience.paper.marginNotes`: Auto · Ticks only · Off), with the hint `ambience.paper.marginNotesHint` below it in the block's hint style.
7. **Other mounts.**
   - **`LeftSidebar.tsx`:** in the `thumbnails` tab, a `TextSwitcher` (`pages.switcher`: `nav.tabPages` · `figures.tab`) above the content, styled like the Outline › Glossary switcher. Its value comes from `usePagesView(documentId)`. It renders the lazy `FiguresPanel` in figures mode, and today's thumbnails otherwise.
   - **`RightInspector.tsx`:** `DocumentDetails`'s body is the lazy `PaperOverview` (the stub renders the same content).
   - **`PeekCard.tsx`:** after the preview in `InternalHoverCard` and `PinnedInternalCard`, render `<LedgerRow>` when `subject.referenceKey` is set. In `PinnedInternalCard`, render `<FollowTick>` in the header, before the close button. It draws its own toggle there, and its tick absolutely positioned against the card (`.peek-card` is `position: fixed`, so it's the containing block).
   - **`LibraryCard.tsx`:** the menu item `cite.menu` after *Reading log*, per R28. It needs `cached` and `meta.citation`, which the card model already has.
   - **`App.tsx`:**
     - `<SkimChip />` inside the chip slot. The chip slot shows the tool chip **or** the skim chip; starting skim sets the tool to *Select* (R35).
     - `<CiteHost />`.
     - The `registerPreferenceWriter` / sidebar-writer registrations from WP1.
     - `endSkim()` when `activeWindowId` changes, when the desk opens, when focus mode starts, and when the active tab's document changes (R32).
     - In dev builds only (`import.meta.env.DEV`), `window.__lexipdf = { annotations: annotationActions }` for brief §9.
8. **Budgets.** First-load JS growth ≤ 2,560 B. Entry CSS growth ≤ 256 B: only what a mount needs in the shell, such as the switcher row's margin.

**Steps**

1. Cut `phase24/wp2-shell-wiring` after wave 1 merges. Take snapshots of the zoom menu, the Reading aids menu, the palette's command list and the Pages tab **before** changing them.
2. Stubs and mounts. Confirm the render-count tests still pass unedited.
3. Keys, with tests.
4. Menus, palette, zoom switch and settings, with tests.
5. The remaining mounts, then the build and budget check.

**Files.** You own:
- `src/components/viewer/{PdfViewer,PeekCard}.tsx`;
- the stub files listed in brief §3.1, until wave 3 takes them over;
- `src/components/layout/{shellActions,TopBar,AidPreview,AmbienceSettingsPanel,LeftSidebar,RightInspector,CiteHost}.tsx`;
- `src/components/library/LibraryCard.tsx`;
- `src/utils/shortcuts.ts`, `src/store/useReaderShortcuts.ts`, `src/App.tsx`;
- your tests.

Touch nothing else.

**Acceptance**
- With the margin preference *Off* and no skim, the app is identical to v0.14: snapshots of the zoom menu (plus one row), the Reading aids menu (plus two rows), the Pages tab (plus the switcher row), the inspector, and render counts unchanged.
- Each new key reaches its seam:
  - **N** toggles the preference;
  - **N** with a selection popover open calls the registered note function;
  - **Alt + ↓** calls the navigator;
  - **Shift + S** toggles skim on the active pane;
  - **L** while skimming ends skim, then toggles the lamp.
- Existing shortcut tests pass unedited. `?`, `Esc`, `Ctrl/⌘ + F`, `[` / `]`, `L`, `Shift + L`, `Shift + W` and Space all behave as before.
- CLS 0 when switching Pages · Figures (the stub keeps its box) and when opening Document details.
- First-load JS growth ≤ 2,560 B, entry CSS ≤ 256 B, and no Phase 24 chunk in `CORE_ASSETS` or the preloads.

**Tests.**
- `tests/phase24ShellWiring.test.tsx`: mounts, the lamp gate, the chip slot, menu rows, the settings control, the zoom switch, the Library item visibility (cached / record / neither), and the dev hook absent in production mode.
- `tests/phase24Shortcuts.test.ts`: every new key and the guards (repeat, editable targets, dialogs, the window prefix).

**Evidence.** `notes.md`. `menus--paper--en.png` (Reading aids open), `menus--paper--zh.png`, `zoom-menu--sepia--en.png`, `settings-margin--dark--zh.png`, `pages-switcher--paper--en.png`.

---

## WP3 · Margin geometry and layout engine

**Goal.** Compute where margin notes can go, how wide, and where each note sits. Make the `notesRoom` switch change the fit.

**Depends on.** WP1. Its last step (`PdfViewer`) waits for WP2 to merge.

**Specification**

1. **`viewerLayout.ts`** (R3): `marginGutter`, `marginMode` and `notesReserve`, as brief §3.2.
2. **`marginLayout.ts`**: `layoutMarginNotes`, plan §3.4 as refined by R4 and R6.
   - Sort by `anchorY`, then `createdAt`.
   - Place at `max(anchorY, previousBottom + gap)`.
   - With `focusId`: the focused note sits exactly at its anchor, the notes above lay out **upwards** from it (each at `min(anchorY, nextTop − gap − height)`), and the notes below lay out downwards.
   - A note displaced by more than `maxDisplacement`, or ending below `pageHeight − bottomReserve`, joins the stack headed by the nearest placed note above it. Set `stackedInto` on it and `stackCount` on the head, unless the head is in `expanded`, in which case it's laid out normally.
   - The head of a stack reserves an extra 20px row for `margin.more`.
   - Pure: no DOM, no Date, no randomness.
3. **`PdfViewer.tsx`** (after WP2 merges):
   - Per row, compute `marginGutter` from `view.width`, `metrics.minWidth`, the row's width and `marginMapEnabled`. Compute `marginMode` with the preference, and pass `mode` and `width` to each slot's `MarginNotesLayer`. Mode `'none'` doesn't mount it.
   - In the `scale` memo, when `notesRoom && fitMode !== 'manual' && !columnView.view`, subtract `2 × notesReserve(marginMapEnabled)` from the available width before `fitScale`.
   - Recompute on zoom, resize and split changes only: the memo dependencies already exclude scroll.

**Steps**

1. Cut `phase24/wp3-margin-engine`, then write the gutter and layout tests first, from the tables below.
2. Implement both pure modules. Measure layout with 40 notes, using `budget(1)`.
3. Once WP2 has merged, run `git merge phase24-think` on your branch (merge, don't rebase), then wire `PdfViewer`.
4. Browser check at 1440, 1280, 1024 and 760 wide, single and double view, with the margin map on and off. Record the gutters.

**Files.** You own: `src/components/viewer/viewerLayout.ts`, `src/core/annotations/marginLayout.ts`, the two `PdfViewer.tsx` blocks named above, and your tests.

**Acceptance**
- At 1440 × 900, fit page, single view, with no sidebars and the margin map on, the paper's page 3 gets mode `'notes'`.
- At 1024 × 768, fit page, it gets `'ticks'`. Zoomed to 200%, it gets `'none'`.
- Turning `notesRoom` on at 1024 wide gives `'notes'` with width ≥ 240, and redraws each visible page **once** (render-count test). Turning it off returns to the previous scale.
- With `notesRoom` off, nothing in this work order changes the scale or causes a draw.
- Layout: no two placements overlap, and no note ends in the bottom 48px. Focus layout keeps the focused note at its anchor.

**Tests.**
- `tests/phase24Gutter.test.ts`: single, double (both outer sides), a cover row, split widths, horizontal overflow, the margin map on and off, mode thresholds including the `'ticks'` preference, and the fit-with-notes scale on two page sizes.
- `tests/phase24MarginLayout.test.ts`: ordering and ties; gaps; focus up and down; stacks by displacement and by the bottom zone; expanded stacks; 40-note timing; purity (the same input gives the same output).

**Evidence.** `notes.md` with the gutter table (width × view × map → gutter, mode). No screenshots (WP7 shows the result).

---

## WP4 · Reference index, figures and ledger engines

**Goal.** Teach the reference index about captions, entry text and figures without slowing it. Build the lazy citation ledger. Make figure crops and citation cards possible.

**Depends on.** WP1 (types), WP0 (the fixture). Its last step (`citingRect`) waits for WP6 to merge.

**Specification**

1. **Index text** (R16). In `buildReferenceIndex`:
   - collect `caption` for caption entries: the caption line, plus following lines in the same column whose `top` gap is < 1.5 × the line's font size and which aren't a new caption, ≤ 300 characters, cleaned with `cleanPdfText`;
   - collect `text` for bibliography entries: lines up to the next entry or the end heading, ≤ 600 characters, joined with hyphenation repaired by `cleanPdfText`;
   - build `figures` from the figure, table and algorithm entries, sorted by page, then `top`.

   `IndexLine` needs no `x`, because column grouping uses the existing line order: lines arrive in reading order from `linesFromTextItems`.
2. **Progress** (R22). `subscribeReferenceProgress(docInstance, listener)` is called after each slice with `(pagesDone, numPages)`, and once at the end with `(numPages, numPages)`. It's a no-op after the index is built: a subscriber then gets one immediate `(n, n)` call.
3. **Figure regions** (R17). `figureRegion(drawings, paragraphs, entry)` in `pageFigures.ts` uses `detectPageFigures` and picks the region adjacent to the caption:
   - for a figure or algorithm, the region's bottom is within 0.06 above the caption's `top`;
   - for a table, the region's top is within 0.06 below the caption line;
   - horizontal overlap with the caption paragraph is ≥ 25%;
   - if several qualify, the nearest wins, and if none does, it returns `undefined`.

   `PeekCrop.left` / `width` (normalized) make `renderPeek` crop horizontally too: source x = `left × width`, w = `width × width`. When they're absent it behaves exactly as today.
4. **Citation ledger** (R18, R19) in `citationLedger.ts`: `getCitationLedger(doc, instance)`, built once per instance.
   - For each page in idle slices (`INDEX_SLICE_MS`), run `findTextReferences` over each line (the same line source as the index). Every match that resolves to `reference` keys adds an occurrence per key, with `top` and a `snippet` of ≤ 200 characters centred on the match.
   - Add `extractPageLinks(page)` internal links whose destination resolves (same page, within 0.01 of `top`) to a bibliography entry, with `viaLink: true`. Skip a link occurrence when a text occurrence for the same key sits within 0.01 `top` on the same page, so a linked `[12]` isn't counted twice.
   - Ranges expand as `findTextReferences` already does (≤ 50).
   - Keep at most 3 instances (LRU), and clear on `onDocumentCleared`.
   - `citingRect(model, lines, occurrence, label)` returns the bounding rect of the sentence in `model` that contains `label`, in the paragraph nearest to `occurrence.top`. It measures the sentence with WP6's `spanRects`. That makes it WP4's **last step**: once WP6 has merged, run `git merge phase24-think` (merge, don't rebase), then write it. If it returns nothing, callers fall back to a thin band at `top`.
5. **Reference keys on peeks** (R20).
   - `textReferences.ts`: when the resolved entry's kind is `reference`, add `referenceKey` to the peek subject.
   - `PeekHost.tsx`: for an internal link, look up the index (only if already built: never trigger it from a hover) for a `reference` entry on the destination page within 0.01 of the destination's `top`, and add its key.

**Steps**

1. Cut `phase24/wp4-reference-engines`. Write `tests/phase24ReferenceIndex.test.ts` against `paperLayout.ts` first.
2. Captions, text, figures, progress. Time the build on `longPaper.ts` against WP0's baseline: it must be ≤ 105% of it, and the full fixture tests of Phase 13 must pass unedited.
3. Figure regions and the `PeekCrop` extension, with tests on the fixture's drawn boxes. Use `extractPageDrawingsFromOperatorList` fixtures if the Phase 15 tests have them; otherwise hand-written `PageFigureDrawings`.
4. The ledger, with hand counts from `paperLayout.ts`'s expected answers. Time it against the index build.
5. `referenceKey` on peeks.
6. After WP6 merges: merge `phase24-think`, then `citingRect` with its tests.

**Files.** You own:
- `src/core/pdf/{referenceIndex,citationLedger,pageFigures,peekRender}.ts` (bodies; WP1 added the types);
- `src/components/viewer/{textReferences.ts,PeekHost.tsx}`;
- your tests.

**Acceptance**
- On `paperLayout.ts`, `figures` lists exactly the fixture's figures and table, with their pages, and every caption matches.
- Each reference's `citedBy` count equals the hand count (ranges included, ±0).
- On the real paper in the browser, the same counts hold. On one real arXiv paper, counts are within ±1 of a hand count for five references you pick and list.
- The index build is ≤ 105% of the baseline. The ledger is ≤ 15% of the index time, plus link extraction, with no slice > 8 ms.
- `renderPeek` without `left` / `width` is byte-identical to today (the existing peek tests pass unedited).

**Tests.** `tests/phase24ReferenceIndex.test.ts`, `tests/phase24FigureRegion.test.ts`, `tests/phase24CitationLedger.test.ts`.

**Evidence.** `notes.md` with the timings, the hand-count table for the real paper (reference, count by hand, count found) and the list of papers used. No screenshots.

---

## WP5 · Citation metadata and BibTeX / RIS

**Goal.** Detect a paper's citation details from its first pages, and write BibTeX and RIS correctly.

**Depends on.** WP1.

**Specification**

1. **`detectCitation(pages, fileName)`**, following plan §3.6's field table and order, with R27.
   - Title: XMP `dc:title` → Info `Title` (rejected if it looks like a file name: it ends in an extension, contains `/` or `\`, or matches `^(untitled|microsoft word|document\d*)`) → the largest-font line block on page 1 above the first author line, with consecutive lines of the same size joined.
   - Authors: XMP `dc:creator` → Info `Author`, split as `shortAuthor` splits (`;` `；` `,` `and` `&` `·`, with surname-first pairs kept) → the line block under the title. Strip affiliation markers (`*†‡§¶∗`, superscript digits and letters) and email or affiliation lines (those containing `@`, `University`, `Institute`, `大学`, `研究所`, `Inc.`, `Lab`). At most 100 authors.
   - Year: XMP `xmp:CreateDate` → the arXiv id's `yymm` (`20yy`) → a copyright or venue line with `19xx` or `20xx` → Info `CreationDate` via `pdfDateYear`.
   - DOI, arXiv and venue: plan §3.6 patterns. Trim the DOI's trailing `.,;)` characters. Read venue from the first page only.
   - Type: `inproceedings` if the venue matches `Proceedings|Conference|Workshop|Symposium|会议`; `article` if it matches `Journal|Transactions|Letters|学报|杂志`; `thesis` if page 1 matches `thesis|dissertation|学位论文|硕士|博士`; else `misc`.
   - Key: `citationKey`.
   - `found` lists only the fields detection actually filled.
2. **`citationKey`**: the first author's family name (the last word, or the whole name for Han names: pinyin isn't attempted, so the Han characters are kept and the key falls back to `ref`) + year + the first title word that isn't a stop word (`a an the on of for in to and with`). It's lower-cased, ASCII only (NFKD and strip combining marks), with non-matching characters removed. Fallback: `ref` + year, or `ref`.
3. **`toBibTeX`**: `@<type>{<key>,` then one field per line, two-space indent, `field = {value}`, in the order title, author, booktitle/journal (venue by type), year, volume, pages, doi, eprint + `archivePrefix = {arXiv}`, url, and a closing `}`.
   - Escape `\ { } % & $ # _ ~ ^` correctly.
   - Protect capitals in the title: wrap each word that has a capital after its first letter, or that's an acronym, in `{}`.
   - Write page ranges with `--`.
   - Join authors with ` and `.
   - Leave out empty fields.
4. **`toRis`**: `TY  - JOUR|CONF|GEN|THES|BOOK`, `TI`, one `AU` per author (`Family, Given`), `PY`, `T2` (conference) or `JO` (journal), `VL`, `SP` / `EP`, `DO`, `UR` (the arXiv URL when there's no URL), `ER  - `. Lines end with `\r\n`.
5. **`loadFirstPages(doc)`**: `getMetadata()`, then pages 1–2 through `getTextContent` and `linesFromTextItems`. Abortable.
6. **`tests/fixtures/papers30.ts`** (R30): 30 first pages, each with `{ lines, info, xmp?, expected: { title, firstAuthorFamily, year } }`. Mix the templates R30 lists. Include:
   - 5 with useless Info (empty, or a file-name title);
   - 3 with XMP;
   - 3 Chinese;
   - 2 with a DOI only on page 2;
   - 2 old-style arXiv ids.

**Steps**

1. Cut `phase24/wp5-citation-meta`. Write the fixture and the expected answers first. Commit them on their own.
2. Write the writers and their tests, including the minimal BibTeX parser (R29).
3. Detection: iterate until the fixture accuracy is ≥ 25 / 30 on title, first author and year all correct together. Don't special-case fixture entries: every rule must be general, and each failure you leave is listed with its reason.
4. `loadFirstPages`, tested with a PDF built in memory by `pdf-lib` (as the existing tests do).

**Files.** You own: `src/core/pdf/citationMeta.ts`, `tests/fixtures/papers30.ts` and your tests.

**Acceptance**
- ≥ 25 of 30 fixture papers are fully right (title, first author family name, year).
- Every BibTeX output parses with the test parser and round-trips every field. Every RIS output has valid tags and `ER`.
- Escaping cases (`&`, `%`, `_`, `{`, `\`, `ü`, `—`, `GPU`, `BERT`) are covered. Keys are deterministic and ASCII.
- `detectCitation` is pure, and `loadFirstPages` aborts cleanly.

**Tests.** `tests/phase24CitationMeta.test.ts`, `tests/phase24CitationWriters.test.ts`.

**Evidence.** `notes.md` with the fixture accuracy table (paper, each field ✓ / ✗, reason). The owner may add local PDFs: record the results, not the files.

---

## WP6 · Skim and abstract engines

**Goal.** Decide what skim keeps lit and in which order Space visits it, measure spans as rectangles without the DOM, and find the abstract.

**Depends on.** WP1, WP0 (the fixture).

**Specification**

1. **`spanRects`** (R31): plan §3.5's span measurement, as brief §3.2.
   - Lines belong to the paragraph when their centre lies inside the paragraph rect (padded 0.002).
   - Match them in order against the paragraph text with the compact comparison `wordGeometry` uses (whitespace, soft hyphens and dashes removed; quotes folded).
   - A span's first and last lines are cut by character fraction along the line's width.
   - Return one rect per line, in order. Return `[]` if the paragraph's lines can't be matched (never throw).
2. **`planSkim`** (plan §3.5, R36):
   - **headings:** the line at each `headingsTop` ± half a line height;
   - **first:** `sentences[0]`, or `sentences[0..1]` when the first has fewer than 8 words;
   - **caption:** whole paragraphs that `isCaptionParagraph` accepts;
   - **abstract:** whole paragraphs on its page;
   - **figure:** the rects passed in.

   Skip noise paragraphs. Block ids are `${page}:${kind}:${paragraph ?? n}`, stable.
3. **`skimOrder`**: reading order across columns, using `pageColumns(layout)` from `columnView.ts`. All of the left column, then the right, with full-width blocks (crossing the gutter) placed by their `top` relative to the columns. A single-column page is simply top to bottom. `order` is set on each block.
4. **`extractAbstract`** (plan §3.7): the paragraphs after a heading matching `^\s*(abstract|摘要)\b` (case-insensitive) up to the next heading, on pages 1–2. Otherwise, the first paragraph of 60–400 words on page 1 that follows the author block (the first paragraph below the title's lines). Cut it to 1,500 characters at a sentence boundary. Return `undefined` if nothing qualifies.

**Steps**

1. Cut `phase24/wp6-skim-engines`. Write the tests from `paperLayout.ts`'s expected skim blocks and abstract first.
2. Implement the three modules. Time `planSkim` plus `spanRects` per fixture page against `budget(4)`.

**Files.** You own: `src/core/text/spanRects.ts`, `src/core/pdf/skimPlan.ts`, `src/core/pdf/abstract.ts` and your tests.

**Acceptance**
- On the fixture's page 3, the blocks and their order equal the expected list. Full-width figures sit between the columns' blocks by `top`.
- `spanRects` gives one rect per line for a sentence across three lines, with the first and last cut. A span inside one line gives one partial rect. Unmatched text gives `[]`.
- The abstract is found on the fixture and on a variant with no heading. A page-1 paragraph of 40 words isn't taken.
- Everything is pure and within budget.

**Tests.** `tests/phase24SpanRects.test.ts`, `tests/phase24SkimPlan.test.ts`, `tests/phase24Abstract.test.ts`.

**Evidence.** `notes.md` with the timings. No screenshots.

---

## WP7 · Margin notes

**Goal.** Show, write, edit, recolor, delete and navigate comments in the margin, and show ticks where there's no room (plan W1).

**Depends on.** WP2 (stub, seams, keys), WP3 (geometry and layout).

**Specification**

1. **`MarginNotesLayer`** (replace the stub body). It's a `role="complementary"` region (`margin.region`) placed per R2 on the `side`, `width` wide, the page's height tall, and `pointer-events: none` except on its notes.
   - It renders the notes of this page that have a comment, plus sticky notes, in the read state.
   - It measures heights with one hidden measuring element, then calls `layoutMarginNotes` with `anchorY` = the top of the annotation's first rect (rotated with `denormalizeRect`) × page height.
   - Positions apply as `transform: translateY()`.
   - In `ticks` mode it renders ticks instead (item 4).
   - It renders nothing unless `active`.
2. **A note** (read state). Plan W1's drawing:
   - serif `--text-sm` / `--leading-sm`, `--muted`, at most 6 lines with a fade and `margin.readMore`;
   - a 2px rule in the annotation colour at 60% on the page side;
   - no background.
   - **Hover or focus:** `--hover` fill, `--radius-sm`, the rule at full opacity, and the linked highlight's fill +0.08. That's done with a `data-linked` attribute on the `.annotation-mark` elements of that annotation, set by id through the DOM, **not** by re-rendering `AnnotationLayer`.
   - A displaced note's leader line (`--line`, 1px) runs from its rule's top to the anchor's line at the page edge, and is shown only on hover or focus of the note or its highlight.
   - Sticky notes carry `StickyNote` at 12px (R12).
   - `aria-describedby` points at a hidden `margin.on` / `margin.onArea` / `margin.sticky`.
3. **Editing** (R10, plan W1 table).
   - Double-click or **Enter** edits in place, using the extended `NoteCommentField` (`autoGrow`, `maxRows: 12`, `onExit`).
   - **Esc**, a click outside, or blur saves and exits. **Ctrl/⌘ + Enter** saves and exits.
   - While editing, relayout uses `focusId`, so notes below move by transform only.
   - An emptied existing note calls `update(…, { comment: '' }, { previous, toast: { key: 'margin.cleared' } })` (R11). An empty new note leaves the highlight.
   - The ⋯ button (on hover or focus, `margin.menuAria`) opens a menu:
     - `margin.changeColor`, a five-dot row using `ColorDot`, which calls `update` with the colour;
     - `margin.showInPanel`, which focuses the annotation in the Notes panel (`useAnnotationEditor`);
     - `margin.copy`;
     - `margin.delete`, the existing `remove()`, which shows its toast.
   - IME composition never saves on Enter.
4. **Ticks** (plan W1, R14). Each tick is a 2 × 12 rule level with its anchor, inside a 32 × 32 `.hit` button named `margin.tickAria` / `margin.stickyTickAria`.
   - Hover shows the first line in the existing tooltip style.
   - Click or Enter opens the **tick card**: the peek card material, 280px wide, anchored beside the tick and kept inside the pane. It holds the note in read state with full editing, and closes on Esc or outside click with focus returning to the tick.
5. **Creation** (R9). In `SelectionAnnotationActions.tsx`:
   - show *Add note* when the inspector can open **or** the selection's pane has margin mode `notes` / `ticks` (read the pane's `data-marginalia`);
   - on click, create the highlight as today, then call `requestMarginEditor(id)` in margin mode, or today's `openEditor` otherwise;
   - register `registerSelectionNote` while the popover is mounted.

   `MarginNotesLayer` consumes `useMarginEditorRequest` and opens that note in edit mode, with the `float-rise` from 4px left. In ticks mode it opens the tick card instead.
6. **Navigation.** Register `registerMarginNavigator(paneId, …)`. **Alt + ↓ / ↑** focus the next or previous note (or tick) in reading order across pages: by page, then by `anchorY`, and for a spread by page number. If the anchor is off screen, scroll it to the reading line (38%) with the existing jump easing. **Esc** on a focused note returns focus to `.reader-scroll`.
7. **Page markers** (R7). Add `data-kind` to `.annotation-marker` in `AnnotationLayer.tsx`, and the hiding rule in `margin.css`.
8. **Lamp** (R13). `ReadingLampLayer` publishes its lit paragraph through `publishLit` whenever its target changes (one call per change, not per frame). Notes read `useLit(paneId)` and apply the dimming.
9. **Focus mode.** Notes and ticks stay. Creation is off (the popover button follows the existing rule).
10. **No room** (R15). The toast with the `margin.makeRoom` action, once per document open, under R15's conditions.
11. **Hint** (R45). `margin.hint`, per R45.
12. **Motion:** plan W1's motion table, in `margin.css`, with reduced-motion blocks.

**Steps**

1. Cut `phase24/wp7-margin-notes` after wave 2 merges. Write `tests/phase24MarginNotes.test.tsx` cases for each table row as you go.
2. Read state and layout, then hover linking and leaders.
3. Editing and the menu, then ticks and the tick card.
4. Creation, the editor request, navigation, then the lamp, the no-room toast and the hint.
5. Browser pass at the four widths of brief §9, in three themes and two languages.

**Files.** You own:
- `src/components/viewer/MarginNotesLayer.tsx` and `src/components/viewer/marginNotes/*`;
- `src/components/viewer/AnnotationLayer.tsx` (the `data-kind` attribute only);
- `src/components/viewer/ReadingLampLayer.tsx` (the `publishLit` call only);
- `src/components/annotations/NoteCommentField.tsx`;
- `src/components/translation/SelectionAnnotationActions.tsx`;
- your tests.

**Acceptance** (plan §8.2–8.4)
- **At 1440 × 900, fit page, the paper's page 3 with the 12 notes from brief §9:** every note sits beside its anchor or in a stack, none overlaps another, and none covers the page or the folio zone.
- **At 1024 × 768:** the same page shows ticks.
- **Editing:** a note grows while the notes below move by transform only (CLS 0, no `top` or `height` changes on other notes).
- **Keyboard only:** create (select, then **N**), edit (**Enter**), recolor (menu), delete (menu, then *Undo*), empty-then-*Undo*, and **Alt + ↓ / ↑** across pages.
- **Turning margin notes on, off, or to ticks** (N, menu, settings): zero layout shift, zoom and `scrollTop` unchanged, zero extra `PdfPage` draws.
- **Hidden page markers** are hidden only in notes and ticks modes, and sticky markers stay.
- **IME:** typing Chinese with an IME and pressing Enter to confirm a candidate doesn't save or exit.
- **Lamp on:** notes beside the lit paragraph are full opacity and the others are dimmed. Inactive split panes follow the existing rule.
- **Split windows:** each pane shows notes only where it has room, and only for the annotation store's document (R5).
- **Margin chunk** ≤ 14 kB gzip. A document without comments loads no margin chunk (network panel).

**Tests.** `tests/phase24MarginNotes.test.tsx`: rendering, hover linking, editing, saving and discarding, Undo, IME, the menu, ticks and the tick card, keys, creation routing, the focus-mode rule, lamp dimming, draw counts and the no-room toast conditions.

**Evidence.** `notes.md`, and:
- `notes-1440--{paper,sepia,dark}--en.png`;
- `notes-1440--paper--zh.png`;
- `notes-editing--paper--en.png`;
- `notes-stack--paper--en.png` (collapsed and expanded);
- `notes-double--sepia--en.png` (outer margins);
- `ticks-1024--paper--en.png`;
- `tick-card--dark--zh.png`;
- `notes-lamp--paper--en.png`;
- `notes--reduced.png`;
- `notes--hc.png`;
- `no-room-toast--paper--en.png`.

---

## WP8 · Figures panel and follow tick

**Goal.** Browse every figure, table and algorithm as a tile, and let pinned figure cards show when the passage being read mentions them (plan W2).

**Depends on.** WP2 (stubs, switcher), WP4 (index figures, progress, regions, crops).

**Specification**

1. **`FiguresPanel`** (replace the stub body).
   - **Header row** (fixed 32px): while building, `figures.finding` with `loop-writing` at 16px, looping. After that, the filter toggles in the same row: `figures.filter.*` with counts, pressed-bar style like the Library filters. Counts that are 0 are hidden, and *All* is always shown.
   - **The grid:** a `listbox`, two columns when the sidebar is ≥ 280px wide, otherwise one. Tiles are 4:3, `--paper` with square corners and the L2 contact shadow.
   - **Under each tile:** the label (`figures.kind.*`, sans `--text-xs` 560) and the page (`--quiet`). Then the caption's first sentence (serif `--text-xs`, 2 lines, clamp).
   - **Crops:** rendered when a tile scrolls into view (IntersectionObserver, 1 viewport of over-scan), at most 4 at a time, through `renderPeek` with `figureRegion` padded 4% (R17), else the caption band. Each crop fades in (`--dur-2`, `--stagger` within a batch of 6).
   - **Empty:** `figures.empty` with the Phase 17 search empty-state illustration at its standard size.
2. **Interaction.**
   - Click or **Enter** jumps to the figure: `goToPage(page, region ?? caption rect)` with the landing marker.
   - **P** or the tile's `Pin` button (`figures.pinAria`) pins it as a peek card. Build the internal subject from the entry, with `captionBelow` for figures. If 3 cards are already pinned, the oldest goes, as today.
   - **↑ ↓ ← →** move between tiles.
   - Typing a printable character opens a filter field (`figures.filterField`) in the header row, **replacing** the toggles in the same 32px. It filters by label or caption text. **Esc** clears it and returns to the toggles. No matches shows `figures.noMatch`.
3. **The current figure** (R24): on scroll idle while the panel is visible, the tile whose figure is nearest the active pane's reading line gets the 2px clay left rule and scrolls into view in the grid, with `scrollIntoView({ block: 'nearest' })` and reduced-motion aware.
4. **`openFigures({ filter })`**: opening with a filter presses that toggle.
5. **`FollowTick`** (replace the stub body, R25).
   - For pinned cards whose subject label is a figure, table or algorithm (resolve the label with `findTextReferences` on `subject.label`), and with `follow !== false`:
     - on scroll idle, load the page text of the active pane's reading-line page;
     - find the paragraph containing the reading line;
     - run `findTextReferences` on it;
     - if any match's keys include the card's key, show the tick: a 2 × 16px clay rule on the card's left edge, opacity plus `scaleY` from 0.6 (`--dur-2`, `--ease-enter`), opacity only under reduced motion.
   - It hides when the next idle check fails. `figures.mentioned` is announced politely once per appearance.
   - `FollowTick` also renders the header's `Follow` toggle (`figures.follow`, title `figures.followHint`), which calls `setPinnedFollow`. WP2 mounts it in the header before the close button, and the tick is positioned against the card.

**Steps**

1. Cut `phase24/wp8-figures` after wave 2 merges. Test the panel against `paperLayout.ts` through a fake index.
2. Header and grid, then crops (check the concurrency), then interaction and the filter, then the current figure.
3. `FollowTick`.
4. Browser pass on the paper and on a real 30+ page paper (long tasks while scrolling the grid).

**Files.** You own:
- `src/components/layout/FiguresPanel.tsx`, `src/components/layout/figures.css`;
- `src/components/viewer/FollowTick.tsx`;
- your tests.

**Acceptance** (plan §8.5)
- *Pages › Figures* lists every figure, table and algorithm the index finds on the paper, in document order with the right pages.
- Opening it on an unindexed 40-page paper shows progress, then the toggles, without a layout shift.
- Switching *Pages* ↔ *Figures* and toggling filters causes zero layout shift and zero `PdfPage` draws.
- At most 4 crop renders run at once (a test with a fake scheduler). No long task > 50 ms comes from the panel.
- Pinning Figure 2 and scrolling to a paragraph that mentions it shows the follow tick within one scroll idle. Scrolling away hides it. Turning *Follow* off stops it.
- Keyboard: every action above has a key.
- Figures chunk ≤ 10 kB gzip.

**Tests.** `tests/phase24Figures.test.tsx`: the switcher, building state, filters and counts, tiles, keys, the filter field, the current figure, pinning, the crop concurrency, and the follow tick on scroll idle.

**Evidence.** `notes.md`, and:
- `figures--{paper,sepia,dark}--en.png`;
- `figures--paper--zh.png`;
- `figures-building--paper--en.png`;
- `figures-filter--sepia--en.png`;
- `figures-one-column--paper--en.png` (narrow sidebar);
- `follow-tick--paper--en.png`;
- `figures--reduced.png`.

---

## WP9 · Citation ledger row and Cite this paper

**Goal.** Count and step through a reference's citations from its card, and produce a citation for the paper (plan W3).

**Depends on.** WP2 (stubs, the Library item, the palette), WP4 (the ledger engine, entry text), WP5 (detection and writers).

**Specification**

1. **`LedgerRow`** (replace the stub body). It sits under the preview, separated by `--line`, and has up to two lines. Both are decided from the entry when the card opens, so the row's height never changes afterwards (§4.2).
   - **Line 1 (32px), left:** `ledger.citedTimes` / `ledger.citedOne` / `ledger.notCited`, sans `--text-xs`, `--muted`. While the ledger builds it shows `ledger.counting`, in the same box.
   - **Line 1, right:** `‹` `ledger.position` `›` (buttons named `ledger.previous` / `ledger.next`, `ChevronLeft` / `ChevronRight` at `--icon-sm`). They're present only when the count is ≥ 1, and their slot is reserved while counting.
   - **Line 2 (28px), only when `entry.text` exists:** `Copy` (an icon button named `ledger.copy`, `Copy` icon with the copy-check motion), then the reference links from `referenceLinks(entry.text)` (R21), in this order: `arXiv`, `DOI`, `ledger.scholar`. Each is a text link (sans `--text-xs`, `--muted`, `--ink` on hover) followed by `ExternalLink` at `--icon-xs`, separated by `·` in `--quiet`. They're named `ledger.arxivAria`, `ledger.doiAria` and `ledger.scholarAria`. The Scholar link's `title` is `ledger.scholarTitle` with the query. At the default 360px card everything fits on one line. If a narrow card can't fit it, the links wrap under `Copy` and the row's height is still fixed when the card opens.
   - **Stepping:**
     - jump to the occurrence with `goToPage(page, rect)`, where `rect` comes from `citingRect` on the page text (`loadPageText`), falling back to a thin band at `top`;
     - show the landing marker;
     - the card stays put.
   - **Hover cards:** stepping from a hover card first pins it (`onPin`, at its current position), so it doesn't vanish.
   - **The current occurrence** when the row first appears is the one nearest the active pane's reading line.
   - **Keys:** **,** and **.** step while focus is inside the card. `ledger.keyHint` is the row's title.
2. **`referenceLinks(text)`** in `src/core/pdf/referenceLinks.ts` (new, pure, yours). It returns `{ arxiv?: string; doi?: string; scholar?: { url: string; query: string } }`, every URL passed through `sanitizeExternalUrl`.
   - **arXiv / DOI:** the identifier patterns of plan §3.6, applied to the entry text. Trim a DOI's trailing `.,;)`.
   - **`scholarQuery(text)`**, exported for tests, picks the query:
     1. Normalize: NFKC; remove the leading label (`[12]`, `12.`, `(Smith, 2020)`); join line-break hyphenation (`rep- resentation` → `representation`, only before a lower-case letter); collapse whitespace.
     2. Find the title, first rule that matches:
        - text inside “…” or "…" with ≥ 2 words, minus a trailing `,` or `.`;
        - GB/T 7714: the segment before `[J]` `[C]` `[M]` `[D]` `[R]` `[S]` `[P]` `[N]` `[EB/OL]` `[J/OL]`, after the last `.` / `．` that precedes it;
        - APA-like: the text after `(19xx).` or `(20xx[a-z]).`, up to the next sentence end;
        - LNCS-like: the text after the author list's `: `, up to the next sentence end;
        - otherwise, the first sentence after the authors. Sentence ends are `. ` `? ` `! ` not preceded by a single capital letter (an initial) or by `al` `eds` `ed` `Proc` `Vol` `vol` `pp` `no` `Jr` `St`. `?` and `!` stay in the title.
     3. Accept the title if it has 2–40 words (or 4–80 Han characters) and doesn't start with `In`, `Proceedings`, `Journal` or `arXiv`. Otherwise use the fallback: the normalized entry without URLs, DOIs and arXiv ids, cut at a word boundary to ≤ 200 characters.
     4. Return nothing if the result is shorter than 12 characters.
   - The query is never built from anything but the entry text: not the document's name, the reader's notes or a selection.
3. **`CiteDialog`** (replace the stub body). A native `<dialog>`, modal, 520px wide, with the Settings dialog's material and the existing dialog presence.
   - **Heading:** `cite.title`.
   - **Fields**, as plan W3's drawing:
     - `cite.type` as a `<select>` of `cite.type.*`;
     - title and authors full width (authors as one input, `;`-separated, with the hint `cite.field.authorsHint`);
     - year and venue on one row;
     - volume and pages on one row;
     - DOI and arXiv on one row;
     - URL;
     - key.
   - **The *detected* tag:** each field in `found` and not in `edited` shows `cite.detected` (sans `--text-xs`, `--quiet`) at the input's end, and in its description (`cite.detectedAria`). It disappears on the first edit.
   - **Preview:** under a `TextSwitcher` (`cite.bibtex` · `cite.ris`, `cite.format` label), a read-only `<pre>`-like box (sans `--text-sm`, tabular figures, `white-space: pre`, `--inset` fill, `--radius-sm`, max 10 lines then scroll, `aria-label` `cite.preview`). It updates as you type.
   - **Actions:**
     - `Copy` (`cite.copyAria`) copies the selected format, with the copy-check motion;
     - `cite.done` closes;
     - `cite.reset` (a quiet text button) appears when a stored record exists.
   - **Saving** (R26): on **Done** or **Esc**, if any field differs from detection, write `patchDocumentMeta(id, { citation: { ...record, edited, updatedAt: Date.now() } })`. *Use detected details* writes the tombstone and reloads detection.
   - **Loading:**
     - for the open document, detection uses its `pdfDoc` (`loadFirstPages`);
     - for the Library path, it loads the cached bytes per R28, showing `cite.reading` in the preview box (same box) until done;
     - an uncached document with a record shows the record and `cite.notHere`;
     - a read failure shows `cite.failed` with empty fields.

     Detection results are cached per document id for the page session.

**Steps**

1. Cut `phase24/wp9-cite` after wave 2 merges.
2. `referenceLinks` and its table test first. Then `LedgerRow` with a fake ledger, then real stepping on the paper.
3. The dialog: fields and tags, then the preview, copy and saving, then the Library path (destroy the background document on every exit: test it).
4. Browser pass on the paper and one real paper.

**Files.** You own:
- `src/components/viewer/LedgerRow.tsx`;
- `src/core/pdf/referenceLinks.ts`;
- `src/components/layout/CiteDialog.tsx`, `src/components/layout/cite.css`;
- your tests.

**Acceptance** (plan §8.6, §8.7)
- A citation card on the paper shows *Cited N times* equal to the fixture's hand count. Stepping lands on each citing sentence with the landing marker, and the card stays.
- From a hover card, stepping pins it. **,** and **.** work while the card has focus.
- Copy copies the cleaned entry. arXiv and DOI links appear only when found. The Google Scholar link appears for every reference with entry text, and its `title` shows the exact query. All three open a new tab only on click, with no referrer and no request before that (network panel).
- `scholarQuery` finds the right title on ≥ 12 of the 14 hand-written entries in the test, and returns the fallback, never a wrong fragment, on the rest.
- *Cite this paper* from the palette fills the paper's title, authors and year, with *detected* tags. The preview updates as you type. Copy copies the format shown.
- Edits persist across reload and survive a sync round trip in the existing two-profile test harness.
- *Use detected details* restores detection and syncs as a clear.
- From the Library, the dialog works for a cached document that isn't open, and the background document is destroyed after close (no leaked `PDFDocumentProxy` in the test).
- Opening the ledger row or the dialog causes no layout shift outside the dialog's own presence.
- Cite chunk ≤ 12 kB gzip. Ledger ≤ 5 kB gzip.

**Tests.** `tests/phase24ReferenceLinks.test.ts`: a table of 14 hand-written entries with the expected query: IEEE (quoted title), ACM, APA, NeurIPS / natbib (the test paper's own form), LNCS, Elsevier, Nature-style, an arXiv-only preprint, two GB/T 7714 Chinese entries, a title with a colon, a title ending in `?`, an author list with many initials, and an entry too short for a query. Plus URL encoding (`&`, `#`, `?`, quotes, Han), the 200-character cut, and that `sanitizeExternalUrl` accepts every URL. `tests/phase24Ledger.test.tsx`, `tests/phase24CiteDialog.test.tsx`: fields, tags, the live preview, copy, persistence, the merge and sync round trip, reset, the Library path and its cleanup, and failure states.

**Evidence.** `notes.md`, and:
- `ledger--paper--en.png` (line 2 with Copy, DOI and Google Scholar);
- `ledger-scholar-title--paper--en.png` (the Scholar link's tooltip showing the query);
- `ledger--dark--zh.png`;
- `ledger-counting--sepia--en.png`;
- `cite--{paper,sepia,dark}--en.png`;
- `cite--paper--zh.png`;
- `cite-ris--paper--en.png`;
- `cite-library--paper--en.png`;
- `cite--reduced.png`.

---

## WP10 · Skim pass

**Goal.** Shade everything but the paper's skeleton, walk through it with Space, and return to reading at a click (plan W4).

**Depends on.** WP2 (stubs, keys, the chip slot, the lamp gate), WP6 (engines).

**Specification**

1. **`SkimLayer`** (replace the stub body, R37). For each active page:
   - load the page text model, the layout, the outline headings with `top` on the page, figure regions (from `loadPageDrawings` idle and `detectPageFigures`, if cached; otherwise none, without waiting), and the abstract;
   - run `planSkim`;
   - turn blocks into rects with `spanRects`.

   **Rendering:** one SVG per page (`aria-hidden`, `pointer-events: none`) with:
   - a `<mask>` holding a white full rect, black rounded rects for the holes (padded 2px, `rx` 3) and one `feGaussianBlur` (`stdDeviation` 3);
   - a rect filled with the lamp's shade colour at the lamp's dim opacity, masked.

   The plan is built in an idle slice (≤ 4 ms). A page without text gets no mask, and the chip announces `skim.noText` once.
2. **`useSkimKeys`** (R34). A capture-phase `window` `keydown` listener in the skimming pane, with column paging's guards.
   - **Space / Page Down:** scroll the next block in `skimOrder` across pages, whose top is below the reading line + 4px, to the reading line, with the column-paging easing (`--dur-4`; a jump under reduced motion).
   - **Shift + Space / Page Up:** go back.
   - **Esc:** `endSkim()` when no dialog, popover or peek card is open.
   - **Blocking:** `useColumnView`'s key handler returns early while `useSkimming(pane)`. Auto-scroll pauses on start (the existing pause), and doesn't resume.
3. **Leaving at a paragraph** (R38): a primary click on a page that's not on a link, marker, note or text selection ends skim and lands on the clicked paragraph (from the page text model by point). The shade fades out (`--dur-3`).
4. **`SkimChip`** (R35): the chip slot with `skim.chip` and the `skim.exit` button. `skim.on` / `skim.off` go in its live region. The first time skim starts, `skim.hint` is shown and spent (R45).
5. **Map coverage** (R39): `MarginMap` gets `covered`. While skimming, a section's start page joins the set when its heading passes the reading line. The set clears on end.
6. **The lamp** (R33): the gate is WP2's, so check it in tests. **L** during skim ends skim first.
7. **Motion:** plan W4's motion table, with reduced-motion blocks, in `skim.css`.

**Steps**

1. Cut `phase24/wp10-skim` after wave 2 merges.
2. The layer with fixture data, then keys, leaving, the chip, coverage and the lamp.
3. Browser pass: the paper in single and double view, in column view, with the lamp on before.

**Files.** You own:
- `src/components/viewer/{SkimLayer,SkimChip}.tsx` and `src/components/viewer/skim/*`;
- `src/components/viewer/MarginMap.tsx` (`covered` only);
- `src/components/viewer/useColumnView.ts` (the yield only);
- your tests.

**Acceptance** (plan §8.8)
- **On the paper:** skim lights headings, first sentences, captions and the abstract. Space visits them in reading order across both columns. Shift + Space goes back.
- **Leaving:** clicking a shaded paragraph ends skim there with the landing marker. If the lamp was on before, it's on again and lights that paragraph.
- **Esc / Shift + S:** end skim without moving.
- **Turning skim on or off:** zero layout shift, zero `PdfPage` draws, zoom and `scrollTop` unchanged.
- **Skim with column view on:** Space follows skim's order, and column paging doesn't fire.
- **Focus:** skim ends when another pane is focused, the desk opens or the document changes.
- **The chip** replaces the tool chip, and the tool is *Select*.
- **Skim chunk** ≤ 6 kB gzip, and no long task > 50 ms when stepping through 40 pages.

**Tests.** `tests/phase24Skim.test.tsx`: the mask holes from a fixture plan, lamp suspension and restore, stepping order across columns and pages, leaving at a paragraph, map coverage, the chip, ending conditions, the column-view yield, auto-scroll pause, and `skim.noText`.

**Evidence.** `notes.md`, and:
- `skim--{paper,sepia,dark}--en.png`;
- `skim--paper--zh.png`;
- `skim-double--paper--en.png`;
- `skim-chip--sepia--en.png`;
- `skim-coverage--paper--en.png`;
- `skim--reduced.png`;
- `skim--hc.png`.

---

## WP11 · Paper overview

**Goal.** Turn Document details into *About this document* (plan W5).

**Depends on.** WP2 (the stub), WP4 (index counts), WP5 (detection), WP6 (the abstract). It uses WP8's `openFigures` filter and WP9's dialog through the seams, so it merges last in wave 3.

**Specification**

1. **`PaperOverview`** (replace the stub body). Following plan W5's drawing, top to bottom:
   - the title (serif `--text-lg`, R48 fallback);
   - authors (serif `--text-sm` `--muted`; the first 3, then `overview.andMore`);
   - the venue and identifiers line (sans `--text-xs` `--quiet`: venue, year, `arXiv <id>`; parts omitted when unknown);
   - an `overview.abstract` disclosure (closed by default; serif `--text-sm` when open; omitted without an abstract);
   - a `--line` rule;
   - the counts line (`overview.countsLabel` as its accessible name; R41);
   - the time line (R42);
   - `ReadingLevelRow` (existing);
   - an actions row: `cite.title` (opens `openCite`) and `overview.skim` with `⇧S` (calls `toggleSkim`);
   - a rule;
   - the file line (`overview.file` / `overview.fileNoVersion`, using `info.PDFFormatVersion` and `addedAt ?? lastOpenedAt`).
2. **Data.** Computed on first open of Document details, lazily:
   - the citation: the stored record if any, else `detectCitation(loadFirstPages(pdfDoc))`, shared with WP9's cache through a small module-level map keyed by document id;
   - the abstract: `extractAbstract` on pages 1–2's text models;
   - counts: `flattenSections(outline)`, the index's figures by kind, the index's reference entries, and the glossary term count shown in Outline › Glossary for this document (reuse its selector);
   - pace: `useReadingPace()`.
3. **Stable layout** (R41): the counts and abstract rows have placeholders of their final height. The body's height may grow once, while the disclosure is closed and before first paint of the loaded state, inside the existing scroll area. Measure it: the inspector body must not shift other inspector content (CLS 0).

**Steps**

1. Cut `phase24/wp11-overview` after wave 2 merges. Build against fakes for the citation and the index, then wire the real ones.
2. After WP8 and WP9 merge, run `git merge phase24-think` and take your screenshots with the real links.

**Files.** You own: `src/components/layout/PaperOverview.tsx`, `src/components/layout/overview.css` and your tests.

**Acceptance** (plan §8.9)
- The overview shows title, authors, abstract (when present) and counts that link to their views:
  - sections → Outline;
  - figures and tables → *Figures* with that filter;
  - references → the first entry;
  - terms → Glossary.
- The reading-time estimate shows once a pace exists, and switches from total to left after page 1.
- No layout shift when opening Document details or expanding the abstract (beyond the disclosure's own content).
- Overview chunk ≤ 8 kB gzip.

**Tests.** `tests/phase24Overview.test.tsx`: the fallback title, the author cut, each count link, the pace states (none, total, left), the abstract disclosure, the file line with and without a version, and the actions.

**Evidence.** `notes.md`, and:
- `overview--{paper,sepia,dark}--en.png`;
- `overview--paper--zh.png`;
- `overview-abstract--paper--en.png`;
- `overview-no-metadata--sepia--en.png`.

---

## WP12 · Close-out and cross-check

**Goal.** Release v0.15.0, and walk the whole phase once more against the brief before the lead's review.

**Depends on.** Everything else, merged. Runs on `phase24-think` itself.

**Specification**

1. **Release:**
   - `package.json` → `0.15.0`, and the release-note gate updated, as Phase 23's WP11 did;
   - What's New: the two `whatsNew.*` values from `strings.md`;
   - remove the skips from `phase24Assets` and `phase24Guards`.
2. **Shortcuts.** `ShortcutsModal` lists:
   - **N** and **N** on a selection (`shortcuts.marginNotes`, `shortcuts.marginNote`);
   - **Alt + ↓ / ↑** (`shortcuts.nextMarginNote`);
   - **Shift + S** (`shortcuts.skim`);
   - Space / Page Down while skimming (`shortcuts.skimStep`),

   each in the right section.
3. **Budgets:**
   - ratchet the first-load guard down to the measured value rounded up to the next 256 B;
   - add Phase 24's budget tests to `test:perf` in `package.json`;
   - record every chunk.
4. **Style guide v1.8:**
   - margin notes and ticks;
   - the figures grid;
   - the ledger row;
   - the Cite dialog;
   - the skim mask and chip;
   - the overview;
   - mark meanings (R12: `StickyNote` for sticky notes; R43: pilcrow for skim; R44: the icon list);
   - the changelog entry;
   - and an update to the shareable design-system artifact note if the owner asks.
5. **Resolution.** `resolutions/24-phase24-resolution.md`, in Chinese, in the shape of Phase 23's: summary, rulings, integration findings, deviations, verification, and the contracts later phases reuse (the citation record, the ledger, `spanRects`, the seams).
6. **Cross-check walk.** Every acceptance line of WP2–WP11 and plan §8.1–8.10, in Chromium, at the widths in brief §9, in three themes and both languages. Fix small defects on `phase24-think`, naming the work order whose lane each fix entered. List bigger ones for the lead.

**Files.** `package.json`, the release-note gate file, `src/i18n/{en,zh-CN}.ts` (`whatsNew.*` only), `src/components/layout/ShortcutsModal.tsx`, `tests/phase6Pwa.test.ts`, the guard and asset tests (skips), `design/STYLE_GUIDE.md`, `resolutions/24-phase24-resolution.md`, and fixes you list.

**Acceptance.** Brief §6 in full.

**Tests.** The whole suite three times, `npm run test:perf`, and the guards without skips.

**Evidence.** `notes.md` with the checklist (each plan §8 criterion, each ruling: where it's verified), the final sizes, the CLS table, and the list of fixes. `whats-new--paper--{en,zh}.png`, `shortcuts--paper--en.png`.
