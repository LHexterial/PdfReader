# LexiPDF UI style guide and visual design specification

**Version** 2.3 · 2026-12-28 · covers Phase 33 (the study sheet)
**For:** designers, illustrators, front-end contributors and AI agents creating LexiPDF interfaces or visual assets.
**Language:** English. All interface copy is bilingual (English and Simplified Chinese); §13 has the rules.
**Shareable copy:** the "LexiPDF Design System" artifact (https://claude.ai/artifact/FPHvZCQMjBct8WLXHXb52T) holds this guide plus the tokens, fonts, logo, icons and illustrations in browsable form. It is private until you share it; keep it in step when this file changes.

> **If you are an AI agent or new to the project, read §0 (the quick rules), the section for your task, and §17 (definition of done).**
> When this guide and the code disagree, the code wins: `src/styles/tokens.css` and `src/styles/motion.css` are the source of truth for every value. Report the mismatch rather than guessing.

---

## Contents

0. [Quick rules](#0-quick-rules)
1. [Brand essence and design principles](#1-brand-essence-and-design-principles)
2. [Color](#2-color)
3. [Typography](#3-typography)
4. [Layout, spacing and sizing](#4-layout-spacing-and-sizing)
5. [Shape and radius](#5-shape-and-radius)
6. [Elevation, depth and materials](#6-elevation-depth-and-materials)
7. [Iconography](#7-iconography)
8. [Logo and app icon](#8-logo-and-app-icon)
9. [Illustration, artwork and texture](#9-illustration-artwork-and-texture)
10. [Components](#10-components)
11. [States and interaction](#11-states-and-interaction)
12. [Motion](#12-motion)
13. [Writing and copy (bilingual)](#13-writing-and-copy-bilingual)
14. [Accessibility](#14-accessibility)
15. [Themes, paper modes and system preferences](#15-themes-paper-modes-and-system-preferences)
16. [Asset production and file conventions](#16-asset-production-and-file-conventions)
17. [Hand-off brief, review checklist and definition of done](#17-hand-off-brief-review-checklist-and-definition-of-done)
18. [Reference index](#18-reference-index)

---

## 0. Quick rules

The twenty rules that catch most mistakes. Every one is explained later.

| # | Do | Don't |
| --- | --- | --- |
| 1 | Use **warm** neutrals (hue 40–50°, a touch of yellow) | Use cool or blue-grey greys, or pure `#000` / `#fff` for interface surfaces |
| 2 | Use **clay** (`#c0603c` family) as the **only** accent | Add a second accent hue (blue links, green success, purple AI…) |
| 3 | Keep clay to **small areas**: the primary button, the active state, focus, progress, links | Fill large areas with clay. A big clay block on screen is a defect |
| 4 | **Serif** (Newsreader) for content: document names, greetings, translations, AI answers | Serif on buttons, menus, labels or numbers |
| 5 | **Sans** (DM Sans) for controls, labels, menus, numbers | Any other typeface. No system-UI stand-ins in mockups |
| 6 | Weights **420** and **560** (sans), **400** and **500** (serif) | Bold (≥ 600) anywhere in the interface |
| 7 | Minimum text size **12px** | 10–11px text, even in badges (a test rejects font sizes outside the token scale) |
| 8 | Radii from the scale: **4 · 8 · 12 · 16 · 24 · full** | Other radii. PDF pages are always **square** |
| 9 | Spacing on the **4px grid** | Odd spacings (5, 7, 13px…) in new designs |
| 10 | Hairlines (`--line`) for most separation; shadows only for things that **float** | Heavy borders, or shadows on everything |
| 11 | Warm-tinted shadows in light mode (`rgb(40 30 20 / …)`) | Neutral black shadows on ivory |
| 12 | Icons: lucide style, **24 grid, 1.75 stroke, round caps**, outline only | Filled, duotone, emoji or 3D icons |
| 13 | **Sparkles** only for AI-generated content | Sparkles for "magic", new features or decoration |
| 14 | One light source, from above | Inconsistent highlights, inner glows, neon |
| 15 | Motion: opacity and transform only, ≤ 360ms, with a reduced-motion fallback | Bouncy or looping decoration, parallax, page curls, **any sound** |
| 16 | Chinese: **no full stop (`。`) at the end** of a UI string; a space between CJK and Latin or digits | `第3页`, `翻译与AI`, `设置。` |
| 17 | English: sentence case, curly quotes (`’ “ ”`), `…` for commands that open a dialog | Title Case For Everything, straight quotes |
| 18 | Contrast: text ≥ 4.5:1, UI shapes and focus ≥ 3:1, in **all three themes** | Checking light mode only |
| 19 | Design **light, sepia and dark** together | Designing one theme and "inverting later" |
| 20 | Make it ours | Copying another product's look, and **never** Anthropic or Claude marks (sparkle or asterisk logos, their palette as a brand) |

---

## 1. Brand essence and design principles

### 1.1 What LexiPDF is

A **local-first PDF reader for close reading**, especially academic papers and bilingual (English ↔ Chinese) study. Documents never leave the device unless the reader turns on cloud sync or an AI provider. The product helps people read *slowly and well*: look up words, annotate, translate passages, follow references, keep their place.

### 1.2 Personality

| Is | Is not |
| --- | --- |
| Calm, quiet, unhurried | Busy, gamified, attention-seeking |
| Warm: ivory paper, lamplight, clay | Clinical white-and-blue "productivity" |
| Literate: book typography, good measure | Dashboard-like, data-dense |
| Precise: aligned, consistent, crafted details | Decorative for its own sake |
| Trustworthy: local, private, honest about AI | Hype-y ("magic", "supercharge") |

### 1.3 The guiding metaphor: a reading desk

The interface is **a desk with paper on it, lit by a lamp**. The PDF is the paper and the hero. Everything else is furniture that recedes: the frame, the shelf of tools, the inspector beside the page. When you need a visual idea, ask what it would be on a real reading desk: a sheet, an index tab, a ribbon bookmark, a margin note, a lamp, a ruler.

### 1.4 Design principles (in priority order)

1. **Content first.** The PDF, translations, AI answers and notes are the subject. Controls are ghost buttons, hairlines and low-contrast icons that come forward on hover.
2. **One accent, used sparingly.** Clay appears only on primary buttons, the current or active state, focus, progress and links.
3. **Warm neutrals.** Every grey leans slightly yellow: ivory paper in light, warm charcoal in dark. No blue-greys.
4. **Hairlines before shadows.** Separate with 1px (0.5px on dense screens) low-alpha warm lines. Shadows are for things that float.
5. **Serif speaks, sans works.** Serif for what you read, sans for what you operate.
6. **White space is order.** Remove a button rather than squeeze the spacing.
7. **Quiet motion, no sound.** Motion explains change. It never decorates. The app has no audio (a deliberate product decision).
8. **Accessible in every theme.** Contrast, focus and reduced motion are requirements, not polish.

---

## 2. Color

All colors are CSS custom properties. **Use the semantic tokens** (`--ink`, `--accent`…), never the hex values, in code. Hex values are given here so designers can reproduce them in design tools.

### 2.1 Primitive ramps (inputs to the semantic tokens; do not use directly in components)

**Warm grey**, from ivory to warm charcoal:

| Token | Hex | Token | Hex |
| --- | --- | --- | --- |
| `--warm-0` | `#fffdf9` | `--warm-60` | `#5c5852` |
| `--warm-10` | `#f6f4ee` | `--warm-70` | `#3b3935` |
| `--warm-20` | `#e8e4da` | `--warm-80` | `#2e2d2a` |
| `--warm-30` | `#d2cdc2` | `--warm-90` | `#1f1e1c` |
| `--warm-40` | `#a8a298` | `--warm-100` | `#141312` |
| `--warm-50` | `#827d75` | | |

**Clay**, the only accent hue:

| Token | Hex | Token | Hex |
| --- | --- | --- | --- |
| `--clay-10` | `#faf0ea` | `--clay-60` | `#c0603c` ← the brand clay |
| `--clay-20` | `#f4e6dd` | `--clay-70` | `#a24e2e` |
| `--clay-30` | `#ebc8b5` | `--clay-80` | `#7c3a21` |
| `--clay-40` | `#e79a7a` | `--clay-90` | `#3a2c25` |
| `--clay-50` | `#d9805c` | | |

### 2.2 Semantic tokens by theme

| Token | Role | Light ("Paper") | Sepia | Dark |
| --- | --- | --- | --- | --- |
| `--desk` | App background, the reading desk | `#f6f4ee` | `#ece4d3` | `#1f1e1c` |
| `--sidebar` | Sidebar and rail | `#efece4` | `#e5dcc8` | `#1a1917` |
| `--surface` | Quiet panels and cards | `#faf9f5` | `#f4eddf` | `#262523` |
| `--raised` | Popovers, menus, dialogs, pill | `#fffdf9` | `#faf5ea` | `#2e2d2a` |
| `--toolbar` | Frosted bars (94% alpha) | `rgb(246 244 238 / .94)` | `rgb(236 228 211 / .94)` | `rgb(31 30 28 / .94)` |
| `--inset` | Recessed fields | `#f1eee7` | `#e9e0cc` | `#1b1a18` |
| `--line` | Hairline dividers | `rgb(70 55 35 / .12)` | `rgb(90 60 25 / .14)` | `rgb(255 245 230 / .10)` |
| `--strong-line` | Input borders, emphasized dividers | `rgb(70 55 35 / .20)` | `rgb(90 60 25 / .24)` | `rgb(255 245 230 / .18)` |
| `--hover` | Hover fill | `rgb(70 55 35 / .06)` | `rgb(90 60 25 / .07)` | `rgb(255 245 230 / .06)` |
| `--ink` | Primary text | `#1f1d1a` | `#2f261c` | `#ece9e2` |
| `--muted` | Secondary text, idle icons | `#5c5852` | `#5f5242` | `#b5b0a7` |
| `--quiet` | Tertiary text, hints, disabled labels | `#736e67` | `#6e604e` | `#97928a` |
| `--accent` | Clay for marks, indicators, focus | `#c0603c` | `#a8542f` | `#d9805c` |
| `--accent-ink` | Clay text and icons on light fills | `#a24e2e` | `#8c4425` | `#e79a7a` |
| `--accent-fill` | Soft clay background (selected, pressed) | `#f4e6dd` | `#eedac6` | `#3a2c25` |
| `--primary` | Primary button fill | `#b4573a` | `#96482a` | `#d9805c` |
| `--primary-hover` | Primary button hover | `#9d4a30` | `#823d23` | `#e3906d` |
| `--primary-text` | Label on the primary button | `#ffffff` | `#fffaf0` | `#1f1e1c` |
| `--focus-ring` | Keyboard focus ring | `#c0603c` | `#a8542f` | `#d9805c` |
| `--selection` | Text selection | `rgb(192 96 60 / .22)` | `rgb(168 84 47 / .24)` | `rgb(217 128 92 / .34)` |
| `--danger` / `--danger-ink` | Destructive actions, errors | `#b4321f` / `#9c2b1b` | (inherits light) | `#f07a62` / `#f6a08c` |
| `--paper` | Default PDF paper | `#ffffff` | — | — |

Notes:
- **Dark mode reverses the accent steps**: on charcoal, the lighter clays (`--clay-40`, `--clay-50`) carry text and marks, and the primary button has *dark* text.
- **There is no "success green" or "info blue".** Success is expressed with a clay check and wording; errors use `--danger`.
- The browser `theme-color` and the PWA manifest use `#f6f4ee` (light desk). Keep them in step if `--desk` ever changes.

### 2.3 How much accent

- At most **one solid clay area per view**: the primary button. Everything else that is clay is a line, a dot, a small mark or text.
- Clay marks *state* (active, current, focused, progress) or *the single most important action*. Never use it for decoration or emphasis in prose.
- If a screenshot squinted at 25% shows clay as a "blob", there is too much.

### 2.4 Content colors (not interface colors)

These belong to the *document*, are written into exported PDFs, and **must not be changed or reused as UI accents**:

| Annotation color | Hex (approx. of the PDF RGB) |
| --- | --- |
| Amber (default) | `#f0b847` |
| Mint | `#63bf96` |
| Sky | `#5cabdb` |
| Rose | `#e07a96` |
| Violet | `#a685d6` |

**As data, on the shelf (Phase 29):** a book shows up to three **page flags** in the highlight colours its reader used, most used first. The flag is `rgb(var(--annotation-rgb))` with an edge of 45% of the colour and 25% ink, so Amber stays visible on ivory. The counts are always in the tooltip and the accessible name too. This is the only place outside a document where these colours appear as shapes of their own.

Search highlights use warm yellows (`--pdf-match`, `--pdf-match-active`). Reading markers and ribbon bookmarks are clay, tuned per paper mode (§15).

### 2.5 Color don'ts

- Reserve surface effects for the frame grain (§9.4), the desk's top light and the clay button material.
- No transparency stacked over the PDF except highlights, selection and the lamp overlay.
- No new hues. If you think you need one, write down why and ask.

---

## 3. Typography

### 3.1 Families

| Role | Family | Fallbacks (as shipped) |
| --- | --- | --- |
| **Sans**, interface | **DM Sans** (variable, bundled as `DM Sans Variable`) | Inter, PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, -apple-system, Segoe UI, sans-serif |
| **Serif**, content | **Newsreader** (variable, bundled as `Newsreader Variable`) | Songti SC, Noto Serif SC, Georgia, serif |

Both are OFL fonts bundled locally (`@fontsource-variable`), so there are no web-font requests. Chinese text uses the system CJK fonts in the fallback list. In design tools, use DM Sans, Newsreader, and Noto Sans SC or Noto Serif SC for Chinese.

### 3.2 What gets which family

| Serif (Newsreader) | Sans (DM Sans) |
| --- | --- |
| Welcome greeting | Buttons, menus, tabs, labels |
| Document title in the top bar, recent-document names | Page numbers, zoom, counters, times |
| Translations, AI answers, word definitions | Settings, form fields, hints, tooltips |
| Dialog and section titles (settings pane headings) | Keyboard shortcuts |
| Sample text and quotes | Badges, status, toasts |

### 3.3 Type scale

| Token | Size / line height | Typical use |
| --- | --- | --- |
| `--text-xs` | 12 / 16 | Group labels, hints, tab labels, shortcuts |
| `--text-sm` | 13 / 18 | Secondary UI text, menu rows |
| `--text-md` | 14 / 20 | Default UI text, inputs |
| `--text-lg` | 16 / 26 | Reading-sized content in panels (answers, translations) |
| `--text-xl` | 20 / 28 | Panel and dialog titles |
| `--text-2xl` | 28 / 34 | Large headings |
| `--text-display` | 40 / 46 (32 / 38 under 640px) | Welcome greeting |

### 3.4 Weight, tracking, numerals

- **Weights**: sans `--weight-sans` **420** (regular) and `--weight-sans-strong` **560** (emphasis); serif `--weight-serif` **400** and `--weight-serif-strong` **500**. A test rejects any interface weight above 560.
- **Tracking**: display −0.015em (`--tracking-display`), titles −0.005em (`--tracking-title`), 12px group labels +0.02em (`--tracking-label`). Body text uses the default.
- **Numerals**: interface numbers are `tabular-nums lining-nums`, so the page pill doesn't change width between 9 and 10. Serif prose may use old-style figures.
- **Measure**: reading text in panels is at most **62ch** wide.
- **Italic** is for quotes and the original text in context; it is not for emphasis in UI.

### 3.5 Chinese and mixed text

- Put a space between CJK and Latin letters or digits: `翻译与 AI`, `第 3 页`, `按 Ctrl + K`.
- Use full-width punctuation in Chinese (`，：；？！（）`) and half-width digits.
- Titles that may wrap use `text-wrap: balance` plus `word-break: keep-all`, and the strings carry zero-width spaces (`​`) at phrase boundaries so Chinese never breaks mid-word: `早上好，​今天​读点什么？`
- Long file names are truncated **in the middle**, keeping the extension (`Attention-is-a…-v3-final.pdf`). The full name goes in the tooltip.

---

## 4. Layout, spacing and sizing

### 4.1 Spacing scale (4px base)

`--space-1` 4 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 · `--space-5` 20 · `--space-6` 24 · `--space-7` 32 · `--space-8` 40 · `--space-9` 48 · `--space-10` 64

Use 4–12px inside controls, 4–8px between related items, 12–16px between groups, 24–32px between sections and 32–64px for page-level margins.

The spacing ratchet allows **at most 40** off-grid pixel values in padding, margin, gap and inset across app styles. Add `/* optical */` beside each off-grid declaration and use a `--space-*` step everywhere else. Run `node design/phase19/tools/spacing-audit.mjs` to locate the exceptions. Use the stacking bands in §6.3 for layers that cross component boundaries.

### 4.2 Shell anatomy (desktop)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Top bar 52px:  [sidebar toggle] Document title (serif)   [‹ 3 / 12 ⌑ · 110% ›]   [theme][inspector][⋯] │
├──────────────────────────────────────────────────────────────────────────────┤
│ Buffer tabs 36px (when visible)                                  │
├────────┬───────────────────────────────────────────────────────┬────────────┤
│Sidebar │                Reading area (desk)                      │ Inspector  │
│260px   │                  ┌──────────┐                           │ 320px      │
│(240–420│                  │ PDF page │                           │ (280–600)  │
│) or    │                  │ (square) │                           │ floating   │
│52px    │                  └──────────┘                           │ card, 8px  │
│rail    │           ( annotation pill, bottom centre )             │ gap        │
└────────┴───────────────────────────────────────────────────────┴────────────┘
```

| Constant | Value |
| --- | --- |
| Top bar height | 52px (`--top-bar-height`) |
| Buffer tab bar | 36px on the regular desktop shell (`--tab-bar-height`) |
| Icon rail | 52px (`--rail-width`) |
| Sidebar | 260px default, resizable 240–420; on wide windows a card like the inspector, `--inspector-gap` 8px from the edges |
| Inspector | 320px default, resizable 280–600, `--inspector-gap` 8px from the edges |
| Welcome column | 720px (`--welcome-width`) |
| Settings dialog | 880px wide (`--settings-width`), 660px tall at most |
| Command palette | 640px wide, 14vh from the top |
| Small dialogs (password, confirm) | 390px |
| Menus | Minimums of 174px by default, 286px for the ⋯ menu and 224px for the theme menu |

### 4.3 Breakpoints and input modes

| Condition | What changes |
| --- | --- |
| `max-width: 640px` | Phone: settings become a bottom sheet with list → detail navigation; the palette footer hides; the greeting drops to 32px |
| `max-width: 760px` | The top bar keeps only the page number in the pill |
| `min-width: 900px` | The annotation pill shows its full tool set (otherwise tools collapse into one popover) |
| `pointer: coarse` | Touch: hit areas at least 44px, redundant desktop controls hidden |
| `hover: hover` / `hover: none` | Hover-reveal controls (page arrows, remove buttons) only where hover exists |

**Priority**: design for desktop (1280–1920 wide) first. Phone layouts must not regress, but new phone designs and the Android shell are **on hold**.

### 4.4 Density and alignment

Use the four height tokens in `tokens.css`. The app remaps them under `pointer: coarse`.

| Token | Fine | Coarse | Applied to |
| --- | --- | --- | --- |
| `--control-xs` | 24px | 32px | Close and remove buttons inside tabs and rows, colour dots |
| `--control-sm` | 28px | 44px | Panel icon buttons, page-pill arrows, popover tools |
| `--control-md` | 32px | 44px | Top-bar and toolbar buttons, menu rows, text buttons, segments, text fields, index tabs |
| `--control-lg` | 40px | 48px | Primary actions, welcome composer actions, palette input |

The 52px top bar and the 36px desktop buffer bar are layout bars and are exempt from the control-height scale. Component bars and the page-pill container also have their own layout heights.

- **Hit targets.** Extend small visual controls to at least **32 × 32px for a fine pointer** (`--hit-min`) and **44 × 44px for touch** (`--hit-min-coarse`). Use `.hit::before` for the invisible extension and leave `::after` for the clay on-state bar. Hit areas may touch and must never overlap. An inactive tab's close button only receives clicks when it is visible. The Phase 18 `design/phase18/tools/hit-audit.js` lists controls below the target.
- Align text baselines and icon centers on the same row. Icons sit optically centered, not mathematically.
- Concentric radii: **inner radius = outer radius − padding** (a 12px menu with 6px padding has 8px rows; a 16px inspector with 8px padding has 8px rows).

### 4.5 Stable layout (Phase 20)

**Turning a tool, mode or reading aid on or off never moves the desk, the panels or the page.** Transient UI either floats (L3, over the desk) or uses space that is already reserved; it never inserts a row or column into the shell grid. The placement-tool status is the model: a glass **mode chip** at the top centre of the desk (`.tool-mode-chip`, `--z-desk-chrome`) that shares the reader's grid cell. A panel that reveals content (the review card's answer) reserves room for it with a minimum height. `tests/phase20.test.tsx` rejects a conditional grid row for tool modes; check new transient UI in the browser with a `layout-shift` PerformanceObserver and expect a score of 0.

---

## 5. Shape and radius

| Token | Value | Use |
| --- | --- | --- |
| `--radius-xs` | 4px | Tags, color dots' rings, inline code, small chips |
| `--radius-sm` | 8px | Buttons, inputs, list rows, menu rows |
| `--radius-md` | 12px | Menus, cards, popovers, small dialogs |
| `--radius-lg` | 16px | Inspector, composer, settings dialog, command palette |
| `--radius-xl` | 24px | Top edge of phone bottom sheets |
| `--radius-full` | 999px | Pills (annotation pill, page pill, tabs, badges, switches) |

- **PDF pages are always square-cornered.** They are paper.
- No other radius values in component styles (a test enforces it). The one exception is the reading lamp's internal 18px geometry.
- The logo tile uses 10/40 of its size (25%).

---

## 6. Elevation, depth and materials

### 6.1 Previous system (v0.7)

| Level | What | Treatment |
| --- | --- | --- |
| 1 | Panels on the desk (sidebar, top bar, tabs) | **No shadow**, separated by `--line` only (or by background tone) |
| 2 | Floating things: menus, popovers, annotation pill, inspector card | `--float-shadow` = `0 4px 16px rgb(40 30 20 / .08)` + a 1px warm ring; in dark, a 5% top inner highlight |
| 3 | Dialogs and the command palette | `--float-shadow` on `--raised`, over a warm scrim blurred 3px (`--scrim-dialog`). `--shadow-3` (`0 16px 48px rgb(40 30 20 / .14)` + ring) is reserved for the largest floating sheets |
| Page | PDF pages on the desk | `--page-shadow` (1px ring + soft 10px shadow) |

Rules:
- Light-mode shadows are **warm** (`rgb(40 30 20 / …)`); dark-mode shadows are black, plus a faint top highlight because shadows vanish on charcoal.
- **Desk grain**: a static 180px SVG noise tile at roughly 2–4% alpha on the desk only. It should be *felt, not seen*. It is never on panels, popovers or the PDF, and it is off in high-contrast mode.

### 6.2 The "layered desk" (Phase 17, shipped in v0.8)

The app uses the depth tokens in `src/styles/tokens.css`. The reference board lives in `design/phase17/mockups/`.

- **One light, above and slightly in front.** Raised things have a light top edge and cast shadows down. Recessed **wells** are dark along their top inner edge.
- **Five layers**:

| Layer | Contains | Light | Sepia | Dark |
| --- | --- | --- | --- | --- |
| L0 Frame | Top shelf, buffer tabs, rail, panel headers (one material, grain, no dividers) | `#ebe7dd` | `#e1d6bf` | `#121110` |
| L1 Desk | Reading area, navigation and inspector: rounded 16px cards set into the frame with 8px gutters, lightest along the top | `#f6f4ee` | `#ece4d3` | `#1f1e1c` |
| L2 Sheet | PDF pages, the active tab, selected rows, segment thumbs, keycaps | `#fdfcf9` | `#f7f1e4` | `#2a2926` |
| L3 Float | Pill, menus, toasts: frosted glass (82–84% plus blur 18px) | `#fcfbf7` | `#f8f2e5` | `#2c2a27` |
| L4 Modal | Settings, palette, drag ghosts | `#fdfcf9` | `#f9f4e8` | `#2c2a27` |
| L−1 Well | Page pill, search, segment tracks, pressed toggles | `#e6e1d6` | `#dacfb7` | `#0f0e0d` |

- Shadows have three parts (contact, key, ambient), with negative spread so they hug the object. Higher layers are wider and softer.
- In dark, depth comes from each layer being one step lighter plus a faint rim light.
- The **active buffer tab is part of the desk**: the same `--desk-top` color, with concave feet that flow into the desk.
- Never animate `box-shadow` or `backdrop-filter`. Glass is only for small floating elements and becomes solid with reduced transparency or a low rendering budget.

![Layered desk: five layers](phase17/assets/layers-diagram.svg)

### 6.3 Stacking bands

Use these shared tokens for `z-index` across component boundaries. Local stacking can use literal `0`, `1` and `2`.

| Token | Value | Use |
| --- | --- | --- |
| `--z-page-overlay` | 10 | Text and annotation layers, lamp, ruler, margin map |
| `--z-desk-chrome` | 20 | Page pill, folio, floating toolbar, banners |
| `--z-panel` | 30 | Overlay panels and split dividers |
| `--z-float` | 40 | Menus, submenus, popovers, peek cards |
| `--z-modal` | 50 | Settings, command palette, dialogs |
| `--z-toast` | 60 | Toasts, including Undo above dialogs |
| `--z-drag` | 70 | Drag ghosts |

---

## 7. Iconography

### 7.1 Style

| Property | Value |
| --- | --- |
| Base set | **lucide** (`lucide-react`) |
| Grid | 24 × 24, 2px padding (live area 20 × 20) |
| Stroke | **1.75**, round caps, round joins |
| Fill | None. The exceptions are a state fill (bookmark on, folded corner of the current page) and tiny dots |
| Rendered sizes | `--icon-xs` 12 · `--icon-sm` 14 · `--icon-md` 16 (default) · `--icon-lg` 20 (top bar) |
| Color | `--muted` at rest, `--ink` on hover, `--accent-ink` when active. Icons inherit `currentColor` |
| Corners | Rectangles inside icons use radius 1.5–2 at 24 grid |

### 7.2 Meaning rules

- **Sparkles = AI-generated content only.** Never for "new" or "magic".
- Region recognition has its own icon (a scan frame with a T), not a sparkle.
- One concept, one icon, everywhere (menu, toolbar, palette, settings).
- Icons are never the only label for something unfamiliar: buttons carry an accessible name and a tooltip with the shortcut.
- **Marks with one meaning (Phase 24).** The pilcrow means *paragraph*: the bilingual view and the Skim preview (R43). A sticky note's glyph is lucide `StickyNote` at `--icon-xs` in `--quiet`, never the pilcrow (R12). The margin bracket drawing means *notes in the margin*.
- **Phase 24 icons are lucide only (R44).** `PanelRightDashed` notes in the margin · `ListStart` skim · `Images` Figures · `Quote` Cite this paper (`TextQuote` stays *Copy as quote*) · `StickyNote` sticky-note glyph · `ChevronLeft` / `ChevronRight` ledger stepping · `ExternalLink` arXiv and DOI links · `Pin` figure tile. No new drawn icons.

### 7.3 LexiPDF's own icons

Thirty-one concept icons for features lucide doesn't cover:
- Phase 16 (12): Reading lamp, Reading ruler, Inline gloss, Link peek, Margin map, Auto-scroll, Focus mode, Parallel text, Region recognition, Fit column, Trim margins, Auto outline.
- Phase 22 (6): Cloze (`Cloze` 挖空卡), Word contexts (`WordContexts` 语境), Suggested gloss (`GlossSuggest` 建议注音), Known word (`WordKnown` 我认识), Reading level (`ReadingLevel` 阅读难度), Glossary (`Glossary` 术语表).
- Phase 28 (4): Second pass (`SecondPass` 回看批注), Placeholder (`Placeholder` 夹页条), Colour meanings (`ColorMeanings` 颜色含义), Drag out as a quote (`DragQuote` 拖出引文).
- Phase 29 (3): On your desk (`OnDesk` 已在书桌上), Connections (`Cites` 引用关系), Desk layout (`DeskLayout` 书桌布局).
- Phases 25–31 (5): Ask (`AskPage`), Revise (`Revise`), Notebook (`Commonplace`), Add to notebook (`CommonplaceAdd`), In notebook (`CommonplaceKept`).
- Phase 33 (1): Study sheet (`StudySheet` 研习稿), for the dock's tab, the slips and the palette. Its generator is `design/phase32/tools/build-icons.mjs`, into `src/components/icons/sheet.tsx`. Two icons for Phase 34 wait in the same file.
- There are also four **state-morph** icons: bookmark (off/on), sidebar toggle (closed/open), theme (light/sepia/dark) and play/pause.

- Sources of truth: `design/phase16/icons/icons.mjs` and `design/phase22/icons/icons.mjs` (lucide IconNode data, compiled into `src/components/icons/index.tsx` with `/* @__PURE__ */` annotations). Phase 28's come from `design/phase28/tools/build-icons.mjs` into `src/components/icons/craft.tsx`, and Phase 29's from `design/phase29/icons/icons.mjs` into `src/components/icons/desk.tsx`. Phase 31's come from `design/phase31/icons/icons.mjs` into `ask.tsx` and `commonplace.tsx`, so an icon is bundled only where it is used.
- Phase 17 icon references (buffers, mini page, customize toolbar, drag grip, add to toolbar, resize handle, menu switch) live in `design/phase17/assets/icons/`.

### 7.4 Drawing a new icon

1. Start from the closest lucide icon. If lucide has it, use it rather than drawing a new one.
2. Draw on the 24 grid, keeping to the 20 × 20 live area. Use whole or half-pixel coordinates so 1.75 strokes render crisply at 16px.
3. Reduce to the fewest strokes that read at **16px**. Test at 12, 16 and 20.
4. Match the visual weight of neighbors: the same stroke, similar optical size (circles slightly larger than squares).
5. No text inside icons (the "T" in region recognition is a shape), no perspective, no fills for decoration.
6. Deliver as lucide IconNode data plus a standalone SVG (§16).

---

## 8. Logo and app icon

### 8.1 The mark

**A page with a folded top-right corner and a small clay annotation mark in its right margin**: "read and annotate". It is built on a 40 × 40 grid:

| Part | Geometry (40 grid) | Color |
| --- | --- | --- |
| Page | `M9.5 8.75a2.25 2.25 0 0 1 2.25-2.25H24.5l6 6v18.75a2.25 2.25 0 0 1-2.25 2.25h-16.5a2.25 2.25 0 0 1-2.25-2.25Z`, stroke 2, round joins | Fill `#fffdf9`, stroke `#2a2723` |
| Fold | `M24.5 6.5v4a2 2 0 0 0 2 2h4`, stroke 2 | `#2a2723` |
| Text lines | `M14 17h8 M14 21.5h8 M14 26h5.5`, stroke 1.75, round caps | `#8a8378` |
| Clay mark | Rect x 25.5, y 16, 2.5 × 11, radius 1.25 | `#c0603c` (dark: `#d9805c`) |
| Tile (app icon) | 40 × 40, radius 10, fill `#f6f4ee`, hairline `#463723` at 14% | — |

The wordmark is **"LexiPDF"** set in Newsreader (serif), weight 500, with no letter-spacing tricks.

### 8.2 Variants and files

All are generated from one definition in `design/phase16/brand/src/build-svgs.sh`, and `design/phase16/brand/render.sh` renders the PNGs.

| File | Use |
| --- | --- |
| `mark.svg` | Ivory tile, the default app icon |
| `mark-dark.svg` | Charcoal tile (`#1f1e1c`) for dark surfaces |
| `glyph.svg` | No tile; the page follows `currentColor` and the clay mark stays clay |
| `favicon.svg` | Simplified for 16px (heavier lines) |
| `maskable.svg` | PWA maskable: full-bleed ivory, artwork within the 40% safe radius |
| `android-*.svg` | Adaptive icon layers (foreground, background, monochrome) |

### 8.3 Rules

- **Clear space**: at least 25% of the mark's width on every side. **Minimum size**: 16px (use `favicon.svg` below 24px).
- The clay mark is the only color accent. Don't recolor the page, add gradients, outlines, shadows or rotation, or place the mark on busy imagery.
- Don't animate the logo, except for the existing slow clay-mark breathing that shows sync in progress.
- **Never** use or approximate starbursts, sparkles, asterisks or any mark resembling Anthropic or Claude, or other companies' logos.

---

## 9. Illustration, artwork and texture

### 9.1 Illustration style ("margin drawings")

Illustrations look like **quick, careful line drawings in the margin of a notebook**: single-weight lines, paper motifs and one touch of clay.

| Property | Spec |
| --- | --- |
| Canvas | 160 × 120 for empty states and spot art; scale up proportionally for larger art (320 × 240, 640 × 480) |
| Line | **1.5px** at 160 × 120 (scale with the canvas), round caps and joins, `currentColor` (renders as `--muted`) |
| Fills | Paper shapes filled with `--illus-paper` (= `--sheet`/`--raised`); nothing else filled |
| Accent | **One** clay element per drawing (`--illus-accent`, default `#c0603c`): a ribbon, a pin, a dot, a plus |
| Ground | A soft ellipse under the subject (`--illus-shadow`, about 8% warm) |
| Secondary marks | Text lines at 50–70% opacity; dotted paths (`1 4` dasharray) for motion or connection |
| Motifs | Sheets with folded corners, text lines, ribbons, index tabs, pins, a lamp, a ruler, magnifier, pencil, stacked papers |
| Perspective | Flat, front view, occasionally a slight rotation (−8° to 8°) for liveliness |

**Do**: keep it sparse (5–12 strokes), center the subject, leave 12px+ margins, and make it readable at 50% size.
**Don't**: draw people, faces, hands, mascots, 3D, gradients, drop shadows, photographs, more than one accent color, or text inside the art. No sparkle or star shapes (they carry AI meaning, §7.2).

Reference set (Phase 17): `design/phase17/assets/illustrations/` has five empty states (outline, bookmarks, search, notes, open documents).

### 9.2 Theming illustrations

Illustrations are inline SVG using CSS variables with fallbacks, so one file works in every theme:

```svg
<svg viewBox="0 0 160 120" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
  <ellipse cx="80" cy="106" rx="46" ry="5" style="fill: var(--illus-shadow, rgb(70 55 35 / .08))" stroke="none"/>
  <path d="…" style="fill: var(--illus-paper, #fdfcf9)"/>          <!-- paper -->
  <circle … style="fill: var(--illus-accent, #c0603c); stroke: var(--illus-accent, #c0603c)"/>  <!-- the one clay touch -->
</svg>
```

Set `--illus-paper`, `--illus-accent` and `--illus-shadow` on the container; `color` sets the line color.

### 9.3 Empty states

Composition, top to bottom: the illustration (about 132 × 99 on screen), a **title** (sans 13px, 560, `--ink`), **one helpful line** (12px, `--quiet`, ≤ 22ch per line, mentions the shortcut), and **one action** (a secondary button). Never "No data" on its own.

**Choose one drawing per state.** Reserve the same 132 × 99 box across states and keep the status available as text. Both reduced-motion settings show the finished frame immediately.

| Surface | State | Drawing |
| --- | --- | --- |
| Review deck | Last card graded | `finished` plays once |
| Review deck | Words saved, none due | `spot-hourglass` above the next review time |
| Review deck | No saved words | `spot-vocabulary` |
| Review deck (preview) | Words to know first intro | `spot-words-first` (static 132 × 99) |
| Review deck (preview) | Preview finished | `words-first` plays once per session (still afterwards and under reduced motion) |
| Outline › Glossary | No terms yet | `empty-glossary` (`EmptyGlossaryIllustration`) with **Add term** action |
| Settings › Vocabulary | Known words & import dialog | `spot-known-words` at the top of Known words (120 × 90) and in the Known-words import summary dialog |
| Cloud sync | No provider | `spot-local` with the sync-off caption |
| Cloud sync | Configured and idle | `spot-sync` |
| Cloud sync | Sync in progress | `loop-sync` only while work runs |
| Ask | No questions yet | `spot-ask`, drawn once per session, above three starter questions |
| Ask | No AI service | `spot-letter` with one **Connect** action |
| Notebook | Empty page | `spot-commonplace` |
| Plate | Unable to draw | `spot-misprint`, a plate out of register with a clay registration mark |
| Study sheet | Nothing on it yet | `spot-study-sheet` above *Room to work it out* |
| Study sheet | The reply couldn't start | `spot-unfinished` with *Try again* |
| Local backup | At rest | `spot-backup` |
| Local backup | Restore succeeded | `papers-settle` plays once and holds until tab change or close |

Center the Backup & sync plate at the top of each tab panel. Reserve the caption line in every Cloud state. Hide the plate on phones and in panes narrower than 480px.

### 9.4 Textures

- Grain is a **static** SVG `feTurbulence` tile (180px, `stitchTiles`), inlined as a data URI token. Alpha is about 2–4% in light and about 1.5% (light specks) in dark.
- Apply grain to the L0 frame. Keep panels, popovers, text areas and the PDF clear.
- Off under `prefers-contrast: more` and `forced-colors`.
- Must not be visible in a 50% screenshot. If you can see it, it's too strong.

### 9.5 Marketing, store and documentation art

- Backgrounds: `--desk` ivory (or warm charcoal for dark variants), with optional grain.
- Show real UI screenshots on a desk-colored field, with soft warm shadows (§6) and no device mockups with glossy reflections.
- Headlines in Newsreader; supporting text in DM Sans; clay used once.
- Keep generous margins (≥ 8% of the width).

### 9.6 Prompt template for image-generation tools

For raster artwork (store banners, docs headers). Adapt the subject only:

> *Minimal editorial line illustration, single-weight warm charcoal line (#5c5852) on ivory paper background (#f6f4ee), subject: {SUBJECT, e.g. "a stack of academic papers with a folded corner and a ribbon bookmark"}, flat front view, generous negative space, one small accent in terracotta clay (#c0603c), subtle paper grain, calm and quiet mood, no people, no text, no gradients, no 3D, no glow, no sparkles or stars, no logos.*

Always vectorize or redraw generated art to the §9.1 rules before it goes into the product UI. Raster AI art is acceptable only for marketing surfaces, and must be reviewed.

### 9.7 Motifs and ornaments (Phases 18 and 21)

LexiPDF borrows its ornament from the **book and print trade**: endpapers, laid paper, contents-page dot leaders, section rules, a leaf colophon, bookplate corners, printer's crop marks, a chapter medallion, a key border. Each goes on a surface that already exists and marks a moment that already happens (a first visit, a section, the end of a document, a file arriving). **An ornament never adds a panel or a control.**

- **Motifs** are pattern tiles drawn as **alpha masks** (black on transparent), so one tile serves every theme. Paint a layer with `--motif-ink` (fields, about 7%) or `--motif-ink-strong` (lines, about 14%) and cut the tile out with `mask-image`. Never on the PDF, never behind body text, never animated, invisible in a 50% screenshot, and **at most one motif per view**.
- **Print rule for the shareable image.** Use **one motif per surface**. Bookcloth covers the outer binding and the vine trail runs along the inner page footer. Keep both clear of text.
- **Ornaments** are inline SVG on the icon spec (1–1.5 line, round caps, `currentColor` = `--ornament-ink`) with at most one clay touch (`--ornament-accent`). They mark structure (a section, an end, an occasion) and never fill space. Never stars, asterisks or sparkles (§7.2).
- **Where they live.** Kit: `design/phase18/`. App: `src/components/ornaments/`, exported by `design/phase18/tools/export-to-app.mjs`, which drops each SVG's `<style>`, `<title>`, fixed size and hex fallbacks. Inline art takes colour only from its container (`--ornament-paper`, `--ornament-accent`, `--ornament-shadow`). The `Ornament` component scopes gradient ids per instance, so copies never collide.
- **Weight.** Shared tiles and drawn motion load with `ornaments.css`. Import each new mask from `motifs/<name>.css` in its surface’s lazy stylesheet. Keep both out of entry CSS. Surfaces in the shell reserve their ornament's space, so the art arriving never shifts the layout.
- **Contrast.** Under `prefers-contrast: more` and `forced-colors`, motif inks become transparent (`--motif-ink`) or `--line` (`--motif-ink-strong`), and masked layers are removed in forced colours.

| Surface | Ornament |
| --- | --- |
| Welcome desk | Page mark and fading endpaper lattice at the greeting, lozenge rule before Recent reading |
| Empty Recent reading | On non-phone windows at least 1024 × 820, the desk assembles in Paper or Sepia, more quickly on return. Dark softly reveals the moon, lamplight and steam. Smaller layouts draw a sheet once, then animate the lamp scene in `empty-recents`. Remember the two first visits separately |
| First steps | Still scenes in order — read, learn, annotate |
| Reading aids | One still preview for the current row (§10.4) |
| File dragged over the window | Crop marks close in on a hatched field; a sheet is lowered into the frame |
| Outline | Dot leaders before page numbers |
| End of the document | Leaves below 50 pages, vine from 50 pages. From 4 pages, the seal presses on first finish and stays still on return |
| Session-end card | Bookplate corners and deckle edge. A new finish earns a seal, a met goal unfurls a banner and the first highlight gets a quote mark |
| Shareable session image | Bookplate corners and page mark, with the same finish seal, goal banner and first-highlight quote mark as the card when applicable. Apply the print rule above |
| Review deck | Ruled lines only while the answer area is blank. Use §9.3 when the queue is empty |
| Eye rest | A still window onto distant hills beside the reminder (§10.11) |
| Backup & sync | Swap the plate in place as the state changes (§9.3) |
| Search and new split panes | Search sweep or opening split during a long wait (§10.11) |
| Page and link preview errors | Torn sheet with the error message inside the existing box |
| Inspector | Dinkus between AI exchanges, neutral pencil bracket beside Notes quotes, pilcrow beside annotated source paragraphs in Page bilingual |
| Pages | Lines of type until the thumbnail renders |
| Customize toolbar | Dot grid in the drop row only during a drag |
| Command palette | Halftone bottom shade only while more results remain below |
| Chapter card | Medallion holding the chapter number when the title has one |
| What's new | A key border along the top |
| Page edge, on the desk (Phase 28) | A **placeholder slip**: a 20 × 32px paper tab with a 2px clay edge and its number, at the page's outer edge, never on the paper (§10.17) |
| Colour meanings, Recent lookups, Second pass (Phase 28) | `spot-color-meanings` in the empty Settings editor, `spot-lookup-history` when nothing has been looked up, `empty-second-pass` in the toast when a document has no marks |
| Library shelf (Phase 29) | **Laid paper on each spine**, the view's one motif, at `--motif-ink`, with a chain line down the middle. A **spine label**: the About label at spine scale, a pasted ivory label with a double rule holding the year or page count, and the clay pin lozenge set into its top rule. The shelf is the Library hero's: a top rule, and a second one 6px below on two brackets (§10.18) |
| Reading calendar, Connections, Desk layouts (Phase 29) | `spot-almanac`, `spot-connections` and `spot-layouts` in the empty states, still |
| Connections (Phase 29) | The thread drawing: this paper in the middle with its clay edge, papers that cite it on the left, papers it cites on the right (§10.18) |
| Settings | Laid paper under the category list; an Oxford rule (thick over thin) under each pane title |
| Settings › About | Four corner flourishes, page mark and version spine label (§10.5) |
| Toasts, loading, syncing, empty vocabulary | Drawn check, writing loop, travelling seed, vocabulary spot drawing |
| Vocabulary contexts, page glosses, Glossary & Preview (Phase 22) | `context-primary` ribbon notch before the main context chip; `known-tick` pencil stroke beside a newly marked-known word; `empty-glossary` in Outline › Glossary; `spot-known-words` in Settings › Vocabulary › Known words and Known-words import dialog; `spot-words-first` on Preview intro and `words-first` animated once on Preview end card |

---

## 10. Components

These component specs describe the layered desk in v0.10.

### 10.1 Buttons

| Variant | Spec | Use |
| --- | --- | --- |
| **Primary** | Fill `--primary`, text `--primary-text`, 560 weight, 14px, radius `--radius-sm`, min height `--control-lg`, horizontal padding 12, a faint top inner highlight plus a soft clay shadow | The single main action of a view (Open PDF, Save) |
| **Secondary** | `--raised` fill or an L2 sheet, `--rule` border, `--ink` text | Other actions in dialogs and empty states |
| **Ghost** | Transparent; `--hover` on hover | Toolbar and inline actions |
| **Icon button** | `--control-md` in the top bar and toolbar, `--control-sm` for panel tools, radius `--radius-sm`, `--muted` → `--ink` on hover | Toolbars, pill, panels |
| **Danger** | `--danger` text (ghost) or fill only in an irreversible confirm dialog | Clear all data |

Labels are verbs in sentence case ("Open PDF", "Restore default"). Commands that open a dialog end with `…`.

### 10.2 Inputs and the composer

- Height `--control-md` for fields and `--control-lg` for the palette input, radius `--radius-sm` (the composer uses `--radius-lg`), `--strong-line` border, `--raised` or `--inset` fill.
- **Focus: fields glow, buttons ring.** A focused field gets a clay-leaning border plus `--composer-glow` (4px at 10–14% clay). Don't put a thick ring around text fields.
- The caret is clay (`--caret`). Placeholder text uses `--quiet`.

### 10.3 Navigation and choice

- **Switch** uses a pill track and a round knob. The knob sits on the right of a clay track when on and on the left of a recessed neutral track when off. The ⋯ menu uses a 24–26 × 14–15 switch.
- **Index tabs** switch panel views. The active tab joins the sheet with concave shoulders and a 2px clay edge at the top. The row has one such edge, which slides between tabs; in high contrast each tab draws its own. Use a `--control-md` row and `--text-sm` labels, with weight 560 for the active label. At a sidebar width below 280px, Search becomes an icon with an accessible name and tooltip.
- **Text switchers** select modes within a panel view, such as Lookup and Page Bilingual. Use `--text-xs`, one 2px underline that slides between the modes, `--ink` for the active mode, and `--frame-ink-soft` for the other options.
- **Segmented controls** select values in Settings and theme controls. Use a recessed track, a sliding raised thumb and `--control-md` options.

### 10.4 Menus and popovers

- Frosted L3 surface with a `--radius-md` corner and 5–6px padding. The ⋯ menu's minimum width is 286px where space allows.
- Rows use `--control-md`, radius `--radius-sm`, icon (14) + label + right-aligned shortcut.
- Engraved double rules separate groups.
- **Toggle rows show their state** with a noun label, `aria-pressed` or `aria-checked`, and a small switch or a checkmark. Hover and on states have distinct treatments.
- The ⋯ menu has at most 16 rows at desktop widths and fits an 800px-tall viewport. The three fit actions share a row. Reading aids and Windows open on the left where there is space and support the arrow keys. Changing a setting keeps the menu open; commands and ways of reading (Focus mode, Auto-scroll, Skim, Second pass) close it. The compact touch layout keeps Close document. The command palette also exposes the actions.
- Disabled rows stay visible in `--quiet` and say why ("Parallel text (translate first)").
- Constrain floats to the available viewport, contain their scrolling with `overscroll-behavior: contain`, and show a bottom shade while content remains below.

**Reading aids preview.** At submenu open, require a fine pointer, hover and at least 640px of viewport height. Reserve 164px below the scrolling rows, separated by an engraved double rule. Center a 132 × 99 still drawing above a balanced two-line caption (`--text-xs`, `--muted`). Each row references its own description via `aria-describedby`, even without the visible plate.

Start with the focused row for keyboard entry or the first enabled row for pointer entry. Follow the most recent focus or pointer entry, including hover over disabled rows. Keep the last preview on pointer exit. Fade the incoming pair over `--dur-2` with `--ease-enter` and swap instantly under reduced motion. The plate explains the aid and accepts no input. The row switch shows its state.

### 10.5 Dialogs

- **Settings**: 880 × ≤ 660, radius `--radius-lg`, left category nav (212px) plus content (≤ 620px measure); on phones a bottom sheet with list → detail.
- **Settings › About** comes last in the category list. Under the Oxford rule, center a 32px page mark, serif LexiPDF wordmark, tagline, version and local-storage message on an L2 sheet framed by four mirrored 32px flourishes. Center the version from `package.json` as HTML over a 168 × 56 spine label (sans `--text-xs` 560, tabular numerals). Keep laid paper as the only Settings motif. Below the card, “Made with” lists bundled fonts and runtime dependencies with verified licenses aligned right. Keep the pane offline and link-free.
- **Settings label ladder.** Use a serif `--text-xl` pane title, uppercase `--text-xs` group labels in `--frame-ink-soft` with `--tracking-label`, `--text-sm` control labels in `--ink`, and `--text-xs` help in `--muted` at a measure of at most 62ch. A group with one control uses that control's label alone.
- Place a slider's value at the right of its label in tabular numerals and put the full-width track below. Keep dependent controls mounted and visible when their parent is off. Disable input, expose `aria-disabled`, lower the dependent row to 40% opacity and associate a one-line hint with `aria-describedby`. Keep the hint's space as the setting changes.
- Focus the selected Settings category on open. On narrow layouts that show only the pane, focus the pane.
- **Small dialogs**: 390px wide, padding 20, radius `--radius-md`.
- Backdrop: a warm scrim (`--scrim-dialog`: `rgb(31 29 26 / .32)`; dark `rgb(10 9 8 / .55)`) blurred 3px. Dialogs open with a fade and a 0.98 → 1 scale.
- Prefer **undo over confirm**. Only irreversible actions (clear all data) get a confirmation dialog.
- **Review deck** (Phase 20): a 560px L4 dialog with a `--radius-lg` corner. A 2px clay progress line runs along its top edge, as the reading progress does under a tab. The card inside is an **L2 sheet** (`--sheet`, `--elev-2`): the word in serif `--text-2xl`, then the answer under a hairline (meaning, the saved sentence with the word marked in `--accent-fill`, the source). The four grades sit in one recessed well like a segmented control; **Good** is the raised default, each button shows its next interval in tabular `--quiet` numerals, and keys 1–4 grade. Cards enter with 12px of horizontal travel and answers rise 6px; reduced motion fades only.

### 10.6 Command palette

640px wide, 14vh from the top, radius `--radius-lg`, L4. A 16px input with a search icon sits above results grouped under Open documents, Actions, Outline, Bookmarks, Recent and Settings. The selected row shows `--hover` plus a clay left rail. Toggle actions carry On or Off badges. Matches use `--match-ink`, 560 weight and a thin underline. A footer shows ↑↓ Navigate · ↵ Open · Esc Close.

### 10.7 Top bar and page pill

The 52px top bar is three columns: start (sidebar toggle, serif title with middle ellipsis), center (page pill), end (theme, inspector toggle, ⋯). The **page pill** is a full-radius group: ‹ page field / total · bookmark · zoom − % + ›; its arrows reveal on hover. Numbers are tabular. The centre track follows the reading column as panel widths change.

### 10.8 Buffer (document) tabs

- The bar is always visible on desktop by default and configurable in **Settings → Reading**. The **active tab joins the desk** with a folder-tab shape, `--desk-top` color, concave 10px feet and a clay cap.
- Inactive tabs are shallow wells that lift to sheets on hover, with a mini-page icon and a hover-only close button. Tabs grow to fit their title up to `min(320px, 40%)` of the row and use middle ellipsis when crowded. **All N** opens the filterable buffer list, also available from the rail and ⋯ menu.

### 10.9 Annotation pill (floating toolbar)

Bottom center of the reading area, full radius, frosted L3, padding 4 × 8, 16px above the bottom. Small dividers separate history, modes and color, and toggles and actions. It fades (opacity 0, 4px down) while the lamp, focus mode or auto-scroll is on, and returns when the pointer nears the bottom 96px or focus enters. Edit the single-row pill with the customization tray by dragging tools or using the keyboard. The reader pill keeps up to 14 items visible and puts extras under ⋯. Fit-page geometry subtracts `--pill-reserve` while the pill is visible so the PDF footer clears it.

### 10.10 Sidebar and inspector

- The sidebar sits on the frame with Index tabs for Outline, Pages, Bookmarks and Search. Nested outline rows have a 1px guide line. The current row is a raised sheet with a clay rail: one marker behind the rows, which moves as you read.
- The inspector is an L1 card with a `--radius-lg` corner and an 8px gap. Neither panel shows a caps label over its tabs: the index tabs are the visible title and a visually hidden heading names the panel. Panel control rows stay to one line: secondary filters and exports go into menus beside the search field. Answers and translations sit directly on the panel in **serif 16/26, ≤ 62ch**. Lookup history has a resting illustration and help line, then scrolls inside the panel as entries arrive. Document details is a collapsible footer, closed by default.

### 10.11 Feedback: toasts, badges, progress, skeletons

- **Toast** appears at bottom center above the pill on L3, with a `--radius-md` corner, a small round status icon, one line and an optional Undo in clay. Its 5s, 2px hairline timer pauses on hover or focus.
- **Badge**: full-radius, clay, 16–18px tall, 12px tabular numeral.
- **Progress** uses 1.5–2px hairline bars, clay for the current item and `--muted` at 50% otherwise. A finished document shows "✓ Finished".
- **Loading**: show nothing for 300ms; a skeleton then stays at least 450ms. Page skeletons are warm grey text bars on paper. Never flash a spinner.
- **Waiting drawings** follow the same 300ms delay and 450ms minimum visible time. Center a 132 × 99 `search-sweep` in the results area only if search is still running without matches. Keep the live status in the toolbar. Use `split-open` only in a newly created pane still waiting for its viewer. Skip panes restored at startup. Play each once in the reserved space.
- **Eye rest** pairs a 120 × 90 still drawing with a 2px clay countdown along the bottom inner edge. On each 250ms tick, scale the line from its left origin by the fraction of time remaining. Use no transition. Keep the line visible under reduced motion and expose the remaining seconds to screen readers.

### 10.12 Tooltips

Every icon-only control has a drawn tooltip. **Never use the native `title` attribute**: `tests/phase28Guards.test.ts` holds the count at zero (SVG `<title>` and an `<iframe>`'s `title` are allowed).

- **How to add one.** Use `IconButton` with `label` and `shortcutHint`, or put `data-tip`, `data-tip-keys`, `data-tip-detail` and `data-tip-placement` on any element. One host in the shell (`tooltipHost`) serves them all, and its view loads on demand. Write keys as `Ctrl + \`; the tooltip shows the platform's own keycaps.
- **What it says.** The action, then its keys. A disabled control may add a reason in `data-tip-detail` (*Already on the first page*). Buttons with visible labels have no tooltip, and neither does a control whose panel is open.
- **Look.** `--raised` with `--elev-3`, `--radius-sm`, sans `--text-xs`, a 6px tail that points at the control, at most 280px wide. Keycaps are 16px high on `--keycap`. A comment preview is serif `--text-sm`, two lines.
- **Timing.** 500ms after the pointer rests, 300ms after keyboard focus. For 600ms after one closes, the next shows at once with a `--dur-1` fade and no travel. Esc closes the tooltip first and leaves the surface under it open.
- **Placement.** Automatic, with a flip at the window's edge. Use `right` or `left` only for a vertical rail: beside other controls, a side placement covers them.
- **Accessibility.** The bubble is `aria-hidden`, so a control is announced once, by its own name. Only a detail is linked with `aria-describedby`. Nothing shows on touch.

### 10.13 Say it once

| Fact | Home | Secondary use |
| --- | --- | --- |
| Document title | Top bar | Document tab. The details footer can expose the filename in its tooltip |
| Reading progress | Line under the active document tab | The top-edge line takes over when the tab line is unavailable, including in Focus mode. Expanded Document details reports progress in text |
| Page number | Page pill | Folio beside the page during scrolling |
| Open documents count | Tab row | Rail badge and ⋯ switch-document row when the tab row is hidden |

### 10.14 Learning surfaces (Phase 22, v0.13)

All Phase 22 learning surfaces stay **quiet by default**: nothing new is drawn on PDF pages unless inline glosses (**G**) are on, and detection always proposes while the reader decides.

- **Word marks.** Every mark on the page comes from one per-page word map (`computeWordMarks`). Saved words use clay (`--gloss-saved-*`) on the saved spot on their origin page and at the first occurrence on other pages. Suggested glosses (when `suggestGlosses` is on) use a quiet muted label (`--gloss-suggest-ink`, ≥ 4.5:1 on every paper mode) with a 1px **dotted** underline (`--mark-suggest-underline`). Glossary terms use a 1px **dashed** underline (`--mark-term-underline`) and never mark inside their own defining sentence. Density cap: at most one mark per word per page; pages with > 25 candidate marks show saved marks only. Marking a word known plays the 16 × 12 `known-tick` pencil stroke (`--known-tick-ink`), holds, and fades gloss, underline and tick together (~650 ms; immediate under reduced motion).
- **Cloze face.** Shown on two of three `review`-state cards when contexts exist, rotating across up to five captured contexts per word. The gap keeps the exact width of the target word with `visibility: hidden` (no JS measurement) and carries `role="img"` until revealed; revealing inks the word in left to right (`ink-stroke`) and raises the meaning card (`p22-rise`). Optional typed input checks spelling (accepting inflections) and suggests a grade with a clay underline (`cloze-verdict::after`) without grading automatically. **C** cycles sentences without moving the gap; **J** jumps to the exact source sentence.
- **Thumb index.** Vertical A–Z jump bar along the right edge of the Vocabulary list (`VocabList.css`), with a clay notch (`--cut-y`) that tracks scroll position via `translateY`. Hidden when the list has fewer than 30 words, when the inspector is narrower than 280px, or when the full list fits its viewport.
- **Level rule.** A 120 × 12 hairline rule (`role="meter"`, 85–100%, ticks at *Comfortable from* and *Easy from*) with a clay marker that slides in once per document session (`ReadingLevel.css`). Documents with fewer than 300 recognised words show a dotted rule with no marker. Desk cards show only the quiet band text (*Easy* / *Comfortable* / *Demanding*) when coverage is available.
- **Glossary row and term peek.** Outline › Glossary (`glossary.css`) renders back-of-book index entries under `A–Z` / `#` letter headings: term in serif 500 `--text-md`, full form and translation (or `—`) in sans `--muted` `--text-sm`, tabular page reference on the right, and `from p. N` on detected rows. Inline editing (✎, double-click, or **E** from peek) turns the row into three stacked `.glossary-field` inputs (Term, Full form, Translation; **Enter** saves, **Esc** cancels, **Tab** navigates). Hovering a term mark while **G** is on opens a 280px peek card after `PEEK_HOVER_DELAY_MS` (350 ms) with **Enter** jump, **P** pin (max 3 per window), **E** edit, and **Esc** close.

---

### 10.15 Library and desk search (Phase 23, v0.14)

- **Desk and shelf.** Keep five recent rows at most. From four documents onward the count links to the Library. Opening on All with documents at 760px or wider reserves the 240px hero for the visit. Keep it across tabs, filters, searches and selection. In an empty collection replace the shelf with the centred drawing. Direct collection and Pinned visits omit the slot. With three or more documents the shelf assembles on entry, in a shorter sequence on return. Keep it still while a page travels back into place. Show the 132 × 99 empty collection illustration in an empty group.
- **Cards.** A list row holds a paper thumbnail, serif title, progress or finish check, time on this device, counts, pin and menu. Always reserve the counts line, so titles stay put when reading data arrives and align from row to row. Reserve 76px per row, 96px with a snippet, or 196px per grid card. The grid stacks the title under the thumbnail. Use the 10 × 10 pin lozenge in `--pin-ink` as the only clay mark. Keep the finish check in ink. Ribbons mean bookmarks and pushpins belong to peeks.
- **Unavailable files.** Keep the title and show the local availability message. Crosshatch belongs only on the unavailable thumbnail and the corresponding search preview strip. Load it with these surfaces. Retain the text in forced colours. A drop gets the four crop marks, and the file must match before it replaces the missing copy.
- **Collection tabs.** Use counted index tabs and a scrollable strip. Follow the last tab immediately with +. Place one actions button at the far end outside the tablist for the active collection. At 760px and below reserve a right-aligned, muted, 24px minimum status line under the toolbar. Replace the count with cache usage while Not on this device is active. Draw a 2px `--tab-drop-rule` below the label only on a valid destination. The Collections menu provides the same operation by keyboard. The selection bar occupies the toolbar row. Reading log opens in a popover or a narrow-screen sheet.
- **Search.** Lead row and card snippets with the match, keeping it visible before truncation. Keep focus in the input. Tab and Shift + Tab cycle the radio chips, with a spoken scope change and a sliding underline. Hide This document without an active PDF. Commands uses 640px and desk scopes use 880px, constrained by the viewport. Switch widths immediately. At 1100px and above, reserve 320px for the preview. Use an open page crop, cached page text or a snippet with the missing-file message, in that order. Previewing never opens a PDF.

### 10.16 Thinking on the page (Phase 24, v0.15)

Every Phase 24 surface is **calm by default**: nothing loads until it's opened, and nothing changes the zoom, the scroll position or a page canvas. Margin notes, Figures, the ledger, Cite, skim and the overview add no `PdfPage` draws. Only *Room for notes* redraws, once, like any zoom change.

- **Margin notes.** A note sits on the desk beside its passage, never on the page. It's a sibling of the page in `.pdf-page-slot`, 16px from the page's outer edge, on the right of a single page and the left of a spread's left page. The gutter is computed per row (`marginGutter`). At 176px or more it shows notes, up to 280px wide. From 24px to 175px it shows ticks. Below 24px it shows nothing. The bottom 48px of a page belongs to the folio. Note text is serif `--text-sm` with a 2px rule in the annotation colour at 60% (100% on hover or focus). Text clamps at six lines with a 24px fade and `margin.more`. Notes that would move more than 240px join a stack (`margin.more` / `margin.fewer`). The leader to the passage shows only on hover, focus or link. While the lamp is lit, notes beside other paragraphs dim to `1 − dim × 0.5`. Page comment markers for non-sticky notes are hidden while the margin shows them (`visibility: hidden`, R7). The editor wraps `NoteCommentField`: one save path, Esc or a click away saves, an emptied note offers Undo.
- **Ticks.** A 2 × 12px rule in the annotation colour with the margin map's 1px ink edge (3:1), inside a 32 × 32 hit area. A tick opens a `--float` card with the note. Turning notes on never zooms. *Room for notes* in the zoom menu reserves `240 + 32 (+12 with the map)` px per side for fit modes. The no-room hint is a toast, once per document open.
- **Figures grid.** Pages › Figures: a `TextSwitcher` above, then filter chips (`--control-md`, a 2px `--pressed-bar` underline when pressed) and a search field. The grid has two columns with `--space-4` gaps, one column under 280px. A tile shows a `--paper` crop that fades in (`--dur-2`), a sans label with `--quiet` page, and a two-line serif caption. The current figure gets a 2px accent bar on the left, set on scroll idle. A `Pin` button appears on hover or focus. While indexing, a `Finding figures · page N of M` line shows. A pinned figure card's *Follow* switch shows a 2 × 16px accent tick when the paragraph at the reading line mentions it.
- **Ledger row.** Under a citation's peek card, after a `--line` rule, in sans `--text-xs` `--muted`. The first row shows the count (`Cited N times`) and `ChevronLeft` / `ChevronRight` stepping with an `--accent-ink` *N of M* in tabular figures. The second row holds Copy and the plain links: arXiv and DOI with `ExternalLink` at `--icon-xs`, and Google Scholar. Links are separated by a `--quiet` middle dot. Every control has a `--hit-min` box. Links are real anchors with `noopener noreferrer`, and nothing is requested before a click. Stepping lands on the citing sentence with the paragraph pulse.
- **Cite this paper.** A 520px dialog with `--radius-lg`. Fields sit on a 2 : 3 grid with 64px labels. Inputs sit on `--inset`, with a `--quiet` *detected* tag until the reader edits them. Below, a BibTeX / RIS `TextSwitcher` and a ten-line sans `--text-sm` preview on `--inset`, `white-space: pre`, in tabular figures. The footer has Reset on the left once a record is stored, then Copy and Done. Detection runs on demand. A record is stored only after an edit.
- **Skim.** The active pane's pages are shaded with `rgb(var(--lamp-shade))` at the lamp's dim. Holes, padded 2px with 3px corners, are feathered by one `feGaussianBlur` (`stdDeviation` 3) and leave headings, first sentences, captions and the abstract lit. The mask fades in over `--dur-3`, and it fades out over `--dur-3` too, except under reduced motion. Forced colours use a Canvas shade. The chip takes the tool-chip slot: `Skimming` and `Read (Esc)`. Space, Shift + Space, Page Down and Page Up step in reading order, both columns, across pages. A click on a paragraph leaves skim there with the landing pulse. Sections whose heading passed the reading line get a `--line` band on the margin map until skim ends.
- **About this document.** The Document details body, under its unchanged summary toggle, from top to bottom:
  - the title in serif `--text-lg` 560, or the file name when nothing is detected;
  - authors in serif `--text-sm` `--muted`, the first three then *and N more*;
  - venue, year and arXiv id in sans `--text-xs` `--quiet`;
  - an Abstract disclosure, closed by default, serif `--text-sm` when open;
  - after a rule, the counts in tabular `--text-xs`, each a link to its view. The line keeps two lines from first paint, and zero counts are left out;
  - the reading time, only with a settled pace;
  - the reading level;
  - Cite this paper and Skim this paper with a `⇧S` keycap, `--control-md`, on one row;
  - after a rule, the file line: size · PDF version · added date.

### 10.17 Reading craft (Phase 28, v0.16)

These surfaces help a reader keep a place, come back to one, or take a passage along. None of them redraws a page canvas, and each loads the first time it is used.

- **Selecting text.** Three clicks select a sentence, four a paragraph, and Alt + Shift + → / ← grow and shrink. A small label (*Sentence*, *Paragraph*) shows in the popover's action row and fades after about 1.4s.
- **Page finder.** Under the page field: 320px, `--float-solid`, `--elev-3`, rows of `--control-md` with a kind icon, the title and the page in tabular `--quiet`. Contents rows use the outline's dot leaders. The first row is what Enter does. A number means the file's page first, then the printed one.
- **Margin map and scrub card.** Dragging the rail past 4px shows a 176px card beside the pointer: a page picture, the folio, the section in serif and the nearest marks. Letting go jumps there with *Back* available. Esc, or moving 48px sideways, cancels. Until the picture is ready the card shows lines of type, never a spinner. The current search match is 3px high and glides. Placeholders are notches.
- **Second pass.** Skim's shade (§10.16), open at the reader's own marks (rect + 2px). The current mark has a 2px outline in its colour at 60%, drawn once around all its lines. Sticky notes stay lit whatever the filter. The chip holds the position, the colour filter, *Read (Esc)* and the first line of the comment, which never widens it. Skim and second pass never run together, and the lamp steps aside without its setting being written.
- **Colour meanings.** Five optional names. **With none set, every surface looks as it did before.** A name follows its colour everywhere the colour is chosen or filtered (*Amber · Claim*), and stands alone where the dot already shows the colour. A refused name explains itself at the end of its own field, so no row moves.
- **Recent lookups.** Rows of at least 52px under day headings: the term in serif, the count in tabular `--text-xs`, the meaning in sans `--text-sm` `--muted`, then the document and page. Save, Jump and Remove show on hover or focus, and always on touch at `--hit-min`.
- **Placeholder slips.** At most three per document, on the desk at the page's outer edge (§9.7), or beyond the note column when margin notes show. The visible slip is 20 × 32px, its target larger.
- **Dragging out a quote.** Selected text, a Notes row or a margin note, by its `DragQuote` grip. The picture under the pointer is a small card: a rule in the mark's colour, up to three lines of the quote and its source.
- **Review stack.** Up to two sheets under the card, 4 and 8px lower, each with a `--strong-line` hairline (in dark they share the dialog's colour). *Again* sinks into the pile. *Hard*, *Good* and *Easy* leave to the left. Undo brings a card back the way it went. The grade buttons don't move.

### 10.18 Research desk (Phase 29, v0.17)

These surfaces show what the reader already has: papers that cite each other, windows worth keeping, a Library to browse by eye, and a month of reading. All of it is worked out on the device. None of it redraws a page canvas, and each loads the first time it is used.

- **On your desk.** A row at the end of a reference's preview, when the cited paper is in the Library: the `OnDesk` icon in `--accent-ink`, the title in serif, the progress, then *Open* and *Open beside*. A match by title says *Matched by title*. **An uncertain match shows nothing.**
- **Bibliography marks.** A 16px ring with the `OnDesk` icon, beside the page and never on the paper, on a 32px target. Margin notes and placeholder slips keep their places; the mark takes the strip before them.
- **Connections.** A 400px float under the count that opened it. *Cited by* is always on the left and *Cites* on the right, in the drawing and in the tabs, and each arrow runs from the citing paper to the cited one. The chosen half is the darker one. Six papers a side, then `+3`. Rows are 54px: the row opens the paper, `p. 2` previews the reference, and *Open beside* shows on hover or focus, and always on touch.
- **Shelf.** Spines 28 to 44px wide by page count and 152 or 176px high, on rows of 200px. A shelf label underneath says where the shelf stands in the sort. Titles are serif, upright in Chinese and sideways in Latin, on one line, or two on wide books. At 760px or less the List takes its place and the choice is kept.
  - **Four papers:** `--library-card-bg` (ivory), `--stock-cream`, `--stock-buff`, `--stock-stone`. A hash of the document picks one. It is decoration and never carries meaning.
  - **States.** Hover lifts 4px. Selected has the card's tint **and** a hairline ink edge, since the tint alone turns ivory into stone. A focused book keeps both. A document that isn't on this device has a dashed edge, no texture and no shadow.
  - **Dark** gets its depth from light: a slight rounding (`--engrave-light`, `--engrave-dark`), clearer laid lines, `--elev-2` and a lip on the shelf. There is no panel behind it.
- **Desk layouts.** A diagram of the split at its true ratios: sheets on `--inset`, the active pane with a 2px clay edge, a missing file dashed. The float is 440px, with one row per layout; its tools show on hover or focus, and always on touch. Opening a layout never closes a tab, and *Undo* brings the old windows back.
- **Reading calendar.** One month, always six weeks tall, in 40px cells. A dot in 4, 8, 12 or 16px steps stands for the time read, a clay ring for today. The chosen day is a small sheet, with a `--strong-line` edge in Dark. **No streaks, no targets, no comparison with other days.**

### 10.19 Ask and the notebook (Phases 25–27 and 31)

The assistant writes in the margin, its suggestions arrive as proofs, and the notebook is a commonplace book.

- **Exchange.** The question has the margin bracket; the answer is serif text under it. A dinkus separates exchanges. Page references are small `--accent-fill` chips, sources are footnotes under a short rule, and tool receipts are one line each with dot leaders. There are no chat bubbles or avatars.
- **Composer.** One field with an attach menu, *Stop PDF access* while access is on, and one status line underneath. A selection, figure or text to revise is clipped above the field as a slip. **When a card shows a primary button, Send steps down to the tint**, so there is one solid clay area at a time.
- **Proof sheet.** Every change that needs approval uses it: crop marks at the corners, a serif title, pencil ticks, then *Cancel* and one primary button. Ticked marks show on the page with a dashed pencil line **under** the words, never through them. Unticking an item fades it on the sheet and the page. A revision strikes the old text and underlines the new. Afterwards one ticked line says what was applied.
- **PDF access.** A slip above the composer names the service that receives the excerpts. The close button cancels.
- **Permissions.** A segmented choice with one sentence saying what it allows. Full control needs its own dialog, naming the service and the document, with a tick before the button unlocks. While it is on, a band under the header says until when and offers *Stop and downgrade*.
- **Notebook.** A margin column holds page numbers, Sparkles on AI text and the drag handle. The title sits over a double rule. Markdown is typeset until the reader clicks in, and the caret lands where they clicked. Block tools float at the top right on hover; on touch they take a line under the tapped paragraph. *Contents* lists pages with dot leaders.
- **AI marks elsewhere.** An annotation the AI added carries `AddedByAi` (Sparkles) in the lists. Nothing else about it differs from the reader's own.

### 10.20 Study sheet (Phase 33)

A longer answer opens as a loose sheet beside the paper. It is temporary until the reader keeps it.

- **A sheet is loose paper; the notebook is bound.** A sheet has no margin column. Its page references stand in the text, and the drag handle lies in the paper's edge. Kept, it gains the 52px margin and its folios. That column is the only difference a reader needs to see.
- **One dock.** Study sheet and Notebook are two tabs of the same dock, beside or below the PDF. Never a third panel, a floating window or a modal. A narrow dock names only the tab in front, a very narrow one neither.
- **A sheet asks before it takes room, when it must.** It opens by itself at most once per answer, and only if the PDF keeps 480px and the reader isn't in the middle of something. Otherwise the slip in the chat carries *Open*. It never takes the focus. A sheet the reader opens does.
- **Writing.** A 2px clay pen stroke marks the place being written. Text from before a lookup is dimmed to 55% until the checked version replaces it. A break is a dashed rule across the sheet with one sentence and *Continue*.
- **The reader's words are safe.** A change to them waits as a proof sheet (§10.19) under its block, and the footer counts them: *1 change to check*.
- **Footer.** One status on the left, one action on the right: *Stop* while writing, *Keep in notebook* at rest, *Show in notebook* once kept. *Undo change* stands beside it only while nothing has changed since the reply.
- **Slip at the edge.** *Put aside* leaves a paper slip at the PDF's edge: 32px wide, 44px on touch, clear of the scrollbar and the margin map. Its rule is `--strong-line`, and clay while a reply is still writing. The title is cut to fit; the tooltip and the accessible name have all of it.
- **Recent study sheets** takes the sheet's place in the dock, like the notebook's *Contents*. Each row says until when it is kept.
- **Focus stays where the work is.** When a pressed control goes away with what it did, focus goes to the next row, or to the control that follows from it. After a click it goes to the pane, so no caret or phone keyboard appears (`useKeepFocus`).
- **Long lists.** A block's text comes first, its tools right after. While a reply is written, only rows with something new are drawn again.

### 10.21 Plates

- **A plate is printed.** A 3px double rule above, serif title, drawing, source line, hairline below. No card, shadow or tint.
- **Clay means "this one".** At most one line, series or bar per plate is clay. A slider is graphite, because clay belongs to the line it moves.
- **Marks differ without colour.** Lines by dash and weight, bars by hatching, points by shape, always by name too. The order is fixed (`src/core/plates/marks.ts`): a mark's place picks its look, never its value.
- **Drawing labels** use text ink at 12px at every width. One drawing unit is one CSS pixel.
- **The axis holds still.** It is fixed from every slider's ends, so the curves move and the scale doesn't. It ends on a labelled tick.
- **Bars and areas start at zero.** There are no pie charts, 3D charts or second value axes.
- **A value is read in a line of text** under the drawing, never in a floating box. Its room is always kept. It works by pointer, touch and keyboard.
- **Every plate says where it came from.** *Drawn by AI from p. 6* needs an excerpt the model was given. An unverified source falls back to *Illustration by AI, with example values*. The saved image says the same.
- **Missing is said.** A gap in a line, a short dash in place of a bar, *Not reported* in words. Never zero.
- **A plate that can't be drawn says so** beside `spot-misprint`, with the reasons folded away. Half a plate is never shown.
- **Tools.** Reset values, Show source and Save as image follow the source line. A function plate reserves space for Reset values even at the original settings. A proof has no tools.
- **Reading order.** Name the figure with its title. Tab to *Read values*, the parameters, any cited pages and the tools in that order. Provide the same values in a table of up to 60 rows.
- **Revisions.** Preserve matching slider positions and show the previous marks briefly in dashed pencil. A reader edit waits for a proof.
- **Concept maps.** A solid line is stated in the paper and opens its passage. A dashed line is inferred and opens nothing. The legend under the map says so in words. Pressing an idea lists its links under the map, with *Cite selection* and *Remove link* where the map can be edited.
- **Timelines** are lists in order, *Not to scale* in words. **Comparisons** are real tables. The first column stays in view when the table scrolls sideways.
- **Linked words** carry a dotted clay underline. Pointing at one, or focusing it, lights its part and fades the others to 25%. A press holds that, and a second press or `Esc` lets go. A word lights one plate only, and one with nothing to point to is plain text.
- **Guess first.** The reader's line is thin dashed pencil with up to five round points, each a slider. The answer is left out of the drawing, the reading line and the table until asked for, then plotted over the guess. Both stay, with no score. A guess is never saved or sent.
- **Narrow plates.** Rows wrap and nothing is cut off. Under 200px a slider takes a row of its own. Under 240px the drawing shrinks whole, so what lies over it stays on it.

---

## 11. States and interaction

| State | Spec shipped in v0.8 |
| --- | --- |
| Rest | Transparent, `--muted` icon |
| Hover | `--hover` fill, `--ink` icon (only on `hover: hover` devices) |
| Pressed (momentary) | `--hover` fill and scale 0.96 over `--dur-1` |
| **On / selected** (`aria-pressed="true"`) | Recessed `--pressed-fill` and inner shadow, with a **3 × 12px clay bar** at the bottom as a non-color cue |
| On + hover | On fill plus a hover layer |
| Focus (keyboard) | 2px surface-color gap (`--focus-gap`), 2px `--focus-ring` and a faint 3px clay glow |
| Disabled | 38% opacity, no hover |
| Text selection | `--selection` (clay at 22–34%) |

Interaction rules:
- **Controls are not text**: `user-select: none` and the default cursor on buttons, tabs and menu items. Content stays selectable.
- **Undo instead of confirm** for recoverable destructive actions (delete a highlight or note, remove a recent document, close a tab).
- **Platform-true shortcuts**: show `⌘ ⌥ ⇧` on Apple platforms and `Ctrl Alt Shift` elsewhere. Key labels never wrap.
- Panels own their scroll (`overscroll-behavior: contain`).
- Touch: hit areas of at least 44px under `pointer: coarse`, without changing the visual size.

---

## 12. Motion

### 12.1 Tokens (`src/styles/motion.css`)

| Token | Value | Use |
| --- | --- | --- |
| `--dur-1` | 100ms | Press, hover, icon state |
| `--dur-2` | 160ms | Popovers, menus, tooltips, small fades |
| `--dur-3` | 240ms | Sheets, cards, panel content |
| `--dur-4` | 360ms | Page-level movement, column paging, view transitions |
| `--dur-pulse` / `--dur-spin` | 650ms / 800ms | Attention pulses, spinners (deliberately slower) |
| `--stagger` | 40ms | Between staggered items |
| `--ease-standard` | `cubic-bezier(.2, 0, 0, 1)` | Most changes |
| `--ease-enter` | `cubic-bezier(.05, .7, .1, 1)` | Things arriving |
| `--ease-exit` | `cubic-bezier(.3, 0, .8, .15)` | Things leaving |
| `--ease-spring` | A small `linear()` overshoot (≤ 3%) | Buttons and badges only, never panels or pages |
| `--exit-factor` | 0.7 | Exits run at 70% of the entrance duration |

### 12.2 Rules

1. Animate **opacity and transform** (and `clip-path`) only. Something that must move and resize (the reading lamp) is built from flat pieces positioned and stretched by transforms, so the motion never touches layout or a blur. Never animate layout, `box-shadow` or `backdrop-filter`. **Exception (Phase 18):** `stroke-dashoffset` may animate to draw lines on small inline SVG (≤ 640 × 320), never on the PDF. Drawn art uses the shared vocabulary (`.m-draw`, `.m-rise`, `.m-fade`, `.m-grow-x/y`, `.m-drop`, `.m-settle`, `.m-pop`, `.m-light`, `.m-converge`, `.m-slide`, `.m-press`), plays **once, on a cause**, finishes within about 900ms, and every keyframe animates **from** the hidden state, so removing the animation leaves the finished art. Returning desk and Library drawings use a shorter sequence (`data-replay`). Use `Ornament still` for static previews and handoffs.
2. Enter with `--ease-enter`; exit faster with `--ease-exit` × `--exit-factor`. Typical entrance: fade plus 4–8px of travel.
3. Every animation has a reduced-motion fallback (instant, or a plain fade). This covers the system setting *and* the app's own Motion preference.
4. Motion must explain something (where it came from, what changed, which direction). No idle loops, except sync breathing and loading indicators: `.m-loop-write` (loading) and `.m-loop-travel` (syncing) are the only drawn loops, and run only while the work does.
5. **No sound, ever.**
6. Never animate anything that would make the PDF canvas re-render.
7. Theme switching uses one view-transition wipe and disables all other transitions for that frame.

**Interruptible controls.** Menus move from their trigger and submenus move from the adjoining edge. Use a `--dur-2` transition for opacity and transform so a second press can reverse the exit from the current frame. Return focus on Escape and make the departing surface inert immediately. Keep its exit observer inside the same portal. Child animations must not delay removal. Both reader panels slide as a unit when opened. When a tab changes, only its content rises 4px over `--dur-2`, starting at 65% opacity.

The **reading lamp** glides between targets over `--dur-2` with `--ease-enter`, starting from wherever the light is if a new target arrives mid-move, and fades on and off over `--dur-3`. Its shade is twelve opaque pieces in one group whose opacity is the shade, so overlaps never darken and the 24px feather never stretches.

**Phase 28 rows.** All are instant under reduced motion, except the scrub card, which keeps a `--dur-1` fade.

| Motion | What moves | Timing |
| --- | --- | --- |
| Tooltip | Opacity, 4px of travel from the control | `--dur-2` enter; `--dur-1` fade when warm |
| Scrub card | Opacity, 6px from the rail. Then it follows the pointer with no easing | `--dur-2` enter |
| Placeholder slip | Opacity, 8px out of the page's edge | `--dur-3` enter, exit of `--dur-2` |
| Highlight removed | Wipes away in reading direction, as it was drawn | `--dur-3` exit, a quarter of `--stagger` per line |
| Highlight recoloured | The old colour fades over the new one | `--dur-3` standard |
| Second pass ring | Glides between marks on one page | `--dur-2` standard |
| Review card | *Again*: 8px down and .97. Others: 24px to the left. The next card rises | `--dur-3`, `--ease-standard` for movement; the next card waits 2 × `--stagger` |
| Search ticks | Settle in from the rail's outer edge, .4 × `--stagger` each, at most `--dur-4` | `--dur-2` |

**Phase 29 rows.** All are instant under reduced motion. Those marked † are also still when *Small touches* is off.

| Motion | What moves | Timing |
| --- | --- | --- |
| Library to reader and back | The book, card or thumbnail becomes the page, and its title travels to the top bar | `--dur-4` standard, a shared-element view transition |
| Book pulled out † | 8px up, starting with the click. **The file never waits for it** | 1.2 × `--dur-1` |
| Book back on the shelf † | Settles 4px down | `--dur-2` enter |
| Book under the pointer or keyboard focus | Lifts 4px independently of shelf arrival. Pressing lowers it to 1px, dragging releases it | `--dur-2` lift, `--dur-1` press |
| First visit to the shelf † | Books settle one after another, once per profile | `--dur-3`, .6 × `--stagger` each, at most 600ms |
| Opening the shelf again † | The same settle, brief. The first press ends it, and a page landing in its book replaces it | `--dur-2`, .2 × `--stagger` each, done within 320ms |
| Connections drawing † | Threads draw from this paper, then the papers appear | `--dur-3`, one `--stagger` each; done within 600ms |
| Calendar month | 12px from the direction of travel | `--dur-3` standard |
| Panes of a layout | Fade in where they stand | `--dur-3` enter |

**Phase 30 rows.** All are instant under reduced motion, and land in the same place. The one marked † is also still when *Small touches* is off.

| Motion | What moves | Timing |
| --- | --- | --- |
| Zoom | The pages in view, from their old size and place. The line being read stays still | `--dur-2` standard |
| Fits, side panels, Focus mode | The same. Fit page and Fit column choose their own place | `--dur-3` standard |
| Side panel | Opacity, 12px from its own edge. The desk edge, connected tabs and page pill glide with the page while the leaving panel clears over it | `--dur-2` fade enter, `--dur-3` standard travel; `--ease-standard` exit (`--exit-factor`) |
| Drawer backdrop | Opacity, with its drawer | `--dur-2` standard enter, `--dur-3` × `--exit-factor` standard exit |
| Row deleted | It fades 4px down where it was; the rows below close the gap over it | `--dur-2` exit; the gap, `--dur-2` standard |
| Row back (Undo) | The gap opens and the row fades in 4px up, or from where it still was | `--dur-2` enter; the gap, `--dur-2` standard |
| New note's card † | Its colour edge draws from the top | `--dur-3` enter |
| Line of a tab row or switcher, outline marker | Slides to the new choice. The outline marker fades in instead if it comes from another chapter or from out of view | `--dur-2` standard |
| Section opens or closes | What's below slides; new content is uncovered as it goes | `--dur-2` standard |
| Document details | Rises from the panel's foot and sinks back | `--dur-2` standard |
| Closed tab | It fades 4px down; the other tabs close the gap over it | `--dur-1` exit; the gap, `--dur-2` standard |
| Note and passage | The one not pointed at gets a little more of its own ink, after 80ms. It goes dark at once | `--dur-1` |

**Phase 33 rows.** All are instant under reduced motion.

| Motion | What moves | Timing |
| --- | --- | --- |
| Dock opens | The pane fades in from its own edge, the notebook 16px and the sheet 24px, while the page glides | `--dur-3` enter |
| Dock closes | It leaves by the same edge and fades | `--dur-3` × `--exit-factor` exit |
| Tab of the dock | Its clay line slides to the other tab | `--dur-2` standard |
| Block that arrives whole | Fades in 4px up, once. The line being written doesn't move | `--dur-3` enter |
| Pen | A short clay stroke draws and fades while text is on its way | `--dur-spin` × 2, repeating |
| Slip at the edge | Fades in 12px from the edge | `--dur-2` enter |
| *Kept in your notebook* | Rises 6px as it fades in | `--dur-2` fade, `--dur-3` travel, enter |

**Phase 34 rows.** Print once on arrival. Reopening, scrolling and resizing never replay the entrance.

| Moment | What moves | Time and easing | Reduced motion |
| --- | --- | --- | --- |
| Plate on its way | `loop-drafting`: axes with one line being written | existing `m-loop-write` | Still drawing |
| Plate printed | The double rule draws from the left. Title, key, sliders and foot fade in | `--dur-3`, enter | Appears |
| … its lines | Uncovered from left to right, 3 staggers apart | `--dur-4`, standard | Appears |
| … its bars | Grow from the zero line, at most 8 staggers | `--dur-3`, enter | Appears |
| … dots, areas, notes | Fade in once the lines are there | `--dur-3` after `--dur-4`, enter | Appears |
| Pointing at a value | The rule follows the pointer in the same frame. Only its coming and going fades | `--dur-1`, standard | Swap |
| Slider moves | Update paths, controls and the active reading in the same frame | none | Same |
| Reset | The sliders and curves glide back to the author's values | `--dur-3`, cubic out, from script | Jumps |
| Plate revised | The old lines stay as a dashed pencil ghost while the new ones are plotted over them. Then the ghost fades | `--dur-4`, after 2 × `--dur-4` | Swap |
| Drawing ↔ source | The body fades in | `--dur-2`, enter | Swap |

The dock beside or below the page (notebook, study sheet) moves it the same way when it opens, closes or changes sides. Only what the reader asks for glides: window resizes, dragged edges and fits that correct themselves do not. The layout changes once, before the first frame; transforms do the rest, and pages are redrawn after the glide.

**The shell's changing values stop at `.page-stack`.** An inherited custom property that changes on `.app-shell` restyles every page of the document, on each frame if it is animated. Reset any new one there. For the same reason, never write `:has(…) .page-folio`: use a sibling selector instead.

**Do not rely on `display` transitions.** Firefox skips them. An element that stays mounted but must leave uses `usePresence`, which hides it when its exit ends.

**Change first, then move.** A deletion is saved before its row moves; no motion may decide whether something happens. The list is already in its final state while `ListMotion` or `slideRows` plays from the places last seen on screen, so a second change goes on from there. Filtering, sorting, imports and another document just change.

**A row that passes over another is opaque and has a corner** (`--radius-xs` will do). Without one, Chromium draws its edges in the last theme's colours the first time it moves.

**Pointing never scrolls** the page or a panel. A passage out of view shows a clay tick on the margin map.

**A transition never holds the reader up.** Any press, scroll or key ends it at once and still does its job. If it isn't ready 200ms after the click, it is left out.

**Anything a reader can interrupt is a transition, not a keyframe.** A keyframe restarts, or jumps to its end. A transition (with `@starting-style` for arrivals) goes on from what is on screen, so a quick undo or a second change never flashes. Where `@starting-style` is missing, the element is simply there.

Examples in the product: the welcome entrance sequence (greeting → input → list, 6px rise, staggered), bookmark ribbon drop, highlight ink strokes, the theme wipe, link-peek cards, chapter cards, dialog scale 0.98 → 1 with fade.

---

## 13. Writing and copy (bilingual)

### 13.1 Voice

Calm, plain, helpful, a little warm. We speak like a good librarian: brief, specific, never cute, never alarmist.

- Say what happens: "Documents stay on this device." Not "Your data is 100% secure!!"
- Tell people how to proceed: "Press B to bookmark this page."
- AI is named honestly ("AI answer", "sent to your configured provider"), never "magic".

### 13.2 English

- **Sentence case** everywhere ("Reading ruler", "Open local PDF").
- Curly apostrophes and quotes (`’ “ ”`), an ellipsis character `…` (not three dots), an en dash for ranges.
- `…` at the end of commands that open a dialog or need more input ("Customize toolbar…").
- Paths use `›`: "Settings › Ambience".
- Shortcuts: `Ctrl + K`, `Shift + L` (spaces around `+`); `⌘` forms on Apple platforms.

### 13.3 Simplified Chinese

- **No `。` at the end of any UI string** (tests enforce this). Use `，` or `；` inside, and `？` or `！` only when truly a question or exclamation.
- A space between CJK and Latin letters or digits: `翻译与 AI`, `第 3 / 12 页`, `Ctrl + K`.
- Full-width punctuation; UI element names in 「」: `可在「设置 › 氛围」中开启`.
- Use `​` (zero-width space) at phrase boundaries in titles that may wrap.
- Keep the Chinese natural. Don't translate word for word from English.

### 13.4 Control labels

- Use nouns for switches and their palette or tray equivalents, such as “Navigation panel” and “Inspector”. On means the named feature is visible or active.
- Use verbs for action buttons, tooltips and the accessible names of icon-only buttons, such as “Hide navigation” and “Open local PDF…”.
- In Settings, name the value or feature at the control level, with short help below it. For a disabled dependency, name the action that enables it, such as “Turn on the reading lamp to adjust its shade”.

### 13.5 Terminology (use exactly these)

| English | 中文 | Notes |
| --- | --- | --- |
| LexiPDF | LexiPDF | Never translated |
| Reading desk (home) | 阅读工作台 | Tab or home button |
| Open documents (buffers) | 已打开文档 | "Buffer" is the internal and dev term; avoid it in UI copy |
| Inspector | 学习面板 | Right panel |
| Command palette | 命令面板 | |
| Reading lamp | 阅读台灯 | Concept icon list says 阅读灯 |
| Reading ruler | 阅读标尺 | |
| Inline word gloss | 页内生词注音 | Short form 页内注音 |
| Focus mode | 专注阅读模式 | |
| Auto-scroll | 自动滚动 | |
| Paper · Sepia · Dark (themes) | 纸张 · 护眼 · 深色 | |
| Draw area annotation · Place sticky note | 区域框选标注 · 添加便利贴批注 | |
| Lookup | 查词与追问 | Inspector tab |
| Library | 书架 | The complete document list |
| Collection | 分组 | A named group of documents in the Library |
| Glossary | 术语表 | Document glossary (tab label: Glossary / 术语) |
| Known word | 认识的词 | Words marked known by the reader, import, or maturity |
| Suggested gloss | 建议注音 | Level-aware gloss for above-tier unknown words |
| Cloze card | 挖空卡 | Review card showing a saved word as a gap in its source sentence |
| Reading level | 阅读难度 | Coverage band and meter in Document details and on desk cards |
| Notes in the margin | 页边笔记 | Comments shown beside their passages. Ticks when there's little room |
| Skim | 速读 | One pass over headings, first sentences, captions and the abstract |
| Figures | 图表 | Pages › Figures, the grid of figures, tables and algorithms |
| Cite this paper | 引用本文 | BibTeX / RIS for the open document |
| Cited N times | 被引用 N 次 | The ledger row on a reference's peek card |
| About this document | 关于本文档 | The overview in Document details |
| Second pass | 回看批注 | A walk through the reader's own marks |
| Placeholder | 夹页条 | A numbered slip at the page's edge. Not a bookmark (书签): it goes when the tab closes |
| Colour meanings | 颜色含义 | The reader's names for the five highlight colours |
| Recent lookups | 最近查词 | The lookup history, on this device only |
| On your desk | 已在你的书桌上 | A cited paper that is already in the Library |
| Connections | 文献关联 | The papers in the Library that cite this one, or that it cites |
| Cites / Cited by | 引用 / 被引 | Always from the open paper's side |
| Desk layout | 书桌布局 | Saved windows, with their documents and places |
| Shelf (view) | 书脊 | The Library is already 书架, so the view is named after the spines |
| Not on this device | 不在本机 | The record is here, the file isn't |
| Plate | 图版 | A figure LexiPDF draws. *Figure* 图表 belongs to the paper |
| Show me | 画给我看 | Selection action for a plate |
| Study sheet | 研习稿 | A temporary sheet beside the paper. *Page* 页面 stays the word for the notebook's |
| Recent study sheets | 最近的研习稿 | |

When a term is missing, search `src/i18n/en.ts` and `src/i18n/zh-CN.ts` before inventing one. Every new key must exist in both files.

---

## 14. Accessibility

| Requirement | Target |
| --- | --- |
| Text contrast | ≥ 4.5:1 (body and secondary text), in all three themes and their high-contrast variants |
| Non-text contrast | ≥ 3:1 for icons that carry meaning, input borders, focus rings, state indicators |
| State | Never by color alone. Pressed and selected states need a second cue (shape, bar, check, weight) |
| Focus | Visible on every interactive element, on every surface (`--focus-gap` set to the surface color) |
| Keyboard | Everything reachable and operable; menus and lists navigable with arrows; Esc closes |
| Names | Every icon-only button has an accessible name; toggles expose `aria-pressed` |
| Motion | Reduced-motion fallback for every animation |
| Touch | ≥ 44px hit areas on coarse pointers |
| Zoom | Layouts survive 200% browser zoom without overlap |

Check contrast with `node design/phase16/tools/contrast.mjs` (v0.7 tokens) and `node design/phase17/tools/contrast-depth.mjs` (Phase 17 tokens). The test suite's `tests/phase16Contrast.test.ts` checks the shipped pairs on every run.

---

## 15. Themes, paper modes and system preferences

- **Three interface themes**: Paper (light ivory), Sepia (eye-care), Dark (warm charcoal). Every design is delivered in all three.
- Use `.scroll-area` on scrolling containers, including the reader, Settings, palette results, buffer list, toolbar tray and peek cards. The shared rules use `--scrollbar-thumb`, a transparent track and a transparent corner where the tracks meet.
- Dark uses a 1px `--page-rim` outline at the page edge inside its shadow, with at least **1.4:1** contrast against `--desk`. The rim is decorative, transparent in Paper and Sepia, and stronger under `prefers-contrast: more`. The CSS outline requires no PDF redraw.
- **Paper modes** (how the PDF page itself is shown in dark reading): `white`, `sepia`, `dim`, `night`. Reading markers and ribbons are retuned per mode (≥ 4.3:1 on their paper), and figures can keep their color in night mode.
- **`prefers-contrast: more`**: lines and secondary text step up, hairlines become 1px, grain turns off.
- **`prefers-reduced-transparency`**: frosted bars and floats become solid.
- **`forced-colors`**: focus and accent hand over to the system `Highlight`; grain, light and vignette turn off.
- **`prefers-reduced-motion`** plus the in-app Motion preference: animations become instant or plain fades.

---

## 16. Asset production and file conventions

### 16.1 Formats

| Asset | Format | Rules |
| --- | --- | --- |
| Icons | SVG (24 × 24 viewBox) **and** lucide IconNode data | `stroke="currentColor"`, no hard-coded colors (except a documented accent via `style="… var(--icon-accent, #c0603c)"`), no transforms, no IDs, no embedded raster |
| Illustrations | SVG (160 × 120 or proportional) | §9.2 variables; `<title>` for the accessible name; no fonts or text |
| Textures | SVG `feTurbulence` tile, 180px | Static, inlined as a data URI token |
| Logo and app icons | SVG masters → PNG via `brand/render.sh` | Generated from `build-svgs.sh`, never hand-edited PNGs |
| Mockups | HTML boards using the real tokens (see `design/phase17/mockups/`) or design-tool files exported to PNG at 1× and 2× | Must show light, sepia and dark |
| Screenshots | PNG, 1280 × 800 or 1440 × 900 desktop; 375 × 812 phone | Real app or board; no fake data that looks like real people |

- Optimize SVGs (remove editor metadata), keep paths readable, and use XML comments sparingly (**no `--` inside comments**: it breaks XML parsers).
- Validate every SVG renders (for example `rsvg-convert file.svg -o /tmp/check.png`).

### 16.2 Naming and location

- File names are `kebab-case`, descriptive and in English: `empty-bookmarks.svg`, `mini-page-active.svg`.
- Work for a phase goes in `design/phase<N>/` with a `README.md` that lists every file, its purpose and the PR or feature that will use it.
- Don't edit `src/`, `public/` or `tests/` as part of a design task unless the brief says so. **Never touch `android-port/`** (on hold).
- Generated files say so in a header comment and name their generator.

### 16.3 Previewing

- The v0.7 app: `npm run dev` (port 5173).
- The Phase 17 board, from the repository root: `python3 -m http.server 5299 --bind 127.0.0.1`, then open `/design/phase17/mockups/`. Use `?lang=en` for English and `?frame=N&scale=S` to inspect one frame.

---

## 17. Hand-off brief, review checklist and definition of done

### 17.1 Brief template (copy this when delegating)

```
Task:            <what to design or draw, one sentence>
Where it lives:  <screen / component / file path>
Phase & status:  <release and design status> (v0.8 uses §6.2 and §10)
Audience/use:    <who sees it, when>
Inputs:          <screens, copy (en + zh-CN), data, sizes>
Constraints:     style guide §0 quick rules; tokens only; desktop first; no sound; android-port untouched
Deliverables:    <files + formats (§16)>, light + sepia + dark, en + zh-CN where text appears
Done when:       §17.3 checklist passes; contrast check run; README updated
```

### 17.2 Review checklist

**Look**
- [ ] Warm neutrals only; a single clay accent, used sparingly
- [ ] Serif only for content; sans for controls; weights ≤ 560; no text under 12px
- [ ] Radii, spacing and type sizes from the scales
- [ ] Hairlines for separation; shadows only on floating things; warm shadows in light
- [ ] Icons: 24 grid, 1.75 stroke, outline, consistent optical size; Sparkles only for AI
- [ ] Works in light, sepia and dark; nothing designed for one theme only

**Behavior**
- [ ] Every state shown: rest, hover, pressed, on, focus, disabled (and loading or empty where relevant)
- [ ] "On" never looks like "hover"; state has a non-color cue
- [ ] Motion specified with tokens, plus its reduced-motion fallback; no sound
- [ ] Every control's hit area is at least 32 × 32 (44 on touch), extended with `.hit` where the look is smaller (§4.4)
- [ ] Motifs and ornaments follow §9.7: on an existing surface, one motif per view, nothing behind body text or on the PDF, gone in high contrast

**Words**
- [ ] English and Chinese provided; Chinese without a final `。`; CJK–Latin spacing; terms from §13.4
- [ ] Commands that open dialogs end with `…`; shortcuts formatted per platform

**Access**
- [ ] Contrast checked (text ≥ 4.5:1, UI ≥ 3:1) in all themes and high-contrast
- [ ] Focus visible on every surface; keyboard path described; accessible names given

**Files**
- [ ] SVGs valid and render; `currentColor` and documented variables; kebab-case names
- [ ] Phase folder README updated; nothing changed outside the brief's scope

### 17.3 Definition of done

A design or asset is done when it passes the checklist above, has been viewed at 1× in all three themes, has both languages wherever text appears, the relevant contrast script exits 0, and its README entry says where it goes. For anything that will touch app code: `npm run typecheck`, `npx vitest run` and `npm run build` stay green, main JS < 500 kB, and the CSS growth stays inside the phase budget.

---

## 18. Reference index

| What | Where |
| --- | --- |
| Color, radius, spacing and type tokens (source of truth) | `src/styles/tokens.css` |
| Motion tokens | `src/styles/motion.css` (mirrored in `src/utils/motionTokens.ts`) |
| Guard tests (no stray radii, font sizes, colors, easings; weights ≤ 560; theme colors) | `tests/phase16Tokens.test.ts`, `tests/phase15MotionTokens.test.ts` |
| Contrast tests | `tests/phase16Contrast.test.ts`; `design/phase16/tools/contrast.mjs`; `design/phase17/tools/contrast-depth.mjs` |
| Phase 16 design kit (tokens, 41 refinement details, icons, logo, copy, review board) | `design/phase16/` (start with `README.md` and `details.md`) |
| Phase 17 kit (layered desk tokens, board, illustrations, icons, textures) | `design/phase17/README.md` |
| Phase 21 placements, triggers and reserved artwork | [Design brief and asset inventory](phase21/README.md) |
| Phase 33 study sheet | [Plan and evidence](../plans/33-phase33-study-sheet.md), [design kit](phase32/README.md), [copy](phase32/copy/strings.md), [motion](phase32/motion/spec.md) |
| Phases 25–27 and 31 Ask, suggestions, permissions and notebook | [Design kit](phase31/README.md) |
| Phase 30 page and panel glides, list rows, markers, sections, closing tabs, note and passage | [Proposal](../plans/proposal-motion-and-interaction.md), [pages and panels](../plans/30-phase30-continuity.md), [lists and markers](../plans/30-phase30-wave-b-lists-and-markers.md), [evidence](phase30/evidence/), [resolution](../resolutions/30-phase30-resolution.md) |
| Phase 29 references on your desk, connections, layouts, shelf, calendar and transitions | [Brief](phase29/brief.md), [work orders](phase29/work-orders.md), [copy](phase29/copy/strings.md), [motion](phase29/motion/spec.md), [evidence](phase29/evidence/), [resolution](../resolutions/29-phase29-resolution.md) |
| Phase 28 tooltips, selection, scrub, second pass, meanings, lookups, placeholders and review stack | [Brief](phase28/brief.md), [work orders](phase28/work-orders.md), [copy](phase28/copy/strings.md), [motion](phase28/motion/spec.md), [evidence](phase28/evidence/), [resolution](../resolutions/28-phase28-resolution.md) |
| Phase 24 margin notes, Figures, ledger, Cite, skim and overview | [Brief](phase24/brief.md), [work orders](phase24/work-orders.md), [copy](phase24/copy/strings.md), [evidence](phase24/evidence/), [resolution](../resolutions/24-phase24-resolution.md) |
| Phase 23 Library, search, icons and review board | [Design kit](phase23/README.md), [brief](phase23/brief.md), [resolution](../resolutions/23-phase23-resolution.md) |
| Phase 22 learning surfaces, tokens, icons, artwork and review board | [Design kit](phase22/README.md), [brief](phase22/brief.md), [resolution](../resolutions/22-phase22-resolution.md) |
| Plans and decisions | `plans/16-phase16-visual-redesign.md`, `plans/17-phase17-motion-buffers-and-toolbar.md`, `plans/22-phase22-learn-what-you-read.md`, `resolutions/16-phase16-resolution.md`, `resolutions/22-phase22-resolution.md` |
| Interface copy | `src/i18n/en.ts`, `src/i18n/zh-CN.ts`, `design/phase16/copy.md`, `design/phase22/copy/strings.md` |
| App icons and favicon | `public/favicon.svg`, `public/icons/`, `public/manifest.webmanifest` |
| Concept and morph icons in code | `src/components/icons/index.tsx`, `src/components/icons/morph.tsx` |
| Annotation colors | `src/core/pdf/annotationStyles.ts` |

## Changelog

- **v2.3 (2026-12-28, Phase 33):** Added the study sheet (§10.20), its icon (§7.3), two empty-state drawings (§9.3), its motion (§12.2) and two terminology rows (§13.5).
- **v2.2 (2026-12-28, Phases 25–27 and 31):** Added the assistant and the notebook (§10.19), five icons (§7.3) and three empty-state drawings (§9.3).
- **v2.1 (2026-12-24 · app v0.18.0, Phase 30):** Things already on screen move from where they were (§12): pages, panels, list rows, markers, sections and closed tabs. Added three rules: change first, then move; a row that passes over another is opaque and has a corner; pointing never scrolls. Tabs and switchers draw one sliding edge or underline (§10.3, §10.10).
- **v2.0 (2026-12-23 · app v0.17.0, Phase 29):** Added page flags as data (§2.4), the desk icons (§7.3), the shelf's laid paper and spine label with two more surfaces (§9.7), the Phase 29 surfaces (§10.18), their motion and the rule that a transition never holds the reader up (§12), and six terminology rows (§13.5).
- **v1.9 (2026-12-22 · app v0.16.0, Phase 28):** Drawn tooltips replace native ones (§10.12 rewritten). Added four concept icons (§7.3), the placeholder slip and three drawings (§9.7), the Phase 28 surfaces (§10.17), their motion and the rule that anything interruptible is a transition (§12), and four terminology rows (§13.5).
- **v1.8 (2026-12-19 · app v0.15.0, Phase 24):** Added margin notes and ticks, the Figures grid, the ledger row, Cite this paper, the skim mask and chip, and About this document (§10.16). Added the mark meanings for the pilcrow and `StickyNote` and the Phase 24 lucide icon list (§7.2, R12, R43, R44), and six terminology rows (§13.5).
- **v1.7 (2026-12-17 · app v0.14.0, Phase 23)** documents the Library, collection tabs, unavailable files, pin lozenge and search scopes (§10.15), with Library and Collection terminology (§13.5).

- **v1.6 (2026-12-14 · app v0.13.0, Phase 22):** Added the six Phase 22 concept icons (§7.3), three margin drawings and two glyphs (§9.3, §9.7), learning surface specifications for word marks, cloze face, thumb index, level rule, and glossary rows / term peek (§10.14), and five bilingual terminology rows (§13.5).
- **v1.5 (2026-12-12 · app v0.12.0, Phase 21):** Added remaining Phase 18 illustrations, reading-aid previews, finish seal, shareable session print rule, and Settings › About colophon.

*Maintainers: update this guide whenever tokens, components or rules change. Bump the version line at the top.*
