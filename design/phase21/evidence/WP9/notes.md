# WP9 · Panel details

Follow-up conversations separate exchanges, quotes carry a neutral bracket and annotated source paragraphs carry a pilcrow.
Thumbnail placeholders, toolbar drags and overflowing command results each use one lazy motif.
Each of the six rows has its own implementation commit.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Row B mentions 12 px and 8 px for the bracket | Used 8 px of a 12 px gutter and compensated the opposite margin by 3 px | This preserves the original line breaks while moving the text exactly 3 px |
| Test overlap against 30% of the annotation area | For zero-area sticky notes only, match an anchor strictly inside the paragraph | A point has no area. Boundary contacts stay unmarked |
| Replace the existing bottom gradient in the palette | Kept the top shade and used the existing shared bottom-overflow hook on the results list | The palette had only a top shade. The new 48 px band sits above the footer, including when the footer is hidden |
| Browser on port 5173 | Chromium against the Vite app on port 5189 | Isolate the worktree during parallel verification |
| Mark annotated bilingual paragraphs with a pilcrow in the margin | The pilcrow sits in a first-line indent that every source paragraph reserves, marked or not | Keeping the space reserved makes toggling the mark 0 CLS. The steady indent also reads as a classical paragraph indent, so this was kept after review as an intentional deviation |

## Open questions

None. The paragraph extractor uses rotation zero. Annotation rectangles are stored as fractions of the same unrotated page. Filtering uses document ID and page number before checking individual highlight and note rectangles.

## Sizes

Raw bytes against c1ab171. No new chunks. CORE_ASSETS membership unchanged at 36. Neither the entry nor its module preloads contain the new tiles.

| Asset | Before | After |
| --- | ---: | ---: |
| Entry JS | 216345 | 216354 |
| Entry CSS | 124938 | 124938 |
| Ornaments CSS | 8672 | 8672 |
| LeftSidebar JS / CSS | 15849 / 4831 | 16128 / 5591 |
| RightInspector JS / CSS | 39236 / 15218 | 40975 / 15889 |
| ToolbarCustomizeTray JS / CSS | 7963 / 5543 | 7991 / 6222 |
| CommandPalette JS / CSS | 8529 / 3006 | 8617 / 4310 |

## Layout shift

Chromium at 1440 × 900, DPR 1. Observations include shifts after input.

| Interaction | CLS total |
| --- | ---: |
| Open a thread with one or three exchanges | 0 |
| Display short and long quotes | 0 |
| Show bilingual paragraphs, toggle the marker | 0 |
| Thumbnail placeholder to canvas | 0 |
| Start dragging, return to original place | 0 |
| Open palette, search for a, scroll to bottom | 0 |

For comparison, injecting two more exchanges directly into a visible thread moved the follow-up form (0.007763 with separators, 0.006600 without). A real toolbar reorder moved an editor cell by 0.00003951 with or without the grid. Filtering to the single Customize toolbar command before opening the tray resized the existing palette (0.008574 with or without the shade). These measurements are separate from the appearance and removal of the motifs.

One and three exchanges produced zero and two 40 × 8 drawings. Quote text started at x = 1163 instead of 1160, with identical line breaks. The 8 px brackets matched the 32 and 72 px quotes, with non-scaling 1.5 px strokes. Only the highlighted paragraph carried the 10 × 15 pilcrow across all four quarter turns.

The thumbnail placeholder disappeared on render. The stationary 16 px grid changed opacity from 0 to 1 and back. The 638 × 48 halftone flipped vertically and disappeared after scrolling 121 px to the end. All three motifs disappeared under increased contrast and forced colors. The hit audit flagged existing controls including the page number and document tab. No controls added.

## Tests

New file `tests/phase21PanelDetails.test.tsx`

- separates only subsequent user turns with a decorative dinkus
- stretches a fixed-stroke bracket beside each saved quote
- matches at least 30% of any highlight rect on the same page, excluding edge contacts
- matches only interior note anchors and compares rotated highlights in unrotated page space
- keeps type lines until the thumbnail finishes and uses a file icon on failure
- shows the dot grid only during a drag from the tray or the toolbar
- shows flipped halftone dots only when the palette has more results below

No older tests changed. Replaced an unsupported Promise helper in the thumbnail test and marked the quote compensation as optical for the spacing audit. Type checking and production build passed. Three consecutive full runs passed with 106 files and 1464 tests each. The spacing audit found 38 off-grid values and zero unmarked declarations.

## Temporary edits for evidence

The final captures served the bundled DM Sans and Newsreader fonts from local dependencies through Playwright because the development server restricted the linked dependency path.

External Playwright scripts generated a PDF, seeded preferences and sample annotations, supplied study turns, delayed thumbnail rendering and exercised the real drag and palette actions. Compared quotes against pre-WP9 code, injected turns with and without separators and suppressed the grid for a control drag. No temporary scripts or fixture changes committed.

## Evidence index

- `bilingual-pilcrow--sepia--zh.png` — Bilingual pilcrow, sepia, zh
- `notes-bracket--dark--en.png` — Notes bracket, dark, en
- `notes-bracket--light--en.png` — Notes bracket, light, en
- `palette-shade--light--en.png` — Palette shade, light, en
- `thread-dinkus--light--en.png` — Thread dinkus, light, en
- `thumbs-placeholder--light--en.png` — Thumbs placeholder, light, en
- `tray-drag--dark--en.png` — Tray drag, dark, en
