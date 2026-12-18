# Backlog: layout stability follow-ups

> **Status: not scheduled, 2026-12-17.** These are follow-up tasks to schedule in a future phase. Nothing here is started, and none of it belongs to Phase 24 unless the owner says so.
> **Where they come from:** the top-bar shift work merged at `f01aa5a`. Its measurements, method and scripts are in [`design/phase23/evidence/shell/notes.md`](../design/phase23/evidence/shell/notes.md). The figures below come from there: headless Chromium 131, every `layout-shift` entry counted, including those with `hadRecentInput`.
> **Rules for all items:**
> - Keep the approved design. The owner declined re-indenting the desk tab strip and reordering the brand mark and sidebar toggle (2026-12-17), so a fix that moves visible chrome needs the owner's approval first.
> - Fix by reserving space or by not moving boxes. Never hide entries from the metric with transforms, remounts or `contain` tricks.
> - Measure only in Chromium (fix-up §4.2), at 1440 × 900 and 760 × 1000 (touch and fine), in Paper, Sepia and Dark, and record the table in that task's evidence notes.
> - Keep within the first-load JS ratchet in `tests/phase6Pwa.test.ts`, currently 755,200 B. Raising it needs a budget and a reason in that phase's work order.

## Summary

| # | Task | Where | Largest value now | Priority |
| --- | --- | --- | ---: | --- |
| LS1 | The tab bar arrives late on reload and pushes the desk down | `.welcome-scroll`, `.welcome-shell` | 0.045504 (760 touch) | High |
| LS2 | The first file drop at 760 shifts the workspace | `.workspace`, `.top-bar-end`, `.loading-status` | 0.04224 (760 touch) | High |
| LS3 | The outline-scan hint pushes the sidebar's empty state | `.illustrated-empty` | 0.00177 | Low |
| LS4 | The "Opening…" toast widens leftward | `.loading-status` | 0.0002 | Low |
| LS5 | Desk → reader can count toward CLS when the reader is slow | `.wordmark`, `.document-tabs-list` | 0.007634 | Optional |
| LS6 | At 760, the compact reader's annotation tools widen the end group | `.top-bar-end` | 0.001958 | Optional |

LS1–LS4 were already on `main` before the top-bar work and are not covered by any exception. LS5 and LS6 are covered by the owner's accepted deviation of 2026-12-17. Do them only if they can be removed without changing the approved design.

## LS1 · Reload restore: the tab bar arrives after the desk's first paint

- **Symptom.** When the app reloads with a document to restore, the desk paints first and the document tab bar appears afterwards. The desk content drops 36px.
- **Measured** (reload, reader restored; `main` and the branch are identical):

  | Viewport | `.welcome-scroll` | `.welcome-shell` (some runs) |
  | --- | ---: | ---: |
  | 1440 × 900 | 0.023889 | 0.001577 |
  | 760 × 1000, touch | 0.045504 | 0.0039–0.0087 |
  | 760 × 1000, fine | 0.030336 | 0.00383 |

- **Cause.** The tab strip's row is only laid out once the restored tabs exist. The desk has already painted at the full height by then.
- **Direction.** At first paint, decide synchronously whether tabs will be restored, from the persisted session state already used for restore. If they will be, reserve the tab row's height from the start. If restore then finds nothing to open, release the row only in a way that doesn't shift the desk, or accept that rare case and record it. Keep the `.welcome-shell[data-state="entering"]` entrance as it is.
- **Done when.**
  - Reload restore records no `.welcome-scroll` or `.welcome-shell` entry at both widths, in all three themes.
  - A cold start with no tabs still looks and measures as it does now.
  - A regression test sits beside `tests/tabStripStability.test.ts`.

## LS2 · First file drop at 760 shifts the workspace

