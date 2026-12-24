# WP9: the moving markers

2026-12-23, on `phase30-continuity` after `b06bc66`, WP7a, WP7b and WP8.

- **Tab rows** (sidebar, inspector, Connections) and **switchers** (Outline/Glossary, Pages/Figures, Translate, margin notes, Cite) have
  one line each, `SelectionLine`, which slides to the new choice over 160 ms. It uses the existing `useSlidingIndicator`.
- **Outline:** one marker behind the rows. It slides within a chapter or to a row less than three rows away, when both are in view.
  Elsewhere it fades in at its new place. The three-row rule is an addition: the plan's rule would have faded from a chapter's last section
  to the next chapter, right below it.
- **Bookmarks** keep a marker each, because several can be on the current page. The Library's collection tabs are unchanged.
- The line and the outline marker read the layout only for a new choice, size or list, not whenever their panel updates.
- **Moved:** `IndexTabs` and `TextSwitcher` from `controls.tsx` to `switchers.tsx`, which loads with the panels.
- **Cite dialog:** it drew two lines under the chosen format, a dark one and a clay one. It now has the clay one.

## Seen in a real layout

`tools/marker-check.cjs`, 40 pages, eight chapters of four sections, 1,280 × 860, software drawing; Chromium (Electron 43) and Firefox
162. Motion slowed six times except for the first line.

| Case | Chromium, largest step | Firefox | Result |
| --- | --- | --- | --- |
| Change tab, full speed (106 px) | 37 px in 17 ms | 70 px in 59 ms | slides |
| There and back at once | 13 px | 29 px in 33 ms | turns round where it is |
| Inspector tab (170 px) | 11.9 px | 12.1 px | slides |
| Translate, Pages switchers | 3.9, 3.4 px | 4.0, 9.7 px in 47 ms | slide |
| Next section; into the next chapter | 2.2, 4.4 px | 2.2, 4.5 px | slides |
| Two chapters on, or out of view | fades in | fades in | |
| Read into a closed branch | fades in | fades in | once the branch has opened |
| Close and open its branch, close one above, filter, reopen the panel | no motion | no motion | it stays with its row |
| Reduced motion | not run | no animation | the same places |

- Every marker comes to rest within 0.41 px of its option.
- Firefox's larger steps are frames it dropped while the new tab's content loaded.
- At rest, Outline, Translate, Pages and Vocabulary look the same as WP8's build in Paper, Sepia and Dark.

## Tests and size

- Four new tests in `phase30Markers.test.tsx`. `phase19Panels.test.tsx` bans segmented controls from the panels by their thumb's class; it
  now lets the new line through. Whole suite: 251 files, 3,586 passed, 2 skipped.
- Startup 765268 B (limit 766,208 B, not raised). The first version was 766,681 B; moving the tabs and switchers out of the startup saved
  the rest.

**Not checked:** a graphics card in a window, touch, a real screen reader, a narrow window, forced colours, Connections and the
margin-notes switcher by eye.
