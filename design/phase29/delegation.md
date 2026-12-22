# Phase 29 · Handing out the work orders

This page is for the owner. It covers:
- the decisions to confirm, and what to prepare before you start;
- the order to run the eleven work orders in;
- the branch each one uses;
- a prompt for each agent's first message, plus extra notes per work order.

Phases 22–28 used the same pattern. The package is:
- [`brief.md`](brief.md): rulings, rules, budgets, evidence;
- [`work-orders.md`](work-orders.md): WP0–WP10;
- [`copy/strings.md`](copy/strings.md): every string;
- the visual kit: [`README.md`](README.md), [`ASSETS.md`](ASSETS.md), [`motion/spec.md`](motion/spec.md) and the
  board.

## Before you start

### 1. Phase 28 comes first

Start Phase 29 only after Phase 28 has merged to `main` and I've reviewed it (brief R27). Phase 29 builds on its
command registry, its tab session, its tooltip host and its guard tests. If Phase 28's review changed any of those,
tell me before you start: I'll check the brief against them.

### 2. Decisions (confirmed by the owner on 2026-12-20)

**From the roadmap** ([`plans/28-29-reading-first-roadmap.md`](../../plans/28-29-reading-first-roadmap.md) §6).
Both confirmed as recommended:

| Roadmap | Decision | Affects |
| --- | --- | --- |
| R4 | Desk layouts sync through Backup & sync | WP1, WP6 |
| R5 | Connections between papers are derived on the device, never synced | WP1–WP5 |

**From the code survey** (brief §2, marked ◆). These change what the reader sees or keeps. All confirmed as written.
Everything else in brief §2 is plumbing.

| Ruling | Plan said | Brief says | Why |
| --- | --- | --- | --- |
| **R1** | Shelf is a third value of the Library's `view` setting | A separate `shelf` switch beside `view`. The view switch still shows List · Grid · Shelf | An older build that met `view: 'shelf'` would throw away the whole Library preference, sort included. With the switch, an older device just shows List or Grid |
| **R12** | Layouts stored in a settings record | The same, plus a per-layout merge with deletion marks: full for 90 days, then compacted to an id and date until 400 days. Absence never deletes, and the 24-layout limit applies only when saving | Two devices that each save a layout would otherwise overwrite each other's list. A device offline for up to 400 days can't bring a deleted layout back, and no live layout is ever lost by syncing (brief R12a–R12e) |
| **R13** | **Ctrl/⌘ + Alt + S** as written | The same key, matched so it works: by the physical key with ⌘ on macOS, and by the typed `s` with Ctrl elsewhere | The plan's version never fires (the shortcut code returns early on Ctrl + Alt). Matching `s` with Ctrl keeps AltGr + S typing `ś` on Polish keyboards |

If you change one later, ask me first, so the brief, the work orders and the strings stay in step. After WP1
merges, a change may also affect agents already at work.

### 3. The integration branch

Create `phase29-desk` from `main` **after** Phase 28 has merged. `phase28-craft`'s first commit (2026-12-20) already
holds this whole package, approvals included, so it reaches `main` with Phase 28. If I change it after that, commit
those changes to `phase29-desk` first, so every worktree has them.

Create it in its own worktree, as for Phase 28, so your main checkout stays on `main`:

```bash
git worktree add ../lexipdf-phase29-desk -b phase29-desk main
```

Merges and WP10 happen in `../lexipdf-phase29-desk`.

Only if `design/phase29/` changed after Phase 28 merged (run it in `../lexipdf-phase29-desk`):

```bash
git add design/phase29 && git commit -m "docs(phase29): delegation package for Phase 29"
```

After that, `git status` should show nothing modified except the untracked `.claude/`, `android-port/` and anything
of yours that you've decided to leave out. Owner work in flight (such as `scripts/reading-bench.cjs`) should be
committed or stashed first, so no agent finds it as an unexplained change.

### 4. Run the baseline once

Keep the numbers. WP0 records them officially.

```bash
npx tsc --noEmit && npx vitest run && npm run build
```

I can't measure this yet: it depends on Phase 28's final ratchet. For reference, at `eeebc03` (before Phase 28,
the same as at `cb0c72d`) the first-load JS was 756,626 B and entry CSS 131,371 B. Phase 28 allows itself +2,048 B of first-load JS and
WP13 ratchets the guard down to what it used.

Phase 29 needs no outside data, downloads or new dependencies. The fixture library comes from
`design/phase29/tools/make-library.mjs` (written by WP0), using the repository's own `pdf-lib`. Never commit the
PDFs it writes.

## Order

