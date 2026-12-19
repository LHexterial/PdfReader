# WP10 · Skim pass

Shift + S dims the active pane with the lamp's shade and leaves headings, first sentences, captions and the abstract lit.
Space and Page Down step through them in reading order across both columns and pages. Shift + Space and Page Up step back.
A click on a paragraph leaves skim there with the landing pulse. Esc, Shift + S and the chip's Read button leave without moving.
While skimming, the margin map marks each section whose heading crossed the reading line.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| No first-load growth after WP2 | +175 B (755,118 → 755,293 B on the branch) | Any real `SkimChip` body, even one importing only `useI18n`, makes Rolldown split a shared geometry module into its own preloaded chunk. Bisected with stub bodies. Inlining the constant did not help. `vite.config.ts` is frozen. Same cause and size class as WP9's +171 B. Within the phase allowance (guard 759,296 B) |
| `READING_LINE_RATIO` from the geometry module | Kept a local `READING_LINE_RATIO = 0.38` in `useSkimKeys.ts` | Importing it pulled the module into the split above. A test asserts both values are equal |
| R39 "a section's start page joins the set" | The set holds start pages. `MarginMap` draws one `--line` band per covered section, from its first page to the next section's | A single page tick was invisible on long papers. The band uses the map's existing page scale and the existing `covered` prop |
| `skim.off` in the chip's live region | The chip's own `role="status"` carries `skim.hint` / `skim.on` / `skim.noText`. `skim.off` goes to a body-level `aria-live="polite"` node with no role, removed 5 s later | The chip unmounts when skim ends, so its region cannot speak the last message. A second `role="status"` broke `phase24ShellWiring`'s single-status query |
| Evidence on the generated paper | Coverage captured on the local arXiv survey (`A-Survey-of-Large-Language-Models-2303.18223.pdf`) | Phase 15 outline inference finds no headings on `make-paper.mjs` output, so it has no sections to cover. Skim itself still lights its headings from the page layout |

## Approvals

None.

## Open questions

- The generated paper has no outline: the PDF has no bookmarks and Phase 15 inference returns zero items. Skim lights its headings through `planSkim`, but the margin map has no sections there. Engine left unchanged.
- The skim controller reads the outline once, when skim starts. If an inferred outline arrives during a pass, its sections count from the next pass.

## Contracts

Consumed WP1 `SkimLayer` / `SkimChip` props and the `skimView` seam, WP2's lamp gate and `endSkim` triggers, WP6 `planSkim`, `spanRects` and `extractAbstract`, and WP8's `peekPageDrawings` / `detectPageFigures` for captions. Also used `loadPageText`, `loadPageLayout`, `peekPageLayout`, `readerIdle`, `pageColumns`, `flattenSections`, `readingPosition`, `subscribeScrollActivity`, `isPaneScrolling`, `pauseAutoScroll`, `resolveAmbience` and `useOnceHint('skim')`. Added the optional `covered?: ReadonlySet<number>` prop to `MarginMap` (R39). `useColumnView` yields its keys to the skimming pane (R34). No other contracts changed.

## Sizes

First-load JS 755,118 → 755,293 B on the branch. Integrated with WP11 it's 756,638 B, against the 759,296 B guard. Entry CSS 132,025 → 132,025 B. CORE_ASSETS unchanged. The only preloaded addition is the 327 B gzip `skimView` seam chunk that WP1 created. The skim layer and chip load on first Shift + S.

| Lazy asset (integrated build) | Raw B | Node gzipSync B |
| --- | ---: | ---: |
| SkimLayer JS (plans, keys, coverage, session) | 10,598 | 4,598 |
| SkimLayer CSS (`skim.css`) | 834 | 387 |
| SkimChip JS | 999 | 538 |
| Total against the 6 kB cap | 12,431 | 5,523 |

## Performance

Measured in Electron 43 offscreen Chromium at 1440 × 900, 1×, on the generated 8-page paper at 216% and the 144-page survey. Draws are counted as writes to the `width` of canvases inside `.reader-scroll`, which both the render and the bitmap blit paths do.

