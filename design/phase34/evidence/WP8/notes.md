# WP8 · Phase 34 engineering review

Fixed an initial width read that forced layout in skipped sheet rows. A visible plate still measures on mount. A skipped one waits for ResizeObserver.
Added regressions for skipped layout, undo during revision, long and quoted input, and literal text in the DOM and image.
Moved the plate rules into [the style guide](../../../STYLE_GUIDE.md#1021-plates) and updated both plans.
This is an implementation-team review. Independent review is still due before merge.

## Acceptance against brief §10

1. **Show me and page navigation.** In Electron 43 a generated passage and a supplied source produced *Drawn by AI from p. 1*. Enter on that page button displayed the paragraph pulse on the PDF.
2. **Function.** Home and 46 right arrows moved sample size from 12 to 50. Both paths changed and the axis text stayed identical. The [saved example](../WP7/notes.md) and the path assertions in phase34Keep cover the narrower curves.
3. **Revision.** The local replacement added the half-effect curve and showed the two previous marks. Undo restored the original. The 30-block regression retained the other 29 DOM nodes and n = 50. Undo while the ghost was still present removed both the ghost and print flag.
4. **Provenance.** A paper plate citing missing s99 showed *Illustration by AI, with example values* in English and *AI 绘制的示意图，使用示例数值* in Chinese.
5. **Correction.** The broken fixture made two requests total and produced one function plate. The stop regression made no correction request. Closing the document during a delayed correction closed the connection before the mock finished, with no third request. Switching tabs during a reply left the second document clear and returning showed one plate on the first.
6. **Keep.** Keyboard save produced a PNG and opening the notebook showed n = 50. The two-document Markdown, backup, restore and local sync round trip passed. The pre-34 Markdown reader returned the saved fence as one code block with all 424 JSON characters and the position intact. Compatibility was checked at parser level.
7. **Greyscale.** Reviewed the [six bar fills and five line styles](../WP3/greyscale.png) and reran the SVG geometry, key, mark and hatch tests. The highlighted dotted bar keeps its own pattern. Scatter uses distinct paths.
8. **Keyboard and accessibility.** After a synthetic selection and initial focus on Show me, Tab, Enter, Home, End and arrows operated the drawing, slider, citation, source toggle, image, keep and open controls. Reaching Read values from the submitted question took 40 Tabs. Home, Right and End selected 0, 4 and 240. The Chromium accessibility tree exposed the titled figure, Read values with value text, sample size and the labelled table. The DOM value at the end was “estimated effect 2: no effect 0 · true effect 1.08×10⁻⁵”. Electron's debugger returned garbled non-ASCII symbols for that AX property. Spoken output and keyboard-only creation of the initial PDF selection remain unverified.
9. **Budgets.** The production samples below meet the limits. Earlier WP3 runs had individual warm arrivals above 50 ms. Timing ends at SVG layout, before screen presentation.
10. **Checks and guide.** See the checks below and §§9.3, 10.21, 12.2 and 13.5 of the style guide.

## Production measurements

Used `npm run build`, the phase6Pwa entry accounting and Vite gzip sizes. The baseline before Phase 34 was 766,354 B. The remaining margin is 48 B.

| Budget | WP7 | WP8 | Limit |
| --- | ---: | ---: | ---: |
| Startup JS | 766,416 B | 766,416 B | 766,464 B |
| Plate entry | 4.07 kB | 4.08 kB | 18 kB |
| Shared drawing | 7.68 kB | 7.71 kB | 18 kB |
| Plate CSS | 2.63 kB | 2.63 kB | 4.5 kB |
| DockPane including SheetPane | 13.95 kB | 13.95 kB | 14 kB |
| sheetSession | 12.44 kB | 12.44 kB | 14 kB |

Plate entry plus drawing, labels (1.00), image (2.23) and its icon (0.27) total 15.29 kB. Separate shared schema 4.21, proof 1.26 and StudyResult 3.83 kB.

For local runs, generated a paper with `node design/phase30/tools/make-papers.mjs /tmp/p34-paper`. Used temporary variants of `electron43 design/phase34/tools/plate-check.cjs draws /tmp/p34-paper/paper.pdf dist` with a loopback mock, plus the stock `broken` scenario.

- Sent the closing fence separately after 110 ms. Measured wall time to MutationObserver seeing the new SVG and reading its bounding box. English cold 41 ms, then 22, 19, 18, 15, 16, 18, 20, 24, 26, 11 ms. Chinese cold 47 ms, then 25, 22, 7, 10, 12, 18, 17, 23, 20, 23 ms. Warm limit 50 ms.
- Dispatched 60 native input events to k in the five-curve fixture, one per animation frame. Each curve has 241 samples. Script median / p95 / maximum in ms was 0.5 / 0.8 / 2.0 EN and 0.4 / 0.7 / 1.5 zh-CN against 4 ms. Zero PDF paints. The React Profiler test recorded zero commits during 60 inputs.
- Ten function plates alternating with nine text blocks. Instrumented clientWidth reads on plate bodies against checkVisibility with contentVisibilityAuto. Initially 10 reads inside skipped content, then zero after the fix. Three plots were deferred on the first pass. Edited an intervening block, scrolled in 450px steps and changed the dock from 420 to 620px. The edit survived, the final plots appeared and no skipped content was measured. Chromium can pre-render nearby content outside the viewport.
- Two windows on the same origin opened at 12. Window A saved 50 and window B then saved 40. Both showed 40 on reopening. Focusing an already open window alone leaves the previous position until reload, consistent with the sheet's load-on-open model.

## Older harnesses and checks

Ran `electron43 design/phase30/tools/{reply,dock,keep}-check.cjs /tmp/p34-paper/paper.pdf dist` individually. All three exited successfully.

- Reply streamed 107 blocks with zero PDF redraws, zero line displacement and 16.7 ms p95 frames. Continuing produced 28 headings and zero duplicates.
- Dock ran 30 cases with no redraw during glides. In the 184px split pane the held line moved 0.4px versus 0.3px reported in Phase 33. The test reported 55 flash frames opening and a 39.9px centre-line offset closing. The [Phase 33 split-view caveat](../../../../plans/33-phase33-study-sheet.md) still applies at the minimum zoom. Exact numerical parity remains open.
- Keep changed one block, showed one pending proof and restored 18 blocks on undo. The kept notebook page had 18 blocks and no remaining sheet.
- No matches for `eval(` or `new Function(` in plate source or the built Plate, PlateProof, plates, schema and image scripts. Title, label and caption markup stayed literal in the UI and canvas. Diagnostics stayed literal in the UI. The 16,000-character input passed and 16,001 failed. An indented fence after a list item drew once and a quoted example stayed text.
- `npx tsc --noEmit`, `npm run build`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs` and `npx vitest run tests/phase34*` passed. The focused run covered 98 tests in 11 files.
- The first default-concurrency run passed. The next run exceeded the Phase 23 catalogue time budget and three Phase 7 undo tests timed out waiting for *All done.* Restarted the sequence with `npx vitest run --maxWorkers=8`. Three consecutive runs passed all 301 files, 4,287 tests passed and 2 skipped each, in 36.36, 36.30 and 36.01 s. No test threshold or timeout changed.

## Remaining checks

- Arrange an independent review before merging. No release version was assigned. A real-model trial with real papers requires owner approval.
- Verify speech and math symbols with assistive technology and the initial selection without scripted focus. Check the long tab route from chat to the drawing.
- Recheck split view on a physical display. A second open window only sees the saved position after reopening. No new synchronisation behaviour was introduced.
- The archived design kit README describes its starting state. Current progress is in [the plan](../../../../plans/34-phase34-plates.md).

## Visual comparison

The left image in each pair is the production chat plate. Its width was set directly in CSS pixels. The right image is the full design frame at that width, including its margins and introductory line. In Chinese the application preserves the mock's English title, series and axis labels while translating its own controls and provenance. The board translates the supplied example too. Forced colours and reduced motion were emulated separately against the light theme. Still captures show the settled state.

Board command was `WIDTH=420 electron43 design/phase34/tools/shots.cjs /tmp/p8board420 function`, repeated at 900 and with `THEMES=light MEDIA=forced` or `THEMES=light MEDIA=reduce`. The board checks returned no failures.

| Width | Locale | Setting | Production | Board |
| --- | --- | --- | --- | --- |
| 420 | en | light | ![app 420 en light](app420--light--en.png) | ![board 420 en light](board420--light--en.png) |
| 420 | en | sepia | ![app 420 en sepia](app420--sepia--en.png) | ![board 420 en sepia](board420--sepia--en.png) |
| 420 | en | dark | ![app 420 en dark](app420--dark--en.png) | ![board 420 en dark](board420--dark--en.png) |
| 420 | en | forced | ![app 420 en forced](app420-forced--light--en.png) | ![board 420 en forced](board420-forced--light--en.png) |
| 420 | en | reduce | ![app 420 en reduce](app420-reduce--light--en.png) | ![board 420 en reduce](board420-reduce--light--en.png) |
| 420 | zh-CN | light | ![app 420 zh-CN light](app420--light--zh-CN.png) | ![board 420 zh-CN light](board420--light--zh-CN.png) |
| 420 | zh-CN | sepia | ![app 420 zh-CN sepia](app420--sepia--zh-CN.png) | ![board 420 zh-CN sepia](board420--sepia--zh-CN.png) |
| 420 | zh-CN | dark | ![app 420 zh-CN dark](app420--dark--zh-CN.png) | ![board 420 zh-CN dark](board420--dark--zh-CN.png) |
| 420 | zh-CN | forced | ![app 420 zh-CN forced](app420-forced--light--zh-CN.png) | ![board 420 zh-CN forced](board420-forced--light--zh-CN.png) |
| 420 | zh-CN | reduce | ![app 420 zh-CN reduce](app420-reduce--light--zh-CN.png) | ![board 420 zh-CN reduce](board420-reduce--light--zh-CN.png) |
| 900 | en | light | ![app 900 en light](app900--light--en.png) | ![board 900 en light](board900--light--en.png) |
| 900 | en | sepia | ![app 900 en sepia](app900--sepia--en.png) | ![board 900 en sepia](board900--sepia--en.png) |
| 900 | en | dark | ![app 900 en dark](app900--dark--en.png) | ![board 900 en dark](board900--dark--en.png) |
| 900 | en | forced | ![app 900 en forced](app900-forced--light--en.png) | ![board 900 en forced](board900-forced--light--en.png) |
| 900 | en | reduce | ![app 900 en reduce](app900-reduce--light--en.png) | ![board 900 en reduce](board900-reduce--light--en.png) |
| 900 | zh-CN | light | ![app 900 zh-CN light](app900--light--zh-CN.png) | ![board 900 zh-CN light](board900--light--zh-CN.png) |
| 900 | zh-CN | sepia | ![app 900 zh-CN sepia](app900--sepia--zh-CN.png) | ![board 900 zh-CN sepia](board900--sepia--zh-CN.png) |
| 900 | zh-CN | dark | ![app 900 zh-CN dark](app900--dark--zh-CN.png) | ![board 900 zh-CN dark](board900--dark--zh-CN.png) |
| 900 | zh-CN | forced | ![app 900 zh-CN forced](app900-forced--light--zh-CN.png) | ![board 900 zh-CN forced](board900-forced--light--zh-CN.png) |
| 900 | zh-CN | reduce | ![app 900 zh-CN reduce](app900-reduce--light--zh-CN.png) | ![board 900 zh-CN reduce](board900-reduce--light--zh-CN.png) |
