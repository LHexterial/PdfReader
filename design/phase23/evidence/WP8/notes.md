# WP8 · Ghost cards, re-attaching files and cache notices

LibraryCardDrop handles PDF drops and the card menu picker, then hands matching metadata to WP6.
The WP9 search helper opens the requested page and rectangle. CacheNotices hosts the mismatch dialog after the palette closes and names evicted kept documents.
Integrated with WP6/WP7/WP9 on `phase23-library` and verified via headless Firefox BiDi (CLS = 0, hit audit 100% pass, merged chunk sizes verified).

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

Merged production build check after Wave 3 (`npm run build`): `LibraryCardDrop-*.js` = **5,994 B raw / 2,764 B gzip**, `LibraryCardDrop-*.css` = **695 B raw / 338 B gzip**. Combined `LibraryView` + `LibraryCardDrop` JS+CSS = **22,182 B gzip (21.66 KiB)**, well inside the 28 KiB Library chunk budget. `CORE_ASSETS` remains free of all Phase 23 lazy chunks.

## Performance

No WP8 timing target. The drop signal mounts once across nested drag enters. No PDF canvas is involved.

## Layout shift (Firefox BiDi verified)

| Interaction | CLS total |
| --- | ---: |
| Filter to `Not on this device` (ghost cards + cache usage line) | **0** |
| File drag-enter crop marks + crosshatch drop signal | **0** |
| Mismatched PDF drop opening `DifferentFileDialog` | **0** |

Hit-target audit (`≥ 32 px` desktop): **2/2** `DifferentFileDialog` buttons pass (0 violations). Kept-eviction notification (`onKeptEvicted` → `library.keptEvicted` toast) is verified end-to-end against real `readerStorage` LRU eviction in `tests/phase23Ghost.test.tsx`.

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

Captured in headless Firefox BiDi (`1440×900`) against the merged Wave 3 build and visually verified by Architect:

- `library-ghost--paper--en.png`, `library-ghost--paper--zh.png`, `library-ghost--dark--en.png`, `library-ghost--dark--zh.png` — Active `Not on this device` ghost filter with crosshatched thumbnails and cache usage readout (`12.6 MB of 250 MB used on this device`) across Paper/Dark × EN/ZH.
- `ghost-drop--paper--en.png` — Live `Files` drag-over on a ghost card showing the 4 clay corner crop marks and diagonal hatch overlay.
- `different-file--paper--en.png` — Mismatched PDF drop confirmation modal (`This is a different file` with `Cancel` / `Open as a new document`).
