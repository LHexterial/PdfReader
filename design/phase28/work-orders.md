# Phase 28 work orders

Read [`brief.md`](brief.md) first: its rulings (§2) and rules (§4) bind every order below. Each order names:
- **Reads:** the plan, kit and code to read before you start;
- **Files:** what you own (brief §3.1);
- **Build:** the steps, in order;
- **Accept:** the acceptance criteria, each checked in your evidence;
- **Tests** and **Evidence**.

The board is at <http://127.0.0.1:5299/design/phase28/mockups/index.html> (the `phase17-board` preview). A scene is
named like this: *board › Tooltips*. The kit's component CSS is `components/phase28.next.css`. Its animations are
specified in `motion/spec.md`, with their CSS in `motion/phase28.next.css`.

---

## WP0 · Copy, icons, guards, test paper and baseline

**Wave 1** · branch `phase28/wp0-copy-and-guards` · size M · no visible change

**Reads:** brief §4.3, §4.6–§4.8, §9; `copy/strings.md`; plan Appendix A; `design/phase24/tools/make-paper.mjs`;
`design/phase23/tools/export-to-app.mjs` and the Phase 23 icon integration.

**Files:**
- `src/i18n/en.ts`, `src/i18n/zh-CN.ts`;
- `src/components/icons/craft.tsx`;
- `tests/phase28Copy.test.ts`, `tests/phase28Guards.test.ts`;
- `tests/fixtures/paper28.ts`;
- `design/phase28/tools/make-paper.mjs`;
- `design/phase28/evidence/WP0/`.

**Build:**
1. Run `npx tsc --noEmit`, `npx vitest run` and `npm run build` on `phase28-craft` **before changing anything**.
   Record the test count, entry JS, first-load JS and entry CSS in your notes (brief §4.3). Every later work order
   measures against these numbers.
2. Add every key in `copy/strings.md` to both locales, in the namespaces it shows, and change
   `backup.includeReadingStats`. Don't touch `whatsNew.*`.
3. Write `tests/phase28Copy.test.ts`:
   - parse `design/phase28/copy/strings.md` (the four-column tables) at test time, not a hard-coded copy;
   - assert every key exists in both locales with exactly those values (`whatsNew.*` excluded until WP13);
   - en and zh-CN key sets equal, and no zh value ends with `。`.
4. Run `node design/phase28/tools/build-icons.mjs` and copy the four generated `createLucideIcon` exports
   (`SecondPass`, `Placeholder`, `ColorMeanings`, `DragQuote`) into a new `src/components/icons/craft.tsx`, as
   Phase 23 did with `icons/library.tsx` (brief R28). Each keeps `/*#__PURE__*/`, so unused icons stay out of the entry.
5. Write `tests/phase28Guards.test.ts`:
   - the `title` ratchet of brief R3. It parses `src/**/*.tsx` with the TypeScript compiler API, records today's
     count in a constant, and fails if the count grows. WP2 lowers the constant to 0;
   - no hex colour in `src/components/**` and `src/styles/**` rules added after the baseline (compare against a
     list of today's offenders, as Phase 24's guard did);
   - no `Sparkles`, `speechSynthesis`, `SpeechRecognition`, `innerHTML` or `dangerouslySetInnerHTML` in files whose
     path is listed in brief §3.1 as NEW;
   - `src/core/commands/**` imports nothing from `core/translation/ai*`, `core/ask/**` or `**/ai/**`;
   - nothing under `android-port/` is tracked as changed (`git diff --name-only` against the baseline).
6. Write `design/phase28/tools/make-paper.mjs` (brief §9). Copy what you need from Phase 24's generator, and keep
   it deterministic: the same bytes on every run.
7. Write `tests/fixtures/paper28.ts`, the paper's text model and layout as plain data, so tests don't need a PDF:
   - `models`: `PageTextModel[]` for pages 3, 4 and 9 (two columns, the abbreviation and hyphenation sentences, the
     Chinese paragraph, a display equation);
   - `layouts`: the matching `PageTextLayout` with `visualLines` and `columnGutters`;
   - `labels`: the 16 page labels;
   - `outline`: the headings;
   - `sentences`: **60 hand-labelled sentences** with their paragraph, start and end, for WP3's acceptance.
   Commit it early and in its own commit. WP3, WP4, WP6 and WP9 import it.

**Accept:**
1. Every string in `copy/strings.md` is present in both locales with the exact text.
2. The four icons render at 12, 16 and 20 px in the running app (a temporary test page, not committed) and match
   *board › Icons & art*.
3. The guards pass on `phase28-craft` with today's counts, and fail when you add a DOM `title=` in a scratch file.
4. `make-paper.mjs` produces the same bytes twice.
5. Nothing visible changes in the app.

**Tests:** `phase28Copy`, `phase28Guards`.

**Evidence:** `notes.md` with the baseline table; `icons--paper--en.png`; a screenshot of page iii and page 9 of the
generated paper.

---

## WP1 · Contracts, storage, commands and shell seams

**Wave 1** · branch `phase28/wp1-contracts` · size L · the palette lists new commands; nothing else visible

**Reads:** brief §2 (all), §3, §5.3; plan §3; `syncMerge.ts`, `backup.ts`, `db.ts`, `useReaderStore.tsx`
(`readTabSession`), `utils/shortcuts.ts`, `store/useReaderShortcuts.ts`, `CommandPalette.tsx`, `skimView.ts`,
`useAnnotationStore.tsx`, `SelectionPopover.tsx`, `PdfViewer.tsx`, `MarginMap.tsx` (props only), `quote.ts`.

