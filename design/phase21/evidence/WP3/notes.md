# WP3 · Reading aids preview

The Reading aids submenu reserves 164 px below the scrolling rows on hover-capable fine pointers with at least 640 px of viewport height.
Pointer entry and keyboard focus update a static drawing and caption together. The last preview stays visible when the pointer leaves a row.
Each row has its own accessible description, including when the visual preview is omitted. The parent menu preloads the drawings on eligible devices.

## Deviations

| Brief said | I did | Why |
| --- | --- | --- |
| Limit TopBar changes to MoreSubmenu and preload when More opens | Added a single preload call to the existing MoreMenuRows open effect, plus imports and shared declarations for the preview | MoreSubmenu mounts only after the parent opens. Its own effect would start the request too late |
| WP0 owns both catalogs and WP3 checks the captions against behavior | Changed only aids.preview.ruler in both catalogs to “A soft band marks the line you’re reading.” and “柔和横带标出正在读的行，帮你守住位置” | ReadingRuler centers its adjustable band on the reading line or pointer. The original wording put it below the line |
| Keep the entry free of SVG strings | The two existing Phase 18 shell drawings remain in the entry | WP0 documents the existing check and key border. All WP3 drawings are lazy |

## Open questions

None. The lamp shades the area around the reading target, normally a paragraph. Auto-scroll uses a user-set pace. Inline gloss positions saved meanings above the words. Focus mode hides panels and toolbars, and bookmarking marks the current page with a ribbon. Only the ruler caption needed a correction.

## Sizes

Raw bytes compared with phase21-kit at `9c8561f`.

| Asset | Before | After | Change |
| --- | ---: | ---: | ---: |
| Entry JS | 245,604 | 246,710 | +1,106 |
| Entry CSS | 124,890 | 124,938 | +48 |
| Shared ornaments CSS | 9,561 | 9,561 | 0 |
| AidPreview JS | — | 3,815 | +3,815 |
| AidPreview CSS | — | 606 | +606 |

CORE_ASSETS unchanged in scope, 35 entries. Neither preview chunk appears in the entry HTML or the service worker precache. Chromium requested the preview module on opening More, before Reading aids, and skipped the request on touch and in short windows.

## Layout shift

Chromium measured every layout shift during six-row pointer and keyboard sweeps at 1×, including shifts immediately following input.

| Interaction | CLS total |
| --- | ---: |
| 1440 × 900, Light English, Sepia Chinese and Dark Chinese | 0 |
| 1280 × 800, Light English | 0 |
| System reduced motion and app Reduced, Light English | 0 |

The submenu held at 232 × 364 px with its top at 417 px. The plate measured 232 × 164 px. All six English captions fit two lines and the Chinese captions fit one. The main menu measured 286 × 504 px with 15 rows. Escape and ArrowRight both closed the submenu. Windows, 1280 × 639, 1280 × 800 touch and 375 × 812 touch showed no plate.

Both reduced-motion settings removed the fade on all six rows. The artwork remained legible in forced colors and increased contrast. The hit audit found no menu issues. It flagged the existing page number (30 × 28) and document tab (144 × 31).

## Tests

- `tests/phase21AidPreview.test.tsx` covers all six action-to-art and caption mappings, accessible descriptions, persistent hover selection, focus traversal and exit, disabled rows and first enabled selection, media gating and Windows exclusion.
- No earlier tests changed. The targeted run including `tests/phase19Menu.test.tsx` passed 20 tests. Three consecutive full Vitest runs each passed 101 files and 1,428 tests.
- Type checking and production build passed. Contrast audits passed 221/221 and 45/45 pairs. The spacing audit counted 36 of 40 off-grid values, with zero unmarked declarations.

## Temporary edits for evidence

No application edits. A temporary browser runner created a three-page PDF, stored preferences through readerStorage, skipped onboarding in fresh browser contexts and opened the local PDF. The PDF and runner are outside the worktree.

## Evidence index

All screenshots are from the real app at 1440 × 900 and 1×.

| PNG | State |
| --- | --- |
| `aids-lamp--light--en.png` | Reading lamp |
| `aids-ruler--light--en.png` | Reading ruler |
| `aids-auto-scroll--light--en.png` | Auto-scroll |
| `aids-gloss--light--en.png` | Inline word gloss |
| `aids-focus--light--en.png` | Focus mode |
| `aids-bookmark--light--en.png` | Page bookmark |
| `aids-lamp--sepia--zh.png` | Reading lamp, Sepia Chinese |
| `aids-lamp--dark--zh.png` | Reading lamp, Dark Chinese |
| `aids-lamp--reduced.png` | Reading lamp, system reduced motion |
