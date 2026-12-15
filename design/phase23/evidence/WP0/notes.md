# WP0 · Kit assets and copy

Added seven icons, three generated SVGs, the crosshatch mask and the empty collection illustration under `src/components`.
Folded the kit into `src/styles/tokens.css` and added 153 rows to each locale, leaving both What’s New values unchanged.
No reader-facing surface changed. The assets have no consumers yet.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Three legacy assertions rejected any `。` | Updated the Phase 15 and 19 assertions under §5.3 to check each zh-CN value with `endsWith('。')`. | The architect confirmed that §4.8 permits internal punctuation and forbids a trailing `。`. |
| WP0 step 3 keeps Phase 18 checks unchanged | Added the architect-approved temporary `awaitingConsumers` set in `tests/phase18Ornaments.test.tsx` for `--motif-crosshatch` only. Every used motif must still be defined. All art checks are unchanged. | WP6/WP9 first consume this tile in Wave 3. Remove the exception and update the WP0 no-import assertion at first use. WP11 should verify removal. |
| Brief §4.6 calls 16 and 20 px `--icon-sm` and `--icon-md` | Tested 16 and 20 px directly and kept existing tokens. | The app and style guide §7 use `--icon-md` and `--icon-lg` for those sizes. |
| Brief §8 requires commits on `phase23/wp0-assets` | Left changes in the worktree. | The Git worktree metadata is mounted read-only. Creating `index.lock` failed and automatic approval review rejected staging. |

## Open questions

Resolved by the architect. Keep `library.differentFileBody` exactly as written in `design/phase23/copy/strings.md`. Its internal `。` separates sentences and its final `？` complies with §4.8.

## Contracts

Used the existing Lucide factory with all seven PURE annotations, the shared `Illustration` wrapper with `paper` and `accent`, the ornament variables and motion classes, and the lazy motif convention. The three SVGs and mask match the export preview byte for byte. Used the existing theme cascade, contrast media queries and `MessageKey` dictionaries. The kit copy takes precedence over Appendix A’s example keys and values. No API changes.

## Sizes

The baseline at `9a35897` matches the final Phase 22 WP11 size table, which includes the post-review fixes. CSS headroom started at 4,056 B, above the 2,688 B phase allowance.

| Entry | Before | After | Growth |
| --- | ---: | ---: | ---: |
| JS | 223,460 B | 223,460 B | 0 B |
| CSS | 128,904 B | 130,155 B | 1,251 B |

The icons-only build also measured 223,460 B of entry JS. CSS growth is within 1,792 B and leaves 2,805 B below 132,960 B. No new chunks. Existing preloaded `en` and `message` chunks grew from 49,452 to 56,589 B and 49,429 to 56,538 B respectively. CORE_ASSETS unchanged (yes). The HTML and precache list match after normalizing asset hashes, with 35 module preloads.

## Performance

Not applicable.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| None | Not applicable |

## Tests

- `tests/phase23Assets.test.ts` covers “renders [icon] with currentColor at 16 and 20” for PinMark, Collections, KeepOnDevice, NotOnDevice, ReadingLog, DeskSearch and TextIndex, “hides the empty collection drawing from assistive technology”, “keeps [art] clean for inline use” for library-shelf, pin-lozenge and spot-text-index, “keeps crosshatch a black mask with no imports before Wave 3”, “matches kit tokens in Paper, Sepia, Dark, high contrast and forced colours” and “matches every non-release copy row in both locales”.
- `tests/phase23Guards.test.ts` runs “checks Phase 23 source rules in [path]” for the §3.1 list. WP11 removes the 35 missing-file skips. No literal duration exemptions. The only colour exceptions are tokens and the exact existing App themeColors declaration.
- The earlier eight-file run passed with 87 tests and 35 skips, including the temporary Phase 18 motif check above. No `.txt` files remain in `src/`.
- TypeScript and the production build passed. Phase 23, 16 and 17 contrast passed 69/69, 221/221 and 45/45 respectively. Spacing measured 38 optical and 0 unmarked.
- Before the ruling, each of three full runs had 1,790 passes, 35 skips and 4 failures. The three punctuation assertions accounted for all four failures because `phase19Panels` checks two document sizes.
- After applying the architect’s ruling, all five requested files passed with 71 tests passed, 35 skipped and 0 failures. The full suite was not rerun. The read-only cache required `npx vitest run tests/phase15MotionTokens.test.ts tests/phase19Labels.test.tsx tests/phase19Panels.test.tsx tests/phase23Assets.test.ts tests/phase23Guards.test.ts --configLoader runner --no-cache`.

## Temporary edits for evidence

None. The shared node_modules cache is read-only. Used Vite’s runner config loader for builds, including Vitest child builds via a process-only NODE_OPTIONS setting, and disabled Vitest disk caches. No repository configuration changes.

## Evidence index

- `icons--paper--en.png` — Cropped Icons section from the Phase 23 review board (`design/phase23/mockups/index.html`) showing all seven concept icons (`PinMark`, `Collections`, `KeepOnDevice`, `NotOnDevice`, `ReadingLog`, `DeskSearch`, `TextIndex`) across Paper, Sepia, and Dark.
