# Phase 24 · Handing out the work orders

This page is for the owner. It covers:
- the refinements you confirmed, and what to prepare before you start;
- the order to run the thirteen work orders in;
- the branch each one uses;
- a prompt for each agent's first message, plus extra notes per work order.

Phases 22 and 23 used the same pattern. The brief is [`brief.md`](brief.md), the work orders are in [`work-orders.md`](work-orders.md), and every string is in [`copy/strings.md`](copy/strings.md).

## Before you start

### 1. The refinements (confirmed)

The plan's decisions D1–D8 stand. The survey of the code at `3bdae31` changed how some of them, and a few other behaviours, are built. These ten rulings change what the reader sees. **You confirmed all ten on 2026-12-18**, so they're final: an agent who follows the plan where they differ has made a deviation. Everything else in brief §2 is plumbing.

| Ruling | Plan said | Brief says | Why |
| --- | --- | --- | --- |
| **R1** (D2) | New zoom choices *Fit page with notes* and *Fit width with notes* | One switch, *Room for notes*, under *Trim margins* in the zoom menu. It narrows fit-width and fit-page by the room notes need | Older builds' backup and sync code rejects **all** reading preferences when it meets an unknown fit mode. A new boolean is safe |
| **R8** (D3) | **N** toggles notes for the active window | **N** is global, like the lamp. It switches between *Off* and the last mode used (*Auto* or *Always ticks*) | Every other reading aid is global. A per-window mode needs window-tree state and sync |
| **R5** | Each window shows its notes | Only windows showing the **active** document show margin notes | The annotation store holds one document at a time, and highlights already work this way |
| **R12** | Sticky notes marked with the pilcrow (¶) | Sticky notes marked with lucide `StickyNote`. The pilcrow becomes skim's mark in *Reading aids* (R43) | One mark, one meaning |
| **R15** | A hint by the zoom control when there's no room | A toast, *Not enough room…* with *Make room*, once per document open | A toast floats, so nothing in the top bar moves |
| **R21** | arXiv ↗ · DOI ↗ · Scholar ↗, only when an identifier is found | arXiv and DOI when found. A **Google Scholar** title search for every reference with text, on a second line of the ledger row. | The title search helps most where there's no identifier. It's a plain link: nothing is sent before a click, and its tooltip shows the exact query |
| **R26** (D7) | The detected citation is stored, marked *detected* or *reader* | Nothing is stored until the reader edits a field. Then the whole record syncs, newest edit wins. *Reset* writes a tombstone so the reset syncs too | Storing detection output would sync data nobody chose to keep |
| **R28** | *Cite this paper* from the Library "once Phase 24 ships" | The Library card menu offers it when the file is on this device or a citation is stored. For a document that isn't open, it loads the cached PDF in the background, reads pages 1–2 and closes it | It's an explicit request. Phase 23 forbade background loads only for passive previews |
| **R33** (D5) | Skim remembers the lamp, turns it off, restores it | Skim hides the lamp without writing the preference. Pressing **L** during skim ends skim first | Writing the preference would sync a temporary state |
| **R34** | **Space** steps through skim | While skimming, **Space** steps. Space + drag hand-panning is off (a middle-button drag still pans), and column paging and auto-scroll yield | Space can't mean two things at once |

If you change one later, ask me first, so the brief, the work orders and the strings stay in step. After WP1 merges, a change may also affect agents already at work.

### 2. The integration branch

`phase24-think` already exists. It was cut from `main` at `3bdae31`, and its first commits hold this package, so every worktree cut from it has the brief. `git status` should show nothing modified except the untracked `.claude/` and `android-port/`. If you've committed to `main` since, merge `main` into `phase24-think` before wave 1:

```bash
git switch phase24-think && git merge main
```

### 3. Run the baseline once

Keep the numbers. WP0 records them officially.

```bash
npx tsc --noEmit && npx vitest run && npm run build
```

At `3bdae31` I measured: 161 test files and 2,034 tests pass. First-load JS is 755,183 B against a guard of 755,200 B, and entry CSS is 132,025 B against a cap of 132,960 B. Phase 24 needs no outside data, downloads or new dependencies. The test paper comes from `design/phase24/tools/make-paper.mjs`, using the repository's own `pdf-lib`.

## Order

| Wave | Work orders | Rule |
| --- | --- | --- |
| 1 | WP0, WP1 | In parallel (disjoint files). Merge both into `phase24-think` before wave 2 |
| 2 | WP2, then WP3, WP4, WP5, WP6 | All five start in parallel, each cut from `phase24-think` **after** wave 1. **Merge WP2 first.** Merge WP6 before WP4 and WP3. Then tell WP3's agent to merge `phase24-think` and do its `PdfViewer` step, and WP4's agent to merge `phase24-think` and write `citingRect`. WP5 merges whenever it's done |
| 3 | WP7, WP8, WP9, WP10, WP11 | In parallel, each cut from `phase24-think` **after** all of wave 2 has merged. **Merge WP11 last.** Before it finishes, tell WP11's agent to merge `phase24-think` and take its screenshots with WP8's figures and WP9's dialog in place |
| 4 | WP12 | After everything else has merged. Runs on `phase24-think` itself |

