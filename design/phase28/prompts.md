# Phase 28 · Agent prompts, ready to paste

Generated from [`delegation.md`](delegation.md) by `tools/build-prompts.py`: the general prompt with each work
order's number, title and branch filled in, followed by its extra notes. If you edit `delegation.md`, run
`python3 design/phase28/tools/build-prompts.py` again rather than editing this page by hand.

**Before each prompt:** create the agent's worktree with the command above its block. WP13 has no worktree: it
runs on `phase28-craft` itself, in `../lexipdf-phase28-craft`, after everything else has merged. The order and the merge rules are in
[`delegation.md`](delegation.md) (*Order*). Paste the whole `text` block as the agent's first message.

## WP0 · Copy, icons, guards, test paper and baseline (wave 1, size M)

```bash
git worktree add ../lexipdf-p28-wp0-copy-and-guards -b phase28/wp0-copy-and-guards phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP0 · Copy, icons, guards, test paper and baseline.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP0 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp0-copy-and-guards, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP0/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP0/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP0: You run in wave 1 beside WP1, which owns types, storage, keys and seams. Don't touch those. You ship no visible change. Record the build numbers **before** you change anything: they're the baseline every other work order measures against. The copy test must parse `copy/strings.md` itself, not a second hard-coded copy. The `title` ratchet must use the TypeScript compiler API, because JSX attributes span lines. `paper28.ts` is imported by four later work orders, and its 60 hand-labelled sentences are WP3's acceptance test: label them from the generated paper's text, check them twice, commit the fixture early and on its own, and keep it deterministic.
```

## WP1 · Contracts, storage, commands and shell seams (wave 1, size L)

```bash
git worktree add ../lexipdf-p28-wp1-contracts -b phase28/wp1-contracts phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP1 · Contracts, storage, commands and shell seams.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP1 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp1-contracts, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP1/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP1/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP1: You run in wave 1 beside WP0, which owns i18n, icons and the shared fixture. Your contracts are frozen once you merge, and twelve agents code against them next. Commit `phase28Contracts.ts` first, as its own commit, and copy the final signatures into the **Contracts** section of your notes. Raise the first-load guard in its own commit. Write the sync and backup tests before changing `syncMerge.ts` and `backup.ts`. The mixed-version colour-meanings round trip (R17) matters most. Every existing shortcut, palette and menu test must pass **unedited**. Stubs render nothing and throw nothing: a reader of your branch sees only new palette rows.
```

## WP2 · Tooltip host and the `title` migration (wave 2, size M)

```bash
git worktree add ../lexipdf-p28-wp2-tooltips -b phase28/wp2-tooltips phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP2 · Tooltip host and the `title` migration.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP2 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp2-tooltips, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP2/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP2/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP2: Merge first in wave 2, because three agents reconcile your attribute edits in their files. You have the phase's whole first-load budget (2,048 B) and must stay within it: the host is plain TypeScript with no React, and everything visible is in the lazy view. Measure after every few steps, not at the end. Check `dist/index.html` after every build. Change only the `title` attribute in files other work orders own. Bring the ratchet to zero. Write a short note on what you learned about tooltip placement, for WP13's style guide §10.12.
```

## WP3 · Sentence and paragraph selection (wave 2, size M)

```bash
git worktree add ../lexipdf-p28-wp3-selection-units -b phase28/wp3-selection-units phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP3 · Sentence and paragraph selection.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP3 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp3-selection-units, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP3/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP3/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP3: Test-first: write `phase28SelectionUnits` against the fixture before touching `textSelectionManager.ts`. `selectionUnits.ts` is pure: no DOM except in `rangeForUnit`. Never call `preventDefault` unless the mapping succeeded (R7). Check accept 1 in Chromium **and** Firefox on a real paper: selection APIs differ, and that's where this breaks.
```

## WP4 · Smart page input (wave 2, size M)

