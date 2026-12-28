# Phase 34 work orders

Nine packages. Read [`brief.md`](brief.md) first: rulings are **R1–R35**, sections are **§**. Order, branches and prompts are in [`delegation.md`](delegation.md). Numbering differs from the plan's seven: WP0 prepares, and plan package 5 is split into WP5 (what is sent) and WP6 (what is seen).

| WP | Name | Size | Visible result |
| --- | --- | --- | --- |
| [0](#wp0--baseline-words-art-and-guards) | Baseline, words, art and guards | S | Nothing |
| [1](#wp1--format-formulas-and-geometry) | Format, formulas and geometry | M | Nothing |
| [2](#wp2--the-frame-and-its-states) | The frame and its states | M | A plate fence shows its state, title and source |
| [3](#wp3--charts-and-reading-values) | Charts and reading values | M | Charts draw and can be read |
| [4](#wp4--curves-sliders-and-where-they-are-kept) | Curves, sliders and where they are kept | L | Sliders work in all three places |
| [5](#wp5--what-the-ai-is-told-and-the-correction) | What the AI is told, and the correction | L | The AI draws plates; broken ones are corrected |
| [6](#wp6--revising-a-plate) | Revising a plate | M | *Revise with AI*, proof with drawings, the button |
| [7](#wp7--show-me-keep-and-save) | Show me, keep and save | M | *Show me*, notebook, image |
| [8](#wp8--review-and-release) | Review and release | M | Fixes only |

**In every package:** the rules in §7, the four commands in §8 and the notes in §9 are part of *Accept*.

---

## WP0 · Baseline, words, art and guards

**Reads:** brief §3.1, §6–§9; `copy/strings.md`; `tests/phase33Assets.test.ts`; `design/phase30/tools/reply-check.cjs`; `src/components/sheet/labels.ts`; how `StudyThread` and `Ornament` load art.

**Files:** `src/components/plates/labels.ts`, `src/components/translation/showMe.ts`, the two drawings, `tests/phase34Copy.test.ts`, `tests/phase34Guards.test.ts`, `design/phase34/tools/plate-check.cjs`.

**Build**

1. Run the four commands of §8 on the untouched branch. Record test count, first-load bytes, sheet chunk, `StudyResult` chunk and time for the full suite.
2. `labels.ts`: `export const plateLabels = { en: {…}, 'zh-CN': {…} }`, in the form of `sheetLabels`. All keys of the tables *Plates* and *On the sheet and in the chat*.
3. `showMe.ts`: the two strings, nothing else. It is imported by a file that loads early, so it must stay this small.
4. Copy `assets/artwork/*.svg` to `src/components/ornaments/art/`, byte for byte.
5. `phase34Copy`: parse the tables as `phase33Assets` does and compare in both directions.
6. `phase34Guards`: §8. Follow imports from the files the first load holds, and fail if one reaches `core/plates` or `components/plates` without a dynamic `import()`.
7. `plate-check.cjs`: the harness the later packages use. Start from `reply-check.cjs`: the built app, a mock service on this machine, a paper from `make-papers.mjs`. A scenario is a list of replies. Write these: `draws` (text, then the worked example in 24-character pieces), `broken` (a plate with one missing bracket, then a good correction), `broken twice`, `cut off` (`finish_reason: length` inside a fence), `sheet` (three blocks with a plate between). For each, print the number of requests, PDF pages redrawn, and the state of every `.plate`. Stop after 60 s.

**Accept**

1. Changing one character in a label or in `strings.md` fails `phase34Copy`.
2. A scratch `eval(` in `components/plates`, and a scratch static import of `labels.ts` from `App.tsx`, each fail `phase34Guards`. Remove both.
3. `plate-check.cjs draws` runs against the build and reports no `.plate` yet.
4. First-load bytes are unchanged.

**Evidence:** `notes.md` with the baseline table that all later packages compare with.

---

## WP1 · Format, formulas and geometry

**Reads:** brief R2–R10, §3.3; all of `reference/`; `design/phase32/reference/expr.mjs`; how `src/core/sheet/apply.ts` was ported from its reference.

**Files:** `src/core/plates/{expr,schema,geometry,marks,instructions}.ts`, `src/core/sheet/fences.ts`, `.d.mts` files beside the references if the tests need types (as `design/phase32/reference/sheet-apply.d.mts`), `tests/phase34Schema.test.ts`, `tests/phase34Geometry.test.ts`, `tests/phase34Fences.test.ts`.

**Build**

1. Commit the types of §3.3 on their own, first. Other packages build on them.
2. Port each module: types added, behaviour untouched. Keep the reasons in `problems` word for word, because the model reads them.
3. `Scene` is one interface with `curve` and `stop` optional. Add no class.
4. Tests import the `.mjs` references and compare results over `fixtures.mjs`, as `phase33Sheet` does. Geometry is also compared with `golden.json`.
5. Port the mutation and formula runs of `check.mjs` with a fixed seed. Split them into files or cases that run side by side if one takes over 10 s.

**Accept**

1. All 37 fixtures give the same result as the reference: 16 drawn, 18 with the same reasons, 3 later.
2. 10,000 mutated plates never throw and never give both a plate and problems.
3. 20,000 random formulas give a number or a formula error.
4. Every scene equals the golden file. No coordinate is `NaN` or infinite, from 280 to 900px.
5. With the example at sample size 60, `scene.yTicks` equals that at 4.
6. Time in Node, median of 20: first scene under 10 ms, slider step under 2 ms.
7. The new files don't appear in the build yet, since nothing imports them.

**Watch:** `readPlate` clamps `at` into the slider's range and falls back to `value`. `withPositions` keeps the author's line breaks. Neither may reorder keys.

---

## WP2 · The frame and its states

**Reads:** brief R1–R3, R13–R16, §3.4, §4.1, §4.3, §4.4; board › *States*; `StudyResult.tsx`, `setText.ts`, `MathFormula.tsx` (how it loads KaTeX lazily), `Ornament.tsx`.

**Files:** `src/components/plates/{Plate.tsx,host.ts,plates.css}`, `src/core/assistant/setText.ts`, `src/components/translation/StudyResult.tsx`, `tests/phase34Plate.test.tsx`.

**Build**

1. `readBlocks`: a fence whose word is `plate` gives `kind: 'plate'`. `closed` is false until its closing line. Every other fence stays `code`. Keep the checkpoints right: a plate still open must be read again when text is added.
2. Add `plate` where `TextBlock` is switched over. `markdownBlocks` callers and the clipboard keep the fence as text.
3. `StudyResponse` counts plates from 0 and passes `n`. `AnswerBlock` stays memoised.
4. `Plate` is `React.lazy` inside `StudyResult.tsx`, with the empty drafting box as fallback. Start the import when the first plate fence opens.
5. `plates.css`: `components/phase34.next.css`, then `motion/phase34.next.css`. The selector `[data-art]` is the board's; the app's drawings are `.ornament`. Remove nothing from `chat.css` or `notebook.css`.
6. `Plate`: outer part reads the contexts, inner part is memoised on values that keep their identity. The chat makes new context objects on every frame of a reply, and a finished plate must not draw again because of that.
7. States of §4.4, foot, source line with page buttons, tools. *Show source* read-only for now. Drawing and sliders are a placeholder box of the right height with `data-pending`, which WP3 and WP4 remove.
8. `data-print` is set when `closed` turns true while `live`, on the element that showed the drafting state. Remove it on the last `animationend`, or after 4 s.
9. Give each surface nothing but `live` for the chat. WP4 and WP6 add the rest.

**Accept**

1. Every state of the board, in three themes and both languages, matches it.
2. While 200 pieces arrive after a closed plate, that plate renders 0 more times.
3. The element is the same from the open fence to the drawn plate, and its key never changes.
4. `cut off`: the open plate goes, and the break line stands.
5. A title of `<img src=x onerror=alert(1)>` is shown as those characters.
6. The first load is unchanged. `StudyResult` grows by 0.5 KB gzip at most.
7. Texts without a plate give exactly the blocks they gave before (existing `phase32SetText` passes untouched).

**Evidence:** `states--light--en.png`, `states--dark--zh-CN.png`.

---

## WP3 · Charts and reading values

**Reads:** brief R6–R12, §4.2, §4.3, §4.5; `mockups/plate.js`: `drawing`, `keyOf`, `read_`, `values`, `bind`; board › *Charts*, *Awkward data*.

**Files:** `src/components/plates/{Drawing.tsx,Reading.tsx}`, `Plate.tsx` (only to place them), `tests/phase34Chart.test.tsx`.

**Build**

1. Measure the body with one `ResizeObserver`, rounded to whole pixels, read in the next frame. Draw nothing at width 0, and draw when it becomes visible.
2. `Drawing`: a memoised component of `scene`. No state. It draws function plates too: their paths come from the same scene.
3. `Reading`: pointer, touch, keyboard and Esc as in §4.5. The guide, dots, band and text are written directly, not through state, because a pointer moves more often than React should draw.
4. The probe is a real range input. `aria-valuetext` is `readingText(stop)`.
5. The hidden table, from `table()`, with its caption.
6. A new width keeps the value being read.

**Accept**

1. Every fixture's elements match the board's: compare counts, `d`, `x`, `y`, `width`, `height` and text with `mockups/plate.js` in jsdom.
2. Pointer, touch and keys read the same text for the same stop.
3. A missing value is a gap in the line, a dash for a bar, and *Not reported* in the reading and the table.
4. In a greyscale screenshot of *Six groups in three places* and *Five ways to forget*, each mark can be named from the key.
5. No text overlaps and none is under 12px, at 320, 420, 560 and 860px, in both languages.
6. Vertical scrolling by touch that starts on a drawing scrolls the pane.
7. Closing fence to drawn plate, code loaded: under 50 ms in the built app, median of 10.

**Evidence:** `charts--light--en.png`, `edges--sepia--zh-CN.png`, `greyscale.png`, `narrow--light--en.png`.

---

## WP4 · Curves, sliders and where they are kept

**Reads:** brief R4, R10, R11, R25, R26, §3.4, §5.2; `mockups/plate.js`: `move`, `reset`, `bind`, `swap`; `BlockList.tsx`, `NotebookPane.tsx` (`update`, `change`), `sheetSession.ts` (`edit`, `step`, `carry`, `last.stamp`, `revised`), `SheetPane.tsx`.

**Files:** `src/components/plates/Controls.tsx`, `Plate.tsx`, `BlockList.tsx`, `NotebookPane.tsx`, `SheetPane.tsx`, `sheetSession.ts`, `plates.css` only if a rule for a plate block is missing, `tests/phase34Function.test.tsx`.

**Build**

1. `Controls`: uncontrolled inputs (`defaultValue`). Positions live in one ref in `Plate`. `input` writes attributes, `change` calls `onMove` once.
2. The two traps of §5.2. Compare an incoming source with the last one sent: the same means nothing to do; different (undo, a reply, another window) means read it again and take its positions.
3. Reset glides over `--dur-3` by `requestAnimationFrame`. A slider touched meanwhile stops it. Then one `onMove`.
4. **Plate block.** A block whose text is exactly one closed plate fence shows the plate in place of its text field. Its row keeps handle, tools, Delete and Alt + Shift + arrows. A block with text and a plate, such as a kept answer, stays as it is; `isRich` must recognise it, and a click inside `.plate` must not open the text field.
5. `onPlate(block, text, 'move')`. Sheet: `session.tune`. Notebook: `update(next, undefined, false)`, keeping `assistantAdded`, `kind`, `anchors` and `messageId`.
6. `onPlate(block, text, 'edit')`. The same path as typing, with the block's id as `at`, so a pause makes an undo step.
7. *Show source* is editable where `onSource` exists. It opens with `formatSource`; opening and closing without a change writes nothing. The text is kept even while it is wrong, and the reasons show under it. The drawing returns when it passes.
8. Remove WP2's placeholder.

**Accept**

1. 60 `input` events: 0 React renders of `Plate`, 0 PDF pages redrawn, script median under 4 ms per event for *Five ways to forget*.
2. The example at 50: both curves narrower, every `.plate-grid` and axis text the same.
3. Move, close the pane, open it: the position is there. Restart the app: still there. Reset, restart: the author's value, and no `at` in the text.
4. On the sheet, after a reply changed something: move a slider. *Undo change* is still offered and works, *Try again* still replaces the same reply, and the block isn't marked as the reader's.
5. In the notebook: move a slider. Ctrl + Z undoes the last *edit*, and the AI mark stays.
6. A slider moved on a sheet while a reply writes other blocks keeps its position when the reply ends.
7. Editing the source makes the block the reader's, says *Edited by you*, and Ctrl + Z takes it back.
8. A kept sheet can't be edited. Its sliders move in memory only.
9. Keyboard only: reach the plate, read a value, move a slider, reset, open the source, return, move the block.

**Evidence:** `function--light--en.png`, `plate-block--notebook--dark--en.png`, the timing table.

---

## WP5 · What the AI is told, and the correction

**Reads:** brief R5, R13–R21, R28, §5.3; `reference/instructions.mjs`, `fences.mjs`; `sheetPrompt.ts`, `context.ts` (`chatMessages`), `chat.ts` (`converse`, `requestReply`, `runReply`), `cites.ts`, `chatSession.ts` (`send`, `stop`); `tests/phase32Requests.test.ts`, `phase33Reply.test.ts`.

**Files:** `src/core/assistant/{correction,chat,context,sheetPrompt}.ts`, `src/core/sheet/cites.ts`, `src/store/chatSession.ts`, `src/components/assistant/ToolReceipts.tsx`, `tests/phase34Reply.test.ts`.

**Build**

1. **Prompt.** `choosePlate` ends CHOOSING THE FORM. `figureRules` follows the sheet instructions. `revisingPlate` ends `revising(id)` when that block holds a plate. Remove the comment "Its plates join with Phase 34". A reply with no sheet sink (translation, text revision) gets none of it.
2. **Examples.** A test runs `readPlate` on each example in the prompt.
3. **Cites.** `bindCites` first renumbers the `"cites"` arrays of plate fences with `mapCites`, sharing the block's anchor list with the text around them, then the text as before. `citePages` turns them into `p. 6`. `s2` in any other fence stays as it is.
4. **History.** In `chatMessages`, `recentPlates` over the answers that go out, before the 48,000 characters are counted. The line is `summarise(plate)`, or `[A plate that could not be drawn]`.
5. **Correction.** §5.3. `requestCorrection` sends `correctionInstructions` as the system message and `correctionRequest(failed)` as the user's, without tools and without an image. Its text never reaches `update`.
6. **`onSettled`.** A new last option of `requestReply`. `chatSession` keeps the answer. `stop()` then ends the turn as `complete` with `endSheet('done')`, and the plates that failed show it.
7. **Receipts.** `corrected` and `uncorrected`, from `plateLabels`' wording, copied into `ToolReceipts`' own tables because that file loads with the chat. Extend `phase34Copy` to compare them.

**Accept**

1. With `plate-check.cjs`: `draws` sends 1 request, `broken` 2, `broken twice` 2, `cut off` 1.
2. Two broken plates, one in the chat and one on the sheet: one request holding both.
3. Stop during the correction: the answer is complete, no error, the sheet has no break line, and no request follows.
4. A correction with too few fences, with prose around them, or still broken: originals stay, `uncorrected`.
5. The corrected sheet plate is one undo step together with the rest of the reply.
6. The correction request holds no paper text, no question, no earlier message and no file name.
7. Eight plates in a conversation: three in full, five as lines, and the count stays under 48,000.
8. `[s3]` in the text and `"cites":["s3"]` in the plate of one block point to the same anchor after binding.
9. Requests that involve no plate differ from before only by the instructions (compare with a snapshot).

**Evidence:** the full system prompt before and after, and the text of one correction request.

---

## WP6 · Revising a plate

**Reads:** brief R15, R20, R22–R24, R27, §3.4; board › *Revised*, *Where it stands*; `ChatPanel.tsx` (the `piece` slip, the answer), `SheetPane.tsx`, `SheetProof.tsx`, `sheetSession.ts` (`put`, `answer`, `step`), `apply.ts` (`HeldChange`), `chatSession.ts`.

**Files:** `src/components/plates/PlateProof.tsx`, `ChatPanel.tsx`, `SheetPane.tsx`, `SheetProof.tsx`, `sheetSession.ts`, `chatSession.ts`, `BlockList.tsx` (`onPlateFix`, `live`), `tests/phase34Revision.test.tsx`.

**Build**

1. **Composer slip.** For a plate block: `Plate` icon, *Revise this plate*, and the title in place of the excerpt. The line about sharing stays.
2. **Ghost.** When a reply replaces a plate block with another plate, the new one prints over the old one's lines. Take the old source from the row before the change. Both must have the same type, else it just prints.
3. **Proof.** `SheetProof` shows `PlateProof` when `before` is one plate fence and `after` is one or empty: both drawings in full, without tools or sliders, *Before* and *After* above them. A side that can't be drawn shows its failed text without a button.
4. **Chat host.** `live`, `positions`, `onMove`, `onFix`. Positions: a module-level map by message id and number, the oldest of more than 60 dropped. They go with the plate when it is kept or saved.
5. **`onFix`.** Calls `requestCorrection` for one plate with a 60 s limit, then `chat.putAnswer` or `session.putPlate`. Check that the source is still the one that was sent. While it runs: the correcting state. On failure: the failed state with *uncorrected*, `role="alert"`. Leaving the paper aborts it.
6. `putPlate` is one undo step, sets `revised`, and leaves `author` as it was.

**Accept**

1. "Add a curve for half the effect" on a sheet of 30 blocks: one block's text changes, the other 29 rows keep their DOM nodes, sliders keep their positions, one press of *Undo change* restores the plate exactly.
2. A plate whose source the reader edited isn't changed until *Apply*. *Cancel* leaves it. A plate whose slider was only moved is changed at once.
3. The proof fits at 420px and in all three themes.
4. *Ask for a corrected plate*: one request, in the chat and on the sheet. It isn't offered in the notebook, on a kept sheet, or without an AI service.
5. If the plate was edited while its correction ran, the edit wins.
6. In the chat, a slider position survives switching tabs and scrolling, and is gone after a restart.

**Evidence:** `proof--light--en.png`, `revised-ghost--light--en.png` (halfway), `composer--dark--zh-CN.png`.

---

## WP7 · Show me, keep and save

**Reads:** brief R1, R29–R31, §5.4; `reference/image.mjs`; board › *Saved image*, *Where it stands*; `SelectionPopover.tsx`, `ChatPanel.tsx` (`submit`, the `asked` effect, `answerAccess`), `NotebookButton.tsx`, `keep.ts`, `download.ts`, `sessionImage.ts`; notebook export and backup tests.

**Files:** `src/core/plates/image.ts`, `Plate.tsx` (the tool), `SelectionPopover.tsx`, `ChatPanel.tsx`, `chatSession.ts` (`asked`), `NotebookButton.tsx` if needed, `tests/phase34Keep.test.tsx`.

**Build**

1. **Show me.** §5.4. The popover and *Ask* share one function; the button adds one call. Clear `asked` before sending, so nothing is sent twice.
2. **Image.** Port `image.mjs`. Load it with a dynamic import when the tool is pressed. File name: the title through the rules of `pdfStem`, then `.png`. Use `shareOrDownloadFile`. The tool shows a check for 1.6 s, or the error text.
3. **Keep.** *Add to notebook* in the chat takes the plate with its positions. Check that its cites find their page through the block's anchors.
4. **Round trips.** Tests for: Markdown export (the fence, unchanged), backup and restore, sync between two devices, and reading a kept plate as the last release would, as a code block with the text intact.

**Accept**

1. From a selection to a question on its way: one press, when AI may read the paper. The question stands in the chat as the reader's own.
2. Without permission, or with words in the composer: nothing is sent and no word is lost.
3. The first load is unchanged to the byte, or the guard still passes and the notes say why it moved.
4. The saved image is 1440px wide, has title, key, slider values and source line, and is the same from the dark theme as from the light one.
5. An image of a plate whose slider was moved shows the moved curves.
6. Two papers, each with a page 5: a kept plate from each opens its own page after backup and restore.
7. Keeping a plate never sends a request.

**Evidence:** `show-me--light--en.png`, one saved image, `kept--sepia--en.png`.

---

## WP8 · Review and release

**Reads:** everything above, and the notes of WP0–WP7.

**Build:** fixes only. No new behaviour.

1. Walk through §10, *Done*, in the built app, and write down what you saw for each line.
2. **Look:** three themes, both languages, 420 and 900px, reduced motion, forced colours. Put app and board screenshots side by side.
3. **Use:** the whole flow by keyboard only. Then with a screen reader, or, if there is none, against the accessibility tree. Say which.
4. **Measure** every row of §6. Ten plates on one sheet: scroll, type in a block between them, resize the pane.
5. **Break:** close the paper during a correction; switch papers during a reply; undo while a plate prints; 16,000 characters of source; a plate inside a list or a quote; two windows on one sheet.
6. **Security:** search the bundle for `eval` and `new Function` from plate code. Titles, labels, captions and reasons with markup stay text, on the page and in the image.
7. **Older work:** Phase 32 and 33 harnesses (`reply-check`, `dock-check`, `keep-check`) give the numbers they gave.
8. **Write down:** move `style-guide-addition.md` into `design/STYLE_GUIDE.md` as §10.21 with its rows, corrected to what was built. Update the status in `plans/34-phase34-plates.md` and `plans/32-37-ai-workspace.md`. List open points.

**Accept:** every line of §10 is true, or is named as open with a reason. The full suite passes three times in a row.

**Not without the owner:** the version number, merging to `main`, pushing, and any request to a real AI service. The model test on real papers is separate (`plans/32-37-ai-workspace.md`).
