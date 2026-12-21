# Phase 29 plan: research desk — papers that know each other, desks you can return to, a shelf worth looking at (v0.17.0)

> **Status: approved by the owner, 2026-12-20.** Nothing is built. It starts after Phase 28 has merged to `main`. The implementation brief ([`design/phase29/brief.md`](../design/phase29/brief.md)) settles where this plan and the code disagree, and wins where they differ.
> **Where it comes from:** the owner's request of 2026-12-19. The split and the order are reviewed in [28-29-reading-first-roadmap.md](28-29-reading-first-roadmap.md).
> **Design kit:** [`design/phase29/`](../design/phase29/README.md). Open `mockups/index.html` with the `phase17-board` preview (repository root, port 5299).
> **Scope:** desktop first, with `android-port/` paused. At `≤ 760px` the shelf falls back to the list view and the calendar opens as a sheet. The mobile web layout must not regress.
> **Constraints:** as Phase 28, plus:
> - first-load JS may grow **at most +512 B**, and entry CSS **0 B**;
> - **no network requests** for connections (everything is derived on the device from files the reader already has);
> - no streaks, scores or goals beyond the existing optional daily goal.
> **Follows:** Phase 28 (v0.16.0). It reuses the tooltip host, the `resolve_location` resolver, the command registry and the `leaving` presence from Phase 28. From earlier phases it reuses Phase 24's reference index, citation detection and ledger row, Phase 23's Library, collections, catalogue and indexer, and Phase 17's window tree.

---

## 0. Why this phase

| # | Gap | Evidence in the code |
| --- | --- | --- |
| G1 | When a paper cites another paper that is *already in your Library*, LexiPDF doesn't notice. You hover `[12]`, read the reference, and then search the Library by hand | `referenceIndex.ts` and the Phase 24 ledger know the entry text. Nothing compares it with Library documents. Citation records exist only after an edit (Phase 24 R26) |
| G2 | There's no way to see how the papers on your desk relate: which ones build on which | No reverse map across documents |
| G3 | A careful reading session (two papers side by side, each at its method section, with the outline open) can't be saved, and **a reload loses the splits** | The tab session (`lexipdf:session-tabs`) stores `documentIds`, `activeDocumentId` and `deskOpen` only (`useReaderStore.tsx:52`). The window tree (`windowTree.ts`) isn't persisted |
| G4 | The Library is functional (list and grid) but doesn't feel like *your* shelf | `LibraryPreferences.view: 'list' \| 'grid'`. The Library's own shelf drawing (`library-shelf.svg`, the first-visit hero) exists only as ornament |
| G5 | Reading time is per document (Reading log popover). There's no calm overview of *when* you read | `ReadingLog.tsx` lists the sessions of one document. `ReadingSession.byDay` already holds per-day data |
| G6 | The Library ↔ reader movement exists for thumbnails only and goes one way in some paths | `App.tsx` `deskCommit` names `.recent-thumb[data-document-id]` and the current page `lexipdf-doc-hero`. There's no shelf source, no title continuity, and closing a tab back to the Library has no morph |

---

## 1. Direction: a research desk

> **The papers you keep are connected, arranged and remembered, without you having to file anything.**

1. **Found, not filed.** Connections between papers come from the papers themselves. The reader never builds a graph.
2. **Every arrangement can be returned to.** A desk layout is a bookmark for a whole working setup.
3. **A shelf, not a database.** The Library can look like the shelf of a person who reads: the Library's own shelf drawing made live, with spine widths that tell you how long a paper is, labels that carry the year, and a thin line of progress.
4. **Quiet records.** The calendar shows when you read, not how well. There are no streaks, gaps, or "you missed a day".

---

## 2. Decisions (recommended, open to review)

| # | Decision | Recommendation | Alternative |
| --- | --- | --- | --- |
| D1 | Connection data | **Derived on the device and never synced:** IndexedDB v6 store `paperLinks`, rebuilt from the PDF by the background indexer | Sync identities (no benefit: the other device has its own files) |
| D2 | Matching rule | **Exact DOI or arXiv id**, or the paper's **normalized title found whole** inside the reference text (≥ 4 content words, ≥ 24 characters), with the year within ±1 when both are known. If two Library papers match one reference, **neither** is shown | Fuzzy similarity scores (more hits, more false links) |
| D3 | Reference-section desk marks | On by default: a small *on your desk* glyph beside reference entries that match a Library paper, in the margin gutter (never on the paper). It hides when margin notes are off (`Off`) | Only in peek cards |
| D4 | Desk layouts sync | **Synced** with Backup & sync and in backups, like bookmarks. Documents not on the other device open as "not on this device" panes with the reattach drop | Device-local |
| D5 | Opening a layout | Replaces the **window arrangement** and keeps every open tab open. *Undo* restores the previous arrangement | Close other tabs |
| D6 | Reload | Restore splits, per-pane positions and placeholders through the same serializer (device-local) | Tabs only (today) |
| D7 | Shelf | A third Library view beside List and Grid, stored as a separate `shelf` switch (brief R1). Below 760px it falls back to List | Replace Grid |
| D8 | **Spine material** (revised 2026-12-19) | **The Library's own drawing, made live.** A spine is a Library card edge-on (`--library-card-bg`, `--elev-1` with `--edge-light`, card inks), drawn like `library-shelf.svg`: head and tail bands, a double-ruled label like `spine-label.svg`, laid paper (the Settings motif) as the view's one motif, on a double-rule shelf with brackets. **Third pass, two quiet colour accents:** four warm **paper stocks** (ivory, cream, buff, stone; hue 40–50°, so warm neutrals, not hues) picked by a hash of the id, and small **page flags** at the head in the reader's own highlight colours (§2.4 content colours shown as data, as margin marks and desk search rows already do). **No collection colours, no new hues:** no style-guide exception is needed | Bookcloth palette, six dyed cloths per collection (first draft, withdrawn: it broke the one-accent rule, two cloths were cool, gradients and a plank broke the flat paper language, and a 9px plate broke the 12px minimum) |
| D9 | Shelf marks | Under each shelf, a small uppercase label names where it sits in the current sort (*A – D*, *This week*, *0 – 45%*). It gives the shelf the feel of a library and helps find your place | No marks |
| D10 | Spine progress | A 2px gauge just inside the fore edge, `--line` track and `--quiet` fill, beside the title. **Ink, not clay:** the pin is the spine's one clay mark, as on cards. Finished documents show the ink check in the label instead. **Ribbons stay reserved for bookmarks** (style guide §10.15) | A clay line; a ribbon |
| D11 | Calendar | One Library-wide month calendar (**Reading log** in the Library header). The week starts by locale. Dots sized in four steps by minutes. No streaks, no year heat map | A year grid (reads as a streak board) |
| D12 | Transitions | Extend the existing `lexipdf-doc-hero` View Transition: spine → page in two stages (paper becoming paper), card title → top-bar title, and page → card or spine when closing back to the Library | A new animation system |
| D13 | Version | `0.17.0` | — |

