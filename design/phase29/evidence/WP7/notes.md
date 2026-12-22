# WP7 · The shelf

2026-12-22. Built on `phase29-desk` at d0fad1f (WP0–WP2, the review fixes, WP8, WP6). The Library can stand its documents on
shelves as spines, with the keyboard, selection, menu, drag and reattach of the list.

## Deviations

| Brief, plan or kit | Implementation | Reason |
| --- | --- | --- |
| A selected spine has only the card's tint | The tint and a hairline ink edge | The tint turns ivory paper (`#fdfcf9`) into almost exactly stone (`#ece8df`), so a selected book looked like an unselected one |
| A shelf that starts with pinned books reads *Pinned* | It reads *Pinned* when every book on it is pinned, otherwise *Pinned – November* | A 984px shelf holds about 24 books, and two pins named all of them |
| Ghost edge in `--ghost-sheet-edge` | `--strong-line`, as on the ghost's label | The token has no Dark value, so the edge couldn't be seen there |
| Stock block copied as generated, in hex | The same values as `rgb()` | The Phase 28 guard allows hex only in `tokens.css`. `phase29Spine` compares both files |
| High contrast sets every stock to ivory | The selector also names `[data-theme]` | The kit's rule loses to its own Sepia and Dark rules |
| `block-size` of two lines for wide spines | `-webkit-line-clamp: 2`, with 4px kept for the gauge | A cut title had no ellipsis, a one-line title sat off centre, and at 40px the text touched the gauge |
| `--space-8` for the mark's 32px | `--space-7` | `--space-8` is 40px |
| The shelf chunk behind `lazy` and `Suspense` | `LibraryView` loads it itself | React holds a reveal back for 300 ms: 344 ms to the first book, now about 50. If the file can't load, the list stays |
| Tooltip through `TooltipHost` as it was | `TipSpec` has an optional `title`: a serif label, no `aria-describedby` twin | The spine's own name already says all of it |
| *Space toggles in selection mode* | Space always toggles, as in the list | Otherwise the keyboard can't start a selection |

Files of other orders changed: `LibraryView`, `LibraryCardDrop` (accepts `.spine`), `CacheNotices` (hands the reader's
`patchDocumentMeta` to `assign_collection`), `libraryView.ts` (`shelf` in the route, for `show_shelf`), `TooltipView`,
`tooltip.css`, `phase28Contracts.ts`.

Two guards changed. `phase15MotionTokens` skips the stock block in `shelf.css`, which R2 places there. `phase29Guards` accepts
`rgb(var(--annotation-rgb))`, which R3 requires.

A spine shows the file's name without *.pdf*, as cards and the Name sort do. The tooltip has the paper's title when it is known.
The label's year comes from the saved citation, then from the identity the indexer found.

## Acceptance

Electron 43, 1280 × 900. Speed is from the production build with 500 seeded books on 25 shelves, none stored on the device, which
is the costlier case (each ghost carries a drop target).

| Check | Result |
| --- | --- |
| First render ≤ 40 ms | 26 to 41 ms from the click to finished layout, reopening. The first time in a session 51 and 68 ms, which includes loading the file and reading the first years |
| 60 fps scroll | 124 frames in 2 s, median 16.7 ms, longest 16.8 (`shelf-trace.png`). One of three recorded runs had a single 33 ms frame |
| Hover ≤ 1 ms | **1.0 ms without the tooltip, 1.2 ms with it**, sweeping over 40 books. The first figure includes the lift's own frames |
| Layout shift | None when switching to the shelf. The 0.0156 at load is the welcome screen's and is the same with the list |
| Mark row | 32px in every sort, empty for *Time* and *Due* |
| Keys | ← → stay on the shelf, ↑ ↓ nearest book, Home, End, with Ctrl first and last, Enter, Space, Shift + arrows, Shift + F10 |
| Focus | Follows the book when a resize moves it to another shelf, and goes to the next book after a removal |
| Drag | To a collection tab, with a 50% ghost left in place (events dispatched by script) |
| First visit | Settles once. Not again, not with reduced motion, not under three books |
| 760px | The list, no Shelf button, the choice is kept. 761px shows the shelf with nothing cut off |
| Titles | Chinese upright, Latin sideways |
| High contrast | Every spine ivory in all three themes, no laid paper |
| Forced colours | `CanvasText` outlines, dashed for ghosts, `Highlight` focus |

`contrast.py` passes 48 of 48. `export-art.mjs --check` lists only WP5's drawing as missing.
Not checked: Firefox, Safari, a touch screen, a screen reader, dragging with a real pointer.

## Sizes

| Build | WP6 | WP7 |
| --- | ---: | ---: |
| First-load JS, bytes (guard 765,184) | 764,334 | 764,367 |
| Entry CSS, kB | 130.57 | 130.57 |
| Library JS, gzip kB | 17.78 | 17.64 |
| Shelf, gzip kB (budget 6) | | 3.78 JS + 2.15 CSS = 5.93 |

817 B are left under the first-load guard for WP3 to WP5 and WP9.

## Test runs

Four parallel shards of four workers. Three runs in a row, 237 files, 3,391 passed, the opt-in timing case skipped.
An earlier round failed once in `phase23Catalogue`, a search timing case (850 ms against 800), while the machine was busy: that
round took 31 s instead of about 18. It passed alone three times and in the five other full rounds. This order doesn't touch search.

## Known limits

- `↔ n` in the tooltip waits for WP5, which counts connections. `Spine.tsx` builds the line in `spineFacts`.
- WP9 sets `data-pulling` and `data-landing`. Until then a spine opens without the page transition.
- Search matches show only in the tooltip, as planned, so a touch reader doesn't see them.
- With a tooltip open, the first Escape closes the tooltip and the second clears the selection, as elsewhere in the app.
