# WP3 · Charts and readings

Replaced the WP2 placeholder with the SVG key and marks, a native range for reading, a shared visible reading line and a hidden table. Width is measured on mount and after a resize. Guides and readings update directly.
In the first greyscale capture the solid clay fourth series looked identical to the first. Kept the series hatch in the accent ink, including in the key, board and image reference. Added reference and React regressions.

## Checks

- `npx vitest run tests/phase34Chart.test.tsx` — 21 tests. The 16 fixture trees match the board on shape counts, geometry, text, indices and main marks. Other checks cover pointer, touch, the keyboard range input, Escape, resize, table truncation, distinct fills and isolated ids.
- Local production run with a temporary variant of `electron43 design/phase34/tools/plate-check.cjs draws`. Used the generated paper, replaced the one reply with all 16 good fixtures and sent each closing delimiter separately. Measured from sending it locally until the new SVG was in the DOM with layout read. First arrival 73 ms EN and 69 ms zh-CN. After loading, the next ten took 29, 50, 18, 17, 12, 12, 14, 28, 28, 31 ms EN and 29, 24, 18, 18, 19, 20, 44, 58, 29, 30 ms zh-CN. Medians 23 and 26.5 ms. Zero PDF redraws during each stream.
- At 320, 420, 560 and 860 CSS px, 16 plates each in light English and sepia Chinese. Set the inspector width and removed the response measure cap for the width sweep. No wrong SVG widths, overlapping tick or note labels, or SVG text below 12px. Chromium touch input starting on the plot scrolled the pane by 161 and 152 px. Greyscale uses the actual two plots placed together with a CSS filter.
- `npm run build` — startup stayed at 766,354 B. Vite gzip in kB, Plate JS 3.16 → 10.35, CSS 2.62 → 2.60, shared schema 4.14, StudyResult 3.75, DockPane 13.05.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs` and `npm run build` passed. `npx vitest run` passed 4,258 tests with two skipped in 28.97 s.

Open points — timings measure DOM layout, not compositor presentation. A few individual arrivals exceeded 50 ms. Touch input was emulated. Function controls follow in WP4.
