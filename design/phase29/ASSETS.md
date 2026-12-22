# Phase 29 · asset catalogue

Every visual asset Phase 29 needs: what it is, where it goes, who merges it and how. The machine-readable copy is
[`manifest.json`](manifest.json). The motion of each asset is specified in [`motion/spec.md`](motion/spec.md). The
board scene each asset appears in is named in the *Board* column. Open the board as [`README.md`](README.md) says.

**Three rules hold for every asset** (style guide §7, §9):
1. Art takes colour only from its container: `currentColor` (= `--ornament-ink`), `--ornament-paper`,
   `--ornament-accent` and `--ornament-shadow`. No hex reaches the app. The exporter drops the `<style>`,
   `<title>`, fixed size and hex fallbacks.
2. At most one clay touch per drawing.
3. Nothing here is drawn on the PDF page, behind body text, or as a sparkle, star or asterisk.

## 1. Icons

Drawn on the lucide 24 grid at a 1.75 stroke, `currentColor`, round caps and joins. `icons/icons.mjs` is the source
of truth. `node design/phase29/tools/build-icons.mjs` writes `icons/svg/*.svg` and `icons/LexiIconsPhase29.tsx`.
WP0 merges the generated exports into `src/components/icons/desk.tsx` (brief R24).

| Export | Meaning | Where it appears | Board | WP |
| --- | --- | --- | --- | --- |
| `OnDesk` | A paper lying on the desk's edge | Peek desk row, bibliography marks, palette | Icons & art, On your desk | 0 → 4 |
| `Cites` | Two sheets joined by a thread | Connections float, palette (`related_on_desk`) | Icons & art, Connections | 0 → 5 |
| `DeskLayout` | A window split into three panes | Library header *Layouts*, Windows menu, palette | Icons & art, Desk layouts | 0 → 1, 6 |
| `ShelfView` | Three spines on a shelf | **Not shipped.** A fallback if lucide `LibraryBig` is ever dropped | Icons & art | — |

Lucide icons the plan names (`LibraryBig` for the Shelf view, `CalendarDays` for *Reading log*, `ArrowLeftRight`
for the card count, `ChevronLeft` / `ChevronRight` for the month) are imported **inside** the lazy chunks that use
them, apart from `LibraryBig` and `CalendarDays`, which the Library header needs (they go in the Library chunk,
which already imports lucide).

## 2. Illustrations (160 × 120 spots)

Each is imported as `?raw` and drawn with `<Ornament svg={…} name="…" still data-fixed-stroke="" />`, as
`WorkspaceBackupModal.tsx` draws `spot-backup`. Copy the file to `src/components/ornaments/art/` with
`node design/phase29/tools/export-art.mjs <name>`, which cleans it the way Phase 18's exporter does and refuses
any hex. Each owner runs it for its own spot. WP10 runs it with `--check`. The import goes in the lazy component
that shows it, never in a shell module.

| File | Subject | Shown | Size in the app | Board | WP |
| --- | --- | --- | --- | --- | --- |
| `assets/artwork/spot-connections.svg` | Two papers joined by a thread, dashed where it hasn't reached the second sheet yet; clay: the knot | Connections float, when the chosen list is empty (`links.none`, `links.noneCites`) | 120 × 90 | Connections, Icons & art | 5 |
| `assets/artwork/spot-layouts.svg` | Two sheets set side by side on a desk, ready to come back to; clay: the active sheet's top edge | Layouts float before the first layout (`layouts.emptyTitle`) | 120 × 90 | Desk layouts, Icons & art | 6 |
| `assets/artwork/spot-almanac.svg` | A month page with a few days inked, today ringed; clay: today's ring. Nothing joins the dots | Reading calendar before any session (`calendar.empty*`) | 120 × 90 | Reading calendar, Icons & art | 8 |

## 3. Reference drawings (not shipped)

These fix dimensions and anatomy. The real surfaces are CSS from `components/phase29.next.css`. Agents measure
against them, and the lead reviews against them. They are on the board under *Icons & art*.

| File | Fixes | Used by |
| --- | --- | --- |
| `assets/glyphs/spine-anatomy.svg` | 28–44 × 152 / 176 spine, head and tail bands 6px in, laid paper, serif 13 vertical title, 2px gauge, double-ruled label with the clay lozenge, page flags 3 · 5 · 7px, the stocks, the shelf rule and brackets, the ghost | WP7 |
| `assets/glyphs/desk-row-anatomy.svg` | The hairline rule, glyph and *On your desk* label, serif title with middle ellipsis, the tabular meta with *Matched by title*, the two text buttons and their keys, the not-on-this-device variant; the 12px gutter mark in a 32 × 32 hit box at the entry's top | WP4 |
| `assets/glyphs/layout-diagram-anatomy.svg` | 200 × 120 (pad 3, gap 3) and 120 × 72 (pad 2, gap 2, no titles), true ratios clamped 0.18–0.82, the active pane's clay top edge, the missing-document dashed sheet, the type lines at the foot | WP6 |
| `assets/glyphs/calendar-anatomy.svg` | The 40 × 40 cell, the four dot steps (4 · 8 · 12 · 16px), today's 20px ring, the selected sheet, future days at 40%, the month line, the reserved 132px day detail, and what is never drawn | WP8 |

