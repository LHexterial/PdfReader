# Phase 31 design kit: the assistant and the notebook

Covers the interfaces added in Phases 25, 26, 27 and 31: Ask (the AI tab), AI suggestions, AI permissions and the notebook. The rules are in the [style guide](../STYLE_GUIDE.md), §10.19.

## The idea

- **The assistant writes in the margin.** A question carries the margin bracket, an answer is set text, and its sources are footnotes.
- **A suggestion is a proof.** It arrives on a sheet with crop marks. The reader ticks what stays, and the ticked marks show in pencil on the page before anything is saved.
- **The notebook is a commonplace book.** Page numbers sit in the margin column, and text is typeset until you click into it.

## Files

| What | Where |
| --- | --- |
| Icons: Ask, Revise, Notebook, Add to notebook, In notebook | `icons/icons.mjs` → `src/components/icons/ask.tsx` and `commonplace.tsx`, with SVGs in `icons/svg/` |
| Drawings: `spot-ask`, `spot-commonplace`, `spot-letter` | `src/components/ornaments/art/` |
| Proof marks: `proof-corner`, `proof-tick` | `src/components/ornaments/art/` |
| Styles | `src/components/assistant/{chat,permissions,tick}.css`, `src/components/notebook/notebook.css` |

After editing an icon, run `node design/phase31/tools/build-icons.mjs`.

## Size

First load measured 766,201 B before the redesign and 766,272 B after it (+71 B). The limit in `tests/phase6Pwa.test.ts` was 766,208 B, so it went up one 256 B step to 766,464 B. The drawings and styles load with the assistant and the notebook. What remains in the first load is the names of the new files. Two rules keep it there:

- The proof marks are their own files. Sharing `check.svg` or `crop-marks.svg` with other lazy screens pulls that art into the first load.
- The icons are in two files, so opening one surface doesn't load the other's.
