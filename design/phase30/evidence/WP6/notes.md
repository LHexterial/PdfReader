# Phase 30 WP6: final check

2026-12-23, branch `phase30-continuity`, on top of WP5. Uncommitted, awaiting review.

## 1. The late start in long papers

A trace of Focus mode in the 1,000-page paper showed the browser restyling the whole document again and again:

- `.app-shell` animates `--desk-light-stop` and `--desk-vignette-opacity` when the lamp comes on. They inherit, so about
  5,300 elements were restyled on **every frame** (33ms). `main` does this too.
- Bar heights and panel widths are set there as well, so every toggle began with the same full restyle.
- `.pdf-page-slot:has(.placeholder-slip) .page-folio` made every page's folio be rechecked whenever anything was inserted.

The shell's changing values now stop at `.page-stack`, and the folio rule uses a sibling selector. A frame costs about
5ms of style instead of 33ms. `phase30Panels.test.tsx` guards both.

Tried and dropped: letting cached page bitmaps wait for the glide. No clear gain, and it broke a tested behaviour.

Key press to visible movement, median, software rendering, two runs (`first-move.mjs`):

| Paper, toggle | `main` | WP5 | Now |
| --- | --- | --- | --- |
| 1,000 pages, Focus mode | 72, 83 | 211, 219 | 161, 188 |
| 1,000 pages, side panel | 81, 88 | 217, 200 | 159, 182 |
| 140 pages, Focus mode | 59, 57 | 136, 139 | 135, 139 |
| 140 pages, side panel | 50, 51 | 126, 126 | 114, 108 |

Reduced, not gone: the glide still starts about 60 to 100ms later than the old jump. The first layout of all pages and the
layer updates of the first frames remain. The longest gap once the page moves is shorter than on `main` (17 to 33ms
against 50 to 117ms). One 375ms toggle in the first run did not come back in 30 more (worst 127ms).

## 2. Firefox 162 (headless, throwaway profile)

- **Bug found and fixed.** Entering Focus mode, the panels vanished at once: Firefox skips `display` transitions. They now
  leave through `usePresence`, as the app's other exits do, and are hidden when it ends. WP5's note that this needs
  `allow-discrete` no longer applies.
- Focus mode, side panels, split windows, turning round, narrow drawers and their backdrop: as in Chromium. The held line
  moves 0px, and no frame has the new pane with the old page size. No console errors.
- Zooms and all three fits glide, and zooms hold the line to 0px (`zooms-firefox.txt`).
- Reduced motion: nothing moves, and the pages land in the same place.

## 3. The rest

- **Themes:** light, sepia and dark, with panels and Focus mode held partway (`themes.jpg`); dark also at 800px. Nothing wrong.
- **Landing places** of the fits, and the panel checks of WP3 and WP4: unchanged.
- **Startup scripts:** 766,167 B, limit 766,208 B (+256 B of the 1,024 B allowed for the release). Lock it after Wave B.
- **Style guide:** phase 30 rows in 12.2, and two rules (values that stop at `.page-stack`; no `display` transitions).
- **Tests:** 3,568 passed, 2 skipped, none failed. Type-check and build are clean.

## Not checked

A real GPU, real scanned papers, and touch by hand.

## Repeat it

`node design/phase30/tools/firefox-check.mjs <check.cjs> <paper.pdf> <dist> [width] [reduced] [shot.png]`;
`electron43 design/phase30/tools/theme-shots.cjs <paper.pdf> <dist> <theme> <width> <out-dir>`.
