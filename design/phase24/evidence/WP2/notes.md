# WP2 · Shell wiring

Wired the desktop shortcuts, Reading aids, palette, zoom, paper settings and Library citation command.
Mounted eight lazy surfaces using the WP1 seams. The overview still shows the existing details.
WP3 supplies geometry. WP7–11 own feature bodies, including the no-room toast in WP7.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| Extend AidId | Kept AidId for the six buttons and derived ReadingAidId from all eight menu entries. Added two native buttons with switch roles and aria-checked. | phase21AidPreview uses the exported button union as an exhaustive record and counts six buttons. Both new switches have keyboard and description coverage. |
| LibraryCard contains the menu | Added LibraryCiteItem there and imported and inserted it in LibraryView immediately after Reading log | The latter owns the actual menu. Owner approved. |
| Zero absolute shift for opening details | Preserved the existing expansion with zero incremental shift | Owner approved R40 comparison against the original. |
| Move the details body verbatim | Shared DocumentFacts between the lazy overview and the closed/loading states. Kept the existing 40 px loading placeholder. | The existing progress and facts must be present synchronously, even while hidden. |
| No specific pane shell loading change | Deferred SplitWorkspace together with PdfViewer, preserving preloading for desk transitions | With synchronous shell the completed menu changes measured 761376 B. Parallel imports avoid a waterfall. |
| Dev launch | Used Vite's dev server with local font access allowed and separate cache directories | Worktree dependencies are symlinked. Default Vite rejected the two local font URLs. Both fonts were verified loaded for final measurements. |

## Approvals

| Asked | Answered by | Answer |
| --- | --- | --- |
| Actual Library menu insertion | Owner via lead | LibraryView insertion and import approved |
| R40 vs zero shift | Owner via lead | Preserve the expansion and show zero additional shift |
| Compatibility and budget | Lead | Retain the button subset, check the full map, share the synchronous fallback and verify the pane shell loading path including offline |

## Open questions

None

## Contracts

Used marginNotesView registerPreferenceWriter, toggleMarginNotes, navigateMarginNotes and runSelectionNote. Off goes through the toggle to remember ticks. Used skimView useSkimming, endSkim and toggleSkim, pagesView registerSidebarWriter, usePagesView, setPagesView and openFigures, citeView openCite, useCiteRequest and closeCite. Existing setLeftTab opens its sidebar. Used marginNotes, notesRoom, isCitationRecord and internal PeekSubject.referenceKey. No contract changes. All eight default exports follow §3.2. Margin mode and width are provisional notes and zero until WP3. The two portrait ornaments stay at native proportions within the preview plate.

## Sizes

Build from c90606f. Entry JS 221989 B. First-load 756466 → 754111 B (−2355). Entry CSS 132025 → 132025 B. Checked dist/index.html and service worker. CORE_ASSETS configuration unchanged, no new lazy surface or SplitWorkspace in the list or preloads.

| Lazy JS | Raw B | Gzip B (level 6) |
| --- | ---: | ---: |
| MarginNotesLayer | 47 | 67 |
| SkimLayer | 47 | 67 |
| SkimChip | 46 | 66 |
| LedgerRow | 47 | 67 |
| FollowTick | 47 | 67 |
| FiguresPanel | 132 | 139 |
| PaperOverview | 2021 | 1176 |
| CiteDialog | 47 | 67 |
| SplitWorkspace | 9656 | 4014 |

## Performance

The Library hit audit was clean. Details showed only the existing page field. After the generated first comment only MarginNotesLayer loaded among the new layers. N removed data-marginalia, Shift + S loaded SkimChip and SkimLayer, and L exited skim. All six original canvas nodes stayed connected.

No engine timing budget. Existing renderSchedulerAndScrollPerf tests unchanged. Production Electron 43 with the service worker controlling the page loaded SplitWorkspace and PdfViewer 0.2 ms apart. Reloading offline restored the generated PDF with six canvas nodes and the two requests 0.3 ms apart. The production dev hook was absent in both states. Spacing audit reported 37 optical values and zero unmarked declarations. Phase 18 hit audit across both menus, palette, settings and Pages reported only the existing page number field (30 × 28), also present before WP2.

## Layout shift

Electron 43 Chromium at 1440 × 900, generated paper, Translate inspector, Pages tab. Archived b0de73e and the final shell gave identical entries, including all recent-input shifts. Clicked the summary via Chromium input dispatch. It changed height from 33 to 159 to 200 px. Sources included document-details, translate-resting and its ornament. Each row below reports measurements per build.

| Interaction | Browser | Entries | CLS total |
| --- | --- | --- | ---: |
| Pages → Figures | Chromium | none | 0 |
| Figures → Pages | Chromium | none | 0 |
| First comment, N, Shift + S, L | Chromium | none for each action | 0 |
| Cold details open, both builds | Chromium | 0.00507662037037037 + 0.0018184435013717422, both recent | 0.006895063871742112 |
| Close, both builds | Chromium | 0.0080801140260631 recent | 0.0080801140260631 |
| Warm reopen, both builds | Chromium | 0.008097653034979425 recent | 0.008097653034979425 |
| Second close, both builds | Chromium | 0.0080801140260631 recent | 0.0080801140260631 |

## Tests

npx tsc --noEmit and npm run build passed. No older tests edited. New cases follow.

- tests/phase24Shortcuts.test.ts maps each of margin-note-or-toggle, previous-margin-note, next-margin-note and toggle-skim outside editors, repeats, dialogs and window chords.
- tests/phase24ShellWiring.test.tsx covers selection precedence, navigation consumption and lamp exit, keyboard switches and accessible descriptions, room below trim and Pages switching, five palette commands, tick persistence through Off, mount locations and lamp/chip gates, production hook exclusion, and Cite visibility and dispatch with a cached file, a saved record, neither, or a cleared record.

During development synchronous progress, transition readiness and a cold pane remount failed existing tests. Restoring synchronous facts, awaiting both imports for transitions and keeping the pane component type stable fixed those failures. A pre-final run overlapping six Electron instances failed 19 tests across 12 files. Browser and suite runs were then separated. The first final run failed the intermittent phase19SettingsAndThemes zh-CN lookup for 点缀动效 also seen by WP0.

Three consecutive unflagged npx vitest run passes, yes. Final runs 2, 3 and 4 took 14.60, 14.62 and 14.58 seconds. Each passed 167 files and 2119 tests, with 18 planned guard skips.

## Temporary edits for evidence

No temporary app edits committed. Used temporary local scripts, isolated Electron profiles, an archived baseline, the generated PDF as paper.pdf, and the dev storage API to initialize theme, locale and open panels. Used the hit audit after capture and cleared its outlines. Emulated offline through Electron session network settings. Added a comment with window.__lexipdf.annotations.create and opened the Library through its dev route for the card screenshot.

## Evidence index

- before-menus--paper--en.png, before-pages--paper--en.png, before-palette--paper--en.png and before-zoom--paper--en.png show the archived shell.
- menus--paper--en.png shows the margin bracket. menus--paper--zh.png shows the skim pilcrow.
- pages-switcher--paper--en.png shows the new switcher and thumbnails.
- palette--paper--en.png shows both notes toggles.
- zoom-menu--sepia--en.png shows room directly after trim.
- settings-margin--dark--zh.png shows the three-way preference and hint.
- library--paper--en.png shows the cached card menu with Cite after Reading log.
