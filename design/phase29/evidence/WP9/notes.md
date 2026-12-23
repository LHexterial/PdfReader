# WP9 · Library ⇄ reader transitions

2026-12-22. Built on `phase29-desk` at b7c84c2. Frames are from the running app (Electron 43, Chromium), with the browser's own animations
paused at 0, 40, 80, 144, 220 and 350 ms of 360.

| File | Shows |
| --- | --- |
| `spine-to-page--paper.png` | Opening from the shelf |
| `list-to-page--dark.png`, `grid-to-page--sepia.png` | Opening from List and Grid, with the title |
| `recent-to-page--paper.png` | Opening from the desk's recent documents |
| `page-to-spine--dark.png` | Going back to the shelf |
| `transition--reduced.png` | Reduced motion, 60 ms after the switch: no view transition was started |

## Where it lives

- `deskTransition.ts` and `.css` are a lazy chunk of their own. `App.tsx` keeps only the hand-over. With the logic in `App.tsx`, the
  startup limit would have been passed.
- The rules are in `deskTransition.css`, not `library.css` (brief R21): opening from the recent documents needs them before the Library
  has loaded. The entry CSS hasn't grown.
- Commands that lead from the reader to the Library now use the existing `lexipdf:open-desk` event, so they take the same way back.
- Closing the last document morphs into its place on the desk. The document closes even if something newer takes the motion's place.

## Departures from the motion spec

1. **V1, the pull, is never waited for.** The spec holds the switch for 120 ms. The owner asked that motion never delays opening, so the
   pull starts at the click, while the file loads, and the morph takes the book from wherever it is.
2. **V3, the cross-fade, overlaps.** With the spec's times (old gone by 40%, new from 30%) almost nothing was visible around 144 ms. Now the
   page's paper is solid by 72 ms and fills the moving box, cropped and not stretched. The spine or thumbnail keeps its real size, so it is
   never enlarged and blurred. Cards use the same rule.
3. **The page is cut off at the pane's edge.** A snapshot ignores its scroller, so a tall page was drawn over the bars.
4. **The annotation toolbar is a third named element.** A tall page would otherwise hide it until the last frame.

## Interruptions, with real input events

| Case | Result |
| --- | --- |
| Click on a reader button during the morph | The morph ends and the button works, with the same click |
| Wheel or key during the morph | The morph ends and the page scrolls or the key acts |
| Double-click on a book | Opens once. The second click never reaches the page |
| Book A, then book B 50 ms later | Only B opens, and A is put back |
| Open, then back at once; six toggles 70 ms apart | Ends where the last click says |
| A damaged file | The book is put back and the usual message shows |
| Second click while the same file is loading | Ignored. It used to start the loading over |

After every case: no name, clip or attribute left behind, and no error.

## Speed (development build, nine openings each, median)

| | With the morph | Reduced motion |
| --- | ---: | ---: |
| First opening, click to reader | 300 ms | 325 ms |
| Document already open | 55 ms | 41 ms |
| Page canvases drawn | 4 | 4 |
| Longest gap between frames during the morph | 17 ms | 17 ms |

The first row's difference is noise. In the second, the browser needs a frame to take its picture. A chunk or a shelf that isn't ready within
200 ms of the click is not waited for: the switch is then immediate.

## Found on the way

- Returning to the shelf first had no book to land on. A shelf row that was never painted skips its content (`content-visibility`), and
  the browser leaves such an element out of its picture. The row is made visible for the length of the morph.

## Sizes

| | Size |
| --- | ---: |
| `deskTransition`, gzip kB | 2.75 JS, 0.41 CSS |
| Entry CSS, kB | 130.57, unchanged |
| First-load JS, bytes (guard 765,184) | 765,084 (+327). **100 bytes are left** |

## Tests

`phase29Transitions` (20). Two older tests changed: `phase17Motion` gives its elements a size, because only what can be seen travels now, and
also closes the last document; `phase23DeskSearch` listens for the event instead of the direct call.
Type check and build are clean. The full suite was run four times on the final code: three runs passed (3,433 passed, 2 skipped), and one
failed `phase28Commands` "greys the placeholder rows", as once before on another branch. That test read the documents before the app had
saved one. It now waits for the save, and passed 12 repeats and the fourth full run.

## For the owner

- *Back to reading desk* leads to the recent documents, as before, also when the document was opened from the shelf. So the return to the
  shelf is seen with *Show the Library as a shelf*, *Open Library* or a collection in the command palette.

## Kept for WP10

Firefox and Safari (other timing, or no view transitions), a real touch screen, a screen reader, and a slow computer. The calendar's faint
selected day in Dark.
