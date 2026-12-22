# Phase 29 implementation brief: research desk (v0.17.0)

**Status:** ready for delegation once Phase 28 has merged to `main`. The owner confirmed every roadmap decision and
every ruling marked ◆ on 2026-12-20 (R12 with the long-offline rules R12a–R12e), so this brief is final. Nothing is built. The code survey behind §2 was
made at `cb0c72d` and rechecked at `ee36110` (`eeebc03`, where `phase28-craft` starts, changes nothing under `src/`). WP0 re-measures every number on the integration branch.
**Target release:** v0.17.0 (plan D13).
**Author role:** design and technical lead. Agents implement the work, and the lead then reviews the result against
this brief.
**Companion files:**
- [`work-orders.md`](work-orders.md): one self-contained work order (WP) per agent.
- [`delegation.md`](delegation.md): the rulings to confirm, the hand-out order, the branches, the merge rules and
  the prompt for each agent.
- [`copy/strings.md`](copy/strings.md): every new en / zh-CN string, already written. Agents don't write copy.
- [`README.md`](README.md): the visual kit and where each file goes. [`ASSETS.md`](ASSETS.md) is the asset
  catalogue, [`motion/spec.md`](motion/spec.md) the animation specifications, [`manifest.json`](manifest.json) the
  machine-readable list, and [`tokens/contrast.md`](tokens/contrast.md) the contrast report.
- [`plans/29-phase29-research-desk.md`](../../plans/29-phase29-research-desk.md): the feature plan. This brief
  turns it into work orders.
- [`design/phase28/brief.md`](../phase28/brief.md): Phase 29 builds on its command registry (R11), its tab
  session (R22) and its rules. Where this brief is silent, Phase 28's §4 applies.

> **Agents: read in this order.**
> 1. This brief, all of it. §2 settles where the plan and the code disagree. §4 has the rules every work order must
>    follow.
> 2. Your work order in [`work-orders.md`](work-orders.md), plus the work orders you depend on.
> 3. The plan sections your work order cites. Read the plan for **what** a feature does. Where the plan and this
>    brief disagree, **this brief wins** (§2).
> 4. The kit: the board scene, the component CSS block and the motion rows your work order names.
> 5. The [style guide](../STYLE_GUIDE.md) v1.9 (after Phase 28): §0, §2.4 (content colours), §4.5 (stable layout),
>    §6.3 (stacking), §7 (icons), §9 (illustration, especially §9.7 motifs), §10.15 (Library), §12 (motion),
>    §13 (copy), §14 (accessibility) and §17 (definition of done).
>
> When this brief and the code disagree, the code wins for **token values and existing APIs**, and this brief wins
> for **placement, behaviour and copy**. Report every disagreement in your evidence notes (§7). Don't guess.

---

## 1. Purpose and scope

Phase 29 turns a set of PDFs into a desk: papers that know each other, window arrangements you can return to, a
Library that looks like a shelf, and a quiet record of when you read. It adds no AI and no network lookups. Every
new action is a plain command that Phase 25 can later expose as a tool.

| Feature | In one sentence | Plan |
| --- | --- | --- |
| **Paper identity and references** | The background indexer learns each paper's identity and reference list, on the device | W1 |
| **References that know your Library** | A reference you already have shows *On your desk*, with **Open** and **Open beside** | W2 |
| **Relationships** | Document details, a Connections float and Library cards show who cites whom on your desk | W3 |
| **Desk layouts** | Save the window arrangement, open it again in one step, and get it back after a reload | W4 |
| **The shelf** | A third Library view draws your documents as spines on shelves | W5 |
| **Reading calendar** | One month of reading, as facts, from the Library header | W6 |
| **Transitions** | A spine or card becomes the page, and the page goes back to its place | W7 |
| Release | Version 0.17.0, What's New, style guide v2.0 | WP10 |

