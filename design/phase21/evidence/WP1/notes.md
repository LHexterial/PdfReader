# WP1 · The empty desk

Empty Recent reading now shows the wide desk or night scene, with a separate sheet-to-empty sequence for standard windows.
The reserved box stays in the entry stylesheet. The wide scenes and the small drawings load through their own lazy paths.
Each form factor records its first visit only after the drawing mounts. First steps and populated Recent reading omit the new art.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| §4.3 describes entry CSS as unchanged, and WP1 requires the welcome stylesheet to reserve both boxes | Entry CSS grows by 30 B and stays within the 132,960 B cap | The reservation needs the 1024 × 820 media query before the artwork's lazy stylesheet arrives |
| Scene strokes follow the drawing's own 2 px width | `WelcomeScene.css` sets `stroke-width: 2` on the scene SVG | The shell rule `svg { stroke-width: 1.75 }` in `app.css` overrides SVG presentation attributes. Without it the scenes draw lighter than the master art (added in the post-review pass) |
| Mark the scene seen once it has drawn | Only `desk-hero` writes the draw-once record. The dark night scene, always still, writes nothing | Otherwise a dark wide visit would stop the light desk from ever drawing (post-review fix, covered in `phase21Welcome`) |

## Open questions

None. A first wide visit in Dark records the wide visit when the night scene mounts. The night scene is always still. Light and Sepia share the wide visit record, and 1280 × 800 uses the independent standard record.

## Sizes

Raw production bytes measured against the merged WP0 commit `c72ba3a`.

| Asset | Before | After | Change |
| --- | ---: | ---: | ---: |
| Entry JS | 245,603 | 245,700 | +97 |
| Entry CSS | 124,860 | 124,890 | +30 |
| Shared ornaments CSS | 9,561 | 9,561 | 0 |
| Total raw core JS | 813,474 | 813,571 | +97 |
| Existing lazy `WelcomeOrnaments` JS | 2,116 | 5,302 | +3,186 |
| New lazy `WelcomeScene` JS | — | 4,482 | +4,482 |
| New lazy welcome artwork CSS, emitted as `WelcomeOrnaments-*.css` | — | 242 | +242 |

The 35 entries in `CORE_ASSETS` have the same membership after normalizing hashes. The welcome art chunks are absent from `dist/index.html` and the precache. The new SVGs are absent from every precached JS and CSS file.

## Layout shift

| Interaction | CLS total |
| --- | ---: |
| Light/en at 1440 × 900, recorded from navigation through assembly with the wide scene request held open | 0 |

Headless Chromium 158 used the brief's `PerformanceObserver` calculation, including entries marked as recent input. Releasing the blocked response kept the art box at 560 × 280 and left the message and composer at the same coordinates. Memory stayed empty until the art mounted. A live viewport resize at 1280 × 800 swapped the 132 × 99 box for the wide box and preserved the two distinct first-visit records.

## Tests

- `tests/phase21Welcome.test.tsx` covers all five art choices, both Dark memory states, first and returning mounts, separate first-visit records, the resolved Dark theme, and suppression during First steps or when recents exist.
- No older tests were edited. The focused run with `phase16Welcome` and `firstSteps` passed 26 tests. Three consecutive full Vitest runs passed 99 files and 1,422 tests each. Type checking and the production build passed.
- Real Chromium checked fresh and returning visits, all three themes and both languages, the application and system reduced-motion paths, and browsers with First steps or with 1 or 2,000 recent documents. The first-visit art shows the finished frame under reduced motion. Forced colours preserve the drawing through a `Canvas` paper fill under the system stroke.
- The hit-target audit flagged zero controls in the wide empty state. The contrast checks passed 221/221 and 45/45 pairs. The spacing audit counted 35 of 40 permitted off-grid values and no unmarked declarations.

## Temporary edits for evidence

No application source changes. The separate Playwright script used disposable browser contexts and seeded valid application preferences, the First steps flag, and recent documents for the checks that needed them. It held the wide module's HTTP response to observe the empty reservation, and emulated reduced motion, forced colours and increased contrast.

## Evidence index

| PNG | State |
| --- | --- |
| `empty-wide--light--en.png` | Paper desktop scene at 1440 × 900, English |
| `empty-wide--light--zh.png` | Paper desktop scene at 1440 × 900, Simplified Chinese |
| `empty-wide--sepia--en.png` | Sepia desktop scene at 1440 × 900, English |
| `empty-wide--sepia--zh.png` | Sepia desktop scene at 1440 × 900, Simplified Chinese |
| `empty-wide--dark--en.png` | Dark night scene at 1440 × 900, English |
| `empty-wide--dark--zh.png` | Dark night scene at 1440 × 900, Simplified Chinese |
| `empty-standard-first--light--en.png` | First sheet at 1280 × 800, Paper and English |
| `empty-standard-return--light--en.png` | Returning empty reading at 1280 × 800, Paper and English |
| `empty-standard-return--dark--en.png` | Returning empty reading at 1280 × 800, Dark and English |
| `empty-wide--reduced.png` | Finished Paper scene on a first wide visit with the app's reduced motion setting |
