# Phase 29 · motion specification

Every animation in Phase 29, one row each. The CSS for every row is in [`phase29.next.css`](phase29.next.css), and
the board scenes run that exact CSS: press **Replay** with **Slow ×4** to judge the easing. Where this file and
the CSS disagree, tell the lead; don't pick one.

**Tokens, rules and testing are Phase 28's.** Read [Phase 28 `motion/spec.md`](../../phase28/motion/spec.md) §1
(the token table, the state attributes, the fallback timer, both reduced-motion paths, Small touches, interruption,
where CSS goes, nothing on first paint) and §3 (how tests check motion). They apply here unchanged. These are
Phase 29's additions:

1. **One exception to "opacity, transform and clip-path only".** The thread drawing reuses the ornament keyframes
   `m-draw` (stroke-dashoffset on `pathLength="1"` paths) and `m-pop` from `ornaments/ornaments.css`, unchanged.
   They are paint-only, on at most 12 short curves, and the app's spot art already uses them.
2. **Flourish rows** are marked **flourish**. Everything else is navigation feedback and stays when Small touches
   is off. The Library → reader morph is navigation feedback: today's hero transition ignores Small touches
   (`canRunViewTransition` checks only support and reduced motion), and Phase 29 keeps it that way.
3. **The kit's literals are tokens now.** `24ms` is `calc(var(--stagger) * .6)`, `600ms` is
   `calc(var(--dur-4) + var(--dur-3))`, `120ms` is `calc(var(--dur-1) * 1.2)`. JS waits for the same values import
   `DURATION` and `STAGGER_MS` and compute them the same way.

## The motion table

**Key.**
- ⟶ an entering row; ⟵ a leaving row.
- *Exit* is `--exit-factor` applied: `calc(<duration> * var(--exit-factor))`.
- **Hook** is the selector and attribute the component sets.

### W5 · Shelf (WP7)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| H1 | Spine lifts on hover | `.spine:hover`, `.spine[data-hover]` (keyboard focus shows the ring and doesn't lift) | transition | translateY 0 → −4px, inside the 16px headroom | `--dur-2` | enter | — | none (no lift) | unchanged | `shelf.css` |
| H2 | ⟶ First visit: the books settle | `.shelf[data-settle] .spine` with `--i` | `spine-settle` | opacity; translateY −8px → 0 | `--dur-3` | enter | `min(calc(var(--i) * var(--stagger) * .6), calc(var(--dur-4) + var(--dur-3)))`: 24ms each, ≤ 600ms | none | **flourish:** none | `shelf.css` |
| H3 | Opening the shelf again (amended 2026-12-23) | `.shelf[data-settle="again"] .spine` with `--i` | `spine-settle` | as H2 | `--dur-2` | enter | `min(calc(var(--i) * var(--stagger) * .2), var(--dur-2))`: 8ms each, done within 320ms | none | **flourish:** none | `shelf.css` |
| H4 | Selection, pin, drop target | none: state styles apply at once | — | — | — | — | — | — | — | — |

- H2 runs once per profile: `shelf-view` in `ornamentMemory`, and only when the shelf holds three or more books.
- H3 was *none* until 2026-12-23. The reader asked for motion each time the shelf opens. The first pointer or key press on the shelf ends H2 and H3 at once, and neither runs while a page is landing in its book. Leaving the shelf for List or Grid is still a plain swap.
  `--i` counts visible spines in reading order, row by row. Spines below the first screen get no `data-settle`.
- H1 under forced colours and high contrast: unchanged (a transform needs no colour).

### W7 · Library ⇄ reader (WP9)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V1 | Pull before opening (spine source only) | `.spine[data-pulling]` | `spine-pull` | translate 0 → (2px, −8px) | `calc(var(--dur-1) * 1.2)` (120ms) | enter | — | no pull and no wait | **flourish:** no pull and no wait | `shelf.css` |
| V2 | The morph | the existing `::view-transition-group(lexipdf-doc-hero)` rule | UA default | the group's transform and size | `--dur-4` | standard | after V1 | no transition: the switch is immediate | unchanged | `ambience.css` (unchanged) |
| V3 | Spine snapshots cross-fade early | `html[data-view-transition="desk"][data-hero-source="spine"]::view-transition-old/new(lexipdf-doc-hero)` | `hero-old-out`, `hero-new-in` | opacity: old out in the first 40%, new in from 30% | `calc(var(--dur-4) * .4)` / `calc(var(--dur-4) * .7)` | linear | new: `calc(var(--dur-4) * .3)` | as V2 | unchanged | `library/library.css` (brief R21) |
| V4 | The title travels | `::view-transition-group(lexipdf-doc-title)` | UA default | transform; snapshots `object-fit: none`, left-anchored | `--dur-4` | standard | — | as V2 | unchanged | `library/library.css` |
| V5 | ⟶ Landing back on the shelf | `.spine[data-landing]` | `spine-land` | translateY −4px → 0 | `--dur-2` | enter | when the reverse morph ends | none | **flourish:** none | `shelf.css` |
| V6 | Reverse with no visible target | the existing group with an old snapshot only | UA default | the page snapshot fades out | `--dur-4` | standard | — | as V2 | unchanged | — |

