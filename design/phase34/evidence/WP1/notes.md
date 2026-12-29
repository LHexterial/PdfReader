# WP1 · Format, formulas and geometry

Ported the formula parser, plate reader, layout, marks, instructions and text fence helpers to TypeScript.
The types landed first in d7eeaec7. The popover question lives only in showMe.ts.
Fixed adjacent floating-point bounds in the reference first and added a regression in check.mjs. A tick index above the safe integer limit could stop advancing and rounded domain ends could coincide. Golden scenes are unchanged.

## Checks

`npx vitest run tests/phase34* --reporter=verbose` passed all 19 tests in 2.18 s.

- 37 fixtures matched the reference, including 16 drawn, 18 rejected with matching reasons and 3 deferred.
- 20,000 formulas and 10,000 damaged plates passed with seeds 7 and 11.
- All golden scenes matched. Finite coordinates checked at every integer width from 280 through 900 px. At sample sizes 4 and 60 both paths changed and the vertical ticks stayed equal.
- Median of 20 in Node with five curves and 241 samples each, free vertical axis, 560 px wide — first layout 2.69 ms, slider step 0.26 ms.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs` and `npm run build` passed. The final standalone `npx vitest run` passed 4,201 with two skipped in 28.86 s.
- Startup JS 766,354 B before and 766,354 B after. No plate chunk in either build. See [WP0](../WP0/notes.md) for the shared baseline and rerun details.

Open points — none for the core. Browser measurements follow UI integration.
