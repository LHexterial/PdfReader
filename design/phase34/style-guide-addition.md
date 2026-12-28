# Proposed §10.21 · Plates

WP8 moves this into `design/STYLE_GUIDE.md`, corrected to what was built, and removes the sentence "Plates join this section with Phase 34" from §10.20.

- **A plate is printed.** A 3px double rule above, serif title, drawing, source line, hairline below. No card, shadow or tint.
- **Clay means "this one".** At most one line, series or bar per plate is clay. A slider is graphite, because clay belongs to the line it moves.
- **Marks differ without colour.** Lines by dash and weight, bars by hatching, points by shape, always by name too. The order is fixed (`src/core/plates/marks.ts`): a mark's place picks its look, never its value.
- **Text is text colour.** Never a mark's own ink. 12px at every width, because one unit of the drawing is one pixel.
- **The axis holds still.** It is fixed from every slider's ends, so the curves move and the scale doesn't. It ends on a labelled tick.
- **Bars and areas start at zero.** There are no pie charts, 3D charts or second value axes.
- **A value is read in a line of text** under the drawing, never in a floating box. Its room is always kept. It works by pointer, touch and keyboard.
- **Every plate says where it came from.** *Drawn by AI from p. 6* needs an excerpt the model was given. Everything else is *Illustration by AI, with example values*. The saved image says the same.
- **Missing is said.** A gap in a line, a short dash in place of a bar, *Not reported* in words. Never zero.
- **A plate that can't be drawn says so** beside `spot-misprint`, with the reasons folded away. Half a plate is never shown.
- **Three tools, always in the same places**: Reset values, Show source, Save as image. Reset keeps its room while there is nothing to reset.

## Rows for §12.2

Copy the table in [motion/spec.md](motion/spec.md) under **Phase 34 rows.**

## Rows for §13.5

| English | 简体中文 | Note |
| --- | --- | --- |
| Plate | 图版 | A figure LexiPDF draws. *Figure* 图表 is the paper's own |
| Show me | 画给我看 | Never *Visualize* or *Generate chart* |

## Row for §9.3

| `spot-misprint` | A plate printed out of register, its registration mark in clay | A plate that can't be drawn |