---

## 3. Architecture

### 3.1 Module map

```
 src/core/links/                        NEW  connections between papers (no network, no AI)
   identity.ts                          NEW  pure: PaperIdentity from citation record / detectCitation / file name
   references.ts                        NEW  pure: reference entries from bibliography lines (numbered + author-year)
   normalize.ts                         NEW  pure: title / entry normalization, DOI and arXiv extraction
   match.ts                             NEW  pure: matchConnections(identities, refLists) → ConnectionGraph
   linksWorker.ts                       NEW  runs extraction and matching off the main thread
   linksClient.ts                       NEW  lazy client, cache, invalidation on library / index changes
 src/core/search/textIndexer.ts         CHANGED  after a document's text index, one more stage: identity + references
 src/core/storage/db.ts                 CHANGED  DB_VERSION 6: object store paperLinks (keyPath documentId)
 src/core/layouts/
   serialize.ts                         NEW  pure: window tree ⇄ LayoutNode, validation, MAX_WINDOWS
   deskLayouts.ts                       NEW  create / rename / update / remove / restore; merge for sync
 src/core/calendar/month.ts             NEW  pure: month model from ReadingSession.byDay, locale week start
 src/core/commands/                     CHANGED  identify_paper, related_on_desk, open_beside, open_layout, list_collections, reading_activity
 src/components/library/
   ShelfView.tsx + shelf.css            NEW  lazy: shelves, spines, keyboard grid, selection, drops
   Spine.tsx                            NEW
   ReadingCalendar.tsx + calendar.css   NEW  lazy: month grid, day detail
   ConnectionsFloat.tsx                 NEW  lazy: thread drawing + two lists
   LibraryView.tsx                      CHANGED  third view, header Reading log, "Connected to" filter chip
   LibraryCard.tsx                      CHANGED  connection count, title transition name
 src/components/layout/
   DeskLayoutDialog.tsx                 NEW  lazy: save / rename with the arrangement diagram
   LayoutsMenu (in ⋯ › Windows)          CHANGED  saved layouts, Save layout…, Manage…
   PaperOverview.tsx                    CHANGED  "On your desk: Cites 3 · Cited by 2"
 src/components/viewer/
   LedgerRow.tsx                        CHANGED  "On your desk" row with Open / Open beside
   DeskRefMarks.tsx                     NEW  glyphs beside matching reference entries (sibling of PdfPage)
 src/App.tsx                            CHANGED  deskCommit: spine source, title pair, reverse on close
 src/store/useReaderStore.tsx           CHANGED  tab session v2 (tree), openLayout, openBeside
 src/core/phase29Contracts.ts           NEW  frozen by WP1
```

### 3.2 Contracts (`src/core/phase29Contracts.ts`, frozen by WP1)

```ts
// ── Paper identity and references (device-local, derived) ───────────────────────────────
export interface PaperIdentity {
  title?: string;               // display
  titleNorm?: string;           // normalize.title(): lowercase, NFKD, ASCII-folded, punctuation → space, collapsed
  doi?: string;                 // lowercase, without "https://doi.org/"
  arxiv?: string;               // base id without version: "1706.03762", "hep-th/9901001"
  year?: number;
  firstAuthor?: string;         // family name, normalized
  source: 'citation' | 'detected' | 'name';   // stored record (edited) > detection > file name
}
export interface ReferenceEntry29 {
  label?: string;               // "12", "Vaswani et al., 2017"
  page: number;                 // one-based
  top: number;                  // normalized, unrotated
  norm: string;                 // normalize.entry(text), ≤ 400 chars
  doi?: string; arxiv?: string; year?: number;
}
export interface PaperLinksRecord {
  documentId: string;
  algorithm: number;            // LINKS_ALGORITHM; a change triggers a rebuild
  identity: PaperIdentity;
  refs: ReferenceEntry29[];     // ≤ 400 entries; ≤ 48 KB serialized
  builtAt: number;
}
export const LINKS_ALGORITHM = 1;

export type Confidence = 'exact' | 'title';
export interface Connection { from: string; to: string; refIndex: number; label?: string; page: number; top: number; confidence: Confidence }
export interface ConnectionGraph {
  cites: ReadonlyMap<string, readonly Connection[]>;     // from → its connections
  citedBy: ReadonlyMap<string, readonly Connection[]>;   // to → connections pointing at it
  builtAt: number;
}
export type MatchConnections = (records: readonly PaperLinksRecord[]) => ConnectionGraph;

// ── Desk layouts (synced) ────────────────────────────────────────────────────────────────
export type LayoutNode =
  | { kind: 'leaf'; documentId: string; page: number; y: number; fitMode: 'manual' | 'fit-width' | 'fit-page';
      scale?: number; viewMode: 'single' | 'double'; rotation: 0 | 90 | 180 | 270;
      placeholders?: { slot: 1 | 2 | 3; page: number; y: number }[] }
  | { kind: 'split'; direction: 'vertical' | 'horizontal'; ratio: number; first: LayoutNode; second: LayoutNode };
export interface DeskLayout {
  id: string;                   // 'd_' + 10 base36
  name: string;                 // trimmed, 1–40, unique case-insensitively among live layouts
  order: number;
  tree: LayoutNode;             // ≤ 4 leaves (MAX_WINDOWS), ratios within [0.18, 0.82]
  activeLeaf: number;           // index in depth-first leaf order
  panels: { sidebar: 'open' | 'rail' | 'hidden'; sidebarTab?: string; inspector: boolean; inspectorTab?: string };
  positions: boolean;           // false = open each document at its own last position instead
  createdAt: number; updatedAt: number; removedAt?: number;   // soft delete: full for 90 days, then a compacted mark to 400 days (brief R12b)
}
export const MAX_DESK_LAYOUTS = 24;

// ── Collections ──────────────────────────────────────────────────────────────────────────
// Shelf marks: where a shelf sits in the current sort. Pure, so tests and a future tool can call it.
export type ShelfMark = { kind: 'pinned' | 'letters' | 'time' | 'progress'; from: string; to?: string };

// ── Calendar ─────────────────────────────────────────────────────────────────────────────
export interface CalendarDay { date: string; seconds: number; pages: number; documents: string[]; step: 0 | 1 | 2 | 3 | 4 }
export interface CalendarMonth { year: number; month: number; weekStart: 0 | 1 | 6; weeks: (CalendarDay | null)[][]; totalSeconds: number; documents: number }
export type BuildCalendarMonth = (sessions: readonly ReadingSessionLike[], year: number, month: number, weekStart: 0 | 1 | 6) => CalendarMonth;
// step: 0 none · 1 under 15 min · 2 under 45 · 3 under 90 · 4 from 90
```

