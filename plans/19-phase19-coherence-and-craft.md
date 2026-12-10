# Phase 19 proposal: coherence and craft — one desk, one grammar (v0.9, for review)

> **Status: proposal, awaiting review.** No implementation code until it is approved.
> **Where it comes from:** a visual audit of v0.8.0 on 2026-12-09 (dev server, sample document, Paper / Sepia / Dark, 1440 × 900 and 1280 × 800, English UI), plus a scan of the CSS under `src/`. §0 lists every finding with its evidence.
> **Relation to Phase 18:** the Phase 18 kit (`design/phase18/`: ornament, drawn motion, hit-target audit) is still under review and not implemented. Phase 19 doesn't propose any new ornament or illustration. It works on **consistency, hierarchy and the defects found in this audit**, and it uses Phase 18 only where they overlap (hit targets, the spot art for empty space). It can land before, after or between Phase 18 PRs. §8 explains the order.
> **Scope: desktop only.** `android-port/` stays paused. The mobile web layout must not regress.
> **Constraints unchanged:** Local-First; main entry `< 500 kB`; main CSS ratchet (`tests/phase17Details.test.tsx`); zero extra `PdfPage` canvas redraws; en / zh-CN dictionaries aligned (no trailing `。` in Chinese); `prefers-reduced-motion` and Settings › Motion respected; **no sound**; durations and curves only from `motion.css`, colours only from `tokens.css`; use LexiPDF branding only.

---

## 0. Audit

Phases 16 to 18 gave LexiPDF its vocabulary: a palette, a type pairing, a layered desk, motion, and now ornament. The vocabulary is good. The **grammar** is where it slips. The same job is done in different ways, sizes and spacings are picked by hand, and some facts appear three times while some panels are mostly empty. Below are the findings, in four groups.

### 0.1 Visible defects (V)

| # | Finding | Evidence |
| --- | --- | --- |
| V1 | **The reading area has a horizontal scrollbar it doesn't need.** `.reader-scroll` overflows by 2px at fit-page, so an 8px horizontal track appears under the desk. In Dark, the scroll corner where the two tracks meet is drawn as a **white square**, because no `::-webkit-scrollbar-corner` rule exists | `reader-scroll` `scrollWidth 854` / `clientWidth 852` at 1440 × 900; `app.css:227-245` styles track and thumb only |
| V2 | **Settings uses the native scrollbar.** `.settings-content` is not in the styled-scroller list, so in Dark it shows a light system scrollbar next to the warm one in the reader | `app.css:218` `:where(.reader-scroll, .welcome-scroll, .sidebar-content, .float-scroll, .inspector-body, dialog)`; `getComputedStyle(.settings-content).scrollbarColor === 'auto'` |
| V3 | **"Hide navigation" with its switch on.** In the ⋯ menu and the command palette, the panel toggles use the action label (*Hide navigation*, *Hide inspector*) next to a state control that reads **on** while the panel is visible. It reads as "hiding is on", which is the opposite of what's true | `shellActions.tsx:134` label flips between `topbar.hideNav` / `topbar.showNav`; menu switch `aria-checked="true"`; palette shows *Hide navigation · On* |
| V4 | **The floating toolbar covers the page footer at fit-page.** The pill sits over the bottom of the page, where running footers and page numbers are printed | 1440 × 900: page bottom 860, pill 842–884; 1280 × 800: the footer line of the sample is under the pill |
| V5 | **The page pill isn't centred on the page.** The pill is centred on the window (x = 720) but the page is centred in the reading column (x = 686). The 34px offset is easy to see because the pill sits straight above the page | Measured at 1440 × 900 with the sidebar (260) and inspector (304) open |
| V6 | **The ⋯ menu is taller than the window.** 28 rows, 1024px of content in an 843px panel. *Settings*, the last row, is cut off and nothing shows that the menu scrolls | `.float-scroll` `scrollHeight 1024` / `clientHeight 843` at 900px tall |
| V7 | **The document tab truncates with space to spare.** *The Architect… Intelligence* is cut in the middle while 1,000px of the tab row is empty | `annotations.css:560` `.document-tab { max-width: 210px }` |
| V8 | **Settings form details.** *PDF page appearance* is both the group heading and the label of the only control under it. Slider values (*45%*, *50%*) sit on their own line under the slider. *Shade* and *Warmth* look active while their parent is *Off* | Settings › Reading and › Ambience, all themes |

### 0.2 System drift (S)

