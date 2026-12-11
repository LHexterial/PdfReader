# Phase 21 work orders

Each work order (WP) is written for **one agent** and stands on its own once you have read [the brief](README.md). Every work order inherits the rules in brief §4 and the evidence duty in brief §7. Those are not repeated here.

Each one uses the same structure: **Goal · Assets · Placement and look · Behaviour · Motion · Copy · Steps · Files · Acceptance · Tests**.

Sizes are CSS pixels at 1×. "132 × 99" is the house display size of a 160 × 120 spot drawing (as in `.first-steps-art` and `.welcome-first-sheet`). Colours are tokens, so the values follow the theme.

---

## WP0 · Foundation

**Goal.** Put everything the other work orders share in place first, so they never edit the same files: exports, motif tiles, ornament memory, a fixed-stroke rule, all new copy, and generalized guard tests. Ship no visible change.

**Steps**

1. **Exports.** Add these entries to `ART` in `design/phase18/tools/export-to-app.mjs` (kit path under `assets/` → app name), then run the script:

   | Kit file | App name | Used by |
   | --- | --- | --- |
   | `animated/anim-desk-hero.svg` | `desk-hero` | WP1 |
   | `artwork/hero-night-reading.svg` | `hero-night` | WP1 |
   | `artwork/empty-recents.svg` | `empty-recents` | WP1 |
   | `artwork/onboard-read.svg`, `onboard-learn.svg`, `onboard-annotate.svg` | same names | WP2 |
   | `artwork/spot-lamp.svg`, `spot-ruler.svg`, `spot-autoscroll.svg`, `spot-focus.svg` | same names | WP3 |
   | `animated/anim-ribbon-drop.svg` | `ribbon-drop` | WP3 |
   | `animated/anim-vine-grow.svg` | `vine-grow` | WP4 |
   | `animated/anim-seal-press.svg` | `seal-press` | WP4, WP5 |
   | `animated/anim-banner-unfurl.svg` | `banner-unfurl` | WP5 |
   | `ornaments/quote-mark.svg` | `quote-mark` | WP5 |
   | `artwork/spot-eye-rest.svg`, `spot-hourglass.svg` | same names | WP6 |
   | `animated/anim-finished.svg` | `finished` | WP6 |
   | `artwork/spot-backup.svg`, `spot-sync.svg`, `spot-local.svg` | same names | WP7 |
   | `animated/anim-papers-settle.svg` | `papers-settle` | WP7 |
   | `animated/anim-search-sweep.svg` | `search-sweep` | WP8 |
   | `animated/anim-split-open.svg` | `split-open` | WP8 |
   | `artwork/spot-torn.svg` | `spot-torn` | WP8 |
   | `ornaments/dinkus.svg`, `pilcrow.svg` | same names | WP9 |
   | `ornaments/margin-bracket.svg` | `margin-bracket` (**stretch**, see 2) | WP9 |
   | `ornaments/spine-label.svg`, `corner-flourish.svg` | same names | WP10 |

2. **Stretch option.** Give the export script a per-entry option that adds `preserveAspectRatio="none"` to the root `<svg>`. Use it for `margin-bracket` only, so it can stretch to the height of a quote while its strokes stay fixed (with `data-fixed-stroke`, step 5).

3. **Canvas tiles.** WP5 draws two pattern tiles on a canvas, so they are needed as SVG strings, not CSS. Export `patterns/bookcloth.svg` → `art/tile-bookcloth.svg` and `patterns/vine-trail.svg` → `art/tile-vine-trail.svg`. Tiles are black alpha masks, so turn black into `currentColor` for these two instead of failing the no-hex check.

4. **Per-consumer motif files.** Extend the script so the tiles WP6 and WP9 need are each written to their own file, `src/components/ornaments/motifs/<name>.css`, with the same generated header and one `:root { --motif-<name>: url(…); }` rule. The tiles are `type-lines`, `dot-grid`, `halftone-fade` and `ruled-lines`. The six Phase 18 tiles stay in `motifs.css` and must not move.

5. **`ornaments.css`.** Add only one rule:
   ```css
   /* Phase 21 · scenes shown well below their drawn size keep the house line weight (README §4.2). Still art only. */
   .ornament[data-fixed-stroke] svg * { vector-effect: non-scaling-stroke; }
   ```

6. **`src/components/ornaments/ornamentMemory.ts`** exports `hasSeen(id: string): boolean` and `markSeen(id: string): void` over the localStorage key `lexipdf-ornaments-seen` (a JSON array of ids, capped at 64 entries). Any storage error makes `hasSeen` return `true`. Ids used this phase: `desk-hero`, `first-sheet`.

7. **`useMediaQuery(query)`** in `src/utils/` (a `useSyncExternalStore` over `matchMedia`, false on the server or in tests without `matchMedia`). Reuse `src/platform/runtime.ts`'s helper if that fits better. WP1 and WP3 use it.

8. **Copy.** Add every key below to `src/i18n/en.ts` and `src/i18n/zh-CN.ts`, and apply the D4 fix. After you add them, no other work order edits these files. The one exception is WP11, which changes the two `whatsNew.*` values.

   | Key | English | 简体中文 | Used by |
   | --- | --- | --- | --- |
   | `aids.preview.lamp` | Softly dims everything except the paragraph you’re reading. | 柔和压暗正在阅读的段落以外的区域 | WP3 |
   | `aids.preview.ruler` | A soft band under the line you’re on keeps your place. | 当前行下方的柔和横带，帮你守住位置 | WP3 |
   | `aids.preview.autoScroll` | The page moves on by itself, at a pace you set. | 页面按你设定的速度自行前移 | WP3 |
   | `aids.preview.gloss` | Meanings of your saved words appear above them on the page. | 已收藏生词的释义标注在页内原词上方 | WP3 |
   | `aids.preview.focus` | Panels and toolbars step aside, so only the page remains. | 面板与工具栏暂时退开，只留下页面 | WP3 |
   | `aids.preview.bookmark` | Drops a ribbon on this page so you can find it again. | 在这一页放下书签丝带，方便以后找回 | WP3 |
   | `session.goalBanner` | Goal reached | 目标达成 | WP5 |
   | `sync.off` | Sync is off. Your workspace stays on this device. | 云同步未开启，工作区只保存在这台设备上 | WP7 |
   | `phase7.paragraphHasNote` | Has a note | 有笔记 | WP9 |
   | `prefs.category.about` | About | 关于 | WP10 |
   | `about.title` | About LexiPDF | 关于 LexiPDF | WP10 |
   | `about.tagline` | A desk for close reading | 一张用于精读的书桌 | WP10 |
   | `about.version` | Version {version} | 版本 {version} | WP10 |
   | `about.madeWith` | Made with | 字体与开源软件 | WP10 |
   | `about.fonts` | Fonts | 字体 | WP10 |
   | `about.software` | Software | 软件 | WP10 |
   | `about.licenseNote` | Each is used under the license shown beside it. | 均按其旁标注的许可证使用 | WP10 |
   | `sync.cloudTab` (change) | Cloud sync | 云端同步 (unchanged) | D4 |
   | `sync.localTab` (change) | Local backup | 本地快照 (unchanged) | D4 |

   Each WP3 caption must describe what the feature **actually does**. The WP3 agent checks each one against the behaviour and reports any correction in its notes. The WP0 agent does not guess.

