# Phase 22 · Learn what you read · design assets

> **Status: implemented in v0.13.0 (2026-12-14).** See [brief.md](brief.md) for the binding implementation rulings and [resolutions/22-phase22-resolution.md](../../resolutions/22-phase22-resolution.md) for the implementation summary, verification results and frozen contracts.

Every icon, glyph, drawing, token, component style and motion that Phase 22 needs, drawn and specified ahead of
implementation. The plan is [plans/22-phase22-learn-what-you-read.md](../../plans/22-phase22-learn-what-you-read.md);
work items W0–W5 below refer to it. Rules come from [design/STYLE_GUIDE.md](../STYLE_GUIDE.md) (§7 icons, §9
illustration, §12 motion, §14 contrast, §16 assets) and the Phase 16–18 kits. Nothing here ships as is: files are
either exported by a script or folded into the named `src/` file during integration.

**Implementing it:** read [brief.md](brief.md) first. It turns the plan and this kit into work orders
([work-orders.md](work-orders.md)), and its rulings (§2) settle where the plan and the kit disagree.

**Open the board:** start the `phase17-board` preview (repository root on port 5299), then go to
<http://127.0.0.1:5299/design/phase22/mockups/index.html>. It shows Paper, Sepia and Dark side by side, using the
real `tokens.css`, `motion.css`, `ReviewDeck.css` and `EmptyIllustrations.css`. The header toggles are **Slow ×4**
(stretches the motion tokens so you can judge easing) and **Reduced motion** (sets `html[data-motion="reduced"]`).
Use the Replay buttons to run each motion again.

## 1. Contents

```
design/phase22/
├── README.md                     this file
├── manifest.json                 machine-readable list: file → src/ target, work item, placement
├── icons/
│   ├── icons.mjs                 source: 6 lucide IconNodes with zh/en names and uses
│   ├── svg/*.svg                 generated, one per icon
│   └── LexiIconsPhase22.tsx      generated, createLucideIcon exports to append to src/components/icons/index.tsx
├── assets/
│   ├── glyphs/                   context-primary, known-tick, thumb-cut, level-rule
│   ├── artwork/                  empty-glossary, spot-known-words, spot-words-first (160 × 120)
│   └── animated/                 anim-words-first, anim-known-tick (embedded motion CSS)
├── tokens/
│   ├── phase22.next.css          interface tokens per theme, page-mark tokens per paper mode, high contrast
│   ├── contrast.md / .json       generated contrast report (47 pairs, all pass)
├── motion/
│   ├── phase22.next.css          every Phase 22 animation, with reduced-motion fallbacks
│   └── existing-keyframes.board.css   board-only copies of ink-stroke, float-rise/away, m-draw (don't ship)
├── components/
│   ├── word-marks.next.css       suggested-word underline + gloss, glossary-term underline, known tick
│   ├── cloze.next.css            cloze face, gap, typed answer, verdict, context chips
│   ├── thumb-index.next.css      A–Z jump bar with the sliding clay cut
│   ├── level-rule.next.css       reading-level row in Document details
│   └── glossary.next.css         glossary rows, letter headings, inline edit, term peek
├── mockups/                      review board (index.html, board.css, board.js)
├── tools/
│   ├── build-icons.mjs           icons.mjs → svg/ + LexiIconsPhase22.tsx
│   ├── build-assets.py           draws assets/ (edit art here, not in the SVGs)
│   ├── contrast.py               checks every Phase 22 colour pair; fails on a miss
│   └── export-to-app.mjs         cleans art for src/ (preview into export/ by default)
└── export/                       generated preview of what --to-app would write
```

Regenerate after any change, from the repository root:

```bash
node design/phase22/tools/build-icons.mjs
```

```bash
python3 design/phase22/tools/build-assets.py
```

```bash
python3 design/phase22/tools/contrast.py
```

```bash
node design/phase22/tools/export-to-app.mjs
```

## 2. Assets

### 2.1 Icons (24 grid, stroke 1.75, round caps and joins, no fills)