The tokens exist but are not always used. Today's guard tests catch colours, radii, type sizes, durations and shadows. They don't catch sizes, spacing or stacking.

| # | Finding | Evidence |
| --- | --- | --- |
| S1 | **15 different control heights.** 28px (15×), 26 (15), 36 (11), 34 (11), 32 (10), 30 (8), 24 (8), 29 (4), 27 (3), 20 (3), 44, 39, 25, 22, 42. Neighbours that do the same job differ by 1–3px, which reads as "almost aligned" | `grep` of `height` / `min-height` in `src/**/*.css`; the Phase 18 hit-target audit records the same spread from the pointer side |
| S2 | **Spacing tokens are the minority.** 402 off-grid pixel values (3, 5, 6, 7, 9, 10, 13…) in padding, margin, gap and inset, against 170 uses of `var(--space-*)`. Style guide rule 9 asks for the 4px grid | e.g. `navigation.css:105` `padding: 0 9px 0 7px`, `peek.css:83` `padding: 5px 12px 6px`, `ambience.css:88` `padding: 7px` |
| S3 | **No stacking scale.** 23 different `z-index` values (−2 to 60) chosen locally. The Phase 17 popover hand-off bug (resolution §1.2 #3) is the kind of defect this produces | No `--z-*` token in `tokens.css` |
| S4 | **One literal radius left:** `ambience.css:355` `border-radius: 18px` (off the 4 · 8 · 12 · 16 · 24 scale) | — |

### 0.3 Hierarchy and redundancy (H)

| # | Finding | Evidence |
| --- | --- | --- |
| H1 | **One control does four jobs.** The segmented control is used for panel navigation (sidebar *Outline / Pages / Bookmarks / Search*; inspector *Translate / Notes / Vocabulary*), for a mode inside a panel (*Lookup / Page Bilingual*) and for a value (every Settings choice). In the inspector two identical segmented bars are stacked, so the page has no levels: nothing says the second bar belongs to the first tab | Reader, inspector open |
| H2 | **The same fact, three times.** The document title appears in the top bar, the tab and *Document details*. Reading progress appears as the chrome line on the top edge, the line under the tab, and the bar in *Document details*. Each copy costs attention and makes the screen look busier than it is | Reader, default layout |
| H3 | **Two shortcuts in one composer.** On the welcome desk, the placeholder says *Ctrl + O* and the key chip in the same box says *Ctrl K* (no `+`, a different action) | Welcome desk |
| H4 | **Help that doesn't apply.** The palette footer tells English users that *Chinese commands also match pinyin initials* | `en.ts:857` `palette.pinyinHint` |
| H5 | **The loudest thing in a new dialog is the close button.** Settings opens with focus (and the clay focus ring) on ✕, which then outweighs the title and the active category | Settings, opened from the palette |
| H6 | **Panel titles are mixed.** *Navigation* and *Inspector* are small sans labels; *Settings*, *General* and *Reading ambience* are serif titles; *Document details* is a caps group label. There isn't a rule for which is which | Reader and Settings |

### 0.4 Composition and themes (C)

| # | Finding | Evidence |
| --- | --- | --- |
| C1 | **The inspector is mostly empty.** On *Translate*, about 60% of its height is blank between the input and the *Document details* card at the bottom. The card is detached from everything above it | 1440 × 900, all themes |
| C2 | **The welcome desk is top-heavy.** The greeting, composer and one *Start here* row fill the top half. The lower 40% is empty desk. The 6px clay mark before the greeting reads like a text cursor at a glance | `app.css:1013` `padding: 18vh …`, `.welcome-mark` |
| C3 | **In Dark, the page edge almost disappears.** With *Night invert*, the page and desk are close in lightness, and the contact shadow from Phase 17 doesn't show on charcoal. The page reads as a slightly different patch of desk instead of a sheet on it | Dark, sample document |
| C4 | **Theme reveal misregisters.** Once, during the circular theme reveal, the old and new PDF frames were drawn at different scales (the title appeared twice). It happened while the viewport was resized, so it may need that to reproduce | Observed once; needs a repro before it becomes a task |

**What this audit did not cover:** Chinese UI, touch and coarse-pointer layouts, high contrast and forced colours, Firefox (the pane is Chromium), long or multi-column real papers, split windows, and the annotation and study flows beyond a glance. W9 adds those to sign-off.

---

## 1. Direction: one desk, one grammar

> **Every control comes from a small set of sizes, every gap from the scale, every layer from a stack, and every fact is shown once, where you look for it.**

Phase 19 adds almost nothing you can point at. Success looks like the same screens with fewer kinds of things on them, all lined up. Four rules follow from the line above.

1. **Sizes come from a scale.** Four control sizes, one spacing scale, one stacking scale. Guard tests enforce them, the same way the colour and radius guards already work.
2. **Navigation looks different from choice.** Switching *where you are* (a panel's view) uses **index tabs**, borrowed from the desk: a card file's tabs, which Phase 18 already drew as an ornament. Choosing *a value* uses the segmented control. A mode inside a tab is a smaller, quieter control under the tabs.
3. **Say it once.** Each fact has one home and, at most, one glanceable echo.
4. **A label describes what the control shows.** A switch is labelled with a noun (*Navigation panel*), and on means the thing is there. Verbs belong to buttons and tooltips.

---

## 2. Workstreams

### W1 · Fix the visible defects (V1–V8)

| # | Fix |
| --- | --- |
| V1 | Find the source of the 2px overflow (likely page width plus the scrollbar gutter at fit-page) and fix it in the fit calculation, not with `overflow-x: hidden`. Add `::-webkit-scrollbar-corner { background: transparent }` to the styled list. Test: at fit-page and fit-width, `scrollWidth <= clientWidth` for 3 viewports |
| V2 | Turn the styled-scroller list into one class (`.scroll-area`) used by every scrolling container: settings, palette results, buffer list, tray, peek card. A test lists every element with `overflow: auto` in the main views and checks it has the class |
| V3 | Panel toggles get **noun labels when they're shown with a state control** (menu, palette, toolbar tray): *Navigation panel*, *Inspector*. The top-bar buttons keep the verb in their tooltip and `aria-label` (*Hide navigation*), because a button performs an action. New keys: `shell.navPanel`, `shell.inspectorPanel` (en + zh-CN) |
| V4 | Fit-page fits the page to the **visible** height: reader height minus the pill and its gap (`--pill-reserve`, about 64px) whenever the pill is shown. The page always stops above the pill at fit-page. Other zooms are unchanged. No extra canvas redraws: it's the same single render at a different scale |
| V5 | Centre the page pill on the **reading column** (the L1 desk card), not the window. The top bar becomes a three-track grid whose middle track follows the desk card's left and right edges, taken from the same sidebar and inspector widths the layout already uses. With both panels closed nothing changes |
| V6 | Restructure the ⋯ menu (W6). Short term: whenever a float panel scrolls, show the `--scroll-shade` on its bottom edge too (U8 only does the top) |
| V7 | Tabs grow to fit their name, up to `min(320px, 40%)` of the row. They shrink only when the row overflows, the same way browser tabs do. Middle truncation stays as the fallback |
| V8 | Settings form rules (W7) |

### W2 · Size, spacing and stacking scales

**Control sizes.** Four tokens replace the fifteen heights. The fine-pointer hit area follows the Phase 18 rule: anything smaller than 32 gets an invisible `.hit` extension.

| Token | Fine pointer | Coarse pointer | Used for |
| --- | --- | --- | --- |
| `--control-xs` | 24 | 32 | Close and remove buttons inside rows and tabs; colour dots |
| `--control-sm` | 28 | 44 | Icon buttons in panels, page-pill arrows, popover tools, menu-row trailing controls |
| `--control-md` | 32 | 44 | Top-bar and toolbar buttons, menu rows, text buttons, segmented options, text fields, tabs |
| `--control-lg` | 40 | 48 | Primary actions (*Open PDF*), the welcome composer's buttons, the palette input |

Every value in S1 maps to one of these four (for example 26, 27, 29 and 30 become 28 or 32; 34 and 36 become 32 or 40; 39 and 42 become 40). The mapping table goes into the PR. The tab bar (36) and top bar (52) are bars, not controls, so they keep their heights.

**Spacing.** No new tokens. A codemod rewrites off-grid values to the nearest step of `--space-*`, rounding by sight, and a few cases are fixed by hand after review. A new **ratchet test** counts off-grid pixel values in padding, margin, gap and inset. It starts at today's 402 and can only go down. The target at the end of Phase 19 is ≤ 40, which leaves room for genuine optical nudges. Each one keeps an `/* optical */` comment.

**Stacking.** One scale in `tokens.css`, with a test that rejects any literal `z-index` above 2 outside it:

| Token | Value | Layer |
| --- | --- | --- |
| `--z-page-overlay` | 10 | Text layer, highlights, lamp, ruler, margin map |
| `--z-desk-chrome` | 20 | Page pill, page tag, floating toolbar, banners |
| `--z-panel` | 30 | Overlay sidebar (narrow windows), split divider |
| `--z-float` | 40 | Menus, popovers, peek, selection popover |
| `--z-modal` | 50 | Settings, palette, dialogs and their backdrop |
| `--z-toast` | 60 | Toasts (above modals, so *Undo* stays reachable) |
| `--z-drag` | 70 | Drag ghosts |

Local stacking inside a component (0–2) stays literal.

### W3 · Navigation vs choice

- **Index tabs** for panel views (the sidebar's 4 views and the inspector's 3). Labels sit on the frame; the active tab is the L2 sheet with a 2px clay edge at the top, joined to the panel below with the concave-shoulder join that Phase 17 built for document tabs. No track and no slider. Rows are `--control-md`, and labels are `--text-sm` at weight 560 when active.
- **Modes inside a tab** (*Lookup / Page bilingual*, any future sub-mode) become a small **text switcher**: two or three words at `--text-xs`, the active one in `--ink` with a 2px underline, and the rest in `--frame-ink-soft`. It's clearly smaller than the tabs above it, so the levels read at a glance.
- **The segmented control** stays for values, which means mostly Settings and the theme menu. It is now the one place a well with a sliding sheet appears.
- The sidebar's four views need about 280px at `--text-sm`. Below that width, *Search* becomes an icon tab with a tooltip. The sidebar's minimum width stays 240.

### W4 · Say it once

| Fact | Home | Echo (at most one) | Removed |
| --- | --- | --- | --- |
| Document title | Top bar (serif, as today) | Tab label | The title line in *Document details* (it moves into the card's tooltip and the file-info row) |
| Reading progress | The line under the active tab | — | The chrome line on the top edge when the tab bar is visible (it stays when the bar is hidden or in focus mode); the bar in *Document details* becomes the text *Page 1 of 4 · 25%* |
| Page number | Page pill | Page tag beside the page while scrolling (U6) | — |
| Open documents | Tab row | Rail badge when the tab row is hidden | The ⋯ row's count badge when the tab row is visible |

### W5 · Panels with a purpose

- **Inspector, *Translate* tab.** *Lookup history* already exists (`TranslatePanel.tsx:61`), but it renders only when it has entries, so a new reader sees an empty panel. Give it a resting state: with no history, the space shows the Phase 18 *parallel text* spot drawing and one line of help, *Select text on the page, or type a word.* That's the only illustration W5 uses. With history, the list fills the space between the input and the details footer and scrolls there, instead of growing the panel.
- ***Document details*** becomes a collapsible footer row: *4 pages · 7.2 KB · Page 1 of 4* collapsed, with the full card on expand. It no longer floats as a detached card.
- **Notes / Vocabulary** already have Phase 17 empty states. Check they use the same composition: drawing, one line, one action, vertically centred in the remaining space.

### W6 · The ⋯ menu as a short, ordered list

The menu has grown one row at a time to 28 rows. Proposed: **at most 16 rows**, nothing cut off at 800px, and every command still reachable from the palette.

1. **Document**: Open local PDF…, Switch open document…, Export annotated PDF…
2. **Find**: Find in document, Command palette
3. **View**: a single row of three icon buttons for *Fit width / Fit page / Fit column*, with the current one pressed; then switches for *Navigation panel* and *Inspector*, and *Two-page view*, *Trim margins*; *Rotate clockwise* as a button row
4. **Reading aids** ▸ submenu: lamp, ruler, auto-scroll, inline gloss, focus mode (all switches, with their shortcuts)
5. **Windows** ▸ submenu: Split vertically, Split horizontally
6. Jump back / forward leave the menu; they stay in the palette and keep their shortcuts (Alt + ← / →)
7. Customize toolbar…, Settings…

Submenus open to the left (the menu is at the window's right edge) with the Phase 17 float-rise motion, and they work with ← / →. This changes nothing about `useShellActions()`: the menu gets a `layout` describing groups and submenus, and the palette ignores it.

### W7 · Settings polish

- **Label ladder**: pane title (serif `--text-xl`) → group label (caps `--text-xs`, `--tracking-label`, `--frame-ink-soft`) → control label (`--text-sm`, `--ink`) → help (`--text-xs`, `--muted`, max 62ch). A group with a single control drops its group label and uses its control label only (fixes *PDF page appearance* twice).
- **Slider rows**: label on the left, value on the right of the same line (tabular numerals), slider below at full width.
- **Dependent controls**: when the parent is *Off*, dependents stay visible but are set to `aria-disabled`, at 40% opacity, with a one-line hint (*Turn on the reading lamp to adjust its shade*). They keep their layout, so turning the parent on doesn't shift the pane.
- **Initial focus**: opening Settings focuses the active category in the left list, not ✕. Keyboard users still reach ✕ with Shift + Tab or Esc.
- **Segments** grow to `--control-md` (Phase 18 finding #4).

### W8 · Themes: Dark and Sepia at the same fidelity as Paper

- **Page rim in Dark**: a 1px `--page-rim` (white at about 6%) around the page on the inside of its shadow. It's a CSS outline, so no canvas redraw. Contrast test: rim against desk ≥ 1.4:1 (decorative, so below the 3:1 for UI shapes, but measured).
- **Desk vs frame in Dark**: increase the L0/L1 lightness step by one level (`--frame` darker, desk unchanged) if the review board shows it's needed; the contrast matrix already has the pairs.
- **Theme reveal**: reproduce C4. If it happens on resize, end the transition immediately (`skipTransition()`) whenever the reader resizes during a reveal.
- **Greeting mark** (C2): keep the clay mark, but turn it into the Phase 18 *page mark* ornament, or remove it. Decision D7.

### W9 · Visual regression snapshots

Today, visual sign-off is three manual Firefox passes (Phase 17 resolution §4.3). Phase 19 adds a small **snapshot script** with no new dependency: `tools/visual-snapshots.mjs` drives Firefox Headless BiDi (as the Phase 17 sign-off already did), opens a fixed matrix of states, and writes PNGs to `design/phase19/snapshots/<date>/`. A review page shows them side by side with the previous set.

Matrix: 3 themes × 2 viewports (1440 × 900, 1280 × 800) × 8 states (welcome, reader default, ⋯ menu, palette, Settings › General, Settings › Reading, inspector notes empty, focus mode), plus zh-CN and reduced motion for the reader default. That's 52 images. It's a review aid, not a pixel-diff gate: the goal is that nobody has to remember which screens to check.

---

## 3. Design assets (`design/phase19/`, prepared before implementation)

| Path | What it is |
| --- | --- |
| `tokens/scale.next.css` | `--control-*`, `--z-*`, `--pill-reserve`, `--page-rim`, with the S1 mapping table as comments |
| `mockups/index.html` | Review board: before / after for V1–V8, index tabs vs segmented vs text switcher, the inspector with the lookup-history resting state, the restructured ⋯ menu, the Settings label ladder, Dark page rim; all three themes |
| `tools/spacing-audit.mjs` | Lists off-grid spacing by file (the ratchet's source) |
| `tools/visual-snapshots.mjs` | W9 |

---

## 4. Order of work

| PR | Contents | Depends on |
| --- | --- | --- |
| A | **Defects**: V1, V2, V3, V5, V7, plus the bottom scroll shade from V6 | — |
| B | **Scales**: `--control-*`, `--z-*`, spacing codemod, three guard tests (heights, spacing ratchet, z-index). Absorbs the Phase 18 hit-target fixes if Phase 18 hasn't shipped them yet | A |
| C | **Fit-page reserve** (V4), with draw-count tests | A |
| D | **Navigation vs choice** (W3) and **say it once** (W4) | B |
| E | **Inspector** (W5) and **⋯ menu** (W6) | B, D |
| F | **Settings polish** (W7) and **themes** (W8) | B |
| G | Snapshot script (W9), sign-off, `0.9.0`, style guide v1.2 (control sizes, z-scale, navigation vs choice, label grammar), `resolutions/19-*.md` | All |

---

## 5. Decisions for you

| # | Question | My recommendation |
| --- | --- | --- |
| D1 | Should Phase 19 land before Phase 18's ornament work, or after it? | **Before**, at least PRs A–C. Ornament on top of uneven spacing and sizes magnifies the unevenness; the scales also give Phase 18 a clean base |
| D2 | Four control sizes (24 / 28 / 32 / 40)? | **Yes**. The alternative is three (28 / 32 / 40), which drops the 24px close button; I'd keep it for density in tabs |
| D3 | Index tabs for panel views (W3)? | **Yes**. Alternative: keep segmented tabs but make the mode switcher visibly smaller. Both are on the board |
| D4 | Fit-page reserves room for the toolbar (V4)? | **Yes**, only at fit-page and only when the pill is visible. Alternative: an opaque bottom band for the pill, which costs desk space at every zoom |
| D5 | Remove the duplicate title and progress (W4)? | **Yes** as in the table. If you'd rather keep the top-edge progress line, keep it and drop the tab line instead: one of them must go |
| D6 | ⋯ menu with two submenus (W6)? | **Yes**. Alternative: keep it flat but move reading aids to the toolbar's defaults; that changes Phase 17's "default layout unchanged" promise |
| D7 | The welcome greeting's clay mark? | **Replace it with the Phase 18 page mark** if Phase 18 is approved; otherwise remove it |
| D8 | An empty state for *Lookup history* in the inspector (W5)? | **Yes**, with the Phase 18 spot drawing; if Phase 18 is declined, use one line of help without a drawing |
| D9 | Snapshot script without a pixel-diff gate (W9)? | **Yes** for now; a gate can follow once the snapshots are stable across runs |
| D10 | CSS budget | **No growth**: Phase 19 should leave the main CSS at or below today's 132.96 kB. The codemod and removed duplicates should more than pay for W3, W6 and W7 |

---

## 6. Acceptance criteria

1. typecheck, all tests and build pass; main entry `< 500 kB`; main CSS ≤ today's size (D10);
2. No element in the reader overflows horizontally at fit-page or fit-width at 1280, 1440 and 1920 wide; every scrolling container has the shared scrollbar style, in all three themes;
3. Every switch in the ⋯ menu, palette and toolbar tray is labelled with a noun and is on when the thing is visible or active;
4. At fit-page the page bottom is above the toolbar pill at 1280 × 800 and 1440 × 900; `PdfPage` draw counts are unchanged;
5. The page pill's centre is within 1px of the desk card's centre with any combination of panels;
6. The ⋯ menu has ≤ 16 rows and fits in an 800px window without scrolling; every command is still in the palette;
7. Guard tests: control heights only from `--control-*` (bars excepted); off-grid spacing ≤ 40; `z-index` above 2 only from `--z-*`;
8. Panel views use index tabs, modes use the text switcher, values use segments; no two segmented controls are stacked anywhere;
9. Each fact in the W4 table appears only in its home and its echo;
10. Phase 11–18 features, shortcuts and `data-*` conventions keep working; en / zh-CN aligned; no `android-port/` changes; no sound.

## 7. Tests

- `phase19Overflow.test.tsx`: fit-page and fit-width overflow at three sizes; the toolbar reserve; pill centring with each panel combination.
- `phase19Scales.test.ts`: control-height guard, spacing ratchet, z-index guard, scroll-area coverage.
- `phase19Labels.test.tsx`: noun labels with state controls in menu, palette and tray; verbs on buttons; dictionary keys in both languages.
- `phase19Menu.test.tsx`: row count, submenus by pointer and keyboard, every action present in the palette.
- `phase19Panels.test.tsx`: index tabs and text switcher roles (`tablist` / `tab`, `radiogroup`), lookup-history empty state, collapsed details footer.
- `phase16Contrast.test.ts`: add `--page-rim` and any changed frame values.
- Sign-off: the W9 snapshot set reviewed against the board; plus a manual pass in zh-CN, high contrast, forced colours and a coarse pointer, which this audit did not cover.

## 8. Risks

| Risk | Mitigation |
| --- | --- |
| The spacing codemod shifts layouts by a pixel or two everywhere | Run it per file, review each with the snapshot set, keep genuine optical values with a comment |
| Index tabs take more width than segments in a 240px sidebar | Icon fallback for *Search* below 280px (W3); check zh-CN, whose labels are shorter |
| Users miss the top-edge progress line | D5 keeps the choice open; the tab line is in the same place the eye already goes |
| Submenus are slower for frequent reading aids | Reading aids all have shortcuts, are in the palette and can be added to the toolbar |
| Fit-page gets a slightly smaller page | About 64px out of 750; the page is fully visible, which is the point of fit-page |
| Phase 18 and Phase 19 touch the same CSS | Land Phase 19 A–C first (D1); Phase 18's tokens then fold into the new scales |

## 9. Non-goals

- New ornament, illustration or animation (that's Phase 18);
- New features of any kind;
- Android and a new mobile design;
- Custom themes or a user-chosen accent;
- The inspector composer redesign (still scheduled separately since Phase 16).