9. **Guard tests.** Generalize `tests/phase18Ornaments.test.tsx`:
   - "paints only tiles that exist": defined = `motifs.css` + `motifs/*.css`; used = every `var(--motif-<name>)` in any CSS file under `src/`. The two sets must be equal.
   - Art checks run over the whole `art/` folder. The `tile-*.svg` files may use `currentColor` fills. `margin-bracket.svg` may carry `preserveAspectRatio="none"`.

   - The existing check `^<svg viewBox=` must still hold: put `preserveAspectRatio` **after** `viewBox` in the root tag.
   - The existing `sparkle|star` check runs over every new file. If a drawing trips it through an innocent word, rename the attribute or id in the kit's generator, don't weaken the test.

   Extend the build test in `tests/phase17Details.test.tsx`: no `--motif-(type-lines|dot-grid|halftone-fade|ruled-lines)` in any core asset. Add `tests/phase21Foundation.test.ts` for `ornamentMemory` (round trip, the 64-entry cap, storage that throws reads as seen) and `useMediaQuery` (no `matchMedia` → false; change events update).

10. **Rerun rule.** The export script rewrites every file in `art/`. Any later work order that reruns it (only WP5 does) must start from the merged WP0 tree, so it doesn't drop exports.

**Files.** You own the export script, `src/components/ornaments/{art/*,motifs.css,motifs/*,ornaments.css,ornamentMemory.ts}`, `src/utils/useMediaQuery.ts`, `src/i18n/*`, `tests/phase18Ornaments.test.tsx`, `tests/phase17Details.test.tsx` and the new `tests/phase21Foundation.test.ts`. Touch nothing else.

**Acceptance**
- The script runs cleanly. Every listed file exists in `art/` with no `<style>`, `<title>`, comment, hex, `xmlns`, `width`, `height` or `--illus-*`.
- `npx tsc --noEmit` passes, the full Vitest suite passes, and `npm run build` passes. The entry CSS and JS byte counts are unchanged (nothing imports the new files yet). Record them in your notes: they are the baseline for every other work order.
- The en and zh-CN key sets are equal, and no Chinese string ends with `。`.

---

## WP1 · The empty desk

**Goal.** When the Recent reading list is empty and First steps isn't showing, the desk shouldn't look abandoned. On large windows it becomes a scene, and on small ones a small drawing that knows whether this is your first visit.

**Assets.** `desk-hero` (animated twin of `hero-reading-desk`), `hero-night`, `empty-recents`. The existing `sheet-draw` is kept.

**Where.** `WelcomeScreen.tsx`, in the existing `recents.length === 0` branch (`.welcome-empty`), in place of the content of `.welcome-first-sheet`. Nothing else in the welcome view changes. The endpaper, the page mark, the lozenge rule and First steps stay as they are.

**Which art.** Choose once per render from three inputs:

| Window | Theme | First empty desk ever? | Art | Box (reserved by CSS) |
| --- | --- | --- | --- | --- |
| Wide: `(min-width: 1024px) and (min-height: 820px)`, not a phone | Paper or Sepia | yes | `desk-hero`, playing (≈ 920ms) | `width: min(560px, 100%)`, `aspect-ratio: 2 / 1` |
| Wide | Paper or Sepia | no | `desk-hero`, `still` | same |
| Wide | Dark | either | `hero-night`, still | same |
| Standard | any | yes | `sheet-draw`, playing with the entrance (as today) | 132 × 99 (as today) |
| Standard | any | no | `empty-recents`, still | 132 × 99 |

"First ever" means `!hasSeen('desk-hero')` on wide windows and `!hasSeen('first-sheet')` on standard ones. Call `markSeen` once the art has mounted. The two ids are separate: a reader who first sees the small drawing still gets the desk assembling the first time they open a wide window.

**Look.** The art is centered in the column, with the existing `.recent-empty` line ("Documents you open will wait for you here.") below it, unchanged. Container variables: `color: var(--muted)`, `--ornament-paper: var(--sheet)`, `--ornament-accent: var(--accent)`, `--ornament-shadow: var(--line)`. Scale the heroes with `data-fixed-stroke` **off**: at 560px the 2px master line renders at 1.75px, which is correct. The only clay in the scene is the hero's own ribbon or bookmark.

**Behaviour**
- The scene is decorative and never clickable. The composer above stays the only action.
- Resizing across the wide threshold swaps the art. That is acceptable, because a resize reflows anyway. Toggling a theme swaps it too, inside the theme view-transition.
- With recents present, or with First steps showing, nothing in this work order renders.

**Motion.** `desk-hero` uses its built-in sequence. Both reduced-motion paths show the final frame. `hero-night` and `empty-recents` never animate. They arrive with the welcome entrance stagger the column already has.

**Steps**
1. Add a lazy `WelcomeScene` component (its own chunk) that renders the right art from the table. Keep the small-art branch in the existing `WelcomeOrnaments` chunk.
2. Reserve the box in the welcome stylesheet. Both box sizes are pure CSS, chosen with the same media query, so the art arriving never moves the line below it.
3. Read the resolved theme from the reader store (the same value that sets `data-theme`).

**Files.** `WelcomeScreen.tsx`, `ornaments/WelcomeOrnaments.tsx`, new `ornaments/WelcomeScene.tsx` plus its lazy CSS, and the `.welcome-first-sheet` block in `app.css` (rename it to `.welcome-empty-art` if that helps; keep the rule small).

