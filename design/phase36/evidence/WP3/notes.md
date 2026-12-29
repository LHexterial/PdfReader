# Phase 36 WP3 · Editing links by hand

## Reader behaviour

Pressing a node on a study sheet or notebook page lists its links with two actions. *Cite selection* turns a dashed link solid, using the passage selected in the paper. *Remove link* deletes a link. Chat answers, sheets already kept, locked surfaces and replies still being written show no actions.

With no selection, or one from another paper, the plate says “Select a passage in this paper first.” The selection is the reader's last one in the open document. It stays usable after the highlight or lookup card closes, as with the AI panel's attachment button, so on a narrow screen the reader can put the sheet aside, select, and bring it back. The cited quote appears under the map at once. Changing document or window clears the selection.

After an edit, focus moves to the node details, so Ctrl+Z works although the pressed button has gone. The two buttons are described by the link they act on. The plate is marked as edited by the reader. No request is sent.

## Evidence stays with its link

[editLink](../../../../src/core/plates/editLink.ts) edits the original JSON by fence and link position, so parallel links and several plates in one block stay separate. The review of the first draft found three faults, each now covered by a test that failed before the fix:

- Adding a second passage from a page made an existing “p. 3” reference ambiguous. The other link turned dashed and its quote was lost. References to a page with one source are now tied to that source first.
- A leftover `[s2]` in the surrounding prose, which named nothing, became a citation of the new passage. Such ids are now dropped before the list grows.
- A source written over several lines was collapsed to one. It keeps its lines unless that would exceed the size limit.

A block that is only a map drops passages it no longer cites. In mixed text they stay, because other sentences may use them. Undo restores both text and passages.

## Checks

- [Four tests](../../../../tests/phase36Links.test.tsx) cover the cases above, another paper, the 64-passage limit, undo and redo on a sheet and in the notebook, and a workspace backup and restore.
- Electron 43 ran the production build in English (light) and Chinese (dark) at 1440 and 390 pixels, using a temporary variant of the [Phase 35 harness](../../../phase35/tools/review.cjs) with a generated PDF and local replies. In all four runs real pointer input selected text and cited it. Undo, redo, keeping, removal and undo in the notebook worked, and the stored page held the passage. The passage is filler text and doesn't support the claim.
- [Before](en-1440-before.png) · [In the notebook](en-1440-notebook.png) · [Narrow, Chinese](zh-CN-390-after.png)
- The full suite passed 4,380 tests in 311 files, with two skipped. Type checking and the production build passed.
- Not covered: sepia, touch selection on a device, a live screen reader and a real model.

## Sizes

Startup JS stayed at 766,416 B. The sum of Vite's rounded gzip JS sizes is 1.63 kB above WP2 and 5.42 kB above Phase 35 WP6, all three rebuilt the same way. The Phase 36 allowance is 6 kB, which leaves about 0.6 kB for linked words and guess first.