| Icon | File | Where it appears | Notes |
| --- | --- | --- | --- |
| `Cloze` 挖空卡 | `icons/svg/cloze.svg` | Review deck: the face indicator on cloze cards. Settings › Vocabulary › “Type the answer on cloze cards” | A line with a gap box. |
| `WordContexts` 语境 | `icons/svg/word-contexts.svg` | Card detail “Seen in N places”; the palette command for a word’s contexts | Two stacked sentences; the front one has a gap between two words. |
| `GlossSuggest` 建议注音 | `icons/svg/gloss-suggest.svg` | The palette toggle “Suggested glosses”; Settings › Vocabulary › Glosses | Phase 16 `InlineGloss` letter with a dashed underline, which is how suggested words are marked on the page. Marks above the letter read as an umlaut at 16px, so they were dropped. |
| `WordKnown` 我认识 | `icons/svg/word-known.svg` | Lookup popover footer “I know this (K)”; Settings › Vocabulary › Known words | Lines of text with a tick. |
| `ReadingLevel` 阅读难度 | `icons/svg/reading-level.svg` | Document details “Reading level”; Settings › Vocabulary › Reading level | A rule with end ticks and a marker on a stem. |
| `Glossary` 术语表 | `icons/svg/glossary.svg` | Selection popover “Add to glossary”; palette “Open glossary”; the empty-state button | lucide Book outline with index rows. No letters. |

Use: append the exports from `LexiIconsPhase22.tsx` to `src/components/icons/index.tsx`, then import them like
any lucide icon. Sizes: `--icon-sm` (16) in menus and chips, `--icon-md` (20) in toolbars. Colour is always
`currentColor`. Sparkles stays reserved for AI content: don't use it on suggested glosses, because those come from
word frequency, not from a model.

### 2.2 Glyphs (small marks inside components)

| Glyph | File · size | Placement | Behaviour |
| --- | --- | --- | --- |
| Main-context ribbon | `glyphs/context-primary.svg` · 10 × 14 | Before the chip text of the sentence chosen as a word’s main context: card back and card detail. **Replaces the “small star glyph” in the plan**, since the style guide bans stars. | Static. Colour `--context-primary-ink`. The chip itself carries `aria-label="Main context: …"`; the glyph is `aria-hidden`. |
| Pencil tick | `glyphs/known-tick.svg` · 16 × 12 | Inline in the page overlay at the word’s right edge (2px gap), vertically centred, after **I know this**. | Drawn with `.known-tick` motion (§3), then removed. Never persistent: known words simply stop getting suggestions. |
| Thumb cut | `glyphs/thumb-cut.svg` · 20 × 28 | Reference only. The jump bar is built in CSS from the same geometry (`components/thumb-index.next.css`). | — |
| Level rule | `glyphs/level-rule.svg` · 160 × 24 | Reference only, drawn at 97 %. Built in CSS (`components/level-rule.next.css`). | — |

### 2.3 Artwork (margin drawings, 160 × 120, 1.5px line, one clay touch, ground shadow)

| Drawing | Placement | Size in app | Notes |
| --- | --- | --- | --- |
| `empty-glossary` | Outline › Glossary with no terms, inside the Phase 17 `<EmptyState>`. Body: “Terms you add or that the document defines appear here.” Action: **Add a term** (icon `Glossary`). | 132 × 99 (the `<Illustration>` default) | A back-of-book index page with one clay index tab. 11 strokes. Exported as JSX (`EmptyGlossaryIllustration`). |
| `spot-known-words` | Settings › Vocabulary, at the top of the Known words group; also the known-words import summary. | 120 × 90 | Index cards with words ticked off; the first tick is clay. 9 strokes. |
| `spot-words-first` | Preview mode (W5) intro card. | 160 × 120 | A page with three dotted-underlined words; the clay one is lifted onto a slip. 12 strokes. |

Placement rules (style guide §9): at most one drawing per view, never on the PDF page, never in a list row,
always `aria-hidden` with the meaning in adjacent text.

### 2.4 Animated

