# WP3 · SVG allowlist

The [shared corpus](../../tools/svg-corpus.ts) and [tests](../../../../tests/phase35Svg.test.tsx) came first. The first run failed on the missing parser import. The [reader](../../../../src/core/plates/svg.ts) now returns a React element or undefined. WP4 owns the plate entry, source fallback UI, export and model instructions. No model requests were made.

## Contract

- Reject input longer than 40,000 UTF-16 code units before XML parsing. Refuse processing instructions, DTDs and entity declarations. This rejects XML prologs as well. Use a bare SVG root with a four-number viewBox and positive width and height.
- Count the root as element one at depth one. Stop past 400 elements or depth eight. Require the SVG namespace or an unqualified tree. Reject mixed namespaces, nested SVG, unknown elements, duplicate marker IDs and nested markers. Invalid documents never produce a partial illustration.
- Copy only checked geometry, layout and paint values into a fresh tree. Pass labels as text. Drop unknown attributes and resource references. Map the five paint names to CSS tokens, preserve none and use muted for other colours. Numeric magnitudes are limited to 1,000,000 and nonzero values below 0.000001 are excluded. Transform lists allow at most 16 operations.
- Resolve marker-end only on line, path, polyline and polygon outside markers. Only a marker defined in this drawing can resolve. React generates a prefix for each mounted instance, even when two instances share a parsed tree.
- The reader does not insert parsed XML nodes or use raw HTML. The checks cover this subset and corpus. They do not establish compatibility with arbitrary SVG or every browser.

## Offline verification

Run from the repository root with dependencies installed.

```sh
npx vitest run tests/phase35Svg.test.tsx
electron43 design/phase35/tools/svg-check.cjs
```

The [Electron harness](../../tools/svg-check.cjs) builds an in-memory Vite bundle and loads an isolated blank window with request interception. The [browser entry](../../tools/svg-browser.ts) parses each case, mounts the retained drawings, checks the DOM and dispatches click, load and mouseover events. It waits 300 ms for delayed activity. Chromium 150.0.7871.250 reported 44 refused drawings, 11 retained drawings with attributes removed, zero request attempts, zero script flags, zero page errors and zero console errors. The Vitest checks also mount a single drawing twice to verify independent marker references.

The boundary input has a root and 399 lines with seven attributes each, padded to exactly 40,000 characters. Validation and conversion took 3.0 ms cold. Across 40 warm checks the median was 1.4 ms, p95 was 2.3 ms and maximum was 2.6 ms. The 10 ms budget covers checking and excludes React mounting and paint.

TypeScript and the production build passed. Startup remained 766,416 B. The unconnected reader measured 2,229 B gzip in an isolated Vite ES library build with React external. Remeasure the complete diagram chunks after WP4 integration.

Full Vitest run with eight workers passed 4,345 tests across 305 files, with two skips. The browser entry also passed a separate strict TypeScript check.