Give each agent **its own worktree**, so two agents never share a working folder. For example:

```bash
git worktree add ../lexipdf-wp3 -b phase24/wp3-margin-engine phase24-think
```

**Merging.** Merge each finished branch into `phase24-think` with `git merge --no-ff`. By design these merges don't conflict (brief §5.3):
- WP7–WP11 replace the bodies of stubs WP2 created, and nobody else edits them.
- WP3 edits `PdfViewer.tsx` only after WP2's mounts are in, and only the fit width and the per-row gutter.
- WP12 alone changes `whatsNew.*`, the style guide, the shortcuts sheet and `package.json`.

If any merge conflicts, an agent went outside its lane. Tell me rather than resolving it by hand.

**When an agent asks you something.** Answer it in the same conversation. If the answer changes the brief (a ruling, a contract, a string), have the agent note it in one line under **Open questions** in its `notes.md`, so the review sees it. A contract change after WP1 merges affects other agents: tell me, and I'll say who else needs to know.

## Branches

| WP | Title | Branch | Rough size |
| --- | --- | --- | --- |
| 0 | Copy, guards, fixtures and baseline | `phase24/wp0-copy-and-guards` | M (the `paperLayout` fixture takes care) |
| 1 | Contracts, storage and seams | `phase24/wp1-contracts` | M (sync and backup are subtle; give it a careful agent) |
| 2 | Shell wiring: mounts, keys, menus and settings | `phase24/wp2-shell-wiring` | L (many shell files; the tightest byte budget) |
| 3 | Margin geometry and layout engine | `phase24/wp3-margin-engine` | M |
| 4 | Reference index, figures and ledger engines | `phase24/wp4-reference-engines` | L (the hardest engine: no slower index, a lazy ledger, figure regions) |
| 5 | Citation metadata and BibTeX / RIS | `phase24/wp5-citation-meta` | M |
| 6 | Skim and abstract engines | `phase24/wp6-skim-engines` | M |
| 7 | Margin notes | `phase24/wp7-margin-notes` | L (the largest surface) |
| 8 | Figures panel and follow tick | `phase24/wp8-figures` | M |
| 9 | Citation ledger row and Cite this paper | `phase24/wp9-cite` | M–L |
| 10 | Skim pass | `phase24/wp10-skim` | M (keys and the mask are sharp-edged) |
| 11 | Paper overview | `phase24/wp11-overview` | S–M |
| 12 | Close-out and cross-check | `phase24-think` itself | M |

## The prompt

Paste this into each agent's first message, replacing `<n>`, `<title>` and `<branch>`. Then add that work order's paragraph from **Extra notes** below.

```text
You are implementing one work order of LexiPDF Phase 24 ("think on the page", v0.15.0): WP<n> · <title>.

Read these first, completely, before writing any code:
1. design/phase24/brief.md — the brief. §2 (rulings) overrides the plan. §3.2 (contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP<n> section of design/phase24/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/24-phase24-think-on-the-page.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. design/STYLE_GUIDE.md, the sections the brief lists.
5. design/phase24/copy/strings.md — every string you may use. Don't write new copy.
There is no visual kit this phase: the work orders specify every surface in words and measurements, built on components that already exist.

Work on branch <branch>, cut from phase24-think, in your own worktree. Touch only the files your work order lists as yours.
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase24/evidence/WP<n>/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; nothing is drawn over the page's text except skim's shade and the existing highlights; nothing moves or rescales when margin notes appear (only the reader's "Room for notes" switch may change the zoom); nothing is fetched from the internet; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags, the build passes within the budgets in brief §4.3, and design/phase24/evidence/WP<n>/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase24): …, test(phase24): …). Don't push, merge or open a pull request.
```

## Extra notes per work order

Add the matching paragraph after the prompt.

