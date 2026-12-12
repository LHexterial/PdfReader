# WP4 · Document endings

A leaf rule ends documents up to 49 pages, with a 240 × 32 vine from 50 pages onward.
Documents of four or more pages receive a 24 × 24 seal and a localized, visually hidden finished label.
The viewer captures the initial lastPage comparison once per document instance. A first finish waits for the final stroke, while a previous finish or reduced motion shows the completed seal immediately.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Entry JS contains no SVG strings | Both WP4 drawings stay inside the existing lazy PDF viewer. The two shell SVGs documented in WP0 remain | The check and key border are pre-existing shell assets outside WP4 |

## Open questions

None.

## Sizes

Raw bytes compared with the merged WP3 baseline (2cf5f57).

| Asset | Before | After | Change |
| --- | ---: | ---: | ---: |
| Entry JS | 246,710 | 246,710 | 0 |
| Entry CSS | 124,938 | 124,938 | 0 |
| Shared ornament CSS | 9,561 | 9,776 | +215 |

No new chunks. The existing lazy PdfViewer JS (123,155 B) includes both vine-grow and seal-press. CORE_ASSETS still has 35 entries. Neither the viewer nor the shared ornament stylesheet appears in the entry HTML or precache. Neither drawing appears in core JS or CSS.

## Layout shift

Chromium at 1440 × 900, 1×. The observer collected every layout-shift during the final scroll, including entries immediately after input, until the seal settled.

| Interaction | CLS total |
| --- | ---: |
| 3 pages, Light English | 0 |
| 12 pages, Light and Sepia in English and Chinese, Dark English | 0 |
| 80 pages, Dark Chinese | 0 |
| 12 pages with app Reduced and 80 pages with system reduced motion | 0 |
| 12 pages with forced colors or increased contrast | 0 |

The mark box reserved 160 × 16 or 240 × 32 before the final scroll. The centered line's offset stayed at 32 or 48 px respectively. All cases kept 72 px of bottom padding clear of the annotation pill. On a first 12-page finish in Light English the final leaf animation ended at 699 ms and the seal mounted at 702 ms. On 80 pages the corresponding times were 889 and 892 ms. Under both reduced-motion paths the mark and still seal mounted in the same frame. After a reload with page 12 persisted, the seal was still.

## Tests

- tests/phase21Endings.test.tsx checks 1, 3, 4, 49, 50 and 80 pages, early and final animation events, the accessible label, first and previous finishes, reduced motion and a preference change during the drawing.
- No existing tests changed. The page geometry, render-count and column-view guards passed. Type checking and the production build passed.
- Three consecutive complete Vitest runs with six workers passed 102 files and 1,437 tests each. In an earlier eight-worker run, the existing Phase 19 Settings dependency test intermittently missed the disabled attribute. A focused rerun with the ending, ornament, viewer and render tests passed all 73 tests across five files.
- Contrast checks passed 221/221 and 45/45 pairs. The spacing audit found 36 of 40 permitted off-grid values, zero unmarked. The hit audit flagged the existing page number and document tab. The colophon has no interactive controls.

## Temporary edits for evidence

None. A separate Playwright script generated sample PDFs in memory, selected preferences through readerStorage in disposable browser contexts, opened each PDF through the file input on the Vite app at port 5173 and scrolled the viewer. The script observed DOM insertions and animation events and checked saved page progress. Neither script nor PDF fixtures are committed.

## Evidence index

| PNG | State |
| --- | --- |
| end-short--light--en.png | Three pages, leaves alone |
| end-first-finish--light--en.png | Twelve pages, first seal in Light |
| end-first-finish--sepia--en.png | Twelve pages, first seal in Sepia |
| end-first-finish--dark--en.png | Twelve pages, first seal in Dark |
| end-long--dark--zh.png | Eighty pages, vine and seal in Chinese |
| end--reduced.png | Twelve pages, immediately finished seal with app Reduced |
