# WP0 · Baseline and guards

Added the approved labels, the two early strings, both SVGs, copy and import guards, and a local Electron harness.
WP0 and WP1 share the current checkout on phase34-plates and the existing dependency installation.
The baseline is 83efecb7. The final measurements cover both packages together.

## Baseline

| Production output | Before | After |
| --- | ---: | ---: |
| Startup JS, phase6Pwa accounting | 766,354 B | 766,354 B |
| DockPane JS (includes SheetPane), gzip | 13.05 kB | 13.05 kB |
| sheetSession JS, gzip | 9.95 kB | 9.95 kB |
| StudyResult JS, gzip | 3.41 kB | 3.41 kB |
| Plate chunk | absent | absent |

Run `npm run build` and sum the unique JS entry and preload file sizes from dist/index.html excluding the en and message chunks as in phase6Pwa. Gzip sizes are from Vite.

## Checks

- `npx vitest run tests/phase34Copy.test.ts tests/phase34Guards.test.ts` passed. A one-character label change, a scratch eval call and a static App import each failed the corresponding check. All probes were removed.
- `node design/phase30/tools/make-papers.mjs /tmp/p34-paper` then `electron43 design/phase34/tools/plate-check.cjs draws`. All five scenarios made one request and found zero plate elements before UI integration. The four chat scenarios recorded zero PDF redraws. Opening the sheet gave three blocks and two PDF redraws during the dock resize. No slider was involved.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs` and `npm run build` passed before and after.
- `npx vitest run` passed 4,178 with two skipped in 28.64 s before changes. The final standalone `npx vitest run` passed 4,201 with two skipped in 28.86 s.
- The sandbox blocked child processes in the initial baseline run. Full results use a run with child processes enabled. An intermediate run alongside Electron timed out in phase29CloseToLibrary while waiting for PDF pages.

Open points — no plate UI until WP2. The broken scenarios have a second response ready for WP5.
