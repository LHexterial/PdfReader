# Shell · Top bar and tab strip layout shift

A side session of the Phase 23 comprehensive review did this work on `claude/inspiring-clarke-2ec97f`, branched from `main` at `cda9cf3`, on 2026-12-17. The commits are:

- `d8e7383` fix(shell): keep tabs and the page pill still on document switches (item 4)
- `6a36fa3` fix(shell): lead the reader's end group with the inspector toggle (item 3)

Nothing was pushed or merged.

> **Evidence lost in the reboot.** The working notes (`topbar-shift-findings.md`), the first screenshots and the measurement script lived outside the repo. A machine reboot at 23:01 on 2026-12-17 wiped them.
>
> - The 2× desk and reader captures, and the before/after crop of the end group on `main` and on the branch, were **lost and not recovered**. In particular, the 2× capture showing the desk top bar pixel-identical to `main` is gone.
> - The branch-vs-`main` figures and the Paper tables were rebuilt from the measurement logs in the session transcript.
> - After the reboot, the branch alone was measured again in all three themes (the three-theme table), and new top-bar captures of the **branch only** were taken (`topbar-{desk,reader}--{1440,760-touch,760-fine}--{paper,sepia,dark}@2x.png`, the top 110 CSS px). `main` was not re-captured.

## Brief

When the reader opens a document from the desk, Chromium recorded a layout-shift entry of about 0.009, with sources `document-tabs-list`, `top-bar-end` and `wordmark`. Each document switch added about 0.00003 (`document-tab`). The brief was to remove the movement for real, not just from the score, with no transforms, re-mounts or `key` changes. The fix had to use stable reserved geometry and keep the current visual design, including the desk-delta centring of the page pill (`--start-space` / `--end-space`).

## Rulings

The four candidate items were:

1. Stop the tab strip from re-indenting to the reading desk.
2. Move the sidebar toggle so it no longer comes before the brand mark.
3. Put the inspector toggle first in the reader's end group, with a reserved slot on the desk.
4. Keep the active tab level with the others.

The owner ruled as follows:

- **(4) approved.** The active tab no longer drops or changes width.
- **(3) approved.** In the reader, the inspector toggle comes before the theme button. `.top-bar-end` reserves its slot, as long as nothing visible moves on the desk.
- **(1) and (2) declined.** They break established conventions.
- **Owner's exception, approved by LXshow (owner), 2026-12-17.** The desk ↔ reader entry after a click or Enter is an accepted deviation from the fix-up's "count every entry" rule, granted because (1) and (2) were declined. It covers about 0.0074 at 1440 (the tab strip re-indenting and the wordmark moving) and the 760 `.top-bar-end` entry (the compact reader's annotation tools). It stands **whatever the `hadRecentInput` value**: desk → reader can count toward CLS whenever the reader takes more than 500 ms to appear. The entries are recorded below and not hidden. See Deviations and Approvals.

## What changed

### Item (4), document switches (`d8e7383`)

- **Active-weight sizer.** `.document-tab-label` (`DocumentTabs.tsx`, `annotations.css`) always reserves the width of the 560 weight with a hidden `::after { content: attr(data-text) }` in the same grid cell. The heavier active label no longer pushes the tabs after it. The trigger's own `::before` and `::after` were already in use for the drag shadow and the in-window dot.
- **Connected tab strip (above 950px).**
  - Every tab sits on the same baseline. Inactive tabs keep their foot with `margin-bottom: calc(var(--space-1) + 1px)`; the active tab takes `height: 100%` with the same value as `padding-bottom`, so it grows only downward into the cap.
  - The list's padding moved to `0 var(--tab-foot-size)`, and the progress bar is placed to match.
  - Paper, Sepia and Dark have identical geometry: tab tops at y 52, the active tab 37px tall, labels at y 59, progress at y 80.
- **Gutter while the viewer loads.** `.viewer-wait` now reserves the reader's scrollbar gutter with the same 8px WebKit scrollbar as `.scroll-area`, so `--desk-gutter` is correct before the viewer mounts (`App.tsx`, `SplitWorkspace.tsx`, `app.css`). The gutter effect measures `.reader-scroll,.viewer-wait` with one query and observes that element. Before this fix, the first switch after a cold open moved the page pill 4px.

### Item (3), end group (`6a36fa3`)

- **Order.** The reader's end group is now inspector, theme, More. On the desk, an empty, unpainted `.top-bar-slot` (`var(--control-md)` wide) holds the inspector toggle's place.
- **Mobile.** The slot hides under `(pointer: coarse) and (max-width: 760px)`, the same condition that hides the toggle in the mobile reader (`.mobile-reader-redundant`).
- **Right edge.** Outside the compact touch UI, `.top-bar-end` uses `justify-self: end`. Its content width is the same on the desk and in the reader, so its box no longer moves when the centre pill appears.
- **Compact touch UI** (including 760 × 1000 with touch). The reader adds the user-customisable annotation tools (about 150–195px) to this group, so that width can't be reserved. The box keeps filling its track, as on `main`. Theme and More still don't move.
- **Visual check.** The desk top bar at 1440 was pixel-identical to `main` in a 2× capture taken before the reboot. That capture was lost; the post-reboot captures are of the branch only. In the reader, only the end group's order differs.
- **Tests.** `tests/tabStripStability.test.ts` locks the geometry, the label sizer, the gutter selector, the end-group order and the slot rules.

## Measurement method

- **Browser.** Headless Chromium 131 (playwright-core 1.49.1, @sparticuz/chromium 131.0.1), a fresh profile per run, against `npm run dev`. Three generated three-page PDFs were dropped on `.app-shell`.
- **Observer.** A `PerformanceObserver({ type: 'layout-shift', buffered: true })` records every entry with its value, `hadRecentInput` and sources.
- **Input kinds.**
  - "Mouse" and "Enter" are real CDP input.
  - "Synthetic" is `element.click()` from script, which Chromium does not count as input.
  - "Recent row" is a mouse click on a desk recent-documents row, which opens the document cold.
- **Why headless.** The desktop app's Browser pane throttles frames while hidden. One shift there landed 1,080 ms after the click and lost `hadRecentInput`. Every input-timing figure here therefore comes from headless runs.
- **Comparison.** The `main` column is the same script at `cda9cf3`.
- **Theme.** For the three-theme re-run, the script picks the theme through the real Reading theme menu, so the choice persists across the reload step.
- **Scripts.** `measure.mjs` (all transitions) and `timing.mjs` (click-to-shift delay under CDP CPU throttling) are committed beside these notes. They need playwright-core 1.49.1 and @sparticuz/chromium 131.0.1, installed outside the project.

## Final layout-shift table, Paper

Values are per entry. Each row produced exactly one entry unless more are listed.

### 1440 × 900, fine pointer

| Transition | Input | `main` | Branch | `hadRecentInput` | Branch sources |
| --- | --- | ---: | ---: | --- | --- |
| Document switch ×3 (Paper, Sepia, Dark) | synthetic | 3 × ~0.00003 | **0** | – | – |
| Document switch ×3 | mouse | 3 × ~0.00003 | **0** | – | – |
| First switch after a cold open | synthetic | 0.000113 (pill, page field, end group, tabs) | **0** | – | – |
| Empty desk → reader, file drop | none | 0.001243 + 0.000417 + 0.000014 (top bar, tabs, pill) | **0** in top bar and tabs | false | 0.0002 `.loading-status` (pre-existing) |
| Reload, reader restored | none | 0.001577 + 0.001243 + 0.023889 (top bar, tabs, desk content) | **0** in top bar and tabs | false | 0.023889 `.welcome-scroll`; in some runs also 0.001577 `.welcome-shell` (both pre-existing) |
| Reader → desk | mouse | 0.010456 | 0.007377 | true | `.wordmark`, `.document-tabs-list`, 2 × `.document-tab` |
| Desk → reader | mouse | 0.010456 | 0.007377 | true headless, **false** in the app's pane (below) | `.wordmark`, `.document-tabs-list` |
| Reader → desk | Enter | 0.010713 | 0.007634 | true | `.wordmark`, `.document-tabs-list`, 2 × `.document-tab` |
| Desk → reader | Enter | 0.010713 | 0.007634 | true headless; timing-dependent (below) | `.wordmark`, `.document-tabs-list` |
| Desk → reader, recent row (cold open) | mouse | 0.010456 | 0.007377 | true headless; timing-dependent (below) | `.wordmark`, `.document-tabs-list` |
| Reader ↔ desk | synthetic | 0.010456 | 0.007377 | false | same as mouse (script-driven, no user input) |

- **End group.** On the branch, desk and reader have identical x positions: the group starts at 1328, theme at 1362, More at 1396. On `main`, the theme button moved between 1362 and 1328.
- **Enter values.** These are slightly higher than mouse because the focus ring widens the wordmark's rect.

### 760 × 1000

| Transition | Pointer | `main` | Branch | `hadRecentInput` | Sources |
| --- | --- | ---: | ---: | --- | --- |
| Document switch ×3, all themes, synthetic and mouse | touch, fine | 0 | **0** | – | – |
| Reader ↔ desk, mouse, Enter or recent row | touch | 0.001874 | 0.001874 | true headless (desk → reader is timing-dependent) | `.top-bar-end` box only. The annotation tools appear; theme (x 666) and More (712) don't move. |
| Reader ↔ desk, mouse, Enter or recent row | fine | 0.001958 | 0.001958 | true headless (desk → reader is timing-dependent) | `.top-bar-end` box only; theme (690) and More (724) don't move. On `main`, theme jumped 34px (656 ↔ 690). |
| Reader ↔ desk | synthetic, touch / fine | 0.001874 / 0.001958 | same | false | `.top-bar-end` |
| Empty desk → reader, file drop | touch | 0.021536 + 0.04224 | same | false | `.top-bar-end` + `.loading-status`, then `.workspace` |
| Empty desk → reader, file drop | fine | 0.029583 + 0.02816 | same | false | `.top-bar-end` + `.loading-status`, then `.workspace` |
| Reload, reader restored | touch | 0.045504 + 0.001874 (+ ~0.0039 `.welcome-shell`) | same | false | `.welcome-scroll`, `.top-bar-end` |
| Reload, reader restored | fine | 0.030336 + 0.001958 (+ ~0.0038 `.welcome-shell`) | same | false | `.welcome-scroll`, `.top-bar-end` |

At 760, the `.top-bar-end` entries on file drop and reload are the compact reader adding the annotation tools to the end group. Item (3) can't reserve that width (see above), and nothing already on screen moves.

## Final layout-shift table, three themes (branch, re-run after the reboot)

Each cell gives value, `hadRecentInput` (T or F) and sources. The figures were identical in Paper, Sepia and Dark except where a cell lists them separately. "Recent row" is a mouse click.

| Transition | 1440 × 900 | 760 × 1000, touch | 760 × 1000, fine |
| --- | --- | --- | --- |
| Document switch ×3, synthetic | 0.00177 F `.illustrated-empty` (pre-existing outline-scan hint, first view of a document) | 0 | 0 |
| Document switch ×3, mouse | **0** | **0** | **0** |
| Desk → reader, mouse | 0.007377 T `.wordmark`, `.document-tabs-list` | 0.001874 T `.top-bar-end` | 0.001958 T `.top-bar-end` |
| Desk → reader, Enter | 0.007634 T (Dark 0.007644), the same sources | 0.001874 T `.top-bar-end` | 0.001958 T `.top-bar-end` |
| Desk → reader, recent row | 0.007377 T `.wordmark`, `.document-tabs-list` | 0.001874 T `.top-bar-end` | 0.001958 T `.top-bar-end` |
| Reader → desk, mouse / Enter | 0.007377 / 0.007634 T (Dark Enter 0.007644), `.wordmark`, `.document-tabs-list`, `.document-tab` | 0.001874 T | 0.001958 T |
| Reload, reader restored | 0.023889 F `.welcome-scroll`; Paper and Dark also 0.001577 F `.welcome-shell`. **0 in top bar and tabs** | 0.045504 F `.welcome-scroll` + 0.001874 F `.top-bar-end`; Paper also 0.004617 + 0.008656 F `.welcome-shell`, Sepia 0.003935 F | 0.030336 F `.welcome-scroll` + 0.001958 F `.top-bar-end`; Paper also 0.00383 F `.welcome-shell` |
| File drop on an empty desk | 0.0002–0.000203 F `.loading-status`. **0 in top bar and tabs** | 0.021536 F `.top-bar-end` + `.loading-status`, then 0.04224 F `.workspace` | 0.029583 F `.top-bar-end` + `.loading-status`, then 0.02816 F `.workspace` |

- **End group.** At 1440, its x positions are identical on the desk and in the reader in all three themes.
- **`.welcome-shell`.** The extra entry on reload varies between runs and themes. It has the same late-tab-bar cause as `.welcome-scroll`.

## Remaining entries under the owner's exception

Desk ↔ reader after a click or Enter records one entry per direction. LXshow (owner) approved these on 2026-12-17 as an accepted deviation, whatever their `hadRecentInput` value:

| Viewport | Direction | Input | Value | Sources | `hadRecentInput` |
| --- | --- | --- | ---: | --- | --- |
| 1440 × 900 | reader → desk | mouse | 0.007377 | `.wordmark`, `.document-tabs-list`, 2 × `.document-tab` | true (headless and app pane) |
| 1440 × 900 | desk → reader | mouse, recent row | 0.007377 | `.wordmark`, `.document-tabs-list` | true headless; **false** in the app's pane |
| 1440 × 900 | reader → desk | Enter | 0.007634 | the same as mouse | true |
| 1440 × 900 | desk → reader | Enter | 0.007634 | `.wordmark`, `.document-tabs-list` | true headless; timing-dependent |
| 760 × 1000, touch | both | mouse, Enter, recent row | 0.001874 | `.top-bar-end` | true headless; desk → reader timing-dependent |
| 760 × 1000, fine | both | mouse, Enter, recent row | 0.001958 | `.top-bar-end` | true headless; desk → reader timing-dependent |

The 1440 entries come from the declined items (1) and (2). The 760 entries are the compact reader's annotation tools.

### `hadRecentInput` on desk → reader

Chromium marks a shift as input-driven only if it happens within 500 ms of the input. Reader → desk paints at once, so its entry is reliably `true`. Desk → reader shifts only when the reader paints, which is after its lazy modules and the document load. The coordinator checked in the desktop app's built-in Chromium pane (Vite dev server, 1440 × 900, trusted mouse clicks on the wordmark, branch at `6a36fa3`):

- reader → desk: 0.007377, `hadRecentInput: true`;
- desk → reader: 0.007377, `hadRecentInput: **false**`, because the reader painted more than 500 ms after the click.

Headless runs on the same machine recorded `true`, so I timed the shift from the click's `pointerdown` at 1440, three clicks per direction:

| Headless CPU throttle | Reader → desk | Desk → reader | `hadRecentInput` |
| --- | --- | --- | --- |
| none | 50–54 ms | 94–108 ms | true |
| 6× | 172–227 ms | 327–330 ms | true |
| 12× | 328–463 ms | 579–631 ms | true |

- Under headless throttling, desk → reader stayed `true` even at about 600 ms. A frame-throttled page, like the app's pane, can still report `false`: an earlier run in a hidden pane landed 1,080 ms after the click.
- The exact cut-off wasn't pinned down here. The figures show that the outcome depends on how long the reader takes to paint, and on how the page's frames are scheduled.

Conclusion: **whenever the reader takes longer than 500 ms to appear, desk → reader counts toward CLS.** Slow devices, cold caches and the dev server all make that likely. So the `true` values in the tables are a best case, not a guarantee. The owner's exception covers this entry whatever its `hadRecentInput` value (approved by LXshow, 2026-12-17).

## Deviations

| Brief or fix-up said | I did | Why |
| --- | --- | --- |
| Zero layout-shift entries for desk → reader (brief); fix-up §4.2, count every entry | One entry per direction stays: about 0.0074 at 1440 (`.wordmark`, `.document-tabs-list`, plus 2 × `.document-tab` going to the desk) and 0.0019–0.0020 at 760 (`.top-bar-end`) | Approved by LXshow (owner), 2026-12-17, as an accepted deviation. The 1440 entry comes from items (1) and (2), which the owner declined. The 760 entry is the compact reader's user-customisable annotation tools, whose width can't be reserved. Desk → reader can count toward CLS whenever the reader takes more than 500 ms to appear; the exception applies whatever the `hadRecentInput` value. |
| Zero entries on reload restore and file drop | 0 in the top bar and tabs at 1440. At 760, the `.top-bar-end` entry remains (the annotation tools appear with the reader), as on `main` | The same compact-reader cause as above, covered by the same approval. The entries outside the top bar are pre-existing (below). |
| Keep the visual design | The reader's end group order changed to inspector, theme, More | Item (3), approved by the owner. Nothing on the desk changed. |

## Approvals

| What was asked | Who answered | Answer |
| --- | --- | --- |
| Item (4): keep the active tab level on document switches | Design lead, then LXshow (owner), 2026-12-17 | Approved; committed in `d8e7383` |
| Item (3): inspector toggle before theme in the reader, with a reserved slot on the desk as long as nothing visible moves there | LXshow (owner), 2026-12-17 | Approved; committed in `6a36fa3` |
| Items (1) and (2): stop the strip re-indenting; move the sidebar toggle after the brand mark | LXshow (owner), 2026-12-17 | Declined |
| Accept the remaining desk ↔ reader entries as an exception to "count every entry" | LXshow (owner), 2026-12-17 | Approved as an accepted deviation, whatever the `hadRecentInput` value, covering about 0.0074 at 1440 and the 760 `.top-bar-end` entry |

## Pre-existing entries outside the top bar and tabs (follow-ups)

These are unchanged by this work and match `main`. They are tracked as tasks LS1–LS4 in [`plans/backlog-layout-stability.md`](../../../../plans/backlog-layout-stability.md), with the exception's entries as optional LS5 and LS6:

- **Reload restore.** The tab bar arrives after the desk's first paint, so `.welcome-scroll` drops 36px: 0.023889 at 1440, 0.030–0.045 at 760. In some runs `.welcome-shell` also records an entry (0.001577 at 1440, about 0.004 at 760) from the same late tab bar.
- **Outline-scan hint.** On a document's first scan, `OutlineScanStatus` (`LeftSidebar.tsx`) shows a 47px hint that pushes `.illustrated-empty` (0.00177).
- **"Opening…" toast.** `.loading-status` widens leftward as its text changes (0.0002 at 1440).
- **First file drop at 760.** `.workspace` records an entry (0.04224 touch, 0.02816 fine).

## First-load JavaScript (R38)

First-load JS is **755,183 B** against the 755,200 B ratchet in `tests/phase6Pwa.test.ts`; `main` was 755,068 B, so this adds 115 B. The first version came in at 755,260 B, 60 over. I trimmed my own additions to fit and did not raise the ratchet:

- one gutter query instead of two;
- the `.viewer-wait` scrollbar is set in CSS instead of borrowing the `scroll-area` class;
- the empty slot has no attributes.

## Checks

- `npx tsc --noEmit` passes.
- `npm run build` passes.
- `npx vitest run` passed 2034/2034 on three full runs (runs 1, 2 and 4).
- Run 3 failed under memory pressure, with two dev servers and headless Chromium running. A `phase23FullText` timing assertion measured 164 ms against 160 ms, and a worker was SIGKILLed while running `phase23Catalogue`.
- The `phase6Pwa` R38 guard passes.

### Known flakes, tests unedited

- `phase19SettingsAndThemes › keeps dependent controls mounted and describes their disabled state` failed once under full-suite load and passed alone. FX2 and FX3 had already recorded it.
- The `phase19Labels` flake on the Ctrl + K path, recorded in FX1, did not occur in this session's runs.

Neither test was edited.
