# Hit-target audit and sizing rule (Phase 18)

**Measured:** 2026-12-09 on v0.8.0 (`phase17-layered-desk`), Paper theme, 1280 × 800, fine pointer, English.
**How:** `tools/hit-audit.js` run in the dev server on the reading view, the ⋯ menu and every Settings pane. It lists every control whose box is under 32px in either direction. Coarse-pointer (touch) layouts already enforce 44px and were not re-measured.

## The rule (proposed addition to style guide §4.4 and §11)

| | Fine pointer (mouse, trackpad) | Coarse pointer (touch) |
| --- | --- | --- |
| **Hit area**, every control | **≥ 32 × 32** | ≥ 44 × 44 (unchanged) |
| Visual size, icon buttons | 28 minimum; 32 in bars | unchanged |
| Visual size, close and remove buttons | **24 minimum** (glyph 14), never 18 | 32 |
| Visual height, text buttons and segmented options | **32 minimum** (dialogs and panels); 39 for primary | 44 |
| Checkboxes and radios | 16 visual; the **whole label** is the hit area, ≥ 32 tall | 44 |
| Text fields | 32 tall minimum | 44 |
| Gap between neighbouring hit areas | ≥ 0 (they may touch, never overlap) | 8 |

32 is the size of the top-bar buttons, which nobody has trouble with; WCAG 2.2 SC 2.5.8 asks for 24 at AA, so this rule clears AA with room to spare and keeps the 4px grid.

**Visual size and hit size are separate.** Where a smaller look is right (a dense page pill, a tab's close button), keep the look and extend the hit area with an invisible pseudo-element (the `.hit` utility in `tokens/hit-targets.next.css`). Where the control is simply cramped (settings segments at 25px, a 13px checkbox), make it bigger.

## Findings

Priority: **P1** used constantly or easy to mis-hit with a costly result; **P2** used often; **P3** consistency.

| # | Control | Where (code) | Measured | Proposal: visual / hit | P |
| --- | --- | --- | --- | --- | --- |
| 1 | Close button on a document tab | `annotations.css:614` `.document-tab-close` | **18 × 18**, 11px glyph | 24 / 32, glyph 14 | P1 |
| 2 | Tab-bar actions: open PDF (+), reading desk | `annotations.css:620` `.document-tabs-actions .icon-button` | **24 × 24** | 28 / 32 | P1 |
| 3 | Selection popover tools (note, colour, translate) | `annotations.css:238-239` | **21 × 26**, 26 × 26 | 28 / 32 | P1 |
| 4 | Settings segmented options (language, motion, bar, lamp…) | `.segments` inside Settings | **~194 × 25** | 32 tall | P1 |
| 5 | Checkbox, Backup & sync (auto-sync on launch); also the four in Translation settings | `WorkspaceCloudSync.tsx:160`, `TranslationSettingsModal.tsx:96-119` | **13 × 13** | 16 visual; label row ≥ 32 is the target | P1 |
| 6 | Outline row edit buttons (rename, delete) | `LeftSidebar.css:65` | **21 × 24** | 28 / 32 | P2 |
| 7 | Outline filter field | sidebar Outline tab | 208 × **20** | 32 tall | P2 |
| 8 | Page pill: previous, next, bookmark, zoom − / + | `app.css:310` `.page-pill .icon-button` | 28 × 28, shown on hover | keep 28 / hit 32 | P2 |
| 9 | Settings close | `.settings-close` | 28–29 | 32 | P2 |
| 10 | Backup & sync buttons (Sync now, Test connection, Save) | Settings › Backup & sync | 28 tall | 32 | P2 |
| 11 | Annotation colour buttons in the pill's colour popover | `annotations.css:194` | 26 × 26, 12px dot | 32, 16px dot | P2 |
| 12 | Note colour buttons | `annotations.css:302` | 25 × 25 | 28 / 32 | P2 |
| 13 | Study card header buttons | `annotations.css:338` | 24 × 24 | 28 / 32 | P2 |
| 14 | Tool-mode banner buttons ("Done") | `app.css:595` | 24 tall | 32 | P2 |
| 15 | Translation history buttons | `app.css:1455` | 26 tall | 32 | P3 |
| 16 | Inspector tabs and Lookup / Page bilingual segments | `.segments button` | 29 tall | 32 | P3 |
| 17 | Translation settings (inspector) | icon button | 28 × 27 | 32 | P3 |
| 18 | Toast Undo | `annotations.css:839` | 28 tall | 32 | P3 |
| 19 | Native-import banner and update toast buttons | `annotations.css:427`, `:805` | 26 tall | 32 | P3 |
| 20 | ⋯ menu rows | `.menu` rows | 31 tall | 32 (the spec value) | P3 |
| 21 | Wordmark (sidebar toggle in the desk view) | `.wordmark` | 34 × 30 | 32 tall | P3 |

### Notes

- **Hidden-until-hover controls** (tab close, recent remove, page arrows) keep their hit area while invisible. That is fine for the page arrows (hover reveals them before any click) but a click on an invisible **close** is a costly mistake. Proposal: inactive tabs show their close button at 0 opacity *and* `pointer-events: none` until the tab is hovered or focused; recover from slips with the existing Undo toast.
- **Overflow:** the tab bar and page pill are 31–34px tall. A 32px hit area fits; check that no ancestor has `overflow: hidden` that would clip the pseudo-element, and that a hit area never covers the neighbouring tab's.
- **Pseudo-element:** `.icon-button[aria-pressed]::after` already draws the clay "on" bar, so the hit extension uses `::before`. Elements that already use `::before` (none of the 21 above) would need a wrapper instead.
- **No visual change to the PDF or to layout density** except rows 4, 5, 7, 10 and 14, which grow by 3–12px. The settings dialog has room: its panes scroll.

## Before and after

The review board (`mockups/`, section "Hit targets") shows rows 1–5 at 3× with the current box, the proposed visual box and the dashed 32px hit area, in all three themes.
