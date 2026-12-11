# Phase 21 design brief: the rest of the kit, in its places

**Status:** specification, approved and ready to implement (2026-12-11). The owner confirmed WP10, the About pane, is in scope. Nothing under `src/`, `public/` or `tests/` has changed yet.
**Target release:** v0.12.0
**Author role:** design and technical lead. Implementation is delegated to agents. The lead reviews the result against this brief afterwards.
**Companion file:** [`work-orders.md`](work-orders.md) has one self-contained work order per agent.

> **Agents: read in this order.**
> 1. This README, all of it. §4 has the rules that apply to every work order.
> 2. Your work order in [`work-orders.md`](work-orders.md), plus WP0 if you depend on it (everyone does).
> 3. [Style guide](../STYLE_GUIDE.md) §0 (quick rules), §4.5 (stable layout), §6.3 (stacking), §9 (illustration and ornament), §12 (motion), §13 (copy), §17 (definition of done).
> 4. [Phase 18 kit README](../phase18/README.md), for where the art comes from and how it is exported.
> 5. §9 (working agreement) and §10 (evidence toolkit) of this README before you write any code. [`delegation.md`](delegation.md) has the exact prompt the owner gives each agent.
>
> When this brief and the code disagree, the code wins for **token values**. For **placement and behaviour**, this brief wins. Report any disagreement in your evidence notes (§7) rather than guessing.

---

## 1. Purpose

The Phase 18 kit drew 80 SVGs for LexiPDF: patterns, ornaments, spot drawings, scenes and animations. Phase 18 put 20 of them into the app, and Phase 19 reused two of those. The rest have been waiting for a surface.

Phase 21 gives **42 more of them a home**, one by one, each on a surface that already exists and at a moment that already happens. It **reserves 3** for features that are planned but not built, and **holds 8** that have no honest place without breaking a house rule. §3 lists all 80 with their disposition.

The phase adds no feature beyond one small Settings pane, **About** (WP10). It replaces nothing that works. It also fixes four existing defects found during the audit (§2.3), each inside the work order that already touches that code.

## 2. Audit

### 2.1 What is already in the app

| Kit | State |
| --- | --- |
| Phase 16: 12 concept icons and 4 state-morph icons | Fully integrated (`src/components/icons/index.tsx`, `morph.tsx`) |
| Phase 16: brand (mark, favicon, PWA icons) | Fully integrated. `public/` matches `design/phase16/brand/out/public/` byte for byte |
| Phase 16: store icon (1024) and Android mipmaps | Not app assets. Store listing and the on-hold `android-port/` only. **Never touch `android-port/`.** |
| Phase 17: 9 icons, 5 empty-state illustrations, frame grain (light and dark) | Fully integrated (`icons/phase17.tsx`, `icons/EmptyIllustrations.tsx`, `--frame-grain` in `tokens.css`) |
| Phase 18: 80 SVGs | 20 exported to `src/components/ornaments/` (14 drawings, 6 motif tiles). 7 more are covered by a twin or by CSS (§3) |
| Launch film (`design/launch-film/`) | Marketing only. It has a soundtrack, so it **never ships in the app** (style guide §12.2 rule 5). A README may use one of its stills |

### 2.2 Twins

Many Phase 18 drawings come in pairs: an animated file (`anim-*.svg`) and its still final frame (`spot-*.svg`, or an ornament). The `Ornament` component already renders any animated drawing as its finished frame with `still`, so **a pair counts as integrated when either file ships**. Where both exist, this brief names which one to export. The other stays in the kit as the reference for the final frame.

### 2.3 Defects found during the audit (fixed inside the named work order)

| # | Defect | Where | Fixed in |
| --- | --- | --- | --- |
| D1 | The shareable session image still uses the pre-redesign **indigo** palette (`accent: '#4f46e5'`, `'#a9a3ff'`) and weight 600. That breaks quick rules 2 and 6. It is the most visible off-brand surface left | `src/core/reading/sessionImage.ts` | WP5 |
| D2 | The session-end card paints **two motifs** (deckle edge and vine trail) when the goal is met, which breaks "one motif per view" (§9.7) | `ornaments.css` (O7) | WP5 |
| D3 | The syncing loop is **inserted** above the sync status while a sync runs, so the pane jumps 70px at the start and end of every sync (breaks §4.5) | `WorkspaceCloudSync.tsx`, `.sync-loop` | WP7 |
| D4 | The backup tabs read "Cloud Sync" / "Local Backup" in Title Case (breaks quick rule 17) | `src/i18n/en.ts` `sync.cloudTab`, `sync.localTab` | WP0 (copy) |