```bash
git worktree add ../lexipdf-p28-wp4-page-finder -b phase28/wp4-page-finder phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP4 · Smart page input.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP4 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp4-page-finder, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP4/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP4/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP4: `pageQuery.ts` is pure, with a table test covering every row of plan W8 in both languages. Write it first. The finder is a real ARIA combobox: check it with the keyboard alone, and with the accessibility tree. `TopBar.tsx` is shared with WP2's attribute edits: change only `PageNumber`, and merge `phase28-craft` before your last commit.
```

## WP5 · Placeholders (wave 2, size M)

```bash
git worktree add ../lexipdf-p28-wp5-placeholders -b phase28/wp5-placeholders phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP5 · Placeholders.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP5 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp5-placeholders, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP5/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP5/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP5: The store and the keys are WP1's. You draw the slips and fill the command module. The slip is a paper object on the desk, never on the page: check it beside margin notes, in a two-page spread (R23) and in a right-to-left document if you have one. The replace-oldest toast and its Undo need a test.
```

## WP6 · Margin map: scrub, ticks and notches (wave 2, size M)

```bash
git worktree add ../lexipdf-p28-wp6-margin-map -b phase28/wp6-margin-map phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP6 · Margin map: scrub, ticks and notches.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP6 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp6-margin-map, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP6/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP6/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP6: Since this brief was surveyed, `main` gained page-preloading work in `PdfViewer.tsx`, `PdfPage.tsx`, `forwardPreload.ts`, `usePageWarmup.ts` and tracing in `renderScheduler.ts` (brief status line). Read those changes and `git log cb0c72d..eeebc03 -- src` before you start, and don't undo any of it. Never redraw a `PdfPage`. The existing render-count tests pass **unedited**, and the scrub trace in your evidence shows 60 fps on a 300-page document. Previews go through `renderScheduler` at priority 110, with your own single slot (R13). Search-tick identity (R14) is the root of the settle animation: test it before styling. `MarginMap.tsx` is shared with WP2's attribute edits: merge `phase28-craft` before your last commit.
```

## WP7 · Drag out as a quote (wave 2, size S)

```bash
git worktree add ../lexipdf-p28-wp7-drag-quote -b phase28/wp7-drag-quote phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP7 · Drag out as a quote.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP7 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp7-drag-quote, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP7/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP7/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP7: The drag card is built synchronously inside `dragstart` (R26). Never await there. The `text/html` payload escapes every inserted character: include a `<script>` quote in your tests. Add only the row drag props to `AnnotationsPanel.tsx`, as one block, because WP8 owns that file next.
```

## WP8 · Colour meanings (wave 3, size M)

```bash
git worktree add ../lexipdf-p28-wp8-meanings -b phase28/wp8-meanings phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP8 · Colour meanings.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP8 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp8-meanings, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP8/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP8/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP8: You merge first in wave 3. With no meanings set, every surface must look exactly as in v0.15: show it with side-by-side screenshots against `main`. Meanings come from WP1's accessors. Don't read or write settings directly. Prove `/Subj` with a pdf-lib round trip, and that import ignores it.
```

## WP9 · Second pass (wave 3, size M)

```bash
git worktree add ../lexipdf-p28-wp9-second-pass -b phase28/wp9-second-pass phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP9 · Second pass.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP9 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp9-second-pass, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP9/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP9/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP9: You merge last. Generalizing `SkimLayer` to holes must leave every skim test passing **unedited**: run the skim tests before and after each step. Second pass never writes the lamp preference (assert it with a storage spy). Before your screenshots, merge `phase28-craft` so meanings appear in the filter.
```

## WP10 · Ink removal, recolour and comment preview (wave 3, size S)

```bash
git worktree add ../lexipdf-p28-wp10-ink -b phase28/wp10-ink phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP10 · Ink removal, recolour and comment preview.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP10 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp10-ink, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP10/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP10/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP10: Your ink rules go in a new `viewer/ink.css`, not `annotations.css` (brief R30): that file is entry CSS. Ghosts are memory-only and gone after 320 ms. Under reduced motion and *Small touches* off, removal is instant. The comment preview uses WP2's `TooltipHost`: never a second tooltip element.
```

