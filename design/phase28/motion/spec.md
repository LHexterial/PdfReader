# Phase 28 · motion specification

Every animation in Phase 28, one row each. The CSS for every row is in [`phase28.next.css`](phase28.next.css), and
the board scenes run that exact CSS: press **Replay** with **Slow ×4** to judge the easing. Where this file and
the CSS disagree, tell the lead; don't pick one.

**Tokens** (`src/styles/motion.css`):

| Token | Value |
| --- | --- |
| `--dur-1` | 100ms |
| `--dur-2` | 160ms |
| `--dur-3` | 240ms |
| `--dur-4` | 360ms |
| `--dur-folio-hold` | 1200ms |
| `--dur-pulse` | 650ms |
| `--stagger` | 40ms |
| `--exit-factor` | .7 |
| `--ease-standard` | `cubic-bezier(.2, 0, 0, 1)` |
| `--ease-enter` | `cubic-bezier(.05, .7, .1, 1)` |
| `--ease-exit` | `cubic-bezier(.3, 0, .8, .15)` |

`tests/phase15MotionTokens.test.ts` fails on any literal from 2ms to 999ms in `src/` CSS. Write every duration and
delay with tokens, as the kit does: `calc(var(--dur-2) * var(--exit-factor))` is 112ms. Never write `112ms`.

## 1. The rules every row follows

1. **Properties.** Animate only `opacity`, `transform` (including the `scale` and `translate` properties) and
   `clip-path`. Never animate width, height, top, left, margin or anything else that runs layout.
2. **State attributes.** A component marks a node `data-state="entering"` when it mounts, and removes the
   attribute on `animationend`. To leave, it sets `data-state="leaving"` and unmounts on `animationend`, **or after
   a fallback timer of the row's duration plus 50%**. Under reduced motion `animationend` may never fire, so the
   timer is required. Components that cancel a leave (pointer returns to the tooltip) clear the timer.
3. **Reduced motion.** Two paths, both required: `@media (prefers-reduced-motion: reduce)` scoped by
   `html:not([data-motion="full"])`, and `html[data-motion="reduced"]`. Under either, nothing travels. A row's
   *Reduced* column says what's left: a `--dur-1` fade, or the end state at once.
4. **Small touches off** (`html[data-delights="off"]`, set by `useAmbienceEffects`) removes only the rows marked
   **flourish**. Functional motion (a tooltip appearing, a card moving into place) stays.
5. **Interruption.** Starting a row's motion again while it's running restarts from the current visual state,
   never from a jump. For keyframe rows, remove and re-add the attribute in the next frame. For transition rows, set
   the new transform.
6. **Where it goes.** Each row's CSS goes into the stylesheet named in *Lands in*, with its reduced-motion and
   Small-touches blocks next to it (brief §4.5). There is no shared Phase 28 motion file in `src/`.
7. **Nothing animates on first paint.** Restored placeholders, existing search ticks after a reload, and highlights
   already on a page appear in their end state.

## 2. The motion table

**Key.**
- ⟶ an entering row; ⟵ a leaving row.
- *Exit* is `--exit-factor` applied: `calc(<duration> * var(--exit-factor))`.
- **Hook** is the selector and attribute the component sets.

### W1 · Tooltips (WP2)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | ⟶ Tooltip, cold | `.tip[data-state="entering"]` | `tip-in` | opacity 0→1; translateY `--tip-from` (−4px; 4px when on top; 0 at the sides) | `--dur-2` | enter | 500ms pointer, 300ms focus: **JS timers**, not CSS delays | `tip-warm` at `--dur-1` | unchanged | `tooltip.css` |
| T2 | ⟶ Tooltip, warm | `.tip[data-state="entering"][data-warm]` | `tip-warm` | opacity | `--dur-1` | standard | none, inside the 600ms warm window | same | unchanged | `tooltip.css` |
| T3 | ⟵ Tooltip | `.tip[data-state="leaving"]` | `tip-out` | opacity | exit of `--dur-2` | exit | none | `tip-out` at `--dur-1` | unchanged | `tooltip.css` |
| T4 | Comment preview | same as T1–T3, through `TooltipHost.show` | — | — | — | — | 500ms over the highlight | as T1 | unchanged | `tooltip.css` |

- A tooltip moving between two targets inside the warm window doesn't leave and re-enter. It **moves** with no
  transition (re-anchored in one frame) and shows T2.
- The timing constants (500, 300, 600) are JS. Keep them in `tooltipHost.ts` as named constants next to the
  `DURATION` import, not in CSS.

### W2 · Selection unit label (WP3)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Unit label hold | `.selection-unit[data-fresh]` | `unit-hold` (in 0–12%, hold to 88%, out) | opacity | `calc(var(--dur-folio-hold) + var(--dur-2))` ≈ 1.36s | standard | none | no animation; the label stays until the popover closes | unchanged | `selectionUnitLabel.css` (brief R30) |

