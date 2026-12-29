# WP9 · Follow-up to the SlowRead trial

The 2026-12-28 DeepSeek Flash run used 20 model requests on nine questions. Seven plates drew on first receipt and two after one correction. One correction changed three missing observations to zeros. A drawable result did not guarantee a faithful chart.

## Changes

- Both automatic and reader-requested corrections now compare chart point arrays with their originals. Changed coordinates, missing values filled in, and dropped series fail closed. Unparseable source with a points field cannot be safely compared.
- Reject explicit mixed-unit axes and likely percentage/count conflicts. A correction cannot simply hide a reported unit conflict. The prompt requests text for groups without measurements and separate axes in separate charts for different units.
- Include bounded peaks in the sampled range. For linear slider plots release a specified bound when overshoot is within a quarter of the existing span. Keep deliberate windows for much larger excursions and poles. The range stays independent of the current slider setting.
- The prompt and correction instructions specify x even when the independent variable is labelled n or t.

## Offline replay

Replayed the local JSONL saved by the trial with the production validator, requestCorrection with saved responses, and layout at 420 and 900 px. No new API requests. No paper or answer log committed.

| Case | Outcome |
| --- | --- |
| p08 | All three missing values remained missing. The proposed all-zero replacement was refused. |
| p04 | Rejected the single percentage/count axis. No revised model reply was available. |
| p01 | Upper tick 1.5 at both widths includes the peak of 1.33. |
| p09 | The correction from an undeclared variable to x passed. |
| s12, p02, p03, p11, p12 | Passed validation and layout. |

This replay evaluates saved responses only. Unit detection is conservative and cannot infer arbitrary dimensions. Sampling does not prove a bound at every possible slider position. A future model run would be needed to measure first-answer quality after the prompt changes.

## Checks

TypeScript, both reference suites, 100 Phase 34 tests and the production build passed. Startup remained 766,416 B against 766,464 B. Plate entry 4.07 kB gzip, drawing 7.81, schema 4.51, DockPane 13.94.
Full Vitest run with eight workers passed 4,289 tests across 301 files, with two skips.
