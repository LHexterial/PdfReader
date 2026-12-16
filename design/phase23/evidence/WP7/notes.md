# WP7 · Collections UI

Replaced the WP1 `CollectionTabs` and `CollectionsPopover` stubs in `src/components/library/` and added lazy `CollectionTabs.css` with tab counts (`RollingDigits`), inline creation/rename, move/delete with Undo, mixed-state multi-select assignment, and card drag-to-tab drop rules.
Integrated cleanly with WP6 (`LibraryView` / `LibraryCard`) with zero prop changes, all joint tests passing, and headless Firefox BiDi verification complete (CLS = 0, hit audit 100% pass).

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| `.collections-options input { width: 16px; height: 16px; }` | Used `width: var(--icon-md); height: var(--icon-md);` on `.collections-options input[type="checkbox"]` | `tests/phase19Scales.test.ts` enforces `--icon-md` on checkbox inputs. |
| Share live collection state with `LibraryView` without changing frozen WP1 props | Consumed shared `useCollections`, `createCollection`, `renameCollection`, `moveCollection`, `deleteCollectionWithUndo` exported from `src/store/useLibrary.ts` | Keeps tabs, popover and Library cards synchronized on one IndexedDB-backed `groupsStore` with 0 B entry JS cost. |

## Open questions

None.

## Contracts

- Preserved exact WP1 frozen props on `CollectionTabs` (`collections`, `counts`, `current`, `onSelect`, `onDropCards`) and `CollectionsPopover` (`documentIds`, `anchor`, `onClose`).
- Implemented WP6 ↔ WP7 drag protocol (`application/x-lexipdf-library-cards` MIME payload + `.library-view[data-dragging-cards]` fallback during `dragover`; ignores `Files` drags and redundant drops where every dragged document is already in the target collection).
- Consumed `assign`, `MAX_COLLECTION_NAME_LENGTH`, `MAX_COLLECTIONS_PER_DOC` (`src/core/library/collections.ts`), `RollingDigits`, `Presence`, `useModalDialog`, `positionPopover`, `useReaderSelector`, `useReaderActions`, `useOptionalHistoryActions`.

## Sizes

Measured after merging WP6 into `phase23/wp7-collections-ui` with `npx vite build --configLoader runner`:

| Asset | Before WP7 (B) | After WP7 (B) | Growth (B) | Gzip (B) |
| --- | ---: | ---: | ---: | ---: |
| Entry JS | 225,634 | 225,643 | +9 (chunk hash/ref) | 73,612 (+0) |
| Entry CSS | 131,047 | 131,047 | 0 | 29,542 (+0) |
| LibraryView JS (WP6 + WP7) | 36,076 | 46,897 | +10,821 | 15,091 |
| LibraryView CSS (WP6 + WP7) | 13,334 | 18,261 | +4,927 | 3,932 |

Combined Library JS + CSS = 19,023 B gzip (≤ 28 kB phase budget). `CORE_ASSETS` unchanged (`inHTML: false`, `inSW: false`).

## Performance

Not applicable (no separate WP7 timing budget; WP6 500-document benchmark with real `CollectionTabs` mounted ran in 21.5 ms, 22 cards mounted).

## Layout shift (Firefox BiDi verified)

| Interaction | CLS total |
| --- | ---: |
| Multi-select + open `CollectionsPopover` (mixed checkbox state) | **0** |
| Inline add collection tab (`.collection-tab-new` open & Escape cancel) | **0** |

Hit-target audit (`≥ 32 px` desktop): **22/22** Library + tab controls and **3/3** `CollectionsPopover` rows pass (0 violations).

## Tests

- `npx tsc --noEmit` and `npx vite build --configLoader runner` passed.
- Joint Vitest run (`tests/phase23CollectionsUi.test.tsx`, `tests/phase23Library.test.tsx`, `tests/phase23Guards.test.ts`, `tests/phase19Scales.test.ts`, `tests/phase18Ornaments.test.tsx`): **103 passed | 3 skipped**.
- `node design/phase19/tools/spacing-audit.mjs`: **38 optical / 0 unmarked**.
- `tests/phase23CollectionsUi.test.tsx`:
  - creates on Enter or blur, cancels on Escape, and roves with arrows, Home and End
  - renames and reorders via menu and shortcuts, confirms deletion and restores the exact position with Undo
  - accepts only eligible card drags, including the library dataset fallback
  - adds mixed memberships, removes checked ones and assigns a new collection to all three documents
  - labels a single document and restores focus on outside dismissal
  - shows trimmed duplicate names and the collection limit inline
  - rejects the entire batch at the document cap, including inline creation
  - merges profile A into B by updatedAt per id, preserving both independent collections (R13)

## Temporary edits for evidence

None.

## Evidence index

Captured in headless Firefox BiDi (`1440×900` unless noted) and visually verified by Architect:

- `library-tabs--paper--en.png`, `library-tabs--sepia--en.png`, `library-tabs--dark--en.png`, `library-tabs--paper--zh.png` — Collection tab bar (`All`, `Pinned`, `ML Papers`, `Typography`, `Archive`, `+`) with counts across Paper/Sepia/Dark × EN/ZH.
- `collections-popover--paper--en.png` — `CollectionsPopover` over 2 selected documents showing checked (`ML Papers`), indeterminate (`Typography`), and unchecked (`Archive`) states.
- `library-tabs--760--paper--en.png` — Narrow `760×1000` scrollable tab row.
