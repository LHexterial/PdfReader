# WP4 · Library engine

Built card aggregation, sort and filter helpers, collection operations and hash-checked reattachment in `src/core/library/`.
Added the lazy Library hook and shared deferred removal store in `src/store/`.
Wave 2 adds zero entry bytes. The simulated Wave 3 desk import exceeds the removal allowance.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| ≤ 512 B of minified entry JS for pending removal | Measured 851 B (+339 B over budget) | Kept synchronous hiding and Undo, toast subscription including pause/resume, the no-history timer, and unload and React teardown safeguards. |
| Shared 200-document fixture | Generated typed inputs inside the model test | WP3's fixture is absent on this branch and belongs to WP3. |
| Collection delete Undo toast and input errors | Reused `library.collections.deleteBody`, `library.collections.newName` and `library.collections.label` | The copy table lacks dedicated keys for deletion success, invalid names and missing collections. |

## Open questions

- Can the 339 B overage be accommodated within the phase budget, or should the toast logic move to a separate lazy helper with asynchronous setup?
  - **Architect ruling:** Accommodated within the 6,144 B Phase 23 Entry JS budget (WP1 used only +707 B of its 2,560 B allowance, leaving 1,853 B headroom; WP4's entry gzip delta is only 364 B). Preserving synchronous hide/Undo, toast pause/resume tracking, and `beforeunload`/`pagehide`/provider-unmount data safety takes precedence over shaving 339 raw bytes via async indirection.
- Are dedicated collection deletion and validation messages wanted?
  - **Architect ruling:** Keep i18n untouched per brief §4.8; reusing `library.collections.deleteBody`, `library.collections.newName`, and `library.collections.label` is approved.

## Contracts

- Used WP1's unchanged `LibraryCardModel`, `LibrarySort`, `LibraryFilter`, `LibraryCollection`, `ReadingLogEntry`, library preferences, document metadata, reading session, annotation and vocab types.
- Counted `primaryContext(entryContexts(entry))` and `isDue(readReview(entry.review), now)`. FSRS adds fresh words separately to a capped review session. Due counts exclude fresh words and have no session cap. In progress uses [1%, 98%) before rounding and excludes either stored finish signal.
- Used `useReaderSelector` for the reader's full recents, cached IDs and preferences, `useReaderActions` for `patchDocumentMeta`, `removeRecent` and `setPreferences`, and `resolveLocale` for name sorting. The hook accepts an optional map of content matches by document ID from WP6 alongside immediate name and collection matching.
- Loaded `readingStatsStorage.readSessions`, `annotationStorage.listAll`, `vocabStorage.list` and `collectionsStorage.get` on Library open. Serialized collection edits through `createExternalState.enqueue` and `collectionsStorage.put`. Used `useLibraryRoute` to apply collection/query options and reset transient state.
- Used optional HistoryActions, including `showToast`, `dismissToast`, `getSnapshot` and `subscribe`, and reused `history.undo`. The History API publishes the same change for dismissal and disposal. Layout cleanup guards provider unmount with a mounted hidden-ID consumer. For manual teardown outside React, call `dropPendingRemoval()` before disposal. Both unload events permanently disable writes for that page.
- Used the reader's `sha256` and `readerStorage.saveDocument` with native metadata preservation. Cache limits and quota fallback remain with readerStorage.

## Sizes

| Artifact | Before | After | Change |
| --- | ---: | ---: | ---: |
| Entry JS | 224,167 B | 224,167 B | 0 B |
| Entry CSS | 130,155 B | 130,155 B | 0 B |

No new chunks in Wave 2. CORE_ASSETS unchanged, verified by comparing the complete service worker before and after the production build. Checked the entry and preloads in dist/index.html.

A paired in-memory Vite production build retained two functions on the same property in WelcomeScreen, first two existing first-steps exports and then `requestRemoval` and `useHiddenIds`. Entry size went from 224,186 B to 225,037 B. The emitted removal code measured 851 B raw. The entry gzip delta was 364 B. The raw size governs the budget.

## Performance

`buildCards` took 2.61 ms in a standalone verbose Vitest run, against a 30 ms limit. Timed a single call after fixture setup, with 200 documents, 200 sessions, 10,000 annotations, 5,000 words, cached IDs and a collection. Verified totals for all 200 cards.

## Layout shift

None. No rendered surface in WP4.

## Tests

TypeScript, the five requested Vitest files (64 passed, 18 guard skips for absent files) and the Vite production build passed in the worktree using the runner config loader where applicable. No older tests edited.

**`tests/phase23LibraryModel.test.ts`**

- builds 200 cards from 10k annotations and 5k words in at most 30 ms
- sums stored seconds, logs newest first and counts only primary, scheduled due words
- applies R8, progress boundaries, live tabs and AND facets
- sorts all six ways with pins first, recency ties and numeric names without mutating

**`tests/phase23Collections.test.ts`**

- trims names, rejects invalid inputs and duplicates, and caps live collections at 32
- moves both ways, normalizes order and leaves boundary moves alone
- deduplicates live assignments, removes memberships and rejects a thirteenth
- keeps documents on collection delete, restores tab order and resets transient state on close

**`tests/phase23PendingRemoval.test.ts`**

- hides immediately until Undo and cancels the write
- waits through pause and commits each hidden id once on expiry
- flushes on another request, explicit close or toast replacement
- uses a cancellable five-second fallback without history
- drops a pending toast when React unmounts the provider
- keeps IndexedDB intact after %s and provider disposal

**`tests/phase23Reattach.test.ts`**

- reattaches matching bytes without changing the saved position, native flags or library fields
- does not write either store for different bytes
- reports unreadable files and storage failures

Three full runs green — yes. Each passed 1,861 tests across 146 files with 18 skips. Used `npx vitest run --configLoader runner --no-cache --maxWorkers=6`. The IndexedDB tests use fake-indexeddb with the production readerStorage methods. The three teardown cases cover drop, beforeunload and pagehide.

## Temporary edits for evidence

No tracked file changes for measurement. Used in-memory Vite transforms with output writing disabled to simulate desk imports. Ran the full suites in a temporary copy with writable dependencies for the nested PWA build and compared src and tests byte for byte with the worktree. Nothing committed.

## Evidence index

None. WP4 requires notes only.