**Files:** every file brief §3.1 gives to WP1, the stub files listed there, `tests/phase28Contracts.test.ts`,
`tests/phase28Storage.test.ts`, `tests/phase28Commands.test.ts`, `tests/phase28Keys.test.ts`.

**Build:**
1. Commit `src/core/phase28Contracts.ts` (brief §3.2 plus plan §3.2) **first, in its own commit**. Copy the final
   signatures into your notes. Don't merge until they match the brief, or you have the owner's written agreement.
2. Raise the first-load guard in `tests/phase6Pwa.test.ts` to **758,784 B** in its own commit, with a comment naming
   brief §4.3.
3. **Storage** (brief §3.3, R17, R19, R20, R22):
   - `core/storage/colorMeanings.ts`: `sanitizeColorMeanings` (trim, 1–24 chars, no newlines, unique
     case-insensitively, unknown colours dropped), `mergeColorMeanings` (newer `updatedAt` wins; equal times keep
     `a`), and the settings accessors;
   - snapshot field `data.colorMeanings`: read in `readWorkspace`, merged in `mergeWorkspaceSnapshots`, written by
     backup import;
   - `core/storage/lookupHistory.ts`: read, record (dedupe by `term`, bump `count`, keep the newest sentence),
     remove, clear, the 500-record and 180-day caps applied on every write, one write per 2 s at most;
   - `ReadingStatsBackup.lookups` in `backup.ts`, written and restored only with reading statistics;
   - `TabSessionV2.placeholders` in `useReaderStore.tsx`: write with the session, sanitize on read (≤ 3 per document,
     slots unique, pages within range when known), drop a document's entry when its tab closes.
4. **Stores:**
   - `store/placeholdersView.ts`: per-document slots, `drop(page, y)` (replace the oldest when full, and report it),
     `lift(slot)`, `clear()`, `subscribe`, persistence through step 3;
   - `store/passView.ts`: like `skimView.ts`, plus the colour filter per document for the session;
   - `skimView.ts`: starting skim ends the pass, and the reverse (R16);
   - `useAnnotationStore.tsx`: on remove (popover, panel, Undo of create, sync tombstone while visible), keep a
     `LeavingAnnotation` for 320 ms; on colour change, keep a `RecolouredAnnotation` for 320 ms. Expose both through
     the snapshot. Memory only, never persisted.
5. **Commands** (R11): `core/commands/types.ts`, `registry.ts`, `catalogue.ts`, with a descriptor for every
   command in plan §4 (`sentence_at`, `paragraph_at`, `span_for_quote`, `resolve_location`, `drop_placeholder`,
   `lift_placeholder`, `go_to_placeholder`, `clear_placeholders`, `get_color_meanings`, `plan_annotation_pass`,
   `start_second_pass`, `recent_lookups`, `format_quote`, `page_preview`, `open_lookup_history`, `edit_meanings`).
   Create each implementation module as a stub whose `run` throws `CommandError('invalid', 'not implemented')`.
   `CommandPalette.tsx` lists the descriptors with `palette: true`, with the labels in `copy/strings.md`.
6. **Keys** (R9, R10): in `utils/shortcuts.ts` add `select-grow`, `select-shrink`, `toggle-second-pass`,
   `placeholder-toggle`, `placeholder-next` and `placeholder-previous`. `useReaderShortcuts.ts` dispatches each to
   its command's `load()`. Every existing shortcut test passes **unedited**.
7. **Page labels** (R25): `core/pdf/pageLabels.ts` with the cache from `quote.ts`; `quote.ts` imports it.
8. **Shell seams:**
   - `PdfViewer.tsx`: mount `PlaceholderSlips` (stub, renders null) as a sibling of each `PdfPage` in its slot; call
     `useDragQuote(rootRef)` (stub, no-op); pass `currentMatch` to `MarginMap` (R12). The pass layer is mounted
     later by WP9 through `SkimLayer`'s new prop, so don't touch the skim mount;
   - `MarginMap.tsx`: add the `currentMatch?: number` prop and nothing else;
   - `SelectionPopover.tsx`: mount `SelectionUnitLabel`, `ColorHintLine` and `LookupTimesLine` (stubs, render null,
     each importing its own empty stylesheet: brief R30)
     where *board › Sentence selection*, *board › Colour meanings* and *board › Lookup history* show them;
   - the page pill's ⋯ menu: a *Placeholders* submenu (`placeholder.menu`) listing the placeholder descriptors,
     each greyed with `placeholder.none` as its tooltip detail when no placeholder exists;
   - Reading aids menu: a *Second pass* row (icon `SecondPass`, label `pass.start`, hint `aids.preview.secondPass`)
     that runs `start_second_pass`;
   - `window.__lexipdf` in dev builds only (`import.meta.env.DEV`), exposing the annotation, placeholder and pass
     stores for the evidence toolkit.

**Accept:**
1. The contracts compile and match brief §3.2.
2. Colour meanings round-trip through backup and sync. A v0.15 sanitizer meeting a v0.16 snapshot keeps every
   other preference. A sync from a "v0.15" peer (the field missing) followed by a v0.16 sync restores the meanings.
3. Lookup caps hold at 500 records and 180 days. Writes are coalesced to one per 2 s.
4. Placeholders survive a reload, are dropped when the tab closes, and an old session without the field still
   restores its tabs.
