# Coming back to the Library

2026-12-22. Asked for by the owner after WP4. Built on `phase29/wp4-on-your-desk` at c4dd651.
`shelf-before-and-after--paper.png`: the shelf when a paper is opened (left), and after coming back (right).

## What it does

| Leaving the Library | Coming back with a plain *Open library*, or L on the desk |
| --- | --- |
| For a document | Same view, tab, search, filters and order. The paper has the focus, at the same height on screen |
| For the desk (Escape, the back button) | Starts afresh, as before |

- *Show in Library*, a collection, a search, the calendar, the layouts and *Show the Library as a shelf* go where they say, as before.
- *Back to reading desk* is unchanged. It leads to the recent documents, and L there leads back to the place.
- The place lasts until the app is closed or reloaded. Ticked cards are not kept, so Delete can't reach something forgotten.

## Decisions

1. **The order is kept too.** In *Recently read*, opening a paper moves it to the front, so its old scroll position would show other papers.
   The Library therefore keeps the times it showed when it was left, for the order and the shelf labels only. Card labels tell the true time.
   Choosing a sort, even the same one, brings the order up to date, and so does leaving for the desk.
2. **The card is the anchor, not the scroll number.** New papers, the hint or the hero may change what is above it.
3. **It lets go at once.** The place is held for up to 1 s while the shelf reads its years. Any click, key, wheel or touch ends that.
4. A removed paper hands over to its neighbour. A deleted collection falls back to All.

## Checked in the app (212 documents, *Recently read*, the paper around place 100)

| Case | Scroll before → after |
| --- | --- |
| List, by the palette and by desk + L | 8678 → 8678 |
| List with a search | 10838 → 10838 |
| Grid | 4406 → 4406 |
| Shelf, by the palette and by desk + L | 742 → 742. The book settles into its place |
| List and shelf, reduced motion | the same |
| Wheel right after coming back | The wheel wins |
| Escape, then L | 0, afresh |

The paper is in place in the first frame. Everything sits 36 px lower because the tab strip is there once a document is open.
Not checked: Firefox, Safari, touch, a screen reader (WP10).
