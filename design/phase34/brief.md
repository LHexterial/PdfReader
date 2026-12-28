# Phase 34 brief · Plates

What every work order builds against. The plan is [`plans/34-phase34-plates.md`](../../plans/34-phase34-plates.md). Where this brief differs, it wins; those rulings are marked ◆.

Contents: [1 Goal](#1-goal) · [2 Rulings](#2-rulings) · [3 Modules and contracts](#3-modules-and-contracts) · [4 The plate](#4-the-plate) · [5 Flows](#5-flows) · [6 Budgets](#6-budgets) · [7 Rules for every work order](#7-rules-for-every-work-order) · [8 Tests](#8-tests) · [9 Evidence](#9-evidence) · [10 Done](#10-done)

## 1. Goal

A reader selects a passage and presses *Show me*, or asks for a picture. The answer holds a drawn plate: a chart, or curves with sliders. The reader reads values from it, moves the sliders, asks for changes in ordinary words, keeps it in the notebook and saves it as an image. Every plate says where its numbers came from.

**In this phase:** `chart` (line, bar, scatter, area) and `function` (up to 5 curves, 4 sliders).

**Not in this phase:** flow, Mermaid and SVG (Phase 35); concept, timeline, compare, linked words and guess first (Phase 36); experiments (Phase 37). Never: pie, 3D, two value axes, maps, live data, `eval`, `innerHTML` with plate text, sound.

### Words used here

| Word | Meaning |
| --- | --- |
| Plate | One closed ` ```plate ` fence holding one JSON object |
| Source | The text inside that fence |
| Sources | The excerpts an answer may cite: `turn.sources` in the chat, `block.anchors` on the sheet and in the notebook |
| Scene | What `layout()` returns: every coordinate and every label, before anything is drawn |
| Position | Where the reader left a slider |
| Host | The surface around the plate: chat, sheet or notebook |
| Live | The reply that writes this text is still running |

## 2. Rulings

### Format

- **R1. One fence, one plate, no new storage.** A plate is text inside the existing block kinds. No new block kind, no IndexedDB version, no change to backup or sync. An older LexiPDF shows the fence as code and keeps every character.
- **R2. The reader is [`reference/schema.mjs`](reference/schema.mjs).** `readPlate` returns exactly one of `plate`, `problems`, `later`. It never throws and never returns part of a plate.
- **R3. Later is not broken.** A newer version, or a type of Phase 35–36, gives `later`. The source is shown with one sentence. No correction is asked for.
- **R4. ◆ A slider's position is stored as `"at"`** beside the author's `"value"`. The plan wrote it over the value, which would leave Reset nothing to go back to. An `at` equal to `value` is removed.
- **R5. Cites resolve or go.** `s2` counts from the sources, `p. 6` finds the first source on that page. Anything else is dropped. With none left the plate is an illustration, whatever `origin` says.
- **R6. At most one clay mark.** `readPlate` settles which. Renderers read `main` and decide nothing.

### Drawing

- **R7. ◆ No d3.** [`reference/geometry.mjs`](reference/geometry.mjs) covers the scales, ticks, log axes and paths this phase needs, is tested, and fits in 12.3 KB gzip together with the schema, the formulas and the image. The plan expected `d3-scale` and `d3-shape`. No dependency is added.
- **R8. One scene, three readers.** React, the saved image and the tests all read the same `Scene`. Nobody computes a coordinate outside `geometry.ts`.
- **R9. One unit is one pixel.** The `viewBox` is the measured width, so 12px text is 12px everywhere. A new width means a new scene, never scaled text.
- **R10. The value axis is fixed** from every slider's lowest, opening and highest values. It never changes while the reader works.
- **R11. No React while dragging.** A slider writes `d` on paths that are there, one number and one custom property. Positions live in a ref. React hears of it on release.
- **R12. Reading is a line of text** under the drawing, in room kept for it. Never a tooltip.

### Arriving

- **R13. An open fence parses nothing.** It shows the drafting state. The plate is read once, when its fence closes.
- **R14. A half-written plate is removed** when a reply is stopped or cut off. The existing break line says where. This already works on the sheet (`withoutHalfFigure`); the chat gets the same.
- **R15. While live, a plate that can't be drawn shows *Correcting the plate…***, because one automatic correction is coming. After that it shows the drawing or the failed state. No extra flag is needed: `live` decides.
- **R16. A plate prints once**, if its fence closed while live. Never on reopening, scrolling, resizing or moving ([motion rules](motion/spec.md#rules)).

### Correcting

- **R17. One request per answer.** After a complete reply, all plates with `problems` in the chat text and on the sheet go into one request. It carries their source and the checker's reasons, and nothing else: no paper, no history, no tools.
- **R18. When no correction is sent:** the reply was stopped, cut off or failed; a card or a next step is waiting (`turn.next`, `batch`, `proposal`, `viewReview`, `undoReview`); the turn is a text revision; nothing failed; or only `later` plates did.
- **R19. A correction is accepted plate by plate.** The reply must hold as many closed fences as were sent. Each must pass `readPlate` with the same sources, or its original stays.
- **R20. The answer is complete before the correction starts.** Stop, a network error or a timeout during it leaves a finished answer with the failed state and its button. It never turns the answer into *stopped* or *error*.
- **R21. It runs in the question's 10 minutes** through the same `timed` transport, so its size and tokens are counted.
- **R22. The button sends the same request** for one plate, in the chat and on the sheet. In the notebook there is no button: the source is there to edit.

### Changing

- **R23. Sheet: revise in place.** *Revise with AI* on a plate block uses the existing `reviseBlock` and `@@replace`. One undo step, then *Undo change*.
- **R24. A plate the reader edited** waits on a proof sheet with both drawings in full. A JSON diff is never shown.
- **R25. ◆ Moving a slider is not editing.** It adds no undo step, doesn't mark the block *Edited by you*, and keeps *Undo change* and *Try again* working. In the notebook it keeps the AI mark.
- **R26. Editing the source is editing.** The block becomes the reader's, with one undo step per pause in typing, as for any text.
- **R27. The chat is a record.** Its plates can be moved, not edited. To change one, the reader asks, and the next answer holds a new plate. Slider positions there live in memory.
- **R28. In the conversation** the latest 3 plates go out in full and older ones as one `summarise()` line. The open sheet always sends its own in full.

### Keeping

- **R29. Keep moves the plate as the reader sees it**: with its positions and with its cites as `p. 6`, which resolve against the notebook block's anchors.
- **R30. The image is drawn on a canvas** with the app's fonts, always in the light palette, with title, key, slider values and source line. PNG, 1440px wide. The content policy doesn't change.
- **R31. *Show me* asks at once** when AI may answer from this paper and the composer is empty. Otherwise it fills the composer and waits. It never opens a permission by itself.

### Shell

- **R32. Strings live in `src/components/plates/labels.ts`**, not in `src/i18n`. The two exceptions are in [`copy/strings.md`](copy/strings.md).
- **R33. Nothing joins the first load** (§6).
- **R34. No new icon.** `Plate` ships already; `RotateCcw`, `Code` and `ImageDown` are lucide.
- **R35. Older surfaces are final.** Phase 34 changes them only where §3.2 names the file.

## 3. Modules and contracts

### 3.1 New files

| File | WP | From |
| --- | --- | --- |
| `src/core/plates/expr.ts` | 1 | `design/phase32/reference/expr.mjs` |
| `src/core/plates/schema.ts` | 1 | `reference/schema.mjs` |
| `src/core/plates/geometry.ts` | 1 | `reference/geometry.mjs` |
| `src/core/plates/marks.ts` | 1 | `reference/marks.mjs` |
| `src/core/plates/instructions.ts` | 1 | `reference/instructions.mjs` |
| `src/core/sheet/fences.ts` | 1 | `reference/fences.mjs`. Here because `core/sheet` may import only itself and notebook types |
| `src/core/plates/image.ts` | 7 | `reference/image.mjs` |
| `src/core/assistant/correction.ts` | 5 | new |
| `src/components/plates/labels.ts` | 0 | `copy/strings.md` |
| `src/components/plates/plates.css` | 2 | `components/phase34.next.css`, then `motion/phase34.next.css` |
| `src/components/plates/Plate.tsx` | 2 | `mockups/plate.js`: frame, states, foot, tools, source |
| `src/components/plates/Drawing.tsx` | 3 | `drawing()` and `keyOf()` there |
| `src/components/plates/Reading.tsx` | 3 | `read_()`, the probe and the hidden table there |
| `src/components/plates/Controls.tsx` | 4 | `move()`, `reset()` and the sliders there |
| `src/components/plates/host.ts` | 2 | §3.4 |
| `src/components/plates/PlateProof.tsx` | 6 | board › *Revised* |
| `src/components/translation/showMe.ts` | 0 | the two strings |
| `src/components/ornaments/art/loop-drafting.svg`, `spot-misprint.svg` | 0 | `assets/artwork/` |

### 3.2 Existing files, and who may change them

| File | WP | Change |
| --- | --- | --- |
| `src/core/assistant/setText.ts` | 2 | `kind: 'plate'` with `closed` |
| `src/components/translation/StudyResult.tsx` | 2 | Lazy `Plate` for that kind; the plate's number in its text |
| `src/components/notebook/BlockList.tsx` | 4 | A plate block without its text field; `onPlate` |
| `src/components/notebook/NotebookPane.tsx` | 4 | `onPlate`. A move is `update(next, undefined, false)`: one write, no undo step |
| `src/store/sheetSession.ts` | 4, then 6 | `tune` (4); `putPlate` (6) |
| `src/components/sheet/SheetPane.tsx` | 4, then 6 | Pass `onPlate` (4); host, *Ask for a corrected plate* (6) |
| `src/core/sheet/cites.ts` | 5 | Cites inside plate fences |
| `src/core/assistant/sheetPrompt.ts` | 5 | `choosePlate`, `figureRules`, `revisingPlate` |
| `src/core/assistant/context.ts` | 5 | `recentPlates` in `chatMessages` |
| `src/core/assistant/chat.ts` | 5 | The correction, its receipts |
| `src/store/chatSession.ts` | 5, then 6, then 7 | `onSettled` (5); `putAnswer` and positions (6); `asked` (7) |
| `src/components/assistant/ToolReceipts.tsx` | 5 | Two labels |
| `src/components/assistant/ChatPanel.tsx` | 6, then 7 | Host, composer slip (6); *Show me* (7) |
| `src/components/sheet/SheetProof.tsx` | 6 | `PlateProof` when both sides are one plate |
| `src/components/translation/SelectionPopover.tsx` | 7 | *Show me* |
| `src/components/notebook/NotebookButton.tsx` | 7 | Only if R29 needs it |
| `design/STYLE_GUIDE.md`, `plans/34-phase34-plates.md`, `plans/32-37-ai-workspace.md` | 8 | What was built |

A file not listed isn't changed. If you think one must be, stop and say why in your report.

### 3.3 Core contracts

WP1 commits these types first, on their own.

```ts
// src/core/plates/schema.ts
export interface Axis { label?: string; log: boolean; min?: number; max?: number }
export interface Param { id: string; label: string; min: number; max: number; step: number; value: number; at: number }
interface Common { v: 1; title: string; caption?: string; origin: 'paper' | 'illustration'; cites: number[]; approximate: boolean; x: Axis; y: Axis }
export interface FunctionPlate extends Common { type: 'function'; params: Param[]; curves: { id: string; label: string; expr: string; main: boolean }[] }
export interface ChartPlate extends Common { type: 'chart'; mark: 'line' | 'bar' | 'scatter' | 'area'; highlight?: string;
  series: { id: string; label: string; main: boolean; points: [x: number | string, y: number | null][] }[] }
export type PlateData = FunctionPlate | ChartPlate;
export type PlateResult = { plate: PlateData; problems?: undefined; later?: undefined }
  | { problems: string[]; plate?: undefined; later?: undefined } | { later: 'version' | 'type'; plate?: undefined; problems?: undefined };
export type Positions = Readonly<Record<string, number>>;
export function readPlate(source: string, sources?: readonly { page: number }[]): PlateResult;
export function withPositions(source: string, positions: Positions): string;
export function formatSource(source: string, width?: number): string;
export function summarise(plate: PlateData): string;

// src/core/plates/geometry.ts
export function layout(plate: PlateData, width: number, words?: { missing: string }): Scene;   // Scene: the header of geometry.mjs
export function nearestStop(scene: Scene, x: number, y: number): number;
export function stopAt(scene: Scene, k: number, positions?: Positions): Stop;
export function readingText(stop: Stop): string;
export function table(scene: Scene, positions?: Positions, limit?: number): { rows: { label: string; cells: string[] }[]; shown: number; total: number };
export function paramText(value: number, step: number): string;

// src/core/sheet/fences.ts
export function platesIn(text: string): { index: number; source: string; closed: boolean }[];
export function replacePlate(text: string, n: number, source: string): string;
export function mapCites(body: string, move: (id: string) => string | undefined): string;
export function recentPlates(texts: readonly string[], line: (source: string) => string, keep?: number): string[];

// src/core/assistant/correction.ts
export interface FailedPlate { source: string; problems: string[] }
export function failedPlates(text: string, sources?: readonly { page: number }[]): (FailedPlate & { n: number })[];
/** The corrected sources in order. An entry is undefined where the original must stay. Throws only on abort. */
export function requestCorrection(complete: Completion, failed: readonly FailedPlate[],
  sources: readonly { page: number }[], signal: AbortSignal): Promise<(string | undefined)[]>;
```

`readPlate` runs the formulas over 241 points, so call it once per source and keep the result. Never call it in a render without `useMemo`.

### 3.4 What a surface gives its plates

```ts
// src/components/plates/host.ts
export interface PlateHost {
  /** The reply that writes this text is still running. */
  live?: boolean;
  /** Present when the source may be edited. `n` is the plate's number in this text, from 0. */
  onSource?: (n: number, source: string) => void;
  /** The reader let go of a slider, or pressed Reset. */
  onMove?: (n: number, positions: Positions) => void;
  /** Positions kept outside the text. Only the chat has them. */
  positions?: (n: number) => Positions | undefined;
  /** Asks for a corrected plate. False when it failed. */
  onFix?: (n: number, failed: FailedPlate) => Promise<boolean>;
  /** The reader has changed this block. */
  edited?: boolean;
}
export const PlateHostContext: React.Context<PlateHost>;   // default {}
```

Sources and page jumps come from the existing `SourceCiteContext`. `cites` are indexes into its `sources`, so a page button calls `open(index)`.

| Host | `live` | `onSource` | `onMove` | `positions` | `onFix` |
| --- | --- | --- | --- | --- | --- |
| Chat | `turn.state === 'pending'` | no | memory, last 60 plates | yes | yes, unless pending |
| Sheet | `extras.live`: the block is in `writing.mine`, or it is `writing.at` | yes, unless kept | `session.tune` | no | yes, unless kept or writing |
| Notebook | no | yes | `onPlate` | no | no |
| Proof sheet, translation results | no | no | no | no | no |

```ts
// src/core/assistant/setText.ts, a new member of TextBlock
{ key: number; kind: 'plate'; text: string; closed: boolean }

// src/store/sheetSession.ts
/** The reader moved a slider. The text changes, and nothing else about the block does (R25). */
tune(blockId: string, text: string): void;
/** A plate corrected on request takes the place of the failed one: one undo step, and Undo change offers it back. */
putPlate(blockId: string, text: string): void;

// src/components/notebook/BlockList.tsx, on Surface
/** A plate in this block was moved, or its source was edited. */
onPlate?: (block: Block, text: string, how: 'move' | 'edit') => void;
/** Asks for a corrected plate. Only the sheet has it, and not while a reply is written. */
onPlateFix?: (block: Block, n: number, failed: FailedPlate) => Promise<boolean>;
// and on BlockExtras, because rows compare it: a reply is writing this block or may still correct it
live?: boolean;

// src/store/chatSession.ts
/** Snapshot. The popover asked for a figure; ChatPanel sends it, so the reader sees the question. */
asked?: 'figure';
ask(asked?: 'figure'): void;
/** A corrected plate takes the place of the failed one in a finished answer. Saved like any answer. */
putAnswer(messageId: string, answer: string): void;

// src/core/assistant/chat.ts
ToolReceipt['state'] |= 'corrected' | 'uncorrected'     // `count` of `total` plates
```

`tune` must carry two stamps forward, or R25 breaks. After its `put`: if `revised` equalled the sheet's old `updatedAt`, set it to the new one; if `last.stamp` equalled it, set that too. It calls neither `edit` nor the undo list, and it does nothing on a kept sheet.

## 4. The plate

The board is the design: [`mockups/index.html`](mockups/index.html). [`assets/glyphs/plate-anatomy.svg`](assets/glyphs/plate-anatomy.svg) names the parts.

### 4.1 Anatomy, top to bottom

1. Double rule: 3px, `--strong-line`.
2. Title: `h4`, serif 16/500.
3. Key: only for two marks or more. The clay mark's name is in `--ink` at 560.
4. Drawing: height is half the width, from 176 to 300px. Bars that lie down take the height they need.
5. Reading line: 1 to 3 lines of room, from `scene.readingLines`.
6. Caption, if there is one.
7. Sliders: 32px rows. Name, track, value.
8. Foot: source line at the start, tools at the end. Hairline below.

### 4.2 Marks

[`assets/patterns/marks.svg`](assets/patterns/marks.svg), from [`reference/marks.mjs`](reference/marks.mjs). Place in the plate picks the look: line dash and weight, bar hatching, point shape. Inks: lines and dots `--muted`, bars `--quiet`, the clay mark `--accent`, grid `--line`, zero line `--muted`.

### 4.3 Elements

React produces what `mockups/plate.js` produces: the same elements, classes and attributes. The CSS, the tests and `tools/shots.cjs` rely on them.

```html
<div class="plate" role="figure" aria-label="{title}" data-type="function" data-print? data-reading?>
  <h4 class="plate-title">
  <div class="plate-body" data-swapped?>
    <ul class="plate-key"><li data-main?><svg aria-hidden="true">…</svg>name</li></ul>
    <div class="plate-stage" data-reading?>
      <svg class="plate-art" viewBox="0 0 W H" height="H" aria-hidden="true" data-across?>
        <defs> hatch <pattern>s, one <clipPath> </defs>
        <rect class="plate-guide-band"/>  .plate-grid  <text> ticks and axis names
        <g clip-path><g class="plate-marks"><g data-part="{id}"> .plate-area .plate-line[data-i][data-main] .plate-bar .plate-dot </g></g></g>
        .plate-axis  .plate-note-text  .plate-guide  .plate-at
      </svg>
      <input class="plate-probe" type="range" aria-label="Read values" aria-valuetext="{readingText}">
    </div>
    <p class="plate-reading" aria-hidden="true" style="--lines:n">
    <p class="plate-caption">
    <div class="plate-controls"><label class="plate-control"><span>name</span><input type="range" data-param="{id}" style="--at:40%"><output>12</output></label></div>
    <div class="visually-hidden plate-values"><table><caption>…
  </div>
  <div class="plate-foot"><span class="plate-from">…</span><span class="plate-tools" role="group" aria-label="Plate tools"> Reset · Source · Image </span></div>
</div>
```

- The clay mark is drawn last, so it lies on top. The key keeps the author's order.
- Pattern and clip ids come from `useId`, with anything outside `[a-zA-Z0-9_-]` removed.
- `IconButton` replaces the board's plain buttons. The class `icon-button` and the 32px size stay.
- All text from a plate is a React child. No `dangerouslySetInnerHTML`, except the two drawings through the existing `Ornament`.

### 4.4 States

| State | When | What is shown |
| --- | --- | --- |
| Drawing | The fence is open | `.plate-wait`: `loop-drafting`, *Drawing a plate…*, `role="status"`, 16:9 |
| Correcting | Closed, `problems`, and live or `onFix` is running | The same with *Correcting the plate…* |
| Drawn | `plate` | §4.1 |
| Failed | Closed, `problems`, not live | `.plate-failed`: `spot-misprint`, *failed* or *failedOwn*, the button if `onFix`, *What to fix* with the reasons and the source |
| Later | `later` | *newer* or *laterType*, then the source, read-only |
| Source | *Show source* | The title stays. A field with `formatSource(source)`; read-only without `onSource`. Under it the checker's reasons, `role="status"` |
| Loading | The plate's code isn't there yet | The drawing state's box, empty |

A failed plate on the sheet or in the notebook shows its source in the editable field inside *What to fix*, so the reader can mend it by hand. The drawing returns when the source passes.

### 4.5 Input

| Input | Result |
| --- | --- |
| Point at the drawing | The nearest stop is read: guide, open dots, reading line. A bar or a group gets a band |
| Leave with the mouse | The reading clears, unless the drawing has the focus |
| Touch | A tap or a sideways drag reads and the reading stays. Vertical scrolling still works (`touch-action: pan-y`) |
| Tab to the drawing | The hidden range has the focus, its ring is drawn around the stage and a value is read |
| ← → ↑ ↓, Home, End | Next stop, first, last. A function plate moves 4 samples a press |
| Esc in the drawing | Clears the reading and stops there. A second Esc goes to the pane |
| Slider | Arrow keys move one step. Page Up and Page Down are the browser's |
| Reset | Glides back over `--dur-3`. Hidden, with its room kept, when there is nothing to reset |
| Show source | Swaps the body, `aria-pressed`. Focus stays on the button |
| Alt + Shift + ↑ ↓ | Moves the block, as everywhere in the list, also from inside the plate |
| Ctrl/⌘ + Z | The pane's undo. In the source field it is still the pane's, as for its other fields |

Every target is at least 32px, and 44px high on touch for the slider row. Order of focus: drawing, sliders, page buttons, tools.

**Screen reader.** The figure's name is the title. The drawing is one control, *Read values*, whose value text is the reading line. The hidden table follows, at most 60 rows. Nothing is announced while a slider moves except the slider itself.

## 5. Flows

### 5.1 A plate arrives

1. `readBlocks` meets the opening line and emits `{ kind: 'plate', closed: false }`. Its key is the line's number, so it stays the same element until the end.
2. `StudyResponse` loads `Plate` with `React.lazy`. The import starts at the opening line, so the code is usually there when the fence closes.
3. The fence closes. `readPlate` runs once. The width is measured, `layout` runs, React draws. `data-print` is set if live, and removed after the run.
4. The box takes its real height in that same frame.

### 5.2 A slider moves

`input` event → write the position into the ref → for each curve `path.setAttribute('d', scene.curve(i, positions))` → the slider's `--at` and its `output` → the reading line, if shown. On `change`: refresh the hidden table, call `onMove`.

Two traps. **First**, a re-render during or after a drag must draw from the ref, not from the source, or the curves jump back. **Second**, the host writes the new source, which comes back as a prop: it must not reset the ref, replay the print or lose the focus.

### 5.3 The correction

```
requestReply
  wrap the sheet's sink: remember the last non-empty ops it was given
  answer = runReply(…)
  if R18 allows nothing: return answer
  failed = failedPlates(answer, sources), then those of each remembered op's text
  if none: return answer
  onSettled(answer)                         → the session now treats Stop as "done" (R20)
  fixed = requestCorrection(timed, …)       → any error but an abort: record 'uncorrected', return answer
  sheet.write(ops with replaced fences, sources)
  record { state: 'corrected', count, total } or 'uncorrected'
  return answer with replaced fences
```

`sheet.write` draws the whole reply again from the sheet it started with, so writing twice is safe as long as `end()` hasn't been called. `chatSession` calls it after `requestReply` returns.

`chatSession` runs an automatic highlight only if every receipt is a read or a highlight. R18 means no correction happens in such a turn. Keep a test for that.

### 5.4 Show me

1. The button sits right after *Ask* in the selection popover, with the `Plate` icon.
2. It does what *Ask* does, then `chat.ask('figure')`.
3. `ChatPanel` sees it once its chat is loaded. If AI may read this paper, the composer is empty, nothing is pending and no revision is open, it sends `showQuestion` with the attachment. If not, it fills the composer and focuses it, without replacing words that are there.
4. It is hidden when *Ask* is, and when no AI is set up it leads where *Ask* leads.

## 6. Budgets

| What | Limit | Now or measured in the reference |
| --- | --- | --- |
| First-load JavaScript | 766,464 B, the guard in `tests/phase6Pwa.test.ts` | 766,354 B before this phase: **110 B free** |
| Plate chunk, JavaScript | ◆ 18 KB gzip (plan: 26) | Core and image 12.3 KB |
| Plate CSS | 4.5 KB gzip | 3.9 KB |
| Sheet chunk | 14 KB gzip | 12.9 KB |
| First plate after its fence closes, code loaded | 50 ms | Read and lay out: 2.0 ms |
| One slider step, 5 curves × 241 points, script | 4 ms | 0.22 ms |
| PDF pages redrawn while dragging | 0 | – |
| React renders while dragging | 0 | – |
| Ten plates on a sheet | Off-screen ones aren't laid out | `content-visibility` |

**If the first load grows past the guard, stop and report the bytes.** Don't raise it. The usual cause is an import from a file that loads at startup, or a new shared chunk whose name the startup learns.

## 7. Rules for every work order

1. **Port, don't redesign.** The reference modules are tested. Keep names, order of checks and texts. If you find a mistake, fix it in the reference first, add a test to `check.mjs`, and say so.
2. **Tokens only.** No colour, duration or size outside the tokens. `phase16Tokens` and `phase15MotionTokens` check.
3. **Both languages, exact text** from [`copy/strings.md`](copy/strings.md).
4. **Three themes, reduced motion, forced colours, 420px wide.** Compare with the board.
5. **Don't touch** `android-port/`, `design/phase28–33/` or files of other work orders (§3.2).
6. **No network but the reader's AI service.** No test or tool calls a real one: use the mock service.
7. **No new dependency.**
8. **Small diffs.** Follow the code around you. Comments say why, in one line.
9. **Nothing speculative.** No option, prop or export without a caller in this phase.
10. **Don't commit to `main`, don't push**, don't raise a size guard, don't change the version number.

## 8. Tests

| File | WP | Covers |
| --- | --- | --- |
| `tests/phase34Copy.test.ts` | 0 | Every row of `strings.md` against `labels.ts` and `showMe.ts`; no `。` at the end; the same slots in both languages |
| `tests/phase34Guards.test.ts` | 0 | No `eval`, `new Function`, `fetch`, `innerHTML` under `core/plates` and `components/plates`; nothing outside the lazy path imports them; no `d3` |
| `tests/phase34Schema.test.ts` | 1 | All fixtures give the reference's result; 10,000 mutated plates; 20,000 random formulas; `withPositions`, `formatSource`, `summarise` |
| `tests/phase34Geometry.test.ts` | 1 | All scenes equal `reference/golden.json`; widths 280–900; ticks; reading; table |
| `tests/phase34Fences.test.ts` | 1 | Open, closed, longer fences, cites, recent plates |
| `tests/phase34Plate.test.tsx` | 2 | Every state of §4.4; one element from drawing to drawn; source view; no HTML from plate text |
| `tests/phase34Chart.test.tsx` | 3 | Four marks; gaps; key; reading by pointer and keys; table |
| `tests/phase34Function.test.tsx` | 4 | Sliders, Reset, render count while dragging, positions on all three hosts, undo |
| `tests/phase34Reply.test.ts` | 5 | Prompt, cites, history, correction in every case of R17–R21 |
| `tests/phase34Revision.test.tsx` | 6 | Replace one block, undo, proof with two drawings, the button |
| `tests/phase34Keep.test.tsx` | 7 | Show me, keep, image, export, backup round trip |

Run your own files while you work. Before you report, run everything, in parallel where you can:

```bash
npx tsc --noEmit
```

```bash
npx vitest run
```

```bash
node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs
```

```bash
npm run build
```

`phase6Pwa` builds the app itself, so don't run it beside `npm run build`.

## 9. Evidence

Each work order leaves `design/phase34/evidence/WPn/notes.md`, with:

- what was built, in five lines at most, and anything that differs from this brief;
- the numbers its *Accept* list asks for, with the command that gave them;
- results of the four commands in §8;
- first-load bytes and the plate chunk's size, before and after;
- open points, or *none*.

Screenshots go beside it as `subject--theme--lang.png`. Take them from the real app, with a paper made by `design/phase30/tools/make-papers.mjs`. Never commit a PDF.

## 10. Done

Phase 34 is done when all of this is true in the built app:

1. Selecting a passage and pressing *Show me* gives a plate that names its page. Pressing the page shows the passage.
2. The worked example draws. At sample size 50 both curves are narrower and the axis is the same.
3. "Add a curve for half the effect" replaces that plate only. Other blocks keep their DOM nodes, and sliders that still exist keep their positions.
4. A plate that cites a source nobody supplied says it is an illustration.
5. A broken plate causes exactly one more request. A stopped question causes none.
6. A kept plate survives Markdown export, backup, restore, sync and an older version of the app.
7. In greyscale every mark can still be told apart.
8. Everything works by keyboard and is readable with a screen reader.
9. Every budget in §6 holds.
10. The full test suite passes, and `design/STYLE_GUIDE.md` §10.21 describes what was built.
