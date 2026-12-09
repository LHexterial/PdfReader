# Phase 17 design kit: "layered desk"

These are the visual assets for [the Phase 17 proposal](../../plans/17-phase17-motion-buffers-and-toolbar.md), prepared for review before any implementation.
Nothing here is imported by the app. No file under `src/`, `public/` or `tests/` was changed.

## The idea in one line

The window is the desk frame. The reading area is a lighter desk surface set into it. Paper sits on the desk, and tools float above the paper.
One light, from above: raised things have a light top edge and cast shadows down, and recessed wells are dark along the top.
The active buffer tab is part of the desk surface itself, so the current document and the reading area read as one object.

![The five layers](assets/layers-diagram.svg)

## What's here and where it goes

| Path | What it is | Used by |
| --- | --- | --- |
| `tokens/depth.next.css` | All new tokens: frame, desk top light and vignette, sheet, float (glass), modal, wells, four elevations plus a page shadow, the pressed toggle, accent material, keycaps, scroll shade. Light, sepia and dark, with high-contrast, reduced-transparency and forced-colors fallbacks. Scoped to `[data-depth="next"]` so it overlays today's tokens. | PR A: fold into `src/styles/tokens.css` and drop the attribute |
| `tools/contrast-depth.mjs` | Contrast check for 45 pairs (text on the frame, wells, sheets and floats; the pressed toggle's icon and clay bar; labels on the accent button). All pass. Run `node design/phase17/tools/contrast-depth.mjs`; it exits 1 on any failure. | PR A: merge into `tests/phase16Contrast.test.ts` |
| `mockups/` | The review board: depth model and elevation ladder, materials, toggle states, three buffer-bar options, three full 1280 × 800 screens, toolbar edit mode, 20 detail specimens, illustrations and icons. Chinese and English. | Design review |
| `assets/layers-diagram.svg` | Exploded view of the five layers. Rebuild with `python3 design/phase17/tools/build-layers-diagram.py`. | The proposal, this README |
| `assets/illustrations/` | Five empty states: outline, bookmarks, search, notes, open documents. 160 × 120, 1.5px line, `currentColor` plus `--illus-paper`, `--illus-accent` and `--illus-shadow`, so they follow the theme when inlined. | PR D |
| `assets/icons/` | Buffers (sheet stack), mini page and its active variant (clay corner via `--icon-accent`), customize toolbar, drag grip, add to toolbar, resize handle, and the small menu switch (on and off). 24 grid, 1.75 stroke, the same spec as the Phase 16 icons. | PRs B, C, E |
| `assets/textures/` | Frame grain for light and sepia, and a light-speck version for dark. 180px tiles, to be inlined as data-URI tokens. | PR A |

## Opening the review board

The board links the real `src/styles/tokens.css` and the locally installed fonts, so serve the **repository root**:

```bash
python3 -m http.server 5299 --bind 127.0.0.1
```

Then open `http://127.0.0.1:5299/design/phase17/mockups/`. It makes no network requests.

- `?lang=en` switches to English (the toggle in the header does the same).
- `?frame=N&scale=S` shows one window frame alone, at scale S (0-based, in page order). For example, `?frame=0&scale=2` shows the connected buffer tabs at double size.
  Frames 0–5 are the buffer options, 6–8 the light, sepia and dark screens, and 9 the toolbar edit mode.

In the Claude desktop app, the same server is saved as `phase17-board` in `.claude/launch.json`.

## Notes for implementation

- `--desk` keeps its Phase 16 value in every theme, so the theme color, the manifest and every existing contrast pair stay as they are. The frame is the new, darker tone around it.
- The desk's light is a vertical gradient from `--desk-top` to `--desk`. The active tab is painted `--desk-top`, which is what makes the join seamless. Keep the two in step if either changes.
- On the frame, tertiary text must use `--frame-ink-soft`: `--quiet` only reaches 4.1:1 there.
- Never animate `box-shadow` or `backdrop-filter`. To change elevation, fade a pseudo-element that carries the higher shadow.
- Glass is for small L3 floats only, never for the frame, the desk or a scrolling container.
