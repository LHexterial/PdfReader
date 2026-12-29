# WP10 · Plate compatibility

Implemented on `phase35-diagrams` after Phase 35 WP2. No model calls, new dependencies or changes to model instructions.

## Decisions

- A bar chart expands explicit y bounds to cover all observations across all series and the zero baseline. A wider bound stays intact. Missing values remain missing and automatic bounds stay automatic. Deliberate clipping via a narrow bar range is no longer possible. The stored JSON stays unchanged. Other marks and function windows keep their previous rules.
- Backtick fences accept an info string without backticks. Only `plate` and `plate json` (case insensitive, with spaces or tabs) select a native plate. Teaching examples such as `plate example` stay code and never request a correction. A longer code fence can still quote a plate. Streaming, source editing, chat positions and standalone sheet and notebook plates follow the same convention.
- Leading plus uses the same precedence and limits as leading minus. Fractional scientific notation such as `.5e-3` works. Calls use case-insensitive function names. Scalars look up the exact slider name before trying x, pi and e without regard to case. A slider named E can coexist with the constant e. There is no new step function.

## Verification

- [Ten regression cases](../../../../tests/phase34Compatibility.test.tsx) cover positive and negative overflow, vertical and horizontal layout, missing values, unchanged non-bar windows, signed powers, slider precedence, parser limits and fence handling across the UI and storage paths.
- Phase 32 and 34 reference checks passed 47 and 21 tests respectively. The expression parser and sheet stream references live under Phase 32. Phase 34 retains the 20,000 random formula check.
- Replayed the [WP2 corpus](../../../phase35/evidence/WP2/notes.md) offline. All 175 arrows matched in 21 drawings and nine unsupported examples stayed as source.
- TypeScript and the production build passed. Importing sheet stream constants into the standalone answer renderer added a lazy chunk and 27 startup bytes. Keeping the two small patterns local there and testing the same inputs against both paths restored 766,416 B against 766,464 B. Gzip sizes were 3.89 kB for StudyResult, 4.90 kB for schema, 5.60 kB for Plate and 14.00 kB for DockPane.
- Full Vitest run with eight workers passed 4,340 tests in 304 files, with two skips.
