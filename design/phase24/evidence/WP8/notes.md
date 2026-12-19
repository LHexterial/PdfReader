# WP8 · Figures panel and follow tick

Pages › Figures now indexes the open paper and displays a keyboard-navigable grid with lazy crops.
Pinned figure, table and algorithm previews have a Follow switch and a polite mention indicator.
Both surfaces share an active-pane reading-line sampler driven by scroll activity transitions.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| W2 shows tiles as found | Show page progress, then publish tiles in one batch | WP4 reports counts only until the complete index resolves |
| Zero first-load growth | +422 B | The already preloaded pageFigures module retains the previously unused figureRegion export (+385 B), with 37 B net elsewhere |
| Fixed 32px controls | Used control-md, 32px fine and 44px coarse | Existing accessibility scale and hit targets |
| npm run dev | Isolated Vite development server via its JS API, Electron 43 offscreen Chromium, 1440 × 900 at 1× | Symlinked dependencies and temporary instrumentation |
| Plan §8.5 corpus | Tested paperLayout, generated paper, two supplied real papers and a 40-page excerpt | No separate 30-PDF corpus supplied. Counts describe index output only |

## Approvals

| Asked | Answered by | Answer |
| --- | --- | --- |
| Incremental tiles and peek disabled | Lead | Use completed index and retain the existing preference boundary |
| Additional first-load bytes | Lead | Keep current guard and shared engine ownership, record actual growth |

## Open questions

None. Existing detector limits are visible. The two adjacent p. 3 Chinese captions resolve to the same bar-chart region. Both entries appear separately in index order. WP4 returns no tables for this paper. The generated figure previews use the caption-band fallback. The engine's rules were left intact.

## Contracts

Unchanged FiguresPanel and FollowTick props. Uses pagesView mode/filter and openFigures, getReferenceIndex, subscribeReferenceProgress, loadPageLayout, loadPageDrawings, figureRegion, peekCrop, renderPeek, showPeek, pinPeek, setPinnedFollow, findTextReferences, loadPageText, getActiveReader, sampleReadingLineAnchor, subscribeScrollActivity and the existing scroll/zoom/jump flags. Pin actions are available when the reader enables peek. Indexing is independent of that preference. In multiple columns a mention in any paragraph intersecting the reading line counts.

## Sizes

First-load JS 754,525 → 754,947 B. Entry JS 222,403 → 222,403 B. Entry CSS 132,025 → 132,025 B. Remaining margin 253 B against 755,200 and 4,349 B against the current WP1 test limit of 759,296. CORE_ASSETS unchanged. Neither new surface is preloaded.

| Asset | Raw B | gzip B |
| --- | ---: | ---: |
| FiguresPanel JS | 6,901 | 3,204 |
| FollowTick JS including shared sampler | 2,113 | 1,151 |
| Shared CSS emitted under FollowTick | 4,030 | 1,324 |
| Combined | 13,044 | 5,679 |

Measured with gzip -nc. Combined limit 10,000 B.

## Performance

- The fake renderer held ten jobs, released them individually and observed four in flight until the queue drained. Crop width comes from IntersectionObserver. Each job goes through renderPeek at the existing scheduler priority.
- The first 40-page trace had a 62 ms task, reproduced at 65 ms under CPU profiling. The profile showed costly synchronous clientWidth reads in tile rendering. Reusing intersection width removed those reads. On a fresh run, 30 seconds of scrolling through all 22 crops gave zero tasks above 50 ms, zero shifts and zero page draws. The 41-page survey also gave zero long tasks in 30 seconds. The 144-page survey gave zero on opening. A separate earlier 53 ms observation during theme/width changes was outside the grid test.
- On the generated paper, 20 alternating scrolls at 300 ms intervals yielded 40 idle callbacks across the two consumers, maximum 0.2 ms, plus at most 0.2 ms for each paragraph match. Initial mounting, measured separately, took 0.2 and 6 ms for the two callbacks. Asynchronous PDF text preparation is outside synchronous check timing. The test dispatches repeated scrolling signals and verifies a single load at idle.
- P pinned Figure 2. At scrollTop 16 the rule appeared, at 200 it disappeared, at 16 it returned. Switching Follow off cleared it. The polite announcement was present with the tick. The hit audit found no new undersized controls. Existing Page number (30 × 28) and Jump (69 × 28) are outside WP8. Spacing audit reported 37 optical values, zero unmarked declarations.
- Both reduced motion paths exercised. Chromium system emulation reported reduced and canvas animation-name none. The explicit reduced setting is pictured.

## Layout shift

| Interaction | Browser | Entries incl. recent input | CLS total |
| --- | --- | ---: | ---: |
| Pages to Figures, back and reopen | Chromium | 0 | 0 |
| Tables, Figures and All | Chromium | 0 | 0 |
| Type 128 and Escape | Chromium | 0 | 0 |
| 40-page progress to filters and 30 s grid scroll | Chromium | 0 | 0 |
| Pin Figure 2 | Chromium | 0 | 0 |

