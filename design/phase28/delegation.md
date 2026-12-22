# Phase 28 · Handing out the work orders

This page is for the owner. It covers:
- the decisions to confirm, and what to prepare before you start;
- the order to run the fourteen work orders in;
- the branch each one uses;
- a prompt for each agent's first message, plus extra notes per work order ([`prompts.md`](prompts.md) has them
  joined, ready to paste).

Phases 22–24 used the same pattern. The package is:
- [`brief.md`](brief.md): rulings, rules, budgets, evidence;
- [`work-orders.md`](work-orders.md): WP0–WP13;
- [`copy/strings.md`](copy/strings.md): every string;
- the visual kit: [`README.md`](README.md), [`ASSETS.md`](ASSETS.md), [`motion/spec.md`](motion/spec.md) and the
  board.

## Before you start

### 1. Decisions (confirmed by the owner on 2026-12-20)

**From the roadmap** ([`plans/28-29-reading-first-roadmap.md`](../../plans/28-29-reading-first-roadmap.md) §5).
All confirmed as recommended:

| Roadmap | Decision | Affects |
| --- | --- | --- |
| R1 | Drawn tooltips replace the native `title` everywhere | Phase 28 · WP2, and style guide §10.12 |
| R2 | Three clicks select a sentence and four a paragraph in the PDF text layer | Phase 28 · WP3 |
| R4 | Desk layouts sync through Backup & sync | Phase 29 |
| R5 | Connections between papers are derived on the device, never synced | Phase 29 |
| R6 | Phases 25–27 move to versions 0.18–0.20 (Phase 28 is 0.16, Phase 29 is 0.17) | Plan headers |

R3 was withdrawn on 2026-12-19, so it needed nothing.

**From the code survey** (brief §2, marked ◆). These change what the reader sees or keeps. All confirmed as written.
Everything else in brief §2 is plumbing.

| Ruling | Plan said | Brief says | Why |
| --- | --- | --- | --- |
| **R1** | The whole tooltip host in the entry bundle | A tiny host in the entry and the drawn view in a lazy chunk, prefetched 2 s after first paint. The very first tooltip of a session on a cold cache may appear a moment after the 500 ms delay | First-load JS has 110 B of room. A host that also drew the tooltip would need several kilobytes more |
| **R6, R7** | Rebuild sentences from the text layer's spans | Use the page text model Phase 22 already builds. If it isn't loaded yet, the browser's own triple-click happens once while it loads | The model already knows paragraphs, columns and sentences. A click never waits |
| **R10** | **'** and **Shift + '** matched by the character typed | Matched by the physical key (`code === 'Quote'`) | **Shift + '** types `"` on US keyboards and other characters elsewhere, so the plan's version would never fire |
| **R17** | Colour meanings stored in the reading preferences | Their own synced record, merged by its own time | A v0.15 device that syncs would otherwise erase every name you gave your colours |
| **R23** | The slip at the page's right edge | At the **outer** edge: right on single pages and right-hand pages, left on the left page of a spread, mirrored in right-to-left documents | A slip in the spine's gutter would sit between two pages |

If you change one later, ask me first, so the brief, the work orders and the strings stay in step. After WP1
merges, a change may also affect agents already at work.

### 2. The integration branch (done)

The lead created `phase28-craft` from `main` at `eeebc03` on 2026-12-20, **in its own worktree**,
`../lexipdf-phase28-craft`. Your main checkout stays on `main`, because performance work is still in progress
there (`scripts/reading-bench.cjs` and others). Had the checkout switched branches, those commits would have
landed on `phase28-craft`.

The branch's first commit holds:
- the Phase 28 and 29 design packages (`design/phase28/`, `design/phase29/`);
- the roadmap and the Phase 28 and 29 plans;
- the Phase 25–27 plans, renumbered to v0.18–v0.20 (roadmap R6).

**Where things happen:**
- **Merges** of finished work orders, and **WP13**, happen in `../lexipdf-phase28-craft`. Run `npm ci` there once
  before the first merge, so you can run the suite after each one.