| Interaction | PdfPage draws | Zoom | scrollTop | Canvas nodes |
| --- | ---: | --- | --- | --- |
| Shift + S on, page 3 | 0 | 2.1634 → 2.1634 | 3,467 → 3,467 | 6 → 6 |
| Shift + S on, then Shift + S off | 0 | unchanged | 3,575 → 3,575 | 8 → 8 |
| Esc | 0 | unchanged | 3,575 → 3,575 | 8 → 8 |
| Two Space steps | 4, both from a page scrolling into view | unchanged | 3,467 → 3,702 | 6 → 8 |
| Click a paragraph to leave | 0 | unchanged | 3,467 → 3,628, pulse shown | 12 → 12 |

The plan for each page is built after `readerIdle`, from cached text and layout. I didn't time the idle slices in the browser. WP6 recorded the per-page `planSkim` cost. Skim made no network requests: the resource list held only same-origin entries.

## Layout shift

| Interaction | Browser | Entries | CLS total |
| --- | --- | ---: | ---: |
| Shift + S on, then off | Chromium | 0 | 0 |
| Esc | Chromium | 0 | 0 |
| Space ×2, Shift + Space (separate probe) | Chromium | 0 | 0 |
| 20+ Space steps across pages 3–12 of the survey | Chromium | 0 | 0 |
| Click to leave at a paragraph | Chromium | 0 | 0 |

Observers counted entries with and without recent input. An earlier reading of 0.0011 came from theme and locale switches between two probes. A separate probe of the stepping alone recorded no entries.

## Tests

`tests/phase24Skim.test.tsx`, 11 tests:
- mask holes from the fixture plan: 2px padding, `rx` 3, one blur, the shade at the lamp's dim;
- stepping in reading order across columns and pages and back, and restarting from the reading line after a scroll;
- `READING_LINE_RATIO` equal to the geometry module's;
- the auto-scroll pause, and hand-pan blocked by `preventDefault`;
- leaving at the clicked paragraph with the landing marker, but not from a link or a text selection;
- Esc ends skim unless a dialog, peek card or text field has it, never calls `setPreferences`, plus source checks of the lamp gate and App's `endSkim` effect;
- coverage as headings cross the reading line, and the `MarginMap` bands;
- the chip: hint once, then `skim.on`, `skim.off` on leaving, `skim.noText` for a page without text;
- column view yielding its keys to the skimming pane.

No older tests changed. Typecheck and production build passed. Hit audit while skimming flagged only the existing 30 × 28 page-number field.

Full unflagged `npx vitest run` on the branch: runs 1 and 2 passed, 184 files and 2,269 tests each. Run 3 failed older UI tests under load (phase11Delights, phase5Ui, phase19, phase16, phase22, phase3). A control on the untouched WP9 merge base (13d34ee) behaved the same way: runs 1 and 2 passed 2,256 with 3 skips, run 3 failed phase11Delights, phase19SettingsAndThemes ×2, phase23Catalogue and phase24ShellWiring. WP12 records the integrated runs.

## Temporary edits for evidence

An isolated Vite server (repository config, never committed) exposed `readerActions` on `window.__lexipdf` through an in-memory transform of `App.tsx`. Electron 43 ran offscreen with a fresh profile per run. Files were opened through the existing file input. Preferences were switched with `setPreferences`, and forced colours were emulated with CDP. The canvas width hook and layout-shift observers were injected at runtime. No scripts, probes or PDFs committed.

## Evidence index

| Screenshot | State |
| --- | --- |
| skim-chip--sepia--en.png | First start: the chip, and the once hint as a toast |
| skim--sepia--en.png | After two steps |
| skim--paper--en.png | Paper |
| skim--dark--en.png | Dark |
| skim--paper--zh.png | Chinese chip labels |
| skim-double--paper--en.png | Two-page view, both pages shaded |
| skim-coverage--paper--en.png | Survey, scrolled back to page 1 with skim still on: bands for Overview (p. 4) and Resources of LLMs (p. 11) below the viewport mark |
| skim--reduced.png | Reduced motion: shade without the fade, steps jump |
| skim--hc.png | Forced colours: Canvas shade, lit text |
