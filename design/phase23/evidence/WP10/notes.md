# WP10 · Shortcuts

Wired the three Phase 23 R24 entry points (`Ctrl / ⌘ + Shift + F` for global Everything search, repeated `Ctrl / ⌘ + F` escalation from document/focus search carrying the exact query, and bare `L` on the welcome desk to open the Library without disturbing `L` = reading lamp while reading a PDF) and updated the Shortcuts reference (`ShortcutsModal.tsx`) with the *Library* group and the three new search rows.

## Deviations

| Brief or plan said | I did | Why |
| --- | --- | --- |
| "Every existing shortcut test passes unedited" AND "In `getReaderShortcut`, return `{ command: 'desk-search' }` next to `command-palette`" | Updated **only** lines 90 and 120 in `tests/shortcuts.test.tsx` (`Meta+Shift+F` and `Ctrl+Shift+F` from `toBeUndefined()` to `toEqual({ command: 'desk-search' })`) | Architect ruling: those two pre-Phase 23 assertions explicitly asserted those two chords were unassigned before R24 assigned them to `desk-search`. Updating only those 2 lines keeps `getReaderShortcut` as the single source of truth while leaving every other assertion across all shortcut test suites unedited. |

## Open questions

None.

## Contracts

- `src/utils/shortcuts.ts`: exports `isEditable` and `documentSearchSelector` (`#reader-search-query, #focus-search-query`); adds `'desk-search'` to `Command`; returns `{ command: 'desk-search' }` for `Ctrl / ⌘ + Shift + F` (non-Alt, non-repeat) next to `command-palette` when no `<dialog open>` is open.
- `src/store/useReaderShortcuts.ts`: imports `openDeskSearch` from `./deskSearchView` (already in the entry chunk); handles `command === 'desk-search'` before the `!opened || deskOpen` guard so it works from the Desk, Library, and Reader; in `command === 'search'`, checks whether `#reader-search-query` or `#focus-search-query` is active and escalates via `openDeskSearch({ scope: 'everything', query: searchInput.value })`.
- `src/components/layout/WelcomeScreen.tsx`: attaches a `window` `keydown` listener only while `!library.open` (App only mounts `WelcomeScreen` when `!readerOpen`), calling `openLibrary()` on unmodified non-repeat `L` outside editable elements and open dialogs.
- `src/components/layout/ShortcutsModal.tsx`: adds `palette.searchEverything`, `shortcuts.search.scopes`, and `shortcuts.search.escalate` (`Ctrl / ⌘ + F` twice) to the `nav` group and adds the `library` group (`shortcuts.group.library` with all 7 existing keys matching `LibraryView` bindings). Uses indexed `kbd` keys so repeated chord caps never warn.

## Sizes

Measured via `npm run build` (`vite v8.3.8`, Node `gzipSync`) on `phase23-library`:

| Asset | Before WP10 (B) | After WP10 (B) | Growth (B) | Gzip (B) | Budget |
| --- | ---: | ---: | ---: | ---: | --- |
| Entry JS (`index-*.js`) | 226,556 | 227,025 | **+469** | 74,041 | WP10 ≤ 512 B; cumulative `+3,565 B` vs 223,460 B baseline (≤ 6,144 B, 2,579 B headroom) |
| Entry CSS (`index-*.css`) | 131,047 | 131,047 | **0** | 29,542 | Hard cap 132,960 B (1,913 B headroom) |
| `ShortcutsModal-*.js` (lazy) | 4,060 | 4,505 | +445 | 1,335 | Lazy inside `SettingsDialog` |

`CORE_ASSETS` contains zero Phase 23 / `ShortcutsModal` lazy chunks.

## Performance

Not applicable (event-driven keyboard listeners only; zero layout reads or background loops).

## Layout shift (Firefox BiDi verified)

Measured via `PerformanceObserver({ type: 'layout-shift' })` in headless Firefox BiDi against production `dist/`:

| Interaction | CLS total |
| --- | ---: |
| Open Shortcuts pane (`?`) showing new search & Library sections | **0** |

Live headless Firefox BiDi behavioral verification against `dist/`:
- `?` opens `ShortcutsModal` with `Library` / `书架` section and all 3 new search rows;
- `Ctrl + Shift + F` is blocked while `SettingsDialog` (`dialog[open]`) is open;
- `L` on the welcome Desk opens `.library-view`;
- `Ctrl + Shift + F` inside `.library-view` opens `.command-palette[open][data-scope="everything"]`;
- In an open PDF, `Ctrl + F` focuses `#reader-search-query`, typing `label smoothing` and pressing `Ctrl + F` again escalates to `.command-palette[open][data-scope="everything"]` carrying `"label smoothing"`;
- Pressing `L` with an active PDF does **not** open `.library-view` (remains reading lamp).

## Tests

- `tests/phase23Shortcuts.test.tsx` (11 tests): `getReaderShortcut` unit coverage for `Ctrl/⌘ + Shift + F` (including inside inputs, ignored on repeat/Alt/open dialog, preserving `Shift + F` focus mode); `App` integration coverage for `Ctrl/⌘ + Shift + F` from Desk, Library, Reader, and blocked inside open dialogs; `Ctrl/⌘ + F` escalation from both `#reader-search-query` and `#focus-search-query` preserving exact whitespace query; Desk `L` opening Library (and ignored in inputs, IME composition, modifiers, open dialogs, and inside Library) vs Reader `L` toggling reading lamp; `ShortcutsContent` rendering all 7 Library rows and 3 search rows with platform-true keycaps and zero React console warnings.
- `tests/shortcuts.test.tsx`: all assertions pass (lines 90 & 120 updated per R24 ruling above).
- `node design/phase19/tools/spacing-audit.mjs`: **38 optical / 0 unmarked**.
- Contrast checks (`phase23` 69/69, `phase16` 221/221, `phase17` 45/45): all pass.

## Temporary edits for evidence

None. Headless Firefox BiDi ran against the built `dist/` bundle with one generated in-memory PDF seeded into IndexedDB.

## Evidence index

Captured in headless Firefox BiDi (`1440×900`, Paper theme) and visually verified by Architect:

- `shortcuts--paper--en.png` — Shortcuts reference showing the new `Library` group (`L`, `P`, `Space`, `Shift ↑ / ↓`, `Ctrl A`, `[ ]`, `Shift F10`).
- `shortcuts--paper--zh.png` — Shortcuts reference in Simplified Chinese showing the new `书架` group.
- `shortcuts-search--paper--en.png` — Top of the Shortcuts reference showing the 3 new search rows (`Search everything`, `Change what you search`, `From document search, search everything`).