- **Each agent** gets its own worktree cut from `phase28-craft` (§4).
- **Your main checkout** still holds untracked copies of the package and the edited Phase 25–27 plans. They are
  identical to the commit, and the branch is now the source of truth. Before you merge `phase28-craft` into
  `main`, delete those copies and restore the three plans (`git restore plans/25-*.md plans/26-*.md plans/27-*.md`),
  or the merge will refuse to overwrite them. I can do that for you when it's time.

Nothing has been pushed, and `main` is unchanged. Not committed, on purpose: your work in progress
(`scripts/reading-bench.cjs`, `scripts/reading-summary.mjs`, `scripts/reading-memory.mjs`,
`tests/readingSummary.test.ts`), `.claude/`, `android-port/`, `plans/proposal-pdf-reading-performance.md` and
`plans/research-agent-infrastructure.md`.

### 3. The baseline (measured)

WP0 records the official numbers. At `eeebc03` the lead measured:
- the type check and the build pass;
- the full suite: 194 test files and 2,328 tests. Two full runs each had flaky failures (4 files, then 1),
  all in four older UI tests that pass when run alone. Brief §5.4 tells agents how to treat them;
- entry JS 219,881 B;
- first-load JS 756,626 B against a guard of 756,736 B (110 B of room, which is why WP1 raises it first);
- entry CSS 131,371 B against a cap of 132,960 B.

These equal the `cb0c72d` figures in brief §4.3, because nothing that ships changed between the two commits.

Phase 28 needs no outside data, downloads or new dependencies. The test paper comes from
`design/phase28/tools/make-paper.mjs` (written by WP0), using the repository's own `pdf-lib`.

### 4. Handing out

The prompts are assembled for you in [`prompts.md`](prompts.md): one block per work order, with the general
prompt and that work order's extra notes already joined. Start with wave 1 (WP0 and WP1), each in its own worktree. Every new worktree needs `npm ci` before its agent can
build, test or open the board; the prompt tells the agent to run it:

```bash
git worktree add ../lexipdf-p28-wp0-copy-and-guards -b phase28/wp0-copy-and-guards phase28-craft
```

```bash
git worktree add ../lexipdf-p28-wp1-contracts -b phase28/wp1-contracts phase28-craft
```

## Order

| Wave | Work orders | Rule |
| --- | --- | --- |
| 1 | WP0, WP1 | In parallel (disjoint files). Merge both into `phase28-craft` before wave 2 |
| 2 | WP2, WP3, WP4, WP5, WP6, WP7 | All six start in parallel, each cut from `phase28-craft` **after** wave 1. **Merge WP2 first**: it changes one attribute in many files, including `MarginMap.tsx` (WP6), `TopBar.tsx` (WP4) and `AnnotationsPanel.tsx` (WP7). Then tell each of the others to run `git merge phase28-craft` before its last commit, and to resolve anything in its own files only. Then merge them in any order. **Checkpoint A** follows: run the full suite, and ask me for a mid-phase review if you'd like one |
| 3 | WP8, WP9, WP10, WP11, WP12 | All five start in parallel, each cut from `phase28-craft` **after** checkpoint A. **Merge WP8 first and WP9 last.** Before WP9 finishes, tell its agent to merge `phase28-craft`, so its screenshots show colour meanings in the pass chip |
| 4 | WP13 | After everything else has merged. Runs on `phase28-craft` itself, in `../lexipdf-phase28-craft` |

Give each agent **its own worktree**, so two agents never share a working folder. For example:

```bash
git worktree add ../lexipdf-p28-wp3-selection-units -b phase28/wp3-selection-units phase28-craft
```

**Merging.** Merge each finished branch into `phase28-craft` with `git merge --no-ff`, in `../lexipdf-phase28-craft`. By design these merges don't
conflict except where the table above says so (brief §5.3):
- WP1 creates every stub, every key and every mount. Later orders replace stub bodies and own their files.
- WP2's attribute edits in other orders' files are reconciled by those orders' agents, in their own files.
- WP8 edits `AnnotationsPanel.tsx` only after WP7's drag props have merged (wave order).
- WP13 alone changes `whatsNew.*`, the style guide, the shortcuts sheet and `package.json`.

