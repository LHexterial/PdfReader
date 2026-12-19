# WP7 · Margin notes

The lazy page sibling lays out existing comments, sticky notes, stacks and ticks in the outer margin.
Editor, menu, navigation, row marker suppression, selection routing and lamp integration use existing stores.
PdfViewer now exposes each row’s available mode before the first comment and hosts the once-per-open no-room toast.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| First-load JS growth 0 for WP7 | Added 414 bytes | Lamp publishes from the statically imported ReadingLampLayer. Total remains within the existing guard. |
| Mark linkage by id | Resolve the id to its range of page marks in AnnotationLayer's flattened rect order and set data-linked to that id | The only permitted AnnotationLayer change is the marker data-kind |
| 1024 fit page uses ticks | Navigation open, inspector closed | WP3 measured 104.36px with Navigation. Both panels closed leaves room for notes |
| 1440 double shows notes | Used Make room for notes | Fit page without reserve uses ticks on this spread |
| Gutter notes under lamp | Release row layout containment only for rows with mounted notes while the lamp is present | Otherwise the stacked row paints under the shade and dims even lit notes |
| npm run dev | Used the installed Vite dev server through its JS API with an isolated cache and dev-only transforms | Worktree uses symlinked dependencies |

## Approvals

| Asked | Answered by | Answer |
| --- | --- | --- |
| Additional first-load bytes | Lead | Keep existing guard and record actual growth |
| Tick edge | Owner through WP0 | 45% annotation and 45% ink |
| Mixed modes and overflow | Owner through WP3 | Use each row's mode. Keep overflow stacked and reserve 48px |
| Integration ownership and first-note routing | Owner via lead | Minimum PdfViewer and App integration allowed. PdfViewer alone sufficed, using the existing global toast host |
| Identical anchors | Owner via lead | Offset the hit areas and draw short leaders back to the original anchors |
| Legacy inspector workflows | Owner via lead | Set marginNotes to off in the two affected phase3Interaction cases only. Preserve every assertion |

## Open questions

None.

## Contracts

Unchanged MarginNotesLayer props and default export. Uses layoutMarginNotes with gap 8, displacement 240, reserve 48, expansion and focus. Reads the WP3 row data-marginalia and reader window id. The new data-margin-mode reports the available row mode even before the lazy layer loads. The first request remains active until the comment lands or the editor exits. Uses registerMarginNavigator, registerSelectionNote, requestMarginEditor, useMarginEditorRequest, takeMarginEditorRequest, publishLit and useLit. Uses annotation create, update with previous and toast, remove, registerCommentEditor and useAnnotationEditor. Reuses ColorDot, Popover, useOnceHint, history.showToast, copyToClipboard and denormalizeRect. NoteCommentField adds optional autoGrow, maxRows and onExit.

## Sizes

First-load JS 754,111 → 754,525 B (+414), entry JS 221,989 → 222,403 B, entry CSS 132,025 → 132,025 B. No change to the guard. CORE_ASSETS unchanged. No MarginNotesLayer preload. Node gzipSync measured lazy MarginNotesLayer JS at 14,117 B raw / 5,527 B gzip and CSS at 4,902 B raw / 1,573 B gzip. Total 7,100 B gzip against 14,000 B.

## Performance

Electron 43 Chromium at 1×. The generated paper opened with no comments and had zero MarginNotes resources in the resource timing log. Created all 12 page 3 highlights with the brief §9 script. One contained, invisible ruler per page reads all child heights before a single state update. New editor height changes use ResizeObserver. The layout memo excludes scroll. WP3 owns the 40-note timing test.

| Window and view | Pane px | Map on, gutter px | Mode |
| --- | ---: | ---: | --- |
| 1440 × 900 single, panels closed | 1372 | 365.36 | notes |
| 1440 × 900 double, reserve on | 1372 | 264 | notes |
| 1280 × 800 single | 1212 | 324 | notes |
| 1024 × 768 single, Navigation | 748 | 104.36 | ticks |
| 760 × 768 single | 752 | 87.82 | ticks |

The page 3 right edge was 1014.625px and the note rules began at 1030.625px. The minimum gap was 8px (within .001px rounding). Clearance above the page bottom was 108.08px initially, 92.08px during editing and 62.08px with a stack expanded. At lamp dim .65, one note had computed opacity 1 and eight had .675. The hit audit initially flagged menu triggers, corrected with --hit-min. On notes, the open menu, ticks and tick card only the existing page field (30 × 28) remained.

At 1024 the 12 ticks had 32 × 32 boxes in two columns at x = 871.625 and 903.625 px. Every center resolved to its own button in document.elementFromPoint. Short leaders tie displaced ticks to their original anchors. A single narrow lane packs vertically, preserving the folio boundary. If the page has more ticks than all available hit areas can accommodate, the reader can still step through them with Alt + arrows.

At 1440 with Navigation and 200% zoom the 1164 px pane had zero gutter. The action changed manual fit to fit-page with reserve, producing a 548 px sheet, 264 px gutter and notes. A second trip to 200% showed no repeat toast. At 1024 the action produced a 253.5 px gutter. Make room met hit size. The existing Dismiss message control measured 28 × 28.

## Layout shift

Chromium PerformanceObserver captured all entries including recent input. At 1440 × 900 scale stayed 0.9040404040404041 and scrollTop 1472 across mode changes and editing. Additional PdfPage draws were zero for each. Changing viewport dimensions, view layout, opening sidebars and changing zoom between cases causes existing page reflow, excluded from the measured intervals.