5. Skim and second pass never run together.
6. Leaving and recoloured records expire after 320 ms and are never written to storage.
7. Every new command is in the palette with its label. Running a stub does nothing visible and throws nothing to
   the console.
8. Every new key reaches its command; Alt + Shift + arrows outside a text layer, and every key inside a text field,
   do nothing.
9. First-load JS and entry CSS unchanged except the guard edit (record both).

**Tests:**
- `phase28Contracts` (type-level checks, as Phase 24 did);
- `phase28Storage`: meanings sanitize and merge, the mixed-version round trip, lookup caps and coalescing, the
  backup round trip with and without reading statistics, tab session v2;
- `phase28Commands`: registry, descriptors, palette rows;
- `phase28Keys`: every new key, `code: 'Quote'` with and without Shift on a US and a German layout event, the
  editable guard, Alt + Shift outside a text layer.

**Evidence:** `notes.md` with the frozen contracts; `palette-commands--paper--en.png`;
`palette-commands--dark--zh.png`; `reading-aids--paper--en.png`.

---

## WP2 · Tooltip host and the `title` migration

**Wave 2** · branch `phase28/wp2-tooltips` · size M · plan W1 (without the comment preview)

**Reads:** brief R1–R5, §4.3; plan W1; *board › Tooltips*; kit `.tip*` block and `tip-*` motion rows;
`assets/glyphs/tooltip-anatomy.svg`; `controls.tsx`; `PopoverTail.css`; `MiddleEllipsisText.tsx`;
`utils/platformKeys.ts`; style guide §10.12.

**Files:** `tooltipHost.ts`, `TooltipView.tsx`, `tooltip.css`, `controls.tsx`, the `title` attribute in every other
file that has one (brief §5.3), `tests/phase28Tooltip.test.tsx`.

**Build:**
1. `tooltipHost.ts` (entry): delegated `pointerover`, `pointerout`, `focusin` and `focusout` on `.app-shell`; the
   500 ms pointer delay, 300 ms `:focus-visible` delay and 600 ms warm window; every hide rule of plan W1; never on
   `pointer: coarse`, during a drag, or while the control has `aria-expanded="true"`. It implements `TooltipHost`
   (§3.2) for other work orders. Measure first-load JS after every few steps: the whole phase has 2,048 B.
2. `TooltipView.tsx` + `tooltip.css` (lazy): one node, `role="tooltip"`, placement and flipping with an 8 px
   viewport margin, the 6 px tail from `PopoverTail.css`, keycaps for `keys`, a second line for `detail`, and the
   visually hidden twin for `aria-describedby` (brief §4.7). Styles from the kit's `.tip*` block, motion from the
   `tip-*` rows.
3. `IconButton`: emit `data-tip`, `data-tip-keys` and `aria-keyshortcuts` from `label` and `shortcutHint` (R5), and
   no `title`. The popover trigger and icon-fallback sites in `controls.tsx` likewise.
4. Move every other DOM `title` to `data-tip` (and `data-tip-placement` where the plan says: `left` for margin
   marks, `right` for the rail). `MiddleEllipsisText` uses `data-tip` with the full name. Remove the margin map
   container's `title` (R4).
5. Lower the ratchet constant in `phase28Guards.test.ts` to 0.

**Accept:**
1. Every icon-only control shows a drawn tooltip with its label, and its shortcut as platform-true keycaps.
2. Sweeping across the toolbar shows the next tooltip at once inside the warm window.
3. A disabled control shows its reason as `detail` (for example `tip.disabledNoDocument`).
4. No DOM `title` remains outside the allowlist (ratchet at 0).
5. A screen reader announces each control once (NVDA or Orca, or the accessibility tree in DevTools).
6. Nothing appears on a coarse pointer (DevTools touch emulation).
7. CLS 0 when tooltips show and hide. No tooltip is cut off at the window's edges.
8. First-load JS grows by ≤ 2,048 B; entry CSS by 0 B.

**Tests:** `phase28Tooltip`: delays, warm window, every hide rule, coarse pointer, `aria-expanded`, describedby only
with `detail`, placement flip near each edge, lazy view loaded once.

**Evidence:** `tooltip-toolbar--{paper,sepia,dark}--en.png`, `tooltip-keys--paper--zh.png`,
`tooltip-disabled--paper--en.png`, `tooltip-edge--dark--en.png` (flipped at the window edge),
`tooltip--reduced.png`, `tooltips--board-vs-app.png`, and the sweep of the toolbar style guide §10.12 needs
(a short note in your notes, for WP13 to fold in).

---

## WP3 · Sentence and paragraph selection

**Wave 2** · branch `phase28/wp3-selection-units` · size M · plan W2

**Reads:** brief R6–R9; plan W2; *board › Sentence selection*; kit `.selection-unit` and `unit-hold`;
`textSelectionManager.ts`, `utils/selection.ts`, `core/pdf/pageText.ts`, `core/text/spanRects.ts`,
`core/pdf/paragraphCache.ts`; `tests/fixtures/paper28.ts`.

**Files:** `core/text/selectionUnits.ts`, `core/commands/selection.ts`, `textSelectionManager.ts`,
`SelectionUnitLabel.tsx`, `selectionUnitLabel.css`, `tests/phase28SelectionUnits.test.ts`, `tests/phase28SelectionGesture.test.tsx`.