**Owner decisions that bind this phase** (don't reopen them):
- No sound, ambience or speech features. Android is on hold, so nothing touches `android-port/`. No sample document.
- **No streaks, consecutive-day counts, "missed" marks, year views or badges** (plan D11, §11). The calendar states
  facts.
- No PDF content editing.
- No local AI and no AI calls. **No network lookups for references** (no Crossref, Semantic Scholar or OpenAlex).
  Phase 24's click-only reference links stay as they are.
- The shelf follows the Library's own art (plan D8, third pass): card paper and inks, three warm paper stocks,
  laid paper as the view's one motif, page flags in the reader's own highlight colours. **No collection colours and
  no new hues.** Roadmap R3 was withdrawn, so the style guide needs no exception.
- Connections are derived on the device and never synced (roadmap R5). Desk layouts sync (roadmap R4).

**Non-goals** (plan §11): network reference lookups; a whole-Library graph view; duplicate detection beyond
same-DOI files; syncing connections or the calendar; year-in-review, totals beyond a month, badges; touch-first
shelf interaction.

## 2. Rulings: where the plan and the code disagree

These come from a survey of the code at `cb0c72d` and a recheck at `ee36110`. The owner confirmed the ◆ ones on
2026-12-20, so they are final. **An agent who follows the plan where a ruling says otherwise has made a deviation.**

### 2.1 The shelf (W5)

- **R1 ◆ The shelf is a switch, not a third value of `view`.** `db.ts` keeps the stored library preference only
  when `view` is `'list'` or `'grid'`. Older builds that meet `view: 'shelf'` drop the **whole** library
  preference, sort included, and the plan's "older versions fall back to list" is wrong. So:
  - `LibraryPreferences` becomes `{ sort; view: 'list' | 'grid'; shelf?: boolean }`;
  - the view switch shows List · Grid · Shelf. Choosing Shelf sets `shelf: true` and leaves `view` alone, and
    choosing List or Grid sets `shelf: false`;
  - an older build that syncs drops only `shelf`, and the reader sees their List or Grid again.
- **R2 Stocks and calendar ink are not global tokens.** `tokens/phase29.next.css` is generated by
  `tools/contrast.py`. Its `--stock-*` block goes at the top of `shelf.css`, and its `--calendar-ink` block at the
  top of `calendar.css`. Both files are lazy, and **`src/styles/tokens.css` doesn't change**. High contrast sets
  every stock to ivory.
- **R3 Flag data comes from the card model.** `buildCards` (`core/library/libraryModel.ts`) gains
  `colors: Partial<Record<AnnotationColor, number>>`, tallied in the loop that already counts `notes`. WP1 adds it.
  Flag colours come only from `annotationColors` (`core/pdf/annotationStyles.ts`).
- **R4 A book's paper is a pure function.** `stockOf(id)` is FNV-1a (32-bit) of the document id mod 4, giving
  `ivory`, `cream`, `buff` or `stone`. It lives in `core/library/spine.ts`, beside `spineWidth(pages)`,
  `spineHeight(pages)` and `flagSteps(colors)` (plan W5). `shelfMarks(cards, sort, rowStarts, locale)` is in
  `core/library/shelfMarks.ts`.

### 2.2 Connections (W1–W3)

- **R5 Links are one more stage of the background indexer.** The stage runs in `textIndexer.ts` right after a
  document's text index is saved, with the indexer's gating (`OPEN_DOC_DELAY_MS`, `BG_IDLE_DELAY_MS`,
  `INPUT_QUIET_MS`, never while `isAnyPaneScrolling()`). It:
  1. takes the identity from a stored `CitationRecord`, else `detectCitation` (`core/pdf/citationMeta.ts`) over
     `loadFirstPages`, else the file name (never used for matching);
  2. finds the bibliography's page range from the text the indexer already has;
  3. **re-reads only those pages** with `getTextContent` and `linesFromTextItems`
     (`core/pdf/referenceIndex.ts`), because reference entries need line geometry that the text index doesn't
     keep;
  4. posts the lines to `linksWorker`, which parses entries (`references.ts`) and returns the record.
- **R6 Backfill and the indexing switch.** Documents already indexed before v0.17 have no `paperLinks` record.
  After the indexer's queue is empty, the stage visits them at the same priority, newest first. A record whose
  `algorithm` differs from `LINKS_ALGORITHM` is rebuilt the same way. With *Index full text* off, a document gets
  links only when the reader opens it, through the same stage.
- **R7 Storage.** IndexedDB moves from version 5 to **6**: `if (oldVersion < 6)` creates `paperLinks` (keyPath
  `documentId`). Removing a document deletes its record **in the same transaction** that deletes its `textIndex`.
  Evicting only the cached PDF (the blob budget) keeps the record: the paper is still in the Library.
- **R8 Nothing leaves the device.** No `fetch`, `XMLHttpRequest`, `sendBeacon` or `WebSocket` under
  `src/core/links/` (guard test, WP0). Phase 24's reference links stay click-only.
- **R9 Open beside is a store seam.** `splitWindow(direction, windowId)` (`useReaderStore.tsx`) only clones the
  current document. WP1 adds `openBeside(documentId, location?)`. It splits the active pane vertically and opens the
  document in the new pane at its `lastAnchor`, or at `location` resolved with Phase 28's `resolve_location`. With
  `MAX_WINDOWS` (4) panes open, it replaces the **least recently focused** other pane. The store keeps focus recency
  for that, and the tooltip names the pane (`links.openBesideReplaces`).
- **R10 Peek keys are the peek's own.** **Shift + Enter** (Open) and **Alt + Enter** (Open beside) are handled by
  `PeekCard.tsx` while the peek has focus. They are not added to `getReaderShortcut`.
- **R11 Where the styles go.** The peek row's `.desk-row` block goes into `src/components/layout/cite.css`, the
  stylesheet `LedgerRow.tsx` already imports. The bibliography marks get their own `viewer/deskRefMarks.css`. The
  marks use `layoutMarginNotes` (`core/annotations/marginLayout.ts`) so they never overlap notes or ticks.

### 2.3 Desk layouts (W4)

- **R12 ◆ Layouts sync like collections, with longer-lived deletion marks** (confirmed 2026-12-20). They live in
  the settings key `deskLayouts`, travel as the snapshot and backup field `data.deskLayouts`, and merge **per
  record**. `mergeDeskLayouts` follows `mergeCollections` (`core/library/mergeLibrary.ts`), and adds the deletion
  mark rules in R12a–R12e. A v0.16 device drops the field when it syncs, and the next v0.17 sync restores it, as
  Phase 28's colour meanings do (Phase 28 R17).

#### R12a–R12e: deletion marks and devices that stay offline

Sync has no server that knows every device. Each device merges its own copy with one shared snapshot. A deletion
travels only as a **mark** (`removedAt`), and once the mark has been forgotten, a device that still holds the
layout can't tell "deleted elsewhere" from "never seen elsewhere". Today the app forgets marks after 90 days for
collections and 30 days for annotations, vocabulary and bookmarks. So a device that was offline longer than that
can bring a deleted item back. Phase 29 accepts that this direction of failure exists, because the other
direction loses data, and makes it much rarer for layouts:

- **R12a Merge order.** Resolve every conflict first, then expire marks, as `mergeCollections` does ("expire only
  after resolving conflicts, so an older live copy cannot revive a deletion"). Per id, the record with the later
  `max(updatedAt, removedAt ?? −1)` wins, with `mergeCollections`' tie rule. An **edit made after a deletion wins**:
  a layout edited on an offline device after it was deleted elsewhere comes back, on purpose.
- **R12b Two-stage marks.** For 90 days a mark is the whole record with `removedAt` (so **Undo** can restore it). After 90 days
  the merge **compacts** it to `{ id, removedAt }`: no name, no tree, no document ids. A compacted mark is kept until **400 days** after `removedAt`, and at most **200** are kept
  (oldest dropped first, about 12 KB at most). A device offline for up to 400 days therefore cannot revive a
  deleted layout. Compacted marks take part in R12a like full ones.
- **R12c Absence never means deletion.** A layout missing from the shared snapshot is never removed locally because
  it's missing: a restored backup, a new gist or WebDAV folder, or a v0.16 device's push all look the same. Only a
  mark deletes. Beyond 400 days offline, a layout deleted elsewhere may come back. It is never the other way round:
  **no live layout is ever lost by syncing.**
- **R12d The 24-layout limit and unique names are save-time rules.** Two devices may each save a layout named
  *Thesis*; after merging, both are kept under that name. Renaming still never accepts a name another live layout
  has. Only *Save layout* and *Duplicate* refuse at 24 live layouts (`layouts.full`). The sanitizer and the merge **never drop a live layout because of the limit** (unlike
  `sanitizeCollections`, which keeps the first 32). Above 24, the Layouts float lists every layout, and saving stays
  refused until the reader removes some. The sanitizer's only ceiling is a corruption guard of 96 live layouts,
  keeping the most recently updated.
- **R12e Clocks and mixed versions.** Times are the devices' own clocks, as elsewhere in sync; a device whose clock
  runs far behind stamps its edits too early, so they can lose to older edits made elsewhere. The brief doesn't
  change that. While v0.16 devices still sync,
  their pushes drop `data.deskLayouts`, marks included. The next v0.17 device to sync restores what it holds, so a
  deletion is safe once the deleting device has synced again after the v0.16 push. WP1 tests this order and notes
  it for the release notes.

- **R13 ◆ The save key.** `getReaderShortcut`'s `altKey` branch returns as soon as Ctrl or ⌘ is down, so the plan's
  **Ctrl/⌘ + Alt + S** never fires as written. WP1 adds `save-layout` **before** that return:
  - with `metaKey` (macOS), match `code === 'KeyS'`, because ⌥ changes `key`;
  - with `ctrlKey`, require `key === 's'`, so AltGr + S still types on layouts where it makes a letter (`ś` in
    Polish);
  - never in an editable element, as for every reader key.
- **R14 Reordering keys are local.** **Alt + ↑ / ↓** reorder layouts only inside the Layouts float, handled by its
  own `keydown` with `stopPropagation`. Elsewhere they keep meaning next and previous margin note.
- **R15 Reload restore rides in the tab session.** Phase 28's `TabSessionV2` gains
  `windows?: { tree: LayoutNode; activeLeaf: number }`. `readTabSession` validates the tree with
  `validateLayoutNode`. If it's invalid, the tabs are restored as today and the tree is ignored.
- **R16 A pane's position is a viewport anchor.** A `LayoutNode` leaf stores the `ViewportAnchor` fields `page`,
  `y` and optional `x`, restored with `resume` semantics, so the reading line lands where it was (within 8 px,
  plan §8.5).
- **R17 Restore order.** The active pane hydrates first. The others start after its first page paints
  (`firstPaint` event from `PdfViewer`). No pane renders pages a normal open wouldn't.

### 2.4 Calendar (W6)

- **R18 The month model reads `byDay`.** `ReadingSession.byDay` is
  `Record<string, ReadingDayShare>`, where `ReadingDayShare` is `{ seconds, pages }`. A session that crosses
  midnight already splits there, so `month.ts` never re-splits. Documents per day come from sessions whose `byDay`
  has that date.
- **R19 Week start.** `new Intl.Locale(locale).getWeekInfo?.().firstDay ?? new Intl.Locale(locale).weekInfo?.firstDay`,
  mapped from ISO (1 = Monday … 7 = Sunday) to `0 | 1 | 6`. The fallback is Monday for `zh-CN` and Sunday for `en`.
- **R20 Time is formatted with existing strings.** Use `library.durationHours`, `library.durationMinutes` and
  `library.durationUnderMinute`, as the Library does.

### 2.5 Transitions (W7)

- **R21 The rules live in the Library chunk.** The new View Transition rules go into
  `src/components/library/library.css`. **Entry CSS doesn't grow.** For reader → Library, `deskCommit` awaits the
  Library chunk's import before taking the snapshot. If the import takes over 200 ms, there's no transition and
  the switch is immediate.
- **R22 Names are assigned at commit time, never in markup.** Two elements can't share a `view-transition-name`. So
  `deskCommit` sets `lexipdf-doc-hero` and `lexipdf-doc-title` on exactly one source and one target, as it already
  does for the hero, and clears them when the transition ends. The spine source also sets
  `html[data-hero-source="spine"]` for the early cross-fade. Neither `LibraryCard.tsx` nor `TopBar.tsx` is edited
  for this.

### 2.6 Kit and release

- **R23 The kit README's file map was wrong.** It used work-package numbers one lower than the plan's from W2 on,
  and named files that don't exist (`LexiIcons.tsx`, `ReferencePeek.css`, `LibraryView.css`). It has been
  corrected to match §3.1.
- **R24 Icons go into a new `src/components/icons/desk.tsx`**, through `design/phase29/tools/build-icons.mjs`, with
  `/*#__PURE__*/`, as Phase 23's `icons/library.tsx` and Phase 28's `icons/craft.tsx`. `ShelfView` in the kit is a
  fallback drawing only: lucide `LibraryBig` ships.
- **R25 Chinese terms.** The Chinese UI calls the Library **书架**, so the shelf view is **书脊**, beside 列表 and
  网格, and "not on this device" is **不在本机**. `copy/strings.md` already follows this.
- **R26 Version and style guide.** `0.17.0`. The style guide becomes **v2.0**, adding:
  - §2.4: a row for page flags (content colours shown as data);
  - §9.7: the shelf's laid paper, the spine label, and the surfaces table;
  - §10.15: the shelf, connections, layouts and calendar;
  - §12: the motion rows.
  The plan's "§2.4 object colours" is gone, because roadmap R3 was withdrawn.
- **R27 Phase 28 comes first.** Phase 29 starts after Phase 28 has merged to `main`. It uses Phase 28's command
  registry (`core/commands/`), `TabSessionV2`, `TooltipHost` and guard tests.

## 3. Architecture

### 3.1 Module map and owners

| File | Owner | Kind |
| --- | --- | --- |
| `src/core/phase29Contracts.ts` | WP1 | NEW · the frozen seams (§3.2) |
| `src/core/storage/db.ts` | WP1 | CHANGED · v6, `paperLinks`, deletion, `shelf` in the library sanitizer |
| `src/core/storage/paperLinksStorage.ts` | WP1 | NEW · get, put, delete, list, size cap |
| `src/core/storage/deskLayoutsStorage.ts` | WP1 | NEW · read, write, sanitize, `mergeDeskLayouts` |
| `src/core/storage/syncMerge.ts`, `backup.ts`, `src/types/backup.ts`, `src/types/library.ts` | WP1 | CHANGED · §3.3 |
| `src/core/library/libraryModel.ts` | WP1 | CHANGED · `colors` tally (R3) |
| `src/utils/shortcuts.ts`, `src/store/useReaderShortcuts.ts` | WP1 | CHANGED · `save-layout` (R13) |
| `src/store/readerState.ts`, `src/store/useReaderStore.tsx` (store actions) | WP1 | CHANGED · `openBeside`, focus recency, the `windows` field and its sanitizer (R9, R15) |
| `src/store/useReaderStore.tsx` (session write and restore) | WP6 | CHANGED · after WP1 |
| `src/store/libraryConnectionFilter.ts` | WP1 | NEW · the transient *Connected to* filter state |
| `src/core/commands/catalogue.ts` | WP1 | CHANGED · Phase 29 descriptors |
| `src/core/commands/links.ts`, `layouts.ts`, `library.ts`, `activity.ts` | WP3, WP6, WP7, WP8 | NEW (stubs from WP1) |
| `src/core/commands/openBeside.ts` | WP4 | NEW (stub from WP1) |
| `src/components/library/LibraryView.tsx` | WP1 | CHANGED · slots only: view switch, header buttons, chip row, `ShelfView` mount, filter |
| `src/components/library/LibraryCard.tsx` | WP1 | CHANGED · count slot, *Show connections* menu row |
| `src/components/layout/shellActions.tsx`, `TopBar.tsx` (Windows menu definition) | WP1 | CHANGED · *Save layout…*, the layouts list, *Manage layouts…* |
| `src/components/layout/PaperOverview.tsx` | WP1 | CHANGED · `ConnectionsLine` slot |
| `src/components/viewer/LedgerRow.tsx` | WP1 | CHANGED · `DeskRow` slot |
| `src/components/viewer/PdfViewer.tsx` | WP1 | CHANGED · `DeskRefMarks` mount, `firstPaint` event (R17) |
| `src/components/icons/desk.tsx` | WP0 | NEW (R24) |
| `src/i18n/en.ts`, `zh-CN.ts` | WP0 (WP10: `whatsNew.*`) | CHANGED |
| `src/core/links/normalize.ts`, `identity.ts`, `references.ts` | WP2 | NEW · pure |
| `src/core/links/linksStage.ts`, `linksWorker.ts` | WP2 | NEW · stage and worker |
| `src/core/search/textIndexer.ts` | WP2 | CHANGED · calls the stage (R5, R6) |
| `src/core/links/match.ts` | WP3 | NEW (stub from WP1, returns an empty graph) |
| `src/core/links/linksClient.ts`, `useConnections.ts` | WP3 | NEW · lazy |
| `src/components/viewer/DeskRow.tsx` | WP4 | NEW (stub from WP1) |
| `src/components/layout/cite.css` (`.desk-row` block) | WP4 | CHANGED (R11) |
| `src/components/viewer/DeskRefMarks.tsx`, `deskRefMarks.css` | WP4 | NEW (stub from WP1) |
| `src/components/viewer/PeekCard.tsx` | WP4 | CHANGED · peek keys (R10) |
| `src/components/layout/ConnectionsLine.tsx` | WP5 | NEW (stub from WP1) |
| `src/components/library/ConnectionsFloat.tsx`, `connections.css` | WP5 | NEW · lazy |
| `src/components/library/ConnectedCount.tsx`, `ConnectedFilterChip.tsx` | WP5 | NEW (stubs from WP1) |
| `src/core/layouts/serialize.ts` | WP6 | NEW (stub from WP1: `validateLayoutNode` for a single leaf, so the session sanitizer compiles) |
| `src/core/layouts/deskLayouts.ts` | WP6 | NEW |
| `src/components/layout/DeskLayoutDialog.tsx`, `LayoutsFloat.tsx`, `LayoutDiagram.tsx`, `layouts.css` | WP6 | NEW · lazy |
| `src/components/layout/layoutsMenu.ts` | WP6 | NEW (stub from WP1) · the Windows-menu entries |
| `src/components/library/ShelfView.tsx`, `Spine.tsx`, `shelf.css` | WP7 | NEW · lazy (stub from WP1) |
| `src/core/library/spine.ts`, `shelfMarks.ts` | WP7 | NEW · pure |
| `src/core/calendar/month.ts` | WP8 | NEW · pure |
| `src/components/library/ReadingCalendar.tsx`, `calendar.css` | WP8 | NEW · lazy (stub from WP1) |
| `src/components/library/ReadingLog.tsx` | WP8 | CHANGED · *All reading* footer link. Others only import `LibraryFloat` from it |
| `src/App.tsx` (`deskCommit`) | WP9 | CHANGED |
| `src/components/library/Spine.tsx` (the `data-pulling` and `data-landing` attributes) | WP9 | CHANGED · after WP7 |
| `src/components/library/library.css` (View Transition rules) | WP9 | CHANGED (R21) |
| `src/components/ornaments/art/spot-almanac.svg`, `spot-connections.svg`, `spot-layouts.svg` | WP8, WP5, WP6 | NEW · exported by `tools/export-art.mjs` |
| `design/STYLE_GUIDE.md`, `ShortcutsModal.tsx`, `package.json`, the guard ratchets | WP10 | CHANGED |

**Chunks.** Only the shortcut, the store seams and the catalogue descriptors are in the first-load set (≤ 512 B).
Everything visible is in the lazy Library chunk, the reader chunk or its own lazy child chunk:
- `ShelfView`, `ReadingCalendar`, `ConnectionsFloat` and `LayoutsFloat` load on first use;
- `linksClient` loads when the Library opens, a peek shows a reference, or Document details opens;
- `linksWorker` is a separate worker chunk;
- `DeskRow` loads with `LedgerRow` (already lazy).

### 3.2 The seams (`src/core/phase29Contracts.ts`, frozen by WP1)

The plan's §3.2 types stand: `PaperIdentity`, `ReferenceEntry29`, `PaperLinksRecord`, `LINKS_ALGORITHM`,
`Confidence`, `Connection`, `ConnectionGraph`, `MatchConnections`, `LayoutNode`, `DeskLayout`, `MAX_DESK_LAYOUTS`,
`ShelfMark`, `CalendarDay`, `CalendarMonth` and `BuildCalendarMonth`. These are added or changed:

```ts
import type { AnnotationColor } from '../types';
import type { LibraryCardModel, LibrarySort } from '../types/library';

// ── Layout leaves (R16): position as a viewport anchor ───────────────────────────────────
// In the plan's LayoutNode leaf, `page` and `y` become `anchor`:
export interface LeafAnchor { page: number; y: number; x?: number }
//   { kind: 'leaf'; documentId; anchor: LeafAnchor; fitMode; scale?; viewMode; rotation; placeholders? }
export type ValidateLayoutNode = (raw: unknown, maxLeaves?: number) => LayoutNode | undefined;   // ratios clamped to [0.18, 0.82]
export interface CompactLayoutMark { id: string; removedAt: number }             // R12b, after 90 days
export interface DeskLayoutsSync { layouts: DeskLayout[]; marks: CompactLayoutMark[] }   // the synced shape of data.deskLayouts
export type MergeDeskLayouts = (a: DeskLayoutsSync, b: DeskLayoutsSync, now: number) => DeskLayoutsSync;
export const LAYOUT_MARK_FULL_DAYS = 90, LAYOUT_MARK_COMPACT_DAYS = 400, LAYOUT_MARK_COMPACT_MAX = 200, LAYOUT_SANITY_CEILING = 96;

// ── Tab session (R15), extending Phase 28's TabSessionV2 ─────────────────────────────────
export interface TabSessionWindows { tree: LayoutNode; activeLeaf: number }
//   TabSessionV2 & { windows?: TabSessionWindows }

// ── Open beside (R9) ─────────────────────────────────────────────────────────────────────
export interface OpenBesideOptions { location?: string; replaceHint?: (paneTitle: string) => void }
export type OpenBeside = (documentId: string, options?: OpenBesideOptions) => Promise<{ paneId: string; replaced?: string }>;

// ── Links worker protocol (R5) ───────────────────────────────────────────────────────────
export type LinksRequest =
  | { kind: 'extract'; documentId: string; identity: PaperIdentity; lines: { page: number; text: string; top: number; left: number; height: number }[] }
  | { kind: 'match'; records: PaperLinksRecord[] };
export type LinksResponse =
  | { kind: 'extracted'; record: PaperLinksRecord }
  | { kind: 'matched'; graph: { cites: [string, Connection[]][]; citedBy: [string, Connection[]][]; builtAt: number } };
export interface ConnectionsView { cites: readonly Connection[]; citedBy: readonly Connection[]; ready: boolean }
export type UseConnections = (documentId: string | undefined) => ConnectionsView;

// ── Shelf (R1, R3, R4) ───────────────────────────────────────────────────────────────────
export type PaperStock = 'ivory' | 'cream' | 'buff' | 'stone';
export type CardColors = Partial<Record<AnnotationColor, number>>;            // on LibraryCardModel as `colors`
export type StockOf = (documentId: string) => PaperStock;
export type ShelfMarks = (cards: readonly LibraryCardModel[], sort: LibrarySort, rowStarts: readonly number[], locale: string, now: number) => (ShelfMark | null)[];
//   LibraryPreferences gains `shelf?: boolean` (types/library.ts)

// ── Calendar (R18, R19) ──────────────────────────────────────────────────────────────────
export type WeekStartFor = (locale: string) => 0 | 1 | 6;
```

### 3.3 Data, sync and backup

| Data | Where | Synced | Backup | Migration |
| --- | --- | --- | --- | --- |
| `PaperLinksRecord` | IndexedDB **v6** store `paperLinks` | No | No (derived) | `oldVersion < 6` creates the store. Backfilled by the stage (R6) |
| `DeskLayout[]` | settings key `deskLayouts`; snapshot and backup `data.deskLayouts` | Yes, per record (R12); full deletion marks 90 days, compacted marks to 400 days (R12b) | Yes | Absent = none |
| `LibraryPreferences.shelf` | the library preference | As today | As today | Absent = `false` (R1) |
| `TabSessionV2.windows` | `lexipdf:session-tabs` | No | No | Absent or invalid = tabs only (R15) |
| `LibraryCardModel.colors` | computed by `buildCards` | — | — | — |

## 4. Rules for every work order

Phase 28 brief §4 applies in full: product rules, stable layout (CLS 0 in Chromium), loading and weight, motion,
colour and type, accessibility, copy, data safety and files not to touch. These are Phase 29's additions and
numbers.

### 4.1 Product rules

1. **Precision over coverage.** A wrong connection costs trust and a missed one costs little (plan D2, §10). When
   in doubt, don't link. Two candidates for one entry means no link.
2. **The page is the reader's.** Bibliography marks sit in the gutter, never on the page, and hide with margin
   notes `Off`.
3. **The reader decides.** Opening a layout keeps every open tab. Undo restores the previous arrangement. Nothing is
   fetched, and connections never sync.
4. **Facts, not scores.** The calendar has no streaks, no counts of consecutive days, no "missed" marks, no colour
   scale and no year view. Dots are ink, and only today has clay.
5. **The shelf is the Library's own drawing.** Every part maps to an existing drawing or token (plan W5,
   `assets/glyphs/spine-anatomy.svg`). The only new colours are the three generated paper stocks. Flags are the
   reader's highlight colours shown as data. Clay is the pin's alone.
6. **No AI.** `core/links`, `core/layouts`, `core/calendar` and the Phase 29 command modules import no AI code
   (Phase 28's guard extends to them).

### 4.2 Stable layout

- The *On your desk* row, the details line, the card count, the filter chip, the floats, the calendar's day
  detail (a reserved 132 px area) and the shelf marks (a reserved 32 px row) never move anything when they appear.
- The shelf's hover lift is a transform inside 16 px of reserved headroom.
- **CLS = 0** for every interaction in a work order's acceptance list, measured in Chromium (Phase 28 brief §9
  snippet).

### 4.3 Loading and weight

**Baseline:** WP0 measures it on `phase29-desk` after Phase 28 has merged and its WP13 has ratcheted the guards.
Every budget below is a delta from that measurement.

| Budget | Limit | Checked by |
| --- | --- | --- |
| First-load JS growth | ≤ **512 B** (the `save-layout` key, store seams, descriptors). WP1 raises the guard in its own commit. WP10 ratchets it down to the measured result rounded up to 256 B | `tests/phase6Pwa.test.ts` |
| Entry CSS growth | **0 B** (R2, R21) | `tests/phase17Details.test.tsx` |
| Library chunk growth | ≤ **4 kB** gzip (slots, filter, view switch; everything else is lazy) | build output |
| Shelf chunk | ≤ **6 kB** gzip (`ShelfView`, `Spine`, `spine.ts`, `shelfMarks.ts`, `shelf.css`) | build output |
| Calendar chunk | ≤ **4 kB** gzip | build output |
| Connections float chunk | ≤ **4 kB** gzip | build output |
| Layouts chunk | ≤ **6 kB** gzip (dialog, float, diagram, serializer) | build output |
| Links client | ≤ **3 kB** gzip | build output |
| Links worker | ≤ **10 kB** gzip | build output |
| Service worker `CORE_ASSETS` | No Phase 29 lazy chunk listed | `tests/phase6Pwa.test.ts` |

### 4.4 Performance

| Work | Budget |
| --- | --- |
| Extraction | ≤ 120 ms CPU per 30-page paper in the worker. Main-thread slices ≤ 8 ms (`INDEX_SLICE_MS` in `referenceIndex.ts`) |
| Matching | ≤ 60 ms for 500 documents × 60 references, in the worker (`LEXIPDF_PERF=1`) |
| Storage | `paperLinks` ≤ 48 KB per document (≤ 400 entries) |
| Shelf | 500 books: first render ≤ 40 ms, 60 fps scroll, hover ≤ 1 ms, no images |
| Calendar | Month model ≤ 5 ms over 5,000 sessions |
| Layout restore | Active pane first. **No** `PdfPage` renders beyond a normal open per pane |
| Transitions | Pre-step ≤ 120 ms, morph ≤ 360 ms, **zero** extra `PdfPage` renders |
| Long tasks | None over 50 ms from Phase 29 code during scroll, indexing or a transition |

The render-count and page-geometry tests pass **unedited**.

### 4.5 Motion

Every animation is in [`motion/spec.md`](motion/spec.md), and its CSS is in `motion/phase29.next.css`. Durations
and delays use tokens only (Phase 28 brief §4.5). The kit's literals have been converted.

### 4.6 Colour, type and shape

- No hex in components, and **no colour literal of any kind in `shelf.css`** apart from the generated stock block
  at its top (guard test, WP0). Flags use `annotationColors` through `--annotation-rgb`.
- The stocks are checked by `tools/contrast.py` as warm neutrals (hue 40–50°). Don't edit them by hand.
- Serif for titles (spines, rows, the calendar month), sans for counts, labels, marks, years and folios.

### 4.7 Accessibility

- The shelf is a `grid` with roving tabindex (plan W5 *Keyboard*). Each spine's accessible name holds the title,
  authors, year, progress, highlight count and collections. Colour is never the only signal.
- The calendar is a `grid` with `aria-selected`. Each cell's name follows `calendar.dayAria`.
- The thread drawing is `aria-hidden`. The two lists carry the same information.
- `python3 design/phase29/tools/contrast.py` exits 0 (48 of 48 checks). `hit-audit.js` reports nothing new under
  32 px: bibliography marks and calendar cells have 32 × 32 hit boxes.

### 4.8 Copy

Every string is in [`copy/strings.md`](copy/strings.md), and WP0 adds them all. No other work order edits the i18n
files, except WP10 for the two `whatsNew.*` values. Reuse the existing keys the strings file lists.

### 4.9 Data safety

- Every write goes through WP1's accessors.
- The IndexedDB upgrade is tested from a populated v5 database with every store intact.
- Removing a layout is undoable (soft delete).
- Opening a layout never closes a tab.
- PDF text (titles, reference entries) is rendered as text, never HTML.

### 4.10 Files you must not touch

Phase 28 brief §4.10 applies, with `design/phase28/` added to the read-only list.

## 5. Work orders and sequencing

### 5.1 The work orders

| WP | Title | Wave | Depends on | Plan |
| --- | --- | --- | --- | --- |
| **0** | Copy, icons, guards, fixture library and baseline | 1 | Phase 28 merged | §9, App. A |
| **1** | Contracts, storage, sync and shell seams | 1 | Phase 28 merged | §3, D1, D4, D7 |
| 2 | Identity and reference extraction | 2 | 0, 1 | W1 (part 1) |
| 6 | Desk layouts and reload restore | 2 | 0, 1 | W4 |
| 7 | The shelf | 2 | 0, 1 | W5 |
| 8 | Reading calendar | 2 | 0, 1 | W6 |
| — | **Checkpoint A**: wave 2 merged, full suite green | — | — | — |
| 3 | Matching and the connections client | 3 | 2 | W1 (part 2) |
| 9 | Transitions | 3 | 7 | W7 |
| 4 | Peek row, bibliography marks, Open beside | 4 | 3 | W2 |
| 5 | Details line, Connections float, Library count and filter | 4 | 3 | W3 |
| **10** | Release and cross-check | 5 | all | WP10 |

### 5.2 Waves

```
 wave 1   WP0 · WP1                         the seams
 wave 2   WP2 · WP6 · WP7 · WP8              parallel, disjoint files
          ── checkpoint A ──
 wave 3   WP3 · WP9                          WP3 needs WP2's records; WP9 needs WP7's spines
 wave 4   WP4 · WP5                          both need WP3's useConnections
 wave 5   WP10
```

### 5.3 Shared files

| File | Owners | Rule |
| --- | --- | --- |
| `src/i18n/*` | WP0; WP10 (`whatsNew.*` values) | Nobody else |
| `LibraryView.tsx`, `LibraryCard.tsx`, `PaperOverview.tsx`, `LedgerRow.tsx`, `PdfViewer.tsx`, `shellActions.tsx`, `TopBar.tsx` | WP1 | Slots and mounts only. Later orders fill their own stub components |
| `useReaderStore.tsx` | WP1 (actions), then WP6 (session) | WP6 starts after WP1 has merged (wave order) and edits only the session read/write code |
| `ReadingLog.tsx` | WP8 | Others import `LibraryFloat` and don't edit it |
| `Spine.tsx` | WP7, then WP9 (two attributes) | WP9 starts after WP7 has merged (wave order) |
| `core/commands/catalogue.ts` | WP1 | Later orders fill their command modules |
| `textIndexer.ts` | WP2 | — |
| `tests/fixtures/library29.ts`, `tools/make-library.mjs` | WP0 | WP2, WP3, WP4, WP5 import them |
| `design/STYLE_GUIDE.md`, `ShortcutsModal.tsx`, `package.json` | WP10 | — |

### 5.4 Tests

Each work order adds its own `tests/phase29<Area>.test.ts(x)` files, as its work order lists, mapped from plan §9,
and runs the whole suite three times in a row, all green, with no flags.

Phase 28 brief §5.4 lists four older load-sensitive test files and when a run that trips them still counts as
green. The same rule applies here, plus any file Phase 28's WP13 adds to that list.

## 6. Definition of done for the phase

1. `npx tsc --noEmit`, `npm run build` and `npx vitest run` pass (three runs), and `npm run test:perf` passes with
   Phase 29's files added by WP10.
2. The §4.3 budgets hold, recorded per work order.
3. Plan §8 acceptance criteria 1–10, as amended by the rulings, all hold. WP10's checklist restates them.
4. CLS = 0 for every acceptance interaction. Zero extra `PdfPage` renders for layouts and transitions.
5. Paper, Sepia and Dark at 1440 × 900 (and 760 for the shelf fallback), in English and Chinese, match the board.
   Both reduced-motion paths and *Small touches* off behave as `motion/spec.md` says. High contrast and forced
   colours keep the shelf and calendar legible.
6. `python3 design/phase29/tools/contrast.py` and `node design/phase29/tools/export-art.mjs --check` exit 0.
7. The guards pass:
   - no network APIs in `core/links`;
   - no AI imports;
   - no colour literal in `shelf.css` outside the stock block;
   - no streak words in Phase 29 strings;
   - the IndexedDB v5 → v6 upgrade keeps every store;
   - `android-port/` untouched;
   - en and zh-CN key sets equal.
8. WP10 is done:
   - version `0.17.0` and What's New;
   - `ShortcutsModal` lists **Ctrl/⌘ + Alt + S** and the peek keys;
   - style guide v2.0 (R26);
   - `resolutions/29-phase29-resolution.md`, in Chinese.

## 7. Evidence

The same folder layout and `notes.md` skeleton as Phase 28 brief §7, under `design/phase29/evidence/WP<n>/`.

## 8. Working agreement

As Phase 28 brief §8, with:
- the integration branch `phase29-desk`, cut from `main` after Phase 28 has merged;
- work-order branches `phase29/wp<n>-<slug>`;
- commit scopes `feat(phase29): …`.

Phase 29 adds no dependencies.

## 9. Evidence toolkit

Phase 28 brief §9 applies (clean slate, layout shift, long tasks, canvas draws). These are added.

**The fixture library.** WP0 writes `design/phase29/tools/make-library.mjs`. It produces 12 small PDFs that cite each
other:
- by DOI, by arXiv id and by title only;
- in numbered and author-year styles;
- one in two-column layout;
- one with a Chinese title and `参考文献`;
- an **ambiguous pair**: two papers whose titles both appear whole in one entry;
- a **duplicate**: two files with the same DOI;
- one paper with a title too short to match (*Introduction*).

The same data is in `tests/fixtures/library29.ts` as plain text and lines, so tests need no PDF. **Never commit the
PDFs.**

```bash
node design/phase29/tools/make-library.mjs /tmp/lexipdf-phase29
```

**A big Library.** For the shelf and calendar budgets, WP1 exposes `window.__lexipdf.seedLibrary(n)` in dev builds
only. It writes `n` document records, without blobs, with varied page counts, progress, pins, collections,
highlight colours and sessions spread over a year. Remove them with the clean-slate snippet.

**Transitions.** Record each transition (normal, Slow ×4 in DevTools › Animations, reduced motion) with the
Performance panel, and screenshot the frames at 0%, 40% and 100%. Count `PdfPage` draws with the temporary counter
(Phase 28 brief §9).

## 10. How the lead will review

As Phase 28 brief §10. In addition:
- every connection on the fixture library is checked against the expected table in `library29.ts`;
- the IndexedDB upgrade is checked on a real v5 profile;
- a layout's round trip through sync and backup is checked between two browser profiles.
