# WP8 · Reading calendar

2026-12-22. Built on `phase29/review-fixes`, which is `phase29-desk` at a440ced plus the WP2 review fixes. *Reading log* in
the Library header opens one month of this device's reading. A document's own log links to it with *All reading*.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| R2: the generated `--calendar-ink` hex block goes in `calendar.css` | `color-mix` of `--ink` over `--raised` at the kit's alphas | Three older guards allow colour literals only in `tokens.css`. The computed colours equal the kit's. The kit's high-contrast rule also loses to its own sepia and dark rules; this one does not. WP7's stocks will meet the same guards |
| Kit: today's ring is a `box-shadow`, the dot is moved by a margin | An outline and a translate | Guards on shadows and on off-grid spacing. The outline also shows in forced colours |
| Kit: the grid is as tall as its weeks | Always six weeks tall | Otherwise the month line and the day detail jump between months |
| A sheet below 640 px | Below 760 px | `LibraryFloat` already switches there |
| `LibraryView.tsx`, `useLibrary.ts` and `App.tsx` are other orders' files | Small edits: the calendar's props, `loaded`, an `open-desk` event | WP1's stub had no way to open a document, start on a day or wait for the sessions. The command had no way out of the reader. WP5 and WP7 can use the same event |
| `month.ts` never re-splits a session (R18) | Sessions with no `byDay` are split | Only those stored before day shares existed, in the way the reading goal does |

`LibraryFloat` takes a `className` for dialogs, and focuses `[data-autofocus]` if there is one. `month` counts from 0.

## Acceptance

| Check | Result |
| --- | --- |
| Week start | Sunday in en, Monday in zh-CN |
| Dots | 4, 8, 12 and 16 px, changing at 15, 45 and 90 minutes |
| Month model | Within 5 ms over 5,000 sessions (median of 15, `LEXIPDF_PERF=1`) |
| Layout shift | None over eight key moves and four selections. The float and the day detail stayed where they were |
| Long tasks | None in the same run |
| Keyboard | Arrows, Page Up and Down, Home, End, Enter and Escape, with one tab stop |
| Opening a document | From its row, in the app with a real PDF. A document no longer in the Library is listed but disabled |
| Command | From the reader, twice in a row: the Library opens with the focus on today |
| Reduced motion | No animation on the grid |
| Streaks, consecutive days, year view | None |

Month buttons are 28 px (`--control-sm`) with the app's `hit` area around them. `contrast.py` passes 48 of 48.
`export-art.mjs --check` lists only WP5's and WP6's drawings as missing.

Screens were taken in Electron 43 from the development build at 1× with a new profile. `calendar-slide` is a frame of
the month change slowed to 5%. Not checked: Firefox, Safari, a touch screen, a screen reader.

## Sizes

| Build | WP2 | WP8 |
| --- | ---: | ---: |
| First-load JS, bytes (guard 765,184) | 760,763 | 761,123 |
| Entry CSS, kB | 130.58 | 130.57 |
| Library JS, gzip kB | 16.69 (WP1) | 17.48 |

The calendar is 2.52 kB gzip of JS, 1.15 kB for the month model (its own chunk, shared with the command) and 1.28 kB of
CSS. That is 3.67 kB of JS, within the 4 kB budget, or **4.95 kB with the CSS, over it**. The brief counts the CSS for the
shelf but does not say for the calendar.

## Test runs

Full suite, no flags except four parallel shards of four workers. Three runs in a row, 231 files, 3,336 passed, the opt-in
timing case skipped.

## Open questions

- **The app keeps only the newest 200 reading sessions** (`MAX_STORED_SESSIONS`). Older days then read *No reading
  recorded*, which is not true of them. The brief budgets for 5,000. Raising the limit belongs to session storage, so it is
  not changed here.
- In Dark the selected day is hard to see: `--sheet` is only slightly darker than the float. It follows the plan as written.