**Build:**
1. `selectionUnits.ts` (pure): `unitAt` and `rangeForUnit` (§3.2), as R6 and R8 describe.
2. `textSelectionManager.ts`: on `mousedown` with `detail === 3` (sentence) or `≥ 4` (paragraph), on a fine
   pointer, inside a text layer, follow R7. Grow and shrink (word → sentence → paragraph and back) for the
   `select-grow` / `select-shrink` commands, starting from the current selection or a caret.
3. `SelectionUnitLabel`: the popover header shows *Sentence* or *Paragraph* for 1.2 s, then fades (kit
   `unit-hold`). Under reduced motion it stays until the popover closes.
4. `core/commands/selection.ts`: `sentence_at`, `paragraph_at` and `span_for_quote` (an exact or
   whitespace-normalized quote found in the page model, returned as rects through `spanRects`).

**Accept:**
1. On the paper, the 60 labelled sentences in `paper28.ts` are selected exactly (start and end), including across
   line breaks, the hyphenated break and *e.g.*, *et al.*, *Fig. 3*.
2. No selection crosses a column or a paragraph.
3. Four clicks select the paragraph. A triple-click on display maths selects the equation block.
4. Alt + Shift + → / ← grow and shrink.
5. Lookup, highlight and copy act on the unit exactly as on a dragged selection.
6. If the page model isn't loaded, the browser's own triple-click happens, and the next one works.
7. ≤ 4 ms per expansion on a 1,500-span page (`LEXIPDF_PERF=1`).
8. Chromium and Firefox both pass accept 1 on the real paper you choose (record which).

**Tests:** `phase28SelectionUnits` (the 60-sentence fixture, Chinese endings, maths, columns, missing models);
`phase28SelectionGesture` (`detail` 1–5, coarse pointer ignored, the R7 fallback, grow and shrink).

**Evidence:** `sentence--{paper,dark}--en.png`, `sentence--paper--zh.png` (the Chinese paragraph),
`paragraph--sepia--en.png`, `equation--paper--en.png`, `unit-label--reduced.png`.

---

## WP4 · Smart page input

**Wave 2** · branch `phase28/wp4-page-finder` · size M · plan W8

**Reads:** brief R24, R25; plan W8; *board › Smart page input*; kit `.page-finder*` and `finder-in`;
`assets/glyphs/page-finder-anatomy.svg`; `TopBar.tsx` (`PageNumber`), `RollingDigits.tsx`, `utils/fuzzyMatch.ts`,
`core/pdf/referenceIndex.ts`, `core/pdf/outlineSections.ts`, `store/inferredOutline.ts`.

**Files:** `core/text/pageQuery.ts`, `core/commands/location.ts`, `PageFinder.tsx`, `pageFinder.css`, `TopBar.tsx`
(`PageNumber` only), `tests/phase28PageQuery.test.ts`, `tests/phase28PageFinder.test.tsx`.

**Build:**
1. `pageQuery.ts`: every row of the plan's W8 table, in both languages, at most three readings, most specific
   first. Garbage input gives `text`.
2. `location.ts`: `resolve_location` (`ResolveLocation`, plan §3.2) over page labels, the outline (PDF or inferred),
   the Phase 24 reference index (loaded on demand), placeholders and bookmarks. Scores per kind, highest first, at
   most 6.
3. `PageFinder` (lazy, 320 px): opens under the pill on focus, the combobox of brief §4.7, the kind icons of plan
   W8, `pageFinder.looking` while the index builds. Section, figure, table and equation rows put the Outline's
   dot leaders between title and page (`ASSETS.md` §5). **Enter**, **↑ / ↓**, **Esc**, **Tab** as the plan says.
4. `PageNumber`: `inputMode="text"`, no digit filter, the field's width unchanged (its rules are entry CSS: the
   wheel cursor is the only rule you add there, ≤ 64 B, brief §4.3); wheel stepping over the field
   only (300 ms hover, 60 px trackpad accumulation, one step per 80 ms, not recorded in history, off while the
   finder is open).

**Accept:**
1. Every input in the W8 table resolves on the paper, in English and Chinese.
2. `12` shows both the printed and the file reading when they differ.
3. The wheel steps pages only over the number field.
4. The combobox is fully keyboard- and screen-reader-operable.
5. Ctrl/⌘ + G still focuses the field.
6. CLS 0 when the finder opens and closes; the pill's width doesn't change.

**Tests:** `phase28PageQuery` (the whole table, both languages, garbage, out of range); `phase28PageFinder`
(combobox roles and keys, looking state, wheel stepping and its throttle).

**Evidence:** `finder-label--paper--en.png` (`xii`), `finder-figure--dark--zh.png` (`图 3`),
`finder-section--sepia--en.png` (`3.2`), `finder-looking--paper--en.png`, `finder--reduced.png`,
`page-finder--board-vs-app.png`.

---

## WP5 · Placeholders

**Wave 2** · branch `phase28/wp5-placeholders` · size M · plan W7

**Reads:** brief R22, R23; plan W7; *board › Placeholders*; kit `.placeholder-slip`, `slip-drop` and `slip-lift`;
`assets/glyphs/placeholder-slip.svg`; `store/placeholdersView.ts` (WP1); `BookmarkRibbon.tsx` (the ribbon's
timing); `marginNotes/` (the gutter rules); `store/navigationHistory.ts`.

**Files:** `PlaceholderSlips.tsx`, `placeholders.css`, `core/commands/placeholders.ts`,
`tests/phase28Placeholders.test.tsx`. The page pill's ⋯ menu row is WP1's (it reads the descriptors), so you never
edit `TopBar.tsx`.

