# Phases 32–37 design kit · the study sheet and its plates

Revision 3, 2026-12-28. [Phase 32 engineering complete](../../reports/phase32/closeout.md). [WP1 baseline](evidence/baseline.md) recorded. Nothing here is imported by the app. Plans: [overview](../../plans/32-37-ai-workspace.md).

| Path | What it is |
| --- | --- |
| `mockups/index.html` | Working prototype. Scripted replies pass through the reference parser and validator, on the real tokens. No network |
| `reference/` | Tested reference code: formulas, plate format, reply stream, the sheet boundary (`sheet-apply.mjs`), Mermaid subset, and `instructions.mjs`, what the model is told about sheets and plates. Port it to `src/`, don't import it |
| `icons/` | `icons.mjs` is the source; `icons/svg/` is generated. Three new icons; the rest are reused |
| `assets/` | Three 160 × 120 spot drawings and the drafting loop. Load inline (`?raw`), never as `<img>` |
| `components/phase32.next.css` | Component styles, tokens only |
| `motion/` | `spec.md` and `phase32.next.css` |
| `copy/strings.md` | English and Chinese strings |
| `evidence/research.md` | Library sizes, isolation tests, what wasn't tested |
| `style-guide-addition.md` | Proposed §10.20 for `design/STYLE_GUIDE.md` |
| `tools/model-test.mjs` | The model test, with its 60 questions in `model-questions.mjs`. `--mock` checks the scoring offline |
| `spike/frame.html` | Throwaway isolation page behind the Phase 37 numbers |

## See it

Start the `phase17-board` preview, then open `http://127.0.0.1:5299/design/phase32/mockups/index.html`.

- `?theme=light|sepia|dark`, `?locale=zh-CN`, `?play=story|interrupt`, `?fast` (skips the typing pace).
- In the page: *Play the story*, *Interrupt it*, *Open by itself*, *Read only*, *Slow ×4*, *Motion*. Then move a slider, hover a dotted word, put the sheet aside, keep it, or select *Revise* on a plate and type.

## Check it

```bash
npm run test:phase32
```

The offline command runs the reference checks and a 60-question scripted service in a temporary directory. It never reads live reports or sends a provider request.

`tools/check-board.js` runs the story, revision, sliders, put aside, close and undo, keep, interruption, every combination of self-opening and read-only, and contrast in all three themes. Run it in the board's console; `bad: []` is a pass.

## What the prototype does not prove

- The replies are written by hand. The [model test](../../plans/32-37-ai-workspace.md#model-test) records DeepSeek runs on a synthetic paper. The benchmark reports drawable figures separately from subject-specific checks in `tools/math-review.mjs`. Those checks stay in the evaluation tools. Run `node design/phase32/tools/model-test.mjs --replay PATH/answers.jsonl` from the repository root to recheck one log offline. It leaves the log and reports untouched. Usage numbers are historical. Missing retries and manual citation marks stay unscored.
- The page is HTML standing in for a PDF canvas, so the page glide shows the look, not the redraw cost.
- Any text you type gets one of two scripted replies.
