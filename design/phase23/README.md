**Implemented in v0.14.0**

# Phase 23 · A library that remembers · design assets

Every icon, glyph, drawing, token, component style and motion that Phase 23 needs, drawn and specified ahead of
implementation. The plan is [plans/23-phase23-library-and-desk-search.md](../../plans/23-phase23-library-and-desk-search.md);
work items W0–W3 below refer to it. Rules come from [design/STYLE_GUIDE.md](../STYLE_GUIDE.md) (§7 icons, §9
illustration, §12 motion, §14 contrast, §16 assets) and the Phase 16–22 kits. Nothing here ships as is: files are
either exported by a script or folded into the named `src/` file during integration.

**Implementing it:** read [brief.md](brief.md) first. It turns the plan and this kit into work orders
([work-orders.md](work-orders.md)), and its rulings (§2) settle where the plan, the kit and the code disagree.
[delegation.md](delegation.md) says who does what, in which order. Every string is in [copy/strings.md](copy/strings.md).

**Open the board:** start the `phase17-board` preview (repository root on port 5299), then go to
<http://127.0.0.1:5299/design/phase23/mockups/index.html>. It uses the real `tokens.css`, `motion.css`, `app.css`,
`ornaments.css`, `EmptyIllustrations.css` and `CommandPalette.css` with this kit's CSS on top. Its sections:
- **Screens:** fifteen full screens rendered at a real window width (1440, 1024 or 760), so the kit's media queries
  apply, in Paper, Sepia or Dark and in English or Chinese.
- **Icons**, **Glyphs and art**, **Motion:** each item in all three themes.
- **Contrast:** the generated table.

The header toggles are **Slow ×4** (stretches the motion tokens so you can judge easing) and **Reduced motion** (sets
`html[data-motion="reduced"]`). Replay buttons run each motion again.

## 1. Contents

```
design/phase23/
├── README.md                     this file: how to use the kit
├── brief.md · work-orders.md · delegation.md      implementation brief, work packages, hand-out guide
├── manifest.json                 machine-readable list: file → src/ target, work order, placement
├── copy/strings.md               every new en / zh-CN string (155 keys)
├── icons/
│   ├── icons.mjs                 source: 7 lucide IconNodes with zh/en names and uses
│   ├── svg/*.svg                 generated, one per icon
│   └── LexiIconsPhase23.tsx      generated, /*#__PURE__*/ createLucideIcon exports for src/components/icons/index.tsx
├── assets/
│   ├── glyphs/                   pin-lozenge (ships), ghost-thumb (reference only)
│   ├── artwork/                  empty-collection, spot-text-index (160 × 120)
│   └── animated/                 anim-library-shelf (the Phase 18 hero, animated; embedded m-* classes)
├── tokens/
│   ├── phase23.next.css          interface tokens per theme, high contrast, forced colours
│   └── contrast.md / .json       generated contrast report (69 pairs, all pass)
├── motion/
│   ├── phase23.next.css          every Phase 23 animation, with reduced-motion fallbacks
│   └── existing-keyframes.board.css   board-only copies of float-rise / float-away (don't ship)
├── components/
│   ├── desk-link.next.css        the desk's "Library · 23 →" link and the "N more" line
│   ├── library-view.next.css     header, hero slot, panel, toolbar, selection bar, list / grid, empty, narrow
│   ├── library-card.next.css     card, pin, menu reveal, ghost card, drop crops, Collections… and Reading log popovers
│   ├── collection-tabs.next.css  IndexTabs with counts, scrolling, drop rule, inline new-collection field
│   └── desk-search.next.css      Part A: palette scopes and wide mode. Part B: groups, rows, preview, states
├── mockups/
│   ├── index.html · board.css · board.js    the review board
│   └── frame.html · frame.css · frame.js    one full screen per URL (?scene=&theme=&locale=)
├── tools/
│   ├── build-icons.mjs           icons.mjs → svg/ + LexiIconsPhase23.tsx
│   ├── build-assets.py           draws assets/ (edit art here, not in the SVGs)
│   ├── contrast.py               checks every Phase 23 colour pair; fails on a miss
│   └── export-to-app.mjs         cleans art for src/ (preview into export/ by default; --to-app writes src/)
└── export/                       generated preview of what --to-app writes
```

Regenerate after any change, from the repository root:

```bash
node design/phase23/tools/build-icons.mjs
```

```bash
python3 design/phase23/tools/build-assets.py
```

```bash
python3 design/phase23/tools/contrast.py
```

```bash
node design/phase23/tools/export-to-app.mjs
```

The export writes `export/` by default. WP0 runs it once with `--to-app` (brief §4.11).

## 2. Assets

### 2.1 Icons (24 grid, stroke 1.75, round caps and joins, no fills)