- **WP0.** You run in wave 1 beside WP1, which owns types, storage and the seams. Don't touch those. You ship no visible change. Record the build numbers **before** you change anything: they're the baseline every other work order measures against. Time the reference index on `longPaper.ts` too, because WP4's "no slower" budget is measured against your number. The copy-fidelity test must parse `copy/strings.md` itself, not a second hard-coded copy. `paperLayout.ts` is imported by five later work orders: check it against the real paper from `make-paper.mjs`, commit it early and on its own, and keep it deterministic.
- **WP1.** You run in wave 1 beside WP0, which owns i18n and the shared fixture. Your contracts are frozen once you merge, and eleven agents code against them next. Commit the types and `phase24Contracts.ts` first, as their own commit, and copy the final signatures into the **Contracts** section of your notes. Don't merge until they match brief §3.2 (or you have my written agreement). Raise the first-load guard in its own commit, with a comment naming the brief. Write the sync and backup tests before changing `syncMerge.ts` and `backup.ts`. The v0.14 compatibility case matters most: a v0.14 sanitizer must keep every other preference when it meets the new fields.
- **WP2.** You merge first in wave 2, and four agents wait for your stubs. You have the phase's tightest budget: 2,560 B of first-load JS and all 256 B of entry CSS. Measure after every few steps, not at the end. Every surface is a stub behind a dynamic `import()`: check `dist/index.html` after every build, because one static import pulls a chunk into the preloads. Every existing shortcut, menu and palette test must pass **unedited**. Take the zoom-menu, reading-aids and palette screenshots with the stubs in place.
- **WP3.** You write pure geometry and layout with tests, and touch no shell file until your last step. When I tell you WP2 has merged, run `git merge phase24-think` (merge, don't rebase) and do the `PdfViewer` step: only the `scale` memo's width and the per-row gutter. The render-count and page-geometry tests are never edited. Prove *Room for notes* redraws exactly once, and that turning notes on redraws nothing.
- **WP4.** This is the hardest engine. The reference index must stay within 105% of WP0's timing on `longPaper.ts`: measure before your first change and after your last. The ledger is a separate lazy engine. Never build it from the hover path, and keep every idle slice under 8 ms. Figure regions are computed lazily, only for pages someone actually looks at. When I tell you WP6 has merged, run `git merge phase24-think` and write `citingRect` on WP6's `spanRects` as your last step.
- **WP5.** You write no UI. Write `tests/fixtures/papers30.ts` by hand, with the template mix R30 lists and the cases your work order names, and no body text copied from real papers. Commit it early and keep it deterministic, because WP11 may import it. BibTeX is tested by round-trip through a small parser in the test file (R29), not a new dependency. Never make up a field: undetected means empty.
- **WP6.** You write no UI, and WP4 builds on your `spanRects`, so merge as soon as your tests pass. `spanRects` must be pure: no DOM, no `Range`, no layout reads. Test it on the shared fixture's two-column pages. The skim plan's order is the reading order of two columns, not top-to-bottom across the page.
- **WP7.** This is the largest surface. Replace only the stub body, and keep its props. Margin notes live beside the page and never on it, and nothing moves when they appear: prove it with the CLS snippet and a draw count. The editor wraps `NoteCommentField`. Don't write a second debounce or a second IME path. Measure heights in one batch of reads, then one batch of writes, per page. Every pointer action has a keyboard path: show it in a test.
- **WP8.** Replace only the stub bodies (the panel and `FollowTick`), and keep their props. Tiles crop through `peekRender`, at most four at a time, and never draw the page canvas. `FollowTick` renders the header's *Follow* toggle where WP2 mounts it, and its tick is positioned against the card. Checks run only at scroll idle, never on every scroll event.
- **WP9.** Replace only the stub bodies, and keep their props. The ledger row builds the ledger only when a citation card opens. Write `referenceLinks` and its 14-entry table test before the row. Reference links are plain `<a>` elements that fetch nothing before a click. The Scholar query holds only the reference's own text, and its tooltip shows it. *Cite this paper* stores nothing until the reader edits a field: assert it with a storage spy. From the Library, load the cached PDF exactly as the indexer does, and destroy it when the dialog closes.
- **WP10.** Replace only the stub body, and keep its props. Your Space listener must beat column paging, auto-scroll and hand-panning only while skimming: every existing shortcut, column-view and hand-pan test passes **unedited**. Skim never writes the lamp preference. The mask is a sibling layer, and the page canvas never redraws.
- **WP11.** Replace only the stub body, and keep its props. You use WP8's figures filter and WP9's dialog only through the seams. When I tell you the rest of wave 3 has merged, run `git merge phase24-think` and take your screenshots with them in place. The reading-time estimate appears only once the stored pace has `MIN_PACE_SAMPLES` samples (R42). Below that it's left out, without a placeholder.
- **WP12.** Run only once everything else has merged. Your cross-check walk is the last line of defence before review. List everything you find, even what you fixed, with the commit and the work order whose lane it entered. Ratchet the first-load guard down to the measured result. Write the resolution in Chinese, in the same shape as Phase 23's.

## When it's done

Start a new conversation and ask me to review Phase 24. I'll read:
- `design/phase24/evidence/`;
- the diff of `phase24-think` against the commit it started from;
- the running app.

I'll report every deviation from the brief, the rulings and the acceptance criteria.
