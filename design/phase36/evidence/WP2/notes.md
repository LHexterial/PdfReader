# Phase 36 WP2 · Concept maps

## Evidence and navigation

The concept reader uses the flow layout and its existing bounds of 40 nodes and 60 edges. The supplied citations on each edge determine its appearance. A node citation, a plate citation, or a model's explicit line style cannot make an unsourced relationship solid. A page number alone is ambiguous when two passages share that page. A supplied source ID still selects the exact passage.

Pressing a solid link opens its first cited passage. Click a node or press Enter or Space to show its incoming and outgoing links, page buttons and available source text. The page buttons make each link's sources available by keyboard, including secondary sources. Escape on the node closes the details. The diagram and PNG both include the bilingual legend in the reader's language. The text outline includes the target and the evidence status of outgoing links.

The [updated model instructions](system-after.txt) ask for a named relationship and citations only for explicit statements. Automatic correction must preserve concept nodes, links and sources. The reader can verify that a source was supplied. It cannot verify that the passage logically supports the claim.

## Checks

- The [regression suite](../../../../tests/phase36Concept.test.tsx) covers removal of evidence, ambiguous page numbers, same-page notebook passages, node details, changed excerpts, direct source jumps and attempts to invent a source during correction.
- Electron 43 used a temporary variant of the [loopback harness](../../../phase35/tools/review.cjs) and the [prototype](../../../phase32/mockups/board.js) with s6 replaced by s1. The source is a generated page of filler text, used solely to test linking. The screenshot and PNG illustrate rendering and do not establish the claims. No external model was called.
- In English and Chinese at 1440 and 390 pixels, in light, sepia and dark, all twelve cases rendered three solid links and one dashed link. Enter on the central node showed four relationships and one distinct passage at both widths in both languages. Narrow windows retain horizontal scrolling. [Chinese map](zh-CN-390-dark.png) · [English node details](en-390-details.png) · [Downloaded PNG](map-export.png).
- Startup JS stayed at 766,416 B. The layout and renderer total 20,502 B gzip including Dagre. The sum of Vite's rounded gzip JS sizes grew about 3.79 kB since Phase 35 WP6, against the 6 kB allowance for Phase 36.
- TypeScript and the production build passed. The first suite flagged the selector for the shared quote scrollbar. After the selector fix, all 310 files passed with 4,376 tests passing and two skipped.