| Export | en · zh | Where | Size |
| --- | --- | --- | --- |
| `PinMark` | Pin · 置顶 | Card menu *Pin* / *Unpin*; the Pinned tab; the selection bar | 16 |
| `Collections` | Collections · 分组 | Card menu *Collections…*; the selection bar; palette *Library › …* rows | 16 |
| `KeepOnDevice` | Keep on this device · 保留在本机 | Card menu (checked item); the card's *Kept on this device* note | 16 (14 in the note) |
| `NotOnDevice` | Not on this device · 不在本机 | The *Not on this device* filter; uncached search rows; the search preview | 16 |
| `ReadingLog` | Reading log · 阅读记录 | Card menu *Reading log*; the log's heading | 16 |
| `DeskSearch` | Search the desk · 全桌搜索 | Palette command *Search everything*; the shortcuts reference | 16 |
| `TextIndex` | Full-text index · 全文索引 | Settings › Reading › Search index; the full-text group's lead icon | 16 |

Lucide icons used as they are: `LibraryBig` (palette *Open library*), `LayoutGrid` / `List` (view toggle),
`ArrowUpDown` (sort), `Ellipsis` (card menu), `Plus` (new collection), `Columns2` (open in split), `Check` (finished
mark and checked items), `X` (clear). Always `currentColor`, `--icon-sm` (16) in menus, chips and rows, `--icon-md`
(20) in the header. No stars. `Sparkles` is AI only, and nothing here is AI.

### 2.2 Glyphs (small marks inside components)

| File | Size | Colour | Placement | Rule |
| --- | --- | --- | --- | --- |
| `glyphs/pin-lozenge.svg` → `ornaments/art/pin-lozenge.svg` | 10 × 10 | `--pin-ink` (clay) | List: in the 16px column beside ⋯. Grid: the card's top-left corner | The card's **one** clay mark. Not a ribbon (bookmarks) and not a pushpin (pinned peeks). `aria-hidden`; the card's name carries `library.pinnedAria` |
| `glyphs/ghost-thumb.svg` | 40 × 52 | — | Reference only: the ghost thumbnail is built in CSS from the real `.recent-thumb` (dashed back sheet, hatched front) | Not exported |

### 2.3 Artwork (margin drawings: 1.5px line, one clay touch, ground shadow)

