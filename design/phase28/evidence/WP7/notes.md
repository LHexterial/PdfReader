# WP7 · Drag out as a quote

Built from phase28-craft at d1f54fd (WP0 to WP6). A selection, a Notes row or a margin note can be dragged into another app, where it arrives as a quote with its source.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| Files listed for WP7 | Also `quote.ts` (a synchronous `peekQuoteSource` over one cached load), `QuoteGrip.tsx`, `opened` passed to `useDragQuote` in `PdfViewer.tsx`, `name` on the placeholder pane adapter, and the first-load guard | R26 needs the source in memory. `format_quote` needs a title of last resort. |
| The card is removed on `dragend` | Removed in the task after `dragstart` | The browser has taken its picture by then. `dragend` never reaches the page if the row or page unmounts during the drag. |
| A margin note's header is the handle | A grip beside the first line, over the colour rule, shown on hover | Margin notes have no header, and the text has to stay selectable. In a tick's card, the card makes 12 px of room for it. |
| The row drags by its grip area, the whole row with a mouse | As planned, decided at pointer down. Pressing in the comment or the colour menu never drags | A draggable parent would swallow text selection in the comment. |
| `inset 2px` shadow for the card's rule | `border-inline-start` | `phase17Depth` allows only semantic shadow tokens. |
| Card source line as on the board (`2017 · p. 4`) | `dragQuote.source`: author and year, or the title, then the page | The strings file has the wording. |
| *Copy as quote* on note rows | Not there today and not added. It stays in the selection popover | The plan assumes it exists. See Open questions. |

Marks without a quote (sticky notes, unread areas) have no grip and don't drag. `text/plain` holds the quote and source only, as *Copy as quote* does; the comment travels in `text/html`. A quote across pages carries the rects of its first page.

## Approvals

The owner approved a measured raise of the first-load guard (2026-12-22): 758,784 → 759,808 B, in its own commit.

## Open questions

- Keyboard users can copy a highlight's plain text from its popover, but not as a formatted quote. Adding *Copy as quote* there would need an owner's go-ahead.
- Firefox doesn't start drags from buttons, so there a row should drag by its grip or its empty space, not by its quote. Not tested in Firefox.
- The browser's own drag picture wasn't captured. The card evidence shows the same element held on the page.

## Contracts

`QUOTE_MIME` and `QuotePayload` unchanged. `format_quote` takes `{ annotationId }` or `{ quote, page }`, plus `format`, and returns the text *Copy as quote* would give.

## Sizes

First-load JS 758,699 → 758,821 B (guard 759,808). The 122 B are the names of new lazy chunks. Entry CSS 130,566 B, unchanged. No WP7 chunk is preloaded or in `CORE_ASSETS`.

| Asset | Before raw | After raw | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| PdfViewer JS | 143609 | 142733 | 49262 | 49043 |
| useDragQuote JS | — | 4600 | — | 2129 |
| useDragQuote CSS | — | 1346 | — | 671 |
| QuoteGrip JS | — | 306 | — | 258 |
| quote (source and format) JS | 1351 | 1607 | 820 | 919 |
| `format_quote` command JS | 83 | 898 | 115 | 543 |
| RightInspector JS | 49622 | 49758 | 15769 | 15828 |
| MarginNotesLayer JS | 14198 | 14321 | 5615 | 5685 |

## Performance

`dragstart` on a three-line selection took 2.4 ms in a development build. The document's details load on the first press in the reader or the first hover over a note, not when a PDF opens.

## Layout shift

None expected: the grips sit in free space and only change opacity, and the card is fixed. Not measured.

## Tests

- `phase28DragQuote.test.tsx`: both formats and languages, escaping, paragraphs and display math, printed labels, the drag before the source is ready, quotes across pages, other drags left alone, rows, the comment field, touch, marks without a quote, margin notes, card cleanup, and `format_quote`.
- `phase28Commands.test.tsx`: `format_quote` leaves the list of stubs.
- Type-check, build, `contrast.py` and the spacing audit (39 off-grid values) passed.
- In Electron 43 with real mouse input: drags from a selection, a row, a margin note and a tick's card; no drag from the comment field or a margin note's text; no card left in the page.

## Test runs

| Run | Result |
| --- | --- |
| Final 1 | 211 files, 2,979 passed, 12 skipped, 17.36 s |
| Final 2 | 211 files, 2,979 passed, 12 skipped, 15.79 s |
| Final 3 | 211 files, 2,979 passed, 12 skipped, 16.14 s |

Targeted runs before these failed on the stub list, an exact float comparison in the new test, and the shadow rule. All three were fixed.

## Temporary edits for evidence

Separate Electron profiles with seeded notes. Drags were intercepted through the DevTools protocol, and the data the browser produced was dropped on the targets through the same protocol. For the two card captures, a copy of the card was held on the page where the drag picture would be.

## Evidence index

- `drag-card--paper--en.png`, `drag-card--dark--zh.png`: the card during a drag of two selected lines.
- `drop-textarea--paper--en.png`, `drop-contenteditable--paper--en.png`: a Notes row dropped on a plain test page.
- `drop-notes-app--paper--en.png`: the same drop in Obsidian 1.15.1 (its own dark theme), in an empty temporary vault. Obsidian renders the comment's literal `<b>` itself.
- `notes-row-grip--paper--en.png`, `margin-note-grip--paper--en.png`, `tick-card-grip--paper--en.png`: the grip on hover.