| Wave | Work orders | Rule |
| --- | --- | --- |
| 1 | WP0, WP1 | In parallel (disjoint files). Merge both into `phase29-desk` before wave 2 |
| 2 | WP2, WP6, WP7, WP8 | All four start in parallel, each cut from `phase29-desk` **after** wave 1. Their files are disjoint (brief §5.3); merge them in any order. **Checkpoint A** follows: run the full suite, and ask me for a mid-phase review if you'd like one |
| 3 | WP3, WP9 | Both start after checkpoint A. WP3 needs WP2's records; WP9 needs WP7's spines. Merge in any order |
| 4 | WP4, WP5 | Both start after WP3 has merged: they need `useConnections`. Merge in any order |
| 5 | WP10 | After everything else has merged. Runs on `phase29-desk` itself, in `../lexipdf-phase29-desk` |

Give each agent **its own worktree**, so two agents never share a working folder. For example:

```bash
git worktree add ../lexipdf-p29-wp7 -b phase29/wp7-shelf phase29-desk
```

**Merging.** Merge each finished branch into `phase29-desk` with `git merge --no-ff`. By design these merges don't
conflict (brief §5.3):
- WP1 creates every stub, slot, key and mount. Later orders replace stub bodies and own their files.
- `useReaderStore.tsx`: WP1 adds the actions, then WP6 changes only the session code.
- `Spine.tsx`: WP7 writes it, then WP9 adds two attributes.
- WP10 alone changes `whatsNew.*`, the style guide, the shortcuts sheet and `package.json`.

Any other conflict means an agent went outside its lane. Tell me rather than resolving it by hand.

**When an agent asks you something.** Answer it in the same conversation. If the answer changes the brief (a
ruling, a contract, a string), have the agent note it in one line under **Open questions** in its `notes.md`, so
the review sees it. A contract change after WP1 merges affects other agents. Tell me, and I'll say who else needs
to know.

## Branches

| WP | Title | Branch | Rough size |
| --- | --- | --- | --- |
| 0 | Copy, icons, guards, fixture library and baseline | `phase29/wp0-copy-and-guards` | M (the fixture library and its expected-connections table take care) |
| 1 | Contracts, storage, sync and shell seams | `phase29/wp1-contracts` | L (IndexedDB upgrade, sync, keys and many slots; give it a careful agent) |
| 2 | Identity and reference extraction | `phase29/wp2-extraction` | M (bibliography parsing across styles and languages) |
| 3 | Matching and the connections client | `phase29/wp3-matching` | M (precision matters more than coverage) |
| 4 | Peek row, bibliography marks, Open beside | `phase29/wp4-on-your-desk` | M |
| 5 | Details line, Connections float, Library count and filter | `phase29/wp5-connections` | M |
| 6 | Desk layouts and reload restore | `phase29/wp6-layouts` | L (window trees, positions, render counts) |
| 7 | The shelf | `phase29/wp7-shelf` | L (500 books at 60 fps, vertical type, a full keyboard grid) |
| 8 | Reading calendar | `phase29/wp8-calendar` | M |
| 9 | Transitions | `phase29/wp9-transitions` | S (small, but only Chromium shows it: check frames) |
| 10 | Release and cross-check | `phase29-desk` itself | M |

## The prompt

Paste this into each agent's first message, replacing `<n>`, `<title>` and `<branch>`. Then add that work order's
paragraph from **Extra notes** below.

```text
You are implementing one work order of LexiPDF Phase 29 ("research desk", v0.17.0): WP<n> · <title>.

Read these first, completely, before writing any code:
1. design/phase29/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding. Where it refers to Phase 28's brief, read that section of design/phase28/brief.md too.
2. The WP<n> section of design/phase29/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/29-phase29-research-desk.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase29/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase29/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase29/copy/strings.md — every string you may use. Don't write new copy.

Work on branch <branch>, cut from phase29-desk, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase29/evidence/WP<n>/notes.md, using the skeleton in Phase 28's brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; no network requests for references; connections are never synced; no streaks, consecutive-day counts, "missed" marks or year views; no collection colours and no new hues (the shelf's paper stocks are generated, and its flags are the reader's own highlight colours); nothing moves when a row, line, chip, mark or float appears (CLS 0); no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase29/evidence/WP<n>/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase29): …, test(phase29): …). Don't push, merge or open a pull request.
```

## Extra notes per work order

Add the matching paragraph after the prompt.