| File | Shown at | Placement | Trigger |
| --- | --- | --- | --- |
| `artwork/empty-collection.svg` → `EmptyCollectionIllustration` | 132 × 99 | The Library panel when a collection tab is empty | Always, `still` (it's an empty state) |
| `artwork/spot-text-index.svg` → `ornaments/art/spot-text-index.svg` | 120 × 90 | Settings › Reading › Search index, above the switch | Always, `still` |
| Phase 18 `loop-writing` (existing) | 16 | The full-text group header while indexing | Loops only while work runs |

One drawing per view (style guide §9): the Library's All tab has the hero, a collection tab has at most the empty
drawing, and nothing is ever drawn in a list row or on a PDF page.

### 2.4 Animated

| File | Shown at | Placement | Plays |
| --- | --- | --- | --- |
| `animated/anim-library-shelf.svg` → `ornaments/art/library-shelf.svg` | 640 × 240 slot | The Library hero, All tab, ≥ 760px, ≥ 1 document | **Once ever**, the first time the Library opens with ≥ 3 documents (ornament memory `library-shelf`). Every other mount passes `still`. Reduced motion: the finished drawing at once |

Sequence (≈ 840 ms, `m-*` classes with `--i` beats): the shelf grows (`m-grow-x`, i 0) and its legs fade in; the
upright books rise left to right in five beats (`m-rise`, i 1–5), with the leaning one settling (`m-settle`); the stack
drops in (`m-drop`, i 1–4) and its note fades (i 5); the clay volume drops last (`m-drop`, i 6). It's drawn from the
Phase 18 `hero-library-shelf` geometry, so the last frame **is** the hero. It supersedes Phase 18's
`anim-shelf-arrange` (brief R4).

## 3. Motion

Every rule is in `motion/phase23.next.css`, on tokens only, with its reduced-motion block. Copy each block into the
file named in its header (brief §4.5). Reused, not redefined: `float-rise` / `float-away` (app.css), `useFlipItems`
and `useSlidingIndicator` (`src/utils/slidingIndicator.ts`), `RollingDigits`, `DropZoneArt` (`.drop-crop`,
`.drop-hatch`), the `m-*` ornament motions, and the desk → reader View Transition (brief R5).

| Element | Selector / API | Trigger | Motion | Reduced |
| --- | --- | --- | --- | --- |
| Desk ↔ Library | `.library-view[data-state="entering"]`, `.welcome-shell[data-state="entering"]` | Library link, **L**, palette; ← Desk or Esc | fade in · `--dur-3` · `--ease-standard`; the outgoing view is removed at once | At once |
| Hero slot | `.library-hero` | View opens | fade · `--dur-3` | At once |
| Desk link arrow | `.library-link-arrow` | Hover / focus | translateX 2px · `--dur-1` | No movement |
| Pin | `.library-pin[data-state="setting"]` | P, menu, selection bar | scale .4 → 1, rotate −45° → 0, fade · `--dur-3` · `--ease-enter` | Appears |
| Unpin | `.library-pin[data-state="leaving"]` | Same | scale → .6, fade · `--dur-2` × exit · `--ease-exit`; remove on `animationend` | Gone at once |
| Card reflow | `useFlipItems(listRef, order, 2, true)` | Sort, filter, pin | staying cards translate · `--dur-2`; new ones rise; leaving ones are removed at once (R9) | Jumps |
| Removal (Undo pending) | `.library-card[data-state="leaving"]` | Delete, menu *Remove*, desk ✕ | `float-away` · `--dur-2` × exit | Gone at once |
| Ghost gets its file back | `.library-card[data-state="reattached"] .library-thumb-hatch` | Hash match | hatch fades · `--dur-3` · `--ease-exit` | Gone at once |
| Selection bar | `.library-selection-bar` | First selection | fade in · `--dur-2`; the toolbar swaps out at once | At once |
| Drop rule on a tab | `.collection-tab[data-drop="valid"] .collection-tab-drop` | Valid `dragenter` | opacity · `--dur-1` | Same (an opacity step) |
| New collection field | `.collection-tab-new[data-state="entering"]` | **+** | clip-path unroll left → right · `--dur-2` · `--ease-enter` | Appears |
| Reading log rows | `.reading-log-rows[data-state="entering"]` | Log opens (popover uses the app's presence) | clip-path unroll down · `--dur-3` · `--ease-enter` | Appears |
| Scope change | `.palette-results[data-scope-changed]` | Tab, click | width swaps at once; indicator slides (duration 2); list fades · `--dur-2` | Swaps |
| Show all | `.desk-row[data-state="entering"]` | *Show all N* | `float-rise` · `--dur-2` · delay `--row-index` × `--stagger` (index ≤ 5) | Appears |
| Preview settles | `.desk-preview-body[data-state="ready"]` | Selection still for 120 ms | fade · `--dur-2` · `--ease-standard` | Appears |
| Drop on a ghost card | `DropZoneArt` inside `.library-card-crops` | PDF `dragenter` | the desk's O4 crop marks, once per drag-enter | Hatch only |

## 4. Tokens and contrast

`tokens/phase23.next.css` adds interface tokens on `.app-shell` for Paper, Sepia and Dark. Almost all alias existing
tokens: the Library is the welcome desk's paper and ink, not a new palette. New values are only the ghost card's
sheet at 55 % (`--ghost-card-bg`), the selection wash (`--library-selected`) and the ghost hatch ink.

| Group | Tokens | Notes |
| --- | --- | --- |
| Cards | `--library-card-bg/-hover`, `--library-selected`, `--library-title-ink`, `--library-meta-ink`, `--library-count-ink`, `--library-count-ink-washed` | Counts use `--quiet`, switching to `--muted` on a hovered or selected card, where `--quiet` would miss 4.5:1 |
| Pin, ghost, kept | `--pin-ink`, `--ghost-card-bg`, `--ghost-hatch-ink`, `--ghost-strip-ink`, `--ghost-sheet-edge`, `--kept-ink` | The thumbnail hatch is a fixed warm brown (the drawn sheet is light in every theme); the palette strip follows the theme |
| Tabs and link | `--tab-ink`, `--tab-current-ink`, `--tab-count-ink`, `--tab-drop-rule`, `--library-link-ink/-hover` | The drop rule is clay (a reader action) |
| Reading log | `--log-rule`, `--log-dot` | |
| Search | `--search-mark-bg` (= `--pdf-match`), `--search-mark-ink`, `--folio-chip-bg/-ink`, `--your-note-ink`, `--preview-bg`, `--index-status-ink` | Folio chip and Dark index status use `--muted` for 4.5:1 |

High contrast (`prefers-contrast: more`) gives ghost cards the full sheet, darkens both hatch inks and uses `--hover`
for the selection wash. Forced colours set the pin to `CanvasText`, the drop rule to `Highlight` and search marks to
`Mark` / `MarkText`.

`python3 design/phase23/tools/contrast.py` checks **69 pairs** (text 4.5:1, meaningful marks 3:1) and writes
`tokens/contrast.md` and `.json`. Values in it mirror the token file: change both together.

## 5. Components (where the CSS goes, and what the markup is)

Each `components/*.next.css` begins with its target file and a markup contract comment. Fold it in unchanged
(selectors and token names stay the same, so the board and the app stay comparable).

| Kit file | Target in `src/` | Owner | Lazy? |
| --- | --- | --- | --- |
| `desk-link.next.css` | `src/styles/app.css` | WP6 | No (entry, ≤ 896 B) |
| `library-view.next.css` | `src/components/library/library.css` | WP6 | Yes |
| `library-card.next.css` (card, pin, ghost, menu, Reading log) | `src/components/library/library.css` | WP6 | Yes |
| `library-card.next.css` (`.library-card-crops`) | `src/components/library/LibraryCardDrop.css` | WP8 | Yes |
| `library-card.next.css` (`.collections-popover`) + `collection-tabs.next.css` | `src/components/library/CollectionTabs.css` | WP7 | Yes |
| `desk-search.next.css` Part A | `src/components/layout/CommandPalette.css` | WP9 | Yes (palette chunk) |
| `desk-search.next.css` Part B | `src/components/layout/deskSearch.css` | WP9 | Yes |
| export `ornaments/motifs/crosshatch.css` | `src/components/ornaments/motifs/crosshatch.css` | WP0 | Yes: imported by `library.css`'s owner (ghost cards) and `deskSearch.css`'s owner (preview strip) |

**Screens on the board** (`mockups/frame.html?scene=…`). Use them for every board-vs-app comparison:

| Scene | Shows | Work order |
| --- | --- | --- |
| `desk` | Desk with the Library link | WP6 |
| `library` · `library-grid` · `library-search` · `library-select` · `library-log` · `library-empty` | The Library: list with hero, grid on a collection, content matches, selection with the Collections… popover, reading log, empty collection | WP6 (WP7 for the popover) |
| `library-tabs` | Drop rule on a tab and the new-collection field | WP7 |
| `library-ghost` | *Not on this device* pressed, cache use, a PDF over a ghost card | WP6, WP8 |
| `palette-commands` · `palette-everything` · `palette-expanded` · `palette-ghost` · `palette-empty` · `palette-recent` | The palette in each state | WP9 |

## 6. Integration checklist (per work order)

- **WP0:** icons appended with `/*#__PURE__*/`; `export-to-app.mjs --to-app` run; `EmptyCollectionIllustration` pasted
  and the `.txt` deleted; tokens folded into `tokens.css` (≤ 1,792 B); strings added; `phase23Assets` and
  `phase23Guards` written; `contrast.py` passes.
- **WP6:** `desk-link` → `app.css`; `library-view` + `library-card` (minus the WP7 and WP8 blocks) → `library.css`;
  hero via `<Ornament svg={libraryShelf} name="library-shelf" still={hasSeen('library-shelf') || count < 3} />`;
  `crosshatch.css` imported by `library.css`'s component; motion blocks for the view, cards and the log copied with
  their reduced-motion blocks.
- **WP7:** `collection-tabs` + `.collections-popover` → `CollectionTabs.css`, with the tab motion blocks.
- **WP8:** `.library-card-crops` → `LibraryCardDrop.css`; `DropZoneArt` reused, not copied.
- **WP9:** Part A → `CommandPalette.css`, Part B → `deskSearch.css`, with the palette motion blocks; `crosshatch.css`
  imported by `DeskSearchResults.tsx`.
- **WP11:** this README marked implemented; the style guide gains §§ for the Library card, collection tabs, palette
  scopes, the pin lozenge and crosshatch's home (v1.7).

## 7. Design decisions made while drawing

- **Rows on the desk, cards in the Library.** The desk keeps its calm rows (brief R1). The Library's cards are rows
  too in list view, 76px tall, but carry a counts line and the pin. Grid view is for recognising documents by shape.
- **The thumbnail is the drawn sheet.** There are no real page thumbnails. Cards reuse `.recent-thumb`, which also
  keeps the desk → reader View Transition (R5) for free.
- **A lozenge for pins.** The shape is new to the app and means one thing. It's 10px, clay, and the card's only clay
  mark. The finished check is ink (R7).
- **Ghosts are flat, not faded text.** A ghost card is the sheet at 55 % with a dashed back sheet and a hatched front.
  Its title keeps full contrast, so it reads as "not here", not "disabled".
- **Crosshatch has one meaning:** a file that isn't on this device. It appears on ghost thumbnails, in the search
  preview's strip, and nowhere else (R31).
- **The palette grows only in desk scopes,** at once, never animated. *Commands* stays exactly as it was (R21).
- **Your words first, in type as well as rank.** Snippets are serif (content). *your note:* is the accent ink. Folios
  are small sans chips that never compete with the text.
- **Search marks aren't clay.** They use the page's own search colour (`--pdf-match`), so a match looks the same in
  the palette as on the page.

## 8. Not in this kit

- A frame strip for the card → reader transition: the existing desk transition is reused (R5).
- Real page thumbnails, cover art or colours per collection.
- *Cite this paper* (Phase 24), smart collections, saved searches.
- Any sound, and anything for `android-port/`.
