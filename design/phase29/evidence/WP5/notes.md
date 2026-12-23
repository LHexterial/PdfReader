# WP5 · Connections: details line, float, Library count and filter

Branch `phase29/wp5-connections`, cut from `phase29-desk` at `145ee88`. Plan W3, brief §2.2 and §4, motion N1–N4.

## What was built

- **Document details** has one line, *On your desk · Cites 3 · Cited by 1*. An empty side is left out, and so is the
  whole line when both are empty. `PaperOverview` waits for the connections with the title and abstract, so the line comes
  in with them.
- **The float** (`ConnectionsFloat`, `ConnectionThread`) opens from either count, on that side, and from *Connections of
  this paper* in the command palette. It follows the document on screen and closes when that changes.
- **Library:** `⇆ 4` in a card's counts line, the same counts in a book's tooltip and accessible name, *Show connections*
  in the menu of papers that have some, and the *Connected to: … ×* chip. The filter works in List, Grid and Shelf.
- A paper that a bibliography names twice counts once. An exact match speaks for it before a title match.

## Telling the two directions apart

- Papers that cite this one are always on the left, and papers it cites are always on the right.
- Every arrow runs from the paper that cites to the paper that is cited.
- The two tabs stand under their own halves of the drawing, in the same order. The chosen half is the darker one, and
  pressing a half chooses its tab.
- Pointing at a row, or focusing it, darkens that paper's thread.

## Departures from the board and the plan

- **Arrowheads** are new, and the threads meet at one point on this paper instead of three. Without heads, only the tab
  labels said which way a citation runs.
- **The whole row opens the paper**, so the separate *Open* icon is gone. *Open beside* is a button on hover or focus, and
  Alt + Enter on the row.
- **The panel is as tall as the longer list**, so changing tabs moves nothing.
- ***Show connections* starts from All**, without the previous tab, search or filters, because they could hide some of the
  connected papers. The view and the sort stay.
- **The filter belongs to the place.** It is still there after opening a paper and coming back. Going to the desk or
  elsewhere in the Library drops it.
- **`PaperIdentity.author`** keeps the first author's name as printed. The stored one is lowercase, for matching.
  `LINKS_ALGORITHM` is 4, so records are rebuilt once in the background.
- In Grid the counts line is hidden, as before, so the count is not seen there. The menu and the filter work.

## Measured in the app (development build, 1440 × 900, the 12 fixture papers)

| Check | Result |
| --- | --- |
| Press to float, with the pointer on the count first | 23–26 ms (330 ms with `lazy()`, which React holds back) |
| Drawing, for three papers | ends at 400 ms (limit 600) |
| Reduced motion | complete, no animation runs |
| CLS of the counts and the chip | 0 in List and Grid; 0.0004 on the Shelf, when the books close up |
| CLS of the line | none of its own; the panel's opening moves what is above it, as before |
| Requests outside the app | none |
| Escape with a reference preview open | closes the preview, then the float; the focus returns to the count |

The float's list, tabs, arrow keys, Alt + Enter, *Show in Library*, the palette command, both empty states and a 390 px
window were each tried in the app. `connections-many` uses a made-up graph to show the limit of six a side.

## Sizes

| | gzip | Budget |
| --- | --- | --- |
| `ConnectionsFloat` JavaScript | 3.38 kB | 4 kB |
| `ConnectionsFloat` CSS | 1.52 kB | – |
| Entry CSS | 130.57 kB raw, unchanged | 130.57 kB |

First-load JavaScript is 765,677 B (+353 B). The startup learns the names of the files the float shares, and leaving a
place drops its filter. The limit goes from 765,440 to 765,952 B, two 256 B steps, which leaves 275 B for WP10.

## Checks

Type check and build clean. Full suite three times on the final code: 3,510 passed, 2 opt-in timing tests skipped.
`contrast.py` 48 of 48. `export-art.mjs --check` finds every drawing.

## Left for WP10

Firefox, Safari, touch, a screen reader and real pointer drags; the hit audit; the calendar's faint selected day in Dark.
On touch, *Open beside* is always visible in the rows, but that has only been read in the styles, not tried.
