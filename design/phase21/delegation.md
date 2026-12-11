# Phase 21 · Handing out the work orders

This page is for the owner. It lists the order to run the work orders in, the branch each one uses, and a prompt to paste into each agent's first message.

## Before you start

1. Commit your own in-flight changes (see [README §4.8](README.md#48-files-you-must-not-touch)). `git status` should show nothing under `src/`, `tests/`, `vite.config.ts`, `package.json` or `README.md`.
2. Create the integration branch from that commit:

```bash
git switch -c phase21-kit
```

3. Run the baseline once and keep the numbers. WP0 records them too.

```bash
npx vitest run && npm run build
```

## Order

| Wave | Work orders | Rule |
| --- | --- | --- |
| 1 | WP0 | Alone. Merge it into `phase21-kit` before anything else starts |
| 2 | WP1–WP10 | In parallel, each on its own branch cut from `phase21-kit` **after** WP0. Give each agent its own worktree or checkout, so two agents never share a working folder |
| 3 | WP11 | After all of wave 2 has merged into `phase21-kit` |

Merge wave 2 in any order. If two merges conflict, the conflict is in a file the brief says only one of them owns: tell me, because one agent went outside its lane.

## Branches

| WP | Branch |
| --- | --- |
| 0 | `phase21/wp0-foundation` |
| 1 | `phase21/wp1-empty-desk` |
| 2 | `phase21/wp2-first-steps` |
| 3 | `phase21/wp3-aid-preview` |
| 4 | `phase21/wp4-endings` |
| 5 | `phase21/wp5-keepsakes` |
| 6 | `phase21/wp6-rest-review` |
| 7 | `phase21/wp7-backup-plates` |
| 8 | `phase21/wp8-waiting` |
| 9 | `phase21/wp9-panel-details` |
| 10 | `phase21/wp10-about` |
| 11 | `phase21-kit` itself |

## The prompt

Paste this into each agent's first message, replacing `<n>`, `<title>` and `<branch>`. Then add that work order's line from **Extra notes** below.

```text
You are implementing one work order of LexiPDF Phase 21: WP<n> · <title>.

Read these first, completely, before writing any code:
1. design/phase21/README.md (the brief; §4 rules, §7 evidence, §9 working agreement and §10 evidence toolkit are binding)
2. The WP<n> section of design/phase21/work-orders.md
3. design/STYLE_GUIDE.md, the sections the brief points you to
4. design/phase18/README.md, for where the art comes from

Work on branch <branch>, cut from phase21-kit. Touch only the files your work order lists.
Where the brief is ambiguous, contradicts the code or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief in the Deviations table of design/phase21/evidence/WP<n>/notes.md.

You are done when every acceptance criterion holds, your tests and the full suite pass (three runs),
the build passes within budget, and design/phase21/evidence/WP<n>/ contains notes.md and every screenshot your work order names.
Commit your work on your branch. Don't push, merge or open a pull request.
```

## Extra notes per work order

Add the matching line after the prompt.

- **WP0.** You run alone and first. Everything you export must exist even though nothing uses it yet. Record the baseline entry JS and CSS bytes in your notes, because every other work order measures against them.
- **WP1.** You need a window at least 1024 × 820 to see the wide scene. Use the clean-slate snippet in brief §10 to reach the first-visit state.
- **WP2.** The step-transition guard test in `firstSteps.test.tsx` must stay green. Measure CLS over a full forward and backward run of the four steps.
- **WP3.** This is the phase's main interaction. Check each caption against the real behaviour of its feature before you ship it, and report corrections. Entry JS may grow by at most 1.5 kB.
- **WP4.** `PdfViewer.tsx` is hot code. Only add a prop. The page-geometry and render-count guard tests must pass without edits. Make test PDFs with the snippet in brief §10.
- **WP5.** You are allowed one edit to the export script (the `MOTIFS` line). Rerun it only on top of merged WP0. The palette guard test reads `tokens.css`, and `tokens.css` wins over the brief's table.
- **WP6.** The eye-rest hairline has no CSS animation. It is stepped by the existing 250ms interval and stays visible under reduced motion.
- **WP7.** Removing `.sync-loop` fixes the layout jump (D3). Measure CLS across a whole sync.
- **WP8.** `PdfPage.tsx` is hot code. The torn-page art must load lazily, only on the error path. The render-count tests must pass without edits.
- **WP9.** Six independent rows, one commit each. The margin bracket moves quote text exactly 3px and no more. If you find a second motif in any view, stop and report it.
- **WP10.** Read every license from `node_modules`, never from memory. Add only `resolveJsonModule` to `tsconfig.json`, and don't touch `vite.config.ts`.
- **WP11.** Run only once WP1–WP10 have all merged. Your cross-check walk in step 2 is the last line of defence before review. List everything you find, even what you fixed.

## When it's done

Start a new conversation and ask me to review Phase 21. I'll read `design/phase21/evidence/`, the diff of `phase21-kit` against the commit you started from, and the running app, and report every deviation from the brief.
