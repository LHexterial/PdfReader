# WP0 · Foundation

The Phase 18 exporter now generates 32 additional SVGs and four per-consumer motif stylesheets. The 14 original SVGs and the six shared motif definitions are byte-for-byte unchanged.
The app has a shared fixed-stroke rule, local draw-once memory, a media-query hook and all 17 new keys in both locales. D4 changes the English backup tabs to sentence case.
Foundation tests cover storage, media-query changes, ornament exports and precache isolation. The new SVGs and motif stylesheets have no consumers in WP0.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| WP0 step 9 requires equality between defined and referenced motifs while WP0 passes independently | Every used motif must be defined. An unused definition is temporarily permitted only for the four explicitly listed new motifs. The test also requires all four definitions to exist | WP6 adds `ruled-lines` and WP9 adds `type-lines`, `dot-grid` and `halftone-fade` after WP0 has landed. Once those WPs merge, WP11 should remove `awaitingConsumers` and assert `expect([...used].sort()).toEqual([...defined].sort())`. Approved sequencing exception |
| WP0 acceptance calls for identical entry JS bytes alongside all new bilingual copy | The built `index-*.js` and entry CSS have the same byte counts. Two existing precached translation chunks grow by a combined 1,788 B | Vite emits the English and Simplified Chinese catalogs in the existing `en-*.js` and `message-*.js` chunks. Record those bytes separately from the entry bundle |
| Brief §4.3 says there are no SVG strings in the entry chunk | No Phase 21 SVG enters the entry chunk. The two strings already in the v0.11 shell are still the Phase 18 `check.svg` and `key-border.svg` | `ToastHost` and `WhatsNewCard` statically consume these existing shell ornaments and are outside WP0's file scope. The two emitted strings exactly match the unchanged exports |

## Open questions

None for WP0. Section 4.3's wording about the two existing shell ornaments is recorded above for the final review.

## Sizes

Raw bytes from `npm run build` on integration baseline `b882904` and on the WP0 branch:

| Asset | Before | After | Change |
| --- | ---: | ---: | ---: |
| Entry JS `index-*.js` | 245,603 | 245,603 | 0 |
| Entry CSS `index-*.css` | 124,860 | 124,860 | 0 |
| Shared `ornaments-*.css` | 9,493 | 9,561 | +68 |
| Preloaded English `en-*.js` | 41,246 | 42,157 | +911 |
| Preloaded translation `message-*.js` | 41,306 | 42,183 | +877 |
| Total raw JS across `CORE_ASSETS` | 811,686 | 813,474 | +1,788 |

New production chunks: none. `CORE_ASSETS` membership is unchanged after normalizing content hashes, with 35 entries in both builds. Only the entry and two translation JS filenames receive new hashes. All 24 listed JS and CSS files are referenced in `dist/index.html`. The four new motif variables are absent from every core JS and CSS file.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| None specified for WP0 | Not measured. WP0 does not add a placement or change layout styles |

## Tests

- Baseline `npx vitest run` passed 97 files and 1,406 tests. Baseline `npm run build` passed.
- After the change, `npx tsc --noEmit` and `npm run build` passed. The targeted run passed 7 files and 51 tests. Three consecutive full `npx vitest run` runs each passed 98 files and 1,411 tests.
- `tests/phase21Foundation.test.ts` covers persistent, deduplicated ornament memory, the latest-64 limit, storage errors and invalid data falling back to still art, missing `matchMedia`, query changes and unsubscription.
- `tests/phase18Ornaments.test.tsx` now discovers CSS references across `src/` and checks the shared and per-consumer definitions, art normalization, the stretch attribute and `currentColor` canvas masks. `tests/phase17Details.test.tsx` rejects all four new motif variables in core assets.
- `tests/phase5Ui.test.tsx`, `tests/phase10ShareAndUi.test.tsx` and `tests/historyUndo.test.tsx` update five existing accessible name lookups for D4. Their existing interaction assertions stay in place. `tests/phase5I18n.test.tsx` checks matching catalog keys and Chinese final punctuation.
- Rerunning the exporter produced identical hashes for all 51 generated files. The Phase 16 and Phase 17 contrast audits passed 221/221 and 45/45 pairs. The spacing audit counted 35 of 40 allowed off-grid values with none unmarked.

## Temporary edits for evidence

None.

## Evidence index

None. WP0 specifies no screenshots.
