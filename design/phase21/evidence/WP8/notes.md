# WP8 · Waiting and failure

The search panel and newly split panes show a single drawing after 300 ms and keep it visible for at least 450 ms.
Page and link preview errors share a lazy torn sheet, with space reserved above the existing message.
The implementation passed the build, type check and three full test runs.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Keep the shell stable | Reserved the existing 5 px other-window dot in the tab trigger via app.css | With a short filename, adding the dot on split shifted the title by a score of 0.00000724. Reserving its width brought that to zero. |
| Keep preview art at 96 × 72 | Centered the error in the visible preview body outside the scrollable page. In a 48 px tall preview the drawing scaled proportionally to 31 × 23 px. | Keep the message visible even for shallow crops. |
| Use the built-in browser on port 5173 | Used Chromium with Playwright on the real Vite app on port 5188, 1440 × 900 at 1× | Isolate the worktree and intercept module responses for slow and failed states. |

## Open questions

None. The lead requested a contrast correction for the existing error message on night paper in Dark. The original ink measured 3.02:1 on #1a1a1a. The scoped `--muted` override measured 8.07:1. Chromium confirmed the computed text colour was rgb(181, 176, 167). The copy and illustration colours are unchanged.

## Sizes

Raw bytes against c1ab171, with content hashes omitted.

| Asset | Before | After |
| --- | ---: | ---: |
| Entry JS | 216345 | 217449 |
| Entry CSS | 124938 | 125026 |
| ornaments CSS | 8672 | 8672 |
| SplitOpening JS | — | 899 |
| SplitOpening CSS | — | 238 |
| TornPageArt JS | — | 931 |

CORE_ASSETS unchanged in membership, yes (36 entries). No WP8 art in the shell or module preloads. The sweep is in the existing lazy LeftSidebar chunk. In paired builds before and after Part C, entry JS stayed at 217.44 kB as reported by Vite. PdfPage is bundled into PdfViewer, whose JS went from 123.31 to 123.76 kB. Only TornPageArt contains the torn SVG. The final night-paper text correction added 68 bytes to PdfViewer CSS (4976 → 5044), with no change to entry sizes.

## Layout shift

The browser observer included shifts immediately after input.

| Interaction | CLS total |
| --- | ---: |
| Search start, sweep, results in Light and Dark | 0 |
| Fast search and the minimum hold on a short wait | 0 |
| Alt + W then V, wait and viewer reveal, including a short filename | 0 |
| Fast split | 0 |
| Page failure and delayed drawing, three themes × two languages | 0 |
| Preview failure | 0 |

Two-second searches showed the sweep after 306 and 302 ms. A 420 ms search held the drawing for 450 ms. A 27 ms search skipped it. A two-second pane wait showed the 132 × 99 drawing and a 50 ms wait skipped it. Both system and app reduced motion left zero running animations in the drawings.

Page bounds stayed 594.828125 × 716 CSS px with a 132 × 99 drawing in all six captures. The preview body measured 360 × 240 with a 96 × 72 drawing.

## Tests

New in `tests/phase21Waiting.test.tsx` (5/5 passed):

- waits 300 ms before the sweep and holds results for at least 450 ms after it appears
- resets the delay per query and skips fast searches and searches with matches
- shows only the newly split pane after 300 ms and holds its drawing for 450 ms
- never illustrates restored panes or a split whose wait finishes before 300 ms
- fetches the torn page only on failure and preserves the rotated, scaled box

Restoration was verified in the component test. No older tests changed. One concurrent run timed out opening a PDF in phase19Overflow. All 19 tests passed in isolation and the final three full runs used four workers. Three consecutive full Vitest runs green, yes (106 files, 1462 tests each), including viewer and render guards. TypeScript and production build passed. Contrast checks passed 221/221 and 45/45. Spacing audit found 37 off-grid values, zero unmarked declarations.

The hit audit on all four surfaces flagged existing page number, document tab, search field and preview Jump and Pin controls. No new controls. With forced colours and increased contrast, all four drawings resolved to black ink and Canvas paper.

## Temporary edits for evidence

The final captures served the bundled DM Sans and Newsreader fonts from local dependencies through Playwright because the development server restricted the linked dependency path.

A scratch script generated a PDF in memory, seeded preferences and dismissed onboarding in isolated browser contexts. Browser routes delayed searchDocument, temporarily withheld the new pane runtime, threw before renderBitmap after 550 ms, exposed the viewer identity to open an internal preview via showPeek, and rejected renderPeek. Browser observers measured layout and timing. A separate run emulated forced colours and increased contrast and ran the Phase 18 hit audit. No fixture, script, route override, local dependency link or PDF was committed.

## Evidence index

| PNG | State |
| --- | --- |
| search-wait--light--en.png | Slow search in Light |
| search-wait--dark--en.png | Slow search in Dark |
| search-wait--reduced.png | Finished sweep with system reduced motion |
| split-wait--sepia--en.png | New pane waiting in Sepia |
| split-wait--reduced.png | Finished split drawing with system reduced motion |
| page-error--light--en.png | Light page failure in English |
| page-error--light--zh.png | Light page failure in Chinese |
| page-error--sepia--en.png | Sepia page failure in English |
| page-error--sepia--zh.png | Sepia page failure in Chinese |
| page-error--dark--en.png | Dark page failure in English |
| page-error--dark--zh.png | Dark page failure in Chinese |
| peek-failed--light--en.png | Failed internal preview with fixed strokes |
