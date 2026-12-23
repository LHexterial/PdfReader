# WP2 · Local bibliography extraction

2026-12-22 · Phase 29, wave 2. This stage writes derived paperLinks records. WP3 supplies matching.

## PDF checks

Generated the library with `node design/phase29/tools/make-library.mjs /tmp/p29a`. A temporary
Electron 43 renderer loaded the files through the app's PDF.js loader and passed the heading from
page text into runLinksStage. The real module worker returned the entries and IndexedDB stored them.
Titles, family names, years and identifiers agreed with library29. The normalized entries matched
the fixture in order, including both columns of 11 and the Chinese heading in 05.

| PDF | Title | First author | Year | DOI or arXiv | Entries |
| --- | --- | --- | --- | --- | --- |
| 01 | Reading Maps Along Tidal Rivers | Field | 2025 | 10.5555/tides | 4 |
| 02 | Tracking Sediment Through River Deltas | Chen | 2023 | 10.5555/delta | 2 |
| 03 | Seasonal Floods in Mountain Valleys | Silva | 2022 | 2204.01234 | 1 |
| 04 | Light Signals Across Coastal Marshes | Wood | 2021 | — | 1 |
| 05 | 湖泊水位的季节变化 | Li | 2020 | 10.5555/lake | 1 |
| 06 | Introduction | Gray | 2020 | — | 1 |
| 07 | Counting Birds Along Winter Beaches | Jones | 2019 | — | 1 |
| 08 | Measuring Waves Around Rocky Islands | Singh | 2019 | — | 1 |
| 09 | Mapping Coral Reefs From Space | Hill | 2018 | 10.5555/reef | 0 |
| 10 | Mapping Coral Reefs From Space | Hill | 2018 | 10.5555/reef | 0 |
| 11 | Field Notes From Distant Shores | Ray | 2026 | — | 4 |
| 12 | A Survey of Changing Shorelines | Snow | 2026 | — | 2 |
| GS9_Color_Management.pdf | Ghostscript 9.54 Color Management | — | 2021 | — | 5 |
| neatoguide.pdf | Drawing graphs with NEATO | North | 2004 | — | 4 |

The last two are installed technical publications under /usr/share/doc/ghostscript and
/usr/share/doc/graphviz. The first has numeric labels 1–5 on page 42. Hanging indents separated
all four entries on page 11 of the second. Its alphanumeric keys remain in the entry text with
no numeric label. Years in the table are detector output. No PDFs were committed.

## Trace and limits

A local 30-page PDF extended 01 with 28 pages of body text, keeping four references on page 30.
Electron contentTracing recorded devtools.timeline, blink.user_timing, toplevel and V8 events.
The renderer opened the PDF through createTextIndexer with the normal text and links workers,
setting openDelay to zero to exercise the scroll gate immediately. A second pane was marked
scrolling for 400 ms while requestAnimationFrame advanced the viewport. The trace recorded
418.6 ms through the first frame after scroll ended. No getPage call ran during the scroll.
The longest renderer task during scroll was 10.68 ms. No task exceeded 50 ms.

From the stage's metadata read through the saved result, the longest renderer RunTask was 2.91 ms.
The links worker's HandlePostMessage took 1.70 ms including 1.64 ms in its handler.
The separate opt-in test ran the pure worker routine 30 times on 32 entries across pages 23–30.
The maximum was 0.18 ms on this machine. These measurements cover the sample workloads.

A fresh index records the last heading as it processes page text. Backfill reads stored text
when complete. Without a usable heading, including an open PDF with no text index, the range
defaults to the final quarter. Entries earlier than that range can be missed. Identity reads
use the first two pages and reuse their geometry if the bibliography overlaps them.

## Build and tests

TypeScript and the production build passed. First-load JS was 760,763 B (+33 B from WP1).
Entry CSS was unchanged at 130,576 B. The separate links worker was 3,111 B raw and 1,727 B gzip.
The links stage and worker are outside the initial load. The network guard and the stage's
request spy passed. All five stage tests passed with LEXIPDF_PERF=1.

### Test runs

Each full run used `npx vitest run`. The skipped case is the opt-in timing measurement above.

| Run | Files | Passed | Failed | Time |
| --- | --- | --- | --- | --- |
| 1 | 229 | 3314 | 0 | 18.85 s |
| 2 | 229 | 3314 | 0 | 19.88 s |
| 3 | 229 | 3289 | 25 | 29.64 s |
| 4 | 229 | 3314 | 0 | 18.34 s |
| 5 | 229 | 3314 | 0 | 18.38 s |
| 6 | 229 | 3296 | 18 | 29.19 s |
| 7 | 229 | 3314 | 0 | 18.06 s |
| 8 | 229 | 3314 | 0 | 18.19 s |
| 9 | 229 | 3314 | 0 | 18.60 s |

Runs 3 and 6 failed in existing UI and timing tests. Both runs included phase10ShareAndUi,
phase11Delights, phase17Toolbar, phase23Library, phase3Interaction, phase6Tabs, phase7Ui,
phaseBUxEnhancements and uxPolishBatch1. Run 3 also included phase12LampAndRuler,
phase15ColumnViewIntegration, phase19Menu and uxPolishBatch3. Run 6 also included
phase17BufferBar. Symptoms included waiting for PDF pages, dialogs or tabs and exceeding
render time limits. The Electron harness overlapped run 3 but had stopped before run 6.
Both runs count as failures. No test thresholds or existing tests were changed.
Runs 7–9 used the same command and code with 15 seconds of idle time before each run.

## Review, 2026-12-22

The fixture's entries are all short and cleanly numbered, so it missed line breaks that real bibliographies have.
Fixed on `phase29/review-fixes`, each with a test:

| Found | Now |
| --- | --- |
| A numbered entry wrapping to `Springer, New York, 2006.` became two entries, the second holding the DOI | A surname starts an entry only in lists without numbers, and never on an indented line |
| An ACM entry wrapping to `2017. Title` became two, the second labelled 2017 | The first entry fixes the numbering style, as in `buildReferenceIndex` and the plan. A year followed by a full stop starts an entry only after the entry one below it |
| `12:1998-2010, 2015` gave the year 1998 | Page ranges are left out when looking for the year |
| A first page citing `arXiv:1810.04805` and another paper took the first as its own id | Several different ids in the text, or in the links, give none (brief §4.1 rule 1) |

A first page that names exactly one other paper, and has no id of its own, still takes that id, as R5 and the plan say.
`LINKS_ALGORITHM` is 2, so records made by the first version are rebuilt. The mixed-format test had `3.` inside a `[1]`
list; it now has `[3]`.