**Build:**
1. `core/commands/placeholders.ts`: drop or lift at the reading line (38%, lift within 24 px), next and previous in
   document order, go to a slot, the single-placeholder "go back" rule, clear. The fourth drop replaces the oldest
   with the `placeholder.moved` toast and Undo.
2. `PlaceholderSlips`: the 20 × 32 slip on the outer edge (R23), its number, the clay top edge, the hover ×, the
   tooltip (`placeholder.tip`, keys **'** and **M**). Click jumps (landing pulse). It sits at the gutter edge when
   margin notes occupy the gutter.
**Accept:**
1. **M**, **'** and **Shift + '** behave as plan W7 and R10 say, with at most three.
2. Slips sit on the desk, never on the paper, beside margin notes without overlap.
3. Placeholders survive a reload and clear on tab close.
4. Drop and lift animate as `motion/spec.md` says; reduced motion fades only.
5. CLS 0 for drop, lift and jump.

**Tests:** `phase28Placeholders`: slots, the replace-oldest toast and Undo, lift near the reading line, the "go back"
rule, outer-edge sides for single pages and spreads, reload.

**Evidence:** `slips--{paper,sepia,dark}--en.png`, `slip-tooltip--paper--zh.png`, `slip-with-notes--paper--en.png`,
`slip-spread--paper--en.png`, `slip--reduced.png`, `placeholders--board-vs-app.png`.

---

## WP6 · Margin map: scrub, ticks and notches

**Wave 2** · branch `phase28/wp6-margin-map` · size M · plan W3 and W12

**Reads:** brief R4, R12–R14; plan W3, W12; *board › Margin-map scrub* and *board › Search ticks*; kit `.scrub-*`,
`scrub-in/out`, `.margin-placeholder`, `.margin-mark[data-kind="search"]`, `tick-settle`;
`assets/glyphs/scrub-card-anatomy.svg`; `MarginMap.tsx`, `core/pdf/marginMarks.ts`, `core/pdf/peekRender.ts`,
`core/pdf/renderScheduler.ts`, `core/pdf/pageRenderCache.ts`, `Thumbnails.css` (the `type-lines` motif), `styles/navigation.css`;
`ASSETS.md` §5.

**Files:** `MarginMap.tsx`, the margin-map rules in `styles/navigation.css`, `ScrubCard.tsx`, `scrub.css`,
`core/pdf/scrubPreview.ts`, `core/commands/` `page_preview` module, `tests/phase28Scrub.test.tsx`,
`tests/phase28SearchTicks.test.tsx`.

**Build:**
1. Scrub: pointer capture on the rail; the viewport block follows; the card 12 px left of the rail; release jumps
   with `pushHistory`; **Esc** or 48 px sideways cancels (`scrub.cancelled` announced); a click under 4 px keeps
   today's jump; **Shift + click** opens a peek.
2. `ScrubCard` (lazy): thumbnail band, `scrub.page` and `scrub.printed`, the section title, up to three nearby marks
   (with meanings when WP8 has merged: read them through `get_color_meanings`), placeholder and current-match
   glyphs. Until the bitmap arrives, the band shows lines of type (the `type-lines` motif, as Pages does), not
   `PageSkeleton`. Moved with `transform` in rAF.
3. `scrubPreview.ts`: R13's priority and single slot, coalescing to the latest page, the LRU of 16 bitmaps or 8 MB,
   reuse of `pageRenderCache` bitmaps, cleared on document close.
4. Search ticks: R14 identity, the settle stagger, the old ticks' exit, the current tick (3 px, clay outline,
   gliding). Placeholder notches (6 × 2 clay). While second pass is on (`passView`), non-annotation marks fade to
   30% and the current stop's tick gets the current treatment.
5. Marks carry `data-tip` (R4).

**Accept:**
1. Dragging shows the right page, label, section and nearby marks; release jumps with Back available; Esc cancels.
2. No `PdfPage` redraw. At most one preview render in flight (test).
3. 60 fps scrubbing a 300-page document (trace).
4. Ticks settle in on a new search, leave on a changed query, and the current tick glides between matches.
5. Notches show every placeholder. Pass dimming works with second pass on.
6. Reduced motion: ticks appear at once, the card fades, the current marker jumps.

**Tests:** `phase28Scrub` (gesture thresholds, cancel, history, the single slot, LRU limits, reuse); 
`phase28SearchTicks` (new-key detection, stagger cap 360 ms, current glide, reduced motion).

**Evidence:** `scrub--{paper,sepia,dark}--en.png`, `scrub-skeleton--paper--en.png`, `scrub--paper--zh.png`,
`ticks-settle--paper--en.png` (mid-settle, Slow ×4 if you need it), `tick-current--dark--en.png`,
`notches--paper--en.png`, `scrub-trace.png`, `scrub--reduced.png`, `scrub--board-vs-app.png`.

---

## WP7 · Drag out as a quote

**Wave 2** · branch `phase28/wp7-drag-quote` · size S · plan W9

**Reads:** brief R25, R26, §4.9; plan W9; *board › Drag out as quote*; kit `.drag-quote`;
`assets/glyphs/drag-quote-anatomy.svg`; `core/text/quote.ts`, `core/text/cleanCopy.ts`, `AnnotationsPanel.tsx`
(rows), `marginNotes/MarginNote.tsx` (header).

