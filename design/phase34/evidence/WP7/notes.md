# WP7 · Show me, keep and save

The selection popover shares Ask's attachment path. Show me waits for the restored draft and consumes the request once. It sends only with permission, a ready service and an idle, empty composer.
The image tool loads the canvas renderer and file sharing on demand. It snapshots the positions at the time of the press.
WP6 supplies the current positions and page citations to Keep. NotebookButton adds a newline after a final plate fence with references so Markdown puts the references on the next line.

## Checks

- `npx vitest run tests/phase34Keep.test.tsx` passed 6 tests. With StrictMode, one request when allowed and none without permission or with a draft. The composer retains the existing draft and selection. The image tool handles a cancelled share, a failed save and a successful retry.
- Kept two answers from separate documents with page 5 in each. No network requests. Exported the Markdown, parsed the intact fences, restored a JSON workspace backup and applied a serialized sync snapshot to an empty notebook simulating the second device. In both copies, each page button passed its own document's page 5 anchor to the jump handler. Sample size was still 50.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs` and `npm run build` passed. `npx vitest run` passed 4,283 tests in 301 files with 2 skipped in 23.29 s.
- Startup 766,354 → 766,385 B after the selection change → 766,416 B after the image tool. The entry preload map now references the shared showMe and image-down chunks. This is 48 B below the existing limit. Vite gzip in kB, Plate JS 4.07 plus shared drawing 7.68 and labels 1.00, lazy image 2.23, CSS 2.63, StudyResult 3.83, DockPane 13.95.

## Production run

Used a temporary variant of `electron43 design/phase34/tools/plate-check.cjs` with `node design/phase30/tools/make-papers.mjs /tmp/p34-paper` and a local mock. Allowed access for the first question, selected a line of PDF text and pressed Show me. One new question appeared with the attached excerpt. The figure cited page 1. Changed sample size to 50, downloaded More data, less overlap.png and kept the answer. The request count stayed at three throughout save and keep, including the initial question and the popover's own translation.

- All three themes produced the same 1440 × 996 PNG, 98,448 B, SHA-256 `b176d881c7bb76b038d783648068d6b6575ebc7063d4412ed51cbb3039aa933c`. The key, narrower curves, sample size 50 and source line are visible.
- Read the actual stored notebook block with the pre-plate parser from `git show d7eeaec7:src/core/assistant/setText.ts` in Node. This file matches baseline 83efecb7. It returned a single code block, all 424 characters of the JSON intact, with value 12 and at 50.

## Open points

None for WP7. The service was simulated. The sync check ran locally without a remote account.
