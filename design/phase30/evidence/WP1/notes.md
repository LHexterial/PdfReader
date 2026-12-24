# Phase 30 WP1: the zoom glide

2026-12-23, branch `phase30-continuity` from `main` 73fcdd7. Uncommitted, awaiting review.

## What changed

Zoom by key, button or typed value holds the reading line (38% down the pane) and glides for `--dur-2` with
`--ease-standard`. At the very top of a document the top stays put. Fit commands, panels, Ctrl + wheel and pinch behave
as before.

| File | Change |
| --- | --- |
| `pageSettle.ts` (new) | The geometry, the held point, start and cancel, and `afterPaneZoom` |
| `BeforeLayout.tsx` (new) | Measures the pages just before React resizes them |
| `PdfViewer.tsx` | Holds the line, starts and ends the glide |
| `ReadingLampLayer.tsx`, `ReadingRuler.tsx` | Measure after the glide, not during it |
| `app.css` | `.page-stack` clips sideways, so shrinking pages cannot open a scrollbar |

## Where it differs from the plan

- **No separate *settling* state.** The existing *zooming* state already makes redraws, warm-up and background work wait.
- **No `[data-settling]` rule.** Switching the pane's overflow on and off gave 2 tasks over 50ms in 72 runs at 140 pages
  (today: 0). With the fixed clip it was 0 in 54 (today: 2 in 54).
- **Positions are read once per zoom,** through `getSnapshotBeforeUpdate`, not on every scroll. Mid-glide this reads the
  pages where they are drawn, so a second step needs no extra maths.
- **The held point is kept until the reader scrolls.** Otherwise pixel rounding walks the line away over many steps.
- **The end mark moves with the last page** instead of fading in.
- **Page tracking needed no change:** it works from the final layout, not from what is on screen.

## Acceptance (plan §6)

| # | Result |
| --- | --- |
| 1 | Held line moves at most 0.6px (today 7.6px a step, 73px over ten quick steps) |
| 4 | Ten quick and ten slow steps end within 1px (unit test, with whole-pixel scrolling) |
| 5 | Press, touch, wheel and other keys end the glide on that event (tests; wheel also in a real layout) |
| 6 | No redraw starts before the glide ends; each visible page then draws once (test) |
| 7 | No sideways scrollbar appeared in any run unless the final layout has one |
| 8 | Lamp lights the same paragraph after five quick steps; ruler stays on (`check.txt`) |
| 10 | Reduced motion: no animation, same landing place (test) |
| 11 | Startup limit unchanged at 765,952 B. Entry CSS 130,592 B (+16 B); viewer file +4.4 kB, loaded with a document |

2, 3 and 9 belong to WP2, WP3 and WP4.

## Measurements

Production builds, paired and interleaved, software rendering, DPR 2 (`raw/`).

| Case | Steps each | Over 50ms: today / glide | Longest: today / glide | First new frame: today / glide |
| --- | --- | --- | --- | --- |
| 140 pages, single steps | 30 | 0 / 0 | – | 69 / 67ms |
| 140 pages, ten-step bursts | 12 | 1 / 0 | 59ms / – | 54 / 52ms |
| 140 scanned pages, ten-step bursts | 12 | 1 / 0 | 55ms / – | 32 / 39ms |
| 1,000 pages, single steps | 20 | 14 / 20 | 103 / 113ms | 110 / 120ms |

At 1,000 pages the glide costs about 10ms more per step. Zoom is already over 50ms there today.

Tests: 19 new; full suite 3,540 passed, 2 skipped (skipped before this change too).

## Not checked

- **On a real GPU.** The app window was not open, so the browser pane ran at one frame a second. WP0 has one short GPU
  run of the trial version.
- Firefox, a real scanned paper, split windows and the three themes by eye. Planned for WP3 and WP6.

## Repeat it

`electron43 design/phase30/tools/glide-check.cjs <paper.pdf> dist` prints the behaviour checks; `fitWidth` still moves the
line because fits glide from WP2 on. For timings, pass `- today=<old dist> glide=<new dist>` to `glide-bench.cjs`.
