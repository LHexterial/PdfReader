# Phase 28 · asset catalogue

Every visual asset Phase 28 needs: what it is, where it goes, who merges it and how. The machine-readable copy is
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
of truth. `node design/phase28/tools/build-icons.mjs` writes `icons/svg/*.svg` and `icons/LexiIconsPhase28.tsx`.
WP0 merges the generated exports into `src/components/icons/craft.tsx` (brief R28).

| Export | Meaning | Where it appears | Board | WP |
| --- | --- | --- | --- | --- |
| `SecondPass` | A page whose one marked line is lit, with a return loop beside it | Reading aids row, palette, pass chip | Icons & art, Second pass | 0 → 1, 9 |
| `Placeholder` | A slip of paper standing out of a page's fore edge | Page pill ⋯ menu, palette, page finder rows | Icons & art, Placeholders | 0 → 1, 4, 5 |
| `ColorMeanings` | A legend: two swatches, each with its label line | Settings › Papers › Highlight colours, Notes filter, palette | Icons & art, Colour meanings | 0 → 8 |
| `DragQuote` | A block quote (rule and lines) with an arrow leaving its corner | Notes row and margin-note drag hint | Icons & art, Drag out as quote | 0 → 7 |

Lucide icons the plan names (`Footprints`, `History`, `Tags`, `GripVertical`, `Hash`, `ListTree`, `Image`, `Table2`,
`Bookmark`, `FileText`) are imported **inside** the lazy chunks that use them (brief §4.3). The page finder's six
kind icons are in plan W8.

## 2. Illustrations (160 × 120 spots)

Each is imported as `?raw` and drawn with `<Ornament svg={…} name="…" still data-fixed-stroke="" />`, as
`WorkspaceBackupModal.tsx` draws `spot-backup`. Copy the file to `src/components/ornaments/art/` with
`node design/phase28/tools/export-art.mjs <name>`, which cleans it the way Phase 18's exporter does and refuses
any hex. Each owner runs it for its own spot. WP13 runs it with `--check`.
The import goes in the lazy component that shows it, never in a shell module.

| File | Subject | Shown | Size in the app | Board | WP |
| --- | --- | --- | --- | --- | --- |
| `assets/artwork/empty-second-pass.svg` | A page with a pencil bracket and a resting marker; clay: the marker's cap | The second-pass empty toast (`pass.emptyTitle`), once per document open | 96 × 72 in the toast | Icons & art, Second pass | 9 |
| `assets/artwork/spot-lookup-history.svg` | Three index slips filed in order, one word kept, a small clock; clay: the kept word's dot | Translate › Lookup at rest, before the first word lookup (`lookups.emptyTitle`) | 120 × 90 | Icons & art, Lookup history | 11 |
| `assets/artwork/spot-color-meanings.svg` | A legend card with five outlined swatches, one named; clay: the named swatch | Settings › Papers › Highlight colours, before any meaning is set (`meanings.emptyTitle`) | 120 × 90 | Icons & art, Colour meanings | 8 |

## 3. Reference drawings (not shipped)

These fix dimensions and anatomy. The real surfaces are CSS from `components/phase28.next.css`. Agents measure
against them, and the lead reviews against them.

| File | Fixes | Used by |
| --- | --- | --- |
| `assets/glyphs/tooltip-anatomy.svg` | Control, 4px gap, 6px tail, 8px radius body, label, keycaps, ≤ 280 width, 4 × 8 padding | WP2 |
| `assets/glyphs/placeholder-slip.svg` | 20 × 32 slip on the outer edge, square page side, 4px outer radius, 2px clay top edge, number in sans 12 / 560 | WP5 |
| `assets/glyphs/scrub-card-anatomy.svg` | 176px card 12px left of the rail, 4:3 band, folio row, serif section title, ≤ 3 marks, notch and current tick on the rail | WP6 |
| `assets/glyphs/page-finder-anatomy.svg` | Pill keeps its width; 320px combobox; 32px rows; selected row's hover fill and 2px clay rule; ≤ 6 candidates | WP4 |
| `assets/glyphs/drag-quote-anatomy.svg` | ≤ 280px card, 2px colour rule, serif quote clamped to 3 lines, quiet source line, the three payload types | WP7 |
| `assets/glyphs/review-stack-anatomy.svg` | Card over two sheets (+4 / .985 / 70%, +8 / .97 / 45%), Again into the pile, other grades to the done side | WP12 |

