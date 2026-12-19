# WP3 · Margin geometry and layout engine

Added per-row desk measurements and the optional fit reserve in viewerLayout and PdfViewer.
Added pure note placement, focus packing and stacks in marginLayout.
Verified against the generated paper in Electron 43 Chromium at 1×. WP7 still owns the visible notes.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Plan §3.3 new fit modes and §3.4 priority | Used notesRoom, createdAt and stackedInto | Binding R1 and WP1 contracts |
| Focus exactly at anchor, expand a stack normally | Keep focus clear of the folio and fit only as many expanded notes as possible | Approved edge cases below |
| Subtract reserve before fitScale | Clamp the reduced width to at least 1 px | Avoid the 100% invalid-size fallback |
| Pane marker | Added row markers too | A cover can have more room than a spread |
| Zero absolute CLS | Zero for showing notes. The requested zoom change matches the existing manual zoom shift exactly | Resizing a page changes its box and the positions of other pages |
| Dev launch | Used Vite with a separate cache and local font access | Dependencies are symlinked in the worktree |

## Approvals

| Asked | Answered by | Answer |
| --- | --- | --- |
| Reserve wider than pane | Owner via lead | Use 1 px minimum available width and existing minimum zoom |
| Focus or expansion cannot fit | Owner via lead | Preserve bottom 48 px, shift focus up only as needed, keep overflow stacked, use focus as head when no preceding head fits |
| Mixed row modes | Owner via lead | Pane follows current page, each row has its own marker |
| Column hook runs after scale memo | Lead | Use the existing manual guard and prove the active column case |

## Open questions

Absolute CLS for an intentional zoom exceeds zero. Reported to the lead for review.

## Contracts

Consumed WP1 MarginGutter, MarginMode, NotesReserve, LayoutMarginNotes, MarginInput, MarginPlacement and MarginLayoutOptions unchanged. The preference defaults to auto. Tick width is 24 px and none is 0. WP2 MarginNotesLayer receives mode and width per row. Once the module is ready, .reader-scroll and .page-row expose data-marginalia only where enabled. WP7 should use the row marker for marker visibility and keep individual measured notes small enough to fit the available page including their control. The layout contract returns positions and cannot resize a note.

## Sizes

WP6 → c9772ea, bytes. Entry JS 221989 → 221989. First-load JS 754111 → 754111 excluding en and message. Entry CSS 132025 → 132025. No new chunks. MarginNotesLayer remains the 47 B stub (67 B gzip). Layout awaits WP7's import. CORE_ASSETS unchanged, yes. Checked dist/index.html and dist/sw.js.

## Performance

Strict LEXIPDF_PERF=1, 100 iterations, 40 notes (ms) 0.006146930000000168 against budget(1). Layout is independent of the viewer. Gutter memo inputs are row metrics, pane width, map setting and margin preference.

Fit page with sidebars closed, page 3 row metrics. Each cell gives gutter in CSS px and mode. Negative values follow R3. A horizontally scrolling pane instead returns zero.

| Window | Pane | Single, map on | Single, map off | Double, map on | Double, map off |
| --- | ---: | --- | --- | --- | --- |
| 1440 × 900 | 1372 | 365.36 notes | 377.36 notes | 78.73 ticks | 90.73 ticks |
| 1280 × 800 | 1212 | 324 notes | 336 notes | 76 ticks | 88 ticks |
| 1024 × 768 | 956 | 208.36 notes | 220.36 notes | −20 none | −8 none |
| 760 × 768 | 752 | 87.82 ticks | 99.82 ticks | −36 none | −24 none |

1024 × 768 single page, default sidebar widths. Fit page → Make room for notes.

| Open panels | Pane | Map on | Map off |
| --- | ---: | --- | --- |
| Neither | 956 | 208.36 notes → 264 notes | 220.36 notes → 264 notes |
| Navigation | 748 | 104.36 ticks → 253.50 notes | 116.36 ticks → 264 notes |
| Inspector | 644 | 52.36 ticks → 201.50 notes | 64.36 ticks → 213.50 notes |
| Both | 436 | −20 none → 97.50 ticks | −8 none → 109.50 ticks |

