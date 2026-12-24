# WP13: the check of Wave B

2026-12-24, on `phase30-continuity` after `b06bc66` and WP7a–WP12. Uncommitted.

## Found and fixed

| What | Why | Now |
| --- | --- | --- |
| **Thin lines between Glossary rows** while the first removal after a change of theme plays, with hardware drawing too | Rows there sit at fractions of a pixel. Chromium fills the edge of a square, opaque moving layer with the colours of the last theme | Rows that cover others have a small corner, so the layer isn't taken for opaque. `tools/edge-check.cjs` looks for the lines in every drawn frame: 6 before, 0 now |
| **High contrast: the selected tab had no colour of its own** | WP9's moving line covered the tab's edge | The line is hidden there and each tab draws its edge, as on `main` |
| **High contrast: a lit note card looked like the others** | Shadows and washes don't exist there | An outline in the highlight colour |
| **A lit note stayed lit when deleted from the keyboard,** and lit again after Undo | The browser doesn't say that focus or pointer left something that is gone | A deleted note goes dark (`useDeletedNoteDark`) |
| **A lit note stayed lit when a second pass began** under a resting pointer | Nothing moved, so nothing was tested again | Starting a pass puts it out |

WP7b put the line down to the screenshot, because a second look at the same moment had none. That was wrong: redrawing is what removes it.

## Acceptance (plan §5)

| # | Result |
| --- | --- |
| 1 Deletions stay | Yes: Glossary and contexts, with the tab changed or the panel closed at once, in both browsers |
| 2–3 No jumps; quick changes go on from there | Yes, both browsers. Largest step at slowed speed fits the distance travelled. Firefox drops frames while a new tab or document loads (up to 88 ms) |
| 4 Filter, sort, import, another document | No motion |
| 5 400 notes | 406 notes, six deletions and six Undos: no task over 50 ms, 6 rows moved |
| 6 Document details | One direction per press, the first time too |
| 7 Merged marks on the map | Each note's own height (test) |
| 8 Pointing never scrolls | Yes, with two panes too |
| 9 Reduced motion | Nothing animated in any check |
| 10 Browsers and themes | Chromium (Electron 43), Firefox 162; Paper, Sepia, Dark, part-way through each motion |
| 11 Startup | 765,980 B: 187 B under Wave A's 766,167 B; limit 766,208 B |

## Seen for the first time

`tools/access-check.cjs`, Chromium: **high contrast** (above), **real touches** (dragging the list and tapping a passage light nothing),
**two panes** (both light; only the pane that doesn't show the passage gets a tick). **900 px** in Firefox: Notes and Vocabulary; **800 px** in
Chromium: Bookmarks, Glossary, the outline's branches and tabs. There a panel covers the page, so a passage can't be pointed at while Notes is open.

## Decided

- **`useFlipItems` and `ListMotion` stay apart.** The first also serves the command palette and the Library, moves sideways, and handles arrivals
  and dragging. The second handles rows in rows and scrolling lists. They share about twenty lines; joining them would cost more than that.
- **The startup limit is locked at release.** v0.18.0 (2026-12-24, without M7, which is on hold) measured 765,980 B again. The limit stays at
  766,208 B, the next 256 B step. The two language files don't count towards it, so the What's New text can't change it.

## Tests

254 files, 3,613 passed, 2 skipped. An earlier run had failures: `/tmp` was full of 5.6 GB of Firefox profiles that `firefox-check.mjs` never
removed, and three groups ran at once. The tool now removes its profile, and everything that ran then was run again.

**Not checked:** a graphics card in a window by eye, a screen reader, a touch device by hand.
