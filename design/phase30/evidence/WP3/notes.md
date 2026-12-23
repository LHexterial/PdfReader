# Phase 30 WP3: panels move the page

2026-12-23, branch `phase30-continuity`, on top of WP2. Uncommitted, awaiting review.

## What changed

Opening or closing the sidebar or the inspector glides the page to its new place and size for `--dur-3` (240ms). The
reading line stays put. The panels themselves still appear and vanish at once; that is WP4.

- The viewer watches the two panel preferences. In the commit that changes them it measures the pane at once instead of
  waiting for its `ResizeObserver`, so the pages are laid out before anything is painted (D3).
- `BeforeLayout` records the pages before the shell's grid moves. The record holds where the pane was on screen, because
  the sidebar moves the pane too; the glide starts from the old place on screen, not in the pane.
- Only a panel that really changes the pane's width arms a glide. Window resizes, dragged edges, panels over a narrow
  window and Focus mode (WP5) do not.
- The panel keys carry a running glide on, so toggling back halfway continues from what is on screen.

## A small addition to the plan

Fit page lands where it did before (D2), except when a panel leaves the page's size unchanged: then the page keeps its
place. Before, a page that started partway down the view jumped by up to about 300px to the top of it. The same old quirk
still shows when the window is resized; this package does not touch that.

## Acceptance (plan section 6)

| # | Result |
| --- | --- |
| 1 | Held line moves 0 to 0.1px, 0.4px in split windows (before: up to 303px) |
| 3 | No frame with the new width and the old page size in any toggle; before, one under Fit width in every toggle. A trace confirms the old one was painted. Chromium only |
| 5, 8 | As in WP1; the panel keys are tested |
| 6 | No page was drawn during a glide |
| 7 | No stray sideways scrollbar |
| 10 | Same landing with and without motion, for Fit width and Fit page (test) |
| 11 | Startup limit unchanged at 765,952 B. Viewer file 156,836 B, +0.6 kB over WP2 |

`check-today.txt` and `check.txt` list 14 toggles in one window, a window resize and two toggles in split windows.
Fit commands still land where they did (WP2's check, repeated).

## Measurements

Production builds, paired and interleaved, software rendering, DPR 2 (`raw/`). The inspector toggled under Fit width.

| Paper | Toggles each | Correct page on screen: before / glide | Over 50ms: before / glide | Longest |
| --- | --- | --- | --- | --- |
| Text, 140 pages | 24 | 45 / 95ms | 0 / 2 | - / 57ms |
| Scanned, 140 pages | 24 | 42 / 83ms | 0 / 0 | - |
| 1,000 pages | 12 | 62 / 139ms | 2 / 12 | 66 / 85ms |

**Corrected in WP5:** this table counts to the glide's first frame, which still shows the page in its old place. Visible
movement comes after 123ms at 140 pages and 160ms at 1,000 pages (`first-move.mjs`; before: 45 and 62ms).

**The glide begins about 40 to 80ms later than the page used to jump.** The two layouts that were two tasks are now one,
and the first frame draws more. In one trace the script part was 37 to 52ms (before: about 27ms in two tasks); the rest
is drawing in software, which a graphics card should shorten. That is an expectation, not a measurement. A first run with
three benchmarks side by side gave larger numbers and is not used.

Tests: 8 new, full suite 3,552 passed, 2 skipped.

## Not checked

Real GPU, Firefox (criterion 3 asks for it; WP6), a real scanned paper, the three themes by eye.

## Repeat it

`electron43 design/phase30/tools/panel-check.cjs <paper.pdf> <dist>`; timings with `MODE=panel` in `glide-bench.cjs`, then
`panel-latency.mjs`.
