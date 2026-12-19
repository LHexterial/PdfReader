# WP4 · Reference index, figures and ledger engines

Added captions, bibliography text, sorted figures and idle progress to the reference index.
Added pure figure selection and horizontal preview cropping. The tile owner schedules drawing extraction.
The separate citation ledger resolves body occurrences and measures sentence geometry on demand.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| All captions match WP0 indexPages | Used the approved test-only split on page 4. Left the shared fixture unchanged. | The captured visual line at 298 pt includes the right column's “Label smoothing … [4]” text. The continuation at 314 pt is 16 pt below, beyond 1.5 × 9.483051 pt. Without the split, that caption includes the foreign text and loses its ending. In Chromium the raw PDF lines were at 303 and 314 pt with 9 pt type, and the right-column text at 298 pt with 10 pt type. |
| Use cached lines where available | Both engines fall back to raw text for layouts with column gutters. | Cached visual lines interleave the columns and can merge text across them. |
| Brief §9 Chinese paper | Checked the generated paper and supplied English paper only. | Lead directed no Chinese PDF for WP4. |

## Approvals

| Asked | Answered by | Answer |
| --- | --- | --- |
| How to handle merged columns in the page 4 test | Owner via integration lead | Correct the test input only, preserve WP0 fixture. |
| Additional Chinese PDF | Integration lead | Do not download or generate one. |

## Open questions

None.

## Contracts

Consumed WP1 FigureEntry, ReferenceEntry, ReferenceIndex, SubscribeReferenceProgress, FigureRegion, PeekCrop, PeekSubject.referenceKey, CitationLedger, CitationOccurrence, GetCitationLedger and CitingRect. Used WP6 spanRects after git merge phase24-think reported already up to date at the last step. No signature changes. Caption and text are direct non-enumerable properties to preserve Phase 13 exact-object comparisons. The link path reads completed indexes only. Neither hover path calls the ledger.

## Sizes

First-load JS 754,111 → 754,111 B, entry JS 221,989 B after, entry CSS 132,025 → 132,025 B. CORE_ASSETS unchanged. No new production chunks until WP9 imports the ledger. Existing chunks after, in bytes (raw / gzip -nc): PeekHost 2,995 / 1,609, referenceIndex 7,717 / 3,488, peekRender 4,091 / 1,742.

## Performance

Temporary Vitest harness, performance.now(), five calls without warm-up. Mapped longPaper once to 300 one-based pages, one line per paragraph with rect.y and fontSize 0.012. Only buildReferenceIndex timed. Median font calculation now runs only for ambiguous captions.

| Index | Five calls (ms) | Median (ms) |
| --- | --- | --- |
| WP0 | Recorded in WP0 | 0.482046 |
| Before | 0.934033, 0.436785, 0.345043, 0.334144, 0.348296 | 0.348296 |
| After | 0.864945, 0.141816, 0.114870, 0.111844, 0.112002 | 0.114870 |

Limit 0.5061483 ms. For the ledger, each timed call awaited getCitationLedger on a fresh instance with the same 300 pages already indexed. This fixture has no bibliography, so no target can resolve and no links need extracting. Five calls in ms were 0.058098, 0.010096, 0.008464, 0.071702, 0.021182. Median 0.021182 ms, 4.4% of WP0, 18.4% of the faster local index. A 51-call repeat of each measurement to reduce microsecond timing noise gave medians of 0.147345 ms for the index and 0.011268 ms for the ledger (7.65%, below 15%).

Chromium idle measurements on populated ledgers (performance.now summed between yields excluding awaited PDF page, text and annotation extraction). Generated paper 3 slices, maximum 1.3 ms. Survey 147 slices, maximum 0.3 ms. The engine checks a 4 ms threshold to leave headroom within 8 ms. PDF.js calls themselves are outside this CPU measurement.

## Layout shift

None. Engine checks have no UI interaction.

## Tests

- tests/phase24ReferenceIndex.test.ts checks caption order and bibliography text, hyphenation, appendix boundaries and caps, progress and late replay.
- tests/phase24FigureRegion.test.ts checks adjacency, direction, overlap and horizontal bitmap cropping.
- tests/phase24CitationLedger.test.ts checks all fixture counts, lazy annotations, link deduplication and superscripts, sentence bounds and fallback, LRU eviction and document clearing.
- No existing test edited. An initial full run caught delayed external peeks in phase14TouchAndAutoScroll. External cards now bypass the internal lookup import.
- npx tsc --noEmit and npm run build passed. Focused WP4, Phase 13 and Phase 14 touch checks passed 102 tests across 8 files.
- Three consecutive unflagged npx vitest run invocations passed 176 files each, 2,161 passed and 13 skipped each, in 14.40, 14.38 and 14.62 seconds. The preceding sequence passed twice, then saw ten UI failures in eight files during elevated load. Repeated without code changes.
- Independent integration review passed 28 focused tests, typecheck and build. Three later unflagged full-suite runs showed intermittent failures outside WP4. Runs 1 and 3 failed phase19Labels (Focus state Off when On was expected). Run 2 failed phase19SettingsAndThemes (missing aria-disabled). The isolated phase19Labels test passed. No unrelated tests or source files were changed.

## Temporary edits for evidence

Removed Vitest timing harness and temporary ledger CPU counters. Used a local Electron 43 harness on the running Vite app with loadPdf and dynamic module imports. No harness, PDF, extracted text or instrumentation committed.

## Evidence index

No screenshots required. Browser checks in Electron Chromium:

- Generated attention-over-long-inputs.pdf (8 pages) with cold and preloaded page layouts returned all three captions exactly on pages 2, 4 and 5. Counts for references 1–12 matched WP0 in both browser and fixture tests: 28, 28, 30, 28, 28, 28, 28, 28, 0, 0, 0, 0.
- A-Survey-of-Large-Language-Models-2303.18223.pdf (144 pages). Read the citation groups in local pdftotext -layout output, excluding bibliography labels beginning on page 99. Reference 1 includes a group with 17 and 18. References 3 and 4 share a bracket.

| Reference | Manual | Found | Body pages |
| --- | ---: | ---: | --- |
| 1 | 4 | 4 | 1 twice, 2, 56 |
| 2 | 2 | 2 | 2 twice |
| 3 | 1 | 1 | 1 |
| 4 | 1 | 1 | 1 |
| 5 | 1 | 1 | 1 |
