# Phase 34 assets

Machine-readable twin: [`manifest.json`](manifest.json). Styles and motion are in [`components/`](components/phase34.next.css) and [`motion/`](motion/spec.md).

## 1. Drawings

Colour comes from the container (`currentColor`, `--ornament-paper`, `--ornament-accent`, `--ornament-shadow`). WP0 copies them to `src/components/ornaments/art/`. Show them with `<Ornament svg={…} name="…" />`.

| File | Subject | Shown | Width | WP |
| --- | --- | --- | --- | --- |
| [`loop-drafting.svg`](assets/artwork/loop-drafting.svg) | Axes with a line being written. From Phase 32, without its title and colour fallback, as shipped art has neither | While a plate is on its way or being corrected | 160px | 0 → 2 |
| [`spot-misprint.svg`](assets/artwork/spot-misprint.svg) | A plate printed out of register, its registration mark in clay. New | Beside a plate that can't be drawn | 96px | 0 → 2 |

## 2. Icons

No new one.

| Icon | From | Means | WP |
| --- | --- | --- | --- |
| `Plate` | `src/components/icons/sheet.tsx`, shipped with Phase 33 | *Show me*; the composer slip while revising | 6, 7 |
| `RotateCcw` | lucide | *Reset values* | 2 |
| `Code` | lucide | *Show source* | 2 |
| `ImageDown`, `Check` | lucide | *Save as image*, saved | 2, 7 |
| `Revise`, `CommonplaceAdd`, `CommonplaceKept` | shipped | *Revise with AI*, *Add to notebook*, *Show in notebook* | reused |

All are imported in lazy files only. `Plate` in the selection popover is the exception to watch (brief §6).

## 3. Marks

[`reference/marks.mjs`](reference/marks.mjs) is the source. [`assets/patterns/marks.svg`](assets/patterns/marks.svg) shows them: 6 line styles, 6 hatches, 6 points, and the clay mark.

## 4. For reading only

Written by `node design/phase34/tools/build-specimens.mjs` from the reference code. They don't ship.

| File | Shows |
| --- | --- |
| [`assets/glyphs/plate-anatomy.svg`](assets/glyphs/plate-anatomy.svg) | The parts of a plate and their measures |
| [`assets/patterns/marks.svg`](assets/patterns/marks.svg) | The marks |
