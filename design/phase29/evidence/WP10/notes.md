# WP10 · Release and cross-check (v0.17.0)

2026-12-23. Built from `phase29-desk` at ee23467 (WP0 to WP9, the Library return and the review fixes merged), on its own branch
`phase29/wp10-verify` so that the owner approves the merge.

## What the checks found

Every one is fixed on this branch.

| # | Found | Lane | Commit |
| --- | --- | --- | --- |
| 1 | Each rebuild of the connections copied every record to the worker at once: a pause of 57 to 74 ms with 2,000 papers, or with 500 on a processor slowed to a quarter. v0.16 had none. The records now go 50 at a time. | WP3 | db7cf72 |
| 2 | WebKit, Safari's engine, printed the titles of wide books across the spine, and let long ones run over the label. | WP7 | 45eeff1 |
| 3 | In Dark the calendar's chosen day was hardly visible: the sheet is almost the float's colour and the shadow is lost. It has a `--strong-line` edge now. (Known since WP8.) | WP8 | bfabc52 |
| 4 | With forced colours the calendar had no edge, unlike the other floats. | WP8 | bfabc52 |
| 5 | A layout of one window was announced as "1 panes". It is announced by its paper now. | WP6 | bfabc52 |
| 6 | The page link in a connection row was a small thing to press: 16 px of text, now with 8 px around it (32 px high). | WP5 | bfabc52 |

## Background indexing in a large Library

Production builds, v0.16 against this one, 500 papers of 30 pages with 40 references each. A *long task* holds the page for more than 50 ms.

| Case | v0.16 | v0.17, while it reads references |
| --- | --- | --- |
| Reading with the wheel for 16 s | no long task, longest frame 16.8 ms | the same |
| Desk left alone | no long task | no long task, about 3 papers a second |
| Opening a paper, seven each | 126–207 ms | 128–228 ms |
| The same at a quarter of the speed | 310–552 ms | 279–613 ms |
| Six files of 34 MB read again behind a scrolling Library | – | no long task, longest frame 16.8 ms |
| Library of 2,000 papers, after #1 | – | no long task |
| Library of 500, and reading, at a quarter of the speed, after #1 | – | no long task |

While a document is open the indexer starts only after 30 s without input, on the desk and in the Library after 2 s, and never while a pane
scrolls. After the update every stored paper is read once more in the background. At this rate 500 papers take about three minutes of
idle time, and it goes on where it stopped.

**Left:** on a processor at a quarter of the speed the *Shelf* with 500 books has one or two pauses of 111 to 148 ms when connections arrive.
It has one of 115 ms with no indexing at all. At full speed there is none.

## Browsers

Chromium is Electron 43. Firefox is 162.0.1. WebKit is WebKitGTK 2.54.5: Safari's engine, but **not Safari**. Touch means an emulated coarse
pointer at 390 × 844, **not a real device**.

| Check | Firefox | WebKit | Touch (both) |
| --- | --- | --- | --- |
| Shelf: vertical titles, tooltip, lift, keys, selection, click opens | pass | pass after #2 | List instead, as intended |
| Return to the Library: view, scroll position, selection | pass | pass | – |
| Transitions: open, back, second book after 50 ms, Escape during the morph | pass, 433 to 490 ms from its start to its end | pass, 449 to 486 ms, in an accelerated window | – |
| Calendar: arrow keys, day detail, Escape | pass | pass | sheet, 40 px days |
| Layouts: Ctrl + Alt + S, save, open, reload | pass, places exact | pass, within 1 px | buttons 44 px |
| Reference preview with *On your desk*, *Open beside* | pass | pass | row and buttons 44 px |
| Marks in the bibliography | 32 × 32 | 32 × 32 | not shown at this width, as known |
| Connections: tabs, open a paper, *Show connections* | pass | pass | pass |

After every transition no name was left on any element, and there was no page error in any run.

### Dragging, with a real pointer

In a nested desktop with a virtual pointer and visible windows.

| Drag | Chromium | Firefox |
| --- | --- | --- |
| A book onto a collection tab | added | added |
| A file from another window onto its missing book | attached, then opened | attached, then opened |
| The second layout above the first | moved, stored | moved, stored |

## Accessibility

Read from Chromium's accessibility tree, **not with a screen reader**: none is installed here.

- **Shelf:** a grid *Bookshelf*, a row per shelf with its label, a cell per book with title, year, progress, connections, collections and
  highlights. One tab stop.
- **Calendar:** a dialog and a grid with the weekday columns. Each day says its date and what was read. The month is announced when it changes.
- **Layout dialog:** modal, the field has the focus and a name, hints are announced.
- **Connections:** tabs *Cited by (1)* and *Cites (3)*, a list, each row a button with the paper's title, author and year.
- **Preview and marks:** region *On your desk*; each mark says which paper it means.
- No control without a name. `contrast.py` 48 of 48.
- `hit-audit.js` lists the page field (30 × 28) and the preview's two header buttons (28 px high), all older; a checkbox whose whole label can be pressed;
  and the page link of #6, whose extra area is an `::after` the tool doesn't read.