| Interaction | Browser | Entries | CLS total |
| --- | --- | ---: | ---: |
| N off and on | Chromium | 0 | 0 |
| Auto → Off → Auto → Ticks → Auto via preferences | Chromium | 0 | 0 |
| Double click and grow editor | Chromium | 0 | 0 |
| Expand stack | Chromium | 0 | 0 |
| Tick card, first measurement | Chromium | 0 | 0 |
| Locale and theme switch plus tick card, repeat | Chromium | 1 | 0.00060685 |

Measuring the two separately after the tick fix reproduced the same 0.00060685 during the locale change alone and 0 entries for the card at scrollTop 1208, scale 0.7373737373737373. The repeat included changing English to Chinese with Navigation open. The recorded sources were illustrated-empty, illustrated-empty-actions and index-tab. No tick or page was a source. No extra draws in either trial.

## Tests

New tests/phase24MarginNotes.test.tsx covers article descriptions, sticky and uncommented filtering, active pages, hover links, lamp, both navigation directions, Escape, Chinese IME, Ctrl/⌘+Enter, outside press, clearing and Undo, keyboard menu navigation, recoloring, copying, opening Notes, deleting and Undo, tick card dismissal and focus, N in both modes, the hint, empty new highlight, focus mode, stack expansion and hidden-note navigation, area description and More. A further case with a real PdfPage verifies one draw and unchanged width across mode changes and editing. Existing phase24MarginViewer draw assertions pass unedited.

Initial unflagged runs 1–3 each failed the same two phase19Scales checks for literal sizes and missing scroll-area classes. Fixed both in margin code. Added two focused cases. Run 4 failed phase19SettingsAndThemes (zh-CN dependent control), run 5 passed. Run 6 failed seven existing tests under load across historyUndo, phase11Delights, phase19Labels, phase19Menu, phase19SettingsAndThemes, phase21About and phase5I18n. Runs 7 and 8 passed. Run 9 failed phase11Delights (timeout), phase19Overflow (pill clearance), phase23Catalogue (1329.49ms vs 800), phase24ShellWiring (ticks setting) and phase5Ui (backup). Run 10 passed. Added the real page draw case and confirmed all 11 focused tests. Run 11 failed the same zh-CN lookup as run 4. Runs 12 and 13 passed. Run 14 failed 11 existing tests in phase11Delights, phase16CommandPalette, phase19Labels, phase19SettingsAndThemes (2), phase21AidPreview, phase22VocabList, phase23Catalogue, phase24ShellWiring and phase5Ui (2). No changes to those suites or timeouts.
Runs 15–17 were three consecutive unflagged npx vitest run passes, each with 179 files, 2,217 passed, 6 skipped. Paused between 16 and 17 to let system load settle.

After owner approval, added first-note N tests in both modes, a no-room eligibility and manual-fit action test, and offset, leader and bottom-boundary tests. The first tick save initially dismissed the card before the queued write completed. Waiting on flushComments corrected that failure. Focused run passed 26 tests across phase24MarginNotes (15), phase24MarginViewer and phase24ShellWiring.

Post-approval full run 18 had 178 passing files and one failing file, 2,219 passed, 6 skipped and 2 failed. Both failures in phase3Interaction expected Add note to open the inspector with ticks available. The native annotation and bookmark workflow expected the Notes tab selected (line 236). The export workflow expected a Comment on highlight textbox inside the inspector (line 359). The shell scheduling additional runs terminated after run 18. The owner approved setting marginNotes to off in those two test setups. The only legacy change is the DEFAULT_AMBIENCE import and preference setup in those two cases, with their original manual fit and every assertion preserved.

After that setup change, typecheck and production build passed. The focused suite passed 47 tests across phase3Interaction, phase24MarginNotes, phase24MarginViewer and phase24ShellWiring. Final unflagged npx vitest run attempts 19, 20 and 21 passed consecutively, each with 179 files, 2,221 passing tests and 6 skipped. There was a seven-second pause between runs.

TypeScript and production build passed. Spacing audit found 37 optical values, zero unmarked. Phase 24, 16 and 17 contrast checks passed, including 221/221 and 45/45 in the latter two.

## Temporary edits for evidence

Temporary files outside the worktree launched Vite, exposed reader metrics, goToPage and setPreferences via a memory-only Vite transform, and counted completed PdfPage draws at previous.drawnKey. Used a fresh Electron profile, dev preference storage, a File input populated with the generated attention-over-long-inputs.pdf as paper.pdf, the dev annotation hook, DOM events and Chromium media emulation. Hit audit ran without its outline mutation. No PDF, temporary code or instrumentation committed.

## Evidence index

- notes-1440--paper--en.png shows the original twelve highlights with two collapsed notes.
- notes-editing--paper--en.png shows the first comment growing by two lines.
- notes-1440--sepia--en.png, notes-1440--dark--en.png and notes-1440--paper--zh.png show the edited comment across themes and language.
- notes-lamp--paper--en.png shows follow-scroll with dim .65.
- notes--reduced.png and notes--hc.png show reduced motion and prefers-contrast more.
- notes-stack--paper--en.png and notes-stack-expanded--paper--en.png show four extra same-anchor comments before and after expansion.
- notes-double--sepia--en.png shows the page 3 group and a page 4 sticky note in opposite outer margins.
- ticks-1024--paper--en.png shows ticks with Navigation open.
- tick-card--dark--zh.png shows the fifth note in the tick card.
- no-room-toast--paper--en.png shows one-time Make room feedback at 1440 × 900, 200% zoom, Navigation open.
