# WP5 · Prompt, history and correction

Added the prompt, plate citation binding, recent-plate history, one combined correction after settlement, and local receipts. The correction uses the remaining request budget with independent usage accounting. Provider errors cannot trigger a second transport.
An example wrapped in a longer code fence could be sent as a real plate. Corrected the reference, added a quoted-example check and updated the shared fence helper.

## Checks

- `electron43 design/phase34/tools/plate-check.cjs <scenario>` on the built app, with a generated paper and local service. Requests for draws, broken, broken twice, cut off and sheet were 1, 2, 2, 1 and 1. The first two ended with a function frame, the third with a failed frame, the fourth without a plate. The sheet had three blocks. Chat scenarios recorded zero page redraws. Opening the dock recorded two.
- `npx vitest run tests/phase34Reply.test.ts tests/phase32Requests.test.ts tests/phase33Reply.test.ts` covers two failures in one request, malformed responses, independent acceptance, stop, rejection, timeout, undo, citation binding and three full plates out of eight. Existing non-sheet request snapshots are unchanged.
- See system-before.txt and system-after.txt for the full prompt with a sheet sink, no open sheet or paper and no tools. correction.txt is the only user message in a two-plate correction. Its system message is correctionInstructions.
- Shared WP2/WP5 build measurements — startup 766,354 B before and after. Plate absent before, 3.16 kB JS and 2.62 kB CSS gzip after, shared schema 4.14 kB.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs`, `npm run build` passed. `npx vitest run` passed 4,235 tests with two skipped in 28.65 s.

Open points — none for automatic correction. Only mock services were used.