## 4. Motion references (not shipped)

Looping SVGs that show a sequence the board can't stop on. They respect both reduced-motion paths.

| File | Shows | Spec rows | Used by |
| --- | --- | --- | --- |
| `assets/animated/anim-second-pass.svg` | The shade fading in, marks staying lit, the ring stepping down the left column, then the right | P1–P2 | WP9 |
| `assets/animated/anim-ink-lift.svg` | A highlight inking on and lifting the same way; an underline scaling out; a recolour cross-fade | I1, I2, I5 | WP10 |

## 5. Patterns and ornaments per surface

Phase 28 draws **no new motif or ornament**. Each surface either reuses one the app already has, for the same
reason it is used elsewhere, or uses none, because transient chrome carries no ornament (style guide §9.7: "an
ornament never adds a panel or a control"). This keeps the rule of **one motif per view**.

| Surface | Ornament or motif | Why this one | How |
| --- | --- | --- | --- |
| Page finder rows (sections, figures, tables, equations) | **Contents-page dot leaders** between the title and the page number | The finder lists contents entries, so it reads like the Outline | `<span className="outline-leader" aria-hidden="true" />` between the title and `.page`, in a flex row. The rule is in `ornaments.css`: `PageFinder.tsx` imports `'../ornaments/ornaments.css'` as `SettingsDialog.tsx` does. Rows for printed pages, placeholders and bookmarks have no leader |
| Scrub card band, before the bitmap arrives | **Lines of type** (`type-lines` motif) | It's what Pages shows before a thumbnail renders | `scrub.css` starts with `@import '../ornaments/motifs/type-lines.css';` and paints the band with `mask-image: var(--motif-type-lines)` as `Thumbnails.css` does, under the same forced-colours rule. This replaces `PageSkeleton` in the card (WP6) |
| Review stack | **Ruled lines**, unchanged: only while the answer area is blank | Phase 21's rule. The stack sheets themselves are plain paper | Nothing new. The stack sheets carry no motif, so the view keeps one |
| Second pass empty toast | `empty-second-pass` spot | An empty state (§9.3) | §2 above |
| Recent lookups, before the first lookup | `spot-lookup-history` spot | An empty state | §2 above |
| Highlight colours, before any meaning | `spot-color-meanings` spot | An empty state | §2 above. Settings keeps its laid paper and Oxford rule |
| Placeholder slip | None: the slip *is* a paper object. Its clay top edge is the reader's mark | A ribbon or notch on it would be a second accent | — |
| Drag-quote card | None: the 2px annotation-colour rule is the mark | The card lives for one drag | — |
| Tooltips, scrub card frame, pass chip, page finder frame | None | Transient chrome | — |
| Search ticks, notches, the current tick | None | Data marks, not ornament | — |
| Lookup day headings | None: shelf-mark type (sans 12, `--tracking-label`, `--frame-ink-soft`) | The Library's shelf marks already set this voice | `.lookups-group > h4` in the kit |

## 6. Component CSS and motion CSS

`components/phase28.next.css` holds every component block, and `motion/phase28.next.css` every keyframe. Each
block's header names its destination file and work order. [`README.md`](README.md) §2 is the full map. The blocks
are reference CSS written against the real tokens, so they can be copied as they are, apart from the stacking
fallbacks (`var(--z-float, 40)`), which take the app's real band.

## 7. Tools

| Tool | Run | Writes | Who |
| --- | --- | --- | --- |
| `tools/build-icons.mjs` | `node design/phase28/tools/build-icons.mjs` | `icons/svg/`, `icons/LexiIconsPhase28.tsx` | WP0 |
| `tools/contrast.py` | `python3 design/phase28/tools/contrast.py` | `contrast.md`; exits 1 on a miss | every order touching colour; WP13 |
| `tools/export-art.mjs` | `node design/phase28/tools/export-art.mjs [name] [--check]` | `src/components/ornaments/art/<name>.svg` | WP8, WP9, WP11; WP13 checks |
| `tools/make-paper.mjs` | `node design/phase28/tools/make-paper.mjs <dir>` | the 16-page test paper (brief §9) | written by WP0 |
| `tools/build-prompts.py` | `python3 design/phase28/tools/build-prompts.py` | `prompts.md` from `delegation.md` | the owner, after editing `delegation.md` |
