# WP6 · Library view, cards, reading log and Desk link

The Desk caps recent rows at five, links to the Library from four documents and shares deferred removal with the Library.
The lazy Library includes search, selection, keyboard navigation, windowed cards, menus and the device reading log.
Integrated with WP7/WP8/WP9 on `phase23-library` and verified via headless Firefox BiDi (CLS = 0, hit audit 100% pass, visual QA polish applied).

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Kit spacing, control sizes and focus styles | Used grid spacing, control tokens, hit extensions and semantic focus shadows | Phase 19 scales, Phase 17 depth and the Architect's spacing rulings. |
| Hero at ≥ 760px, narrow at ≤ 760px | Treated 760px as narrow | The kit media query and narrow acceptance test include 760px. |
| Window plus 12 overscan rows | Retained the active card and any native drag source across large scroll jumps | Keeps keyboard focus and dragend available outside the window. |
| Open selection | Open the first selected document in display order | The reader takes one document per activation. |

## Contracts

- WelcomeScreen uses useLibraryRoute, openLibrary, useHiddenIds, useOptionalHistoryActions and requestRemoval. The Library calls closeLibrary after reader activation on unmount so App.deskCommit can find the original .recent-thumb[data-document-id] during its asynchronous transition.
- useLibrary supplies cards, metadata, sessions, collection membership, filters, view, selection and writes. The lazy catalogueEngine.byDocument receives trimmed text and an AbortSignal after 120 ms. Closing releases the engine. Snippet marks use plain React text and mark elements.
- CollectionTabs receives collections, counts (all, pinned and each live collection), current, onSelect and onDropCards. Dragstart writes JSON IDs to application/x-lexipdf-library-cards with effectAllowed = 'copy', plus comma-separated IDs in data-dragging-cards on .library-view. Dragend clears that attribute. Successful assign(ids, collectionId, true) uses library.collections.added or addedMany. CollectionsPopover receives documentIds, anchor and onClose from the menu, T or selection bar.
- Each ghost mounts LibraryCardDrop with meta and onReattached. The Open file… click synchronously dispatches the following event for WP8's hidden PDF picker.

```ts
window.dispatchEvent(new CustomEvent('lexipdf:open-ghost-file', { detail: { documentId: card.meta.id } }))
```

- WP8 handles the picker in the same user gesture. onReattached(meta) opens the supplied synced position after the hatch fade, immediately under reduced motion.
- Also consumed readingLog, lastOpenedLabel, resolveVocabulary, MiddleEllipsisText, formatBytes, MAX_TOTAL_CACHED_PDF_BYTES, useOnceHint, Ornament, ornamentMemory, useFlipItems, Presence, motion tokens, runtime viewport subscription and existing bilingual keys. No frozen signatures or locale files changed.

## Sizes

Measured with npx vite build --configLoader runner. The clean worktree at 6997b5b matched the supplied b5f972f baseline. Gzip measurements use Node gzipSync.

| Asset | Before WP6 B | After cleanup B | Growth B | Gzip B |
| --- | ---: | ---: | ---: | ---: |
| Entry JS | 221,757 | 225,634 | 3,877 | 73,612 |
| Entry CSS | 130,155 | 131,047 | 892 | 29,542 |
| LibraryView JS | 0 | 36,076 | 36,076 | 12,120 |
| LibraryView CSS including crosshatch | 0 | 13,334 | 13,334 | 3,088 |

**Architect ruling.** Evaluate Entry JS against the full Phase 23 budget. At 225,634 B, the entry is 2,174 B above the 223,460 B phase baseline, well inside the 6,144 B allowance with 3,970 B remaining. The table measures WP6 alone against 6997b5b.

Library JS and CSS total 15,208 B gzip. Including shared EmptyIllustrations JS/CSS, format and ornamentMemory gives 17,331 B. The separate query-only catalogue is 14,744 B raw and 5,562 B gzip.

All 49 CORE_ASSETS entries match the pre-cleanup build in membership and order after normalizing content hashes. Checked dist/index.html and dist/sw.js. Neither the Library nor the motif is preloaded or precached. Checked the shell payloads for the crosshatch token and card drag type.

## Performance

The verbose jsdom run rendered 500 expanded createLibrary200 documents in 20.0 ms from prepared data, with 22 cards mounted. The scroll test jumps to row 201 and checks the overscan bound. The scroll handler reads scrollTop and reuses container geometry from layout and resize. Browser frame timing and long tasks remain unmeasured.

## Layout shift (Firefox BiDi verified)

Measured via `PerformanceObserver({ type: 'layout-shift' })` in headless Firefox BiDi against production `dist/`:

