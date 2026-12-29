# Phase 35 · Diagrams: flowcharts, Mermaid text and SVG

Revision 2 · [Overview](32-37-ai-workspace.md) · Six packages · Needs Phase 34

**2026-12-29 · WP1–WP6 complete on `phase35-diagrams`.** [Flowchart measurements and production screenshots](../design/phase35/evidence/WP1/notes.md). [Mermaid corpus and production screenshots](../design/phase35/evidence/WP2/notes.md). [SVG corpus and browser checks](../design/phase35/evidence/WP3/notes.md). [SVG plates and 15-drawing trial](../design/phase35/evidence/WP4/notes.md). [Keyboard, enlargement and revision checks](../design/phase35/evidence/WP5/notes.md). [Phase review and compatibility checks](../design/phase35/evidence/WP6/notes.md).

## 1. What it does

- **Flowchart plate**: up to 40 steps and 60 arrows. Steps, decisions, ends, labels, dashed arrows. A step can carry a source and take the reader to it.
- **Mermaid text**: an ordinary ` ```mermaid ` flowchart is drawn as a LexiPDF flowchart. Other Mermaid diagrams stay as readable source text.
- **SVG illustration**: a simple scientific drawing (apparatus, geometry, anatomy of a method) made of basic shapes, in the app's own colours.
- All three can be revised, kept and saved as an image like any plate.

## 2. Interface

- Boxes with 4px corners, diamonds for decisions, round ends. One clay outline at most. Labels sit on their arrow with a paper-coloured edge.
- Arrows end on the diamond's sides, not on its box. The prototype shows the correction.
- A diagram never shrinks below 12px text. Past that it scrolls inside the plate, and *Larger* opens it across the sheet.
- Left-to-right diagrams turn top-to-bottom when there is less than 520px.
- By keyboard: Tab enters the diagram, arrow keys follow the arrows, Enter opens the page. A text outline is always available to screen readers.
- Mermaid colours are left out, and the source line says so.

## 3. Architecture

- [dagre](../design/phase32/evidence/research.md) computes positions; we draw. It loads with the first diagram, on the main thread: 40 nodes is small. If WP1 measures over 30 ms, lay out in a worker.
- `mermaid.ts` from [mermaid-lite.mjs](../design/phase32/reference/mermaid-lite.mjs). Anything it doesn't know returns nothing, and the source is shown. It never guesses.
- `svg.ts` parses with `DOMParser` and rebuilds React elements from an allowlist. The model's markup itself never reaches the page.

| SVG allowed | Refused |
| --- | --- |
| `svg g path line polyline polygon rect circle ellipse text tspan title desc defs marker` | `script style foreignObject image use a animate set filter iframe` and everything else |
| Geometry, `transform`, `opacity`, `stroke-width`, `stroke-dasharray`, `text-anchor`, local `marker-end` | `on*`, `style`, `class`, `href`, any `url()` that isn't a local marker |
| Colours by name: `ink muted line paper accent` mapped to tokens | Other colours become `muted` |

Limits: 40,000 characters, 400 elements, depth 8, `viewBox` required. One refused **element** rejects the drawing; a refused attribute is dropped.

WP3 implemented the allowlist after writing the corpus. It passed the offline Chromium checks. If it fails, show the SVG as an `<img>` from a data URL, where scripts don't run, and accept fixed colours.

## 4. Assets and motion

No new assets. Nodes fade in along the arrows, at most 8 staggers. On revision, nodes that keep their id move to their new place; others fade.

## 5. Budgets

Diagram chunk 22 KB gzip including dagre. Layout of 40 nodes and 60 arrows: 30 ms. SVG check: 10 ms at the limit.

## 6. Work packages

| WP | Work | Check |
| --- | --- | --- |
| 1 | Flow plate: layout, drawing, sources | 1, 40 and disconnected nodes; loops; self-arrows; long CJK labels |
| 2 | Mermaid subset | 30 real snippets from papers and documentation, each drawn correctly or shown as source |
| 3 | SVG allowlist, attack corpus first | Corpus below |
| 4 | SVG drawing in tokens, instructions for models | 15 drawings with the owner's services, same consent as the model test |
| 5 | Keyboard, outline, *Larger*, moving nodes on revision | Whole diagram usable without a pointer |
| 6 | Review | The overview's completion list |

## 7. Acceptance and tests

- The prototype's two flowcharts match in the app, in three themes.
- "Add a step after the pilot" changes the diagram and keeps the other nodes' order.
- No Mermaid text is ever drawn with an arrow missing. If it can't all be drawn, none is.
- SVG corpus: scripts, event handlers, `javascript:` links, external images and fonts, CSS imports, `foreignObject`, entity expansion, nested `svg`, namespace tricks, huge numbers, 10,000 elements. Zero requests, zero scripts, zero exceptions.

## 8. Risks and fallbacks

| Risk | Answer |
| --- | --- |
| Models draw poor SVG | Likely with small models. Prefer plates; ask for SVG only when nothing else fits. If WP4's drawings don't help readers, ship 35 without SVG |
| Readers expect all of Mermaid | Source stays readable and can be copied. Sequence diagrams are the first candidate to add |
| Dense graphs are unreadable | The limit is 40; the instruction asks for 12 or fewer |