## Walk

The Library, calendar, connections, reference preview and layout dialog, at 1280 in Paper (en), Sepia (zh) and Dark (zh); in high contrast
in Dark and Sepia; in forced colours in Paper (en) and Sepia (zh); at 1024 in Dark; at 760 in Paper (zh). Nothing overflowed sideways, no
text key showed, no error. Layout shift 0, except 0.0026 once at 760 px in the top bar.

The production build was driven through its own interface only: five files picked, Library, Shelf, calendar, open, connections, save a
layout, reload. No error and **no request outside the app**. The twelve fixture papers give exactly the 16 expected links.

**Upgrade.** One browser profile, first with the v0.16 build and then with this one at the same address: the database goes from version 5
to 6, the three documents and their files are there, the last one is open, and the new card shows. `phase29Storage` checks the same with all
nine stores filled.

## Plan §8

| Criterion | Result | Evidence |
| --- | --- | --- |
| 1 Connections | met | 16 of 16, no wrong one; 500 × 60 within 60 ms; WP3, match-precision |
| 2 Peek row | met | WP4; both engines here |
| 3 Bibliography marks | met | WP4 |
| 4 Relationships | met | WP5 |
| 5 Layouts | met | WP6; reload and drags here |
| 6 Shelf | met, **two timings just over** | WP7, checkpoint A; #2 |
| 7 Consistency and contrast | met | `contrast-and-forced-colours.png`; #3, #4 |
| 8 Calendar | met | WP8; #3 |
| 9 Transitions | met | WP9; both engines here |
| 10 Budgets | **three over, accepted** | Sizes |

## Sizes

First-load JS **765,677 B** (764,504 B at the phase's start, +1,173 B; the brief reserved 512 B), limit locked at 765,696 B. Entry CSS 130,576 B,
unchanged. No Phase 29 file is in the service worker's startup list.

| Lazy code, gzip | Size | Limit |
| --- | ---: | ---: |
| **Shelf**, JS and CSS | **6.37 kB** | **6 kB** |
| **Layouts**: dialog, float, diagram, serializer | **7.21 kB** | **6 kB** |
| Calendar, JS with its month model | 3.63 kB | 4 kB |
| Connections, JS | 3.35 kB | 4 kB |
| Links client | 0.77 kB | 3 kB |
| Links worker | 3.15 kB | 10 kB |

The shelf grew from 6.04 kB with the Dark depth and connection counts asked for after checkpoint A, and with #2.

## Tests

Three full runs on the final code, one after another: **245 files, 3,514 passed**, 2 opt-in timing tests skipped. `npm run test:perf`, where those two
run: 12 files, 189 tests, all passed. Type check and build are clean. `export-art.mjs --check` finds every drawing.

`phase29Release` is new. `test:perf` gained `phase29LinksStage`, `phase29Match` and `phase29Month`. Older tests edited: the version in two files, the
card's title in `phase16Welcome`, the release rows left out of `phase28Copy` and `phase28Release`, and the list of window shortcuts in
`bufferScrollAndWindows`, which has one more row.

## Deviations

- Work on a branch of its own, not on `phase29-desk`.
- Source fixes outside the order's file list, from the table at the top.
- The card's Chinese text has a semicolon where `strings.md` had a full stop, which `phase18Ornaments` forbids. Both are changed.
- `LinksRequest` in the frozen contract has a third kind, `records`, for #1.

## Not checked

- Safari itself, a real phone or tablet, a real screen reader.
- Drops in WebKit.
- A slow computer. A processor slowed to a quarter stood in for it.
- A layout's way through sync and backup between two browsers. `phase29Storage` covers both in tests.

## Left as they are

- WebKitGTK crashes on any view transition when it runs without acceleration. v0.16 crashes there too. It is that engine's own assertion and
  not seen in an accelerated window.
- In WebKit wide books keep one line, and vertical Chinese titles sit a little tighter.
- A pane whose file isn't on this device is gone after a reload.
- A v0.16 device that syncs drops `shelf` and `deskLayouts` from the shared copy. The next v0.17 device puts them back. The device that removed a layout must sync again
  before another offline device returns, or the layout can come back.
- Sessions the old limit of 200 dropped can't be recovered.
- Each return to the desk checks the 500 records one by one. It costs no frame.

## Evidence index

| File | Shows |
| --- | --- |
| `whats-new--{paper,dark}--en.png`, `whats-new--paper--zh.png` | The release card |
| `shortcuts--paper--en.png` | The new rows |
| `calendar-dark-before-after.png` | #3 |
| `walk--three-themes.png`, `walk--1024-760.png` | The walk |
| `contrast-and-forced-colours.png` | High contrast in Dark and Sepia, forced colours in between |
| `shelf--firefox-webkit.png`, `connections--firefox-webkit.png` | Both engines |
| `touch-390--firefox-webkit.png` | Calendar and layouts at 390 px |
| `drags--chromium-firefox.png` | Real drags, just before the drop |