- The popover header's original text sits underneath, `opacity: 0` while the label shows, and returns as the label
  fades. It's the same box, so nothing moves.

### W3 · Scrub card (WP6)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | ⟶ Card | `.scrub-card[data-state="entering"]` | `scrub-in` | opacity; translateX 6px→0 (from the rail) | `--dur-2` | enter | after 4px of drag | `tip-warm` at `--dur-1` | unchanged | `scrub.css` |
| C2 | ⟵ Card | `.scrub-card[data-state="leaving"]` | `scrub-out` | opacity; translateX 0→6px | exit of `--dur-2` | exit | on release or cancel | `tip-out` at `--dur-1` | unchanged | `scrub.css` |
| C3 | Card follows the pointer | `transform: translateY()` set in rAF | — | transform | none: every frame | — | — | same | unchanged | `ScrubCard.tsx` |
| C4 | Page bitmap arrives | `.scrub-band .bitmap` | `fade-in` | opacity | `--dur-2` | standard | when decoded | none (shows at once) | unchanged | `scrub.css` |

- Skeleton lines come from `PageSkeleton`, with its shimmer off: the card is on screen briefly, and shimmer reads as
  loading noise there.

### W4 · Second pass (WP9)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | ⟶ ⟵ The shade | the existing skim mask | skim's own fade | opacity | `--dur-3` in, exit of `--dur-3` out | skim's | none | at once | unchanged | `skim.css` (unchanged) |
| P2 | Current-stop ring moves | `.pass-current-ring` | transition | transform | `--dur-2` | standard | — | jumps | unchanged | `pass/pass.css` |
| P3 | Scroll to the next stop | `scrollToAnchor` with the reading line | — | scroll | the app's smooth scroll | — | — | instant scroll | unchanged | — |
| P4 | Comment line | `.pass-chip .note` | `fade-in` | opacity | `--dur-2` | standard | on arrival at the stop | at once | unchanged | `pass/pass.css` |
| P5 | Empty chip text | `.pass-chip[data-empty]` | `fade-in`, then held 2s by JS, then T3 | opacity | `--dur-2` | standard | — | at once | unchanged | `pass/pass.css` |
| P6 | Map dimming | `.margin-map[data-pass] .margin-mark:not([data-kind="annotation"])` | transition | opacity 1 → .3 | `--dur-3` | standard | — | at once | unchanged | `navigation.css` (WP6) |

- See `assets/animated/anim-second-pass.svg` for the sequence.

