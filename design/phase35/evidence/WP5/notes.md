# WP5 · Keyboard access, larger drawings and revision motion

## Interaction

- Tab enters a flowchart once. Forward and back follow the layout direction, including right-to-left and bottom-to-top charts. The other two arrow keys switch between branches. Home and End go to the ends of the outline. Page Up and Page Down step through that outline, including disconnected nodes. Enter or Space on a cited step opens its first supplied source.
- Each step describes its destinations through a linked ordered list. The list includes decisions, ends, page numbers, arrow labels and dashed connections. The same rendering serves Mermaid flowcharts. A captioned SVG uses its caption as the accessible description.
- Larger opens a native modal for diagrams. It measures available space again, so a left-to-right chart can return to its requested direction above 520 px. Flows use up to 1.5× scale when room permits. SVG illustrations can grow to twice their viewBox width. Escape returns focus to the opener. The enlarged instance leaves the original revision handler intact.
- Entrance timing follows the arrows with a maximum delay of eight stagger intervals. During a sheet revision, matching IDs move from their previous locations. New and removed nodes fade. Removed shapes are hidden from assistive technology. Undo and reduced motion skip the effect.

## Checks

The [WP5 tests](../../../../tests/phase35Wp5.test.tsx) include a sheet revision which inserts a step after the pilot and removes it again. They check retained order, movement offsets, ghost cleanup, undo, reduced motion, keyboard source activation, modal focus return and both languages. They check accessible markup, without a live screen-reader session.

Electron 43 ran the production build with a generated PDF, a loopback reply and focus emulation. At 1440 × 900 the dialog measured 960 px across. Enter opened the dialog, Tab reached the first step, Right moved to the decision and Escape restored focus to Larger. The focus fill and ink outline leave only the main step outlined in clay. Both SVG dialogs enlarged the 320-unit sample to 640 px.

| Drawing | English, light | Chinese, dark |
| --- | --- | --- |
| Decision focused | [View](wp5-flow-en.png) | [查看](wp5-flow-zh.png) |
| Radius | [View](wp5-svg-en.png) | [查看](wp5-svg-zh.png) |

The production build including TypeScript passed. Startup stayed at 766,416 bytes. Dedicated flow chunks including Dagre measure 17.79 and 2.32 kB gzip, 20.11 kB combined against 22 kB. Shared code is separate. Plate measures 6.16 kB, schema 7.35 kB and shared drawing JS 8.37 kB. These figures include pending SVG refinements in the working tree. The final review should also consider the overall increase across shared chunks.

No external model requests were made. The full phase-wide display matrix and upgrade review belong to WP6.

The full working-tree run passed 4,359 tests across 307 files with two skips. The [layout benchmark](../../tools/flow-bench.mjs) ran with 40 nodes and 60 arrows. Across 20 warm runs per fixture, the maximum was 12.1 ms for four-step links and 25.4 ms for twelve-step links. Both stayed below 30 ms.
