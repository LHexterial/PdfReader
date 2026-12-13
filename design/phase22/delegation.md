# Phase 22 · Handing out the work orders

This page is for the owner. It lists what to do before you start, the order to run the twelve work orders in, the branch each one uses, the one input only you can provide, and a prompt for each agent's first message. Phase 21 used the same pattern.

## Before you start

1. **Close Phase 21.** Phase 22 starts from the reviewed Phase 21 tip (`phase21-kit` at `3219377`, or `main` if you merge it there first). `git status` should show nothing modified except the untracked `.claude/` and `android-port/`.
2. **Create the integration branch** from that commit:

```bash
git switch -c phase22-learn phase21-kit
```

3. **Run the baseline once** and keep the numbers. WP0 records them officially.

```bash
npx vitest run && npm run build
```

4. **Get the ECDICT data for WP4.** WP4's agent must not download it. Get the ECDICT dictionary CSV from the project (<https://github.com/skywind3000/ECDICT>, MIT licence). The repository's `ecdict.csv` is enough; the larger `stardict` CSV works too. Check that its header has the columns `word`, `translation`, `tag`, `frq` and `exchange`. Put it **outside the repository**, for example `~/data/ecdict/ecdict.csv`, and give WP4 that path. Only the generated JSON is committed.

## Order

| Wave | Work orders | Rule |
| --- | --- | --- |
| 1 | WP0, WP1 | In parallel (disjoint files). Merge both into `phase22-learn` before wave 2 |
| 2 | WP2, WP3, WP4, WP5 | In parallel, each cut from `phase22-learn` **after** wave 1. **Merge WP2 first**, then the others in any order. Then tell WP3's agent to merge `phase22-learn` into its branch and finish its browser evidence |
| 3 | WP6, WP7, WP8, WP9 | In parallel, each cut from `phase22-learn` **after** all of wave 2 has merged |
| 4 | WP10 | After WP6, WP8 and WP9 have merged |
| 5 | WP11 | After everything else has merged. Runs on `phase22-learn` itself |

Give each agent **its own worktree or checkout**, so two agents never share a working folder. For example:

```bash
git worktree add ../lexipdf-wp2 -b phase22/wp2-word-marks phase22-learn
```

**Merging.** Merge each finished branch into `phase22-learn` with `git merge --no-ff`. Two pairs of orders share a file by design, in separate blocks (brief §5.3):
- WP3 and WP5 both touch `src/store/useTranslationStore.tsx`.
- WP8 and WP9 both touch `src/components/translation/TranslationCard.tsx`.

If any **other** merge conflicts, one agent went outside its lane: tell me rather than resolving it by hand.

**When an agent asks you something.** Answer it in the same conversation. If the answer changes the brief (a ruling, a contract, a string), note it in one line at the end of that agent's `notes.md` under **Open questions**, so the review sees it. Contract changes after WP1 has merged affect other agents: tell me, and I'll say who else needs to know.

## Branches

| WP | Title | Branch | Rough size |
| --- | --- | --- | --- |
| 0 | Kit assets and copy | `phase22/wp0-assets` | S |
| 1 | Contracts and storage | `phase22/wp1-contracts` | M |
| 2 | Page text model and word marks | `phase22/wp2-word-marks` | L (the hardest; give it your strongest agent) |
| 3 | Living contexts | `phase22/wp3-contexts` | S–M |
| 4 | Tiers, known words and reading level | `phase22/wp4-known-words` | M |
| 5 | Glossary engine and translation prompts | `phase22/wp5-glossary-engine` | M |
| 6 | Review deck: cloze and preview | `phase22/wp6-review` | M |
| 7 | Vocabulary list: contexts and thumb index | `phase22/wp7-vocab-list` | M |
| 8 | Vocabulary settings, suggestions and reading level | `phase22/wp8-suggestions` | L |
| 9 | Glossary panel and term peek | `phase22/wp9-glossary` | L |
| 10 | Entry points | `phase22/wp10-entry-points` | S |
| 11 | Close-out and cross-check | `phase22-learn` itself | M |

## The prompt

Paste this into each agent's first message, replacing `<n>`, `<title>` and `<branch>`. Then add that work order's paragraph from **Extra notes** below.

