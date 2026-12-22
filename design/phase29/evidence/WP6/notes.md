# WP6 · Desk layouts and reload restore

2026-12-22. Built on `phase29-desk` at 91f1fda (WP0–WP2, the review fixes, WP8). The windows can be saved under a name and
opened again, and a reload brings back splits, ratios, views, reading lines and placeholders.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Session code only in `useReaderStore.tsx` | Two new reader actions, `showWindows` and `releaseWindows`, with their cases in `readerState.ts` | WP1 had no action that replaces the whole tree |
| `PdfViewer.tsx` belongs to WP1 | The resumed line now holds when the page is laid out again, until the reader scrolls | A fit is measured after the position is restored. The viewer then kept only the top of the viewport, clamped to the page, so a page shorter than its pane moved by 27 to 162 px. This also corrects an ordinary resume |
| `LibraryCardDrop.tsx`, `LibraryView.tsx`, `App.tsx` are other orders' files | The drop accepts `.missing-pane`; the Library opens the layouts float from its route; `App` mounts `LayoutsHost` and keeps the workspace for a single missing pane | The reattach drop, *All layouts…* and *Manage layouts…* need them |
| Undo restores the tree and positions | It also restores panels, placeholders and the desk, and closes the tabs the layout itself opened | Otherwise Undo leaves tabs the reader never opened |
| Dates as *Today*, *Mon* on the board | `layouts.updatedAt` with a date | The order names that string |
| Moving a layout only changes `order` | It also sets `updatedAt` | The merge keeps the newer copy, so an unmarked move would be lost. The float's *Updated* date changes with it |

With *Remember reading positions* off, placeholders aren't restored either.

## Acceptance

Electron 43, development build, 1440 × 900, three generated PDFs of 12 to 16 pages. An error is the distance between the
saved point and the reading line.

| Check | Result |
| --- | --- |
| Reload, three panes, each scrolled without a click | 0, 0, 0 px, at first paint and 1.8 s later. The same after a second reload |
| Opening a layout, three panes | 0.03, −0.44, 0.16 px |
| Undo after opening another layout | 0, 0, 0 px |
| Order | The active pane painted first both times. The others load after it, or after 4 s if it can't paint |
| `PdfPage` renders | No more than a normal open. The same document at the same place: at most 3 per page both ways, 5 pages at 3 in a normal open and 3 in the layout |
| Layout shift | None on open or reload |
| `split-open` art | None |
| Pane entrance | Once per pane. None with reduced motion |
| Limits | 24 layouts, 40 characters and unique names, each refused with its hint |
| Missing file | The pane stays, takes the dropped file and opens where the layout had it |
| Touch | Tools are always visible, 44 px |

The render counts come from React's commit hook in the development build, which renders twice in strict mode. The three-pane
counts were not compared with three ordinary panes, only page by page with the single one.

`contrast.py` passes 48 of 48. `export-art.mjs --check` lists only WP5's drawing as missing.
Touch is emulated. Not checked: Firefox, Safari, a real touch screen, a screen reader, dragging rows with a real pointer.

## Sizes

| Build | WP8 | WP6 |
| --- | ---: | ---: |
| First-load JS, bytes (guard 765,184) | 761,123 | 764334 |
| Entry CSS, kB | 130.57 | 130.57 |
| Library JS, gzip kB | 17.48 | 17.78 |

First-load JS grew by 3,211 B: the restore order and session writing in the store, `LayoutsHost`, and the names of new lazy
files. That leaves 850 B under the guard for WP3 to WP5, WP7 and WP9.

**The layouts chunks are over budget.** The brief allows 6 kB gzip for the dialog, float, diagram and serializer. They are 1.52,
3.22, 0.74 and 1.76 kB, **7.24 kB** of JS. As one file they would be about 6.3 kB. Each part loads only when it is needed. The operations
(`deskLayouts`, 3.08 kB) and the stylesheet (1.76 kB) are not in that list.

## Test runs

Four parallel shards of four workers. Three runs in a row, 234 files, 3,363 passed, the opt-in timing case skipped.
`uxPolishBatch1` compares the session without its new `windows` field.

## Known limits

- A document that isn't stored on this device is not in the tab session, so its missing pane is gone after a reload.
- The contract has no field for the cover page of a two-page view. A layout uses the reader's current setting.