## 3. Disposition of every Phase 18 asset

Legend: **App** = already in the app before Phase 21. **Twin** = covered by its pair, which ships. **CSS** = realised as a component or CSS rather than the SVG. **P21** = integrated by this phase (work order in brackets). **Reserved** = specified for a planned surface, not built now. **Hold** = no honest home today, with the reason.

### 3.1 Artwork (22)

| Asset | Disposition | Home |
| --- | --- | --- |
| `hero-reading-desk` | Twin of `anim-desk-hero` (P21) | WP1 |
| `hero-night-reading` | **P21** (WP1) | Empty Recent reading on wide windows, Dark theme |
| `hero-library-shelf` | **Reserved** | The Library view (`plans/backlog-learning-loop-and-library.md` §2.6), as its header when the shelf has documents. See §8 |
| `onboard-read` | **P21** (WP2) | First steps, step 1 "Bring a PDF to the desk" |
| `onboard-learn` | **P21** (WP2) | First steps, step 2 "Select to understand" |
| `onboard-annotate` | **P21** (WP2) | First steps, step 3 "Keep what matters" |
| `empty-recents` | **P21** (WP1) | Empty Recent reading, every visit after the first, on standard windows |
| `spot-lamp` | **P21** (WP3) | Reading aids preview: Reading lamp |
| `spot-ruler` | **P21** (WP3) | Reading aids preview: Reading ruler |
| `spot-autoscroll` | **P21** (WP3) | Reading aids preview: Auto-scroll |
| `spot-focus` | **P21** (WP3) | Reading aids preview: Focus mode |
| `spot-vocabulary` | App (vocabulary empty, review); **also** WP3 | Reading aids preview: Inline word gloss |
| `spot-parallel` | App | Lookup history resting state, First steps (moves out of First steps in WP2) |
| `spot-drop` | Twin of `anim-drop-target` (App) | Drop overlay |
| `spot-finished` | Twin of `anim-finished` (P21) | WP6 |
| `spot-split` | Twin of `anim-split-open` (P21) | WP8 |
| `spot-sync` | **P21** (WP7) | Backup & sync › Cloud tab, configured and idle |
| `spot-local` | **P21** (WP7) | Backup & sync › Cloud tab, no provider chosen |
| `spot-backup` | **P21** (WP7) | Backup & sync › Local tab |
| `spot-torn` | **P21** (WP8) | A page that could not be rendered; a link preview that could not be drawn |
| `spot-eye-rest` | **P21** (WP6) | The eye-rest card |
| `spot-hourglass` | **P21** (WP6) | Review deck: nothing due yet, words waiting |

### 3.2 Animated (21)

| Asset | Disposition | Trigger |
| --- | --- | --- |
| `anim-sheet-draw`, `anim-drop-target`, `anim-rule-unfurl`, `anim-leaves-unfurl`, `anim-check`, `anim-medallion`, `anim-key-border`, `loop-writing`, `loop-sync` | App | As shipped in Phase 18 |
| `anim-desk-hero` | **P21** (WP1) | Empty desk on a wide window, the first time ever. `still` afterwards |
| `anim-finished` | **P21** (WP6) | The review queue is finished (last card graded) |
| `anim-seal-press` | **P21** (WP4, WP5) | A document is finished for the first time. `still` when it was finished before |
| `anim-vine-grow` | **P21** (WP4) | The end of a long document (≥ 50 pages) comes into view |
| `anim-banner-unfurl` | **P21** (WP5) | Session-end card when today's goal is reached |
| `anim-papers-settle` | **P21** (WP7) | A workspace snapshot is restored successfully |
| `anim-search-sweep` | **P21** (WP8) | A document search has run for more than 300ms with no results yet |
| `anim-split-open` | **P21** (WP8) | A newly split window is still loading after 300ms |
| `anim-ribbon-drop` | **P21** (WP3), shown `still` | Reading aids preview: Bookmark |
| `anim-lamp-on` | Twin of `spot-lamp` (P21) | The aids preview is still-only by design, so the static file ships |
| `anim-shelf-arrange` | **Reserved** | The Library view, the first time it holds several documents (§8) |
| `anim-highlight-sweep` | **Hold** | Its two intended homes are taken. First steps now uses the onboarding trio, drawn as a set, and the Notes empty state belongs to the static Phase 17 set of five. Animating one of five breaks the set |

