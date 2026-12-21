# Phase 29 work orders

Read [`brief.md`](brief.md) first: its rulings (§2) and rules (§4) bind every order below, and Phase 28's brief §4
applies where this brief is silent. Each order names:
- **Reads:** the plan, kit and code to read before you start;
- **Files:** what you own (brief §3.1);
- **Build:** the steps, in order;
- **Accept:** the acceptance criteria, each checked in your evidence;
- **Tests** and **Evidence**.

The board is at <http://127.0.0.1:5299/design/phase29/mockups/index.html> (the `phase17-board` preview). Scenes:
*Shelf*, *Spine anatomy & states*, *On your desk*, *Connections*, *Desk layouts*, *Reading calendar*, *Library → reader*,
*Contrast*, *Icons & art*. The component CSS is `components/phase29.next.css`. Motion is specified in
`motion/spec.md`, with its CSS in `motion/phase29.next.css`.

---

## WP0 · Copy, icons, guards, fixture library and baseline

**Wave 1** · branch `phase29/wp0-copy-and-guards` · size M · no visible change

**Reads:** brief §4.3, §4.6–§4.8, §9; `copy/strings.md`; plan §9, Appendix A; Phase 28's WP0 and its guard and copy
tests (`tests/phase28Guards.test.ts`, `tests/phase28Copy.test.ts`).

**Files:**
- `src/i18n/en.ts`, `src/i18n/zh-CN.ts`;
- `src/components/icons/desk.tsx`;
- `tests/phase29Copy.test.ts`, `tests/phase29Guards.test.ts`;
- `tests/fixtures/library29.ts`;
- `design/phase29/tools/make-library.mjs`;
- `design/phase29/evidence/WP0/`.

**Build:**
1. On `phase29-desk`, **before changing anything**, run `npx tsc --noEmit`, `npx vitest run` and `npm run build`.
   Record the test count, entry JS, first-load JS (and its guard) and entry CSS (and its cap). This is Phase 29's
   baseline (brief §4.3).
2. Add every key in `copy/strings.md` to both locales. Don't touch `whatsNew.*`.
3. `phase29Copy`: parse the four-column tables of `copy/strings.md` at test time (skip the two-column *Reused, not
   new* table, and check instead that each key it lists already exists); assert both locales and equal key sets; no zh value ending
   in `。`; none of `streak`, `in a row`, `consecutive`, `missed`, `连续`, `断签`, `打卡` in any Phase 29 value.
4. `node design/phase29/tools/build-icons.mjs`, then copy `OnDesk`, `Cites` and `DeskLayout` into a new
   `src/components/icons/desk.tsx` with `/*#__PURE__*/` (brief R24). `ShelfView` is not copied: lucide
   `LibraryBig` ships.