**Files:** `useDragQuote.ts`, `dragQuote.css`, `core/text/dragQuote.ts`, `core/commands/quote.ts`, the drag props on the Notes row
root (one block in `AnnotationsPanel.tsx`), the margin note header's drag props (one block in `MarginNote.tsx`),
`tests/phase28DragQuote.test.tsx`.

**Build:**
1. `dragQuote.ts`: build the three payloads (`text/plain` from `formatQuote` and the quote format setting;
   `text/html` with escaped text; `QUOTE_MIME` JSON) and the off-screen drag card (kit `.drag-quote`).
2. `useDragQuote`: `dragstart` on text-layer selections; rows and the margin note header become draggable with
   the `DragQuote` icon as their handle hint (`dragQuote.handle` tooltip).
3. The drag card is removed on `dragend` on every path.

**Accept:**
1. A plain textarea receives the formatted quote; a contenteditable receives the block quote HTML; the in-app MIME
   type carries document, page and rects.
2. Printed page labels appear in the source when the PDF has them.
3. A first drag before the source is ready drops the cleaned text, without blocking.
4. *Copy as quote* still works from the keyboard.
5. No drag card is left in the DOM after any drag.

**Tests:** `phase28DragQuote`: payloads in both formats, escaping (`<script>` in a quote stays text), labels,
no-source fallback, cleanup.

**Evidence:** `drag-card--paper--en.png`, `drop-textarea--paper--en.png`, `drop-contenteditable--paper--en.png`,
`drop-notes-app--paper--en.png` (name the app), `drag-card--dark--zh.png`.

---

## WP8 · Colour meanings

**Wave 3, merges first** · branch `phase28/wp8-meanings` · size M · plan W5

**Reads:** brief R17, R18; plan W5; *board › Colour meanings*; kit `.meaning*`; `assets/artwork/spot-color-meanings.svg`;
`core/storage/colorMeanings.ts` (WP1); `AnnotationsPanel.tsx`, `AnnotationPopover.tsx`, `ColorDot.tsx`,
`SettingsDialog.tsx` (Papers), `core/storage/exporters.ts`, `core/pdf/exportPdf.ts`.

**Files:** `ColorMeaningsEditor.tsx`, `meanings.css`, `meaningTag.css`, `ColorHintLine.tsx`, `colorHintLine.css`, `src/components/ornaments/art/spot-color-meanings.svg`, `AnnotationsPanel.tsx` (after WP7),
`AnnotationPopover.tsx`, `ColorDot.tsx`, `SettingsDialog.tsx` (Papers › Highlight colours), `exporters.ts`,
`exportPdf.ts`, `core/commands/annotations.ts` (`get_color_meanings` only; WP9 writes the rest),
`tests/phase28Meanings.test.tsx`, `tests/phase28MeaningsExport.test.ts`.

**Build:**
1. The editor in Settings and the 360 px popover from *Edit meanings…*, with the suggestions row (filled only on
   click), inline duplicate and length hints, and the spot art before any meaning exists
   (`node design/phase28/tools/export-art.mjs spot-color-meanings`, then a `?raw` import in the editor).
2. Every surface in the plan's W5 table, with no change when no meaning exists.
3. Markdown *Group by meaning*; the Obsidian preset's tags and callout titles.
4. `/Subj` on export (R18), behind `meanings.pdfSubject`.

