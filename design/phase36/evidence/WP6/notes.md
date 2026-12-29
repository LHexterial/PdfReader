# Phase 36 WP6 · Hand-over from 31-H and 31-M

**Skipped on 2026-12-29, because neither is built.** The plan asks for the hand-over only where they exist. No code or test was added, so nothing pretends to be a contract with a tool that isn't there.

## How this was checked

- None of the nine tools named by [31-H and 31-M](../../../../plans/31-phase31-ai-application-tools.md) (`list_page_figures`, `capture_pdf_region`, `extract_table`, `extract_formula`, `recognize_page_text`, `propose_study_cards`, `generate_quiz`, `propose_glossary_terms`, `build_concept_map`) is in `src` or `tests`. This covers every local and remote branch as last fetched, the four worktrees, the stash and the history. The same search does find `propose_text_revision`, which exists.
- The tool registry has no equivalent under another name.
- Their prerequisites are missing too. 31-H needs 31-G, and 31-M needs 31-C and 31-J. The plan record names 31-C1 as next after Phase 34.
- Figure detection and region capture, which 31-H is to reuse, exist. They hand over no table or map.

## What the plates already take

- **Tables (31-H2):** a comparison with a source on each cell or row, where `null` reads *Not reported*, or a chart. Tested in WP1.
- **Maps (31-M3):** a concept plate where a link with a supplied source is solid and any other is dashed. Tested in WP2.

## For whoever builds them

- A comparison holds 6 columns and 12 rows, and has no merged cells. H2 has to split a larger table or raise the limit.
- A map holds 40 ideas and 60 links, stated or inferred. M3 also wants links made by the reader told apart, which has no mark yet.
- Across two papers, cite by source id (`s2`), not by page. Inside a plate, `p. 6` takes the first source on a page 6, whichever paper it is from.
- The contract tests of this package belong to the change that delivers each tool.
