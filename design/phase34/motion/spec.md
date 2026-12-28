# Phase 34 motion

Styles: [phase34.next.css](phase34.next.css). Tokens come from `src/styles/motion.css`. See each one on the [board](../mockups/index.html), where *Slow* runs them at a quarter of the speed.

| Moment | What moves | Time and easing | Reduced motion |
| --- | --- | --- | --- |
| Plate on its way | `loop-drafting`: axes with one line being written | existing `m-loop-write` | Still drawing |
| Plate printed | The double rule draws from the left. Title, key, sliders and foot fade in | `--dur-3`, enter | Appears |
| … its lines | Uncovered from left to right, 3 staggers apart | `--dur-4`, standard | Appears |
| … its bars | Grow from the zero line, at most 8 staggers | `--dur-3`, enter | Appears |
| … dots, areas, notes | Fade in once the lines are there | `--dur-3` after `--dur-4`, enter | Appears |
| Pointing at a value | The rule follows the pointer in the same frame. Only its coming and going fades | `--dur-1`, standard | Swap |
| Slider moves | Path data only, in the same frame. The hand is the easing | none | Same |
| Reset | The sliders and curves glide back to the author's values | `--dur-3`, cubic out, from script | Jumps |
| Plate revised | The old lines stay as a dashed pencil ghost while the new ones are plotted over them. Then the ghost fades | `--dur-4`, after 2 × `--dur-4` | Swap |
| Drawing ↔ source | The body fades in | `--dur-2`, enter | Swap |

## Rules

1. **A plate plays once, and only when it arrives.** `data-print` is set when a fence closes while its reply is still being written. A plate that was there when the view opened never plays, nor does one that scrolls back into view, changes width or is moved.
2. **Lines are uncovered, never drawn with a dash offset.** The dash is what tells one line from another.
3. **A bar grows from zero.** Never from its middle and never from the top.
4. **Nothing below the plate moves more than once.** The drafting state holds a 16:9 space, and the plate takes its real height in one step.
5. **A slider animates nothing.** No transition on `d`, on the thumb or on the number.
6. **Every motion can be interrupted.** Touching a slider during Reset stops the glide where it is and follows the hand.
7. **Reduced motion** is checked in CSS for the styles and in script for Reset and the ghost.