At 1440 × 900 page 3 with map and no panels got notes capped at 280. At 1024 × 768 page 3 with navigation and map, the zoom menu switch changed scale 0.737374 → 0.25 → 0.737374. Each visible page (2–6 on, 2–4 off) drew once per switch. Preloads also drew once (7–8 on, 5–8 off). Turning notes off and on kept scrollTop 1208, scale, page size and draw count unchanged. Manual 200% gave gutter 0 and no layer. Fit column entered manual 2.863373. Room caused zero draws in either manual state.

## Layout shift

Chromium PerformanceObserver, all entries including recent input. The zoom menu and manual control used the same document, viewport, open menu and starting position. Each nonzero entry below had hadRecentInput false. Sources were page-row and pdf-page.

| Interaction | Browser | Entries | CLS total |
| --- | --- | ---: | ---: |
| Notes off / on | Chromium | 0 / 0 | 0 / 0 |
| Open zoom menu | Chromium | 0 | 0 |
| Room on / off in fit page | Chromium | 1 / 1 | 0.5577443440755209 / 0.5706380208333334 |
| Control manual 25% / fit page | Chromium | 1 / 1 | 0.5577443440755209 / 0.5706380208333334 |
| Room in column / manual 200% | Chromium | 0 / 0 | 0 / 0 |

The existing committed zoom path changes inline width and height on .pdf-page (PdfPage.tsx lines 148–149). The grid .page-stack and centered flex .page-row in app.css lines 858–868 then reposition slots. At 25% a 451.27 × 584 px sheet becomes 153 × 198 px and the next row moves up. The browser attributed the entries to these same elements in both runs. Room changes the width argument of fitScale and introduces no CSS or rendering path of its own. The absolute scores above include every observer entry for those interactions. The incremental difference is zero, the absolute scores are not.

## Tests

Typecheck and production build passed. All 14 focused tests passed. No existing tests edited.

- tests/phase24Gutter.test.ts — uses both outside edges of a spread and the separate cover width, handles single pages and split panes independently, honours both thresholds, the width cap and overrides, reserves both sides for a %d × %d sheet
- tests/phase24MarginLayout.test.ts — orders ties by creation time, gaps collisions and leaves inputs intact, packs up and down from focus, stacks beyond 240 and allows expansion, reserves the control row and folio, lays out 40 notes within 1 ms, uses focus as head for top overflow and preserves its anchor and control, moves a low focus only enough for the folio and any required control, expands what fits while retaining overflow before the folio
- tests/phase24MarginViewer.test.tsx — draws once for room, never for showing notes or toggling room in manual zoom

Three consecutive unflagged npx vitest run passes. Each ran 173 files with 2151 tests passed and 14 skipped. Durations 16.67 s, 16.07 s and 14.61 s.

The integration case also enters Fit column and checks the active view, then checks the per-row and current-page markers on a mixed cover/spread. The first pre-wiring test found the expected hardcoded notes mode. Development runs also caught incomplete test fixtures, an optional preference type, a missing new module directory and a cover fixture too wide for notes. Corrected before full runs. Spacing audit counted 37 optical values, zero unmarked.

## Temporary edits for evidence

No evidence probes committed. Local Vite transforms exposed viewer metrics and reader actions, and counted successful canvas presentations at PdfPage's drawnKey assignment. Electron used fresh user data directories, loaded the generated PDF through the app file input and seeded a comment through the dev annotation store. Measured Room via the actual zoom menu, used reader actions for the matrix and manual controls, and dispatched the viewer's fit-column event. Scripts, logs, caches and PDF stayed outside the worktree. No new controls, CSS or copy in WP3.

## Evidence index

None. WP3 asks for measurements only.
