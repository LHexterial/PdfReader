# WP10: the unfolding sections

2026-12-23, on `phase30-continuity` after `b06bc66` and WP7a–WP9.

- **Outline branches, the abstract, a word's contexts:** `slideRows` in `listMotion.tsx`. It measures what's around the section, makes
  the change, then plays the difference over 160 ms. What opens is uncovered by the same edge that pushes the rows down. What closes goes
  at once, and the rows close the gap. Expand all and Collapse all stay instant.
- **Document details:** `useRisingFoot` follows the section's size, so late content goes on from wherever the section is. When it closes, a
  picture of the content sinks with it. Only a press starts it; resizing the window or the panel, or another document, doesn't.
- **Loading earlier:** reaching for either button with the pointer or keyboard starts loading what it opens (`preloadable.ts`). React's `lazy`
  alone kept a word's contexts empty for 18 slowed frames (about 300 ms) even with the code already there; now 0.
- **Chevrons** turn. The outline has one icon instead of two.

**Changed behaviour:** opening or closing one branch by hand no longer scrolls the outline. Before, it went back to the current heading
180 ms later: closing Chapter 8 at the end of the list threw it from 1,069 px to 14 px (`scroll-back-before.txt`; the build from before
Wave B does the same). Reading on, filtering and Expand all still follow the current heading.

## Seen in a real layout

`tools/section-check.cjs` with the paper from `tools/make-section-paper.mjs`, 1,280 × 860, software drawing; Chromium (Electron 43) and
Firefox 162. Motion slowed six times except for the first line. Positions are read after each paint.

| Case | Chromium, largest step | Firefox | Result |
| --- | --- | --- | --- |
| Close a branch, full speed (208 px) | 72.5 px | 74.8 px | in place |
| Close, open a branch | 14.4 px | 14.9 px | in place |
| A branch in a branch (72 px) | 5.0 px | 5.2 px | in place |
| Turned round half-way, either way | 14.5 px | 14.9 px | goes on from there |
| Two branches, one after another (416 px) | 17.9 px | 18.3 px | in place |
| The outline marker against its row, in every frame | 0 | 0 | never apart |
| The last branch, at the end of the list | 14.5 px | 14.5 px | in place |
| A word's contexts, open and close (144 px) | 10 px | 10.3 px | in place |
| Document details, first time, content late (325 px) | 13.7 px | 15.5 px | one direction |
| Document details, close, open, turned round | 22.6 px | 23.3 px | one direction, to within 0.5 px |
| Abstract inside it (63 px) | 4.3 px | 4.4 px | one direction |
| Panel resized while open | no animation | no animation | |
| Reduced motion | not run | no animation | the same places |

- Bookmarks, Glossary, Notes, Vocabulary and the markers checked again in Chromium: no jumps. A marker whose branch opens now fades in with it.

## Tests and size

- New: eight tests in `phase30Sections.test.tsx`, one in `workspace.test.tsx` for the outline's place. Whole suite: 252 files, 3,596 passed,
  2 skipped.
- Startup 765,268 B, unchanged (limit 766,208 B).

**Not checked:** a graphics card in a window, touch (where nothing can load before the press), a real screen reader, a narrow window.
