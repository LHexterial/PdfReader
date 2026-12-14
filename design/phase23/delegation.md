# Phase 23 · Handing out the work orders

This page is for the owner. It covers what to do before you start, the order to run the twelve work orders in, the branch each one uses, and a prompt for each agent's first message. Phase 22 used the same pattern.

## Before you start

1. **Close Phase 22.** Phase 23 starts from the reviewed Phase 22 close-out (WP11 merged into `phase22-learn` and reviewed, or `main` if you merge it there first). `git status` should show nothing modified except the untracked `.claude/` and `android-port/`.
2. **Create the integration branch** from that commit:

```bash
git switch -c phase23-library phase22-learn
```

3. **Run the baseline once** and keep the numbers. WP0 records them officially.

```bash
npx vitest run && npm run build
```

Phase 23 needs no outside data, downloads or new dependencies.

## Order

| Wave | Work orders | Rule |
| --- | --- | --- |
| 1 | WP0, WP1 | In parallel (disjoint files). Merge both into `phase23-library` before wave 2 |
| 2 | WP2, WP3, WP4, WP5 | In parallel, each cut from `phase23-library` **after** wave 1. Merge WP2 and WP3 first (any order), then WP4. Then tell WP5's agent to merge `phase23-library` into its branch, add its end-to-end test, and finish. Merge WP5 last |
| 3 | WP6, WP7, WP8, WP9 | In parallel, each cut from `phase23-library` **after** all of wave 2 has merged. **Merge WP6 first.** Then tell WP7's and WP8's agents to merge `phase23-library` into their branches and take their screenshots inside the real view |
| 4 | WP10 | After WP6 and WP9 have merged |
| 5 | WP11 | After everything else has merged. Runs on `phase23-library` itself |

Give each agent **its own worktree**, so two agents never share a working folder. For example:

```bash
git worktree add ../lexipdf-wp2 -b phase23/wp2-text-index phase23-library
```

**Merging.** Merge each finished branch into `phase23-library` with `git merge --no-ff`. By design, these merges touch the same files without conflict (brief §5.3):
- WP7, WP8 and WP2 replace the bodies of stubs WP1 created, and nobody else edits them.
- WP10 adds one handler to `WelcomeScreen.tsx` after WP6 is in.

If any merge conflicts, an agent went outside its lane: tell me rather than resolving it by hand.

**When an agent asks you something.** Answer it in the same conversation. If the answer changes the brief (a ruling, a contract, a string), have the agent note it in one line at the end of its `notes.md` under **Open questions**, so the review sees it. A contract change after WP1 has merged affects other agents: tell me, and I'll say who else needs to know.

## Branches

| WP | Title | Branch | Rough size |
| --- | --- | --- | --- |
| 0 | Kit assets and copy | `phase23/wp0-assets` | S |
| 1 | Contracts, storage and the search tokenizer | `phase23/wp1-contracts` | M (storage and merge are subtle; give it a careful agent) |
| 2 | Full-text index and Settings › Search index | `phase23/wp2-text-index` | L (the hardest engine: worker, scheduler, codec) |
| 3 | Catalogue and ranking | `phase23/wp3-catalogue` | M |
| 4 | Library engine | `phase23/wp4-library-engine` | M |
| 5 | Desk search engine | `phase23/wp5-desk-search-engine` | S–M |
| 6 | Library view, cards and the desk link | `phase23/wp6-library-view` | L (the largest surface) |
| 7 | Collections UI | `phase23/wp7-collections` | M |
| 8 | Ghost cards and keeping files | `phase23/wp8-ghost-cards` | S |
| 9 | Desk search in the palette | `phase23/wp9-palette-search` | L |
| 10 | Shortcuts | `phase23/wp10-shortcuts` | S |
| 11 | Close-out and cross-check | `phase23-library` itself | M |

## The prompt

Paste this into each agent's first message, replacing `<n>`, `<title>` and `<branch>`. Then add that work order's paragraph from **Extra notes** below.

```text
You are implementing one work order of LexiPDF Phase 23 ("a library that remembers", v0.14.0): WP<n> · <title>.

Read these first, completely, before writing any code:
1. design/phase23/brief.md — the brief. §2 (rulings) overrides the plan. §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP<n> section of design/phase23/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/23-phase23-library-and-desk-search.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. design/phase23/README.md and the kit files for your surface (components/*.next.css, motion/phase23.next.css, tokens/phase23.next.css). Open the review board (brief §9) and keep it beside the app.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase23/copy/strings.md — every string you may use. Don't write new copy.

Work on branch <branch>, cut from phase23-library, in your own worktree. Touch only the files your work order lists as yours.
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase23/evidence/WP<n>/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; the desk with three or fewer documents looks exactly as it did in v0.13; nothing is pinned, collected, kept, removed or re-attached without the reader's action; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row, the build passes within the budgets in brief §4.3, and design/phase23/evidence/WP<n>/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase23): …, test(phase23): …). Don't push, merge or open a pull request.
```