| File | Trigger | Timing | Reduced motion |
| --- | --- | --- | --- |
| `anim-words-first.svg` → `art/words-first.svg` | The preview mode end card appears. Once per session. | Page `m-fade` (--i 0) → lines `m-grow-x` (--i 1–3) → underlines (--i 4) → dotted link `m-fade` (--i 5) → slip `m-slide` from −14px (--i 6). About 840 ms. | Finished drawing at once. |
| `anim-known-tick.svg` | Standalone demo of the in-app tick (the app animates the inline glyph with CSS; this file isn't exported). | `m-draw` `--dur-3`. | Finished tick. |

## 3. Motion

All motion lives in `motion/phase22.next.css`. It uses tokens only (no literal durations or curves) and animates
only opacity, transform and clip-path, plus `stroke-dashoffset` on the 16px tick. Every effect plays once, on a
cause. Exits use `--ease-exit` at `--dur-x × --exit-factor`. The reduced-motion block repeats each selector behind
`html[data-motion="reduced"]`, and behind `html:not([data-motion="full"])` inside the system media query, which is
the ReviewDeck pattern, so it always wins on specificity. In it, enter effects don't run, and leave effects end
hidden at once while the component removes the node immediately.

| Motion | Selector | Trigger | Duration · easing · delay | Reduced |
| --- | --- | --- | --- | --- |
| Cloze reveal: word | `.cloze-gap[data-revealed] .cloze-fill` | Show answer (Space) | `ink-stroke` (clip left → right) · `--dur-3` · `--ease-enter` | Appears |
| Cloze reveal: meaning | `.cloze-meaning` | Same | rise 6px + fade · `--dur-3` · `--ease-enter` · delay `--stagger × 2` | Appears |
| Typed-answer verdict | `.review-grade.cloze-verdict::after` | Enter in the answer field | scaleX 0 → 1 from the left · `--dur-2` · `--ease-enter` | Shown |
| Another sentence | `.cloze-sentence[data-state]` | C on a card with ≥ 2 contexts | out: fade · `--dur-2 × exit` · `--ease-exit`; in: fade · `--dur-2` · `--ease-standard`. The gap doesn’t travel. | Swaps |
| Context chip removed | `.context-chip[data-state="leaving"]` | × on a context | `float-away` · `--dur-2 × exit` · `--ease-exit`; remove on `animationend` | Removed |
| Thumb cut follows scroll | `.thumb-index-current` | List scroll crosses a letter group | **transition** transform · `--dur-2` · `--ease-standard` (retargets mid-way) | Jumps |
| Suggested glosses appear | `.gloss-suggest[data-state="entering"]` | The page’s marks are ready | fade · `--dur-3` · `--ease-standard`. All at once, no stagger. | Shown |
| I know this | `.gloss-suggest[data-state="known"]`, `.word-mark[data-state="known"]`, `.known-tick` | K, or the popover button | tick `m-draw` `--dur-3` `--ease-enter` → hold `--dur-3` → gloss, underline and tick fade `--dur-3 × exit` `--ease-exit`. About 650 ms. Other instances of the word on the page fade on the same beat. | Gone at once |
| Reading-level marker | `.level-marker[data-animate]` | Document details opens; once per document per session | translateX 0 → estimate · `--dur-4` · `--ease-enter` | At its place |
| Term peek | `.term-peek` | Hover a term for 300 ms, or Enter in the glossary | `float-rise` · `--dur-2` · `--ease-enter`; leaves with `float-away` | Appears |
| Glossary edit / outdated note | `.glossary-row[data-editing] .glossary-field`, `.glossary-outdated` | Edit; source passage changed | fade · `--dur-2` / `--dur-3` · `--ease-standard` | Shown |
| Detected terms appear | `.term-mark[data-state="entering"]` | G turns terms on | fade · `--dur-3`, with the page’s other marks | Shown |
| Preview card change | `.preview-card[data-state="entering"]` | Next/previous in preview mode | rise 6px + fade · `--dur-3` · `--ease-enter` | Appears |

Reused, not redefined: `ink-stroke` (annotations.css), `float-rise` and `float-away` (app.css), and `m-draw`
(ornaments.css). The board loads copies from `motion/existing-keyframes.board.css`; never copy that file into
`src/`.

## 4. Tokens and contrast

`tokens/phase22.next.css` adds two families of tokens.

- **Interface tokens on `.app-shell`, per theme:** `--gloss-suggest-*`, `--cloze-*`, `--context-*`,
  `--thumb-*`, `--level-*` and `--known-tick-ink`. Most alias existing tokens. Two new values: the suggested-chip
  fill (92 % of `--raised`), and `--cloze-hint-ink`, which is `--muted` in Dark because `--quiet` on `--raised`
  measures 4.46:1 there.
- **Page-mark tokens on `[data-paper]`, per paper mode:** `--mark-suggest-underline` (1px dotted) and
  `--mark-term-underline` (1px dashed, one step darker). They are tuned per paper the same way
  `--page-mark-accent` is.

`python3 design/phase22/tools/contrast.py` checks 47 pairs: text needs 4.5:1, and marks that carry meaning
(underlines, the gap rule, the current thumb cut, the level marker) need 3:1. All pass; the report is in
`tokens/contrast.md`. High-contrast and forced-colours overrides are at the end of the token file. If you change
a value, change it in both files.

## 5. Components (where the CSS goes, and what the markup is)

Each `components/*.next.css` file opens with its integration target and markup. In short:

- **Word marks (W0, W3, W4) → `annotations.css`.** Marks are absolutely positioned boxes in the page overlay, one
  per word rect from the page text model. The suggested gloss reuses `.gloss-chip` with `.gloss-suggest`: no
  border, serif, `--gloss-suggest-ink`, opacity × .85. Saved words keep the existing chip unchanged and always
  win over a suggestion. Term underlines appear only under `[data-terms="on"]`, which **G** toggles; the hit area
  extends 4px above and below the word, for the peek.
- **Cloze (W2) → `ReviewDeck.css`.** The hidden word sits inside the gap with `visibility: hidden`, so the gap
  is exactly the word’s width without any measuring, and the word can’t be read aloud, found or selected before
  the reveal. Reveal by adding `data-revealed` to `.cloze-gap`. The hint (“p · 10 letters”) is sans
  `--text-xs`; the sentence is serif `--text-xl`.
- **Thumb index (W2) → `RightInspector.css`.** Use letter groups (A–C … V–Z) when 26 cuts of 24px don’t fit,
  and hide the bar for lists under 30 words. Groups with no words are `disabled`. The current group gets
  `aria-current="true"`, and the clay cut moves with `--cut-y`. On touch, each cut grows to 44px tall.
- **Reading level (W3) → `RightInspector.css`.** The band word and percentage carry the meaning. The 120px rule
  runs from 85 % to 100 %, with ticks at 95 and 98. Marker x = (clamp(85, v, 100) − 85) / 15 × 120px. With
  fewer than 300 recognised words the rule is dotted and has no marker.
- **Glossary (W4) → new `layout/glossary.css`.** Rows read like a back-of-book index: serif term, sans
  definition, page refs on the right, letter headings. Editing is inline (Enter saves, Esc cancels). The empty
  state uses `<EmptyState>` with `EmptyGlossaryIllustration`. The term peek is a 280px card at `--z-float`.

## 6. Integration checklist (per work item)

1. **W0 / W1:** no new art. `WordContexts` is used in card detail once contexts exist.
2. **W2:** append the `Cloze` and `WordContexts` icons. Fold `cloze.next.css` into `ReviewDeck.css` and
   `thumb-index.next.css` into `RightInspector.css`. Export `context-primary.svg`. Add the cloze, chip and thumb
   tokens and motions.
3. **W3:** add the `GlossSuggest`, `WordKnown` and `ReadingLevel` icons. Fold `word-marks.next.css` into
   `annotations.css` and `level-rule.next.css` into `RightInspector.css`. Export `known-tick.svg` and
   `spot-known-words.svg`. Add the page-mark tokens.
4. **W4:** add the `Glossary` icon, the new `glossary.css`, the term underline and `EmptyGlossaryIllustration`.
5. **W5:** export `spot-words-first.svg` and `words-first.svg`; add the preview-card motion.
6. After each step, run `npm test`. `tests/phase15MotionTokens.test.ts` rejects literal durations, and
   everything here uses tokens. Also check the board against the running app in all three themes.

## 7. Design decisions made while drawing

- **The star became a ribbon notch.** The plan’s “small star glyph” for the main context breaks the no-stars
  rule; the plan has been updated.
- **No measuring for the cloze gap.** The plan said to size the gap from the hidden word. Keeping the word in the
  gap with `visibility: hidden` gives the same width with no JavaScript, and survives font loading and zoom.
- **Suggested glosses get no AI mark and no clay.** They are quieter than saved glosses on every axis: muted ink,
  no border, 85 % opacity and a dotted underline. Clay stays the sign of something the reader did.
- **Known words leave no trace on the page.** The tick confirms the action and then goes away; the result is
  simply fewer suggestions.
- **Terms use dashes, suggestions use dots.** The two can appear on the same page, so they must differ by more
  than colour (style guide §14).

## 8. Not in this kit

`copy/strings.md` (every new string) was written with the implementation brief. The test corpora
(`corpus/sentences.txt`, `corpus/terms.txt`) are written with the code, by WP2 and WP5. Speech and sound are excluded by owner decision. Android is on hold.