- **WP0.** You run in wave 1 beside WP1, which owns types, storage, keys and slots. Don't touch those. You ship no
  visible change. Record the build numbers **before** you change anything: they're the baseline every other work
  order measures against. The copy test must parse `copy/strings.md` itself. The fixture library is the
  acceptance test for WP2–WP5: build its expected-connections table by hand from the papers you generate, check
  it twice, commit it early and on its own, and keep it deterministic. Include every awkward case brief §9 lists,
  above all the ambiguous pair and the duplicate.
- **WP1.** You run in wave 1 beside WP0, which owns i18n, icons and the fixture. Your contracts are frozen once you
  merge, and nine agents code against them next. Commit `phase29Contracts.ts` first, as its own commit, and copy
  the final signatures into the **Contracts** section of your notes. Raise the first-load guard in its own commit.
  Write the storage tests before changing `db.ts`: the v5 → v6 upgrade must be tested from a populated v5
  database, with every store's data checked afterwards. Write the sync tests before changing `syncMerge.ts`: the
  mixed-version layouts round trip (R12) and the `shelf` preference under a v0.16 sanitizer (R1) matter most.
  Every existing shortcut, palette and menu test must pass **unedited**. Stubs render nothing and throw nothing:
  a reader of your branch sees only the new buttons, menu rows and palette rows.
- **WP2.** You extend the background indexer, which the owner has tuned carefully for scrolling performance. Your
  stage obeys its gating exactly (R5), and a performance trace in your evidence shows no long task while
  scrolling during indexing. Test-first: `normalize.ts` and `references.ts` are pure, so write their tests against
  the fixture before the stage. Re-read only the bibliography pages. Try two real papers of your own beyond the
  fixture, and say which in your notes.
- **WP3.** Precision over coverage (brief §4.1 rule 1): when in doubt, don't link. Your test is the fixture's
  expected table, exactly, with no extra links. The matching runs in the worker; keep `linksClient` small and
  lazy, and check in the build output that it isn't in the first-load set.
- **WP4.** You start after WP3 has merged. The desk row lives inside Phase 24's peek card: change `PeekCard.tsx`
  only for the two keys. The gutter marks share space with margin notes, placeholders and search ticks: lay them
  out with `layoutMarginNotes` and show it in a screenshot with notes beside them. *Open beside* with four panes
  open must name the pane it replaces before you click.
- **WP5.** You start after WP3 has merged. The thread drawing follows `anim-thread.svg`: at most six papers per
  side, solid for exact matches, dashed for title matches, and the current paper's clay top edge as its one
  accent. The two lists carry everything the drawing shows, so the drawing stays `aria-hidden`. The filter must
  work in List, Grid and Shelf (WP7 merged in wave 2).
- **WP6.** Never render a page a normal open wouldn't. Count `PdfPage` renders when opening a layout and after a
  reload, and put the numbers in your notes. The active pane hydrates first (R17). Positions are viewport anchors
  (R16): show a three-pane reload landing within 8 px of the reading line. You change only the session code in
  `useReaderStore.tsx`; the actions there are WP1's.
- **WP7.** Read plan W5 twice and `spine-anatomy.svg` once more before styling: every part of the spine maps to a
  drawing the app already has. No colour literal in `shelf.css` outside the generated stock block (the guard
  checks). Measure 500 books with `seedLibrary(500)` and a performance trace. Chinese titles stand upright and
  Latin titles run sideways: show both. Copy all three spine motion rules into `shelf.css`, including the pull and
  the landing that WP9 will trigger.
- **WP8.** Facts, not scores (brief §4.1 rule 4): if anything you build could be read as a streak, stop and ask.
  The week start must be right for English and Chinese (R19), and the grid must never move when a day is selected
  (prove it with the CLS snippet). Today's ring is the calendar's one clay.
- **WP9.** You start after WP7 has merged. Names are set at commit time on exactly one source and one target and
  cleared when the transition ends (R22): two elements with one name abort the whole transition. Test that
  `deskCommit` clears them on every path, including aborts. Check frames in Chromium at Slow ×4, and count
  `PdfPage` renders: zero extra. With *Small touches* off, the morph stays and the pull and landing go.
- **WP10.** Run only once everything else has merged. Your cross-check walk is the last line of defence before
  review. List everything you find, even what you fixed, with the commit and the work order whose lane it
  entered. Ratchet the first-load guard down to the measured result. Run `tools/export-art.mjs --check` and
  `tools/contrast.py`. The style guide becomes v2.0 (brief R26). Write the resolution in Chinese, in the same
  shape as Phase 28's.

## When it's done

Start a new conversation and ask me to review Phase 29. I'll read:
- `design/phase29/evidence/`;
- the diff of `phase29-desk` against the commit it started from;
- the running app, with the fixture library and a real v5 profile.

I'll report every deviation from the brief, the rulings and the acceptance criteria.
