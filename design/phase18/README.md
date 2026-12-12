# Phase 18 design kit: ornament, motion and hit targets

These are visual assets for review, prepared **before** any implementation, the same way as Phase 17.
Nothing here is imported by the app directly. **Implemented in v0.9:** `tools/export-to-app.mjs` copies the art the app uses into `src/components/ornaments/`; see [the plan](../../plans/18-phase18-ornament-motion-and-hit-targets.md) and [the resolution](../../resolutions/18-phase18-resolution.md).

See [Phase 21 §3](../phase21/README.md#3-disposition-of-every-phase-18-asset) for the disposition of all 80 assets in v0.12.0.

## The idea in one line

LexiPDF is a reading desk, so its ornament is borrowed from the **book and print trade**: endpapers, ruled paper, contents-page dot leaders, section rules, a colophon, bookplate corners, printer's crop marks and the pencil bracket a reader puts in a margin. Each motif goes on a surface that already exists and marks a moment that already happens (a first visit, a section, the end of a document, a file arriving). Nothing adds a panel or a control.

Motion follows the same rule: things **draw themselves once**, when there is a reason, from the Phase 15 tokens. Only loading and syncing loop.

## What's here and where it goes

| Path | What it is | Used by |
| --- | --- | --- |
| `assets/patterns/` | 9 pattern tiles as **alpha masks** (black on transparent): endpaper lattice, folded corners, engraved waves, ruled lines, dot grid, hatch, lines of type, deckle edge, dot leaders. One tile serves every theme. | Welcome desk, empty states, drop zone, toolbar tray, outline, skeletons, occasion cards |
| `tokens/motifs.next.css` | The tiles as data-URI tokens (`--motif-*`), plus `--motif-ink` / `--motif-ink-strong` per theme and `--ornament-ink` / `--ornament-accent`. Off in high contrast and forced colours. **Generated**: `node design/phase18/tools/build-motif-tokens.mjs`. | Fold into `src/styles/tokens.css` |
| `assets/ornaments/` | 9 ornaments: lozenge rule, leaf colophon, Oxford rule, dinkus, bookplate corner, crop marks, margin bracket, index tabs, page mark. `currentColor` plus one clay touch via `--ornament-accent`. | Section breaks, settings headings, end of document, occasion cards, drop zone, notes |
| `assets/artwork/` | A 640 × 320 hero (the reading desk: lamp, papers, ribbon, ruler, pencil) and 9 spot drawings at 160 × 120: reading lamp, reading ruler, parallel text, sync, local first, drop a PDF, finished, vocabulary, no recent documents. Same "margin drawing" rules and variables as the Phase 17 empty states. | Welcome desk on wide windows, settings panes, onboarding, empty states, docs and store art |
| `assets/animated/` | 11 self-contained animated SVGs: sheet draws itself, ribbon drop, lamp on, papers settle, finished, drop target, rule unfurls, colophon unfurls, check (24 grid), and two permitted loops (writing = loading, travelling seed = syncing). **Generated**: `python3 design/phase18/tools/build-animated.py`. | See "Animated" on the board for the trigger of each |
| `motion/ornaments.next.css` | The shared motion vocabulary (`.m-draw`, `.m-rise`, `.m-fade`, `.m-grow-x/y`, `.m-drop`, `.m-settle`, `.m-pop`, `.m-light`, `.m-converge`, `.m-loop-write`, `.m-loop-travel`), embedded in every animated SVG. | Fold into `src/styles/motion.css` |
| `hit-targets/audit.md` | Measured audit of undersized controls: **21 findings**, 5 at P1, with code locations and a proposed sizing rule. | A follow-up PR |
| `tokens/hit-targets.next.css` | `--hit-min` (32, 44 on touch), `--control-min`, `--close-min`, the invisible `.hit` extension, and each audit fix as it would read in app CSS. | Fold into `tokens.css` and `app.css` |
| `tools/hit-audit.js` | Console snippet that lists and outlines every control under the target; rerun it after the fixes. | QA |
| `mockups/` | Review board: every pattern, ornament, artwork and animation in Paper, Sepia and Dark; six applied compositions; the five P1 hit-target fixes before and after. | Design review |

## Set 2: a richer vocabulary

Added after the first review, in the same rules. Everything is on the board, marked **new**, plus six more applied compositions.

| Kind | Added | Where they go |
| --- | --- | --- |
| Patterns (9) | Laid paper, bookcloth, scallop endpaper, manuscript diaper, crosshatch, key border, vine trail, bead and reel, halftone fade | Settings and About backgrounds, the frame, wide welcome edges, chapter cards, deep wells, occasion-card borders, the goal band, footers, scroll shades |
| Ornaments (10) | Vine tailpiece, corner flourish, ribbon banner, wax seal, chapter medallion, spine label, quote mark, pilcrow, thumb index, ruler scale | End of a long document, What's new and About, milestones, finished and verified, chapter numbers, titles and counts, pull quotes, parallel text, vocabulary A to Z, zoom and ruler settings |
| Scenes (5) | Library shelf and night-reading heroes (640 wide); onboarding trio: read, annotate, learn (320 × 200) | Welcome on wide windows and in Dark; the first visit; the sample document's cover |
| Spots (7) | Focus mode, auto-scroll, split view, backup, can't open (torn and taped), eye rest, reading time | Settings panes, empty and error states, the eye-rest card, the session card |
| Animations (10) | Desk assembles (the hero, about 920ms), shelf arranges, vine grows, key border draws, banner unfurls, seal pressed, medallion, highlight sweep, search sweep, split opens | First wide welcome, the library, end of document, What's new, milestones, finished, chapter cards, onboarding, search, split windows |

Two keyframes joined the vocabulary: `.m-slide` (from `--fx`, `--fy`) and `.m-press` (a seal set down). The motif tokens now hold 18 tiles, about 8.6 kB, which makes the lazy-chunk note below more important.

The kit now holds 80 SVGs: 18 patterns, 19 ornaments, 22 drawings and scenes, and 21 animations (2 of them loops).

## Opening the review board

The board links the real `src/styles/tokens.css`, `motion.css` and the local fonts, so serve the **repository root**:

```bash
python3 -m http.server 5299 --bind 127.0.0.1
```

Then open `http://127.0.0.1:5299/design/phase18/mockups/`. In the Claude desktop app this is the saved `phase17-board` server. The header has **Inspect motifs ×4** (shows the pattern geometry, which is meant to be nearly invisible) and **Reduced motion** (checks the fallback). Each animated card and the Applied section have **Replay**.

## Rules this kit keeps (and the two it asks to add)

Kept from the style guide: warm neutrals and clay only (§0.1–3); one clay touch per drawing (§9.1); no stars, asterisks or sparkles, which mean AI (§7.2); radii from the scale; no sound (§12.2.5); opacity and transform motion within `--dur-4` per step, entering from `--ease-enter`, with a reduced-motion fallback (§12); grain and motifs off in high contrast and forced colours (§15).

Proposed additions, to be written into the style guide when this is approved:

1. **§9.7 Motifs and ornaments.** Patterns are alpha masks painted with `--motif-ink` (fields, about 7%) or `--motif-ink-strong` (lines, about 14%), never on the PDF, never behind body text, never animated, invisible in a 50% screenshot. At most **one motif per view**; ornaments mark structure (a section, an end, an occasion), never fill space.
2. **§12.2 rule 1, exception.** `stroke-dashoffset` may animate for line drawing on small inline SVG (≤ 640 × 320), as the existing ink-area frame already does. A whole sequence finishes within about 900ms, and every keyframe animates *from* the hidden state so removing the animation leaves the finished art.
3. **§4.4 hit targets.** Every control is at least 32 × 32 to a fine pointer and 44 × 44 to touch; visual size may be smaller where density needs it, with the hit area extended invisibly (see `hit-targets/audit.md`).

## Notes for implementation

- **CSS budget.** The entry CSS is at 132,963 of its 133,000-byte ratchet (`tests/phase17Details.test.tsx`). The motif tokens add about 8.6 kB (18 tiles), so they and the ornament motion must load with the lazy chunks that use them (as `EmptyIllustrations` does), or the ratchet must move toward the plan's 136.7 kB ceiling with a recorded reason.
- **Motion guards.** `tests/phase15MotionTokens.test.ts` rejects curves and sub-second durations outside `motion.css`: the `var(…, fallback)` values in `ornaments.next.css` exist only for the standalone files and must be dropped when the rules move into `motion.css`.
- **Colour guards.** Hex fallbacks inside the SVGs (`#c0603c`, `#fdfcf9`) are for standalone viewing; inline art in the app uses the variables, set on the container as with `.illustrated-empty`.
- **IDs.** A few ornaments use gradient or clip-path IDs. When the same SVG is inlined more than once, give each instance unique IDs (React `useId`) so a hidden copy never breaks a visible one.
- **Hit areas** use `::before`, because `.icon-button[aria-pressed]::after` already draws the clay "on" bar. Check for `overflow: hidden` ancestors in the tab bar and page pill before relying on the extension.

## Regenerating

```bash
python3 design/phase18/tools/build-animated.py
```

```bash
node design/phase18/tools/build-motif-tokens.mjs
```

```bash
node design/phase18/tools/export-to-app.mjs
```

Every SVG here parses with `xmllint --noout` and renders with `rsvg-convert`.
