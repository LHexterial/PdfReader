# WP5 · Session keepsakes

Reading sessions record a first finish when a reader visits the final page after starting with saved progress below it.
The summary card marks a finish with a seal and a reached goal with a banner. A hanging quote replaces the clay rule. The deckle is its only motif.
Save as image prints the same milestones on a themed bookplate. Only the print uses the vine, above its footer.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Keep the quote padding | Added the old 3 px border width to the existing padding | Preserves the exact 15 px text inset after removing the rule |
| Existing tokens hide motifs in increased contrast | Hid the card deckle in a card-local increased-contrast rule | Chromium still painted the strong motif with the line token |
| Keep the close button beside the seal | Applied the existing hit class to the close button | The hit audit flagged its original 28 × 28 area. The visual box stays the same |
| Keep the entry free of SVG strings | Left the existing check and key border intact | They predate WP5 and are documented in WP0. All WP5 art stays lazy |

## Open questions

None. Eligibility uses the document's saved lastPage and numPages when a new working session starts. Switching away and returning within the grace period retains that snapshot and the pages visited. Returning to an earlier page after reaching the last one still counts. A session starting at or beyond the end is ineligible. Older sessions omit finishedDocument. The shared session sanitizer accepts the optional boolean for storage and opt-in backup restore. No database version change or migration was needed.

## Sizes

Raw production bytes against phase21-kit at `2cf5f57`, before integration with the parallel WP4 branch.

| Asset | Before | After | Change |
| --- | ---: | ---: | ---: |
| Entry JS | 246,710 | 216,318 | −30,392 |
| Entry CSS | 124,938 | 124,938 | 0 |
| All precached JS | 814,572 | 815,702 | +1,130 |
| Shared ornaments CSS | 9,561 | 8,541 | −1,020 |
| Reading CSS | 5,949 | 6,559 | +610 |
| SessionEndCard JS | 5,102 | 9,301 | +4,199 |
| sessionImage JS | 3,617 | 6,725 | +3,108 |
| Shared page-mark JS | — | 413 | +413 |
| Shared i18n JS | — | 31,349 | +31,349 |

CORE_ASSETS unchanged — no. The build split existing shell code into a preloaded i18n chunk, bringing the count from 35 to 36. Entry JS plus this chunk grew by 957 bytes. The new shared page-mark and both keepsake chunks stay outside index.html and the service worker precache. The image renderer loads rasterizeArt in its lazy graph. The shared ornament tile set was regenerated after removing vine-trail from MOTIFS.

## Layout shift

Chromium PerformanceObserver recorded every layout-shift entry from showing the card, including recent input.

| Interaction | CLS total |
| --- | ---: |
| Both milestones, Light, Sepia and Dark in English and Chinese | 0 |
| Plain card, Light English | 0 |
| Save as image, all four downloads | 0 |
| App Reduced and system reduced motion, Light English | 0 |
| Forced colors and increased contrast, Dark Chinese | 0 |
| Oversized label falling back to the check and full sentence | 0 |

The seal measured 28 × 28. The 200 × 50 banner labels measured 77 px in English and 48 px in Chinese within the 115 px band. The fallback retained a 50 px row and the same 354 px card client height. Both reduced-motion paths displayed the final frame with animation disabled. Forced colors and increased contrast hid the deckle and kept the goal readable. The Phase 18 hit audit returned no findings on the captured desktop cards.

## Tests

New tests in `tests/phase21Keepsake.test.tsx` (8 cases)

- matches every %s print colour to its token (Light, Sepia, Dark)
- turns animated SVGs into standalone XML and keeps final-frame paint
- skips undecodable art and releases its URL
- remembers crossing the last page after switching and returning, but skips rereads and partial sessions
- round-trips finished and legacy sessions through opt-in backup and storage
- falls back to a visible check and sentence when the loaded font exceeds the band

No older tests changed, including the phase14RhythmUi image test. Type checking and the production build passed. The palette agrees with the table and tokens. The three legacy violet literals are absent from src. Contrast audits passed 221/221 and 45/45 pairs. The spacing audit reported 37 of 40 off-grid values and zero unmarked declarations.

An early concurrent run timed out waiting for a page in bufferScrollAndWindows.test.tsx. All eight cases in that file passed on immediate isolated rerun. A second concurrent batch had two failures in phase11Delights.test.tsx while opening Settings and checking the saved zoom anchor. After the other worktree finished testing, three consecutive full Vitest runs with five workers each passed 102 files and 1,436 tests (23.23 s, 23.56 s and 23.13 s). No timing thresholds or tests were modified.

## Temporary edits for evidence

No evidence-only code was committed. A temporary Playwright runner outside the worktree opened the real Vite app on port 5175 in fresh Chromium contexts. It skipped onboarding, seeded reader preferences through readerStorage, set a 20-minute goal and called recordFinishedSession with either a 38-minute finished session or a 9-minute plain one. The page crossing is tested separately through the tracker. A separate browser check set 40 px letter spacing on the banner label before mount to force the fallback. No override was applied to the committed PNGs.

## Evidence index

The cards are 1440 × 900 screenshots at 1×. All four 1080 × 1350 prints are original downloads from Save as image. The full prints were checked at 50% and 100% against the theme palettes, including the cloth, corners, seal, banner, quote, chips and vine.

| PNG | State |
| --- | --- |
| `card-goal-finished--light--en.png` | Both milestones, Light English |
| `card-goal-finished--light--zh.png` | Both milestones, Light Chinese |
| `card-goal-finished--sepia--en.png` | Both milestones, Sepia English |
| `card-goal-finished--sepia--zh.png` | Both milestones, Sepia Chinese |
| `card-goal-finished--dark--en.png` | Both milestones, Dark English |
| `card-goal-finished--dark--zh.png` | Both milestones, Dark Chinese |
| `card-goal-finished--reduced.png` | Both milestones, Light English, app Reduced |
| `card-plain--light--en.png` | Goal in progress, no seal, quote or words |
| `image-light-full.png` | Complete Light print |
| `image-sepia-full.png` | Complete Sepia print |
| `image-dark-full.png` | Complete Dark print |
| `image-light-minimal.png` | Light print without milestones, quote or words |