**Acceptance**
- On a 1440 × 900 window with no recents and First steps skipped, the desk assembles once. After a reload it shows still. In Dark it shows the night scene.
- At 1280 × 800 (below the height threshold) the small art shows: the drawn sheet on the first visit, `empty-recents` afterwards.
- Layout-shift total is 0 from load to settled, with the art's chunk throttled (DevTools "Slow 4G" or a delayed import).
- Both reduced-motion paths show the finished desk at once.
- Evidence: `empty-wide--{light,sepia,dark}--{en,zh}.png`, `empty-standard-first--light--en.png`, `empty-standard-return--{light,dark}--en.png`, `empty-wide--reduced.png`.

**Tests** (`tests/phase21Welcome.test.tsx`): the art-choice table as a pure function, covering all five rows; memory ids are marked after mount; nothing renders when recents exist or First steps shows.

---

## WP2 · First steps scenes

**Goal.** Give the first three onboarding steps the scenes drawn for them (read, learn, annotate), as one consistent set, instead of borrowed spot art.

**Assets.** `onboard-read`, `onboard-learn`, `onboard-annotate`. Step 4 keeps its keycaps.

**Mapping**

| Step | Title (existing copy) | Art |
| --- | --- | --- |
| 1 | Bring a PDF to the desk | `onboard-read`: the lamp over an open book |
| 2 | Select to understand | `onboard-learn`: two sheets with arrows between them |
| 3 | Keep what matters | `onboard-annotate`: a bracketed, highlighted passage and a pencil |
| 4 | The rest is one key away | Keycaps (unchanged) |

**Look**
- Art box: **192 × 120** (the scenes are 320 × 200). In `FirstSteps.css`, change `grid-template-columns: 132px …` to `192px minmax(0, 1fr)` and `.first-steps-art` to a 120px height. The card's `min-height: 164px` already fits (120 + 2 × 20 padding).
- Render every scene with `data-fixed-stroke`, so the 1.75px master line stays 1.75px instead of shrinking to about 1px.
- The art colour stays `var(--muted)`, with paper `--sheet` and accent `--accent`.
- Narrow layouts: keep whatever the card does today below 640px (stacked or hidden art), using the new box ratio. Don't redesign the narrow card.

**Motion.** None inside the scenes. They are still, as a set, so the existing step transition (`first-steps-in`, 12px of travel) is the only motion. Step 1 no longer uses `sheet-draw`'s first-visit draw. The welcome empty state still has it (WP1).

**Files.** `ornaments/FirstStepsArt.tsx` and `layout/FirstSteps.css` only.

**Acceptance**
- All four steps keep the same card height. Moving between steps never changes the height of the welcome column (CLS 0 over a full run, forward and back).
- The three scenes look like one set: the same line weight at 1×, one clay touch each.
- Evidence: `first-steps-<1..4>--{light,dark}--en.png`, `first-steps-2--sepia--zh.png`.

**Tests** (`tests/phase21FirstSteps.test.tsx`): each step renders its named ornament (`data-ornament`); the scenes carry `data-fixed-stroke`; `firstSteps.test.tsx` stays green, and any edits to it are listed in your notes.

---

## WP3 · Reading aids preview

**Goal.** The Reading aids submenu (in the ⋯ menu) lists six features, several of them unfamiliar: reading lamp, reading ruler, auto-scroll, inline word gloss, focus mode, bookmark. Add a small **preview plate** at the foot of the submenu that shows a drawing and one plain sentence for whichever row is under the pointer or keyboard focus. It explains each feature before the reader turns it on. This is the main interactive integration of the phase.

**Assets** (all still)

| Row id (`submenus['reading-aids'].items`) | Art | Caption key |
| --- | --- | --- |
| `lamp` | `spot-lamp` | `aids.preview.lamp` |
| `ruler` | `spot-ruler` | `aids.preview.ruler` |
| `auto-scroll` | `spot-autoscroll` | `aids.preview.autoScroll` |
| `gloss` | `spot-vocabulary` (already in `art/`) | `aids.preview.gloss` |
| `focus` | `spot-focus` | `aids.preview.focus` |
| `bookmark` | `ribbon-drop` with `still` | `aids.preview.bookmark` |

**Placement and look**
- The plate is inside `.more-submenu-panel`, **after** the scroll area and **outside** it, so it never scrolls away. It is separated from the rows by the same engraved double rule that separates `.menu-group`s.
- The plate box has a **fixed height of 164px**: 12px top padding, 99px art (132 × 99, centered), 8px gap, a caption reserved at two lines (`--text-xs`, 16px line height, so 32px), and 13px bottom padding (`/* optical */`). Its width is the panel's content width (minimum 232px panel).
- Caption: `--muted`, centered, `text-wrap: balance`, two lines at most. Don't truncate. If a caption needs three lines in either language at the minimum width, shorten the copy and report it.
- Art colours: `color: var(--muted)`, `--ornament-paper: var(--sheet)`, `--ornament-accent: var(--accent)`, `--ornament-shadow: var(--line)`. The plate has no fill of its own: it sits on the L3 glass.
- Rows don't move. The plate adds height at the bottom of the panel, so rows stay aligned with the trigger row exactly as today.