### 3.3 Data changes

| Data | Where | Synced | Backup | Migration |
| --- | --- | --- | --- | --- |
| `paperLinks` | IndexedDB **v6**, new store, keyPath `documentId` | No | No (it's derived and rebuilt) | `oldVersion < 6` creates the store. Deleting a document deletes its record, in the same transaction as `textIndex` |
| `DeskLayout[]` | Settings key `deskLayouts`, with deletion marks (brief R12a–R12e) | Yes, per record; full marks 90 days, compacted marks to 400 days; absence never deletes | Yes | Absent = none |
| `LibraryPreferences.shelf` | Adds `shelf?: boolean` beside `view` (brief R1) | As today | As today | Absent = `false`. Older versions drop the unknown field and keep `view` and the sort. A new `view` value would have made them drop the whole preference |
| Tab session v2 | `lexipdf:session-tabs` gains `tree?: LayoutNode` (+ Phase 28 placeholders) | No | No | A v1 session still restores tabs |

---

## 4. Workstreams

### W1 · Paper identity and references (engine, G1–G2, D1, D2)

**When it runs**
- As **one more stage of the existing background indexer** (`textIndexer.ts`), right after a document's text index is saved. It runs while the PDF is already loaded, with the same idle gating: `OPEN_DOC_DELAY_MS`, `BG_IDLE_DELAY_MS`, `INPUT_QUIET_MS`, and never while a pane scrolls (`isAnyPaneScrolling`).
- It reruns when `LINKS_ALGORITHM` changes, when the stored citation record of the document changes (an edit in *Cite this paper*), or when a missing file is reattached.

**Identity** (`identity.ts`)
1. A stored `CitationRecord` (the reader's edits) wins.
2. Otherwise `detectCitation({ lines, info, xmp }, fileName)` from Phase 24 (`citationMeta.ts`), using the first two pages' lines, which the indexer already reads.
3. Otherwise the file name, which is never used for title matching.
4. DOI and arXiv ids are also taken from the first page's text and the PDF's `/URI` link annotations.
5. A title shorter than 4 content words or 24 characters (*Introduction*, *Supplementary material*) is not used for matching.

**References** (`references.ts`)
- Find the bibliography start: the last heading matching `References | Bibliography | Works cited | Literature cited | 参考文献` (the same patterns as `inferOutline`, plus the Phase 24 abstract/ledger conventions), else the last 25% of pages.
- Split the entries:
  - **numbered** (`[12]`, `12.`, `(12)`): reuse `buildReferenceIndex`'s line parser;
  - **author-year:** a new line starts an entry when it begins at the column's left edge after a hanging indent, or matches `^[A-Z][\p{L}'’-]+,\s+[A-Z]` (surname, initial) after an entry that ended with a year, a page range or a full stop.
- Per entry: DOI (`10\.\d{4,9}/[^\s"<>]+`, trailing punctuation trimmed), arXiv (`arXiv:\s?(\d{4}\.\d{4,5})(v\d+)?` or `/abs/…`), year (`(19|20)\d{2}[a-z]?`), and `norm`.
- At most 400 entries per document and 48 KB serialized (longer lists keep the first 400).

**Matching** (`match.ts`, pure, in the worker)
- Indexes:
  - `doi → documentId`;
  - `arxiv → documentId`;
  - a **title shingle map** from each eligible `titleNorm`'s first three content tokens to `documentId`.
- For each reference entry of each document:
  1. an exact DOI or arXiv match gives `exact`;
  2. otherwise slide three-token windows over `norm`. Each hit in the shingle map is verified by finding the whole `titleNorm` on token boundaries in `norm`, giving `title`. If both years are known and differ by more than 1, the match is dropped.
  3. self-matches are dropped. If two documents match the same entry, the entry is dropped (accuracy over coverage, Phase 13's rule).
- Two files of the same paper (same DOI) are treated as one target. The connection points at the most recently opened one.
- Cost: about 40 map lookups per entry, so about 1.2 M for 500 documents × 60 entries. The target is ≤ 60ms in the worker.

**Client** (`linksClient.ts`)
- Lazy loaded on first need (Library open, a peek on a reference, Document details opened).
- Keeps one `ConnectionGraph` in memory, rebuilt in the worker when the `paperLinks` store changes (debounced 2s).
- Exposes `useConnections(documentId)`.

**Privacy:** nothing leaves the device. Google Scholar, arXiv and DOI links in the ledger keep Phase 24's click-only rule (R21).

**Commands:** `identify_paper(documentId)` (read), `related_on_desk(documentId)` (read).

### W2 · References that know your Library (G1, D3)

**Peek card ledger row** (Phase 24 `LedgerRow`, kit › *Connections*)
- When the peeked reference entry matches a Library paper, a row appears under the existing rows, after a `--line` rule:
  - the `on-desk` glyph (kit icon, `--icon-xs`, `--accent-ink`);
  - *On your desk* in sans `--text-xs` `--muted`;
  - the matched paper's title in serif `--text-sm` (one line, middle ellipsis);
  - its progress as `p. 47 / 212` or *Finished* (ink check);
  - two text buttons: **Open** and **Open beside**.
  - With `title` confidence, a `--quiet` *matched by title* note sits under the title (honesty about the method). With `exact` confidence there's no note.
- **Open** opens the paper in a tab at the reader's own last position (`lastAnchor`), not page 1. **Shift + Enter** in the peek does the same.
- **Open beside** splits the current pane vertically (it uses the existing `split-vertical` command with the new document; with four panes it replaces the least recently focused other pane, and a tooltip says which) and opens the paper there. **Alt + Enter** in the peek does the same.
- If the file isn't on this device: *Not on this device* and **Show in Library** (it scrolls to the card, where the reattach drop is).
- The row is also present for references reached through **real PDF links** (link annotations to the bibliography), because those peeks resolve to the same entry by page and top.

**Desk marks beside the bibliography** (`DeskRefMarks.tsx`)
- On pages inside the bibliography, each entry that matches a Library paper gets the `on-desk` glyph (12px, `--accent-ink`, inside a 32 × 32 hit box) in the page's outer gutter, at the entry's top. It's a sibling of `PdfPage`, like margin notes and placeholders.
- It uses `marginLayout` so it never overlaps ticks or notes. When the gutter is below 24px, nothing is shown.
- A hover tooltip gives the paper's title and *Open (Enter) · Open beside (Alt + Enter)*. A click opens the same card as the ledger row.
- It honours the margin notes switch: `Off` hides the marks too, because they share the gutter.

**Commands:** `open_beside(documentId, location?)` (navigate), which uses Phase 28's `resolve_location` to land on a section or page if given.

### W3 · Relationships between your papers (G2)

**About this document** (inspector › Document details, Phase 24)
- After the counts line, one line: `On your desk · Cites 3 · Cited by 2`. Zero counts are left out, and the whole line is omitted when both are zero. The line's space is reserved from first paint only when the graph is ready; while the graph is loading the line isn't reserved, because the details footer is closed by default.
- Each count is a button that opens the **Connections** float on that side.

**Connections float** (`ConnectionsFloat.tsx`, `LibraryFloat`, 400px, kit › *Connections*)
- **Thread drawing** (aria-hidden, 368 × 96):
  - the current paper as a small sheet in the centre;
  - papers it *cites* as dots on the right and papers that *cite it* on the left, joined by 1px `--strong-line` curves;
  - each paper is a small 7 × 9 sheet (the Library's paper) with a solid edge for `exact` and a dashed edge for `title`; the current paper's clay top edge is the drawing's one accent;
  - at most 6 per side, then `+N`;
  - drawn once with `.m-draw` on open (curves draw from the centre outwards over ≤ 600ms in total), and complete under reduced motion.
- **Two lists** under `IndexTabs`: *Cites (3)* and *Cited by (2)*. A row holds the title in serif `--text-sm`, the first author and year in `--quiet`, a progress hairline, and **Open** and **Open beside** on hover or focus. With `cites` rows, a tiny `p. 14` shows where the reference sits in the current paper. Clicking it peeks that entry.
- A footer link, *Show in Library*, applies the filter below.

**Library**
- Cards show a `↔ 5` count (lucide `ArrowLeftRight` at `--icon-xs`, tabular `--quiet`) when connected. Its tooltip reads `Cites 3 · Cited by 2 on your desk`. It lives in the reserved counts line, so nothing moves. Spines are too narrow for it: their tooltip carries it.
- The card menu gains **Show connections**, which applies a transient filter chip in the toolbar row: `Connected to: Attention Is All You Need ×`. The chip is shown in place of the selection bar slot (reserved row, as Phase 23). It shows the paper and its direct connections, in any view.

**Commands:** `related_on_desk(documentId)` returns both directions with titles and confidence.

### W4 · Desk layouts and reload restore (G3, D4–D6)

**Saving** — **⋯ › Windows › Save layout…**, the palette entry *Save desk layout…*, and **Ctrl/⌘ + Alt + S**. These open `DeskLayoutDialog` (390px small dialog):
- a name field (default: the active document's short title plus `+ N` for other panes, for example *Attention + 1*);
- an **arrangement diagram**: a 200 × 120 drawing of the split tree with each pane as a sheet holding its document's title in serif `--text-xs`, the active pane with a clay top edge, and ratios drawn true to scale;
- the checkbox *Remember reading positions* (on by default);
- **Save**.

When the current arrangement came from a layout, the dialog offers **Update “Thesis ch. 3”** as the primary action and *Save as new* as the secondary one.

**Opening**
- Saved layouts are listed in **⋯ › Windows** (up to 6, then *All layouts…*), in the palette (*Open layout: Thesis ch. 3*), and in a **Layouts** float from the Library header (all layouts with their diagrams at 120 × 72, name, documents and last update).
- Opening a layout:
  - opens any missing documents as tabs (cached files), keeping every open tab;
  - rebuilds the window tree with the stored ratios;
  - restores each pane's fit mode, view mode, rotation, scale, position (`resume` semantics: the reading line lands where it was) and placeholders;
  - sets the sidebar and inspector;
  - shows a toast `Opened Thesis ch. 3 · Undo`, where **Undo** restores the previous tree and positions.
- A document that isn't on this device opens its pane with the **not-on-this-device** state: the title, the local-availability message, and the reattach drop zone with crop marks, as on Library cards.
- Panes hydrate **active first**, and the others start after its first page paints, so no extra page rendering competes with the pane you see.

**Managing:** the Layouts float supports rename, reorder (drag or **Alt + ↑ / ↓**), duplicate and remove (soft delete, Undo).

**Reload restore (D6):** the tab session stores the same `LayoutNode` tree (device-local). Reloading the app restores splits, ratios, per-pane positions and placeholders, not just tabs. Restored panes skip the `split-open` waiting art (as today).

**Commands:** `list_layouts` (read), `open_layout(id)` (navigate), `save_layout(name)` (write; an AI calling it would only propose, Phase 27).

### W5 · The shelf (G4, D7–D10)

**View**
- **Library › view switch:** List · Grid · **Shelf** (lucide `LibraryBig`). Below 760px the switch hides Shelf and a stored `shelf` shows List.
- The shelf view keeps the Library's toolbar, collection tabs, search, filters, sort and selection mode, and arranges the filtered and sorted documents as **books on shelves**:
  - shelves are rows 200px high: books of 152 or 176px, 16px of headroom for the hover lift, and the 8px shelf;
  - books flow left to right, 4px apart, and wrap;
  - **the shelf** is `library-shelf.svg` in CSS: a `--strong-line` rule the books stand on, and a second `--line` rule 6px below and 8px in, resting on two short brackets. It is drawn inside the row, because `content-visibility` clips anything below it;
  - **shelf marks:** under each shelf, sans `--text-xs` 560 uppercase with `--tracking-label` in `--frame-ink-soft` (the Settings group label), naming the range of that row in the current sort. *Name:* the first and last initials (*A – D*). *Last read* and *Added:* the time bands of its first and last book (*This week*, *This week – November*, *2025*). *Progress:* the range (*0 – 45%*). Pinned books lead in every sort, so their row reads *Pinned*. *Time on this device* and *Due* have no marks. The mark's 32px is always reserved, so layout doesn't change between sorts.
- Searching filters the books. Search snippets aren't shown in shelf view: the tooltip carries the match.

**Spine anatomy** (kit › *Shelf* and *Spine anatomy & states*: every state in three themes)
- **Principle:** a spine is the Library card turned edge-on, drawn the way the Library hero (`library-shelf.svg`) already draws books. Every part below exists elsewhere in the app; nothing is new to the style guide.
- **Width** from the page count: `clamp(28, 14 + 2.4·√pages, 44)`, rounded to the 4px grid.
- **Height:** 152px, or 176px past 40 pages, the same rule that gives the drawn thumbnail its third sheet. Height carries a fact, not decoration.
- **Material:** a paper **stock** with `--elev-1` and `--edge-light` (a lit head: one light, from above), radius 4.
- **Paper stocks** (third pass, D8): ivory (`--library-card-bg`, the card's own), `--stock-cream`, `--stock-buff` or `--stock-stone`, picked by FNV-1a of the document id mod 4, so a book keeps its paper across sorts, devices and locales. All are warm neutrals at hue 40–50° (`tools/contrast.py` fails anything outside that). Stocks are decoration, never a signal: nothing means "buff". Labels stay ivory on every stock, so they read as pasted on. High contrast sets every stock to ivory.
- **Laid paper:** the Settings tile (`--motif-laid-paper`, 96 × 24) at `--motif-ink`, with a chain line centred on the spine. It's the shelf view's **one motif**. It sits under the title as it sits under the Settings categories, and the title keeps ≥ 4.5:1 on the darkest laid line (contrast report).
- **Head and tail bands:** two `--line` hairlines, 6px from each end, as in the hero drawing.
- **Title:** serif `--text-sm` at `--weight-serif` in `--library-title-ink`. `writing-mode: vertical-rl; text-orientation: mixed`, so Latin runs sideways and Chinese stands upright. One line, two on spines of 40px or wider, with an ellipsis.
- **Label:** `spine-label.svg` at spine scale: a pasted paper label (`--library-card-bg`, so no laid lines under its type), double-ruled (`--strong-line` outside, `--line` 2px inside). It holds the **year** in tabular sans `--text-xs` `--library-meta-ink`, like a volume number, or the page count (`212 p`) when no year was found. The author is in the tooltip and the accessible name.
- **Progress (D10):** a 2px gauge just inside the fore edge, beside the title: `--line` track, `--quiet` fill from the head, as long as the progress fraction. When finished there's no gauge, and the ink `finished` check sits in the label under the year.
- **Pinned:** the clay lozenge (8 × 8) set into the label's top rule with a 2px paper ring, exactly as on the About spine label. It's the spine's only clay.
- **Missing file:** a *ghost spine*. The paper isn't here, so neither is its texture: no laid paper, no bands, no shadow, a dashed hairline edge (`--ghost-sheet-edge`) and a dashed label, title in `--quiet`. No crosshatch (laid paper is the view's one motif). Dropping the original PDF onto it reattaches, with the crop marks.
- **Selected (selection mode):** the card's `--library-selected` tint. No check circle: it would be a second clay mark.
- **Focus:** the standard `--focus-ring-shadow` with `--focus-gap: var(--library-card-bg)`, as on cards.
- **Page flags** (third pass, D8): up to three small flags behind the head, one per highlight colour the reader used in the document, most-used nearest the fore edge. Each is 5px wide, in that annotation colour (`annotationColors`), with the margin mark's edge ring (45% of the colour, 25% ink) so pale Amber stays visible on paper. The height steps with that colour's count: 3px for 1–4, 5px for 5–19, 7px for 20+. They're the document's colours shown as data, exactly as margin marks and desk search rows show them, never an interface accent. The highlight count is in the tooltip and the accessible name, so colour is never the only signal. On a ghost spine flags show at 55% (the notes are still here; the paper isn't). Forced colours draw them in `CanvasText`. Data: `buildCards` tallies `colors: Partial<Record<AnnotationColor, number>>` in the loop that already counts `notes`.
- **Collections:** no colour. Collections remain the index tabs. A spine's collections are in its tooltip and accessible name, as on cards.

**Interaction**
- **Hover:** the spine lifts 4px (`translateY`, `--dur-2`, `--ease-enter`). After 500ms the tooltip shows the serif title, authors and year, progress (`p. 47 / 212 · 22%`), collections, `↔ 5` when connected, and the highlight count (`15 highlights`).
- **Click** opens the document (with the W7 transition). The **context menu** and **Shift + F10** open the card menu (Pin, Collections…, Reading log, Show connections, Remove…).
- **Keyboard:** the shelf is a `grid` with roving tabindex. **← / →** move along a shelf, **↑ / ↓** move to the book nearest in x on the shelf above or below, **Home / End** go to the shelf's ends, **Ctrl + Home / End** to the first and last book, **Enter** opens, and **Space** toggles selection in selection mode. The focus ring wraps the spine (2px `--focus-ring` with the `--focus-gap`).
- **Drag** to a collection tab assigns it (existing `--tab-drop-rule`). The spine leaves a ghost in place while dragging (L4 drag ghost).
- **First visit** to the shelf with at least 3 books: the books **settle** once (`m-settle`, 8px drop, staggered 24ms per book along the first two shelves, at most 600ms in total). Ornament memory `shelf-view` keeps it to once. Under reduced motion it doesn't play.

**Performance**
- Four elements per spine plus two pseudo-elements, with no images and no PDF rendering. The laid-paper tile is already loaded with `ornaments.css`.
- Shelves use `content-visibility: auto` with `contain-intrinsic-size: auto 200px`.
- 500 books: first render ≤ 40ms, scrolling at 60 fps, hover cost ≤ 1ms.

**Commands:** `list_collections` (read), `assign_collection(docs, collection)` (write; for AI, a Phase 27 proposal).

### W6 · Reading calendar (G5, D11)

**Entry:** **Library header › Reading log** (lucide `CalendarDays`) opens a `LibraryFloat` (360px, a sheet below 640px). The per-document Reading log popover gains a footer link, *All reading*, that opens the calendar at that document's last day.

**Month grid** (kit › *Calendar*)
- A header with the month and year in serif `--text-xl`, ‹ › buttons (`--control-sm`, tooltips *Previous month (Page Up)*), and an Oxford rule under the header (reused from Settings).
- Weekday initials in sans `--text-xs` `--quiet`.
- Cells are 40 × 40 (hit area ≥ 32). The day number sits top-left in sans `--text-xs` `--quiet`, with tabular figures.
- **The dot:** a disc centred in the cell, sized by `step` (1 → 4px, 2 → 8px, 3 → 12px, 4 → 16px), filled with `--calendar-ink` (ink at 55%, 3:1 against the desk in every theme). No colour scale, and no clay on dots.
- **Today:** a 1.5px `--accent` ring around the cell's dot area.
- **Selected day:** the cell becomes an L2 sheet (`--sheet`, `--elev-1`, `--radius-sm`).
- Days after today are at 40% opacity. Days before the first recorded session look the same as empty days.
- **No streak lines, no counts of consecutive days, no "missed" marks, no year view.**
- **Month line** under the grid: `12 h 40 min · 9 documents` in sans `--text-xs` `--muted`. It's facts only.

**Day detail** (a reserved 132px area under the grid, scrolling inside; the grid never moves)
- Rows per document read that day: the title in serif `--text-sm` with a middle ellipsis, `14:05–14:48 · 38 min · 12 pages` in tabular `--quiet`.
- A click opens the document at its last position. **Enter** in the grid focuses the detail list.
- An empty day reads *No reading recorded*.

**Keyboard and accessibility:** `role="grid"` with `aria-selected`. Arrow keys move by day, **Page Up / Page Down** by month, and **Home / End** to the week's start and end. Each cell's accessible name reads `Tuesday 17 December, 38 minutes, 2 documents`.

**Week start:** `new Intl.Locale(locale).getWeekInfo?.().firstDay`, falling back to Monday for zh-CN and the locale's region rule for en.

**Data:** device-local `ReadingSession.byDay`. It follows *Include reading statistics* for backups as today. An empty history shows the `spot-almanac` art and *Reading time appears here as you read*.

**Motion:** switching months slides the grid 12px in the direction of travel and cross-fades over `--dur-3` (`--ease-standard`). Dots don't animate on their own. Reduced motion: an instant swap.

**Command:** `reading_activity(from, to)` (read; device-local; visible call in Phase 25).

### W7 · Library ↔ reader transitions (G6, D12)

The existing `deskCommit` (App.tsx) is extended. It already names a `.recent-thumb[data-document-id]` source and the current page `lexipdf-doc-hero`, and plays over `--dur-4` with `--ease-standard`.

1. **Spine source (shelf view).**
   - Stage 1, before the transition: the spine pulls 8px up and 2px out (`translate`) over 120ms with `--ease-enter`.
   - Stage 2: the View Transition morphs the spine's box into the page's box. The old snapshot (the spine) fades out over the first 40% and the new one (the page) fades in from 30%, so the rotated title never stretches visibly.
2. **Title continuity.** In List and Grid, the card's serif title gets `view-transition-name: lexipdf-doc-title`, paired with the top-bar title. They morph together with the hero. If either is missing (top bar hidden in focus mode), only the hero runs.
3. **Reverse on close.** Closing the active document's tab back to the Library (the last tab, or *Back to Library*) morphs the current page into its card or spine **if it's visible in the Library viewport after layout**, otherwise a plain fade. The book lands back on the shelf with a 4px settle (`m-settle`).
4. **Edge cases.**
   - A page that isn't rendered within 200ms isn't named (plain fade, no waiting).
   - The transition is aborted if the reader acts during it (`abortActiveViewTransition`, as for themes).
   - There's no View Transition in browsers without support (the activation is immediate).
5. **Reduced motion and *Small touches* off:** no transition, immediate activation, as today.
6. **Budget:** ≤ 120ms pre-step plus ≤ 360ms morph. No extra `PdfPage` render (the target is the page the reader would have seen anyway).

---

## 5. Design assets (`design/phase29/`)

| Asset | Kind | Use |
| --- | --- | --- |
| `icons/svg/on-desk.svg` | Icon | *On your desk*: peek row, bibliography marks |
| `icons/svg/cites.svg` | Icon | Connections float, palette |
| `icons/svg/desk-layout.svg` | Icon | Desk layouts in menus and the palette |
| `icons/svg/shelf-view.svg` | Icon (reference: lucide `LibraryBig` ships; this drawing is the fallback if the owner prefers ours) | View switch |
| `assets/artwork/spot-almanac.svg` | Spot 160 × 120 | Empty calendar |
| `assets/artwork/spot-connections.svg` | Spot 160 × 120 | Connections float when a paper has none (*None of your papers cite this one yet*) |
| `assets/artwork/spot-layouts.svg` | Spot 160 × 120 | Layouts float when empty |
| `assets/animated/anim-thread.svg` | Animated (m-draw) | The thread drawing's motion reference |
| `tokens/phase29.next.css` | Tokens | `--calendar-ink` and the paper stocks `--stock-cream`/`-buff`/`-stone` per theme, high contrast (stocks fall back to ivory), forced colours |
| `tokens/contrast.md` | Report | Generated by `tools/contrast.py`: spine, label, laid-paper, gauge, pin, shelf-mark and stock (hue and contrast) and calendar checks in three themes (48 of 48 pass) |
| `glyphs/spine-anatomy.svg` | Reference drawing | The spine's parts with measurements, the ghost, and the shelf |
| `motion/phase29.next.css` | Motion | Spine lift, settle, pre-step, calendar slide, thread draw, transition pseudo-elements |
| `mockups/index.html` | Board | Every important state in three themes |

---

## 6. Performance and resource budgets

| Budget | Limit | Measured by |
| --- | --- | --- |
| First-load JS | **+512 B** (Library header button wiring, palette entries) | `phase6Pwa.test.ts` guard |
| Entry CSS | **0 B** (the new View Transition rules live in the Library chunk; for reader → Library, `deskCommit` waits for that chunk before the snapshot) | `phase17Details.test.tsx` guard |
| Library chunk | +12 kB gzip (shelf, calendar, connections float, layouts float) | build report |
| Links worker chunk | ≤ 10 kB gzip, lazy | build report |
| Extraction | ≤ 120ms CPU per 30-page paper, in the worker; main-thread slices ≤ 8ms (`INDEX_SLICE_MS`) | perf test |
| Matching | ≤ 60ms for 500 documents × 60 references, in the worker | `LEXIPDF_PERF=1` |
| Storage | `paperLinks` ≤ 48 KB per document (typically about 10 KB) | unit test |
| Shelf | 500 books: first render ≤ 40ms, 60 fps scroll, no images | perf test plus trace |
| Calendar | Month model ≤ 5ms over 5,000 sessions | perf test |
| Layout restore | Active pane first; other panes wait for its first page paint; no `PdfPage` renders beyond a normal open per pane | render counters |
| Transitions | Pre-step ≤ 120ms, morph ≤ 360ms, 0 extra `PdfPage` renders | render counters plus trace |
| Layout shift | 0 for the connections row, chips, floats, calendar detail and shelf hover | `layout-shift` observer |

---

## 7. Work packages, dependencies and order

The delegation package is in [`design/phase29/`](../design/phase29/): [`brief.md`](../design/phase29/brief.md)
(rulings R1–R27, rules, budgets), [`work-orders.md`](../design/phase29/work-orders.md) (WP0–WP10) and
[`delegation.md`](../design/phase29/delegation.md) (order, branches, prompts). Where this plan and the brief
disagree, the brief wins.

| WP | Content | Depends on | Size | Wave |
| --- | --- | --- | --- | --- |
| WP0 | Strings, `icons/desk.tsx`, guards (no network in `core/links`, no AI imports, no colour literal in `shelf.css`, no streak words), and a **fixture library**: `tools/make-library.mjs` generates 12 small PDFs that cite each other by DOI, arXiv and title only, in numbered and author-year styles, plus one ambiguous pair and one duplicate, with an expected-connections table | Phase 28 merged | M | 1 |
| WP1 | `phase29Contracts.ts`, IndexedDB v6 + `paperLinks`, `DeskLayout` records + sync and backup plumbing, the `shelf` switch (brief R1, not `view: 'shelf'`), `openBeside`, the save key, command descriptors, every slot and stub | Phase 28 merged | L | 1 |
| WP2 | Identity and reference extraction in the indexer stage and the worker (**W1** part 1) | WP0, WP1 | M | 2 |
| WP6 | Desk layouts: serializer, dialog, menus, palette, Layouts float, reload restore (**W4**) | WP0, WP1 | L | 2 |
| WP7 | Shelf view, spines, shelf marks (**W5**) | WP0, WP1 | L | 2 |
| WP8 | Reading calendar (**W6**) | WP0, WP1 | M | 2 |
| WP3 | Matching, `linksClient`, `useConnections` (**W1** part 2) | WP2 | M | 3 |
| WP9 | Transitions: spine source, title pair, reverse (**W7**) | WP7 | S | 3 |
| WP4 | Peek ledger row, bibliography desk marks, Open / Open beside (**W2**) | WP3 | M | 4 |
| WP5 | About line, Connections float with the thread drawing, Library counts and filter chip (**W3**) | WP3 | M | 4 |
| WP10 | Release: 0.17.0, What's New, style guide v2.0 (§2.4 a row for page flags, §9.7 surfaces, §10.15 Library, §12 motion), guard ratchets, resolution note | all | M | 5 |

**Parallelism:** WP0 and WP1 run together. WP2, WP6, WP7 and WP8 run in parallel after them. WP3 and WP9 follow
(WP3 after WP2, WP9 after WP7). WP4 and WP5 run in parallel after WP3.

**Conflict hot spots:** `LibraryView.tsx`, `LibraryCard.tsx`, the Windows menu, `PaperOverview.tsx`,
`LedgerRow.tsx` and `PdfViewer.tsx` get slots and mounts from WP1 only; later work packages fill their own stub
components. `App.tsx` `deskCommit` is WP9 only. `useReaderStore.tsx`: WP1 adds the actions, then WP6 changes only
the session code. `Spine.tsx`: WP7, then WP9 adds two attributes.

---

## 8. Acceptance criteria

1. **Connections.**
   - On the fixture library every DOI, arXiv and title citation is found.
   - The ambiguous pair produces no link, and the duplicate points at one target.
   - No link appears for a title shorter than the minimum.
   - No network request is made (guard test with a fetch spy).
2. **Peek row.**
   - Hovering a matched `[n]` shows *On your desk* with the right paper and progress.
   - **Open** lands at the reader's last position in that paper.
   - **Open beside** creates a vertical split (or replaces the least recently focused pane at four).
   - *Matched by title* appears only for `title` confidence.
3. **Bibliography marks** appear only beside matched entries, only in the gutter, never overlap margin notes or ticks, and hide with margin notes `Off`.
4. **Relationships.**
   - The About line counts match the graph.
   - The Connections float lists both directions with working Open and Open beside, and the thread drawing caps at 6 per side.
   - The Library count and *Show connections* filter work in all three views.
5. **Layouts.**
   - Save, open, update, rename, reorder, duplicate and remove work, with Undo.
   - Opening restores ratios, fit modes, positions (reading-line accurate within 8px), placeholders and panels.
   - A missing document gives the reattach pane.
   - Layouts sync and merge with tombstones, and survive a backup round-trip.
   - **A reload restores splits and positions.**
6. **Shelf.**
   - Spines follow the anatomy (width and height from pages, paper stock from the id, laid paper, bands, vertical bilingual titles, year label, ink gauge, finished check, pin in the label rule, page flags, ghost without texture).
   - A document keeps its stock across sorts, reloads and locales; flags match its highlight colours and counts.
   - Shelf marks match the sort for every sort that has them, and their row is reserved.
   - Keyboard grid navigation, selection, drag to a collection and reattach drops work.
   - The first-visit settle plays once.
   - At ≤ 760px a stored `shelf` shows List.
7. **Consistency and contrast.**
   - The shelf adds no hue: its only new tokens are the three generated paper stocks, each checked as a warm neutral (hue 40–50°). A guard test fails on any colour literal in `shelf.css`; flag colours come only from `annotationColors`.
   - Every pair in the generated report passes in Paper, Sepia and Dark (spine title on the darkest laid line of every stock ≥ 4.5:1, year ≥ 4.5:1, gauge on every stock and pin ≥ 3:1).
   - High contrast removes the laid paper and sets every stock to ivory; forced colours draw spines and labels with `CanvasText` outlines.
8. **Calendar.**
   - The month grid has the right week start for en and zh-CN, dot steps match the minutes, today has its ring, and days after today are dimmed.
   - The day detail lists the day's documents and opens them.
   - No streak, count of consecutive days or year view exists anywhere (guard on strings).
9. **Transitions.**
   - Spine → page, card → page with the title pair, and page → card or spine on close all work in Chromium.
   - They're immediate without View Transition support, under reduced motion and with *Small touches* off.
   - No extra `PdfPage` renders occur.
10. **Budgets.** Every limit in §6 holds, recorded in the WP10 evidence.

---

## 9. Tests

| Area | Tests |
| --- | --- |
| Pure | `normalize` (Unicode titles, ligatures, hyphenation, DOI and arXiv forms), `references` (numbered, author-year, mixed, multi-column bibliographies from the fixture), `match` (exact, title, ambiguity, duplicates, year check), `serialize` (round-trip of every split shape, invalid ratios, > 4 leaves rejected), `deskLayouts` merge, `shelfMarks` (every sort, pinned rows, CJK initials), `stockOf` (stable, spread over 1,000 UUIDs within ±5% per stock), card `colors` tally, `month` (week starts, DST and midnight crossing via `byDay`, empty months) |
| Components | Ledger row states, desk marks layout with notes and ticks, Connections float, layout dialog diagram, Layouts float, shelf keyboard grid, spine states, shelf marks, calendar grid and detail |
| Integration | Fixture library indexed end to end → graph → peek row → Open beside. Layout save → reload → restore. Backup round-trip with layouts |
| Guards | No `fetch` / `XMLHttpRequest` in `core/links`; no AI imports in `core/commands`; budgets; IndexedDB v6 upgrade from v5 with data intact; zero added `PdfPage` renders for layouts and transitions |
| Browser evidence | Every kit state in three themes; a trace of a 500-book shelf scroll; transition recordings (normal, Slow ×4, reduced) |

---

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| Page flags read as decoration or as clay accents | Flags use only the reader's own annotation colours, at most three, 5px wide, behind the head; counts in the tooltip. Ribbons stay bookmarks; clay stays the pin |
| Bibliography parsing varies wildly | The strict matching rule (D2), drops on ambiguity, the fixture library with numbered and author-year styles, and the algorithm version for safe improvement later. A missed link costs little. A wrong link costs trust, so precision wins |
| A false link by title (two papers with the same generic title) | The minimum title length, the year check, the ambiguity drop, and the *matched by title* note |
| The IndexedDB v6 upgrade | Only a new store. The upgrade is tested from a v5 database with every store populated |
| The shelf drifts from the Library's look over time | Spines reuse card tokens plus three generated warm-neutral stocks, and the kit's anatomy maps every part to an existing drawing (`library-shelf.svg`, `spine-label.svg`, the Settings laid paper). A guard test forbids colour literals in `shelf.css` |
| Layout restore on a device without the files | Not-on-this-device panes with reattach. Restore never fails as a whole |
| View Transition quirks with a rotated spine snapshot | The two-stage fade design, a skip when the target isn't ready, and immediate activation as a fallback |

---

## 11. Non-goals

- Any network lookup for references (Crossref, Semantic Scholar, OpenAlex). Phase 24's click-only links stay as they are.
- A full citation graph visualization for the whole Library (a force-directed graph looks impressive but reads poorly). The thread drawing is per paper.
- Detecting duplicates beyond treating same-DOI files as one target.
- Syncing connections or the calendar.
- Year-in-review, streaks, totals beyond a month, and badges.
- Touch-first shelf interactions.

---

## 12. What the AI agent gets later

| Command | Effect | Later use |
| --- | --- | --- |
| `identify_paper`, `related_on_desk` | read | "Which papers on my desk cite this one?" and "Compare with the paper it builds on", answered from local data, with a visible call (Phase 25 rules) |
| `open_beside`, `open_layout` | navigate | "Put the two method sections side by side", with the Phase 25 navigate policy (automatic only when asked and the reader hasn't moved) |
| `list_layouts`, `save_layout` | read / write | The assistant can offer to save the arrangement it just made, as a Phase 27 proposal |
| `list_collections`, `assign_collection` | read / write | Organizing proposals (*file these 6 under "Thesis"*), Phase 27 |
| `reading_activity` | read | "What did I read last week?", device-local and visible |

None of these needs an AI service, and none of them imports AI code.

---

## Appendix A · Key strings (excerpt; WP0 writes the full table)

| Key | English | 简体中文 |
| --- | --- | --- |
| `links.onDesk` | On your desk | 已在你的书桌上 |
| `links.matchedByTitle` | Matched by title | 按标题匹配 |
| `links.open` | Open | 打开 |
| `links.openBeside` | Open beside | 在旁边打开 |
| `links.notHere` | Not on this device | 不在这台设备上 |
| `links.aboutLine` | On your desk · Cites {cites} · Cited by {citedBy} | 书桌上 · 引用 {cites} 篇 · 被引 {citedBy} 篇 |
| `links.cites` | Cites ({count}) | 引用（{count}） |
| `links.citedBy` | Cited by ({count}) | 被引（{count}） |
| `links.none` | None of your papers cite this one yet | 你的文献里还没有引用这篇的 |
| `links.filterChip` | Connected to: {title} | 相关：{title} |
| `layouts.save` | Save layout… | 保存书桌布局… |
| `layouts.update` | Update “{name}” | 更新“{name}” |
| `layouts.positions` | Remember reading positions | 记住阅读位置 |
| `layouts.opened` | Opened {name} | 已打开 {name} |
| `layouts.title` | Desk layouts | 书桌布局 |
| `shelf.view` | Shelf | 书架 |
| `shelf.pages` | {count} p | {count} 页 |
| `shelf.mark.pinned` | Pinned | 已置顶 |
| `shelf.mark.today` | Today | 今天 |
| `shelf.mark.week` | This week | 本周 |
| `shelf.mark.month` | Earlier in {month} | {month}早些时候 |
| `shelf.mark.range` | {from} – {to} | {from} – {to} |
| `calendar.title` | Reading log | 阅读记录 |
| `calendar.month` | {hours} · {count} documents | {hours} · {count} 篇文档 |
| `calendar.noneDay` | No reading recorded | 这天没有阅读记录 |
| `calendar.empty` | Reading time appears here as you read | 开始阅读后，这里会记下你的阅读时间 |
| `calendar.allReading` | All reading | 全部阅读记录 |