## Extra notes per work order

Add the matching paragraph after the prompt.

- **WP0.** You run in wave 1 beside WP1, which owns types and storage. Don't touch those. You ship no visible change. Record the entry JS and CSS bytes before you change anything: they're the baseline every other work order measures against. If entry CSS has less than 2,688 B of room under 132,960 B, stop and tell me before folding tokens. Keep the `/*#__PURE__*/` annotations on the icons: Phase 22 lost 1.4 kB without them. The copy-fidelity test must parse `copy/strings.md` itself, not a second hard-coded copy. After the export script, make sure no `.txt` file is left under `src/`.
- **WP1.** You run in wave 1 beside WP0, which owns icons, art, tokens and i18n. Your contracts are frozen once you merge, and eight agents code against them next. Copy the final signatures into the **Contracts** section of your notes, and don't merge until they match brief §3.2 (or you have my written agreement). Commit the types first, as their own commit. Write `phase23Db.test.ts` before changing `db.ts`. The `searchTokens` fixture is frozen for later phases, so choose its ten strings carefully: Latin, lemmas, NFKC, digits, Han, mixed, names.
- **WP2.** This is the hardest engine. Write the codec round-trip test first. Prove the pause with a fake clock **and** with a real long-task trace while scrolling. Destroy every background PDF.js document. Don't change `vite.config.ts`: the `new Worker(new URL(…), { type: 'module' })` form needs no config. Your Settings block is one contiguous block in the Reading category of `SettingsDialog.tsx`.
- **WP3.** You create `tests/fixtures/library200.ts`, which WP5 and WP6 import, so commit it early and keep it deterministic. Write the BM25 expectations by hand in the test, with the arithmetic in a comment. Don't tune the boosts: they're the plan's. If they produce an obviously wrong order on the fixture, tell me with the example.
- **WP4.** You write no UI. `pendingRemoval.ts` is the only file of yours in the entry chunk (≤ 512 B), so keep it tiny and import nothing heavy into it. Test that an unloaded page never commits a removal.
- **WP5.** Build against fakes of the two engine interfaces first. When I tell you WP2 and WP3 have merged, run `git merge phase23-library` on your branch (merge, don't rebase) and add the end-to-end test. A slower earlier query must never overwrite a later one: test it with controlled promises.
- **WP6.** This is the largest surface. The desk with ≤ 3 documents must match its v0.13 snapshot exactly, so take that snapshot before you change `WelcomeScreen.tsx`. Write the windowed list yourself (fixed row heights, no measuring). Don't add a dependency. Leave the ghost card's drop behaviour and the Collections UI to WP8 and WP7: mount their components with the frozen props and agree the *Open file…* hand-off with WP8 in your notes. Merge first in your wave.
- **WP7.** Replace only the stub bodies, and keep their props. Build on the existing `IndexTabs`. After WP6 merges, run `git merge phase23-library` on your branch and take your screenshots inside the real Library. Every drag has a keyboard path: show it in a test.
- **WP8.** You're small but sharp-edged: a wrong file must never overwrite anything. Use the real `DropZoneArt` without its sheet, not a copy. After WP6 merges, run `git merge phase23-library` on your branch and take your screenshots inside the real Library. For the eviction toast, shrink the budget with `saveDocument`'s `maxTotalBytes` in a temporary edit, and list it in your notes.
- **WP9.** *Commands* must stay exactly as in v0.13: take its snapshot first, and don't edit existing palette tests. Snippets are ranges, never HTML. The preview must never load a PDF: assert it with a spy. Until WP10 lands, open desk search through your palette command for evidence.
- **WP10.** Run only once WP6 and WP9 have merged. `shortcuts.ts` and `useReaderShortcuts.ts` are in the entry chunk: reach everything else through the seams (`openDeskSearch`, `openLibrary`). Every existing shortcut test must pass unedited.
- **WP11.** Run only once everything else has merged. Your cross-check walk is the last line of defence before review. List everything you find, even what you fixed, with the commit and the work order whose lane it entered. Write the resolution in Chinese, in the same shape as Phase 22's.

## When it's done

Start a new conversation and ask me to review Phase 23. I'll read `design/phase23/evidence/`, the diff of `phase23-library` against the commit it started from, and the running app, and report every deviation from the brief, the rulings and the acceptance criteria.
