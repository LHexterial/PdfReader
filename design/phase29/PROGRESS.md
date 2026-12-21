> **Complete, 2026-12-20.** Every step below is done: the rulings are in `brief.md` §2, and the package is
> `brief.md`, `work-orders.md`, `delegation.md`, `ASSETS.md`, `manifest.json` and `motion/spec.md`. This page is kept
> as the record of the code survey; agents don't need it.

# Phases 28–29 delegation package · progress (paused 2026-12-19)

Work paused at the owner's request. Nothing is committed and no production code exists. This note lists what is
done, what is left, and the Phase 29 rulings that were surveyed but not yet written into a brief.

## Done

**Phase 28 (complete, ready for owner confirmation):**
- the implementation package: `design/phase28/brief.md` (rulings R1–R30), `work-orders.md` (WP0–WP13),
  `delegation.md` and `copy/strings.md` (113 keys);
- the kit: `ASSETS.md`, `manifest.json`, `motion/spec.md` (38 rows), `contrast.md`;
- tools: `tools/contrast.py` (69 of 69 pass) and `tools/export-art.mjs`;
- assets: four anatomy sheets (scrub card, page finder, drag quote, review stack) and two motion references
  (`anim-second-pass`, `anim-ink-lift`);
- corrections to the kit:
  - motion literals are now tokens;
  - mirrored slip rules for left edges;
  - two contrast fixes (`--quiet` → `--muted`);
  - type-lines on the scrub band, and Outline dot leaders in the page finder;
  - README file map corrected;
  - icons go to a new `src/components/icons/craft.tsx`.

**Phase 29 (started):**
- `copy/strings.md` is written. The Chinese UI calls the Library **书架**, so the shelf view is **书脊**, and "not on
  this device" is **不在本机**.
- The board's Chinese text is aligned with those terms.
- XML-invalid `--` sequences in SVG comments are fixed in both kits.

## Left to do

1. `design/phase29/brief.md`, using the rulings below and Phase 28's structure. Phase 29's baseline is whatever
   Phase 28's WP13 ratchets to. Budgets are deltas:
   - first-load JS +512 B;
   - entry CSS 0 B;
   - Library chunk +12 kB gzip;
   - links worker ≤ 10 kB gzip.
2. `design/phase29/work-orders.md`, WP0–WP10 as in plan §7 (waves below).
3. `design/phase29/delegation.md`, with integration branch `phase29-desk`, cut from `main` after Phase 28 merges.
4. Phase 29 kit:
   - `ASSETS.md`, `manifest.json` and `motion/spec.md`;
   - tokenize the motion literals in `motion/phase29.next.css` (`24ms`, `600ms`, `120ms`, `40ms`, `240ms`,
     `360ms`), because `tests/phase15MotionTokens.test.ts` rejects 2–999ms literals;
   - `tools/export-art.mjs`;
   - anatomy sheets: the layout dialog diagram, the calendar cell and day detail, and the peek desk row;
   - fix README §2: its WP numbers are off by one against the plan, it names `LexiIcons.tsx` (should be
     `icons/desk.tsx`), `ReferencePeek.css` (should be `layout/cite.css`) and `LibraryView.css` (should be
     `library/library.css`).
5. Update plan 29 §7. WP10 should say "style guide v2.0", without "§2.4 object colours", because roadmap R3 was
   withdrawn.
6. Update both plans' §7 tables to match the briefs.
7. Verify: both boards render, links resolve, the strings tables parse, `contrast.py` passes for both phases, and
   every SVG parses as XML.

## Phase 29 rulings from the code survey (at `cb0c72d`)

- **Shelf preference ◆.** `db.ts` (~line 389) keeps the library preference only when `view` is `list` or `grid`. An
  unknown view drops the whole preference, sort included, on older builds.
  - Add `shelf?: boolean` to `LibraryPreferences` (`types/library.ts`) instead of `view: 'shelf'`.
  - An old device that syncs drops only the shelf choice.
- **Desk layouts ◆** (roadmap R4). Store them like collections: a settings key, plus `data.deskLayouts` in the
  snapshot and backup (`types/backup.ts`, `backup.ts` ~303 and ~413). Merge per record by `updatedAt`, with
  tombstones for 90 days (`mergeCollections` in `syncMerge.ts:142` is the pattern). An older device drops the field,
  and the next 0.17 sync restores it, as Phase 28 R17 does.
