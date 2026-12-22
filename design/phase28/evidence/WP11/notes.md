# WP11 · Lookup history

Built from phase28-craft at 96774b4 (WP0 to WP8 and WP10). Terms looked up on a page are kept on this device and listed under Translate › Lookup by day, with Save, Jump and Remove.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Record in `onResult` | Once per selection, from its first result, 600 ms after it arrived. Another selection in that time cancels it | `onResult` fires for each tier and each retry, so counts would grow by themselves. A triple-click passes through a double-click, whose word nobody looked up. |
| *Keep lookup history* as a preference | `localStorage`, key `lexipdf-keep-lookups`, on this device only. Not in backups | Preferences sync. Another device could switch recording back on here. |
| One write per 2 s at most | Recording keeps to that. Remove and Clear write at once | A clear followed by closing or reloading the tab within 2 s was lost, and the history came back. |
| A missing gloss keeps the row's height | The line is left out; the row is at least 52 px | An empty line left a hole. The bundled lexicon is loaded before the list first shows, so no row changes height. |
| Session list renamed *Passages this session* | It also holds typed words, and every lookup while *Keep* is off | Typed lookups have no page, so R19 leaves them out of the history. The heading is slightly narrow for that. |
| `lookups.times` in the popover's footer row | On its own line under the buttons | Save and I know this fill the row at the popover's width. |
| Board: Save as a filled clay button | The raised style | The work order and brief ask for the raised default style, once, quietly. |
| Palette row works without a document | On the desk it opens Settings › Vocabulary, which has *Keep* and *Clear* | The inspector exists only in the reader. |
| Terms: at most 64 characters, 4 words, 8 Han characters | Also at least one letter | "3.14" and "±" are not terms. |
| `lookups.emptyTitle` | `lookups.empty` | The first does not exist. |

## Fixed on the way

- WP1's storage: this tab's next write brought back what another tab had cleared or removed. The write now recognises those records. The list also reads storage again when its tab becomes visible, not on a timer.
- WP1's storage: if IndexedDB cannot be read, the history lasts for the session.
- Three older touch rules used `--control-touch`, which is not defined: the popover's Save and I know this, the reading level controls, the fading-words link. They now use `--hit-min` (44 px on touch).

Existing tests edited: `phase19Panels` and `uxPolishBatch2` look for the session list's new name, and `phase19Panels` for the new resting drawing. `phase28Commands` no longer expects these two commands and their stylesheet to be stubs.

## Privacy

- Recorded: the term, its sentence (240 characters at most), the document's name and id, page, place, source, count and times.
- Not recorded: typed lookups, passages, numbers and symbols, anything while *Keep* is off.
- Never synced; in a backup only with *Include reading statistics* ticked (WP1's tests).
- Glosses come from the bundled lexicon, so showing the list sends nothing. Clicking a term looks it up again, as typing it would, with the reader's own online settings.
- Turning *Keep* off does not delete what is there. *Clear* does, with Undo.
- Removing a document from the Library keeps its lookups, marked *not in your Library*, as planned.

## Duplicates

One record per term. Case, surrounding marks, width variants and line breaks do not make a new one. A repeat raises the count and takes the newest place and sentence.

## Approvals

None needed. First-load JS is under the guard with 25 B left, so WP12 will need a raise.

## Open questions

- Is *Passages this session* the right name, now that typed words are in that list too?

## Contracts

- `lookupHistory` gains `refresh` and `peek`. New in the same file: `lookupTerm`, `lookupKeeping`, `recordSelection`, `isRecorded`.
- `LookupTimesLine` takes the selection as an optional prop.
- New window event `lexipdf:open-lookups`.

## Sizes

First-load JS 762,102 → 762,855 B (guard 762,880). Entry CSS 130,582 → 130,576 B. `LookupHistory` 6.7 kB and 2.2 kB of CSS before compression (limit 5 kB gzip), storage module 5.1 kB, both lazy. Spacing audit 40, its limit. 500 records of test data take 160 kB as text.

## Performance

Development build, offscreen at 60 Hz, 500 records.

| Step | Worst frame |
| --- | ---: |
| Idle, list open | 17.0 ms |
| Open the Translate tab | 29.8 ms (118.8 ms before the rows past the first 40 were deferred) |
| Record one | 17.0 ms |
| Scroll the list | 38.7 ms, one frame over 20 ms |

One run each; the production build was not measured. There are no timers or background work: one 600 ms delay per selection, and the 2 s write limit. Three recorded lookups and one passed-over word cost 3 writes.

## Checked in the running app (Chromium)

Double-clicking a word twice and another once gives counts 2 and 1. A triple-click records nothing. Both survive a reload. The line comes on the third lookup and not on the fourth. Jump goes to the page, and finds the word when a record has no place. It also switches to a document open in another tab, and reopens one whose tab was closed. Save turns to *Saved*. A clear followed at once by a reload stays cleared. The palette row focuses the list's heading, with the inspector open or closed, and the search field when there is no history. Row actions show on keyboard focus, and on emulated touch are always visible at 44 px.

## Layout shift

Not measured.

## Tests

`phase28Lookups.test.tsx` (19).

## Test runs

Final code, 20 s of cooling between runs: 216 files, 3,059 passed, 4 skipped, three times (17.7, 16.3 and 17.0 s).

## Not checked

Firefox, Safari and a real touch device. They are in item 9 of WP13's build list.

## Temporary edits for evidence

None in the source. The list pictures use seeded records; the popover picture uses real double-clicks.

## Evidence index

| File | Shows |
| --- | --- |
| `lookups--{paper,sepia,dark}--en.png`, `lookups--paper--zh.png` | The list by day, first row hovered |
| `lookups-empty--paper--en.png` | After a clear and a reload |
| `popover-times--paper--en.png` | The third lookup |
| `lookups--board-vs-app.png` | The board at left, the app's list and popover at right |
