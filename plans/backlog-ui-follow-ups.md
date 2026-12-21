# Backlog: UI follow-ups

> **Status: not scheduled, 2026-12-20.** Possible future UI improvements, noted while doing other work. Nothing here has started, and none of it belongs to Phase 28 or 29 unless the owner says so.

| # | Task | Where | Priority |
| --- | --- | --- | --- |
| UI1 | The paper details panel loses its page count, file size and reading progress once the overview loads | `RightInspector` › `DocumentDetails`, `PaperOverview` | To decide |

## UI1 · Paper details: page count, file size and reading progress disappear

- **Symptom.** Expanding **Document details** in the inspector first shows the facts list: *Pages*, *File size* and the progress line (for example "Page 1 of 6 · 17%"). About 100 ms later `PaperOverview` has read the paper's head (citation and abstract) and takes its place. The overview shows a page count ("6 pages") and the size with the date added ("15 B · added {date}", with the PDF version when known), but no labelled *Pages* / *File size* rows and no reading progress. The progress is still in the collapsed summary ("6 pages · 15 B · Page 1 of 6") and in the chrome or tab progress, but not inside the expanded panel.
- **Why it happens.** `DocumentFacts` (`src/components/layout/RightInspector.tsx`) is the placeholder for both the Suspense fallback and `PaperOverview`'s `if (!head)` branch. The code says it keeps "the existing facts visible during the first import", so the overview replacing it appears intended (Phase 24). Phase 19's test treated the progress line as permanent content of the expanded panel. Since `b34665e`, `tests/phase19Panels.test.tsx` checks it right after expanding, which is what the UI guarantees today.
- **Question for the owner.** Should the loaded overview keep a progress line (and the labelled page and size facts), or is the collapsed summary enough?
- **If it is done:** keep the overview's head from shifting once painted (see `PaperOverview`), add any new strings in English and Chinese, and update the Phase 19 test to assert the settled overview instead of the placeholder.