- **Timeline for a spine:** V1 (120ms) → `startViewTransition` → V2, V3 and V4 together (360ms) → done. The
  plan's budget is ≤ 120ms pre-step and ≤ 360ms morph.
- **Names** are set on one source and one target at commit time and cleared in `onFinished` (brief R22).
  `data-hero-source="spine"` is set on `<html>` with the names and removed with them.
- **Skips:** if the Library chunk's import takes over 200ms (reader → Library), or the target page hasn't laid out
  within 200ms, there's no transition and the switch is immediate. Any pointer or key input during V1 cancels the
  pull and opens at once.
- **Card sources** (List and Grid) have no V1 and no V3: they use V2 and V4 as today's thumbnail hero does.
- See *board › Library → reader* for the four frames.

### W6 · Reading calendar (WP8)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M1 | Month changes | `.cal-grid[data-enter="next"]` or `"prev"` | `cal-from-right`, `cal-from-left` | opacity; translateX ±12px → 0 | `--dur-3` | standard | — | instant swap | unchanged | `calendar.css` |
| M2 | Selecting a day | none: the cell becomes a sheet at once | — | — | — | — | — | — | — | — |
| M3 | Day detail rows | none: rows replace in place | — | — | — | — | — | — | — | — |
| M4 | ⟶ ⟵ The float | the existing `LibraryFloat` motion | existing | existing | existing | existing | — | existing | existing | `library.css` (unchanged) |

- M1's grid is `overflow: hidden`, so the incoming month never spills over the header or the detail.
- Pressing ‹ or › again during M1 restarts it from the current state (Phase 28 §1 rule 5). Holding Page Up or
  Page Down repeats it at the key-repeat rate, so each step's animation is cut short: that's expected.

### W3 · Connections (WP5)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| N1 | Thread curves draw | `.thread[data-drawing] .curve` with `--i` | `m-draw` (existing) | stroke-dashoffset 1 → 0 | `--dur-3` | standard | `min(calc(var(--i) * var(--stagger)), var(--dur-3))`: 40ms each, ≤ 240ms | drawn complete | **flourish:** drawn complete | `connections.css` |
| N2 | Paper dots appear | `.thread[data-drawing] .dot` with `--i` | `m-pop` (existing) | opacity; scale | `--dur-2` | spring | `min(calc(var(--i) * var(--stagger) + var(--dur-2)), var(--dur-4))`, ≤ 360ms | shown | **flourish:** shown | `connections.css` |
| N3 | ⟶ ⟵ The float | the existing `LibraryFloat` motion | existing | existing | existing | existing | — | existing | existing | — |
| N4 | Tab switch (Cites ⇄ Cited by) | none: `IndexTabs` swap at once | — | — | — | — | — | — | — | — |

- `--i` orders curves from the centre outwards: the nearest-to-middle paper on each side is 0, alternating sides.
  The whole drawing finishes within 600ms.
- `data-drawing` is set once per float open and removed on the last dot's `animationend` or after the fallback
  timer. Reopening the float for the same paper draws again; switching tabs doesn't.

### W4 · Desk layouts (WP6)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Y1 | ⟶ Panes from a layout appear | `.pane[data-layout-enter]` | `pane-in` | opacity 0 → 1 | `--dur-3` | enter | the active pane at once; the others when the active pane's `firstPaint` fires (brief R17) | shown at once | unchanged | `layouts.css` |
| Y2 | ⟶ ⟵ Dialog and float | the existing dialog and `LibraryFloat` motion | existing | existing | existing | existing | — | existing | existing | — |
| Y3 | Reordering in the float | none: the row moves at once and keeps focus | — | — | — | — | — | — | — | — |
| Y4 | Reload restore | none: panes appear in their end state, and no `split-open` art plays | — | — | — | — | — | — | — | — |

- Y1 is opacity only: the window tree is laid out before the first frame, so nothing moves into place.
- `layouts.css` is lazy, so Y1's rule has to be loaded before panes are marked. `openLayout` imports the layouts
  chunk first (it already has to, to deserialize), and the reload path (Y4) doesn't use Y1 at all.

### W2 · On your desk (WP4)

There is no new motion. The peek card already has its own entrance, and the desk row is built in its final state
with the rest of the card. Bibliography marks appear with their page, in the end state (Phase 28 §1 rule 7).
*Open beside* uses the existing split behaviour.

## Coverage check

| Row family | Spec | CSS block | Board scene | Evidence (work order) |
| --- | --- | --- | --- | --- |
| H1–H2 | above | W5 | *Shelf* (Replay first visit) | WP7 `shelf--reduced.png`, a mid-settle frame |
| V1–V6 | above | W7 | *Library → reader* (Replay pull, Replay landing) | WP9 frames at 0%, 40%, 100% |
| M1 | above | W6 | *Reading calendar* (static: judge M1 in the app) | WP8 `calendar--reduced.png`, a mid-slide frame |
| N1–N2 | above | W3 | *Connections* (Replay thread) | WP5 `thread--reduced.png`, a mid-draw frame |
| Y1 | above | W4 | none (opacity only; judge it in the app) | WP6 the reload before-and-after pair |