**Accept:**
1. Names save instantly, sync and merge (WP1's merge), and appear in tooltips, the popover hint line, the Notes
   filter, Notes rows and exports.
2. A pdf-lib round trip reads `/Subj` back from an exported file.
3. With no meanings set, every surface looks exactly as in v0.15 (screenshots against `main`).
4. Duplicates and over-long names are refused with the hint, and nothing is saved.

**Tests:** `phase28Meanings` (editor, suggestions, hints, surfaces); `phase28MeaningsExport` (Markdown grouping,
Obsidian tags, `/Subj` round trip).

**Evidence:** `meanings-settings--{paper,sepia,dark}--en.png`, `meanings-empty--paper--zh.png`,
`meanings-popover--paper--en.png`, `notes-filter--paper--en.png`, `export-grouped.md` (the exported file),
`meanings--board-vs-app.png`.

---

## WP9 · Second pass

**Wave 3, merges last** · branch `phase28/wp9-second-pass` · size M · plan W4

**Reads:** brief R15, R16; plan W4; *board › Second pass*; kit `.pass-*`; `assets/artwork/empty-second-pass.svg`;
`assets/animated/anim-second-pass.svg`; `SkimLayer.tsx`, `SkimChip.tsx`, `skim/`, `store/passView.ts` (WP1),
`store/lampLit.ts`.

**Files:** `SkimLayer.tsx` (holes, R15), `src/components/ornaments/art/empty-second-pass.svg` (exported with `tools/export-art.mjs`), `pass/PassChip.tsx`, `pass/usePassKeys.ts`, `pass/pass.css`,
`core/pdf/passPlan.ts`, `core/commands/annotations.ts` (`plan_annotation_pass`, `start_second_pass`),
`tests/phase28PassPlan.test.ts`, `tests/phase28SecondPass.test.tsx`.

**Build:**
1. `passPlan.ts`: stops in reading order across columns (use the page layout's `columnGutters`), filtered by colour.
2. `SkimLayer`: draw `MaskHole`s from `holesFor(page)`. Skim adapts its plan to holes; every skim test passes
   unedited.
3. Pass mode: the shade, holes of rect + 2 px, the current stop's 2 px ring at 60%, Space / Shift + Space /
   Page Down / Page Up, Enter, click to leave there, Esc, lamp suspension without writing the preference.
4. `PassChip`: counter, colour filter menu (meanings when present), comment line, `pass.leave`. The empty case:
   `pass.empty` for 2 s and the empty-state toast with art, once per document open.

**Accept:**
1. Shift + H lights only the reader's marks, and Space walks them in reading order across both columns and pages.
2. The colour filter works, with meanings.
3. Esc leaves at the current stop. The lamp preference is never written (storage spy).
4. Skim and second pass never run together.
5. Sticky and margin notes stay fully visible.
6. Plan ≤ 4 ms per page; zero `PdfPage` draws.

**Tests:** `phase28PassPlan` (reading order on `paper28.ts`, filters); `phase28SecondPass` (keys, chip, exclusion,
lamp spy, empty case).

**Evidence:** `pass--{paper,sepia,dark}--en.png`, `pass-filter--paper--zh.png`, `pass-comment--paper--en.png`,
`pass-empty--paper--en.png`, `pass-map--paper--en.png` (the dimmed margin map), `pass--reduced.png`,
`pass--board-vs-app.png`.

---

## WP10 · Ink removal, recolour and the comment preview

**Wave 3** · branch `phase28/wp10-ink` · size S · plan W10 and the W1 extra

**Reads:** brief R30; plan W10, W1 *Extra*; *board › Ink removal & recolour*; kit `ink-lift*`, `ink-area-unfill`,
`recolour-out`; `motion/spec.md` ink rows; `assets/animated/anim-ink-lift.svg`; `AnnotationLayer.tsx`,
`styles/annotations.css` (the `data-fresh` rules: read them, don't edit them); `useAnnotationStore.tsx` ghosts (WP1); `TooltipHost` (WP2).

**Files:** `AnnotationLayer.tsx`, `src/components/viewer/ink.css` (new, imported by `AnnotationLayer.tsx`, brief
R30), `tests/phase28Ink.test.tsx`,
`tests/phase28CommentPreview.test.tsx`.

**Build:**
1. Render leaving ghosts with `data-leaving` (not hit-testable): the erase in reading direction (RTL and 90/270
   rotations use the matching axis), underline and strikethrough scale-out, the area's frame drawing back, the
   sticky marker's reversed pop. Cap 200 rects per page, then one group fade.
2. Recolour: the previous colour's overlay fades out over the new colour.
3. Comment preview: a rAF-coalesced hit test on `pointermove` reusing `hitAnnotation`; after 500 ms over a
   commented highlight, `TooltipHost.show` with the comment's first two lines and `tip.openNote` (Enter). Off while
   selecting and during second pass.

**Accept:**
1. Deleting mirrors creating; Undo inks back in.
2. Recolour cross-fades, never through grey.
3. *Small touches* off and reduced motion make both instant.
4. No canvas redraw.
5. The preview shows the comment and never appears while selecting or in second pass.

**Tests:** `phase28Ink` (ghost lifecycle, cap, directions, delights off); `phase28CommentPreview` (delay, coalescing,
suppression).

**Evidence:** `ink-lift--paper--en.png` (mid-erase), `recolour--sepia--en.png` (mid-fade), `ink--reduced.png`,
`comment-preview--{paper,dark}--en.png`, `comment-preview--paper--zh.png`.

---

## WP11 · Lookup history

**Wave 3** · branch `phase28/wp11-lookups` · size M · plan W6

**Reads:** brief R19–R21; plan W6; *board › Lookup history*; kit `.lookup*`, `.popover-times`;
`assets/artwork/spot-lookup-history.svg`; `core/storage/lookupHistory.ts` (WP1); `useTranslationStore.tsx`,
`TranslatePanel.tsx`, `SelectionPopover.tsx` (footer), `core/translation/coreLexicon.ts`,
`VocabularySettings.tsx`.

**Files:** `LookupHistory.tsx`, `lookups.css`, `src/components/ornaments/art/spot-lookup-history.svg` (exported with `tools/export-art.mjs`), `LookupTimesLine.tsx`, `lookupTimesLine.css`, `TranslatePanel.tsx`,
`useTranslationStore.tsx` (recording only), `VocabularySettings.tsx`, `core/commands/lookups.ts`,
`tests/phase28Lookups.test.tsx`.

**Build:**
1. Recording (R19), respecting *Keep lookup history*.
2. Translate › Lookup at rest: *Recent lookups* grouped by day, rows with term, offline gloss, where, count, and
   Save / Jump / Remove on hover or focus; the header ⋯ with Clear and Undo; the passage list below; the spot art
   before the first lookup.
3. Popover footer: `lookups.times` on the third lookup of an unsaved, unknown term, once per session per term, and
   Save takes the raised default style.
4. Settings › Vocabulary: *Keep lookup history* and *Clear*.

**Accept:**
1. Word lookups persist across reloads, grouped by day, with Save, Jump and Remove.
2. Passages longer than the limit stay in the session list only.
3. The third-lookup line shows once, and never for saved or known words.
4. Nothing is synced. Backups include lookups only with the box ticked.
5. Turning *Keep lookup history* off stops recording; Clear empties it with Undo.
6. Jump uses `span_for_quote` when a record has no rect.

**Tests:** `phase28Lookups`: recording rules and sources, grouping across midnight, the footer rule, settings, Jump.

**Evidence:** `lookups--{paper,sepia,dark}--en.png`, `lookups--paper--zh.png`, `lookups-empty--paper--en.png`,
`popover-times--paper--en.png`, `lookups--board-vs-app.png`.

---

## WP12 · Review stack

**Wave 3** · branch `phase28/wp12-review-stack` · size S · plan W11

**Reads:** plan W11; *board › Review stack*; kit `.review-stack`, `card-*`; `assets/glyphs/review-stack-anatomy.svg`;
`motion/spec.md` review rows; `ReviewDeck.tsx`, `ReviewDeck.css`, `reviewDeckState.ts`.

**Files:** `ReviewDeck.tsx`, `ReviewDeck.css`, `reviewDeckState.ts`, `tests/phase28ReviewStack.test.tsx`.

**Build:** the two stack sheets (only with ≥ 2 and ≥ 3 cards left, reserved in the minimum height), the **Again**
exit into the pile, the other grades' exit to the done side, the next card rising, Undo's reverse, the interval
labels' cross-fade, and both fallbacks.

**Accept:**
1. Again sinks into the pile; Hard, Good and Easy go to the done side; the next card rises; Undo returns the card.
2. The grade buttons never move, and revealing the answer never moves the card.
3. Reduced motion: opacity only, the stack still shown. *Small touches* off: no travel.
4. No 3D transforms.

**Tests:** `phase28ReviewStack`: `data-exit` per grade, stack sheet counts, Undo, fallbacks.

**Evidence:** `review-stack--{paper,sepia,dark}--en.png`, `review-again--paper--en.png` (mid-exit),
`review-stack--paper--zh.png`, `review--reduced.png`, `review--board-vs-app.png`.

---

## WP13 · Release and cross-check

**Wave 4** · on `phase28-craft` itself (`../lexipdf-phase28-craft`) · size M

**Reads:** everything above; brief §6; the evidence of WP0–WP12.

**Files:** `package.json` (version, `test:perf`), `src/i18n/*` (`whatsNew.*` values only),
`ShortcutsModal.tsx`, `design/STYLE_GUIDE.md`, the guard ratchets, `resolutions/28-phase28-resolution.md`,
`design/phase28/evidence/WP13/`.

**Build:**
1. Version `0.16.0`; What's New from `copy/strings.md`.
2. `ShortcutsModal`: Shift + H, M, **'** / **Shift + '**, Alt + Shift + arrows, three and four clicks
   (`shortcuts.*` keys).
3. Style guide v1.9: §10.12 rewritten from WP2's notes; §7.3 the four icons; §9.7 the slip; §10 the page finder,
   scrub card, lookup rows and review stack; §12 the motion rows; the changelog.
4. Ratchet the first-load guard down to the measured result rounded up to the next 256 B, with a comment.
5. Add Phase 28's perf files to `test:perf`. Run `node design/phase28/tools/export-art.mjs --check` and
   `python3 design/phase28/tools/contrast.py`; both exit 0.
6. The cross-check walk: every acceptance line of every work order and plan §8, in three themes and both
   languages, at 1440 and 1024 (760 for the fallbacks). List everything you find, even what you fixed, with the
   commit and the work order whose lane it entered.
7. Write the resolution in Chinese, in the same shape as Phase 24's.
8. Two WP7 checks that needed a visible desktop (owner's request, 2026-12-22; record both in `notes.md`):
   - **Firefox:** drag a selection, a Notes row (by its grip and by its empty space) and a margin note's grip into a
     plain textarea and a contenteditable. Firefox may not start a drag from the row's quote, which is a button: say
     what happens.
   - **The native drag picture:** drag in a visible window, in Chromium and in Firefox, and capture the picture the
     desktop shows under the pointer in Paper and Dark. The rule, the shadow and the rounded corners should survive.
9. Browser compatibility checks still open (owner's request, 2026-12-22; record each in `notes.md`):
   - **WP8 in Firefox:** the meanings editor in Settings, in the toolbar's colour menu and in the annotation card, with
     an input method; the legend and the named tooltips; Markdown and PDF export.
   - **WP8 on touch and at ≤ 760 px:** the editor inside the annotation sheet, the colour menu, the Notes filter.
   - **WP10 in Firefox and Safari (or WebKit):** delete, undo halfway, recolour twice quickly. `ink.css` relies on
     `@starting-style`, also for drawing new ink. Without it a mark must still end up
     right, only without the motion.
   - **WP10 on touch:** no comment preview.
   - **WP11 in Firefox and Safari (or WebKit):** record, reload, Clear then reload at once, Jump into another document.
   - **WP11 on touch and at ≤ 760 px:** row actions visible and 44 px, Jump closes the inspector sheet.
   - **WP12 in Firefox and Safari (or WebKit):** each grade, Undo at once and later. Without `@starting-style` the next card
     must still end up right, only without the rise.
   - **WP12 on touch:** grade by tap, no card left over.
   - **WP9 in Firefox and Safari (or WebKit):** the shade's openings and soft edges, the ring gliding, Space after
     starting from Notes, the palette and Reading aids, the colour menu, a rotated page.
   - **WP9 on touch:** start from Notes and from Reading aids, a tap on a mark leaves there, 44 px targets in the chip.

**Accept:** brief §6 in full.

**Evidence:** `notes.md` with the cross-check table, the final sizes, the three-run result and `test:perf` output;
`whats-new--{paper,dark}--en.png`, `whats-new--paper--zh.png`, `shortcuts--paper--en.png`,
`drag-native--{chromium,firefox}--{paper,dark}.png`.