Any other conflict means an agent went outside its lane. Tell me rather than resolving it by hand.

**When an agent asks you something.** Answer it in the same conversation. If the answer changes the brief (a
ruling, a contract, a string), have the agent note it in one line under **Open questions** in its `notes.md`, so
the review sees it. A contract change after WP1 merges affects other agents. Tell me, and I'll say who else needs
to know.

## Branches

| WP | Title | Branch | Rough size |
| --- | --- | --- | --- |
| 0 | Copy, icons, guards, test paper and baseline | `phase28/wp0-copy-and-guards` | M (the 60-sentence fixture takes care) |
| 1 | Contracts, storage, commands and shell seams | `phase28/wp1-contracts` | L (sync, backup, keys and the registry; give it a careful agent) |
| 2 | Tooltip host and the `title` migration | `phase28/wp2-tooltips` | M (the tightest byte budget; touches many files lightly) |
| 3 | Sentence and paragraph selection | `phase28/wp3-selection-units` | M (DOM ranges across browsers) |
| 4 | Smart page input | `phase28/wp4-page-finder` | M |
| 5 | Placeholders | `phase28/wp5-placeholders` | M |
| 6 | Margin map: scrub, ticks and notches | `phase28/wp6-margin-map` | M (render priority and 60 fps) |
| 7 | Drag out as a quote | `phase28/wp7-drag-quote` | S |
| 8 | Colour meanings | `phase28/wp8-meanings` | M |
| 9 | Second pass | `phase28/wp9-second-pass` | M (generalizing skim's mask without touching skim's tests) |
| 10 | Ink removal, recolour and comment preview | `phase28/wp10-ink` | S |
| 11 | Lookup history | `phase28/wp11-lookups` | M |
| 12 | Review stack | `phase28/wp12-review-stack` | S |
| 13 | Release and cross-check | `phase28-craft` itself | M |

## The prompt