### W7 · Placeholders (WP5)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | ⟶ Slip drops | `.placeholder-slip[data-state="entering"]` | `slip-drop` | opacity; translateX from `--slip-from` (−8px; +8px on `data-side="left"`) | `--dur-3` | enter | none | `tip-warm` at `--dur-1` | unchanged | `placeholders.css` |
| L2 | ⟵ Slip lifts | `.placeholder-slip[data-state="leaving"]` | `slip-lift` | opacity; translateX to `--slip-from` | exit of `--dur-2` | exit | none | `tip-out` at `--dur-1` | unchanged | `placeholders.css` |
| L3 | Jump landing | the existing paragraph pulse (`PdfPage`'s `pulseRect` → `.paragraph-pulse`) | `paragraph-pulse` | existing | existing | existing | — | existing | existing | — |
| L4 | Notch on the map | `.margin-placeholder` | `tip-warm` | opacity | `--dur-1` | standard | — | at once | unchanged | `navigation.css` (WP6) |

- When the fourth drop replaces the oldest, the oldest slip runs L2 and the new one L1 **at the same time**.

### W8 · Page finder (WP4)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | ⟶ Finder | `.page-finder[data-state="entering"]` | `finder-in` | opacity; translateY −4px→0 | `--dur-2` | enter | on focus | `tip-warm` at `--dur-1` | unchanged | `pageFinder.css` |
| F2 | ⟵ Finder | `.page-finder[data-state="leaving"]` | `tip-out` | opacity | exit of `--dur-2` | exit | — | `tip-out` at `--dur-1` | unchanged | `pageFinder.css` |
| F3 | Candidate list changes | none | — | — | — | — | — | — | — | — |
| F4 | Wheel step | `RollingDigits` (existing) | existing | existing | existing | existing | ≥ 80ms between steps (JS) | existing | existing | — |

- F3 is deliberate: rows replace in place while typing. Animating them would make the list hard to read.

### W9 · Drag out (WP7)

There is no motion of our own. The drag image is the platform's. The card is built in its final state.

### W10 · Ink removal and recolour (WP10)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I1 | ⟵ Highlight erases | `.annotation-mark[data-leaving]::before` | `ink-lift` (`ink-lift-rtl` under `[dir="rtl"]`) | clip-path inset grows from the reading start; opacity → .4 | `--dur-3` | exit | `--stroke-index` × `--stagger`, as the ink-on | removed at once | **flourish:** removed at once | `viewer/ink.css` (brief R30) |
| I2 | ⟵ Underline, strikethrough | `:is(.mark-underline, .mark-strikethrough)[data-leaving]::before` | `ink-line-lift` | scaleX → 0 | `--dur-3` | exit | as I1 | at once | **flourish** | `viewer/ink.css` |
| I3 | ⟵ Area | `.mark-area[data-leaving]` | `ink-area-unfill` | opacity → 0 | `--dur-3` | exit | — | at once | **flourish** | `viewer/ink.css` |
| I4 | ⟵ Sticky marker | `.annotation-markers .annotation-marker[data-leaving]` | `note-pop` with `animation-direction: reverse` | transform, opacity | `--dur-2` | exit | — | at once | **flourish** | `viewer/ink.css` |
| I5 | Recolour | `.annotation-mark[data-prev-color]::after` with `--prev-rgb` | `recolour-out` | opacity of the previous colour → 0 | `--dur-3` | standard | — | at once | **flourish** | `viewer/ink.css` |
| I6 | Undo of delete | the existing `data-fresh` ink-on | existing | existing | existing | existing | — | existing | existing | — |

- Rotation: at 90° and 270° page rotation the reading direction is vertical. Swap the inset axis
  (`inset(0 0 100% 0)` and the reverse) under the `:is([data-rotation="90"], [data-rotation="270"])` ancestor that
  the ink-on rules in `annotations.css` already use (`ink-line-vertical`).
- More than 200 rects on a page: skip I1–I4 and fade the whole group with I3's keyframes.
- See `assets/animated/anim-ink-lift.svg`.

### W11 · Review stack (WP12)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 | ⟵ Again: into the pile | `.review-card-sheet[data-exit="again"]` | `card-to-pile` | opacity; translateY 8px, scale .97 | `--dur-3` | exit | — | `tip-out` at `--dur-2` | **flourish:** `tip-out` | `ReviewDeck.css` |
| R2 | ⟵ Hard, Good, Easy: to the done side | `[data-exit="done"]` | `card-to-done` | opacity; translateX −24px | exit of `--dur-3` | exit | — | `tip-out` | **flourish:** `tip-out` | `ReviewDeck.css` |
| R3 | ⟶ Next card rises | `[data-enter="pile"]` | `card-from-pile` | opacity .7→1; translateY 4px, scale .985 → none | `--dur-3` | enter | starts with R1 or R2 | `fade-in` at `--dur-2` | **flourish:** `fade-in` | `ReviewDeck.css` |
| R4 | ⟶ Undo returns the card | `[data-enter="undo"]` | `card-from-done` | opacity; translateX −24px → 0 | `--dur-3` | enter | — | `fade-in` | **flourish:** `fade-in` | `ReviewDeck.css` |
| R5 | Interval labels change | `.review-interval` | transition | opacity | `--dur-1` | standard | — | none | unchanged | `ReviewDeck.css` |
| R6 | Stack sheets | `.review-stack > i` | none: count changes swap at once | — | — | — | — | — | — | `ReviewDeck.css` |

- R3 starts at the stack's second-sheet transform, so the next card visibly *is* the sheet that was under it.
- No 3D transforms (no `rotateX`, `rotateY` or `perspective`).

### W12 · Search ticks (WP6)

| # | Motion | Hook | Keyframes | Properties | Duration | Easing | Delay | Reduced | Delights off | Lands in |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| K1 | ⟶ New ticks settle | `.margin-mark[data-kind="search"][data-settle]` with `--i` | `tick-settle` | opacity; `scale: 0 1 → 1` from the rail's right edge | `--dur-2` | enter | `min(calc(var(--i) * var(--stagger) * .4), var(--dur-4))`: 16ms each, capped at 360ms | at once | unchanged | `navigation.css` |
| K2 | ⟵ Old ticks leave | `[data-leaving]` | `tip-out` | opacity | exit of `--dur-2` | exit | — | at once | unchanged | `navigation.css` |
| K3 | Current match glides | `.margin-current` | transition | transform (translateY) | `--dur-2` | standard | — | jumps | unchanged | `navigation.css` |

- `--i` is the tick's index **in document order among the new ticks**, so a fresh search settles top to bottom.
- A tick whose key (brief R14) already existed gets no `data-settle`.

## 3. How tests check motion

jsdom runs no animations, so tests assert the **hooks**:
- The attribute is set and removed at the right moments. Use fake timers for the fallback timer in §1 rule 2.
- Under reduced motion, the leaving node is gone after the fallback timer, with no `animationend` fired.
- `data-settle` is present only on new keys, and `--i` is in order.
- Constants come from `DURATION` and `STAGGER_MS` (`src/utils/motionTokens.ts`, as the Phase 15 test imports them), never from repeated literals.

Browser evidence checks the look: one mid-motion screenshot per row family (use Slow ×4 in the board for reference,
and a temporary `animation-play-state: paused` in the app, listed under *Temporary edits*), and an end-state
screenshot under reduced motion.
