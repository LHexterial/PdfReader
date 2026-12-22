# WP8 · Colour meanings

Built from phase28-craft at ab85f43 (WP0 to WP7 and the text-selection fix). The reader can name the five highlight colours. The names show wherever a colour does, and travel in exports.

## Deviations

| Brief or plan | Implementation | Reason |
| --- | --- | --- |
| *Edit meanings…* opens a 360 px popover | The open colour menu turns into the editor in place (352 px). In the annotation card the editor takes the place of the quote and comment, 350 px wide, and the same button brings them back | A popover opened from a popover closes the first one. In place, position and focus stay. |
| *Edit meanings…* row in the annotation popover's colour menu | An icon button beside the dots, with a tooltip | That popover has a row of dots, not a menu. |
| With no meanings, every surface looks exactly as in v0.15 | True for Notes, its filter and the export menu (0 pixels differ from the base branch). The toolbar's colour menu and the annotation card gain their *Edit meanings* entry | The plan asks for those entries, and they are how a reader finds the feature. The Notes filter offers its row only once a meaning exists. |
| Screenshots against `main` | Compared with `phase28-craft` | `main` also lacks WP1 to WP7, so its differences would say nothing about WP8. |
| Obsidian callout titles | The meaning alone. The page stays in the `#p` tag. Unnamed colours keep their old title | Plan W5. |
| Obsidian tags | Lower case, spaces and punctuation become `-`. Names made only of digits, and colours no note uses, give no tag | Obsidian rejects such tags. |
| `pdfSubject` switch: no storage named | `ambience.paper.meaningsInPdf`, on by default | It is a device's export choice, not part of the names. A v0.15 device that syncs preferences drops it, and it returns to on (R17 describes this). |
| *Group by meaning* choice | Kept in local storage beside the Markdown style | That is where the style is kept. |
| `meanings.emptyTitle` in ASSETS.md | No such string exists. The drawing stands beside the suggestion button | The strings file is final. |
| Suggestions as ghost chips | One dashed chip that names all five | `meanings.suggest` is one string, and one click fills all five. |

Refused names: the text stays in the field with a hint inside it, and the colour keeps the name it had before the edit.

Also added at the owner's request (2026-12-22): **Copy as quote** on existing highlights, in the annotation popover beside *Copy quote*. It runs `format_quote`, so it follows the quote format setting and gives the text that dragging gives. The WP13 work order lists the two WP7 checks that need a visible desktop.

## Approvals

The owner allowed reasonable, measured first-load raises (2026-12-22). This package raises the guard by 3,072 B, to 762,880 B, in its own commit.

## Open questions

None.

## Contracts

- Unchanged: `ColorMeanings`, the synced record, its merge and its snapshot field.
- `get_color_meanings` returns the names by colour, or `{}`.
- `edit_meanings` opens Settings › Papers with the first field focused, through the window event `lexipdf:open-settings`.
- `src/store/meaningsView.ts` is the one place views read names from: `useColorMeanings`, `useColorName`, `saveColorMeanings`. WP9 should use it.
- `exportAnnotationsMarkdown` takes a fourth argument, `{ meanings, groupByMeaning, otherLabel }`. `exportAnnotatedPdf` takes `subjects`.

## Sizes

First-load JS 758,914 → 761,943 B (guard 762,880). The toolbar shows colour dots from the start, so the store, the named tooltips and the menu row load with it. The editor, its drawing, the storage code and the Phase 28 icons don't. A first version measured 763,582 B: it also loaded the storage module and all four Phase 28 icons at startup. Entry CSS 130,582 B, unchanged.

| Asset | Before raw | After raw | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| ColorMeaningsEditor JS | — | 3573 | — | 1583 |
| ColorMeaningsEditor CSS | — | 2136 | — | 766 |
| meaningTag CSS | — | 279 | — | 203 |
| colorMeanings (storage) JS | shared | 1192 | shared | 705 |
| `edit_meanings` command JS | 84 | 172 | 119 | 186 |
| AnnotationPopover JS | 4480 | 5375 | 1913 | 2274 |
| SelectionPopover JS | 12727 | 12895 | 5103 | 5138 |
| SelectionPopover CSS | 817 | 957 | 418 | 472 |
| RightInspector JS | 49758 | 51789 | 15830 | 16438 |

## Performance

Not measured. A name is on screen as it is typed and stored behind that.

## Layout shift

Chromium, all entries, including those after input:

- Settings: 0 when the suggestions fill in, 0 when a hint appears.
- The colour menu and the annotation card change size once when they turn into the editor, and re-anchor (0.0129 and 0.0112). The editor loads first, so there is no empty step between.

## Tests

- `phase28Meanings.test.tsx`: saving, clearing, trimming, duplicate and long names, input methods, suggestions, a failed save, tooltips and keys, the legend, both commands, Notes with and without names, the annotation card, and *Copy as quote*.
- `phase28MeaningsExport.test.ts`: `/Subj` read back with pdf-lib for a highlight, underline, area and note, import ignoring it, and Markdown in all three styles, grouped and not.
- `phase28Commands.test.tsx`: the two commands and `colorHintLine.css` leave the lists of stubs.
- In Electron 43 with real mouse input: every surface, and exports through the Notes menu. The downloaded PDF held `/Subj` with the switch on and none with it off.
- Type-check, build, `contrast.py`, the spacing audit (39 off-grid values) and `export-art.mjs --check` for this drawing passed. The check still lists WP9's and WP11's drawings as missing.

Not checked: touch layouts in a browser, and Firefox.

## Test runs

| Run | Result |
| --- | --- |
| First set, back to back: 1, 2 | 213 files, 3,017 passed, 8 skipped, 15.84 s and 16.19 s |
| First set: 3 (slow) | **1 failed**, 27.62 s: `phase11Delights` |
| Second set, back to back: 1, 2 | 213 files, 3,017 passed, 8 skipped, 15.99 s and 16.22 s |
| Second set: 3 (slow) | **3 failed**, 26.83 s: `phase11Delights`, `phase24ShellWiring`, `phase9MobileUi` |
| Final 1, 2, 3, with 20 s between runs | 213 files, 3,017 passed, 8 skipped, 16.25 s, 16.25 s, 16.14 s |

Both slow runs came third in a set without pauses, with the same kind of timeouts WP1 recorded on the branch without its changes. `phase11Delights` passed alone 3 of 3; the other two weren't run alone. During the final set the CPU sat at 100 to 103 °C throughout each run and cooled to about 60 °C in the pauses, so heat is the likely cause of the slow runs. No slow run was logged, so this isn't proven. Leaving 20 s between full runs avoided it here.

## Temporary edits for evidence

Separate Electron profiles with four seeded highlights whose quotes don't match the page's words.

## Evidence index

- `meanings-settings--{paper,sepia,dark}--en.png`: opened by the palette command.
- `meanings-empty--paper--zh.png`: before any name exists.
- `meanings-popover--paper--en.png`: the toolbar's colour menu turned into the editor.
- `notes-filter--paper--en.png`: the filter with three names.
- `export-grouped.md`: the file downloaded with *Group by meaning* on.
- `meanings--board-vs-app.png`: the board above, the app below.
