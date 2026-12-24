# WP7a: the list motion, and Bookmarks

2026-12-23, on `phase30-continuity` after `b06bc66`. The owner asked for Bookmarks first; the Glossary is WP7b.

**Built:** `src/utils/listMotion.tsx` (`ListMotion`), used by the Bookmarks panel. Rows carry `data-row`.

## Seen in a real layout

`tools/list-check.cjs`, 28 bookmarks, 1,280 × 860, software drawing; Chromium (Electron 43) and Firefox 162. Except for the first line the motion is slowed six times, so a jump shows between two frames.

| Case | Chromium, largest step | Firefox | Rows end |
| --- | --- | --- | --- |
| Delete, full speed (32 px to go) | 11.2 px | 11.5 px | in place |
| Delete, Undo, two deletions 60 ms apart, Undo half-way, at the very end, a half-hidden first row (slowed) | 2.2–2.6 px | 2.2–2.7 px | in place |
| Undo of a row above the view | 0 | 0 | what's in view doesn't move |
| Deleting the last bookmark | no motion | no motion | empty state |
| Reduced motion | not run | one step of 32 px, no animation | the same places |

- About 20 rows are animated, the ones in view.
- 70 ms after a deletion, the next row is already under the pointer.
- The list at rest is unchanged from the previous build in light and dark. Pictures: 40 ms into a deletion, three themes and a narrow window.

## What changed against the plan

- `ListMotion` takes its own positions before the update, so it doesn't use `BeforeLayout`.
- Rows need an opaque background (`--sheet`), or two texts show at once while one passes over the other.
- Browser scroll anchoring is off in the panel. `ListMotion` keeps the place itself when the change is out of view. My first version did that only with motion on, so reduced motion shifted the list by a row; the Firefox run caught it, and a test now guards it.
- Emptying the list, and the first bookmark in an empty one, play nothing.

## Tests and size

- 8 new tests in `tests/phase30Lists.test.tsx`. Whole suite: 250 files, 3,576 passed, 2 skipped.
- Startup 766167 B before, 766170 B now (limit 766,208 B).

**Not checked:** a graphics card, touch, a real screen reader.
