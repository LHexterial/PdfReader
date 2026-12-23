# WP4 · Peek row, bibliography marks and Open beside

2026-12-22. Built on `phase29-desk` at 56d949c. Images are from the running app (Electron 43, Chromium) with the twelve papers of
`tools/make-library.mjs`.

| File | Shows |
| --- | --- |
| `desk-row--{paper,sepia,dark}--en.png` | The row under a numbered reference |
| `desk-row-title--paper--zh.png` | Matched by title, on an author–year list, in Chinese |
| `desk-row-not-here--paper--en.png` | The file isn't on this device |
| `desk-marks--paper--en.png` | Marks beside margin notes, on a two-column list |
| `open-beside--paper--en.png` | After *Open beside* |
| `desk-row--board-vs-app.png` | The board (left) and the app |

## Accuracy first

- A numbered reference is found by its number. If a page has two entries with that number, only the exact place counts.
- A plain link is found by where it lands: within .01 of the page height of an entry's first line, with no other entry nearly as close.
  **All** entries of the page count, not only the matched ones, so a link to an unmatched neighbour shows nothing.
- A link named "Figure 3" never shows a row.
- In the app, papers 11 and 12 show exactly the links in the fixture (4 and 2). No request left the app.

## Checked with real input events

| Case | Result |
| --- | --- |
| Hover `[1]`, first time and again | Right paper and progress. No layout shift recorded either time |
| Open | Same scroll position as opening from the Library (148 and 669 px, two saved places) |
| Open beside | Vertical split, at the reader's place |
| Four panes | The tooltip names the least recent pane, and that pane is the one replaced |
| Alt + Enter on a hover card | 18 of 18 |
| Escape on a card opened from a mark | Closes it. Focus returns to the mark |
| Show in Library | Clears the filter, scrolls to the card and focuses it |
| Marks beside three notes, then three ticks | No overlap |
| 90°, 180°, 270° | Marks follow the page. Turned sideways, they share the top corner in reading order |
| Margin notes off, or no gutter | No marks |

## Departures and limits

1. **Hover cards take Shift/Alt + Enter without focus**, like the existing P and Enter.
2. **Marks and notes are not laid out together.** Marks sit 8 px out, as on the board. On a page with notes or ticks they move into the 16 px
   strip before them, under the notes. Beside a placeholder slip they step out past it.
3. **Marks show in the focused pane only**, like highlights and margin notes, which the reader loads for one document at a time.
4. **Neighbouring marks share their hit area**: 32 × 32 px alone, down to 16 px high between tight entries.
5. "Matched by title" is upright and capitalised, as in `strings.md`. The board draws it in lower-case italics.
6. Marks appear one second after a document has opened, so they take nothing from opening it.
7. Outside the WP4 lane: `libraryModel.ts` (shares `progress.ts`), `LibraryView.tsx` and `libraryView.ts` (`reveal`), `useReaderStore.tsx`
   (`getFocusOrder`), `useConnections.ts` (`warmConnections`), `SplitWorkspace.tsx` (connects `open_beside`), `LedgerRow.tsx`.

Not checked: Firefox, Safari, touch, a screen reader (WP10).

## Sizes

| | Size |
| --- | ---: |
| Entry CSS, kB | 130.57, unchanged |
| First-load JS, bytes | 765,271 (+187) |

The guard goes from 765,184 to 765,440, one 256 B step. The store tells which pane *Open beside* replaces (42 B). The rest is in the startup
script, mostly the names of new shared chunks. The check and columns icons are drawn inline: imported from Lucide, the check alone became a
164 B startup chunk.

## Tests

`phase29DeskRow.test.tsx` (11), `phase29DeskRefMarks.test.tsx` (5), and a reveal case in `phase29Seams.test.tsx`.
