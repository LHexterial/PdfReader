# WP2 · First steps scenes

Steps 1–3 use the read, learn and annotate scenes with a 192 × 120 art box and fixed 1.75 px master strokes at 1×. The art is still, with one clay accent per scene.
Step 4 keeps the existing platform shortcut keycaps. The onboarding copy, actions, step transition and narrow stacked layout all keep their existing behavior.
First steps reserves space for its three navigation actions and for the third line of copy at very narrow widths. The indicators now change shape inside fixed boxes.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Run the dev server on port 5173 | Captured the real app on port 5174 | WP1 used 5173 in its separate worktree |
| Keep the entry bundle free of SVG strings | All three onboarding scenes are in the existing lazy FirstStepsArt chunk. The entry retains its two documented WP0 shell SVG strings | The check and key border predate WP2 |
| Brief §WP2 shows Back and Next side by side, with Done on the last step | Done, Back and the primary button sit in a named-column grid that is right-aligned. Back and the primary button keep the same x on every step. Done appears to their left on the last step | The first version reserved three fixed-width slots, which left a 68 px gap before the primary button on steps 1–3 and clipped long Chinese labels. The grid keeps the stable positions without the gap (post-review fix) |
| Step dots animate their active width | Dots are clipped inside a fixed box. With reduced motion only the colour changes | The changing width moved the action row (0.00416 at 375 px) |

## Open questions

None.

## Sizes

Raw production bytes from separate builds of WP0 (`c72ba3a`) and WP2:

| Asset | Before | After |
| --- | ---: | ---: |
| Entry JS | 245,603 | 245,507 |
| Entry CSS | 124,860 | 124,860 |
| Shared ornaments CSS | 9,561 | 9,561 |
| FirstSteps JS | 3,814 | 3,716 |
| FirstSteps CSS | 3,222 | 3,767 |
| FirstStepsArt JS | 652 | 3,276 |

New chunks: none. CORE_ASSETS membership unchanged: yes, 35 entries after normalizing hashes. Both First steps chunks and their CSS remain outside the precache and entry HTML.

## Layout shift

Measured in Chromium 158 at 1× with the brief’s `layout-shift` observer, including entries immediately after input. Each run clicked through steps 1 → 2 → 3 → 4 → 3 → 2 → 1. The table gives the constant card and welcome-column heights throughout each run.

| Interaction | CLS total | Card × column height |
| --- | ---: | --- |
| Desktop 1440 × 900, Light EN, Sepia EN/中文, Dark EN/中文 | 0 | 164 × 584 px |
| Stacked 375 × 812, Light EN/中文 | 0 | 265.375 × 691.375 px |
| Stacked 640 × 900, Light EN | 0 | 265.375 × 717.375 px |
| Desktop card at 641 × 900, Light EN | 0 | 164 × 630 px |
| Stacked 320 × 812 (EN/中文) and 360 × 812 (EN), Light | 0 | 287.0625 × 713.0625 px |
| Desktop 1440 × 900, system reduced motion and app Reduced, Light EN | 0 | 164 × 584 px |
| Desktop 1440 × 900, forced colors and higher contrast, Light EN | 0 | 164 × 584 px |

Before reserving the navigation positions, the action group shifted when Back and Done appeared. The initial run recorded 0.00130 at 1440 px in English, 0.00108 at 1440 px in Sepia Chinese, 0.00416 at 375 px in English, and 0.00313 at 375 px in Chinese. All visible action buttons fit and stayed in order at the tested widths, including the Chinese Back label on one line.

At 320 px, different body line counts initially produced card heights of 265.375 and 287.0625 px. A three-line reservation through 360 px kept the heights equal. The indicators had a pre-existing width change that registered about 0.00000417 when reduced motion removed transitions. They now use clipping for the same dot and pill shapes inside a fixed box.

Both reduced-motion settings showed the finished scenes with step animation disabled. Normal and high-contrast scenes preserved the fixed stroke, and forced colors supplied a system stroke. The hit-target audit found the existing Skip control and four dots below 32 px in one dimension. Their hit-box geometry is unchanged.

## Tests

- `tests/phase21FirstSteps.test.tsx` verifies the three scene names, 320 × 200 source viewBox, still and fixed-stroke attributes, and the existing shortcut keycaps for step 4.
- `tests/firstSteps.test.tsx` and its step flow remain unchanged. The two First steps files passed all seven targeted tests.
- `npx tsc --noEmit` and `npm run build` passed. The final three consecutive `npx vitest run --reporter=dot` runs each passed all 99 files and 1,413 tests. During an earlier run alongside browser capture, one existing Phase 15 column-view test timed out waiting for a reader slot. It passed on a targeted rerun and on the final full runs.
- Both contrast scripts passed (221/221 and 45/45). The spacing audit reported 35 off-grid values and zero unmarked declarations.

## Temporary edits for evidence

No source edits. Playwright and Chromium ran from a temporary directory with fresh browser contexts. The runner selected the themes, desktop language and app motion preference in Settings, used the browser locale for narrow Chinese probes, and emulated system motion and contrast media features.

## Evidence index

All images are from the real app at 1440 × 900 with device scale 1.

| PNG | State |
| --- | --- |
| `first-steps-1--light--en.png` | Read scene, Light EN |
| `first-steps-2--light--en.png` | Learn scene, Light EN |
| `first-steps-3--light--en.png` | Annotate scene, Light EN |
| `first-steps-4--light--en.png` | Shortcut keycaps, Light EN |
| `first-steps-1--dark--en.png` | Read scene, Dark EN |
| `first-steps-2--dark--en.png` | Learn scene, Dark EN |
| `first-steps-3--dark--en.png` | Annotate scene, Dark EN |
| `first-steps-4--dark--en.png` | Shortcut keycaps, Dark EN |
| `first-steps-2--sepia--zh.png` | Learn scene, Sepia 中文 |
| `first-steps--reduced.png` | Finished read scene, app Reduced |