### 3.3 Ornaments (19)

| Asset | Disposition | Home |
| --- | --- | --- |
| `corner-bookplate`, `crop-marks`, `page-mark` | App | Session card, drop zone, welcome greeting. `page-mark` is also used in WP5 (image) and WP10 |
| `rule-lozenge` | Twin of `anim-rule-unfurl` (App) | Welcome |
| `rule-leaves` | Twin of `anim-leaves-unfurl` (App) | End colophon; also the image footer in WP5 |
| `chapter-medallion` | Twin of `anim-medallion` (App) | Chapter card |
| `rule-oxford` | CSS (App) | Settings pane titles |
| `index-tabs` | CSS (App) | The sidebar's index-tab component is this ornament, built for real |
| `vine-tailpiece` | Twin of `anim-vine-grow` (P21) | WP4 |
| `ribbon-banner` | Twin of `anim-banner-unfurl` (P21) | WP5 |
| `wax-seal` | Twin of `anim-seal-press` (P21) | WP4, WP5 |
| `dinkus` | **P21** (WP9) | Between exchanges in the inspector's AI follow-up thread |
| `margin-bracket` | **P21** (WP9) | Beside quoted passages in the Notes panel, replacing the plain bar |
| `pilcrow` | **P21** (WP9) | Parallel text: flags a paragraph that has a note or highlight |
| `quote-mark` | **P21** (WP5) | "First highlight" on the session card and the shareable image |
| `spine-label` | **P21** (WP10) | About: holds the version, as a spine label holds a volume number |
| `corner-flourish` | **P21** (WP10) | About: frames the colophon card |
| `thumb-index` | **Reserved** | The vocabulary list, once it has an A–Z jump (it doesn't, and adding one is a feature). §8 |
| `ruler-scale` | **Hold** | Intended for "the zoom slider and ruler settings". There is no zoom slider, and putting a decorative scale under a functional slider would read as tick marks that aren't there |

### 3.4 Patterns (18)

At most **one motif per view** (style guide §9.7). That rule decides most of this table.

| Tile | Disposition | Home |
| --- | --- | --- |
| `endpaper-lattice`, `hatch`, `leader-dots`, `laid-paper`, `deckle-edge` | App | Welcome, drop zone, outline, Settings, session card |
| `vine-trail` | App, then **moves** in WP5 | Leaves the session card (fixes D2) and becomes the footer band of the shareable image |
| `key-border` | Twin of `anim-key-border` (App) | What's new |
| `type-lines` | **P21** (WP9) | Placeholder text on page thumbnails that haven't rendered yet |
| `dot-grid` | **P21** (WP9) | The toolbar tray's drop row while a tool is being dragged (a cutting mat) |
| `halftone-fade` | **P21** (WP9) | The command palette's bottom scroll shade |
| `ruled-lines` | **P21** (WP6) | The blank answer area of a review card before the answer is shown |
| `bookcloth` | **P21** (WP5) | The cloth cover around the shareable session image |
| `folded-corners` | **Hold** | The only candidate surfaces (empty Open documents list, an About box) either put it behind text or share a view with laid paper |
| `guilloche` | **Hold** | Same conflict: What's new already has its key border, and About sits inside Settings with laid paper |
| `scallop` | **Hold** | "Welcome edges on wide windows" would share the view with the endpaper lattice |
| `diaper` | **Hold** | Phase 18 deliberately rejected it for chapter cards (`resolutions/18-phase18-resolution.md` §3). Respect that decision |
| `crosshatch` | **Hold** | "Locked or deep wells": the app has no locked region, and the page-pill track isn't a deep well in focus mode |
| `bead-reel` | **Hold** | "Settings footer" would be a second motif beside laid paper |

**Totals:** 27 already in the app or covered · **42 integrated in Phase 21** · 3 reserved · 8 held = 80.

## 4. Rules for every work order

These rules apply to every work order. Breaking one is a defect even if the feature works.

### 4.1 The five tests every placement passes

Each placement in the work orders was chosen to pass these tests. If implementation forces a change, the change must still pass all five.

1. **An existing surface.** The art goes on a surface the app already has. It never adds a panel, a control or a row to the shell. The one exception is the About pane (WP10), which is justified by license attribution, not by the art.
2. **A real moment or meaning.** It marks something that happens (finishing, restoring, waiting, failing) or explains something unfamiliar (what a reading aid does). Decoration for its own sake is a defect.
3. **One of each.** At most **one motif** per view, **one clay touch** per drawing, **one drawing** per state.
4. **Still by default.** Art draws itself **once, on a cause**. Only `loop-writing` and `loop-sync` repeat, and only while the work runs.
5. **Nothing moves.** Space for the art is reserved before it arrives. Showing, swapping or animating art never moves the desk, the panels or the page (§4.5; layout-shift score 0).

### 4.2 Pipeline (owned by WP0, used by everyone)

- **Source of truth is the kit.** Never hand-edit an SVG in `src/components/ornaments/art/`. Add the file to the `ART` list in `design/phase18/tools/export-to-app.mjs`, then run `node design/phase18/tools/export-to-app.mjs`. WP0 adds **every** export this phase needs, so later work orders never touch the script.
- **Import with `?raw`** in the lazy component that shows the art, and render it with `<Ornament svg=… name=… still={…} />`. `Ornament` scopes ids, sets `aria-hidden` and supports `still` and `data-*` attributes.
- **Colour only from the container.** Inline art reads `currentColor` (the line, set with `color:`), `--ornament-paper`, `--ornament-accent` and `--ornament-shadow`. Set them on the container with tokens (`--sheet`, `--accent`, `--line`, `--muted` / `--ornament-ink`). **No hex in components.**
- **Fixed-weight strokes for scaled scenes.** A scene drawn on a large canvas and shown much smaller (the onboarding trio, the heroes below 75%) gets `data-fixed-stroke` on its `Ornament`. WP0 adds the rule `.ornament[data-fixed-stroke] svg * { vector-effect: non-scaling-stroke; }`. Use it only on **still** art: it can disturb `m-draw` dash lengths.
- **Motif tiles.** A tile is used only through `mask-image: var(--motif-<name>)` on a layer painted `--motif-ink` (fields) or `--motif-ink-strong` (lines). Phase 18's six tiles stay in the shared `motifs.css`. **New tiles go in their own file**, `src/components/ornaments/motifs/<name>.css`, generated by the export script and imported only by the one lazy stylesheet that uses it. The shared ornament chunk must not grow by more than 1 kB.
- **Draw-once memory.** Art that plays only the first time **ever** asks `src/components/ornaments/ornamentMemory.ts` (WP0): `hasSeen(id)` / `markSeen(id)` over one localStorage key, `lexipdf-ornaments-seen`. Storage failures read as "seen", so the art shows still. It is not backed up or synced. Art that plays on each cause (a restore, a finished queue) does not use it.

### 4.3 Loading and weight

| Budget | Limit | Checked by |
| --- | --- | --- |
| Entry CSS (`index-*.css`) | **≤ 132,960 B**, unchanged. New art styles go in lazy stylesheets | `tests/phase17Details.test.tsx` |
| Entry JS growth | ≤ 3 kB over v0.11 (≈ 233.4 kB). No SVG string in the entry chunk | Build output, recorded in evidence |
| Shared ornament CSS chunk (`ornaments-*.css`, 9.5 kB today) | ≤ 10.5 kB | Build output |
| Any new lazy chunk | ≤ 12 kB raw | Build output |
| Service worker `CORE_ASSETS` | Must not list any new art chunk | `tests/phase6Pwa.test.ts` (WP11 adds the new prefixes) and `tests/phase17Details.test.tsx` (WP0) |

- `CORE_ASSETS` is everything `index.html` references: the entry chunk and its `modulepreload`s (`vite.config.ts`, `findShellAssets`). A chunk stays out of it only if it is reached **solely through dynamic `import()`**. One static import from a shell module pulls the chunk, and its SVG strings, into the precache. Check `dist/index.html` after every build.
- The **top bar and the shell are in the entry chunk**. Anything they show (the WP3 preview) must be `React.lazy`, prefetched when its parent opens, with its box reserved by entry-chunk CSS of a few lines at most.
- A lazy chunk that hasn't arrived shows its reserved empty box. Because every keyframe starts from the hidden state, art that arrives late appears complete. That is correct; don't add a spinner.

### 4.4 Motion

- Use only the Phase 18 vocabulary already in `ornaments.css` (`.m-draw`, `.m-rise`, `.m-fade`, `.m-grow-x/y`, `.m-drop`, `.m-settle`, `.m-pop`, `.m-light`, `.m-converge`, `.m-slide`, `.m-press`). No new `@keyframes` for art. Container fades use existing tokens (`--dur-2`, `--dur-3`, `--ease-enter`, `--exit-factor`).
- No literal durations or curves outside `motion.css` (`tests/phase15MotionTokens.test.ts`).
- Both reduced-motion paths (the system setting and `html[data-motion="reduced"]`) must show the **finished** art instantly, and loops stop. This is inherited from `ornaments.css`; verify it, don't re-implement it.
- Never animate `box-shadow`, `backdrop-filter`, layout or anything that repaints a PDF canvas. **No sound, ever.**

### 4.5 Colour, type and shape

- Clay stays small. A drawing's one clay touch is fine. The **wax seal is the largest clay solid** allowed: at most **28px** in the app, and only where no other clay solid besides the primary button shares the view.
- Text placed over art (banner label, spine label, medallion number) is HTML over the SVG, never text inside the SVG. Use sans `--text-xs` 560 for labels, tabular numerals for numbers, and `--ink` on `--sheet`.
- No new radii, font sizes, weights above 560, hues or z-index values outside the §6.3 bands. Off-grid spacing needs `/* optical */` and counts toward the ratchet of 40 (`node design/phase19/tools/spacing-audit.mjs`).

### 4.6 Accessibility

- All art is decorative (`aria-hidden`, which `Ornament` sets). If art carries a **state** (the finished seal), the same state must be available as text, visible or visually hidden.
- In `prefers-contrast: more` and `forced-colors: active`, motif layers disappear (the existing token rules do this). Check that every drawing still reads in forced colours. If paper fills vanish and the art becomes illegible, hide the art but keep its box.
- Text over art must reach 4.5:1 in all three themes. Run `node design/phase17/tools/contrast-depth.mjs` if you add a pair.
- Every new interactive control has a hit area of at least 32 × 32 (44 on touch). Only WP10 adds one (a Settings tab).

### 4.7 Copy

- **All new strings are pre-written in WP0** and added to `src/i18n/en.ts` and `src/i18n/zh-CN.ts` there, so no other work order edits the i18n files. If you need a string WP0 didn't add, write it in both languages and list it in your evidence notes. The reviewer will check it against style guide §13.
- Chinese strings never end with `。`, and keep a space between CJK and Latin letters or digits.

### 4.8 Files you must not touch

- `android-port/`, `public/`, `design/phase16–20/` (the kits are read-only references), and the PDF rendering path (`PdfPage` canvas code), except where WP8 says so for the error state.
- `tsconfig.json` is off-limits except WP10's one flag (`resolveJsonModule`). `vite.config.ts` is off-limits entirely.
- **Owner changes in flight.** When this brief was written, the owner had uncommitted work in `README.md`, `package.json`, `package-lock.json`, `vite.config.ts`, `src/core/pdf/pdfWorker.ts`, `src/core/pdf/search.ts`, `src/core/text/*` and `tests/search.test.ts`. The owner commits it before WP0 starts. If `git status` still shows any of these files modified when you begin, **stop and ask**. Never revert, reformat or commit someone else's changes.

## 5. Work orders and sequencing

| WP | Title | Assets | Depends on | Main files |
| --- | --- | --- | --- | --- |
| **0** | Foundation | exports, tiles, memory, copy, guards | — | export script, `ornaments/`, `useMediaQuery.ts`, i18n, `tests/phase18Ornaments.test.tsx`, `tests/phase17Details.test.tsx`, new `tests/phase21Foundation.test.ts` |
| 1 | The empty desk | `anim-desk-hero`, `hero-night-reading`, `empty-recents` | 0 | `WelcomeScreen.tsx`, `WelcomeOrnaments.tsx`, new `WelcomeScene.tsx` |
| 2 | First steps scenes | onboarding trio | 0 | `FirstStepsArt.tsx`, `FirstSteps.css` |
| 3 | Reading aids preview | 5 spots + `anim-ribbon-drop` | 0 | `TopBar.tsx` (submenu), new `AidPreview.tsx` |
| 4 | Document endings | `anim-vine-grow`, `anim-seal-press` | 0 | `EndColophon.tsx`, its caller in `PdfViewer.tsx` |
| 5 | Session keepsakes | `anim-banner-unfurl`, `anim-seal-press`, `quote-mark`, `bookcloth`, `vine-trail` | 0 | `SessionEndCard.tsx`, `sessionImage.ts`, session types/store |
| 6 | Rest and review | `spot-eye-rest`, `anim-finished`, `spot-hourglass`, `ruled-lines` | 0 | `EyeRestCard.tsx`, `reading.css`, `ReviewDeck.tsx`, `ReviewDeck.css` |
| 7 | Backup and sync plates | `spot-backup`, `spot-sync`, `spot-local`, `anim-papers-settle` | 0 | `WorkspaceBackupModal.tsx`, `WorkspaceCloudSync.tsx` |
| 8 | Waiting and failure | `anim-search-sweep`, `anim-split-open`, `spot-torn` | 0 | `LeftSidebar.tsx` (search), `SplitWorkspace.tsx`, `PdfPage.tsx` (error only), `PeekCard.tsx` |
| 9 | Panel details | `dinkus`, `margin-bracket`, `pilcrow`, `type-lines`, `dot-grid`, `halftone-fade` | 0 | `StudyThread.tsx`, `AnnotationsPanel.tsx`, `PageBilingualPanel.tsx`, `Thumbnails.tsx`, `ToolbarCustomizeTray.*`, `CommandPalette.*` |
| 10 | About | `spine-label`, `corner-flourish`, `page-mark` | 0 | new `AboutPane.tsx`, `SettingsDialog.tsx`, `shellActions.tsx`, `tsconfig.json` (one flag) |
| **11** | Close-out | — | all | style guide, READMEs, version, What's new, resolution, snapshots |

**Parallel work.** WP0 lands first and alone. WP1–WP10 can then run in parallel: their main files don't overlap. The shared files are handled like this:

- `src/i18n/*` is **WP0 only**, except the two `whatsNew.*` values, which change in WP11.
- The export script is **WP0 only**, except one line in WP5 (removing `vine-trail` from `MOTIFS`, then rerunning the script on top of merged WP0).
- In `ornaments.css`, WP0 adds the one new rule. After that, three work orders may each edit **one existing block they own** and nothing else: WP4 the O6 colophon block, WP5 the O7 vine-trail rule (deleted), WP7 the O12 `.sync-loop` rule (deleted). These blocks don't overlap, so the merges are clean.
- `src/styles/app.css` is the entry stylesheet. Work orders add at most a few lines there, in their own clearly commented block at the end of the file, and put everything else in a lazy stylesheet next to their component.
- Tests: each work order adds its own file, `tests/phase21<Area>.test.tsx`. It edits an older test only where its own change makes that test wrong, and lists each such edit in its evidence notes.
- WP4 and WP5 both use `anim-seal-press`, which WP0 exports. Neither owns the other's code.

## 6. Definition of done for the phase

1. `npx tsc --noEmit`, `npm run build`, and `npx vitest run` pass. Run the full Vitest suite **three times in a row**, all green (Phase 18 found a race this way).
2. The budgets in §4.3 hold. Each work order records the entry CSS and JS bytes before and after.
3. No layout shift: for every interaction listed in a work order's acceptance criteria, a `layout-shift` `PerformanceObserver` in the built-in browser reports a total of **0**.
4. Light, Sepia and Dark at 1440 × 900 (and 1280 × 800 where the work order says so), in English and in Chinese, match the work order. Both reduced-motion paths show finished art.
5. `node design/phase16/tools/contrast.mjs` and `node design/phase17/tools/contrast-depth.mjs` exit 0. `design/phase18/tools/hit-audit.js` reports nothing new under 32px.
6. The guards all pass: no hex in components, no stars, sparkles or asterisks, no sound, `android-port/` untouched, en and zh-CN key sets equal, no `。` at the end of a Chinese string.
7. WP11 is done: style guide v1.5, this README marked implemented, `resolutions/21-phase21-resolution.md` written in Chinese like the other resolutions, version `0.12.0`.

## 7. Evidence each work order leaves for review

The lead will review the finished work against this brief. To make that review fast and fair, each work order commits:

```
design/phase21/evidence/WP<n>/
  notes.md                       what was built, deviations and why, bytes before/after, CLS readings, test names
  <state>--<theme>--<locale>.png 1440 × 900 unless stated; theme ∈ light|sepia|dark; locale ∈ en|zh
  <state>--reduced.png           where the work order has motion: the finished frame under reduced motion
```

- Take screenshots from the real app (`npm run dev`, or the `vite-dev` entry in `.claude/launch.json`) at 1× scale. Don't use the review boards.
- `notes.md` uses this skeleton, in this order. Write "None" under a heading that has nothing, rather than dropping it. An unlisted deviation counts against the work order.

  ```markdown
  # WP<n> · <title>
  <three-line summary: what was built, where, and its state>

  ## Deviations
  | Brief said | I did | Why |

  ## Open questions
  <anything you asked the owner, and the answer if you have one>

  ## Sizes
  Entry JS / entry CSS before → after (bytes), new chunks and their sizes, CORE_ASSETS unchanged: yes/no

  ## Layout shift
  | Interaction | CLS total |

  ## Tests
  New files and test names; older tests you edited and why; three full runs green: yes/no

  ## Temporary edits for evidence
  Every local hack used to reach a state, and confirmation none was committed

  ## Evidence index
  Each PNG and what it shows
  ```
- If a work order's acceptance criterion can't be verified in the browser (for example, it needs a five-minute reading session), say how you verified it instead: a unit test, a temporary fixture, or a clock override.

## 8. Reserved and held assets

| Asset | Status | Unlock when |
| --- | --- | --- |
| `hero-library-shelf` | Reserved | The Library view (backlog §2.6) is built. Use it as that view's header at 640 × 240 on wide windows and hide it below 760px. Clay touch: the one red book |
| `anim-shelf-arrange` | Reserved | Same view. It plays once ever, the first time the library holds 3 or more documents (ornament memory `library-shelf`) |
| `thumb-index` | Reserved | The vocabulary list gains A–Z grouping. The thumb cuts become the jump bar along its right edge, one cut per letter group, and the current group is the clay cut |
| `anim-highlight-sweep` | Hold | The Phase 17 empty-state set is redrawn as animated art, or a highlight tutorial appears |
| `ruler-scale` | Hold | A real zoom slider exists. The scale then becomes its track, and the clay mark is the current value |
| `folded-corners`, `guilloche`, `scallop`, `bead-reel` | Hold | A view without a motif needs one: an About dialog separate from Settings, a printed cover, or a store graphic |
| `diaper` | Hold | The Phase 18 decision against it is revisited |
| `crosshatch` | Hold | The app gains a locked or unavailable region, such as a protected page or a disabled split target |

Marketing surfaces (README, store listing, docs) may use any held asset freely. The house rules govern only the app.

## 9. Working agreement

**Branches.** The owner creates the integration branch `phase21-kit` from the commit that holds v0.11 plus their own committed changes. WP0 goes on `phase21/wp0-foundation` and merges first. Every other work order branches from `phase21-kit` **after** WP0 has merged, as `phase21/wp<n>-<slug>` (for example `phase21/wp3-aid-preview`), and merges back when its acceptance criteria and evidence are complete. WP11 runs on `phase21-kit` itself.

**Commits.** Follow the repository's style, `feat(phase21): …`, `fix(phase21): …`, `test(phase21): …`, `docs(phase21): …`, with one commit per coherent part (WP9 has one per row). Never push, force-push, rebase shared branches or open pull requests unless the owner asks. End commit messages with the attribution lines your own harness requires.

**Decisions you may make.** Implementation details are yours: component structure, hooks, state shape, test technique, file names inside your own area.

**Decisions you may not make alone.** Which asset goes where, its size, colour, motion, trigger or copy, and anything a rule in §4 forbids. If the brief is ambiguous, contradicts the code, or can't be met, **stop and ask the owner**. Write the question under **Open questions** in your `notes.md`. If you go ahead anyway, the choice goes in the **Deviations** table with your reason. A deviation that is reported is a conversation; one that isn't counts against the work order.

**Other work orders' files.** Don't edit them. If you need a change there, write it in your notes and tell the owner.

**Commands**

```bash
npm run dev
```

```bash
npx tsc --noEmit
```

```bash
npx vitest run tests/phase21<Area>.test.tsx
```

```bash
npx vitest run
```

```bash
npm run build
```

```bash
node design/phase16/tools/contrast.mjs && node design/phase17/tools/contrast-depth.mjs
```

```bash
node design/phase19/tools/spacing-audit.mjs
```

The hit-target audit is a console snippet: paste `design/phase18/tools/hit-audit.js` into the browser console on the running app, on each surface you changed.

**Done** means your acceptance criteria are met, your tests and the whole suite pass, the build passes within budget, and your evidence folder is complete.

## 10. Evidence toolkit

**Running the app.** Use `npm run dev` on port 5173 (the `vite-dev` entry in `.claude/launch.json`). Take screenshots in a 1440 × 900 viewport unless the work order says otherwise.

**A clean slate** (first visit, no recents, First steps showing). In the console on the app's origin:

```js
localStorage.clear();
for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name);
location.reload();
```

To replay only the draw-once art, use `localStorage.removeItem('lexipdf-ornaments-seen')`.

**Themes and language.** Settings › General has the theme cards and the language segments.

**Both reduced-motion paths.** For the app path, set Settings › General › Motion to Reduced (this sets `html[data-motion="reduced"]`). For the system path, use DevTools › Rendering › Emulate CSS `prefers-reduced-motion: reduce` with the app's Motion set to follow the system. Check both.

**High contrast and forced colours.** Use DevTools › Rendering › Emulate `prefers-contrast: more` and `forced-colors: active`.

**Measuring layout shift.** Paste this before the interaction, perform it, then read `__shifts`. It counts **every** shift, including those right after input, because tools and toggles are exactly what §4.5 is about:

```js
window.__shifts = [];
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) {
    window.__shifts.push({ value: entry.value, sources: entry.sources?.map((s) => s.node) });
  }
}).observe({ type: 'layout-shift', buffered: false });
// …interact…
window.__shifts.reduce((sum, { value }) => sum + value, 0); // must be 0
```

**Test PDFs** with a chosen page count (WP4 needs 3, 12 and 80 pages). Run this from the repository root so `pdf-lib` resolves. It writes to the scratch path you pass; **never commit the PDFs**:

```bash
node --input-type=module -e "
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
const [pages, out] = [Number(process.argv[1]), process.argv[2]];
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.TimesRoman);
for (let p = 1; p <= pages; p++) {
  const page = doc.addPage([595, 842]);
  page.drawText('Section ' + p, { x: 72, y: 760, size: 18, font });
  for (let l = 0; l < 40; l++) page.drawText('A line of reading text on page ' + p + ', line ' + (l + 1) + '.', { x: 72, y: 720 - l * 16, size: 11, font });
}
writeFileSync(out, await doc.save());
" 12 /tmp/lexipdf-12-pages.pdf
```

**Reaching states that take time or luck.** While you capture evidence, you may make **temporary local edits** that are never committed. Examples:
- Lower `END_CARD_MIN_SECONDS` (`src/core/reading/session.ts`, 300s) to see the session card.
- Lower the eye-rest interval to see the eye-rest card.
- Throw inside a page render to see the torn page.
- Delay the search worker or a lazy `import()` to see waiting states and test reserved space.

List every such edit in `notes.md`, and run `git diff` before each commit to make sure none of them is staged.

**Saving the session image** (WP5): use the card's "Save image" button, then attach the downloaded PNGs to the evidence folder under the names the work order gives.
