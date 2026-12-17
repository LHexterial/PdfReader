# WP9 · Desk search inside CommandPalette

Extended `CommandPalette` with the scope row (`Commands | Everything | This document | Notes | Words | Full text`), `Tab` / `Shift+Tab` scope cycling with live polite announcements, once-per-browser hint (`desk-search`), `openDeskSearch` hand-off, and lazy `DeskSearchResults` + `deskSearch.css` (`--motif-crosshatch` ghost preview banner, `loop-writing` indexing status ornament, grouped results with `Show all N` stagger, right-hand preview pane at `≥ 1100 px`, `Shift+Enter` split, `Alt+Enter` cited quote copy, and WP8 `openFileToGo` ghost hand-off).
`tests/phase16CommandPalette.test.tsx` passes 11/11 unedited (`action:open` remains default #1 in `Commands` scope).

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| `src/` icons imported from kit | Replaced initial `../../../design/phase23/icons/LexiIconsPhase23` imports with `../icons` barrel and replaced `?desk` `import.meta.glob` workaround for `middleEllipsis` with a normal static import | Architect review enforced zero `src/ → design/` imports and zero Vite `?desk` module duplication; Entry JS stayed at `+3,096 B` (3,048 B headroom). |
| `.desk-row-folio` single-line pill | Switched `.desk-row-folio` to `inline-flex` with `.desk-row-folio-text` ellipsis span | Base `app.css` sets `svg { display: block }`, which wrapped `<NotOnDevice />` onto a second line in Firefox BiDi visual QA. |

## Open questions

None.

## Contracts

- `CommandPalette` consumes `takeDeskSearchRequest` (`src/store/deskSearchView.ts`), `openLibrary` (`src/store/libraryView.ts`), `useOnceHint('desk-search')`, `collectionsStorage` (lazy import for `Open library: <collection>` entries), and passes `paletteIcons = { Collections, DeskSearch }` to `useShellActions(false, paletteIcons)` so `Search everything` and `Open library` stay out of the top bar / overflow menu.
- `DeskSearchResults` is lazy-loaded only when `scope !== 'commands'`; it consumes `useDeskSearch`, `recentSearches` (`list`, `remember`, `clear`), `textIndexStorage`, `textIndexClient` (`fullTextEngine.pageText`), `peekRender` (`peekCrop`, `renderPeek`), `formatQuote`/`loadQuoteSource`, and dynamically imports `openFileToGo` from `../library/LibraryCardDrop` on ghost activation.
- Safe text rendering: all highlighted snippets use plain React `<mark>` spans (zero `innerHTML` / `dangerouslySetInnerHTML`).
- `CommandPalette` keeps `data-wide` at 880 px × 600 px (`max-height` capped for short viewports) with zero transition on width change so results never shift under the pointer.

## Sizes

Measured after Wave 3 merge and visual-QA polish via `npm run build` (`vite v8.3.8`, Node `gzipSync`):

| Asset | Raw (B) | Gzip (B) | Budget |
| --- | ---: | ---: | --- |
| Entry JS (`index-*.js`) | 226,556 | 73,831 | `+3,096 B` vs 223,460 B baseline (`≤ 6,144 B`, 3,048 B headroom) |
| Entry CSS (`index-*.css`) | 131,047 | 29,542 | `+0 B` in WP9; hard cap 132,960 B (1,913 B headroom) |
| `CommandPalette-*.js` + `.css` | 12,192 + 5,886 | 4,919 + 1,757 | Lazy on palette open |
| `DeskSearchResults-*.js` + `.css` | 18,543 + 6,658 | 7,020 + 1,869 | Lazy on wide desk-search scope |
| `catalogue-*.js` | 12,812 | 4,665 | Shared lazy catalogue |
| `textIndexClient-*.js` | 4,916 | 2,346 | Lazy full-text client |

Combined `DeskSearchResults` JS + CSS + `catalogue` JS = **13,554 B gzip (13.24 KiB)**; including `textIndexClient` JS = **15,900 B gzip (15.53 KiB)** — well inside the **18 KiB (18,432 B)** desk-search gzip budget. `CORE_ASSETS` contains zero WP9 chunks or `crosshatch.css`.

## Performance

Desk search delegates indexing and querying to WP3/WP5 (`catalogueEngine` + `fullTextEngine`) with 120 ms debounced preview rendering (cancelled via `AbortController` on selection change or viewport narrowing `< 1100 px`) and `catalogueEngine.release()` on close.

## Layout shift (Firefox BiDi verified)

Measured with a live `PerformanceObserver({ type: 'layout-shift' })` in headless Firefox BiDi against `dist/`:

| Interaction | CLS total |
| --- | ---: |
| Open CommandPalette (`Commands` scope) | **0** |
| Switch scope `Commands` → `Everything` (narrow → wide 880 px) | **0** |
| Type query `label smoothing` (grouped results + preview ready) | **0** |
| Click `Show all 8` to expand group with stagger | **0** |

Hit-target audit (`≥ 32 px` desktop): **16/16** controls pass in `Commands` scope, **19/19** controls pass in `Everything` scope (0 under-32 px violations).

## Tests

- `tests/phase23DeskSearch.test.tsx` (13 tests): narrow `Commands` default + available-scope `Tab`/`Shift+Tab` cycling + polite announcement + once-hint; `document` request fallback when no PDF is open + dismissed hint persistence; grouped results, `Show all N` expansion + stagger cap, preview crop/text/narrow suppression; `Alt+Enter` cited quote copy + clipboard fallback; `Shift+Enter` split; ghost activation calling `openFileToGo`; recent searches remember/select/clear; indexing progress ornament + full-text-off toggle; zero-match explanations; safe literal `<mark>` rendering (no HTML injection); `Open library: <collection>` commands; catalogue release on close.
- `tests/phase16CommandPalette.test.tsx`: **11/11 passed unedited**.
- `node design/phase19/tools/spacing-audit.mjs`: **38 optical / 0 unmarked**.
- Contrast checks (`phase23` 69/69, `phase16` 221/221, `phase17` 45/45): all pass.

## Temporary edits for evidence

None. Headless Firefox BiDi seeded IndexedDB (`lexipdf-db`) and `localStorage` (`lexipdf-desk-searches`) against the production `dist/` bundle with 5 generated PDFs + 3 ghost records, annotations, vocab, bookmarks, collections and sessions.

## Evidence index

All captured in headless Firefox BiDi (`1440×900` unless noted) and visually verified by Architect:

- `palette-commands--paper--en.png` — Narrow 640 px `Commands` scope showing `Open local PDF` #1, `Search everything`, `Open library`.
- `palette-recent--paper--en.png` — Idle `Everything` scope with recent searches and `Clear recent searches`.
- `palette-everything--paper--en.png` — Paper + EN wide 880 px results (`Notes`, `Words`, `Show all 8`) + right-hand preview pane + single-line ghost folio pill.
- `palette-everything--sepia--en.png` — Sepia + EN wide results + preview.
- `palette-everything--dark--en.png` — Dark + EN wide results + preview.
- `palette-everything--paper--zh.png` — Paper + ZH wide results + preview + Pinyin hint.
- `palette-everything--1024--paper--en.png` — `1024×768` narrow viewport hiding preview pane (`< 1100 px`).
- `palette-expanded--paper--en.png` — After clicking `Show all 8` in `Notes`.
- `palette-ghost--dark--en.png` — Dark theme ghost row preview showing crosshatch `Not on this device` / `Open the file to go there` strip.
- `palette-empty--paper--en.png` — Zero-match state (`Nothing found for "zxqvnonexistent99"`).
- `palette--reduced.png` — `data-motion="reduced"` state.
