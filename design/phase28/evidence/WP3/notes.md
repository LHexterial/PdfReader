# WP3 · Sentence and paragraph selection

Built from 876cabc. The text-layer manager selects a sentence on click three and a paragraph on click four or later.
Alt + Shift + arrows step between word, sentence and paragraph, keeping the original hit. The label fades in place and remains visible under reduced motion.
The three read commands and both keyboard commands are live. No PDF bytes are changed.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Match the first and last 16 characters within the first and last run | Match the entire normalized unit in DOM order, then verify selected fragments against the line boxes | Real lines contain multiple sentences. A run centre can be outside the selected part. Full matching checks both ends and rejects unrelated material in between. |
| Registration in textSelectionManager | PageTextLayer in PdfPage.tsx passes document, instance, page, pane and a tool check to registerTextLayer | The DOM has no document proxy. No canvas code or rendering dependencies changed. The in-flight selection-alignment patch in the main worktree still passes git apply --check. |
| WP1 required a nonempty range | Accept a caret in one text layer, ignore ranges spanning two layers. Share repeated key checks in shortcuts.ts | WP3 explicitly requires caret browsing. The shared checks also keep the new preload references within the budget. |
| Label in the leading slot | The label stays in that DOM slot, positioned in free space in the action row. A small selectionState module tracks the range and original hit | A third control row appeared with the board's inline styling. Separating state also keeps page and gesture code out of the label. |
| WP1 mounted the popover slots | Key the selection section and inspector translation card to the text being read | Otherwise the previous query's progress indicator and popover visibly move between units. |
| WP1 stub tests and Phase 15 cache mock | Updated the assertions for these five live commands, the active stylesheet and caret shortcut. The skeleton suite now mocks only the layout lookup | The former complete mock hid the real cache invalidation registration. Canvas assertions were unchanged. |

## Approvals

No additional approvals. The brief allows selection at a caret and specifies the page model as the source.

## Open questions

The read commands currently need a registered layer for the document and pane to obtain its PDF proxy. With a layer registered, a query can address any page of that document. Background documents without a mounted layer return no result.

## Contracts

Consumed UnitAt, RangeForUnit, UnitSpan, SelectionUnit and CommandContext unchanged.
The sentence and paragraph commands take a physical page and normalized point and return a UnitSpan.
Sentence lookup also accepts a UTF-16 offset in a specified paragraph, or across paragraphs joined by a newline when no paragraph is specified.
Quote lookup takes a page and quote and returns normalized rects, preferring exact text over whitespace-normalized matches within a paragraph.
A display block uses its printed lines, including the equation number, even when the model omits that number.
The keyboard commands use the current native selection and check the pane, active tool and range again after asynchronous work.

## Sizes

First-load JS 758,614 → 758,547 B. Entry JS 224,687 B. Entry CSS 130,549 → 130,549 B. No change to CORE_ASSETS generation.
The lazy manager is 8,554 B (3.60 kB gzip), command module 1,600 B (0.88 kB gzip), shared range state 335 B (0.20 kB gzip) and popover CSS 817 B (0.38 kB gzip).

## Performance

The dev-server PDF was the WP0 paper, Slow Reading at Scale. Both engines selected 24/24 labels on page 3, 22/22 on page 4 and 14/14 on page 9.
The harness dispatched mousedown at the centre of each first printed fragment after warming the cache and compared readPdfSelection().cleanedText with each complete expected sentence, including punctuation.
The first raw-text comparison flagged the printed curly quotation marks. The extracted string matched the straight quotes in the fixture. Both engines passed the final exact cleaned-text comparison.
Chromium additionally received native CDP clicks 1, 2, 3 on the broken word example. The selected sentence opened the lookup and its highlight stored the complete joined quote, including “representation”, with 28 native rects.
The keyboard sweep returned from the paragraph to the target sentence and then “extraction”. Both engines also selected the complete equation and Chinese text.

## Layout shift

| Interaction | Browser | Entries | Total |
| --- | --- | --- | --- |
| Grow, shrink, shrink, grow with the inspector open | Chromium, 1440 × 900 | [] | 0 |
| Later translation result expanding the inspector during one observation | Chromium | [0.0069031743] | 0.0069031743 |

The second entry involved the study thread and inspector scrollbar, outside the label. This existing asynchronous layout change remains. Under reduced motion the label was still at opacity 1 after 1.65 s. With normal motion it reached 0.

## Tests

phase28SelectionUnits checks all 60 labels on every printed fragment, column gaps, missing layout, equations, nested markup, a missing end and 1,500 runs.
phase28SelectionGesture checks click counts, coarse and hybrid input, cold cache, failed mapping, panning, labels, caret and word growth, reverse steps, pane boundaries and command failures.

With LEXIPDF_PERF=1, 72 tests passed, including a 0.62 ms median on 1,500 runs in jsdom.
In isolated Chromium, 50 measured unitAt + rangeForUnit calls after five warm-ups on the real page extended to 1,500 spans took 0.4 ms median, 0.6 ms p95 and 2.2 ms maximum.
One run concurrent with the full suites and Firefox reached 7.9 ms maximum (0.4 ms median). The 4 ms target holds in the isolated measurement. It is not a worst-case guarantee under contention.

## Test runs

| Run | Result |
| --- | --- |
| Initial targeted | The new suite first failed on the missing module. The 63 model and mapping cases then passed. The obsolete blank stylesheet assertion was updated for WP3. |
| First integration | One suite could not load because the skeleton test replaced the entire cache module. All 86 targeted tests passed with a partial mock. |
| Final code, defaults 1 and 2 | 205 files passed, 2,900 passed and 20 skipped per run |
| Default 3 during concurrent browser runs | 19 failures across 10 files. All 105 tests in those files passed together with three workers. |
| Defaults 4 and 5 | 205 files passed, 2,900 passed and 20 skipped per run |
| Default 6 with browsers closed | 10 failures across 7 files, including timeouts outside the baseline list. All 72 tests in those files passed together with three workers. |
| Defaults 7, 8 and 9 | Three consecutive passes, with a 12 s pause between runs and unchanged default flags. 205 files, 2,900 passed and 20 skipped each. Durations 16.85, 16.89 and 17.08 s. |

TypeScript and the production build passed. Neither failing run was counted as green. Run 3 involved bufferScrollAndWindows, historyUndo, phase11Delights, phase17BufferBar, phase17Toolbar, phase3Interaction, phase6Tabs, phase7Ui, phase9MobileUi and phaseBUxEnhancements. Run 6 involved historyUndo, phase11Delights, phase17ToggleStates, phase19Labels, phase3Interaction, phase9MobileUi and workspace. The runs suggest load sensitivity but do not identify a single cause.

## Temporary edits for evidence

The generated PDF was temporarily served as .wp3.pdf and removed. The harness selected themes and reduced motion via live data attributes and changed the locale through the test profile's preferences. The 1,500-span check appended temporary text runs and removed them afterward. No extra PDF or harness files are committed.

## Evidence index

Six 1440 × 900 captures from the app running in Electron 43 at 1×. English sentence in Paper and Dark, paragraph in Sepia, Chinese sentence in Paper, display equation in Paper, and the label after the full hold under reduced motion.
