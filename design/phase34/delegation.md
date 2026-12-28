# Phase 34 · Handing out the work orders

For the owner: what to confirm, what to prepare, the order, and what to paste into each agent's first message.

## 1. Decisions to confirm

These differ from [`plans/34-phase34-plates.md`](../../plans/34-phase34-plates.md). Everything else in the brief is plumbing.

| Ruling | Plan said | Brief says | Why |
| --- | --- | --- | --- |
| **R7** | Use `d3-scale` and `d3-shape` | No d3. Our own tested geometry | It already draws every fixture. It saves two dependencies and about 8 KB. If Phase 35 or 36 needs d3, it can still be added there |
| **R4** | A slider's position overwrites its value | It is stored beside it, as `at` | Otherwise *Reset values* has nothing to go back to once the plate is saved |
| **R25** | Not said | Moving a slider isn't an edit: no undo step, no *Edited by you* | Otherwise touching a slider would remove *Undo change* and make the next revision ask first |
| **R24** | *Undo change* for every revision | A plate whose source you edited waits for your OK, with both drawings shown | The rule your sheets already follow |
| **R22** | Button in every invalid state | Not in the notebook, where the source can be edited | A notebook page has no conversation to ask in |

The one most worth your attention is R7. The rest follow from rules you have already set.

## 2. Before you start

**1. Phase 33 and this folder must be on `main`.** Agents work in their own worktrees, which are cut from a commit, so anything uncommitted is invisible to them. If this folder changes later, commit that to `phase34-plates` before the next package starts.

**2. Create the integration branch** in its own worktree:

```bash
git worktree add ../lexipdf-phase34 -b phase34-plates main
```

**3. Nothing else.** No download, no dependency, no AI key. The tests use a mock service on this machine.

## 3. Order

One package at a time is the simplest, and matches how you work. Two pairs can run side by side.

| Step | Work orders | Starts when |
| --- | --- | --- |
| 1 | WP0 and WP1, side by side | Now |
| 2 | WP2 and WP5, side by side | Both of step 1 are merged |
| 3 | WP3 | WP2 is merged |
| 4 | WP4 | WP3 is merged |
| 5 | WP6 | WP4 and WP5 are merged |
| 6 | WP7 | WP6 is merged |
| 7 | WP8 | Everything is merged |

After step 3, plates can be seen in the chat. After step 4, they work everywhere. Those are the two good moments to look yourself.

## 4. Branches

| WP | Branch | Size | Give it to |
| --- | --- | --- | --- |
| 0 | `phase34/wp0-words-and-guards` | S | Any agent |
| 1 | `phase34/wp1-format-and-geometry` | M | Any agent. The reference and its tests lead the way |
| 2 | `phase34/wp2-frame-and-states` | M | A careful one: streaming and memoised rendering |
| 3 | `phase34/wp3-charts` | M | One that can look at screenshots |
| 4 | `phase34/wp4-sliders` | L | Your strongest: undo, drafts and saved data meet here |
| 5 | `phase34/wp5-reply-and-correction` | L | Your strongest: the reply loop |
| 6 | `phase34/wp6-revision` | M | A careful one that can look at screenshots |
| 7 | `phase34/wp7-show-keep-save` | M | Any agent |
| 8 | `phase34/wp8-review` | M | **Not** an agent that built one of the others |

A worktree for each, for example:

```bash
git worktree add ../lexipdf-p34-wp0 -b phase34/wp0-words-and-guards phase34-plates
```

**Merging.** Merge a finished branch into `phase34-plates` with `git merge --no-ff`, then run the full suite there. If a merge conflicts, an agent left its files (brief §3.2): ask which change is needed rather than taking both.

## 5. The prompt

Replace `<n>`, `<title>` and `<branch>`. Add that package's paragraph from §6.

```text
You are implementing one work order of LexiPDF Phase 34 (plates: charts, and curves with sliders, drawn from AI answers): WP<n> · <title>.

Read completely before you write code:
1. design/phase34/brief.md. Its rulings, contracts, budgets and rules are binding. Where it differs from the plan, it wins.
2. The WP<n> section of design/phase34/work-orders.md, and the files its "Reads" line names.
3. design/phase34/evidence/*/notes.md of the packages before yours.
4. design/phase34/README.md, for the board and the tools. The board is the design: match it.
5. design/STYLE_GUIDE.md §10.19, §10.20 and §12, and design/phase34/style-guide-addition.md.

Work on branch <branch>, cut from phase34-plates, in your own worktree. Run npm ci there first. Change only the files your work order lists.

The reference modules in design/phase34/reference/ are tested. Port them; don't rewrite them. All text for the reader is in design/phase34/copy/strings.md; write none of your own.

Stop and ask me if the brief contradicts the code, if a budget can't be met, or if you need a file that isn't yours. Don't choose for yourself, and don't raise a limit.

Never: call a real AI service, add a dependency, touch android-port/, use eval or innerHTML with plate text, add sound or speech, store anything new in IndexedDB, change the version, merge, or push.

You are done when every point under "Accept" holds and you have seen it, the four commands in brief §8 pass, and design/phase34/evidence/WP<n>/notes.md is written with its numbers and screenshots. Report anything that failed or that you couldn't check. Commit on your branch with conventional messages (feat(phase34): …, test(phase34): …).
```

## 6. Extra notes for each package

- **WP0.** Measure before you change anything: every later package compares with your numbers. `plate-check.cjs` is what the others prove their work with, so make its output short and clear.
- **WP1.** Commit the types first. When a test and the reference disagree, the reference is probably right: it has been through 10,000 broken plates. Keep the wording of the reasons, because the AI reads them.
- **WP2.** The hard part is what doesn't happen: a finished plate must not render again while the rest of the answer arrives, though the chat creates new context objects on every frame. Write that test first.
- **WP3.** Put your screenshots beside the board's. The pointer moves faster than React should draw, so write the reading directly. Try vertical scrolling by touch that starts on a drawing.
- **WP4.** Write these tests first: move a slider, then *Undo change*; move a slider, then *Try again*; move a slider while a reply is written. `tune` must carry `revised` and `last.stamp` forward (brief §3.4). Draw from the ref, never from the prop, while the reader drags.
- **WP5.** The answer is complete before the correction starts, and nothing that happens in it may take the answer away. Test Stop, a network error, a timeout and a wrong number of fences. Check the correction request for anything that belongs to the paper: there must be nothing.
- **WP6.** Start with the test of 30 blocks and 29 untouched DOM nodes. The proof shows drawings, never JSON.
- **WP7.** You share `SelectionPopover` with the first load. Check the byte count after your first change, not at the end. *Show me* never grants a permission and never overwrites words in the composer.
- **WP8.** You didn't build this. Trust no notes: repeat the measurements. Fix what is small, and send back what isn't.

## 7. When an agent asks something

Answer in the same conversation, and have it add the answer to its notes under *Open points*. If the answer changes a ruling, a contract or a string, change that file on `phase34-plates` first, because later agents read it.

## 8. When it's done

Ask me to review Phase 34 before you merge it to `main`. I'll read the evidence, the diff and the running app, and list every difference from the brief. Two things stay with you: the version number, and the test with a real AI model on real papers.
