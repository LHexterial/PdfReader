# WP7b: the Glossary, and its lost removals

2026-12-23, on `phase30-continuity` after `b06bc66` and WP7a.

**The bug:** the panel removed a term only once its row had faded, so leaving within that time kept the term. It now removes the
term at once and `ListMotion` shows the change. The old waiting code and its styles are gone. The bug is still on `main`.

**Rows:** terms and their letters both carry `data-row`, so a letter goes and returns with its last term.
Filtering, editing and switching document play nothing. Adding a term does play.

## Seen in a real layout

`tools/glossary-check.cjs`, 12 terms under 11 letters, 1,280 × 860, software drawing; Chromium (Electron 43) and Firefox 162. Motion
slowed six times except for the first line.

| Case | Chromium, largest step | Firefox | Result |
| --- | --- | --- | --- |
| Remove, full speed (59 px to go) | 20.4 px | 19.9 px | in place |
| Remove one of two, undo | 4.1 px | 4.2 px | in place, same order |
| Remove a letter's only term, undo (87 px) | 6.0 px | 6.2 px | the letter goes and returns with it |
| Two, one after another (146 px) | 8.6 px | 8.7 px | in place |
| Undo above the view | 0.2 px | 0 | what's in view doesn't move |
| Rename to another letter, filter | no animation | no animation | |
| Remove, then change tab or close the panel at once | stays removed | stays removed | |
| Reduced motion | not run | no animation | the same results |

- The Remove menu now closes at once instead of fading, because its row is already gone.
- `glossary-dark.png` shows a bright 1 px line under the "C". Redrawing the same moment is clean, and it never appears with
  hardware drawing on, so I take it for a leftover of software drawing in that one frozen frame.
- Bookmarks checked again in Chromium: unchanged.

## Tests and size

- One new test in `phase22Glossary.test.tsx`. It fails on the old panel. Whole suite: 250 files, 3,577 passed, 2 skipped.
- Startup 766170 B (limit 766,208 B).

**Not checked:** a graphics card in a window, touch, a real screen reader.

**Corrected in WP13 (2026-12-24):** the thin line was real, not the screenshot's. It showed in the first removal after a change of theme. See `../WP13/notes.md`.
