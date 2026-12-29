# WP6 · Revising a plate

The composer identifies a single plate by its icon and title. Revised plates print over the previous marks of the same type. A reader's edit waits for approval with full drawings on both sides.
The sheet carries tuned parameters by id, even when a replacement omits the positions. A manual correction checks the latest source, preserves authorship and offers Undo change.
Chat remembers the last 60 moved plates in memory. Keep and Copy use their current positions. The stored answer changes only on correction.

## Checks

- Started with the 30-block test. With the incoming position omitted, the old slider initially jumped from 50 to 12. The final run kept 50, preserved the other 29 row nodes, drew the two previous paths and restored the exact earlier text in one undo. A second test moves the same block's slider while its replacement is on the way.
- `npx vitest run tests/phase34Revision.test.tsx` passed 9 tests. Also covers proof acceptance, cancellation, a failed side and removal, memory eviction, a saved correction in a reopened chat, single-request rejection, the 60 s deadline, stale source and abort.
- `npx tsc --noEmit`, `node --test design/phase34/reference/check.mjs design/phase32/reference/check.mjs` and `npm run build` passed. `npx vitest run` passed 4,277 tests in 300 files, 2 skipped, 23.67 s.
- First load stayed at 766,354 B. Vite gzip in kB, Plate JS 11.62 → 3.50 plus shared drawing 7.60 and labels 1.00, PlateProof 1.25, CSS 2.63 unchanged, schema 4.21 unchanged, StudyResult 3.77 → 3.79, DockPane 13.40 → 13.95. The first pass at 14.05 for DockPane led to moving revision handling alongside the lazy proof.

## Local production run

Used temporary variants of `electron43 design/phase34/tools/plate-check.cjs` with the generated paper from `node design/phase30/tools/make-papers.mjs /tmp/p34-paper`. All requests went to a loopback mock.

- Sent a sheet with one function block, clicked Revise with AI and returned a replacement adding a half-effect curve. Paused the real print animations at 200 ms to capture the ghost. The previous two marks are underneath. Used Undo change, edited the title, asked again and inspected the proof.
- At a 420 CSS px sheet width in light, sepia and dark themes, both drawings measured 323 px with scrollWidth 323 px. The proof's decorative corner marks extend 8 px outside its border within the sheet's margin. The Chinese composer shows the plate icon and title. The board supplies Before, After and Apply for drawings because the existing text-proof labels say Original, Suggested revision and Apply revision.
- Sent one invalid plate in chat and another on the sheet. The automatic correction also failed. Each manual button made exactly one request and restored its drawing, four requests total. Moved the chat slider to 50, switched to Translate, verified the chat had unmounted, and returned to AI with 50 still shown.
- Quit and restarted Electron using the same temporary persistent profile and loopback origin. The same message id reopened with the corrected plate and the original slider value of 12.

## Open points

None for WP6. Image export and the end-to-end Keep workflow are scheduled for WP7. No live model was used.