| Interaction | CLS total |
| --- | ---: |
| Open Library from Desk | **0** |
| Switch list / grid view | **0** |
| Library content search (`label smoothing`) | **0** |
| Open reading log popover | **0** |

Hit-target audit (`≥ 32 px` desktop including `.hit::before` extensions): **9/9** Desk controls and **22/22** Library + tab controls pass (0 violations).

Visual QA findings caught and fixed before Wave 3 gate:
- Suppressed inherited `app.css` `[tabindex]:focus-visible` box-shadow on `.library-view` and `.library-list` (`:is(.library-view, .library-list):focus-visible { box-shadow: none; }`) so programmatic focus on open and empty-collection lists never draw outer orange borders while `.library-card:focus-visible` retains its semantic focus ring.
- Moved `.reading-log-rows` vertical timeline rule inside the scrollport (`padding-left: var(--space-5)` + linear-gradient rule at `var(--space-2)`) so the 5 px timeline dots are never clipped by `overflow-y: auto`.

## Tests

- tests/phase23Library.test.tsx covers six Desk thresholds, query handoff and Escape, both Undo paths, 500 documents, keys and focus, six sorts and three filters, empty panels, shelf and drag memory, narrow grid and sheets, ghost events, safe snippets, collection callbacks, keeping and reattachment, and last-card focus.
- tests/phase23ReadingLog.test.tsx checks newest-first ordering, expansion from 20, time and page formatting, empty text, Escape and outside dismissal with focus restoration.
- tests/phase18Ornaments.test.tsx removes the temporary awaitingConsumers waiver. The strict motif equality now includes --motif-crosshatch.
- tests/phase23Assets.test.ts checks the black crosshatch mask, excludes it from entry stylesheets and limits imports to lazy library.css and deskSearch.css. WP6 imports it in library.css.
- After cleanup, `npx tsc --noEmit` and `npx vite build --configLoader runner` passed. The six requested suites (phase23Library, phase23ReadingLog, phase23Assets, phase18Ornaments, phase19Scales and phase23Guards) passed with `npx vitest run --configLoader runner --no-cache`. Of 115 tests, 111 passed and four skipped for absent later-wave files.

The full suite was not rerun after cleanup. All three earlier runs failed the superseded crosshatch assertion. The third also exceeded the catalogue fixture budget (950.7 ms against 200 ms). All seven catalogue tests passed immediately in isolation.

New test names, including parameterized cases

- preserves desk rows and count through three and caps at five for %i documents
- passes the trimmed overflow query and steps back through selection, search and Desk
- hides both Desk and Library removals until Undo or toast dismissal
- windows 500 fixture documents in under 100 ms and advances the window on scroll
- handles focus, range selection, split, pin, collections, menus and deletion on the root
- switches all six sorts, keeps focus through filters and reports cache use and empty states
- spends the hint on drag and plays the All shelf only on its first eligible visit
- uses two-column grid navigation, bottom sheets and synchronous ghost file dispatch at 760px
- marks catalogue ranges as text and clears stale content matches
- passes collection counts, assigns a drop, and anchors the editor to the selection
- keeps files locally and opens a reattached ghost at the supplied position without motion
- keeps a small shelf still and returns focus to the previous card after removing the last
- orders sessions newest first and expands twenty rows with localized time, duration and pages
- closes the empty log on %s and restores focus

## Temporary edits for evidence

None. Tests use in-memory providers, fake IndexedDB, fixture documents, viewport mocks and spies on the frozen integration slots. No app data or kit files were edited for evidence.

## Evidence index

All captured in headless Firefox BiDi (`1440×900` unless noted) and visually verified by Architect:

- `desk-link--paper--en.png`, `desk-link--paper--zh.png`, `desk-link--dark--en.png`, `desk-link--dark--zh.png` — Desk 5-row cap + `Library · 8 →` link across Paper/Dark × EN/ZH.
- `library--paper--en.png`, `library--sepia--en.png`, `library--dark--en.png`, `library--paper--zh.png` — Library list view across Paper/Sepia/Dark and ZH, with pinned clay lozenge and `Kept on this device` badge.
- `library-grid--paper--en.png` — Grid view showing cached and crosshatched ghost cards.
- `library-search--paper--en.png` — Library content search with highlighted snippet marks.
- `library-select--dark--zh.png` — Multi-select selection bar in Dark + ZH.
- `library-log--sepia--en.png` — Reading log popover in Sepia + EN with unclipped timeline dot and device-local footnote.
- `library-empty-collection--paper--en.png` — Empty `Archive` collection panel.
- `library--760--paper--en.png` — Narrow `760×1000` layout (no hero shelf, compact header).
- `library--reduced.png` — Reduced motion state.
