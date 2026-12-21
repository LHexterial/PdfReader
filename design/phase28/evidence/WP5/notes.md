# WP5 · Placeholders

Built from e8e6042. M drops or lifts at the reading line. Quote and Shift + Quote cycle through a document's slips in page and vertical order. From a lone slip the shortcut returns through navigation history. The existing command palette and More menu share these commands.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Use the existing 38% reading anchor | The first page at scroll offset zero uses the actual 38% line. Everywhere else the live progress reader supplies the anchor. | Resume deliberately records the top of the document as y=0, which put a slip against the top edge. |
| Changes confined to the slip and command modules | Also expose the existing getWindowProgress action and accept an optional anchorY on page jumps. Register reader access through placeholderPanes. | A rect alone targets the 35% line and can miss the 24 px lift threshold. Passing both the anchor and pulse rectangle preserves history, easing and pulse position. PdfViewer, PdfPage and TopBar are unchanged. |
| Kit hit extension of 6 px vertically | Extend 8 px vertically and 12 px outward. Keep the visible 20 × 32 px slip. | Meet the spacing grid and keep the larger target on the desk. The lift button opens below a slip near the top. |
| Existing toast | Key the controls by notification and align the dismiss control height on placeholder messages. | Successive drop and undo messages previously shifted the button or the whole toast. The live region stays mounted. |
| Undo for replacement and clearing | Individual lifts also offer Undo. The menu drop action reuses an existing slip at the same line. | Preserve positions and avoid stacking duplicate slips. A delayed Undo cannot overwrite a reused slot. |

## Approvals

No additional approvals requested. No new strings, session fields or dependencies.

## Open questions

The rail notches and card numbers belong to WP6. Single-page right-to-left placement reads the PDF viewer preference. Spreads use the physical page sides supplied by the layout.

## Contracts

Placeholder, CommandContext, Command, ReadingAnchor and the existing placeholdersView list, drop, lift, restore, clear and subscribe functions. Slot allocation and session storage remain in WP1. The frozen contracts and the PlaceholderSlips props are unchanged.

## Sizes

First-load JS 758,259 → 758,499 B. Entry CSS 130,566 → 130,566 B. CORE_ASSETS unchanged.
Production build sizes in bytes, raw and gzip per file.

| Asset | Before raw | After raw | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| PdfViewer JS | 133684 | 137289 | 45948 | 47139 |
| PdfViewer CSS | 4624 | 7456 | 1367 | 2012 |
| placeholders commands | 182 | 2124 | 139 | 964 |
| Command catalogue | 6920 | 7232 | 2217 | 2257 |

## Performance

The page slot subscription keeps a stable empty snapshot for pages without slips. Only mounted slips observe the margin column. Existing viewer cache, canvas count, margin note and folio tests remain unchanged. No additional PDF rasterization or text extraction is requested.

## Layout shift

PerformanceObserver recorded layout-shift entries including those with recent input. The browser ran the generated 16-page report at 1440 × 900, scale factor 1. The reading line was 393.52 px from the viewport top. Returning to the two positions on page 5 put the slip centres at 393.53 and 393.48 px. A lone slip on page 1 returned to the departure scroll position of 1506 px on the second Quote.

| Interaction | Browser | Entries | CLS total |
| --- | --- | ---: | ---: |
| Drop, jump, single return, lift, cycle, replace oldest and Undo | Electron 43 Chromium | 0 | 0 |
| RTL drop, lift and Undo | Electron 43 Chromium | 0 | 0 |

The RTL page's left edge and slip's right edge were both at x=409.359375 px. In the spread the outside slips started at x=154.73 and x=1301.27 px.

## Tests

- phase28Placeholders.test.tsx covers free slots, oldest replacement and Undo, 24 px lift, page and vertical ordering, cycling, direct slots, history return, session restoration and tab close, both sides, click and exit, safe Undo after slot reuse, and stale document dispatch.
- phase28Commands.test.tsx enables the four live descriptors and verifies the submenu and stylesheet. Only the Second pass stub is temporarily activated.
- phase19Menu.test.tsx waits for the lazy submenu and checks 16 single-page rows and 17 double-page rows against the original 800 px geometry limit.
- TypeScript build, production build, contrast.py and spacing audit passed. 39 off-grid values remain, all marked.

## Test runs

The new tests first failed on the missing pane adapter. The first set of 23 targeted tests passed after implementation.

| Run | Result | Cause | Recheck |
| --- | --- | --- | --- |
| Initial full | 2922 passed, 2 failed, 17 skipped | Menu count and off-grid kit insets | 21 passed in both affected suites after updating the row count and using grid spacing. |
| Integration | 2864 passed, 62 failed, 17 skipped | A hidden marker broke folio adjacency. Isolated viewers had no live progress action. | Removed the marker and made registration conditional on live progress support. Six affected files and WP5 passed together, 113 tests. |
| Final defaults 1–3 | 208 files passed, 2926 tests passed and 17 skipped per run. 15.25, 15.44 and 15.57 seconds. | None | Three consecutive passes with 12 s pauses. |

## Temporary edits for evidence

Used a separate offscreen Electron 43 profile with focus emulation. Applied locale, theme, panel and spread preferences in the isolated profile and seeded one page 5 highlight with a comment for the notes case. The reduced capture sets data-motion on the root. The RTL check used a temporary copy of the test PDF with ViewerPreferences.Direction set to R2L. No browser harness, temporary preferences or PDF was committed.

## Evidence index

- slips--paper--en.png, slips--sepia--en.png and slips--dark--en.png show positions on page 5 across reloads.
- slip-tooltip--paper--zh.png shows the Chinese tooltip, both keycaps and the lift button.
- slip-with-notes--paper--en.png shows the slip at the outer edge of a 280 px note column. Both edges measured x=1310.625 px.
- slip-spread--paper--en.png shows slots 1 and 2 to the left of page 5 and slot 3 to the right of page 6.
- slip--reduced.png shows the replacement and Undo in reduced motion.
- placeholders--board-vs-app.png compares the board at left with the live report at right.
