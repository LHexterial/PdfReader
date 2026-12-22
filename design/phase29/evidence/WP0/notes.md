# WP0 · Research desk baseline

Measured on 2026-12-22 from main at 4ca3974 with Node 26.15.0. WP0 adds no visible controls.

| Measurement | Before | WP0 | Existing cap |
| --- | ---: | ---: | ---: |
| Entry JS (bytes) | 229,232 | 229,232 | <500,000 |
| First load (phase6Pwa, bytes) | 764,504 | 764,504 | 764,672 |
| Entry CSS (phase17Details, bytes) | 130,576 | 130,576 | 132,960 |
| Library JS (gzip kB) | 15.92 | 15.92 | |
| Library CSS (gzip kB) | 4.30 | 4.30 | |
| Vitest | 3,141 | 3,253 | |

Both baseline runs passed every assertion but exited with four unhandled rejections. Phase 3 storage
tests ran the Phase 28 ink motion code in Node without a document. Commit cb4bbf9 gives the test a DOM
and disposes the store. No production motion code changed. Type checking, the full suite and build passed
afterwards. Browser motion, performance and layout shift checks for new controls start in later orders.

The copy test checks 93 new keys and 10 reused keys. Release copy stays with WP10. A temporary fetch in
core/links and a hex declaration in shelf.css each failed its guard. Both probes were removed.

Two runs of make-library.mjs in separate output directories gave identical bytes for all 12 PDFs (diff -qr).
All 12 opened through the app's PDF picker in Electron 43 with an isolated profile. The three reference
screens show numbered, Chinese and two-column examples from the production build. The dev server could
not serve fonts across the shared node_modules symlink. The cropped icon proof renders the integrated
React components at 12, 16 and 20 px in a temporary harness. No PDF or harness is committed.

The expected table assumes numeric opening order, with 10 newer than 09. The paper IDs are fixture IDs.
