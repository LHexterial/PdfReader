# WP11 · Close-out

The integration branch now identifies itself as v0.12.0 in About, workspace exports and the package manifests.
The welcome update card uses the two approved messages and the 0.12 dismissal key.
[Style guide v1.5](../../../STYLE_GUIDE.md) and the [Chinese resolution](../../../../resolutions/21-phase21-resolution.md) record the final surface rules and verification.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Sync the LexiPDF Design System artifact | Updated the repository guide only | The private web artifact has no editable source in this checkout or available connection |
| Check layout stability | Reported nonzero changes for adding content, reordering tools and narrowing results separately in resolution §3.1 | These operations change the content itself. The follow-up separator contributes to form movement as new exchanges arrive |
| Check the component guards | Scanned Phase 21 additions and checked the existing exceptions | The original endpaper alpha mask uses a black stop. The existing AI context action uses the icon permitted in §7. No added artwork uses star shapes or new sound effects |

## Open questions

None. Release publication and remote pushes were outside the work order.

## Sizes

Raw production bytes. Before WP11 → after WP11. The resolution also reports the pre-Phase 21 baseline.

| File | Before | After |
| --- | ---: | ---: |
| Entry JS | 217472 | 217435 |
| Entry CSS | 125026 | 125026 |
| Shared ornament CSS | 8672 | 8672 |
| AboutPane JS | 3051 | 3082 |
| AboutPane CSS | 1988 | 1988 |
| Shared package version JS | — | 30 |

CORE_ASSETS membership unchanged from WP10 at 36. The additional version module contains only the exported version string. No new art or motif module entered the precache. The entry and the preloaded i18n module together total 248784 B, up 3181 B against the original unsplit entry. The entry alone remains below the §4.3 limit.

## Layout shift

Chromium observed all layout-shift entries including recent input. Observations start after choosing the viewport. Desktop navigation measured eight rows inside a 660 px dialog, with client and scroll heights of 658 px. About and the phone list introduced no targets below 32 px.

| Interaction | Before | Final |
| --- | ---: | ---: |
| Close Settings | 0.095287 | 0 |
| Select About from command palette | 0.012020 | 0 |
| Switch to About under either reduced-motion setting | 0.001158 | 0 |
| Initial Backup load under either reduced-motion setting | 0.004309 | 0 |
| Phone category list to About and back | 0 | 0 |

Grid tracks and flex direction persist through the exit transition. Reduced motion uses the selected tab background directly. The secondary Close action at the bottom of Backup waits for the form while the title-bar Close action stays available.

## Tests

Type checking and production build passed. Vitest with four workers passed 108 files and 1473 tests on each of three consecutive runs (30.66, 30.58 and 30.86 seconds). Contrast audits passed 221/221 and 45/45. Spacing audit counted 38 with zero unmarked. All 894 message keys match and no Chinese message ends in a full stop.

- phase6Pwa checks the lazy art, version and About prefixes against emitted files and the precache.
- phase18Ornaments now requires exact equality of used and defined motif names.
- phase16Welcome verifies the revised update messages and dismissal key.
- phase7Ui and phase14ReadingSession check the export version. The historical import fixture remains on 0.11.0.

## Temporary edits for evidence

External Playwright runners visited the Vite app at port 5191 in isolated contexts at 1440 × 900 and 1×. The six runs covered Light, Sepia and Dark in English and Simplified Chinese. Light Chinese used app Reduced and Dark Chinese used system reduced motion. A separate About run covered all six combinations with normal motion, plus 1280 × 800, 375 × 812, both reduced settings, increased contrast and forced colors.

Each walk began on the wide empty desk, replayed all four onboarding steps and opened a generated five-page PDF. It opened Reading aids, searched for a word, split with Alt+W then V, reached the document ending, showed a finished session and downloaded the image. It then revealed and graded a saved word, triggered an eye rest and opened Backup and About. All six downloads measured 1080 × 1350. Preferences, a word and a timed session were seeded via application stores. No fixture or runner was committed.

No extra motion loop or repeated motif appeared on a single surface in the walk. The document ending and the overlaid session card each carry their own finish seal. The print places cloth on the binding and a vine on the inner page. The review ruling clears for the answer. Both reduced settings showed the finished art.

## Evidence index

[Seven refreshed About captures](../WP10/notes.md#evidence-index) show the final version. WP1–WP9 retain their individual state captures. WP11 adds no separate required PNG.
