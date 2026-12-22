# Checkpoint A

2026-12-22. Wave 2 (WP2, WP6, WP7, WP8) is merged into `phase29-desk` at b4740e0. The fixes below are on
`phase29/checkpoint-a`, cut from it, and wait for review.

## What to look at

| File | Shows |
| --- | --- |
| `shelf--paper--en.png`, `shelf--sepia--en.png`, `shelf--dark--en.png` | The whole Library with 26 books, one hovered |
| `board-vs-app--paper.png`, `--sepia`, `--dark` | The board and the app with the same books, then the same states and papers |
| `states--three-themes.png` | Sixteen states and papers, including the tooltip |
| `paper-and-type--three-themes.png` | Laid lines, bands, labels, pin and flags at 4× |
| `before-after.png` | What this checkpoint changed |

Also in wave 2: the calendar (`../WP8/calendar--board-vs-app.png`) and desk layouts (`../WP6/layouts--board-vs-app.png`).

## Matches the board

Spine sizes, the four papers and their laid lines, head and tail bands, double-ruled labels, the pin set into the label's
rule, page flags, the gauge, serif titles (Chinese upright, Latin sideways), the double-rule shelf and its mark.

## Fixed at this checkpoint

| Seen | Change |
| --- | --- |
| Ivory books almost vanished in Dark and were faint in Paper: the app's shelf stands on the Library sheet, which is the ivory paper's own colour. The board stands it on the darker frame | Every spine has a drawn hairline edge in `--line`, like the books in the Library drawing |
| A third flag hung off a 28px spine into the next book. The board does this too | Three flags move toward the fore edge on narrow spines |
| A missing book's dashed edge showed through its faded flag | The flag stands on the edge |
| A selected book lost its ink edge while focused, so Shift + arrows didn't show whether the current book was selected | It keeps both the ink edge and the focus ring |
| With reduced motion, hovering changed nothing on the book | It takes the card's hover wash in place of the lift |
| The tail of the "p" in *42 p* touched the label's inner rule. The board does this too | Moved 1px, for Latin page counts only |

## Speed

Production build, Electron 43, 500 books on 25 shelves, none on the device. Old and new builds measured in turn, medians in
milliseconds from the click to finished layout.

| | Before | After |
| --- | ---: | ---: |
| Reopening the shelf (15 a run) | 25.4 to 26.6 | 20.6 to 21.6 |
| First opening, pointer or focus on the button first (5 a run) | 38.5 to 53.1 | 26.3 to 37.1 |
| First opening with no warning (5 a run) | 38.3 to 48.7 | 43.3 to 46.1 |

The last row didn't change: single openings range from 30 to 68 in both builds.

Three small changes: one number formatter for the shelf instead of `toLocaleString` for each number, the shelf's file loads
when the pointer or focus reaches its button, and each batch of years is read in one transaction.

Hover is about 1.2 ms a book with the tooltip, as before, against a target of 1. Most of it is the browser's own style work.
Scrolling stays at 60 fps, with up to two 33 ms frames in a two-second run. Drawing only the visible shelves would help the first
opening, but it complicates focus and keys, so it was left out.

## Checks

- Type check and build clean. Full suite on the final code: three runs, 3,391 passed, the opt-in timing case skipped.
- `contrast.py`: 48 of 48.
- First-load JS 764,367 B (guard 765,184). Entry CSS 130.57 kB. Both unchanged.
- Shelf: 3.82 JS + 2.22 CSS = **6.04 kB gzip, 0.04 over the 6 kB budget**.
- Not checked: Firefox, Safari, a touch screen, a screen reader. The dragging state was set by script.

## For the owner to decide

1. **Short titles on thin books.** A 28px spine has one line of about eleven characters: *Attention Is…*, *Denoising…*. This
   is the board's design. A 12px title would fit about one more character. Two lines need a spine of 40px.
2. **Less depth in Dark than on the board,** because the shelf stands on the Library sheet. Standing it on the frame colour
   would match the board but set a dark panel inside the sheet.
3. **The shelf's brackets** are 2px, as on the board. In the Library drawing they are longer.

Still open from earlier orders:

- Only the newest 200 reading sessions are stored, so older calendar days wrongly read *No reading recorded*.
- The calendar's selected day is faint in Dark.
- The layouts code is 7.24 kB against 6.
- 817 B are left under the first-load guard for waves 3 and 4.
- A pane whose file isn't on this device is gone after a reload.