All rows recorded zero PdfPage draws, unchanged scale 0.9040404 and scrollTop 0. The first filter prototype moved a reused tile (0.005509 CLS). Keying the results by filter and query fixed it. Locale changes and deliberate sidebar resizing were measured separately from acceptance interactions. An earlier run recorded 0.000204 on language change and 0.208909 and 0.208067 on resizing the reader.

## Tests

Added tests/phase24Figures.test.tsx. The six cases cover switching and progress with paperLayout counts, roving and filtering with Escape, four-slot concurrency, pinning and idle Follow transitions, empty search illustration and algorithm pinning. No older tests edited. Focused Figures, Guards, ReferenceIndex, FigureRegion and ShellWiring run passed 88 with five skips. Initial full run caught semantic shadow and control sizing guards. Replaced the inset shadow with a border and used the control token. Depth, Scales and Figures then passed 15 tests. TypeScript and production build passed.

Three consecutive unflagged npx vitest run passes, 180 files and 2,228 passed with five skips each. Every full run is listed below. After the initial CSS guards, intermittent failures involved existing performance thresholds, timeouts and missing UI elements. No retries changed flags, tests or thresholds.

| Run | Duration | Tests | Files with failures |
| --- | --- | --- | --- |
| 1 | 15.09s | 2 failed, 2226 passed, 5 skipped | phase17Depth.test.ts, phase19Scales.test.ts |
| 2 | 13.90s | 2228 passed, 5 skipped | None |
| 3 | 14.19s | 2228 passed, 5 skipped | None |
| 4 | 25.62s | 2 failed, 2226 passed, 5 skipped | phase22Perf.test.ts, phase5Ui.test.tsx |
| 5 | 14.42s | 2228 passed, 5 skipped | None |
| 6 | 14.46s | 2228 passed, 5 skipped | None |
| 7 | 25.08s | 14 failed, 2214 passed, 5 skipped | phase11Delights.test.tsx, phase12FocusPreset.test.tsx, phase14RhythmUi.test.tsx, phase16Shell.test.tsx, phase19Panels.test.tsx, phase5I18n.test.tsx, phase9MobileUi.test.tsx, toolbarLayoutAndPopover.test.tsx, workspace.test.tsx |
| 8 | 14.36s | 2228 passed, 5 skipped | None |
| 9 | 14.65s | 2228 passed, 5 skipped | None |
| 10 | 24.98s | 15 failed, 2213 passed, 5 skipped | bufferScrollAndWindows.test.tsx, historyUndo.test.tsx, phase10ShareAndUi.test.tsx, phase11Delights.test.tsx, phase17Toolbar.test.tsx, phase19Panels.test.tsx, phase3Interaction.test.tsx, phase6Tabs.test.tsx, phase7Ui.test.tsx, uxPolishBatch1.test.tsx |
| 11 | 14.68s | 2228 passed, 5 skipped | None |
| 12 | 25.79s | 2228 passed, 5 skipped | None |
| 13 | 14.38s | 1 failed, 2227 passed, 5 skipped | phase19SettingsAndThemes.test.tsx |
| 14 | 14.11s | 2228 passed, 5 skipped | None |
| 15 | 14.64s | 2228 passed, 5 skipped | None |
| 16 | 14.12s | 2228 passed, 5 skipped | None |

## Temporary edits for evidence

No instrumentation committed. Scripts outside the worktree set preferences, opened local PDFs through the file input, recorded PerformanceObserver events, collected a Chromium CPU profile and ran the hit audit. Vite transforms counted PdfPage draws, exposed reader preferences and scale, and timed the idle callbacks and matches. A temporary pdf-lib copy of pages 1–40 supplied the exact 40-page check. All PDFs remain outside the repository.

## Evidence index

- figures--paper--en.png, figures--sepia--en.png, figures--dark--en.png and figures--paper--zh.png show the generated attention-over-long-inputs.pdf. Figures 1 and 2 on pp. 2 and 4 precede Table 1 on p. 5.
- figures-building--paper--en.png shows indexing the 40-page excerpt of A Survey of Large Language Models (arXiv 2303.18223). It yielded 12 figures and 10 tables. The full 144-page A-Survey-of-Large-Language-Models-2303.18223.pdf showed 18 figures and 21 tables, including Figure 2 on p. 2 and Table 1 on p. 8.
- figures-filter--sepia--en.png shows the caption query 128. figures-one-column--paper--en.png uses a 248px sidebar. figures--reduced.png shows the completed crops. follow-tick--paper--en.png shows the Figure 2 mention on p. 1.
- Additional live browser check on 大模型在软件缺陷检测与修复的应用发展综述.pdf (Journal of Software, 2025, DOI 10.13328/j.cnki.jos.007268, https://rjxb.alljournals.cn/jos/article/pdf/7268). The 41-page paper yielded seven figures on pp. 3, 3, 5, 6, 7, 11 and 23. Verified visible chart and diagram crops and caption text. Neither real paper was committed.
