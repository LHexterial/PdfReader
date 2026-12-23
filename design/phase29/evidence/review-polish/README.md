# After checkpoint A: Dark depth and the calendar's older days

2026-12-22, `phase29/review-polish`, cut from `phase29-desk` at 344f668. Both asked for by the owner with the approval of
checkpoint A.

## Depth in Dark

`dark-before-after.png` and `dark-states-before-after.png` (before above, after below), `shelf--dark--en.png`, `shelf-hc.png`.

- Each spine is slightly rounded: lit from the left, turning away on the right (`--engrave-light`, `--engrave-dark`).
- Laid lines are a shade clearer (`--motif-ink-strong` at 70%).
- Books cast the next shadow step (`--elev-2`), and the shelf's top rule has a lip.

No panel, no new colour, no new token. Paper is pixel for pixel as before. On the rounded papers, laid lines included, titles keep
at least 7.1:1 and the gauge 3.4:1. High contrast and forced colours leave the rounding out.

## The calendar's older days

Storage kept the newest 200 sessions, so earlier days read *No reading recorded*. It now keeps 5,000, the number the brief budgets
the calendar for (§4.4).

| Kept | Saving one session | Reading them all | Size |
| ---: | ---: | ---: | ---: |
| 200 | 1.8 ms | 0.8 ms | 94 kB |
| 5,000 | 21 ms | 10 ms | 2.4 MB |

A page that closes doesn't wait for a write that long. Of eight sessions ending as the page went away, saved:

| | Close, 200 kept | Close, 5,000 kept | Reload, either |
| --- | ---: | ---: | ---: |
| As it was | 8 | 0 | 0 |
| Now | 8 | 8 | 8 |

An ended session now waits in `localStorage` (`lexipdf:ended-sessions`) until it is stored. This also fixes sessions that were
already being lost on a reload.

Sessions dropped by the old limit can't be brought back. Days before the oldest one still kept stay empty.

## Kept for the final verification (WP10)

The owner asked for these to stay on the list. None has been checked for WP6, WP7 or WP8 yet:

- Firefox and Safari: the shelf (vertical titles, `:has`, masks), the calendar, layouts and reload restore.
- A real touch screen: opening, selecting and scrolling the shelf, and layouts.
- A screen reader: the shelf's grid, the calendar's grid, the layout dialog.
- Dragging a book or a layout with a real pointer.
