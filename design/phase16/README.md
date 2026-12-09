# Phase 16 design kit (prepared ahead of Phase 16)

These are the visual assets and design resources for [Phase 16](../../plans/16-phase16-visual-redesign.md), prepared while Phase 15 is still open.
Nothing here is imported by the app, and no file under `src/`, `public/` or `tests/` was changed, so Phase 15 can land without conflicts.
Each PR copies or moves its piece when it starts.

## What's here and where it goes

| Path | What it is | Used by |
| --- | --- | --- |
| `tokens/tokens.next.css` | Warm grey (11) and clay (9) ramps. Semantic tokens for light, sepia and dark. Radius, spacing, type scale, elevation and layout constants. Every rule is scoped to `[data-design="next"]`, so it overlays the Phase 15 tokens without replacing them. | **PR A**: append to `src/styles/tokens.css`, then set `data-design="next"` on `.app-shell` when the URL has `?design=next` |
| `details.md` | The refinement spec: 41 small decisions (hairlines, desk grain, CJK-aware line breaks, focus ring, tooltip warm-up, undo toasts, loading rhythm, high-contrast mode…), each with its token, owning PR and check. | PRs A–I |
| `tools/contrast.mjs` | Contrast matrix: 221 pairs across 3 themes, their `prefers-contrast: more` variants, and 4 paper modes, all passing. Run `node design/phase16/tools/contrast.mjs`; it exits 1 on any failure. | **PR A**: becomes `tests/phase16Contrast.test.ts` (same `PAIRS` list in `it.each`) |
| `tokens/contrast-report.md` | The current matrix as a table. Regenerate with `--md`. | Design review |
| `brand/src/*.svg` | Logo masters: tile, dark tile, bare glyph, small-size favicon, maskable, and Android foreground, background and monochrome layers. All are generated from one definition by `brand/src/build-svgs.sh`. | **PR G** |
| `brand/out/` | 28 rendered PNGs plus Android XML, built by `brand/render.sh` (needs `rsvg-convert`). `out/public/**` maps to `public/**`; `out/android/**` maps to Android `res/`. | **PR G** |
| `brand/manifest.next.json` | The `manifest.webmanifest` fields that change: colors, and maskable icons split out from `any`. | **PR G**, `phase6Pwa.test.ts` |
| `icons/icons.mjs` | The 12 concept icons and 4 state-morph icons, as lucide IconNode data (24 grid, stroke 1.75). | **PR G** |
| `icons/svg/` | Generated standalone SVGs: 12 icons and 9 morph states. | Docs, Android |
| `icons/LexiIcons.tsx` | Generated `createLucideIcon` components, typechecked against the installed lucide-react. | **PR G**: move to `src/components/icons/index.ts` |
| `mockups/index.html` | The §3 design review board: token foundations, a *Details* gallery of 19 live demos (`details.js`/`details.css`), the icon sheet with clickable morphs, the logo, and every key screen in light (or sepia) and dark, in Chinese and English. | **§3 review** |
| `copy.md` | New zh-CN and en strings: time-of-day greetings, input, settings, the "what's new" card. | PRs C, E, F, I |

## Opening the review board

The board loads scripts relative to itself, so serve the folder instead of opening the file directly:

```bash
python3 -m http.server 5199 --bind 127.0.0.1 --directory design/phase16
```

Then open `http://localhost:5199/mockups/`. Its toggles switch the language and switch the first frame of each pair between ivory and sepia.
One screen at native size is a link away (`screen=` takes `welcome`, `welcome-empty`, `reader-open`, `reader-rail`, `menu`, `palette`, `inspector`, `settings` or `mobile`):
`mockups/index.html?screen=inspector&theme=dark&lang=en`, and for mobile add `&variant=drawer`.
In the Claude desktop app, the same server is saved as `phase16-board` in `.claude/launch.json`.

Screens map to the §3 list like this. Welcome comes with and without recent documents (the empty one also shows the drag-over state). The reader comes with the sidebar expanded (plus a link-peek card) and collapsed to the rail (plus the selection popover). Then the "⋯" menu with a tooltip and an undo toast, the command palette (§2.8), the inspector with a lookup and a streaming AI answer, the unified settings dialog, and 375 px mobile (reading, and the lookup drawer).

## Regenerating

```bash
node design/phase16/icons/build.mjs          # icons.mjs → svg/, LexiIcons.tsx
node design/phase16/mockups/build-icons.mjs  # refresh the board's icon bundle
design/phase16/brand/render.sh               # logo SVGs → PNGs + Android res
node design/phase16/tools/contrast.mjs --md > design/phase16/tokens/contrast-report.md
```

## Where this departs from the plan, and why

- **`--primary` stays at the plan's `#b4573a`**: white text on it measures 4.81:1, which passes. Hover is `#9d4a30` (6.6:1).
- **New tokens the plan didn't name**: `--focus-ring`, `--shadow-2` and `--shadow-3`, `--scrim-dialog`, `--theme-wipe` (the Phase 11 theme-spread color), plus layout constants (`--rail-width`, `--sidebar-width`, `--topbar-height-next`, `--inspector-gap`, `--welcome-width`, `--settings-width`).
- **Reading markers and ribbons** are re-tinted from indigo to clay for each paper mode and still clear 4.3:1. Annotation colors, search yellows and light-mode `--paper` are untouched.
- **Logo**: the first sketch (a page with a mark outside its edge) read as a phone with a side button. The final mark adds a folded corner and moves the clay mark inside the right margin. A simplified `favicon.svg`, with two heavier lines, stays legible at 16 px.
- **Chinese greetings carry phrase breaks**: `text-wrap: balance` alone splits Chinese words, so the strings mark phrase boundaries (zero-width spaces in `zh-CN.ts`, shown as `<wbr>` in `copy.md`) and the greeting uses `word-break: keep-all`.
- **High-contrast mode is part of the token set**, checked like the default themes. It also caught a real gap: input borders needed 0.6 opacity, not 0.5, to reach 3:1.
- **Region recognition** gets its own icon (a scan frame with a T), so `Sparkles` stays reserved for AI content, per Phase 15 §2.8.

## For the §3 review to decide

1. Floating annotation pill at the bottom (shown) or ghost buttons in the top bar.
2. Keep Newsreader, or compare Source Serif 4 (it would have to be OFL and add no main-bundle weight).
3. The small clay bar before the welcome greeting: keep it as a quiet echo of the logo mark, or drop it to save accent.
4. Information density after the type scale steps up (the minimum is now 12 px), especially the 375 px toolbar.
5. Sepia retune: the board's toggle shows it next to dark.
6. Desk grain strength: it should be felt, not seen. Check it on a real screen, not in screenshots.
7. Undo-instead-of-confirm (details.md §3.5): agree which actions stay behind a confirm dialog.

Record the outcomes in `resolutions/16-phase16-resolution.md` under "设计决定" before PR C starts.
