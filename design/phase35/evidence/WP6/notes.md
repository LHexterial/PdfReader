# WP6 · Phase 35 review, 2026-12-29

## Drawing and revision

The [review harness](../../tools/review.cjs) sends a local streaming reply containing the sample-size flowchart, the abstract-reading Mermaid example and a radius illustration. The production reader imports a synthetic PDF in a fresh Electron 43 profile. No model service or personal documents are involved.

The 72 cases combine English and Simplified Chinese, light, sepia and dark, widths of 1440, 1024 and 390 at height 900, 100% and 200% zoom, and normal and reduced motion. The harness opens the compact AI panel when the layout changes. Each case checks for three rendered drawings, ten nodes, ten outline entries, nine arrows and non-overlapping source and tool areas. It logs the viewport, ink colour and inner scroll widths. These are DOM checks with sample screenshots, not pixel comparisons.

- [English, sepia, 390](en-390-1-sepia.png) · [Chinese, dark, 390](zh-CN-390-1-dark.png) · [English, light, desktop keyboard focus](en-desktop.png).
- At 390 and 200%, the effective viewport is 195 CSS pixels and the inline drawing has 104. The source and buttons now wrap onto separate lines. The enlarged view uses the available width and keeps room for the drawing. Wide drawings scroll internally to preserve label size. The surrounding reader navigation is crowded at this extreme zoom.
- In both languages the harness focuses Larger, presses Enter, Tab and Down to reach the decision, then Escape to restore focus. It repeats the sequence at [390 and 200%](zh-CN-compact.png). The [WP5 tests](../../../../tests/phase35Wp5.test.tsx) also cover cited nodes and inserting a step after the pilot while preserving order. No live screen-reader test was performed.

## Compatibility

The [offline tests](../../../../tests/phase35Review.test.tsx) use synthetic exports produced with the backup and sync writers from v0.19.0 and 7ecb1662 (Phase 34). The first has document metadata and no notebook. The second stores three fences as Markdown and an anchor on page 5. Each fixture goes through restore or sync in IndexedDB, then a fresh backup and sync serialization. Document and notebook records match. The empty notebook has no diagram controls. Kept diagrams render and Enter opens the supplied page without a service or fetch. These four tests exercise local snapshot application, without a remote sync server.

## Corpus and budgets

- [Mermaid](../WP2/notes.md) replay drew 21 of 30 public examples with all 175 expected arrows. Nine remained entirely as source.
- [SVG](../WP3/notes.md) replay in Chromium 150 refused 44 inputs and removed attributes from 11. Zero request attempts, scripts, diagnostics or page errors. At 40,000 characters validation took 3.2 ms cold and 1.5 ms median, 2.7 ms p95 over 40 warm runs. The limit is 10 ms.
- The [layout benchmark](../../tools/flow-bench.mjs) used 40 nodes, 60 arrows and spans of 4 and 12. The slower first run took 19.73 ms and the slower warm maximum was 17.61 ms, within 30 ms.
- Startup JS measured 766,416 B against 766,464 B. Gzip via Node zlib measured 19,941 B for flow and Flow together including Dagre, 21,673 B for Plate, plates and schema together, and 13,876 B for DockPane. Shared modules are counted once.
- [WP4](../WP4/notes.md) used all 15 authorized requests. Later instruction and rendering changes were checked offline. An SVG can still contain scientific errors, including the trial's misleading lunar shadow.

## Reproduction

Run from the repository root. The two review commands print one JSON record per case. The optional output directory receives reduced-motion screenshots and keyboard checks.

```sh
npm run typecheck
npm run build
node design/phase30/tools/make-papers.mjs /tmp/p35paper
electron43 design/phase35/tools/review.cjs /tmp/wp6shots
ZH=1 electron43 design/phase35/tools/review.cjs /tmp/wp6shots
node design/phase35/tools/flow-bench.mjs
electron43 design/phase35/tools/svg-check.cjs
npx vitest run --maxWorkers=8
```

Type checking and the production build passed. Vitest passed 4,363 tests across 308 files with two skips. All nine Phase 31 test files are unchanged from 7ecb1662.
