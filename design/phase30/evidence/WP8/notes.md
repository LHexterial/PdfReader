# WP8: Notes, Vocabulary and a word's contexts

2026-12-23, on `phase30-continuity` after `b06bc66`, WP7a and WP7b.

**The bug:** a context was removed only once its chip had faded, so closing the section or the panel within that time kept it. It is
now removed at once and `ListMotion` shows the change. The bug is still on `main`.

**Rows:** page headings and notes; letters, words, contexts, the "Add selected sentence" button and the source line.
Filtering, sorting, scope, editing and switching document play nothing.

**What `ListMotion` learned**
- Rows inside rows: a context moves only by what its card doesn't already move it. A card that goes counts as one change.
- A card that lost a context is shorter at once. A strip at its lower edge follows the rows up, so they never stick out below it.
- A new order alone plays nothing.
- The browser's own scroll correction is off for two frames after a change, not for good.

**A new note** (delightful touches): its colour edge is drawn from the top over 360 ms. Off with *Delightful touches* or reduced motion.

## Seen in a real layout

`tools/study-check.cjs`, nine notes on five pages and five words with three contexts each, software drawing; Chromium (Electron 43)
and Firefox 162. Motion slowed six times except where it says full speed.

| Case | Chromium, largest step | Firefox | Result |
| --- | --- | --- | --- |
| Delete a note, full speed (151 px to go) | 52.6 px | 50.9 px | in place |
| Delete one of three on a page, undo | 10.5 px | 13.9 px | in place, same order |
| Delete a page's only note, undo (177 px) | 12.3 px | 12.6 px | the heading goes and returns with it |
| Two, one after another (328 px) | 12.9 px | 12.9 px | in place |
| Delete a word, undo (115 px) | 8.0 px | 8.2 px | in place |
| Delete a word with its contexts open (223 px) | 15.4 px | 15.6 px | in place |
| Remove a context of the top word | 15.5 px | 15.7 px | in place |
| Remove a context lower down (453 px) | 31.3 px | 32.4 px | the word goes to the top, over the others |
| Delete a letter's only word, undo (131 px) | 9.1 px | 18.0 px | the letter goes and returns with it |
| Remove a context, close the section at once | stays removed | stays removed | |
| Filter notes, sort words | no animation | no animation | |
| Reduced motion | not run | no animation | the same results |

- Removing a context counts as an update, so in "Recently updated" the word goes to the top. It always did; now it's seen to.
- 400 notes: no task over 50 ms in three runs of delete and undo, before and after this package. One earlier run showed 51 ms.
- Bookmarks and the Glossary checked again in both browsers: unchanged.
- The pictures were taken before the new note's edge was placed without an offset. They don't show that edge; its place was read from
  the computed styles instead.

## Tests and size

- Three new tests in `phase30Lists.test.tsx`. The context test in `phase22VocabList.test.tsx` now expects removal at once and fails on
  the old code. Whole suite: 250 files, 3,580 passed, 2 skipped.
- Startup 766,208 B, exactly the limit: +38 B over WP7b (not traced). WP9 has to raise it by a 256 B step.

**Not checked:** a graphics card in a window, touch, a real screen reader, a narrow window.
