# Phase 30 WP2: the fits glide

2026-12-23, branch `phase30-continuity`, on top of WP1. Uncommitted, awaiting review.

## What changed

Fit width, Fit page and Fit column (in and out) glide for `--dur-3` (240ms) with `--ease-standard`.

- Fit width holds the reading line.
- Fit page and Fit column land where they did before Phase 30.
- Double tap into or out of a column takes the same path, so it glides too. The ordinary double-tap zoom (no column found)
  goes through the pinch code and still changes size at once.
- A fit that corrects itself (margins measured, window resized) does not glide, unless a glide is already running.
- The fit commands' own keys carry a running glide on; other keys end it.

The code is in `PdfViewer.tsx` (the main layout effect) and `pageSettle.ts`.

## Where it differs from the plan

D6 stops glides beyond 2.5 times. Fit column enlarges a two-column page about 2.6 times from Fit width and 3.4 times from
Fit page, so under D6 it would still have jumped. Fit column, by command or double tap, may now go up to 4 times; everything else
keeps 2.5. The page is visibly soft until the glide ends (`column-midway.png`).

## Acceptance (plan section 6)

| # | Result |
| --- | --- |
| 1 | Fit width moves the held line 0.1px (before: 21.9px) |
| 2 | Fit page, Fit column and leaving it: same size and scroll position as before, at 4 places in a 140-page paper (`check-today.txt`, `check.txt`, line `landing`) |
| 5 | Interruptions use WP1's code; the keys of the fits are tested |
| 6 | No page was drawn during a glide in any run |
| 7 | A sideways scrollbar appears only where the final layout has one |
| 10 | Column landing is the same with and without animation (test) |
| 11 | Startup limit unchanged at 765,952 B. Viewer file 156,235 B, +4.8 kB over `main`, loaded with a document |

## Measurements

Production builds, paired and interleaved, software rendering, DPR 2 (`raw/`). 30 steps per build and paper: Fit width,
column in, column out, Fit page, 100%.

| Paper | Over 50ms: before / glide | Longest: before / glide | First new frame: before / glide |
| --- | --- | --- | --- |
| Text, 140 pages | 12 / 8 | 77 / 114ms | 57 / 63ms |
| Scanned, 140 pages | 0 / 0 | - | 41 / 47ms |

Seven of the glide's eight, and all twelve before, come from entering a column. The eighth was one Fit width at 50ms.

Tests: full suite 3,544 passed, 2 skipped. The WP1 test that expected fits not to glide was replaced, because WP2 changes
that on purpose; its rotation and window-resize checks are kept.

## Not checked

Real GPU, Firefox, a real scanned paper, split windows, the three themes by eye, and double tap on a touch screen.