- **Save-layout key ◆.**
  - The `altKey` branch of `getReaderShortcut` returns early when Ctrl or ⌘ is down, so the plan's
    **Ctrl/⌘ + Alt + S** never fires as written. Add it before that return.
  - With `metaKey`, match `code === 'KeyS'`.
  - With `ctrlKey`, require `key === 's'`, so AltGr + S (`ś` on Polish layouts) still types.
  - **Alt + ↑ / ↓** (reordering layouts) is handled by the Layouts float's own keydown, because globally it means
    next or previous margin note.
- **Links stage.** It runs inside `textIndexer.ts` after a document's text index, with the same gating
  (`OPEN_DOC_DELAY_MS`, `BG_IDLE_DELAY_MS`, `INPUT_QUIET_MS`, `isAnyPaneScrolling`).
  - Identity comes from `loadFirstPages` plus `detectCitation` (`core/pdf/citationMeta.ts`).
  - References need geometry, so re-read only the bibliography pages with `linesFromTextItems`
    (`core/pdf/referenceIndex.ts:255`).
  - Parsing and matching run in `linksWorker`.
  - Existing index records are backfilled at low priority (algorithm and version check).
  - With `indexFullText` off, links come only from documents the reader opens.
- **Open beside.** `splitWindow(direction, windowId)` (`useReaderStore.tsx:915`, action `split-window` in
  `readerState.ts:325`) only clones the current document. WP1 adds `openBeside(documentId, location?)` as a store
  seam, with focus recency for replacing the least recently focused pane at four (`MAX_WINDOWS = 4`).
- **Tab session.** It gains `windows?: { tree: LayoutNode; activeLeaf: number }` on Phase 28's `TabSessionV2`.
  `readTabSession` drops an invalid tree and restores tabs only. A leaf anchor uses `ViewportAnchor`'s `page`, `y`
  and optional `x`, restored with `resume` semantics.
- **Existing parts to reuse:**
  - `LibraryFloat` is in `library/ReadingLog.tsx` and `IndexTabs` in `layout/controls.tsx`.
  - `PaperOverview` is in `components/layout/`.
  - `LedgerRow` is in `viewer/LedgerRow.tsx`, styled by `layout/cite.css`.
  - The margin layout engine is `core/annotations/marginLayout.ts`; margin-map layout is `core/pdf/marginMarks.ts`.
  - `annotationColors` is in `core/pdf/annotationStyles.ts`.
  - `buildCards` is in `core/library/libraryModel.ts`.
  - `ReadingDayShare` is `{ seconds, pages }`.
- **Transitions.** `deskCommit` is at `App.tsx:558`. The group rule is in `styles/ambience.css:445`. New View
  Transition rules go in `library/library.css` (the lazy Library chunk). `LibraryView` is lazy from
  `WelcomeScreen.tsx`.
- **Icons.** A new `src/components/icons/desk.tsx` with `/*#__PURE__*/`, as Phase 23's `icons/library.tsx`.
- **Version.** `0.17.0`. Style guide v2.0 covers:
  - §9.7 (laid paper on the shelf, the spine label);
  - §10.15 (shelf, connections, layouts, calendar);
  - §12 (motion);
  - a §2.4 row: page flags are content colours shown as data.
- **Precondition.** Phase 28 has merged: Phase 29 uses its command registry and `TabSessionV2`.

**Planned waves:**
1. WP0 and WP1.
2. WP2, WP6, WP7 and WP8.
3. WP3 and WP9.
4. WP4 and WP5.
5. WP10.

WP1 reserves the `LibraryView` header slots, the view switch, the toolbar chip row, the card's count slot, the
Windows-menu entries, the `PaperOverview` line, the `LedgerRow` slot and the `DeskRefMarks` mount. That leaves
WP5, WP7 and WP8 with their own files.

## Owner decisions still open

- Roadmap R1, R2, R4, R5 and R6 (R3 was withdrawn).
- Phase 28 rulings ◆ R1, R6/R7, R10, R17 and R23, listed in `design/phase28/delegation.md`.
- The Phase 29 ◆ rulings above.
