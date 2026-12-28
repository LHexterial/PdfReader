# Phase 34 · Plates · design kit and work package

Charts, and curves with sliders, that LexiPDF draws from AI answers. This folder holds the design, a tested reference and the work orders. Nothing in `src/` has been changed. The plan is [`plans/34-phase34-plates.md`](../../plans/34-phase34-plates.md).

| You are | Start with |
| --- | --- |
| The owner | [`delegation.md`](delegation.md): decisions, order, prompts |
| An agent | [`brief.md`](brief.md), then your part of [`work-orders.md`](work-orders.md) |
| Looking for a file | [`ASSETS.md`](ASSETS.md), [`manifest.json`](manifest.json) |

## Look at it

Serve the repository's root, then open <http://127.0.0.1:5299/design/phase34/mockups/index.html>. Any free port works.

```bash
python3 -m http.server 5299 --bind 127.0.0.1
```

The board has eight scenes: function plate, charts, awkward data, states, revised, where it stands, saved image, art. Its bar switches theme, language, *Slow ×4* and reduced motion. The plates are live: the board runs the reference code.

## Check it

```bash
node --test design/phase34/reference/check.mjs
```

```bash
electron43 design/phase34/tools/shots.cjs /tmp/plates
```

`shots.cjs` photographs every scene and reports text under 12px, contrast under 4.5:1 (3:1 for marks), overlapping labels, small or unnamed controls, and sliders, readings or Reset that don't do their work. It stops by itself after 45 s. `THEMES`, `LANG_UI`, `WIDTH`, `MEDIA` and `ACT` choose what it shows, so several runs can go side by side.

## Contents

```
design/phase34/
├── delegation.md  brief.md  work-orders.md      for the owner · for every agent · one part each
├── ASSETS.md  manifest.json                     every asset and where it goes
├── style-guide-addition.md                      proposed §10.21
├── copy/strings.md                              every string, English and Chinese
├── reference/                                   tested code to port
│   ├── schema.mjs  geometry.mjs  marks.mjs      format · scene · dashes, hatches, points
│   ├── fences.mjs  instructions.mjs  image.mjs  fences in text · what the AI is told · saved image
│   └── check.mjs  fixtures.mjs  golden.json     18 tests · 37 plates · expected scenes
├── components/phase34.next.css                  styles
├── motion/spec.md  phase34.next.css             every motion
├── assets/artwork/                              two drawings
├── assets/glyphs/  assets/patterns/             anatomy and marks, generated for reading
├── mockups/                                     the board; plate.js is the DOM contract
├── tools/shots.cjs  build-specimens.mjs         check and photograph · write the two reference drawings
└── evidence/                                    each agent's notes and screenshots
```

Formulas are read by [`design/phase32/reference/expr.mjs`](../phase32/reference/expr.mjs), which Phase 34 uses unchanged.

## Where the look comes from

The plate is a print in a book: the double rule of the app's title pages, serif title, hairline, source line. Hatching and dashes come from the engraved drawings the app already has. There is no new colour: greys and one clay mark.
