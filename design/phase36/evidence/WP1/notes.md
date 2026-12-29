# Phase 36 WP1 · Comparison and timeline

## Reader behaviour

Comparisons use a native table with scoped row and column headings. Row names stay in place as the reader scrolls across up to six data columns and twelve rows. Null and blank cells say “Not reported” or “未报告”. Zero remains zero. A row, a text cell or a timeline event may carry its own supplied references. Each page button opens that specific source, including when several passages share a page. The footer deduplicates pages.

A surplus citation field is treated as row metadata only if all its references were supplied. This normalization happens before a kept block renumbers its anchors. A real source column remains data. When all rows are one cell short, the reader only removes a recognizable row-label heading such as “Group” or “组别”. Other mismatches fail validation to avoid shifting data under the wrong column.

Timelines sort up to 24 events by numeric `at`, preserving input order for ties. Only the first requested main event in that order is highlighted. The spacing follows the text. A “Not to scale” note appears when the largest interval exceeds twice the smallest, including a mix of simultaneous and separated events. This threshold is an implementation choice.

PNG export uses the existing light drawing frame and includes local page numbers and missing-value labels. [The updated instructions](system-after.txt) describe both types. Automatic correction cannot replace the observations, missing values or citations. The [tests](../../../../tests/phase36Study.test.tsx) exercise validation, headers, page actions, anchor rebinding, correction and canvas output.

## Production checks

A temporary variant of the [Phase 35 loopback harness](../../../phase35/tools/review.cjs) used the two sample objects from [the prototype](../../../phase32/mockups/board.js) in one streamed reply, with a generated PDF. No live model calls. The sample timeline refers to s7, which the fixture did not supply, so the footer identifies an illustration.

Electron 43 ran English and Chinese in light, sepia and dark at 1440 and 390 pixels, twelve cases in all. Chromium's accessibility tree exposed two column headers, three row headers, seven cells including the corner, and four list items in every case. No live screen reader was available to verify spoken output. At 1440 the 408 px table fit the panel. At 390 the 283 px table scrolled 19 px in its 264 px viewport without moving the row header.

[Desktop, English](en-1440-sepia.png) · [Narrow, English](en-390-light.png) · [Narrow, Chinese](zh-CN-390-dark.png)

Startup JS stayed at 766,416 B under the 766,464 B guard. The sum of Vite's rounded gzip sizes across the 285 JS chunks grew by about 1.91 kB compared with Phase 35 WP6. The Phase 36 allowance is 6 kB.

Type checking and production build passed. An eight-worker run caught a missing copy-table entry and an asynchronous window access after Phase 21 aid preview teardown. The copy entry was added. The latter did not reproduce in a focused run or in the final six-worker suite, which passed 4,371 tests in 309 files with two skips.
