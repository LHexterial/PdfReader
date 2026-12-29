# WP4 · Curves, sliders and saved positions

Native range input changes paths, the displayed value, the track and any active reading. Release refreshes the table and saves once. Reset uses the duration token and respects reduced motion.
A small WP3 follow-up in Reading exposes its measured scene and probe refresh to the controls, including on resize.
Single plate rows retain block tools. Mixed rows retain Markdown editing. Source edits use typing history, while slider changes preserve authorship and reply stamps.

## Measurements

Used local variants of `electron43 design/phase34/tools/plate-check.cjs` with the built application, the generated paper from `node design/phase30/tools/make-papers.mjs /tmp/p34-paper` and a loopback mock. For the timing run, send the function example and the five-curve fixture together. After settling, set speed to 0.1 + 0.05 × (i mod 19) and dispatch a bubbling input event for each i from 0 through 59. Time each pair with performance.now(), then dispatch one change. Count full, draft and upgrade PDF draws. React counts come from the separate Profiler test on the two-curve example.

| Check | Inputs | Median | p95 | Max | PDF draws | React commits during input |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Five ways to forget, 5 × 241, Electron 43 | 60 | 0.6 ms | 1.1 ms | 2.0 ms | 0 | – |
| More data, less overlap, Vitest | 60 | – | – | – | – | 0 |

- At 50 both paths changed with all grid lines and axis text unchanged. Chromium keyboard input moved the probe to 124, changed sample size from 50 to 51, reset it to 12 and opened and closed the source.
- In a three-block sheet, moved to 50 and kept in the notebook. Changed the page title, moved to 41 and pressed Ctrl+Z. The previous title returned and the AI mark stayed. Two unfinished source edits removed that mark and showed Edited by you. One Ctrl+Z restored the source and mark. Alt+Shift+Up moved the block first.
- In two temporary persistent profiles, quit Electron, relaunched on the same local origin and read notebookPages. The saved answer contained value 12 and at 50 in one and only value 12 after Reset in the other. The automated sheet tests also close and reopen the sheet, read back its stored text, exercise Undo change and retry, tune during another reply and reject changes after Keep.

## Checks

- `npx vitest run tests/phase34Function.test.tsx` passed 8 tests. `npx vitest run` passed 4,267 tests in 299 files, 2 skipped, 31.02 s.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs` and `npm run build` passed.
- Startup stayed at 766,354 B. Vite gzip in kB, Plate JS 10.35 → 11.62, CSS 2.60 → 2.63, shared schema 4.14 → 4.21, StudyResult 3.75 → 3.77, DockPane 13.05 → 13.40.

## Open points

Chat uses mounted positions and accepts host-supplied positions. WP6 owns the last 60 positions across chat remounts. WP7 owns keeping them from chat.
