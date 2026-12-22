# WP13 · Release and cross-check (v0.16.0)

Built from `phase28-craft` at 5e52979 (WP0 to WP12 merged), on its own branch `phase28/wp13-verify` so that the owner approves the merge.

## What the checks found

Every one is fixed on this branch.

| # | Found | Owner | Commit |
| --- | --- | --- | --- |
| 1 | The first triple click on a page selected the browser's line, not the sentence: the page's text was fetched only then. The second click fetches it now. (The order allowed this: "the next one works".) | WP3 | 7c8644f |
| 2 | In Firefox the margin map could not be dragged or clicked. Its scrollbar floats over the page and covered the rail on hover, so a press scrolled the document instead. Clicking marks there was already broken before Phase 28. The rail stands 12 px in where scrollbars aren't styled. | WP6 | 3730e06 |
| 3 | Small page pictures had broken letters in Firefox and WebKit, which shrink a large bitmap in one coarse step. It is halved in steps now. Peek cards gain too. | WP6 | c5917ba |
| 4 | In Firefox the dragged quote hung about 100 px from the pointer. Firefox counts the shadow as part of the picture (shown on a bare page without the app). The card has the smallest shadow and a hairline; about 18 px remain. | WP7 | e90d97e |
| 5 | A Notes row that appeared under a resting pointer could be dragged before its source was read, and arrived without author and page. Pressing fetches it too. | WP7 | e90d97e |
| 6 | Three controls were under 32 px: the colour filter on the second pass chip, *Second pass* in Notes, and the slip's lift button. | WP9, WP5 | c220a22 |
| 7 | 18 of the phase's 68 new source files were missing from the guard list, because they landed under names the brief didn't foresee. The list now comes from git and a missing file fails. All pass. | WP0 | 2eec0ef |

## Browsers

Chromium is Electron 43. Firefox is 162.0.1. WebKit is WebKitGTK 2.54.5, driven directly in an off-screen view: it is Safari's engine, but **not Safari**. Touch means an emulated coarse pointer without hover at 390 × 844, **not a real device**.

| Check | Firefox | WebKit | Touch (both) |
| --- | --- | --- | --- |
| WP2 tooltip: label, keycaps, placement | pass | pass | none shown, as intended |
| WP3 two, three, four clicks; grow and shrink | pass | pass | left to the system |
| WP4 `fig 3`, `iii`, `3.2`, no match, Esc | pass | pass | — |
| WP5 drop, next, return, reload | pass | pass | slip target 32 × 48 |
| WP6 drag, card, landing, Back | pass after #2, #3 | pass after #3 | — |
| WP7 drags | see below | the selection drag starts with the right data; drops not tested | — |
| WP8 colour menu, editor, refused duplicate, Chinese name | pass | pass (Chinese name not stored in this run, see Not checked) | editor 366 px wide, fields 44 px |
| WP8 Markdown by meaning; exported PDF reopens with its highlights | pass | pass | — |
| WP10 undo during a delete, two quick recolours | continuous, no ghosts left | continuous, few frames (software rendering) | no comment preview |
| WP11 record, reload, clear and reload at once, jump to another document | pass | pass | actions visible, 44 px; Jump closes the sheet |
| WP12 *Good*, *Again*, undo at once and later | pass | pass | — |
| WP9 walk, soft edges, filter, delete, rotated page, starts from Notes, palette and Reading aids | pass | pass | tap on a mark leaves; buttons 44 px |

### Dragging a quote, with real drops

Run in a nested desktop with its own virtual pointer, in visible windows.

| From | Chromium | Firefox |
| --- | --- | --- |
| Selection | plain and rich | plain and rich |
| Notes row, by its grip | plain and rich | plain and rich |
| Notes row, by the quote (a button) | plain and rich | plain and rich: Firefox does start this drag |
| Notes row, by its empty space | plain | plain |
| Margin note, by its grip | plain and rich | plain and rich |

The plain field receives the quote with author, year and page. The rich field receives a block quote, the source and, for a note, its comment. No card is left in the page. `drag-native--*.png` shows the browser's own picture. Chromium keeps the rule and rounded corners and cuts the shadow off. Firefox fades the card.

## Plan §8

| Criterion | Result | Evidence |
| --- | --- | --- |
| 1 Tooltips | met | ratchet 0; WP2 |
| 2 Selection | met | 60 labelled sentences; #1 |
| 3 Scrub | met | 60 fps trace in WP6; #2, #3 |
| 4 Second pass | met | WP9; both engines here |
| 5 Colour meanings | met | WP8; both engines here |
| 6 Lookup history | met | WP11; both engines here |
| 7 Placeholders | met | WP5; no layout shift |
| 8 Page input | met | WP4 |
| 9 Drag out | met | the table above |
| 10 Motion | met | WP10, WP12. Reduced motion: nothing animates. *Small touches* off: no ghosts |
| 11 Budgets | **one over** | Sizes |
| 12 Themes | met | `contrast.py` 0; captures in high contrast and forced colours |