- **Symptom.** At 760, dropping the first PDF on an empty desk records two entries: the end group and the loading toast, then the whole `.workspace`.
- **Measured** (file drop on an empty desk; `main` and the branch are identical):

  | Viewport | First entry: `.top-bar-end` + `.loading-status` | Second entry: `.workspace` |
  | --- | ---: | ---: |
  | 760 × 1000, touch | 0.021536 | 0.04224 |
  | 760 × 1000, fine | 0.029583 | 0.02816 |
  | 1440 × 900 | 0.0002 (`.loading-status` only, see LS4) | 0 |

- **Cause.**
  - **`.workspace`: not yet known.** The first step is to find which ancestor changes size at 760: compact chrome, bottom chrome height, or the waiting desk.
  - **`.top-bar-end`:** the same cause as LS6.
- **Done when.**
  - The `.workspace` entry is gone at 760 for touch and fine pointers.
  - What's left is either zero or covered by LS6's ruling, and the cause is written down.

## LS3 · Outline-scan hint pushes the sidebar's empty state

- **Symptom.** The first time an untagged document is scanned for an outline, `OutlineScanStatus` (`src/components/layout/LeftSidebar.tsx`) shows a 47px hint above the sidebar's empty state. That pushes `.illustrated-empty` down.
- **Measured.** 0.00177 at 1440, on a document's first view, in all three themes.
- **Direction.** Reserve the hint's height while a scan can still show it, or place the hint where it doesn't push the empty state, for example inside the empty state's own reserved area. Its message and timing stay the same.
- **Done when.** A first scan records no `.illustrated-empty` entry, and the hint reads the same in English and Chinese.

## LS4 · The "Opening…" toast widens leftward

- **Symptom.** `.loading-status` (`src/App.tsx`, styles in `src/styles/app.css`) is anchored to the right. As its text changes from opening to loading the document, it grows to the left.
- **Measured.** 0.0002–0.000203 at 1440 on a file drop.
- **Direction.** Give the toast a stable width for its lifetime, for example a fixed inline size up to its current `max-width`, or one that only grows once. Long file names keep the ellipsis they already have.
- **Done when.** A file drop records no `.loading-status` entry at either width, and long English and Chinese names still truncate cleanly.

## LS5 · Desk → reader timing (optional, covered by the exception)

- **Status.** The owner accepted this as a deviation on 2026-12-17, whatever its `hadRecentInput` value. It is listed here only as a possible improvement, not a defect.
- **Symptom.** Going from the desk to the reader moves the wordmark and the tab strip, because the owner kept their desk positions:

  | Input | 1440 × 900 |
  | --- | ---: |
  | Mouse | 0.007377 |
  | Enter | 0.007634 |

  Chromium counts the entry as input-driven only if the reader paints within 500 ms of the click. Headless runs paint in 94–108 ms with no throttling and 579–631 ms at 12× CPU throttling. In the app's own browser it painted later than that, and the entry was recorded as not input-driven.
- **Direction, without moving any chrome.** Shorten the time from click to the reader's first paint, so it lands within 500 ms on slower machines. For example, warm the reader's lazy modules when the pointer hovers or focuses the wordmark or a recent row, or at idle after the desk settles. Watch the first-load ratchet, because warming must stay lazy.
- **Done when.** At 6× CPU throttling, desk → reader lands well inside 500 ms with margin, the entry is `hadRecentInput: true`, and first-load JS is unchanged.

## LS6 · Compact reader end group at 760 (optional, covered by the exception)

- **Status.** Covered by the same accepted deviation of 2026-12-17.
- **Symptom.** At 760, entering the reader adds the user's annotation tools to `.top-bar-end`, so the group's box grows. Theme and More don't move.

  | Pointer | Value |
  | --- | ---: |
  | Touch | 0.001874 |
  | Fine | 0.001958 |

- **Direction.** The set of tools comes from the user's preferences, so its width may be computable before the reader opens. If it is, reserve it the same way the inspector slot is reserved on the desk, as long as the desk shows no empty gap. If the desk would show a visible gap, stop and keep the exception.
- **Done when.** Either the entry is gone with no visible change on the desk, or the investigation is recorded and the exception stands.
