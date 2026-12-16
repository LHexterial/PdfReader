# WP8 · Ghost cards, re-attaching files and cache notices

LibraryCardDrop handles PDF drops and the card menu picker, then hands matching metadata to WP6.
The WP9 search helper opens the requested page and rectangle. CacheNotices hosts the mismatch dialog after the palette closes and names evicted kept documents.
Component and storage tests cover the flows. Integrated Library screenshots and browser measurements await WP6.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Capture the Library evidence and measure CLS and hit targets | Deferred integrated evidence to the Architect | WP6 is absent on this branch. The sandbox also denied a local server for an isolated Firefox hit audit and the approval request failed. |

## Open questions

None.

## Contracts

- Both WP1 component props are unchanged. DeskRuntime still mounts CacheNotices once. It reads recents and reader actions, uses optional history and subscribes to onKeptEvicted. A Set deduplicates each emitted batch. Missing names come from readerStorage.getDocument.
- WP6 dispatches `lexipdf:open-ghost-file` with `detail.documentId`. The card listens on its closest .library-card for Files drags and ignores the WP7 collection type. DropZoneArt has no sheet. The hatch uses the kit fade and motionDuration(3), including immediate completion with reduced motion.
- WP4 reattachFile owns hashing and storage. A match calls onReattached(meta) with lastAnchor intact. WP6 owns openRecent(meta), which reads the newly stored bytes directly. WP8 adds no storage writes. WP1 owns eviction and coupled index deletion.
- WP9 receives FileToGoTarget and openFileToGo with the agreed optional callbacks. The picker handles change, cancel and a focus fallback. A search needing the idle host waits up to five seconds for it, covering App's three-second fallback. The same native dialog uses useModalDialog and onDialogBackdropClick locally or on the desk. Only explicit confirmation calls openFiles.
- All copy uses existing keys. No contract or translation changes.

## Sizes

| Asset | Before | After | Change |
| --- | ---: | ---: | ---: |
| Entry JS | 221,757 B | 221,757 B | 0 B |
| Entry CSS | 130,155 B | 130,155 B | 0 B |
| DeskRuntime | 2,252 B | 2,962 B | +710 B |
| Preloaded useHistoryStore | 3,248 B | 3,345 B | +97 B |

DeskRuntime is 1,472 B gzip. Its dynamic history hook import keeps the entry preload map at baseline and adds a namespace export to the existing history chunk. CORE_ASSETS unchanged after normalizing hashes, yes. All 49 paths match in order. No new precached chunks, worker, card CSS or ornaments.

No new card chunk is reachable in this branch's production build until WP6 or WP9 imports it. An in-memory Vite build with a temporary lazy import from WelcomeScreen emitted LibraryCardDrop JS at 5,886 B raw and 2,712 B gzip, CSS at 695 B raw and 338 B gzip, and shared CacheNotices at 1,202 B raw and 702 B gzip. Those estimates include a simulated loading path. Its entry JS was 222,026 B. Recheck the actual merged graph.

## Performance

No WP8 timing target. The drop signal mounts once across nested drag enters. No PDF canvas is involved.

## Layout shift

| Interaction | CLS total |
| --- | --- |
| Drop signal and hatch fade | Pending integrated browser measurement |
| Picker, mismatch dialog and toast | Pending integrated browser measurement |

The overlay is absolutely positioned. Tests verify mount and removal, the four crop marks, the accessible label and reduced-motion hand-off. jsdom does not measure layout.

## Tests

New tests in `tests/phase23Ghost.test.tsx`

- keeps one crop signal across nested file drags and ignores collection drags
- fades the hatch before handing the synced anchor to the card owner
- cancels a mismatch without opening or writing and opens as new only by choice
- routes the menu event by id and completes immediately with reduced motion
- reports storage errors without opening
- opens a search result at its normalized rectangle
- uses the desk host for search navigation and a persistent mismatch dialog
- keeps a search mismatch until the idle host mounts
- cleans up cancelled search pickers on cancel or focus return
- deduplicates ids per eviction and unsubscribes on unmount
- evicts unkept bytes first and names the oldest kept file from storage under pressure

No older tests changed. TypeScript and the production build passed. The requested four files passed 80 tests with seven missing-file guards skipped. The spacing audit reported 38 optical values and zero unmarked declarations. Contrast passed all 69 pairs.

## Temporary edits for evidence

None on disk. The sizing experiment added a lazy import through an in-memory Vite transform only. The attempted isolated hit audit used an in-memory fixture. Neither altered source files. Nothing was committed.

## Evidence index

Pending Architect capture after the WP6 merge

- `library-ghost--paper--en.png`, `library-ghost--paper--zh.png`, `library-ghost--dark--en.png`, `library-ghost--dark--zh.png` show the active ghost filter and cache usage.
- `ghost-drop--paper--en.png` and `ghost-drop--reduced.png` show the drop signal and reduced-motion state.
- `different-file--paper--en.png` shows the mismatch confirmation.
- `kept-evicted--paper--en.png` shows the named eviction notice.
- `library-ghost--board-vs-app.png` compares the board and merged app.
