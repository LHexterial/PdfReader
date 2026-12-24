# Phase 30 WP4: the panels leave

2026-12-23, branch `phase30-continuity`, on top of WP3. Uncommitted, awaiting review.

## What changed

- **Closing:** the sidebar and the inspector fade and slide 12px towards their own edge in 168ms (`--dur-3` ×
  `--exit-factor`, `--ease-exit`). The desk takes the room at once; the panel floats over it, inert, at its last width.
- **Opening:** the same in reverse, 240ms with `--ease-enter`. The sidebar used to rise 3px.
- Both are transitions, so a panel toggled again on its way out turns round from where it is. It is the same panel, with
  its scroll position.
- The icon rail fades in as the sidebar leaves. In narrow windows the backdrop fades with the drawer.
- `App.tsx` wraps both panels and the backdrop in `<Presence>`, keyed by document: closing or switching a document
  removes its panels at once.

## Details the plan did not have

- The generic closing rule plays a keyframe. The panels and the backdrop switch it off, or they could not turn round.
- "Over the page" is now also marked on the inspector itself (`data-overlay`), because the workspace's mark goes the
  moment it closes and the panel would change shape on its way out.
- The sidebar's content rose 8px whenever the panel opened. It now does so only when the tab changes; with the sideways
  slide it would have moved diagonally.

## Acceptance (plan section 6)

| # | Result |
| --- | --- |
| 1, 3, 7 | Unchanged from WP3 (`check-page.txt`) |
| 9 | Closing a document with panels open plays no exit and logs no error (test); the same when switching (test) |
| 10 | Under reduced motion a panel is removed at once (test) |
| 11 | Startup scripts 766,095 B, +167 B. The limit is raised one 256 B step, to 766,208 B, of the 1,024 B allowed; WP6 locks it. Entry CSS 130,711 B, +119 B since WP1 |

Frame by frame (`check.txt`): each panel starts its exit at the same left edge, width and height as before, keeps its
width, and is gone 207 to 227ms after the key. Turned round at 3% opacity, it comes back from there.

## Timing

Production builds, paired and interleaved, software rendering, DPR 2; the inspector toggled under Fit width.

| Paper | Toggles each | Right page on screen: WP3 / WP4 | Over 50ms: WP3 / WP4 |
| --- | --- | --- | --- |
| 140 pages | 24 | 95 / 90ms | 0 / 0 |
| 1,000 pages | 12 | 155 / 161ms | 14 / 15 |

Tests: 9 new, full suite 3,561 passed, 2 skipped.

## Not checked

Real GPU, Firefox, the three themes and real touch by eye. The "over the page" inspector's exit was checked in code only,
not frame by frame. Entering Focus mode still removes the panels at once (WP5).

## Repeat it

`electron43 design/phase30/tools/panel-exit-check.cjs <paper.pdf> <dist> [shots-dir]`
