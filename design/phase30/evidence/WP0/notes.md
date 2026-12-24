# Phase 30 WP0: the page-glide trial

2026-12-23, branch `phase30/wp0-trial` from `main` 73fcdd7. **Throwaway code; never merge this branch.** Only the
tools in `design/phase30/tools` and this note are worth carrying over.

## Result

**Go on, animating only the pages in view.** The whole stack fails the gate.

| | Today | Pages in view | Whole stack |
| --- | --- | --- | --- |
| Reading line moves, one zoom step | 7.6px | 0.4px | 0.4px |
| Reading line moves, ten quick steps | 73px | 0.3px | 0.3px |
| Tasks over 50ms, 140 pages, single steps and fits (116 per version) | 0 | 0 | 0 |
| Tasks over 50ms, 140 pages, ten-step bursts (72 per version) | 0 | 1 (63ms) | 3 (53, 59, 62ms) |
| Tasks over 50ms, 1,000 pages, 20 steps | 15 | 17 | 37 |
| Key press to first new frame, `paper.pdf`, single steps | 62ms | 80ms | 100ms |

Electron 43, software rendering, DPR 2, production build. Line figures and the last two rows are from the final build
(`r2-*`); the task counts add up every run. Today's Ctrl + wheel zoom, the yardstick, had 3 tasks over 50ms in 18
gestures on `paper.pdf` (longest 98ms) and none on `scan.pdf`.

Built-in browser, real GPU (RTX 5060, about 165Hz, DPR 1.5), development build, `paper.pdf`, one short run each:

| | p95 frame | Longest frame | Tasks over 50ms | Line moves |
| --- | --- | --- | --- | --- |
| Zoom: today / in view / stack | 8.2 / 9 / 12.1ms | 86 / 65 / 79ms | 3 / 3 / 3 | 5.5 / 0.1 / 0.3px |
| Burst: today / in view / stack | 18.2 / 12.5 / 12.8ms | 63 / 53 / 72ms | 3 / 0 / 1 | 58.5 / 0.1 / 0.2px |
| Ctrl + wheel, today | 8.3ms | 81ms | 2 | 11.9px (it holds the pointer, not this line) |

## What WP1 and WP3 must know

1. **Read page positions from the page, not from the computed metrics.** Browsers round each row; by page 500 the
   difference was up to 6px and the first frame jumped. Measuring the held page fixed it (6.1px to 0.5px).
2. **Animate the rows, not the stack.** Rows also leave the scroll area alone. The whole-stack version needed a hidden
   spacer to keep the browser from clamping the scroll position.
3. **Keep the held point until the reader scrolls.** Re-measuring at every step let ten slow steps drift 0.8px.
4. **Redraws really wait:** they start as the glide ends. The trial borrows the *zooming* state for this.
5. **Guard for a missing `element.animate`.** Without it, five existing tests failed. With it, 144 tests in ten related
   suites pass, including with the reading-line hold on, so none of those pin the old landing position.
6. **Panel toggles do show an in-between state.** Under Fit width, 36 of 36 toggles had a frame with the new desk width
   and the old page size. WP3's single-frame resize is needed.
7. **A default zoom step is small,** about 2% of the page width, so its glide is subtle. Fit commands show it best.

Also checked in the browser: a press ends the glide at the final place and leaves no styles behind; no stray horizontal
scrollbar; no scroll clamping at the end of the document or when zoomed wider than the window. On the last page the
line can move (6px measured) because the page can't scroll further; the plan's criterion 1 allows this.

## Limits

- The benchmark could not use the GPU here, so its numbers are software rendering. The GPU numbers come from one short
  run of a development build.
- Not tested: Firefox, a real scanned paper (the scan is generated), split windows, reduced motion, highlights and the
  lamp during a glide. These belong to WP1 to WP6.
- At 1,000 pages today's zoom is already slow. The glide neither fixes nor much worsens that.

## Repeat it

```sh
node design/phase30/tools/make-papers.mjs <empty dir>
npm run build
RUNS=3 MODE=burst electron43 design/phase30/tools/glide-bench.cjs <dir>/paper.pdf dist off:top stack pages > out.jsonl
node design/phase30/tools/glide-summary.mjs out.jsonl
```

`off:top` is today's behaviour. The 1,000-page file comes from `scripts/reading-fixtures.mjs`. Raw runs are in `raw/`;
the `cpu-*`, `burst-*` and `burst2-*` files are from before the position fix.
