# Phases 32–37 design kit · the study sheet and its plates

Revision 2, 2026-12-28. 31-B5 accepted. [WP1 baseline](evidence/baseline.md) recorded. Nothing here is imported by the app. Plans: [overview](../../plans/32-37-ai-workspace.md).

| Path | What it is |
| --- | --- |
| `mockups/index.html` | Working prototype. Scripted replies pass through the reference parser and validator, on the real tokens. No network |
| `reference/` | Tested reference code: formulas, plate format, reply stream, the sheet boundary (`sheet-apply.mjs`), Mermaid subset. Port it to `src/`, don't import it |
| `icons/` | `icons.mjs` is the source; `icons/svg/` is generated. Three new icons; the rest are reused |
| `assets/` | Three 160 × 120 spot drawings and the drafting loop. Load inline (`?raw`), never as `<img>` |
| `components/phase32.next.css` | Component styles, tokens only |
| `motion/` | `spec.md` and `phase32.next.css` |
| `copy/strings.md` | English and Chinese strings |
| `evidence/research.md` | Library sizes, isolation tests, what wasn't tested |
| `style-guide-addition.md` | Proposed §10.20 for `design/STYLE_GUIDE.md` |
| `spike/frame.html` | Throwaway isolation page behind the Phase 37 numbers |

## See it

Start the `phase17-board` preview, then open `http://127.0.0.1:5299/design/phase32/mockups/index.html`.

- `?theme=light|sepia|dark`, `?locale=zh-CN`, `?play=story|interrupt`, `?fast` (skips the typing pace).
- In the page: *Play the story*, *Interrupt it*, *Open by itself*, *Read only*, *Slow ×4*, *Motion*. Then move a slider, hover a dotted word, put the sheet aside, keep it, or select *Revise* on a plate and type.

## Check it

```bash
node --test design/phase32/reference/check.mjs
```

`tools/check-board.js` runs the story, revision, sliders, put aside, close and undo, keep, interruption, every combination of self-opening and read-only, and contrast in all three themes. Run it in the board's console; `bad: []` is a pass.

## What the prototype does not prove

- The replies are written by hand. No real model has been asked to write a sheet or a plate. The [model test](../../plans/32-37-ai-workspace.md#model-test) does that before Phase 33 is built.
- The page is HTML standing in for a PDF canvas, so the page glide shows the look, not the redraw cost.
- Any text you type gets one of two scripted replies.
