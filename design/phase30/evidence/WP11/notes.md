# WP11: closing tabs

2026-12-24, on `phase30-continuity` after `b06bc66` and WP7a–WP10.

- **The closed tab** fades and drops 4 px over 100 ms from where it was seen, under the tabs that close the gap over 160 ms. It's the old
  element, out of the layout, inert, and without its selected look (`dropTab.ts`, loaded with the first tab row, not at startup). Each tab
  goes by itself. When the whole row goes, nothing plays.
- **A scrolled, full row:** closing a tab makes the row shorter, so the browser scrolls it back. The tabs used to jump by that much
  (100 px in one frame). They now start from where they were seen. The same goes for the change in width when the "All n" button goes.

## A crash found on the way, also on `main`

Closing tabs until a full row just fits again could blank the whole app: React error 185, "Maximum update depth exceeded".
`crash-before.txt` is the build from before Wave B; the line at fault, `setOverflow(track.scrollWidth > …)`, is the same on `main`.

While the other tabs slide, their transforms make `scrollWidth` a few pixels wider than the content (947 for a row of 942). So the overflow
button came, the row got narrower, the tabs fitted, the button went, the row got wider, and so on without end. The row is now measured by
where its last tab ends. The faded right edge uses the same measure.

## Seen in a real layout

`tools/tab-check.cjs`, 1,280 × 860, software drawing; Chromium (Electron 43) and Firefox 162. Motion slowed six times except for the first line.

| Case | Chromium, largest step | Firefox | Result |
| --- | --- | --- | --- |
| A tab in the middle, full speed (112 px) | 39 px | 36 px | in place |
| The same, slowed | 8.4 px | 8.1 px | in place |
| The current tab | 7.8 px | 34 px over an 88 ms gap | dropped frames while the next page loads |
| Three in quick succession, one current | 11.6 px | dropped frames, 70 ms | none waits for another |
| Full row, scrolled to its end | 7 px (was 101 px) | 7 px (was 100 px); 19 px over a 53 ms gap when the current one closes | nothing jumps |
| Full row until it just fits | 6.9 px (was a crash) | 7 px | in place |
| Clay caps at once | 1 | 1 | never two |
| The last tab, into the Library | the Library's own motion | the same | |
| Reduced motion | not run | nothing leaves or slides | the same places |
| Window 900 px wide | not run | no jumps | |

## Tests and size

- New: five tests in `phase30Tabs.test.tsx`. The one for the crash fails on the old measuring line with the same error. Whole suite:
  253 files, 3,602 passed, 2 skipped.
- Startup 765,988 B (limit 766,208 B), 720 B more than after WP10. With the drop itself in the startup code it was 766,578 B.

**Not checked:** a graphics card in a window, touch, a real screen reader, forced colours.