**Behaviour**
- **Which row is previewed:** the row that most recently received `pointerenter` or `focus`. When the submenu opens by keyboard, that is the focused row. When it opens by pointer, it is the first enabled row. Leaving a row doesn't clear the preview: the last one stays.
- Disabled rows can be previewed too, since they're visible and their label already says why they're disabled.
- The preview is **explanatory only**: it never reflects on or off state (the row's switch does that) and is never clickable.
- **Only where it helps:** render the plate only when the submenu is `reading-aids` **and** `(hover: hover) and (pointer: fine) and (min-height: 640px)` matches at open time. The Windows submenu, touch layouts and short windows get no plate.
- Accessibility: the caption is `aria-hidden`. Each row button gets `aria-describedby` pointing to a visually hidden span holding its caption, so assistive technology reads the description with the row. Don't change the rows' names, `aria-pressed` or shortcuts.

**Motion.** When the preview changes, the incoming art and caption fade in over `--dur-2` with `--ease-enter`, opacity only (reuse `.m-fade` on the wrapper, keyed by row id). The outgoing art is removed at once. Reduced motion swaps instantly. The art never draws itself here (always `still`), because previews swap too often for drawn motion to be calm.

**Weight.** `TopBar` is in the entry chunk. Put the plate content in a lazy `AidPreview` chunk, and start `import()` for it when the ⋯ menu **opens**, so it is ready before the submenu does. The entry chunk carries only the plate's fixed box (a few lines of CSS in `app.css`, in a commented Phase 21 block) and the hidden description spans.

**Files.** `layout/TopBar.tsx` (the `MoreSubmenu` function only), new `layout/AidPreview.tsx` plus its lazy CSS, and a few lines in `app.css`.

**Acceptance**
- Hovering each of the six rows shows the matching drawing and caption. The panel's height and position don't change while you move between rows (measure `getBoundingClientRect` before and after). CLS is 0.
- Arrow keys move focus and the preview follows. Esc and ArrowRight close the submenu as before.
- The ⋯ menu itself is unchanged: at most 16 rows, and it fits an 800px-tall viewport. In a 1280 × 800 window the submenu with its plate fits on screen.
- Touch emulation (`resize_window` preset mobile) shows no plate. The Windows submenu shows no plate.
- Entry JS grows by no more than 1.5 kB. No SVG string is in the entry chunk.
- Evidence: `aids-<row>--light--en.png` for all six rows, `aids-lamp--{sepia,dark}--zh.png`, plus a note listing every caption you corrected against the real behaviour.

**Tests** (`tests/phase21AidPreview.test.tsx`): the row → art and caption map covers every id in `submenus['reading-aids'].items` (so a seventh row added later fails the test until it gets art); the hover and focus logic; `aria-describedby` wiring; no plate for the `windows` submenu.

---

## WP4 · Document endings

**Goal.** The end of a document already has a leaf colophon. Make long documents end with the grander vine tailpiece, and mark the first time a reader **finishes** a document with a pressed wax seal. Later visits to that ending show the seal still, the way the recent list already shows "✓ Finished".

**Assets.** `vine-grow` (twin of `vine-tailpiece`) and `seal-press` (twin of `wax-seal`). `leaves-unfurl` is kept.

**Rules**

| Pages | Mark above the line | Seal |
| --- | --- | --- |
| 1–3 | `leaves-unfurl` (160 × 16) | none (a document that fits on a screen isn't "finished" by scrolling) |
| 4–49 | `leaves-unfurl` (160 × 16) | yes |
| ≥ 50 | `vine-grow` (240 × 32) | yes |

- The mark's box is reserved from mount (`.end-colophon-mark` gets its height from the page count), so the drawing appearing at `seen` never moves anything.
- **Seal:** 24 × 24, positioned **absolutely** to the right of the centered text line (`left: calc(100% + var(--space-2))`, vertically centered), so the text stays centered and nothing reflows. Colours: `--ornament-accent: var(--accent)`, `--ornament-paper: var(--sheet)`, line `var(--ornament-ink)`. The seal is the only clay solid in the reading view, within the 28px limit.
- **Finished before?** Compute it once when the document opens, from the stored meta *before* this visit updates it: `meta.lastPage >= meta.numPages`. If it was finished before, the seal renders `still` as soon as the colophon is seen. Otherwise the seal **presses** (`anim-seal-press`, about 920ms) **after** the rule or vine has finished drawing: mount it on that ornament's final `animationend`, or straight away when reduced motion is on.
- Accessibility: when the seal shows, append a visually hidden " · Finished" (`welcome.finished`) to the colophon line.
- Column view still hides the colophon (unchanged).

**Files.** `viewer/EndColophon.tsx`, the props passed to it in `viewer/PdfViewer.tsx` (pass `finishedBefore`, computed where the document's meta is already read; add no new store), and a colophon block in a lazy stylesheet. Use `ornaments.css` only if the block already lives there, and then edit that block only.

**Acceptance**
- The existing guard tests on page geometry and canvas draws pass untouched: zero extra `PdfPage` renders, and page offsets and progress are unchanged.
- A 3-page PDF shows leaves and no seal. A 12-page PDF read to the end for the first time shows leaves, then the seal presses. Reopen it and scroll to the end: leaves draw and the seal is still. An 80-page PDF shows the vine.
- The colophon still clears the annotation pill (keep the existing 72px of bottom room). CLS is 0 as the end comes into view.
- Evidence: `end-short--light--en.png`, `end-first-finish--{light,sepia,dark}--en.png`, `end-long--dark--zh.png`, `end--reduced.png`.

**Tests** (`tests/phase21Endings.test.tsx`): the page-count table; `finishedBefore` decides between press and still; the seal mounts after the rule's `animationend`, or at once when motion is reduced; the hidden "Finished" text is present only with the seal.

---

## WP5 · Session keepsakes (card and shareable image)

**Goal.** The session-end card is the app's "occasion" card, and its PNG is the only thing a reader carries out of the app. Mark its two milestones (goal reached, document finished) with the banner and the seal. Give the first highlight a proper hanging quote mark. Bring the image back on brand (fixes D1) and give it the materials of a printed bookplate: a cloth cover, bookplate corners and a vine footer. Remove the second motif from the card (fixes D2).

### Part A · Data

- Add an optional `finishedDocument?: boolean` to the `ReadingSession` type. The session store sets it when, **during this session**, the document's last page is reached and the document was **not** finished when the session began (same test as WP4: `lastPage >= numPages` at session start).
- Older sessions don't have the field, and that is fine. Backup export and import must accept it (check the backup schema validator and its tests). Don't bump the database version: an optional field on a stored record needs no migration. Confirm this in your notes.

### Part B · The card (`SessionEndCard.tsx`)

| Element | Spec |
| --- | --- |
| **Seal** (when `finishedDocument`) | The header becomes a grid: `[title and date] [seal 28 × 28] [close]`. `seal-press` plays once when the card mounts (the card itself is the cause). Add a visually hidden "Finished" (`welcome.finished`) after the date. The card's primary "Done" button and the 28px seal are the only clay solids, which is within §4.5 |
| **Goal banner** (when the goal is reached) | Replaces today's check, text and vine. `banner-unfurl` is rendered at **200 × 50**. Its paper band's inner width is about 115px. The label `session.goalBanner` ("Goal reached" / "目标达成") sits centered over the band: HTML, sans `--text-xs` 560, `--ink`. The row keeps the full sentence `session.goalReached` as visually hidden text. The banner unfurls once on mount |
| **Banner fallback** | If the label's measured width exceeds the band's inner width (a long translation, a user font), render today's check and text row instead. Measure after `document.fonts.ready`; don't guess from character counts |
| **Goal not reached** | Unchanged progress text |
| **First highlight** | `quote-mark` at 20 × 15, hung in the left margin of `.session-end-quote` (absolutely positioned, `color: var(--ornament-ink)`, opacity 0.75). It replaces today's 3px clay `border-left` (`reading.css`), which removes one more clay area from the card. Keep `padding-left` so the quote text doesn't move |
| **Motifs** | Remove `.session-end-goal[data-reached]::after` (the vine trail) and its forced-colours entry. The deckle edge stays as the card's single motif. **WP5 is allowed one export-script edit:** remove `vine-trail` from `MOTIFS`, then rerun the script, so the shared tile set drops it and the WP0 guard (defined = used) stays green |

The card's size is fixed once it mounts. Nothing toggles while it is open.

### Part C · The image (`src/core/reading/sessionImage.ts`)

1. **Palette (D1).** Replace the three `palettes` entries with token values per theme. Canvas accepts the `rgb(… / a)` strings as they are, so copy those literally.

   | Name | From token | Light | Sepia | Dark |
   | --- | --- | --- | --- | --- |
   | `desk` | `--desk` | `#f6f4ee` | `#ece4d3` | `#1f1e1c` |
   | `paper` | L2 `--sheet` | `#fdfcf9` | `#f7f1e4` | `#2a2926` |
   | `line` | `--line` | `rgb(70 55 35 / .12)` | `rgb(90 60 25 / .14)` | `rgb(255 245 230 / .10)` |
   | `ink` | `--ink` | `#1f1d1a` | `#2f261c` | `#ece9e2` |
   | `muted` | `--muted` | `#5c5852` | `#5f5242` | `#b5b0a7` |
   | `ornament` | `--quiet` (= `--ornament-ink`) | `#736e67` | `#6e604e` | `#97928a` |
   | `accent` | `--accent` | `#c0603c` | `#a8542f` | `#d9805c` |
   | `chip` | `--accent-fill` | `#f4e6dd` | `#eedac6` | `#3a2c25` |
   | `motif` | `--motif-ink` | `rgb(70 55 35 / .07)` | `rgb(90 60 25 / .08)` | `rgb(255 245 230 / .045)` |
   | `motifStrong` | `--motif-ink-strong` | `rgb(70 55 35 / .14)` | `rgb(90 60 25 / .16)` | `rgb(255 245 230 / .10)` |

   These values come from style guide §2.2 and §6.2 and `tokens.css`. **The guard test is the authority:** if `tokens.css` disagrees with this table, use `tokens.css` and note the difference.

2. **Type.** Serif at 400 or 500 only (title, numbers and wordmark at 500). Sans at 420 or 560 only. The wordmark "LexiPDF" is serif 500 in `ink`, not clay.

3. **Composition** (1080 × 1350; keep the existing text order and content):
   - **Cover (outside the card):** `desk`, with the `tile-bookcloth` pattern painted in `motif` at 3× scale (18px repeat), so it reads as cloth at full size.
   - **Card:** `paper`, the existing 72px inset and 36px radius, a `line` hairline. Four `corner-bookplate` corners (56px, `ornament` colour, 0.75 opacity), inset 24px and mirrored like the in-app card.
   - **Header:** `page-mark` (40px) before the wordmark (34px). The date is right-aligned in sans 420 28px `muted`.
   - **Seal** (when `finishedDocument`): the final frame of `seal-press` at **96px**, near the card's top-right corner, rotated −6°. In a print, this is the one clay solid.
   - **Goal banner** (pass `goalReached` from the card in the render options): `banner-unfurl` final frame at 320 × 80, centered under the stats, with `session.goalBanner` in sans 560 30px `ink` over the band.
   - **Quote:** `quote-mark` at 48 × 36 in `ornament`, hung left of the text. Delete the clay bar. The text stays serif italic 400 44px `ink`.
   - **Word chips:** `chip` fill with `ink` text.
   - **Footer:** a `tile-vine-trail` band in `motifStrong` (2× scale, 128 × 32 repeat) across the card's inner width, above the existing footer line (sans 420 26px `muted`).
   - **Print rule:** at most one motif per surface. The cover gets bookcloth and the page gets the vine trail. Add nothing else.

4. **Rasterizing art.** Add `src/core/reading/rasterizeArt.ts`:
   - `prepareSvg(svg, colors)` is a pure string function. It replaces `currentColor`, `var(--ornament-paper)`, `var(--ornament-accent)` and `var(--ornament-shadow)` with palette values, removes `class="m-…"` and `style="--i…"` (a raster has no animation, and the final frame is the art), and adds `xmlns`, `width` and `height`.
   - `loadArt(svg, w, h)` creates a Blob URL, an `Image` and `decode()`, and returns `null` on any failure.
   - The image must render without any art that fails to load. **It never throws because of art.**
   - Import the SVGs with `?raw` inside this module. It is already a lazy chunk (`sessionImage-`); keep it out of the core assets.

**Files.** `types/reading.ts` (or wherever `ReadingSession` lives), the session store, the backup validator if needed, `reading/SessionEndCard.tsx`, `reading/reading.css` (card rules only), `ornaments.css` (delete the O7 vine rule only), the export script (the `MOTIFS` line only), `core/reading/sessionImage.ts`, new `core/reading/rasterizeArt.ts`.

**Acceptance**
- No `#4f46e5`, `#a9a3ff` or `#eeebfb` remains anywhere in `src/`. The image has no weight above 560 (sans) or 500 (serif).
- Card with a goal reached and a document finished: seal in the header, banner row, deckle edge, and **no** vine. Exactly one motif.
- Banner label fits in both locales at 200 × 50, and the fallback path is shown working (force it in a test).
- Saved PNGs in all three themes match the composition. Check them against `tokens.css` by eye at 50% and 100%.
- Evidence: `card-goal-finished--{light,sepia,dark}--{en,zh}.png`, `card-plain--light--en.png`, `image-{light,sepia,dark}-full.png` (with the seal, banner, quote and words), `image-light-minimal.png` (no quote, no words, no milestones).

**Tests** (`tests/phase21Keepsake.test.tsx`)
- A **palette guard:** parse `tokens.css` for each theme and assert that every palette entry equals its token, so future token changes fail loudly.
- `prepareSvg` output contains no `var(`, `currentColor` or `class="m-`, and parses as XML (`DOMParser`).
- `finishedDocument` is set only when the session crosses into finished.
- The banner fallback.
- The existing `phase14RhythmUi` image test stays green. List any edits to it in your notes.

---

## WP6 · Rest and review

### Part A · Eye-rest card (`EyeRestCard.tsx`, `reading.css`)

**Goal.** The 20-20-20 card asks the reader to look 6 m away. `spot-eye-rest` (a window onto distant hills) is exactly that instruction, so it replaces the small eye icon.

- Layout: `grid-template-columns: 120px minmax(0, 1fr) auto` → `[art 120 × 90] [title and message] [close]`. The card width stays 440px. Remove `.eye-rest-countdown` (the ring and the `Eye` icon).
- **Countdown:** a **2px clay hairline** along the card's bottom inner edge, built like the toast's `.toast-timer` (`annotations.css`): `position: absolute; inset: auto var(--space-3) 0; height: 2px; border-radius: var(--radius-full); background: var(--accent); transform-origin: left`. Drive it from the card's **existing** 250ms interval by setting `transform: scaleX(left / EYE_REST_SECONDS)` inline. Use no CSS animation and no transition, so no duration or curve literal is needed. Under reduced motion the toast hides its timer, but the eye-rest timer **stays**, because it steps rather than animates and is the only visible countdown. The visually hidden "seconds left" text stays.
- Art colour: `color: var(--muted)`, paper `--sheet`, accent `--accent`. The art is still: the card's own entrance (`rhythm-card-in`) is the motion.
- Snooze, Escape, outside-input dismissal and polite announcement are unchanged.

### Part B · Review deck done states (`ReviewDeck.tsx`)

Today one drawing (`spot-vocabulary`) covers three different situations. Give each its own drawing in the existing art box:

| State (existing logic) | Title (existing) | Art |
| --- | --- | --- |
| `total > 0`: a session was just completed | All caught up | `finished`, **plays** once as the done section mounts after the last grade |
| `total === 0` and `soonest !== undefined`: words exist, none due | Nothing to review | `spot-hourglass`, still (words come back with time; "Next word in …" sits under it) |
| `total === 0` and no `soonest`: no saved words | Nothing to review | `spot-vocabulary`, still (unchanged) |

### Part C · Ruled answer area (`ReviewDeck.css`)

- Before the answer is revealed, the reserved answer area of the card (inside the existing `min-height: 248px` sheet, below the word and its hairline) shows **ruled lines**: a layer masked with `--motif-ruled-lines` at a 24px pitch, painted `--motif-ink-strong`. This is the blank, lined part of an index card where you'd write the answer. Import `motifs/ruled-lines.css` from `ReviewDeck.css` only.
- On reveal, the layer fades out over `--dur-2` × `--exit-factor` while the answer rises with its existing `review-answer-in`. **The answer's text is never drawn over visible lines:** start the answer's rise after the fade-out or with a matching delay token, and verify it in a slowed-down capture.
- Strength: the lines are readable up close at 100% and gone in a 50% screenshot (§9.7). If they are too strong, lower the layer's opacity, as Phase 18 did for the endpaper (`opacity: .6`). Don't change the ink tokens.
- This is the only motif in the review dialog.

**Acceptance**
- Eye rest: the card is the same size every time; the hairline reaches 0 as the card closes; the art is in all three themes; under both reduced-motion paths the hairline is still visible and steps every 250ms.
- Review: each of the three states shows its drawing. Revealing an answer changes no card dimension (CLS 0), and the lines are gone before the answer text is fully opaque.
- Evidence: `eye-rest--{light,sepia,dark}--{en,zh}.png`, `review-done-finished--light--en.png`, `review-done-waiting--dark--zh.png`, `review-done-empty--sepia--en.png`, `review-card-lines--{light,dark}--en.png`, `review-card-revealed--light--en.png`.

**Tests** (`tests/phase21RestReview.test.tsx`): the state → art mapping; the eye-rest card has no `.eye-rest-countdown`, has a timer element, and keeps its `role="status"`; the ruled-lines layer exists only before reveal. Update `phase14RhythmUi` / `phase20` assertions that referenced the ring, and list them in your notes.

---

## WP7 · Backup and sync plates

**Goal.** Each tab of Backup & sync gets a **state plate**, one drawing in the same reserved box at the top of the tab panel, that tells the reader at a glance where their workspace lives. This also fixes the layout jump when a sync starts (D3).

**States**

| Tab | Condition | Art |
| --- | --- | --- |
| Cloud sync | No provider chosen (sync off) | `spot-local`: the workspace in a local drawer. Show `sync.off` as the plate's caption |
| Cloud sync | Provider configured, idle | `spot-sync`, still |
| Cloud sync | A sync is running (`syncing \|\| operation === 'sync'`) | `loop-sync` (the existing permitted loop), only while it runs |
| Local backup | Default | `spot-backup`, still |
| Local backup | A restore just succeeded | `papers-settle`, playing once. It stays still until the pane is closed or the tab changes |

**Look**
- Plate box: 132 × 99 art, centered, `margin-block: var(--space-2) var(--space-4)`, at the top of each tab panel (inside `[role="tabpanel"]`), so both tabs have the same layout. A caption appears only for `sync.off`: one line under the art, `--text-sm`, `--muted`, centered. Reserve the caption line in every Cloud state so the box never changes height.
- Hide the plate when the pane is narrower than 480px, or on phone layouts. Decide this with a container or media query, not with state.
- **D3:** delete the inline `<Ornament … className="sync-loop" />` from the status line and its `.sync-loop` rule. The loop now lives in the plate, where it never moves anything.
- Art colours as in WP1.

**Files.** `layout/WorkspaceBackupModal.tsx`, `layout/WorkspaceCloudSync.tsx`, their stylesheet (`settings.css` or a new lazy file), and `ornaments.css` (delete `.sync-loop` only).

**Acceptance**
- Starting and finishing a sync: CLS 0, and the loop runs only during the sync.
- Choosing a provider switches the plate from local to sync with no height change.
- A successful restore plays the settle once. A failed restore doesn't.
- The tabs read "Cloud sync" and "Local backup" (D4, copy from WP0).
- Evidence: `cloud-off--{light,dark}--{en,zh}.png`, `cloud-idle--sepia--en.png`, `cloud-syncing--light--en.png` (mid-loop), `local--light--en.png`, `local-restored--dark--en.png`.

**Tests** (`tests/phase21Backup.test.tsx`): the state → art table; no `.sync-loop` remains; the plate box is present in both tabs; the restore-success art appears only after success.

---

## WP8 · Waiting and failure

### Part A · Search sweep (`LeftSidebar.tsx`, search panel)

- When a document search has been running for **more than 300ms** with **no matches yet**, show `search-sweep` (132 × 99, centered) in the results area below the search toolbar. It plays once.
- Once it shows, it stays at least **450ms**: the house loading rule (style guide §10.11). Then the results list replaces it. The "Searching…" live text in the toolbar is unchanged and remains the accessible status.
- It never shows for searches that finish within 300ms, and never pushes the search field or toolbar.

### Part B · Split opens (`SplitWorkspace.tsx`)

- When a **new** window pane, created during this session by a split command, is still in `viewer-wait` 300ms after it appears, show `split-open` (132 × 99) centered in that pane. It plays once and stays at least 450ms.
- Panes restored from a saved layout at startup never show it. Find or add a "created now" marker on the pane's runtime state, not in the stored window tree.

### Part C · Torn page (`PdfPage.tsx`, `PeekCard.tsx`)

- `PdfPage`'s `.page-error` (shown when a page can't render) keeps the page box exactly. Inside it, as a centered column: `spot-torn` at `width: min(132px, 60%)`, then the existing message. Colours: `--muted` line, `--sheet` paper, `--accent` tape.
- **`PdfPage` is hot code.** The art must come from a lazy chunk loaded only on this error path. The page module must not import the SVG. No change to canvas, render scheduling or geometry. The render-count and geometry guard tests must pass untouched.
- `PeekCard`'s `.peek-failed` gets the same drawing at 96 × 72 with `data-fixed-stroke`, above its text, inside the card's existing size.

**Acceptance**
- A forced 2s search (throttle the worker, or use a large fixture) shows the sweep at 300ms and results after it. A fast search never shows it.
- A split created with the window chord on a slow-loading document shows the drawing. A restored split doesn't.
- A forced page render failure (fail `render()` in a dev-only fixture or test) shows the torn page centered in an unchanged page box.
- Entry JS is unchanged by Part C (check the `PdfPage` chunk).
- Evidence: `search-wait--{light,dark}--en.png`, `split-wait--sepia--en.png`, `page-error--{light,sepia,dark}--{en,zh}.png`, `peek-failed--light--en.png`.

**Tests** (`tests/phase21Waiting.test.tsx`): the 300ms show and 450ms minimum timing for search and split, with fake timers; restored panes never show the drawing; the page error renders the art lazily and the page box size is unchanged. Existing `viewer` and render-count tests stay green.

---

## WP9 · Panel details

Six small additions. Each is independent, so commit them separately inside the work order.

| # | Where | Asset | Spec |
| --- | --- | --- | --- |
| A | Inspector › AI follow-up thread (`StudyThread.tsx`) | `dinkus` (40 × 8) | Before every **user** turn except the first, insert `<li class="study-dinkus" aria-hidden="true">` holding the dinkus, centered, `color: var(--ornament-ink)`, with no card background. It marks the start of a new exchange in long threads. The list gap is unchanged; the dinkus row is 8px tall plus `var(--space-2)` above and below |
| B | Notes panel quotes (`AnnotationsPanel.tsx`, `.study-quote`) | `margin-bracket` (stretch) | Replaces the quote's straight left bar with a pencil bracket that spans the quote's full height: 12px wide, `preserveAspectRatio="none"` (from WP0) plus `data-fixed-stroke`, in **the same colour the bar uses today** (`--strong-line`, so the bracket stays neutral, not clay: override `--ornament-accent` on the container). The bar is the `border-inline-start` of `.study-quote` in `layout/RightInspector.css`. Replace that border with the bracket, **8px wide**, absolutely positioned in the quote's inline-start gutter, and change the gutter from `1px border + var(--space-2)` to `padding-inline-start: var(--space-3)`. The text therefore moves 3px toward the inline end, and that is the only movement allowed |
| C | Inspector › Page bilingual (`PageBilingualPanel.tsx`) | `pilcrow` (10 × 15) | Flags a source paragraph that overlaps a highlight or note on that page: a pilcrow before the paragraph text inside `.paragraph-source`, plus visually hidden `phase7.paragraphHasNote`. Add a pure helper, `paragraphHasAnnotation(paragraphRect, annotations)`: same page, and the overlap covers at least 30% of the annotation rect's area. **Verify both rects use the same normalized, unrotated space** before comparing |
| D | Sidebar › Pages thumbnails (`Thumbnails.tsx`) | `type-lines` tile | While a thumbnail hasn't rendered, `.thumb-paper` shows greeked text (a layer masked by `--motif-type-lines`, `--motif-ink-strong`, mask width 76% of the paper, centered, repeating vertically from 12% to 88% of the height) instead of today's 17px placeholder icon. If that icon also marks an **error**, keep it for the error state. Import `motifs/type-lines.css` only from this panel's lazy stylesheet |
| E | Toolbar customize tray (`ToolbarCustomizeTray.*`) | `dot-grid` tile | While a tool is being dragged (any `[data-dragging]`), the tray's drop row shows a cutting-mat dot grid (16px, `--motif-ink-strong`) that appears and disappears with an opacity transition over `--dur-2`. The tile never moves. With no drag, the row has no motif |
| F | Command palette (`CommandPalette.*`) | `halftone-fade` tile | The results list's bottom scroll shade becomes a halftone band: 48px tall, flipped so the dots grow toward the edge, painted `--motif-ink-strong`, shown by the palette's existing "more below" logic. It replaces the gradient there and nowhere else |

**Motif check:** each of D, E and F is the only motif in its view (Pages tab, tray, palette). If you find another motif visible in the same view, stop and report it. Don't ship two.

**Acceptance**
- A: a three-exchange thread shows two dinkuses; a single exchange shows none.
- B: short and long quotes both get a bracket of the right height, with crisp 1.5px strokes. Compared with v0.11 the text starts exactly 3px further in and wraps the same way (compare screenshots).
- C: in a paper with one highlighted paragraph, exactly that paragraph shows the pilcrow. Rotated pages still match correctly.
- D, E, F: present only in their states. Gone in `prefers-contrast: more` and forced colours (inherited; verify).
- No entry CSS growth from D, E or F (their CSS is lazy).
- Evidence: `thread-dinkus--light--en.png`, `notes-bracket--{light,dark}--en.png`, `bilingual-pilcrow--sepia--zh.png`, `thumbs-placeholder--light--en.png` (throttle rendering), `tray-drag--dark--en.png`, `palette-shade--light--en.png`.

**Tests** (`tests/phase21PanelDetails.test.tsx`): the dinkus count; the bracket has the stretch attribute and fixed strokes; `paragraphHasAnnotation` across overlaps, touches, different pages and rotation; the type-lines layer shows only before render; the dot grid shows only during a drag; the palette shade uses the halftone tile.

---

## WP10 · About

**Goal.** LexiPDF bundles fonts and open-source software that ask for attribution, and it has no place that shows its own version. Add an **About** pane to Settings: a printed colophon, which also gives the spine label and corner flourish their natural home. This is the only structural addition in Phase 21.

**Placement.** An eighth Settings category, `about`, **last** in the list, with the lucide `Info` icon. It appears everywhere categories appear: the nav, the phone list → detail view, the command palette's Settings group (whatever mechanism lists categories today) and `settingsTitleIds`. The pane is its own lazy chunk, like the others.

**Look** (the pane follows the Settings label ladder, §10.5)

1. Pane head: the serif `--text-xl` title `about.title`, with the existing Oxford rule.
2. **Colophon card:** an L2 sheet (`--sheet`, the `--rule` hairline, `--radius-md`, padding `var(--space-7) var(--space-6)`), centered content, four `corner-flourish` ornaments at 32px in the corners (mirrored like the bookplate corners, `color: var(--ornament-ink)`, opacity 0.75). Top to bottom:
   - `page-mark`, 32px, still, `color: var(--accent-ink)` as on the welcome greeting.
   - The wordmark **LexiPDF**: serif 500, `--text-2xl`, `--ink`, no letter-spacing tricks (§8.1).
   - `about.tagline`: serif 400, `--text-lg`, `--muted`.
   - **Spine label** (`spine-label` at 168 × 56, with `data-fixed-stroke`) holding `about.version` with the version from `package.json`. The label is HTML over the art: sans `--text-xs` 560, tabular numerals, `--ink`, centered in the label's inner panel.
   - `welcome.localOnly` ("Documents stay on this device."): `--text-sm`, `--muted`.
3. **Made with** group: the uppercase `--text-xs` group label (`about.madeWith`), then two lists, `about.fonts` and `about.software`. Each row is the name (`--text-sm`, `--ink`) with its license right-aligned (`--text-xs`, `--quiet`). One help line under the group: `about.licenseNote`.
   - Fonts: DM Sans, Newsreader (and KaTeX's math fonts under KaTeX).
   - Software: at least every runtime dependency in `package.json` (`pdfjs-dist`, `pdf-lib`, `react`, `react-dom`, `katex`, `lucide-react`, `idb`, `@formatjs/intl-segmenter`, and so on).
   - **Don't type licenses from memory.** Read each package's `license` field from `node_modules/<pkg>/package.json` while writing the list. A test checks them (below).
4. No motif: the Settings dialog already has laid paper. No links and no network requests.

**Version.** Read it with `import { version } from '../../../package.json'`. `tsconfig.json` doesn't set `resolveJsonModule` yet, so add `"resolveJsonModule": true` there; that is the only `tsconfig.json` change. Make sure the build tree-shakes the import to the version string, not the whole manifest, and record the chunk bytes. **Don't edit `vite.config.ts`**, which has owner changes in progress.

**Copy.** All keys come from WP0. Product and package names are never translated.

**Files.** New `layout/AboutPane.tsx` plus its lazy CSS, `layout/SettingsDialog.tsx`, `layout/shellActions.tsx` (the category list and type), `tsconfig.json` (one flag), and the palette wiring if categories aren't listed automatically.

**Acceptance**
- The Settings nav fits eight categories in the 660px dialog without scrolling at 1280 × 800. The phone list shows eight rows. Every hit area is at least 32 × 32 (`hit-audit.js`).
- The version shown equals `package.json`.
- The colophon card has four flourishes, and its only clay is the page mark's bar and the spine label's small clay touch.
- Evidence: `about--{light,sepia,dark}--{en,zh}.png` at 1440 × 900, `about-phone--light--en.png` at 375 × 812.

**Tests** (`tests/phase21About.test.tsx`): the category appears in nav, palette and phone list; the version comes from `package.json`; **license guard:** every listed package's license equals its `node_modules` `package.json` `license`; there are four corner ornaments; the title id is wired through `aria-labelledby`.

---

## WP11 · Close-out

Run this after WP1–WP10 have merged.

1. **Verify the whole.** Run brief §6 items 1–6 on the merged tree, run the full Vitest suite three times, and record the final entry CSS and JS bytes and the shared ornament chunk size. Add the new lazy chunks (at least `WelcomeScene-`, `AidPreview-` and `AboutPane-`, plus any others the work orders created) to the "never in `CORE_ASSETS`" prefix list in `tests/phase6Pwa.test.ts`.
2. **Cross-check the work orders together.** Look for two motifs in one view, two clay solids in one view, duplicated drawings for one meaning, and any drawing that animates without a cause. Walk the app once in each theme, in this order: welcome (empty, wide), First steps, open a PDF, the ⋯ › Reading aids preview, search, split, read to the end, the session card, save the image, review words, an eye rest (force it), Backup & sync, About. Fix small issues, and list anything larger in the resolution.
3. **Style guide v1.5** (`design/STYLE_GUIDE.md`):
   - Version line.
   - §9.7: add the Phase 21 surfaces to the ornament table, plus the print rule "one motif per surface".
   - §9.3: add the per-state drawings (review deck, backup plates).
   - §10.4: the aids preview plate.
   - §10.5: the About pane.
   - §10.11: the eye-rest hairline countdown, and the waiting drawings after 300ms with a 450ms minimum.
   - §18: link this folder.
   - Keep the "LexiPDF Design System" artifact in step, as the guide's header asks. If you can't update it, say so in the resolution.
4. **This folder.** Change this brief's status line to "implemented in v0.12.0" and link the resolution. In `design/phase18/README.md`, add one line pointing to brief §3 for the dispositions.
5. **Release.** Set `package.json` to `0.12.0` (the owner's changes are committed by now; if they aren't, stop and ask). Set `WHATS_NEW_VERSION = '0.12'` and change only these two values:

   | Key | English | 简体中文 |
   | --- | --- | --- |
   | `whatsNew.title` | A few more drawings on the desk | 书桌上又多了几幅小画 |
   | `whatsNew.body` | Reading aids show what they do before you turn them on, a finished document gets its seal, and Settings › About lists the fonts and software LexiPDF is made with | 阅读辅助在开启前先展示效果，读完的文档会盖上一枚封印，「设置 › 关于」列出了 LexiPDF 使用的字体与开源软件 |

6. **Resolution.** Write `resolutions/21-phase21-resolution.md` in Chinese, with the same structure as `resolutions/18-phase18-resolution.md`: a summary, the architecture table, the sizes, the problems found and fixed in the real browser, the decisions and deviations (copied from every work order's `notes.md`), and verification.

**Acceptance.** Everything in brief §6, plus a complete `design/phase21/evidence/` folder with one `notes.md` per work order.
