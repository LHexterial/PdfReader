# Phase 34 · Plates: charts, functions and sliders

Revision 3 · [Overview](32-37-ai-workspace.md) · Nine original work orders plus WP9 and WP10 · Needs Phases 32 and 33

**[WP10 compatibility fixes](../design/phase34/evidence/WP10/notes.md) implemented on `phase35-diagrams`, 2026-12-29.** Bar bounds, plate fences and formula parsing.

**[WP9 follow-up](../design/phase34/evidence/WP9/notes.md) implemented and replayed offline, 2026-12-29.** Two unsafe charts were refused. The synthetic pilot remains separate from the full benchmark.

**WP0–WP7 implemented on `phase34-plates` · WP8 [engineering review](../design/phase34/evidence/WP8/notes.md) complete, independent review pending.** No version assigned. The real-model trial remains separate. The design kit, tested reference and nine work orders are in [design/phase34](../design/phase34/README.md). Where its [brief](../design/phase34/brief.md#2-rulings) differs from this plan, the brief wins. The differences to confirm are listed in the [delegation guide](../design/phase34/delegation.md#1-decisions-to-confirm).

## 1. What it does

- *Show me* on a selected passage, or a question that asks for a picture, gives a drawn plate in the answer or on the sheet.
- **Chart**: line, bar, scatter or area. Up to 6 series and 600 points, linear or logarithmic.
- **Function**: up to 5 curves and 4 sliders. The reader changes a value and the curves follow.
- **Revise**: *Revise with AI* on a plate, then ordinary words. The model sees the plate, the section around it and its sources. Only the plate is replaced.
- **Keep**: as a block in the notebook, still interactive. **Save as image**: PNG at 2×, with title and source line.
- Every plate names its source or says it is an illustration.

Not included: pie and 3D charts, dual axes, maps, live data.

## 2. Interface

The prototype is the design: [mockups/index.html](../design/phase32/mockups/index.html). Points that matter:

- Rules above and below, no card. Clay for one line at most; dashes and names for the rest.
- The value axis is fixed from the sliders' extremes, so curves move and the axis doesn't.
- Sliders are native range inputs, 32px tall, with the value beside them. Arrow keys move one step.
- Point at or focus a chart to read values. The reading is a line of text under the plate, not a floating box, so it works by keyboard and touch.
- *Show source* swaps the drawing for its JSON, editable in the notebook and the sheet.
- The accessible name is the title. A visually hidden table gives the values, up to 60 rows.

| State | Appearance |
| --- | --- |
| Drawing | `loop-drafting` in a 16:9 space. It closes to the real height once, when the plate prints |
| Being corrected | The drawing state stays while one automatic correction runs |
| Invalid | One sentence, the reasons, *Ask for a corrected plate* |
| Stopped halfway | Removed. The break line says where |
| Unsupported version | Source text, with *Made by a newer LexiPDF* |
| Revised | Pencil ghost, new lines, *Undo change* |

## 3. Architecture

```
src/core/plates/        schema.ts (reference/plate.mjs) · expr.ts · summary.ts · geometry.ts
src/components/plates/  Plate.tsx (frame, states, tools) · Chart.tsx · FunctionPlot.tsx · Controls.tsx · plates.css
```

- `StudyResponse` meets a ` ```plate ` fence and loads `Plate` lazily. While the fence is open it shows the drafting state and parses nothing.
- React draws the first picture. Sliders then write `d` attributes on existing paths in the same frame, without a React update. The value is stored in the plate's source when the reader lets go.
- d3-scale and d3-shape for scales and paths. No DOM library, no canvas.
- Charts from the paper cite supplied sources (`"cites": ["s2"]`). `readPlate` receives this request's sources, or the block's anchors, and drops any other id. `bindSources` renumbers them before saving.
- **One correction.** If plates in an answer fail, one more request sends their source and the reasons, at most once per answer and within the question's 10 minutes. It uses no tools. If it fails, the button remains.
- **In the conversation**, the latest 3 figures are sent in full and older ones as `summarise()` lines. This joins the Phase 32 prompt builder.
- Numbers it read from an image are marked *Values read from the figure, approximate*.
- Formulas compile once per source. Values that aren't finite are gaps.

```json
{ "v": 1, "type": "function", "title": "More data, less overlap",
  "x": { "min": -1, "max": 2, "label": "estimated effect" }, "y": { "min": 0 },
  "params": [{ "id": "n", "label": "sample size", "min": 4, "max": 60, "step": 1, "value": 12 }],
  "curves": [{ "id": "treated", "label": "true effect", "expr": "sqrt(n/(2*pi))*exp(-n*(x-0.6)^2/2)", "main": true }] }
```

## 4. Assets and motion

`Plate` icon, `loop-drafting`. Printing, revising and pointing, from the motion spec.

## 5. Budgets

Plate chunk 26 KB gzip including d3. Plate source 16,000 characters. First plate drawn within 50 ms of its fence closing, after the chunk loads. Slider work 4 ms for 5 curves of 241 points. Ten plates on a sheet: off-screen ones use `content-visibility: auto` with their measured height.

## 6. Work packages

| WP | Work | Check |
| --- | --- | --- |
| 1 | Port schema and formulas with tests; instructions with one worked example per type | Reference tests and sanitized fixtures for each supported type and observed failure |
| 2 | `Plate` frame, states, source view | Every state, three themes |
| 3 | Chart | Golden geometry; log, gaps, one point, equal values, long CJK labels |
| 4 | Function plot and sliders | Keyboard, touch; no React render while dragging |
| 5 | Revision, automatic correction, figures in the conversation | One block replaced, undo; exactly one correction request; a stopped question sends none |
| 6 | *Show me*, keep, save as image, notebook and backup | An older version keeps the text intact |
| 7 | Review | The overview's completion list |

The [provider benchmark](32-37-ai-workspace.md#model-test) is independent. WP1 checks parsing, safe formulas, visible curves and responsive controls. Keep subject-specific mathematical review in the evaluation tools. Verify actual rendering, accessibility and interaction in the packages below.

## 7. Acceptance and tests

- The example above draws. Setting sample size to 50 narrows both curves, and the axis stays.
- "Add a curve for half the effect" replaces that plate only. Other blocks keep their DOM nodes, and slider values that still exist are kept.
- 20,000 random formulas give a number or a formula error, nothing else (in the reference already).
- 10,000 mutated plates never throw and never draw partly.
- A plate citing a source that wasn't supplied is labelled an illustration, even if that page exists.
- Two papers' page 5 stay separate after keeping, backup and restore.
- A missing value is a gap, and in the table reads *Not reported*.
- In greyscale, every line can still be told apart.
- A kept plate survives export, backup, restore, sync and an older version of the app.
- PDF redraws while dragging a slider: 0.

## 8. Risks and fallbacks

| Risk | Answer |
| --- | --- |
| Small models write poor JSON | The model test; complete examples; one automatic correction; source and a button |
| **A convincing chart with invented numbers** | The biggest risk. Illustrations say so on the plate itself and in its saved image; "from the paper" needs an excerpt the model was given; one press shows that quote on the page. The app can't prove the model read it correctly |
| A formula is valid but wrong | *Show source* shows it. The instruction asks for the formula in the text as well |
| d3 grows or changes | Both are pinned, and only the plate chunk imports them |