Paste this into each agent's first message, replacing `<n>`, `<title>` and `<branch>`. Then add that work order's
paragraph from **Extra notes** below.

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP<n> · <title>.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP<n> section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch <branch>, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP<n>/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP<n>/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.
```

## Extra notes per work order

Add the matching paragraph after the prompt.

- **WP0.** You run in wave 1 beside WP1, which owns types, storage, keys and seams. Don't touch those. You ship no
  visible change. Record the build numbers **before** you change anything: they're the baseline every other work
  order measures against. The copy test must parse `copy/strings.md` itself, not a second hard-coded copy. The
  `title` ratchet must use the TypeScript compiler API, because JSX attributes span lines. `paper28.ts` is
  imported by four later work orders, and its 60 hand-labelled sentences are WP3's acceptance test: label them
  from the generated paper's text, check them twice, commit the fixture early and on its own, and keep it
  deterministic.
- **WP1.** You run in wave 1 beside WP0, which owns i18n, icons and the shared fixture. Your contracts are frozen
  once you merge, and twelve agents code against them next. Commit `phase28Contracts.ts` first, as its own commit,
  and copy the final signatures into the **Contracts** section of your notes. Raise the first-load guard in its own
  commit. Write the sync and backup tests before changing `syncMerge.ts` and `backup.ts`. The mixed-version
  colour-meanings round trip (R17) matters most. Every existing shortcut, palette and menu test must pass
  **unedited**. Stubs render nothing and throw nothing: a reader of your branch sees only new palette rows.
- **WP2.** Merge first in wave 2, because three agents reconcile your attribute edits in their files. You have the
  phase's whole first-load budget (2,048 B) and must stay within it: the host is plain TypeScript with no React,
  and everything visible is in the lazy view. Measure after every few steps, not at the end. Check
  `dist/index.html` after every build. Change only the `title` attribute in files other work orders own. Bring the
  ratchet to zero. Write a short note on what you learned about tooltip placement, for WP13's style guide §10.12.
- **WP3.** Test-first: write `phase28SelectionUnits` against the fixture before touching
  `textSelectionManager.ts`. `selectionUnits.ts` is pure: no DOM except in `rangeForUnit`. Never call
  `preventDefault` unless the mapping succeeded (R7). Check accept 1 in Chromium **and** Firefox on a real paper:
  selection APIs differ, and that's where this breaks.
- **WP4.** `pageQuery.ts` is pure, with a table test covering every row of plan W8 in both languages. Write it
  first. The finder is a real ARIA combobox: check it with the keyboard alone, and with the accessibility tree.
  `TopBar.tsx` is shared with WP2's attribute edits: change only `PageNumber`, and merge `phase28-craft` before
  your last commit.
- **WP5.** The store and the keys are WP1's. You draw the slips and fill the command module. The slip is a paper
  object on the desk, never on the page: check it beside margin notes, in a two-page spread (R23) and in a
  right-to-left document if you have one. The replace-oldest toast and its Undo need a test.
- **WP6.** Since this brief was surveyed, `main` gained page-preloading work in `PdfViewer.tsx`, `PdfPage.tsx`,
  `forwardPreload.ts`, `usePageWarmup.ts` and tracing in `renderScheduler.ts` (brief status line). Read those
  changes and `git log cb0c72d..eeebc03 -- src` before you start, and don't undo any of it. Never redraw a `PdfPage`. The existing render-count tests pass **unedited**, and the scrub trace in
  your evidence shows 60 fps on a 300-page document. Previews go through `renderScheduler` at priority 110, with
  your own single slot (R13). Search-tick identity (R14) is the root of the settle animation: test it before
  styling. `MarginMap.tsx` is shared with WP2's attribute edits: merge `phase28-craft` before your last commit.
- **WP7.** The drag card is built synchronously inside `dragstart` (R26). Never await there. The `text/html`
  payload escapes every inserted character: include a `<script>` quote in your tests. Add only the row drag props
  to `AnnotationsPanel.tsx`, as one block, because WP8 owns that file next.
- **WP8.** You merge first in wave 3. With no meanings set, every surface must look exactly as in v0.15: show
  it with side-by-side screenshots against `main`. Meanings come from WP1's accessors. Don't read or write
  settings directly. Prove `/Subj` with a pdf-lib round trip, and that import ignores it.
- **WP9.** You merge last. Generalizing `SkimLayer` to holes must leave every skim test passing **unedited**: run
  the skim tests before and after each step. Second pass never writes the lamp preference (assert it with a
  storage spy). Before your screenshots, merge `phase28-craft` so meanings appear in the filter.
- **WP10.** Your ink rules go in a new `viewer/ink.css`, not `annotations.css` (brief R30): that file is entry
  CSS. Ghosts are memory-only and gone after 320 ms. Under reduced motion and *Small touches* off, removal is
  instant. The comment preview uses WP2's `TooltipHost`: never a second tooltip element.
- **WP11.** Record lookups in the translation store (R19), never in components. Nothing about lookups is synced.
  Assert that the sync snapshot is unchanged with lookups present. The gloss line is offline only (R21) and keeps
  its height when empty.
- **WP12.** A small, self-contained order. The grade buttons never move, and revealing the answer never moves the
  card. Prove both with the CLS snippet. No 3D transforms.
- **WP13.** Run only once everything else has merged. Your cross-check walk is the last line of defence before
  review. List everything you find, even what you fixed, with the commit and the work order whose lane it entered.
  Ratchet the first-load guard down to the measured result. Run `tools/export-art.mjs --check` and
  `tools/contrast.py`. Write the resolution in Chinese, in the same shape as Phase 24's.

## When it's done

Start a new conversation and ask me to review Phase 28. I'll read:
- `design/phase28/evidence/`;
- the diff of `phase28-craft` against the commit it started from;
- the running app.

I'll report every deviation from the brief, the rulings and the acceptance criteria. Phase 29 starts after Phase 28
has merged to `main` (see [`../phase29/delegation.md`](../phase29/delegation.md)).