## WP11 · Lookup history (wave 3, size M)

```bash
git worktree add ../lexipdf-p28-wp11-lookups -b phase28/wp11-lookups phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP11 · Lookup history.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP11 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp11-lookups, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP11/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP11/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP11: Record lookups in the translation store (R19), never in components. Nothing about lookups is synced. Assert that the sync snapshot is unchanged with lookups present. The gloss line is offline only (R21) and keeps its height when empty.
```

## WP12 · Review stack (wave 3, size S)

```bash
git worktree add ../lexipdf-p28-wp12-review-stack -b phase28/wp12-review-stack phase28-craft
```

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP12 · Review stack.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP12 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on branch phase28/wp12-review-stack, cut from phase28-craft, in your own worktree. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP12/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP12/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP12: A small, self-contained order. The grade buttons never move, and revealing the answer never moves the card. Prove both with the CLS snippet. No 3D transforms.
```

## WP13 · Release and cross-check (wave 4, size M)

```text
You are implementing one work order of LexiPDF Phase 28 ("reading craft", v0.16.0): WP13 · Release and cross-check.

Read these first, completely, before writing any code:
1. design/phase28/brief.md — the brief. §2 (rulings) overrides the plan. §3 (module map and contracts), §4 (rules), §7 (evidence), §8 (working agreement) and §9 (evidence toolkit) are binding.
2. The WP13 section of design/phase28/work-orders.md, and the sections of the work orders you depend on.
3. The sections of plans/28-phase28-reading-craft.md that your work order cites. Where the plan and the brief disagree, the brief wins.
4. The visual kit: design/phase28/README.md §2 (where each kit file goes), ASSETS.md (assets and the ornaments each surface reuses), motion/spec.md (every animation), and the board scene your work order names. To open the board, serve your worktree's root (python3 -m http.server <free port> --bind 127.0.0.1, which is what the phase17-board preview does) and go to /design/phase28/mockups/index.html.
5. design/STYLE_GUIDE.md, the sections the brief lists.
6. design/phase28/copy/strings.md — every string you may use. Don't write new copy.

Work on phase28-craft itself, in its worktree ../lexipdf-phase28-craft, after every other work order has merged. A new worktree has no node_modules: run npm ci in it before anything else. Touch only the files your work order lists as yours (brief §3.1, §5.3).
Where the brief is ambiguous, contradicts the code, or can't be met, stop and ask me instead of choosing for yourself.
Record every choice that differs from the brief or the plan in the Deviations table of design/phase28/evidence/WP13/notes.md, using the skeleton in brief §7.

Product rules that never bend: no sound or speech features of any kind; nothing in android-port/; no sample document; no AI calls or AI imports; nothing is drawn over the page's text except second pass's shade, the existing highlights and highlights being erased; nothing moves when a tooltip, finder, card, chip or slip appears (CLS 0); no new colour tokens and no hex in components; PDF text is never rendered as HTML.

You are done when every acceptance criterion in your work order holds, your tests and the full suite pass three runs in a row with no flags (Phase 28 brief §5.4 says how to treat its four known load-sensitive test files), the build passes within the budgets in brief §4.3, and design/phase28/evidence/WP13/ contains notes.md and every screenshot your work order names.
Commit your work on your branch with conventional messages (feat(phase28): …, test(phase28): …). Don't push, merge or open a pull request.

Extra notes for WP13: Run only once everything else has merged. Your cross-check walk is the last line of defence before review. List everything you find, even what you fixed, with the commit and the work order whose lane it entered. Ratchet the first-load guard down to the measured result. Run `tools/export-art.mjs --check` and `tools/contrast.py`. Write the resolution in Chinese, in the same shape as Phase 24's.
```