5. `phase29Guards`:
   - no `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket` or `EventSource` under `src/core/links/`;
   - Phase 28's AI-import guard extended to `core/links`, `core/layouts`, `core/calendar`;
   - no colour literal (`#…`, `rgb(`, `hsl(`, `oklch(`, named colours) in `src/components/library/shelf.css` outside
     the block between the `/* stocks:begin */` and `/* stocks:end */` comments (the file needn't exist yet: the
     test passes when it's absent);
   - `android-port/` unchanged.
6. `tools/make-library.mjs` and `tests/fixtures/library29.ts` (brief §9): the 12 papers as text, lines with
   geometry for the bibliography pages, and an **expected-connections table** (`from`, `to`, `confidence`) that
   WP2–WP5 test against. Deterministic. Commit the fixture early and on its own.

**Accept:**
1. Every string is present in both locales with the exact text.
2. The three icons render at 12, 16 and 20 px and match *board › Icons & art*.
3. The guards pass, and fail on a scratch `fetch` in `core/links` and a hex in `shelf.css`.
4. `make-library.mjs` produces the same bytes twice, and its PDFs open in the app.
5. Nothing visible changes.

**Tests:** `phase29Copy`, `phase29Guards`.

**Evidence:** `notes.md` with the baseline table; `icons--paper--en.png`; a screenshot of two fixture papers'
bibliographies.

---

## WP1 · Contracts, storage, sync and shell seams

**Wave 1** · branch `phase29/wp1-contracts` · size L · visible: the Shelf option, header buttons and menu rows
(all stubs)

**Reads:** brief §2 (all), §3, §5.3; plan §3; `db.ts`, `syncMerge.ts` (`mergeCollections`), `backup.ts`,
`types/library.ts`, `types/backup.ts`, `libraryModel.ts`, `utils/shortcuts.ts`, `useReaderShortcuts.ts`,
`readerState.ts`, `useReaderStore.tsx`, Phase 28's `core/commands/`, `LibraryView.tsx`, `LibraryCard.tsx`,
`shellActions.tsx`, `TopBar.tsx` (menu definitions), `PaperOverview.tsx`, `LedgerRow.tsx`, `PdfViewer.tsx`.

**Files:** every file brief §3.1 gives to WP1, every stub it lists, `tests/phase29Contracts.test.ts`,
`tests/phase29Storage.test.ts`, `tests/phase29Seams.test.tsx`.

**Build:**
1. Commit `src/core/phase29Contracts.ts` (brief §3.2 plus plan §3.2) **first, in its own commit**. Copy the final
   signatures into your notes.
2. Raise the first-load guard by 512 B in its own commit, with a comment naming brief §4.3.
3. **Storage:**
   - IndexedDB v6 with `paperLinks` (R7). Add `paperLinks` to the document-removal transaction. The blob budget
     doesn't touch it. Write `paperLinksStorage.ts` with a 48 KB size check that trims `refs` to fit.
   - `deskLayoutsStorage.ts`: `sanitizeDeskLayout` (name 1–40, the tree through `validateLayoutNode`; live names
     unique case-insensitively when saving or renaming only (two devices' merged layouts may share a name; both
     are kept); **no 24 cap**, only the 96 corruption
     ceiling of R12d), `mergeDeskLayouts` (R12a–R12c: conflicts first, then full marks compacted at 90 days and
     compacted marks dropped at 400 days or beyond the newest 200), and the settings accessors.
   - `data.deskLayouts` in the sync snapshot, `mergeWorkspaceSnapshots` and backup export and import (R12).
   - `shelf?: boolean` in `LibraryPreferences` and the `db.ts` sanitizer (R1).
   - `colors` in `buildCards` (R3).
   - `TabSessionV2.windows` type and sanitizer (R15). Reading and writing it is WP6's job.
   - `core/layouts/serialize.ts` exports `validateLayoutNode` as a stub that accepts a single leaf only. WP6
     writes the full body.
4. **Store seams:**
   - `openBeside` with focus recency (R9);
   - `libraryConnectionFilter.ts` (`set`, `clear`, `subscribe`; memory only);
   - a `firstPaint` event per pane from `PdfViewer` (R17).
5. **Keys:** `save-layout` (R13), dispatched to the `save_layout` command. Every existing shortcut test passes
   **unedited**.
6. **Commands:** descriptors in `catalogue.ts` for:
   - `identify_paper`, `related_on_desk`, `open_beside`;
   - `list_layouts`, `open_layout`, `save_layout`;
   - `list_collections`, `assign_collection`;
   - `reading_activity`, `open_reading_calendar`, `show_shelf`, `show_connections`.
   Write stub modules for each. `core/links/match.ts` is a stub that returns an empty graph.
7. **Slots** (each stub renders nothing, or an empty reserved box where the brief says the space is reserved):
   - `LibraryView`: Shelf in the view switch (`library.viewShelf`, lucide `LibraryBig`, hidden below 760 px), a
     lazy `ShelfView` mount when `shelf` is on, header buttons *Reading log* (`CalendarDays`, opens
     `ReadingCalendar`) and *Layouts* (`DeskLayout`, opens `LayoutsFloat`), the filter-chip slot in the
     selection-bar row, and the filter applied from `libraryConnectionFilter`;
   - `LibraryCard`: the `ConnectedCount` slot in the counts line and the *Show connections* menu row;
   - the Windows menu (`shellActions.tsx`, `TopBar.tsx` menu definition): *Save layout…*, up to six layouts from
     `layoutsMenu.ts`, then *All layouts…* and *Manage layouts…*;
   - `PaperOverview`: the `ConnectionsLine` slot after the counts line;
   - `LedgerRow`: the `DeskRow` slot under the existing rows;
   - `PdfViewer`: `DeskRefMarks` as a sibling of each `PdfPage`.
8. Dev-only `window.__lexipdf.seedLibrary(n)` (brief §9).

**Accept:**
1. The contracts compile and match brief §3.2.
2. A v5 database with every store populated upgrades to v6 with all data intact. Removing a document removes its
   `paperLinks` record. Evicting its blob doesn't.
3. Desk layouts round-trip through sync and backup. A v0.16 sanitizer meeting the snapshot keeps everything else.
   A sync from a "v0.16" peer followed by a v0.17 sync restores the layouts. Deletion marks merge, compact at 90
   days and expire at 400 (R12b).
4. **Long-offline devices (R12a–R12d), each a test with a fixed `now`:**
   - device B offline 120 days, holding a layout deleted on A at day 1: after B syncs, the layout stays deleted;
   - the same at 500 days: the layout comes back on every device, and nothing else changes (documented, R12c);
   - B edited the layout on day 30 after A deleted it on day 1: B's edit wins and the layout returns (R12a);
   - a snapshot missing a layout B holds, with no mark: B keeps it (R12c);
   - 20 live layouts on A and 10 different ones revived from B: all 30 are kept, *Save layout* refuses, and
     removing 6 allows saving again (R12d);
   - a v0.16 push between A's deletion and B's sync: covered by A's next sync (R12e), and the test shows the order.
5. A stored `shelf: true` survives a v0.16 sanitizer's pass as List or Grid, with the sort kept.
6. `openBeside` splits, and at four panes replaces the least recently focused other pane.
7. **Ctrl/⌘ + Alt + S** reaches `save_layout` on macOS and Windows/Linux key events, and an AltGr event that types
   `ś` does not.
8. Every slot exists, and nothing moves: first-load JS within +512 B, entry CSS unchanged.

**Tests:**
- `phase29Contracts` (type-level);
- `phase29Storage`: the v5 → v6 upgrade, deletion, eviction, layouts sanitize and merge, the long-offline cases of
  accept 4, mixed-version sync, the
  backup round trip, the `shelf` preference, the `colors` tally, the tab session `windows` sanitizer;
- `phase29Seams`: `openBeside`, the key on three platforms' events, descriptors, the slots.

**Evidence:** `notes.md` with the frozen contracts; `library-header--paper--en.png` (the new buttons and the
switch); `windows-menu--dark--zh.png`; `palette-commands--paper--en.png`.

---

## WP2 · Identity and reference extraction

**Wave 2** · branch `phase29/wp2-extraction` · size M · plan W1 (part 1) · no visible change

**Reads:** brief R5–R8; plan W1 (*When it runs*, *Identity*, *References*); `textIndexer.ts`, `citationMeta.ts`
(`detectCitation`, `loadFirstPages`), `referenceIndex.ts` (`linesFromTextItems`, the numbered-reference line parser,
`INDEX_SLICE_MS`), `store/inferredOutline.ts` (heading patterns); `tests/fixtures/library29.ts`.

**Files:** `core/links/normalize.ts`, `identity.ts`, `references.ts`, `linksStage.ts`, `linksWorker.ts`;
`textIndexer.ts`; `tests/phase29Normalize.test.ts`, `tests/phase29References.test.ts`,
`tests/phase29LinksStage.test.ts`.

**Build:**
1. `normalize.ts` (pure): `title()`, `entry()`, `doi()`, `arxiv()`, as plan §3.2's comments define. Include NFKD,
   ligatures (`ﬁ`), soft and line-break hyphens, and full-width punctuation.
2. `identity.ts` (pure): the precedence of R5 step 1. DOI and arXiv ids also come from the first page's text and
   `/URI` link annotations. Titles under 4 content words or 24 characters aren't eligible.
3. `references.ts` (pure): find the bibliography, split numbered and author-year entries, extract DOI, arXiv, year
   and `norm`. Cap at 400 entries and 48 KB.
4. `linksWorker.ts`: the `extract` message (and `match`, calling `match.ts`, which is WP1's stub until WP3).
   `linksStage.ts`: called by the indexer (R5), re-reads only the bibliography pages, posts to the worker, stores
   the record, and does the backfill and algorithm rebuild (R6).

**Accept:**
1. On the fixture, every paper's identity and every reference entry matches `library29.ts`, in numbered,
   author-year, two-column and Chinese bibliographies.
2. Extraction ≤ 120 ms CPU per 30-page paper in the worker, and main-thread slices ≤ 8 ms.
3. The stage never runs while a pane scrolls, and waits for the indexer's delays.
4. Older index records are backfilled, and an algorithm change rebuilds.
5. With *Index full text* off, only opened documents get records.
6. No network call (the guard, plus a `fetch` spy in the stage test).

**Tests:** the three files above, with `LEXIPDF_PERF=1` timing for accept 2.

**Evidence:** `notes.md` with the extraction table for the 12 fixture papers and two real papers of your own (name
them); a performance trace summary of the stage on a 30-page paper.

---

## WP3 · Matching and the connections client

**Wave 3** · branch `phase29/wp3-matching` · size M · plan W1 (part 2) · no visible change

**Reads:** brief R8; plan W1 (*Matching*, *Client*), D2; WP2's records; `tests/fixtures/library29.ts`.

**Files:** `core/links/match.ts`, `linksClient.ts`, `useConnections.ts`, `core/commands/links.ts`,
`tests/phase29Match.test.ts`, `tests/phase29LinksClient.test.ts`.

**Build:**
1. `match.ts` (pure): the indexes and steps of plan W1 *Matching*: exact by DOI or arXiv; by title through
   three-token shingles verified on token boundaries; the ±1 year check; self-matches dropped; an entry with two
   candidates dropped; same-DOI files as one target (the most recently opened).
2. `linksClient.ts`: loaded lazily (brief §3.1). Keeps one graph, rebuilt in the worker 2 s after `paperLinks`
   changes. `useConnections(documentId)`.
3. `identify_paper` and `related_on_desk` (titles, confidence, page and top of each reference).

**Accept:**
1. On the fixture, the graph equals the expected table exactly: every DOI, arXiv and title link; no link from the
   ambiguous pair; the duplicate pointing at one target; nothing for the short title.
2. ≤ 60 ms for 500 documents × 60 references (`LEXIPDF_PERF=1`, generated records).
3. The client loads only when needed, and the graph updates after a document is indexed or removed.

**Tests:** `phase29Match` (the table, year check, ambiguity, duplicates, the perf case); `phase29LinksClient`
(laziness, debounce, updates).

**Evidence:** `notes.md` with the graph for the fixture library against the expected table, and the timing.

---

## WP4 · Peek row, bibliography marks and Open beside

**Wave 4** · branch `phase29/wp4-on-your-desk` · size M · plan W2

**Reads:** brief R9–R11; plan W2; *board › On your desk*; kit `.desk-row` and `.desk-ref-mark`;
`assets/glyphs/desk-row-anatomy.svg`; `LedgerRow.tsx`, `PeekCard.tsx`, `layout/cite.css`, `marginLayout.ts`,
`MarginNotesLayer.tsx` (gutter rules), `store/marginNotesView.ts`.

**Files:** `DeskRow.tsx`, the `.desk-row` block in `layout/cite.css`, `DeskRefMarks.tsx`, `deskRefMarks.css`,
`PeekCard.tsx` (keys only), `core/commands/openBeside.ts`, `tests/phase29DeskRow.test.tsx`,
`tests/phase29DeskRefMarks.test.tsx`.

**Build:**
1. `DeskRow`: every state in plan W2 (matched, matched by title, finished, not on this device). Two text buttons.
   **Open** goes to `lastAnchor`. **Open beside** calls `openBeside` (tooltip `links.openBesideReplaces` at four
   panes).
2. `PeekCard`: **Shift + Enter** and **Alt + Enter** while the peek has focus and a desk row is present (R10).
3. `DeskRefMarks`: the 12 px glyph in a 32 × 32 hit box at each matched entry's top, in the outer gutter, laid out
   with `layoutMarginNotes` so it never overlaps notes or ticks; hidden below 24 px of gutter and with margin notes
   `Off`; Phase 28's `TooltipHost` for the tooltip (`links.markDetail`, keys **Enter** / **Alt + Enter**). A click
   opens the peek with the desk row.
4. `open_beside` with an optional location through Phase 28's `resolve_location`.

**Accept:** plan §8.2 and §8.3, with R9 and R10. CLS 0 when the row appears. The marks follow the page's rotation.

**Tests:** `phase29DeskRow` (states, keys, Open and Open beside, four-pane replace hint); `phase29DeskRefMarks`
(only matched entries, layout with notes and ticks, gutter threshold, notes `Off`).

**Evidence:** `desk-row--{paper,sepia,dark}--en.png`, `desk-row-title--paper--zh.png`,
`desk-row-not-here--paper--en.png`, `desk-marks--paper--en.png` (with margin notes beside them),
`open-beside--paper--en.png`, `desk-row--board-vs-app.png`.

---

## WP5 · Details line, Connections float, Library count and filter

**Wave 4** · branch `phase29/wp5-connections` · size M · plan W3

**Reads:** plan W3; *board › Connections*; kit `.connections-line`, `.connected-count`, `.thread`, `.conn-row`;
`assets/animated/anim-thread.svg`; `motion/spec.md` thread rows; `PaperOverview.tsx`, `ReadingLog.tsx`
(`LibraryFloat`), `controls.tsx` (`IndexTabs`), `LibraryCard.tsx`.

**Files:** `ConnectionsLine.tsx`, `ConnectionsFloat.tsx`, `connections.css`, `ConnectedCount.tsx`,
`ConnectedFilterChip.tsx`, `src/components/ornaments/art/spot-connections.svg` (exported with
`tools/export-art.mjs`), the *Show connections* command module, `tests/phase29Connections.test.tsx`.

**Build:**
1. `ConnectionsLine`: `links.aboutLead` and the two counts as buttons, zero counts left out, and the whole line
   omitted when both are zero.
2. `ConnectionsFloat` (400 px `LibraryFloat`):
   - the thread drawing from data, following `anim-thread.svg`: at most 6 per side then `links.more`; solid edges
     for `exact` and dashed for `title`; the current paper's clay top edge;
   - two `IndexTabs` lists with **Open**, **Open beside** and, on `cites` rows, the `links.refAt` link that peeks
     the entry;
   - the empty spot art with `links.none` or `links.noneCites`;
   - *Show in Library* applies the filter.
3. `ConnectedCount` (`ArrowLeftRight`, tabular `--quiet`, tooltip `links.countTip`) and `ConnectedFilterChip`
   (`links.filterChip`, `links.clearFilter`).

**Accept:** plan §8.4. The thread drawing caps at 6 per side and draws as `motion/spec.md` says. The filter works in
List, Grid and Shelf. CLS 0 for the line, chip and count.

**Tests:** `phase29Connections`: line rules, float lists and caps, actions, the filter in three views, the empty
states.

**Evidence:** `about-line--paper--en.png`, `connections-float--{paper,sepia,dark}--en.png`,
`connections-float--paper--zh.png`, `connections-empty--paper--en.png`, `library-count--paper--en.png`,
`filter-chip--dark--en.png`, `thread--reduced.png`, `connections--board-vs-app.png`.

---

## WP6 · Desk layouts and reload restore

**Wave 2** · branch `phase29/wp6-layouts` · size L · plan W4

**Reads:** brief R12–R17; plan W4; *board › Desk layouts*; kit `.layout-*`; `assets/glyphs/layout-diagram-anatomy.svg`;
`assets/artwork/spot-layouts.svg`; `store/windowTree.ts` (`WindowLeaf`, `MAX_WINDOWS`), `readerState.ts`,
`useReaderStore.tsx` (`readTabSession` and the session writer), `deskLayoutsStorage.ts` (WP1),
`LibraryCardDrop.tsx` (the reattach drop).

**Files:** `core/layouts/serialize.ts` (the full body), `core/layouts/deskLayouts.ts`, `DeskLayoutDialog.tsx`,
`LayoutsFloat.tsx`, `LayoutDiagram.tsx`, `layouts.css`, `layoutsMenu.ts`, the session code in
`useReaderStore.tsx`, `core/commands/layouts.ts`, `src/components/ornaments/art/spot-layouts.svg`,
`tests/phase29Serialize.test.ts`, `tests/phase29Layouts.test.tsx`, `tests/phase29ReloadRestore.test.tsx`.

**Build:**
1. `serialize.ts`: window tree ⇄ `LayoutNode` (R16), `validateLayoutNode` (≤ 4 leaves, ratios clamped, unknown
   fields dropped).
2. `deskLayouts.ts`: create, rename, update, duplicate (`layouts.copyName`), reorder, remove with Undo, and open
   (plan W4 *Opening*, R17). A missing document opens as a not-on-this-device pane with the reattach drop.
3. `DeskLayoutDialog` (390 px): the name with the default `layouts.defaultName`, `LayoutDiagram` at 200 × 120 (true
   ratios, the active pane's clay top edge), *Remember reading positions*, Save. Or **Update** and *Save as new*
   when the arrangement came from a layout. Duplicate names, long names and the 24-layout limit are refused with
   their hints.
4. `LayoutsFloat` from the Library header: every layout with its diagram at 120 × 72, documents, `layouts.updatedAt`;
   rename, reorder (drag and **Alt + ↑ / ↓**, R14), duplicate, remove; the empty spot art.
5. `layoutsMenu.ts`: up to six layouts in the Windows menu, and *Open layout: …* palette rows.
6. Reload restore: write `windows` with every session save, and restore it in `readTabSession`'s caller, with the
   R17 order and no `split-open` art.

**Accept:** plan §8.5. Positions land within 8 px of the reading line. Zero extra `PdfPage` renders on open and on
reload (counters). Undo restores the previous tree and positions.

**Tests:** `phase29Serialize` (every split shape round-trips, invalid input, > 4 leaves); `phase29Layouts` (dialog,
float, menu, Undo, missing documents, limits); `phase29ReloadRestore` (splits, ratios, positions, placeholders,
the order).

**Evidence:**
- `layout-dialog--{paper,sepia,dark}--en.png`, `layout-dialog-update--paper--zh.png`;
- `layouts-float--paper--en.png`, `layouts-empty--paper--en.png`;
- `layout-missing-pane--paper--en.png`;
- `windows-menu--paper--en.png`;
- a before-and-after pair for a reload with three panes;
- `layouts--board-vs-app.png`.

---

## WP7 · The shelf

**Wave 2** · branch `phase29/wp7-shelf` · size L · plan W5

**Reads:** brief R1–R4, §4.6; plan W5 (all of it); *board › Shelf* and *board › Spine anatomy & states*; kit
`.shelf*`, `.shelf-mark`, `.spine*`, `tokens/phase29.next.css`, `tokens/contrast.md`;
`assets/glyphs/spine-anatomy.svg`; `motion/spec.md` shelf rows; `LibraryView.tsx`, `LibraryCard.tsx` (menu,
selection, drops), `CollectionTabs.tsx` (`--tab-drop-rule`), `LibraryCardDrop.tsx`, `ornaments/motifs.css`
(`--motif-laid-paper`), `ornaments/art/library-shelf.svg`, `spine-label.svg`, `ornamentMemory.ts`.

**Files:** `ShelfView.tsx`, `Spine.tsx`, `shelf.css` (stock block between `/* stocks:begin */` and
`/* stocks:end */`), `core/library/spine.ts`, `shelfMarks.ts`, `core/commands/library.ts`,
`tests/phase29Spine.test.ts`, `tests/phase29ShelfMarks.test.ts`, `tests/phase29Shelf.test.tsx`.

**Build:**
1. `spine.ts`: `stockOf`, `spineWidth`, `spineHeight` and `flagSteps` (R4, plan W5).
2. `shelfMarks.ts`: plan W5 *shelf marks* for every sort, with pinned rows and CJK initials.
3. `ShelfView`: rows of 200 px, `content-visibility: auto`, marks in their reserved 32 px, the `grid` keyboard model,
   selection, drag to a collection tab, reattach drops on ghost spines, the context menu and **Shift + F10**, and
   the first-visit settle (once, `shelf-view` in ornament memory, ≥ 3 books). Below 760 px, show List (R1).
   Copy all of the kit's W5 motion into `shelf.css` with its fallbacks: the settle (H2), and the pull and landing
   rules (V1, V5) that WP9 will trigger.
4. `Spine`: every part of the anatomy, every state (hover, focus, selected, pinned, finished, ghost, flags), and the
   tooltip through `TooltipHost`.
5. `list_collections` and `assign_collection`.

**Accept:**
- plan §8.6 and §8.7;
- 500 books (`seedLibrary(500)`): first render ≤ 40 ms, 60 fps scroll (trace), hover ≤ 1 ms;
- vertical titles: Chinese upright, Latin sideways;
- `contrast.py` passes;
- high contrast shows ivory spines without laid paper;
- forced colours draw `CanvasText` outlines.

**Tests:** `phase29Spine` (`stockOf` stable and spread within ±5% over 1,000 UUIDs, widths, heights, flag steps);
`phase29ShelfMarks` (every sort, pinned, CJK); `phase29Shelf` (grid keys, selection, drag, ghost drop, settle once,
the 760 px fallback).

**Evidence:**
- `shelf--{paper,sepia,dark}--en.png`, `shelf--paper--zh.png`;
- `spine-states--paper--en.png`;
- `shelf-ghost--dark--en.png`;
- `shelf-hc.png`, `shelf-forced.png`;
- `shelf-760--paper--en.png`;
- `shelf-trace.png`;
- `shelf--reduced.png`;
- `shelf--board-vs-app.png`.

---

## WP8 · Reading calendar

**Wave 2** · branch `phase29/wp8-calendar` · size M · plan W6

**Reads:** brief R18–R20, §4.1 rule 4; plan W6; *board › Reading calendar*; kit `.calendar`, `.cal-*`,
`tokens/phase29.next.css` (`--calendar-ink`); `assets/glyphs/calendar-anatomy.svg`; `assets/artwork/spot-almanac.svg`;
`types/reading.ts`, `ReadingLog.tsx`, `controls.tsx` (the Oxford rule in Settings).

**Files:** `core/calendar/month.ts`, `ReadingCalendar.tsx`, `calendar.css`, `ReadingLog.tsx` (footer link),
`core/commands/activity.ts`, `src/components/ornaments/art/spot-almanac.svg`, `tests/phase29Month.test.ts`,
`tests/phase29Calendar.test.tsx`.

**Build:**
1. `month.ts`: `buildCalendarMonth` and `weekStartFor` (R18, R19), steps at 15, 45 and 90 minutes.
2. `ReadingCalendar` (360 px `LibraryFloat`, a sheet below 640 px): header, weekday initials, 40 × 40 cells, dots,
   today's ring, the selected sheet, future days at 40%, the month line, the reserved 132 px day detail, the empty
   state, the `grid` keyboard model, and the month slide.
3. *All reading* in the per-document Reading log, opening at that document's last day.
4. `reading_activity(from, to)`.

**Accept:** plan §8.8. ≤ 5 ms per month over 5,000 sessions. The grid never moves when a day is selected. No
streak, consecutive-day count or year view anywhere.

**Tests:** `phase29Month` (week starts for en and zh-CN, DST, midnight crossings via `byDay`, empty months, the
perf case); `phase29Calendar` (keys, names, detail, opening a document, the empty state, reduced motion).

**Evidence:** `calendar--{paper,sepia,dark}--en.png`, `calendar--paper--zh.png` (Monday start),
`calendar-day--paper--en.png`, `calendar-empty--paper--en.png`, `calendar--reduced.png`,
`calendar--board-vs-app.png`.

---

## WP9 · Transitions

**Wave 3** · branch `phase29/wp9-transitions` · size S · plan W7

**Reads:** brief R21, R22; plan W7; *board › Library → reader*; `motion/spec.md` transition rows;
`motion/phase29.next.css` (W7 block); `App.tsx` (`deskCommit`, ~line 558), `styles/ambience.css` (the existing
group rule), WP7's `Spine`.

**Files:** `App.tsx` (`deskCommit` only), the View Transition rules in `library/library.css`,
`tests/phase29Transitions.test.tsx`. `Spine.tsx` only to set `data-pulling` and `data-landing` (WP7's file; WP9
starts after WP7 has merged, and WP7 has already copied the CSS).

**Build:** spine source with the pull pre-step and early cross-fade; the title pair in List and Grid; the reverse on
close when the card or spine is visible after layout (otherwise a fade), with the 4 px landing; the 200 ms
skip rules; aborting on input; no transition without support or under reduced motion (`canRunViewTransition`, as today). With *Small touches* off the morph stays, as the existing hero transition does, but the pull pre-step and the landing are skipped (`motion/spec.md` V1, V5).

**Accept:** plan §8.9. Zero extra `PdfPage` renders. Names are set and cleared at commit time only (R22).

**Tests:** `phase29Transitions`: names set and cleared, source selection by view, every skip rule, the reverse
decision, fallbacks.

**Evidence:** frames at 0%, 40% and 100% for spine → page, card → page and page → spine (Chromium); a Slow ×4
recording summary; `transition--reduced.png` (immediate).

---

## WP10 · Release and cross-check

**Wave 5** · on `phase29-desk` itself · size M

**Files:** `package.json` (version, `test:perf`), `src/i18n/*` (`whatsNew.*` values only), `ShortcutsModal.tsx`,
`design/STYLE_GUIDE.md`, the guard ratchets, `resolutions/29-phase29-resolution.md`,
`design/phase29/evidence/WP10/`.

**Build:**
1. Version `0.17.0`; What's New from `copy/strings.md`.
2. `ShortcutsModal`: **Ctrl/⌘ + Alt + S** and the peek keys (`shortcuts.*`).
3. Style guide v2.0 (R26) and its changelog.
4. Ratchet the first-load guard down to the measured result rounded up to 256 B. Add Phase 29's perf files to
   `test:perf`.
5. Run `tools/contrast.py` and `tools/export-art.mjs --check`.
6. The cross-check walk: every acceptance line of every work order and plan §8, in three themes and both languages,
   with the fixture library and `seedLibrary(500)`. List everything you find, even what you fixed, with the commit
   and the work order whose lane it entered.
7. Write the resolution in Chinese, in the same shape as Phase 28's.

**Accept:** brief §6 in full.

**Evidence:** `notes.md` with the cross-check table, final sizes, the three-run result and `test:perf` output;
`whats-new--{paper,dark}--en.png`, `whats-new--paper--zh.png`, `shortcuts--paper--en.png`.