## 4. Motion references (not shipped)

| File | Shows | Spec rows | Used by |
| --- | --- | --- | --- |
| `assets/animated/anim-thread.svg` | The thread drawing's geometry (368 × 96, sheets 7 × 9, solid exact and dashed title edges, the current paper's clay top edge) and its draw order from the centre outwards | N1–N2 | WP5 |

The shelf's settle, the pull and the landing are on the board as live CSS (*Shelf* and *Library → reader*, with
Replay buttons), so they need no separate file.

## 5. Patterns and ornaments per surface

Phase 29 draws **no new motif**. The shelf's look is the app's own drawings rendered live (plan D8). Each other
surface either reuses an ornament for the same reason it is used elsewhere, or uses none, because transient chrome
carries no ornament (style guide §9.7). This keeps the rule of **one motif per view**.

| Surface | Ornament or motif | Why this one | How |
| --- | --- | --- | --- |
| Shelf view | **Laid paper** on the spines (`--motif-laid-paper`, `--motif-ink`) | The view's one motif, taken from Settings. A spine without it is a file that isn't here | `shelf.css` imports `'../ornaments/motifs.css'` for the custom property and masks `.spine::before` with it, as the kit does. The ghost drops the mask |
| Shelf | **The Library hero's shelf**: a rule, a second rule 8px in, two brackets | `library-shelf.svg` already draws the shelf this way | `.shelf-row::before` and `::after` in the kit: a hairline and a 2px rule, no image |
| Spine label | **The About pane's spine label**: a double rule with the clay lozenge set into its top rule when pinned | `spine-label.svg` is the app's drawing of exactly this | The label block in the kit (W5, *Label*), CSS only |
| Shelf marks (*A – D*, *This week*) | Shelf-mark type: sans 12, `--tracking-label`, `--frame-ink-soft` | The Library's own shelf-mark voice (Phase 28 uses it for lookup days) | `.shelf-mark` in the kit |
| Calendar header | **The Oxford rule** under the month (2px over 1px) | Settings' section heads use it; the calendar is a reference page | `.cal-rule` in the kit |
| Connections float | The thread drawing is data, not ornament. The empty state uses `spot-connections` | An empty state (§9.3) | §2 above |
| Layouts float, dialog | The diagram is data. The empty state uses `spot-layouts` | An empty state | §2 above |
| Reading calendar | Dots are data. The empty state uses `spot-almanac` | An empty state | §2 above |
| Desk row, desk marks, card count, filter chip, details line | None | Small chrome inside existing surfaces | — |

## 6. Colours and tokens

`python3 design/phase29/tools/contrast.py` generates `tokens/phase29.next.css` and `tokens/contrast.md` (48 of 48
checks pass). It defines only:
- `--stock-cream`, `--stock-buff` and `--stock-stone` per theme (ivory is `--library-card-bg`), checked as warm
  neutrals at hue 40–50°, set to ivory under high contrast; they go at the top of `shelf.css` between
  `/* stocks:begin */` and `/* stocks:end */` (brief R2);
- `--calendar-ink` per theme (ink at 55%, ≥ 3:1 on the desk), at the top of `calendar.css`.

Page flags use `annotationColors` through `--annotation-rgb`, as margin marks do. **No new hue.**

## 7. Component CSS and motion CSS

`components/phase29.next.css` holds every component block, and `motion/phase29.next.css` every keyframe. Each
block's header names its work package. [`README.md`](README.md) §2 is the full map from block to `src/` file.

## 8. Tools

| Tool | Run | Writes | Who |
| --- | --- | --- | --- |
| `tools/build-icons.mjs` | `node design/phase29/tools/build-icons.mjs` | `icons/svg/`, `icons/LexiIconsPhase29.tsx` | WP0 |
| `tools/contrast.py` | `python3 design/phase29/tools/contrast.py` | `tokens/phase29.next.css`, `tokens/contrast.md`; exits 1 on a miss | WP7, WP8; WP10 |
| `tools/export-art.mjs` | `node design/phase29/tools/export-art.mjs [name] [--check]` | `src/components/ornaments/art/<name>.svg` | WP5, WP6, WP8; WP10 checks |
| `tools/make-library.mjs` | `node design/phase29/tools/make-library.mjs <dir>` | the 12-paper fixture library (brief §9) | written by WP0 |
