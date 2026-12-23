# Phase 30 WP5: Focus mode

2026-12-23, branch `phase30-continuity`, on top of WP4. Uncommitted, awaiting review.

## What changed

- Entering and leaving Focus mode glides the page for `--dur-3` (240ms), in one step, under every fit and in split windows.
- The text being read stays where it is **on screen**, although the pane moves up into the top bar's room. The held point is
  corrected for the pane's own movement (`heldOnScreen`). Leaving without having scrolled returns to the same position.
- Fit page lands where it did before (D2) and now glides there.
- The panels slide out and in as when they are closed and opened. They stay mounted, hidden and inert, so they keep
  their scroll position. `display` is held back until the exit ends (`transition-behavior: allow-discrete`).
  **Replaced in WP6:** Firefox skips that, so they now leave through `usePresence`.
- The Focus mode key and Escape carry a running glide on.

## What the plan had wrong

It expected two size changes, because the top bar leaves later than the panels. The leaving top bar already floats, so
there is one. The real difficulties were three others:

- The pane moves up as well as growing. Without a correction the text moved with it, by up to 242px before this phase.
- Leaving panels would have jumped up with the desk. The shell now says whether tabs showed before (`data-tabs-at-rest`),
  and `--panel-top` puts the panels back where they stood.
- Focus mode also hides the tool pill, which changes a page fit's scale one layout too early. That layout used up the
  glide, so Fit page jumped. The viewer now skips it, since the full layout follows at once. A test covers this and
  failed before the fix.

## Acceptance (plan section 6)

| # | Result |
| --- | --- |
| 1 | Held point: at most 0.4px in Fit width and at 100% on entering, also in split windows (before: up to 242px) |
| 2 | Fit page: same size and position as before, in and out |
| 3 | One layout per change; no frame with the new pane and the old page size |
| 8 | A glide turned round halfway ends exactly where it began |
| 10 | The reduced-motion path is shared with WP3 and tested there; not tested for Focus mode itself |
| 11 | Startup scripts 766,164 B, +69 B over WP4 and +236 B over `main`; the limit stays at 766,208 B |

`check-today.txt` and `check.txt` hold every reading. In the "leave" rows the line seems to drift by about 15px: the probe
watches another point than the held one. The panel checks of WP3 and WP4 were repeated and are the same.

## Timing: the glide starts later

Production builds, paired and interleaved, software rendering, DPR 2, Fit width. Measured to the first delivered frame
after the page's drawn width has changed (`first-move.mjs`).

| Paper | Toggles each | Page moves: before / glide |
| --- | --- | --- |
| 140 pages | 24 | 59 / 128ms |
| 1,000 pages | 12 | 88 / 252ms |

At 140 pages 18 tasks passed 50ms (longest 65ms; before: none). At 1,000 pages both had 39 (longest 122 against 83ms).
WP6 should look for what makes the 1,000-page case slow, and measure on a real GPU.

**Correction to WP3.** Its table counts to the glide's first frame, which still shows the page in its old place. By this
stricter measure the inspector toggle moves the page after 123ms instead of 95ms at 140 pages (before: 45ms) and after
160ms instead of 139ms at 1,000 pages (before: 62ms).

Tests: 5 new, full suite 3,566 passed, 2 skipped.

## Not checked

Real GPU, Firefox (it needs `allow-discrete` for the panels' exit), touch and narrow windows in a real layout, the three
themes by eye.

## Repeat it

`electron43 design/phase30/tools/focus-check.cjs <paper.pdf> <dist> [shots-dir]`; timings with `MODE=focus` in
`glide-bench.cjs`, then `first-move.mjs`.