```text
You are implementing one work order of LexiPDF Phase 22 ("learn what you read", v0.13.0): WP<n> · <title>.

Read these first, completely, before writing any code:
1. design/phase22/brief.md — the brief. §2 (rulings) overrides the plan. §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP<n> section of design/phase22/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/22-phase22-learn-what-you-read.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. design/phase22/README.md §2–§5 and the kit files for your surface (components/*.next.css, motion/phase22.next.css, tokens/phase22.next.css).
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase22/copy/strings.md — every string you may use. Don't write new copy.

Work on branch <branch>, cut from phase22-learn, in your own worktree. Touch only the files your work order lists as yours.
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase22/evidence/WP<n>/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; nothing new drawn on a PDF page unless inline glosses (G) are on; the reader decides, so nothing is saved, graded, marked known or added to the glossary on their behalf.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row, the build passes within the budgets in brief §4.3, and design/phase22/evidence/WP<n>/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase22): …, test(phase22): …). Don't push, merge or open a pull request.
```

## Extra notes per work order

Add the matching paragraph after the prompt.

- **WP0.** You run in wave 1 beside WP1, which owns types and storage. Don't touch those. You ship no visible change. Record the entry JS and CSS bytes before you change anything: they're the baseline every other work order measures against. The copy-fidelity test must parse `copy/strings.md` itself. Don't hard-code the strings a second time in the test. After running the export script, make sure no `.txt` file is left under `src/`.
- **WP1.** You run in wave 1 beside WP0, which owns icons, art, tokens and i18n. Your contracts are frozen once you merge, and four agents start coding against them the next day. Copy the final signatures into the **Contracts** section of your notes, and don't merge until they match brief §3.2 (or you have my written agreement to a change). Commit the types first, as their own commit.
- **WP2.** This is the hardest work order. Your **first commit must be the saved-spot snapshot test**, before any refactor. The reviewer checks the order. `PdfPage.tsx` is hot code: change only `GlossLayer`'s props. The render-count and page-geometry tests must pass without edits. Use the 12-page and 300-page generated PDFs from brief §9 and one real arXiv paper. Write the sentence corpus yourself: no text pasted from real papers.
- **WP3.** You can build and unit-test everything against the `wordMarkSources` bus without WP2. Once I tell you WP2 has merged, run `git merge phase22-learn` on your branch (merge, don't rebase) and take the end-to-end screenshot. You share `useTranslationStore.tsx` with WP5: add only your one call in `select()`.
- **WP4.** The ECDICT CSV is at `<path you give>`. **Don't download anything** and never commit the CSV. If a size budget can't be met, stop and ask me before dropping any data. Verify 20 lemmas by hand against the CSV, and list them in your notes.
- **WP5.** Write the terms corpus yourself: no text pasted from real papers. You share `useTranslationStore.tsx` with WP3: change only the request object passed to `router.translate`. Keep the `paragraph-v1` cache key (brief R10). If you think the plan's `paragraph-v2` is needed after all, ask me first.
- **WP6.** The cloze gap must not be measured in JavaScript (brief R5). Preview mode must make no network request: assert it with a fetch spy. Don't add pronunciation to cloze or preview faces.
- **WP7.** Reserve the thumb bar's padding in A–Z sort whether or not the bar shows, so it never shifts the list. Measure CLS while resizing the inspector across 280px.
- **WP8.** This is the largest surface order. Tier data must load **only** after suggestions are turned on: show it in the network panel. Your edit to `TranslationCard.tsx` is limited to the `TranslationActions` function, because WP9 adds one line elsewhere in that file. For the tick screenshot, freeze the animation with Slow ×4 or DevTools › Animations, and say which.
- **WP9.** Your edit to `TranslationCard.tsx` is one element in the result body, because WP8 owns `TranslationActions`. The Outline tab without terms must look exactly as it did in v0.12: prove it with a crop comparison. Keep `openGlossary` in `src/store/glossaryView.ts`, not in the lazy panel.
- **WP10.** Run only once WP6, WP8 and WP9 have merged. `shellActions.tsx` is in the entry chunk, so reach anything lazy through dynamic `import()`.
- **WP11.** Run only once everything else has merged. Your cross-check walk in step 2 is the last line of defence before review. List everything you find, even what you fixed, with the commit and the work order whose lane it entered. Write the resolution in Chinese, in the same shape as Phase 21's.

## When it's done

Start a new conversation and ask me to review Phase 22. I'll read `design/phase22/evidence/`, the diff of `phase22-learn` against the commit you started from, and the running app, and report every deviation from the brief, the rulings and the acceptance criteria.