Walked at 1440 in Paper (en), Sepia (zh) and Dark (zh), at 1024 in Sepia (en), and at 760 in Dark (en) and Paper (zh): slip, page finder, sentence, second pass. No page canvas was drawn and nothing overflowed sideways.

**Layout shift.** 0 at 1024. At 1440, 0.0045 from the translation arriving in the inspector, known since WP3 and older than this phase. At 760, 0.013 once ever, when the first-run tip gives its toast to the slip's message.

**Hit targets.** `hit-audit.js` lists the 30 × 28 page field and 28 px controls in Notes and the toast, all older. It also lists the slip's number, whose extra area is an `::after` the tool doesn't read (32 × 48).

## Sizes

First-load JS **764,504 B** (756,626 B at the phase's start, +7,878 B), guard locked at 764,672 B. Entry CSS 130,576 B (131,371 B at the start). No Phase 28 chunk is in the service worker's startup list. Spacing audit 40, its limit.

| Lazy code, gzip | Size | Limit |
| --- | ---: | ---: |
| Tooltip view | 2.2 kB | 3 kB |
| Page finder with location | 5.1 kB | 6 kB |
| Scrub card and previews | 4.0 kB | 5 kB |
| **Second pass** | **6.7 kB** | **4 kB** |
| Lookup list | 3.7 kB, plus 2.4 kB of storage code | 5 kB |
| Meanings editor | 2.3 kB | 3 kB |

Second pass was over at WP9 (6.2 kB there by a narrower count). Most of it is reading order, filters and deletions. It costs nothing at startup.

## Tests

Three full runs on the final code, 20 s apart: **221 files, 3,141 tests, all passed** (16.6, 17.3 and 17.7 s). `npm run test:perf`: 9 files, 134 tests, all passed. Type-check and build are clean.

An earlier run failed one test, `phase24Assets`, which still expected Phase 24's release card. It now skips those two rows, and `phase28Copy` checks the current card.

`phase28Budgets` is new and holds the pass plan and the page finder to brief §4.4. It joins `test:perf` with `phase28SelectionUnits`. `phase28Release` checks the version, the card and the listed keys. Older tests edited: the version in three files, the card's title in `phase16Welcome`, the pinned draw call in `phase13Peek`, the version test moved out of `phase24Release`, and the release rows in `phase24Assets`.

`contrast.py` and `export-art.mjs --check` exit 0.

## Deviations

- Work on a branch of its own, not on `phase28-craft`.
- `test:perf` needed a new test file: apart from selection, no Phase 28 limit had one.
- Source fixes outside the order's file list, from the table at the top.
- The drag card's shadow is `--elev-1`, not the board's `--elev-4` (#4).

## Not checked

- Safari itself, and a real phone or tablet.
- An input method composing text in Firefox. A Chinese name was inserted there without one. The WebKit run stopped at that step because of the harness, before Chinese text was entered.
- Drops in WebKit.
- Browsers without `@starting-style`. All three have it.

## Left as they are

- No way to step through a second pass or skim on touch without a keyboard.
- In production the first second pass takes about 0.3 s to appear, later ones 25 ms. Pressing Space inside that gap presses the button again.
- Five strings have no user: `scrub.loading`, `select.unitWord`, `meanings.hintLine`, `placeholder.previous`, `placeholder.name`. The strings table is the source of truth, so removing them is the owner's call.
- *Passages this session* also lists typed words (WP11).
- WP2's six added reasons for disabled controls still await a copy review.

## Evidence index

| File | Shows |
| --- | --- |
| `whats-new--{paper,dark}--en.png`, `whats-new--paper--zh.png` | The release card |
| `shortcuts--paper--en.png` | The new rows |
| `drag-native--{chromium,firefox}--{paper,dark}.png` | The browser's drag picture |
| `pass--{firefox,webkit}--paper.png` | Second pass; WebKit in its touch layout |
| `scrub--firefox--paper.png` | The map in Firefox, clear of the scrollbar |
| `meanings-phone--firefox-webkit.png` | The editor at 390 px |
| `contrast-and-forced-colours.png` | High contrast, then forced colours |
| `walk--1024-760.png` | Sepia at 1024, Dark and Chinese at 760 |
