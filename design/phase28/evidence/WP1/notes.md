# WP1 · Contracts, storage, commands and shell seams
Part 1 of 4 on `phase28/wp1-contracts` (cut from `phase28-craft` at `97a9b96`): the frozen contracts, the raised
first-load guard, and the storage of colour meanings (synced) and lookup history (device-local, backups only).
Nothing visible changes. Next: part 2 (tab session and stores), part 3 (commands, palette, keys, page labels),
part 4 (shell seams, menus, dev hook, screenshots).

## Deviations
| Brief or plan said | I did | Why |
| --- | --- | --- |
| `ResolveLocation = (query, ctx: LocationContext, …)` "unchanged from the plan" | Defined `LocationContext` (pages, current page, labels, outline, bookmarks, placeholders, the reference index on demand, locale) | Neither the brief nor the plan defines it, and WP4 codes against it. **Needs your approval** (see *Open questions*) |
| `PlanAnnotationPass` "as in the plan", returning `PassStop[]` | Its input annotations gain `comment?: string` | Brief `PassStop` has `comment?`, which the plan's input couldn't fill. **Needs your approval** |
| Plan §3.2 selection types `LayerSpan`, `SentenceSpanAt`, `ParagraphAt(layout: PageTextLayoutLike, …)` | Left out | Superseded by brief R6/R7 (`UnitSpan`, `UnitAt`, `RangeForUnit` work from the page text model, not reconstructed layer text). `PageTextLayoutLike` isn't defined anywhere |
| Plan `LookupRecord.source: 'dictionary' \| 'online' \| 'ai'` | `source: LookupSource` | Same union, named once (brief §3.2) |
| Meanings: "trimmed, 1–24 chars, no newlines, unique case-insensitively" | A name containing a line break is dropped, not cleaned; length counts code points; uniqueness uses `toLocaleLowerCase`; for a repeated name the first colour in amber, mint, sky, rose, violet order keeps it; an empty record with a valid time is kept | Clearing every name is a change that must sync too, so `{ meanings: {}, updatedAt }` survives sanitizing |
| Meanings in backups (§3.3: "Yes") | Restore in **merge** mode keeps the newer record by `updatedAt`; **replace** mode takes the file's record. Restoring meanings sets `settingsApplied` | Mirrors how the sync merge treats the record |
| `ShouldRecordLookup`: "≤ 4 words, or one Han term ≤ 8 chars" | Implemented in `lookupHistory.ts`: trimmed text of ≤ 64 characters with ≤ 4 whitespace-separated words, unless it contains any Han character, in which case it must be one Han run of 1–8 characters (so `GPU 加速` isn't recorded) | WP11 calls it; the rule for mixed scripts wasn't stated. See *Open questions* |
| Lookup records: "dedupe by `term`, bump `count`, keep the newest sentence" | A repeat also takes the newest lookup's document, page, rect, surface and source; a repeat without a sentence keeps the old one; `firstAt` and `id` stay | The record points at the most recent place the reader met the term |
| Lookup writes: "one write per 2 s at most" | The first write goes at once, later ones trail to the 2 s mark. Each write reads what storage holds and merges it by term, dropping only what this tab removed or cleared since its last write. A `pagehide` listener flushes a pending write | Two open tabs would otherwise overwrite each other's lookups, as `readingStatsStorage.addSessions` already guards against for sessions |
| Backup restore of lookups | **merge**: by term (newer fields, larger count, earliest `firstAt`); **replace**: the file's list | Matches sessions (`addSessions` / `writeSessions`) |
| Not asked for | `subscribeColorMeanings` / `announceColorMeanings`, and `lookupHistory.subscribe` | Sync and restore change meanings outside the editor, so WP8 and WP9 need to hear about it; WP11's panel likewise |
| Step 3: `TabSessionV2.placeholders` in `useReaderStore.tsx` | Moved to part 2 | It is written from the placeholder store (step 4), so the two are built and tested together |

## Approvals
| Asked | Answered by | Answer |
| --- | --- | --- |
| Split WP1 into four parts, reporting after each | Owner's standing instruction (one small work package at a time) | — |

## Open questions
1. **`LocationContext`** (above): approve as written, or change before WP4 starts. The contracts freeze when WP1
   merges.
2. **`PlanAnnotationPass` input `comment?`**: approve.
3. **Mixed-script lookups**: should a short mixed selection like `GPU 加速` be recorded? Today's rule says no.
4. **WP0 isn't merged yet**, so this branch has no Phase 28 strings. Part 3 lists the palette commands with their
   labels from `copy/strings.md`. Before part 3 I'd merge WP0 into `phase28-craft` and that into this branch (the
   delegation's wave 1 merges both anyway).

## Contracts
`src/core/phase28Contracts.ts` as committed in `a3cd80f` (its own commit):

```ts
import type {
  AnnotationColor, AnnotationRecord, BookmarkRecord, NormalizedRect, OutlineItem, PageTextModel,
} from '../types';
import type { PageTextLayout } from './pdf/extractParagraphs';
import type { ReferenceIndex } from './pdf/referenceIndex';

/*
 * Phase 28 seams, frozen by WP1 (brief §3.2, with plan §3.2 where the brief keeps it). Later work orders annotate
 * their exports with these types (`export const unitAt: UnitAt = …`), so a signature can't drift silently.
 */

// ── Tooltips (R1) ────────────────────────────────────────────────────────────────────────
export type TipPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right';
/** Keys use the platformShortcut() hint syntax ("Ctrl + \\"). */
export interface TipSpec { label: string; keys?: string; detail?: string; placement?: TipPlacement; preview?: string }
/** data-tip, data-tip-keys, data-tip-detail, data-tip-placement on any element. */
export type ReadTipSpec = (element: Element) => TipSpec | undefined;
/** For surfaces that compute their tip on the fly (the highlight comment preview, W1 extra). */
export interface TooltipHost {
  show(anchor: Element | DOMRect, spec: TipSpec, options?: { immediate?: boolean }): void;
  hide(): void;
  readonly warm: boolean;                          // inside the 600 ms warm window
}

// ── Commands (R11) ───────────────────────────────────────────────────────────────────────
export type CommandEffect = 'read' | 'navigate' | 'session' | 'write';
export interface CommandDescriptor {
  name: string;                                    // snake_case, e.g. 'drop_placeholder'
  labelKey: string;                                // i18n key
  icon?: string;                                   // icon export name
  shortcut?: string;                               // platformShortcut() hint syntax
  effect: CommandEffect;
  palette: boolean;                                // listed in the command palette
  load: () => Promise<{ run: (args: unknown, ctx: CommandContext) => Promise<unknown> }>;
}
export interface CommandContext { documentId?: string; paneId?: string; locale: string; signal?: AbortSignal }
export class CommandError extends Error {
  constructor(readonly code: 'no-document' | 'not-found' | 'invalid' | 'aborted', message?: string) { super(message ?? code); }
}

// ── Selection units (R6–R8) ──────────────────────────────────────────────────────────────
export type SelectionUnit = 'word' | 'sentence' | 'paragraph';
export interface UnitSpan { paragraph: number; start: number; end: number; rects: NormalizedRect[] }
export type UnitAt = (model: PageTextModel, layout: PageTextLayout | undefined, point: { x: number; y: number },
  unit: Exclude<SelectionUnit, 'word'>) => UnitSpan | undefined;
export type RangeForUnit = (layer: HTMLElement, span: UnitSpan, model: PageTextModel) => Range | undefined;

// ── Locations (plan §3.2) ────────────────────────────────────────────────────────────────
export type LocationKind = 'page' | 'label' | 'relative' | 'percent' | 'end' | 'section' | 'heading'
  | 'figure' | 'table' | 'equation' | 'placeholder' | 'bookmark';
export interface LocationCandidate {
  kind: LocationKind;
  page: number;                 // one-based physical page
  top?: number;                 // normalized, when known (section, figure)
  label: string;                // what the row shows: "p. xii", "§3.2 Results", "Figure 3"
  detail?: string;              // second column: "p. 14", chapter title
  score: number;                // 0–1, higher first
}
export type PageQuery =
  | { kind: 'number'; value: number }          // "12", "p12", "p. 12", "第 12 页"
  | { kind: 'label'; value: string }           // "xii", "A-3"
  | { kind: 'relative'; delta: number }        // "+5", "-3"
  | { kind: 'percent'; value: number }         // "60%"
  | { kind: 'end' }                            // "end", "$", "末页"
  | { kind: 'object'; object: 'figure' | 'table' | 'equation'; label: string }  // "fig 3", "图 3", "eq. (5)"
  | { kind: 'section'; number: string }        // "3.2", "§3.2"
  | { kind: 'text'; text: string };            // anything else: heading search
export type ParsePageQuery = (input: string) => PageQuery[];  // most specific first, at most 3 readings
/** What the resolver reads about the open document. Not in the brief or the plan: added by WP1 (see its notes). */
export interface LocationContext {
  numPages: number;
  currentPage: number;                                       // one-based
  labels?: readonly string[];                                // one per page (pageLabels.ts); undefined without /PageLabels
  outline: readonly OutlineItem[];                           // the PDF's outline, or the inferred one
  bookmarks: readonly Pick<BookmarkRecord, 'title' | 'pageNumber'>[];
  placeholders: readonly Placeholder[];
  /** The Phase 24 reference index (figure, table and equation captions), built on first use. */
  references: () => Promise<Pick<ReferenceIndex, 'entries'>>;
  locale: string;
}
export type ResolveLocation = (query: string, ctx: LocationContext, signal?: AbortSignal) => Promise<LocationCandidate[]>;

// ── Colour meanings (R17) ────────────────────────────────────────────────────────────────
export type ColorMeanings = Partial<Record<AnnotationColor, string>>;   // trimmed, 1–24 chars, no newlines, unique
export interface ColorMeaningsRecord { meanings: ColorMeanings; updatedAt: number }
export type SanitizeColorMeanings = (raw: unknown) => ColorMeaningsRecord | undefined;
export type MergeColorMeanings = (a?: ColorMeaningsRecord, b?: ColorMeaningsRecord) => ColorMeaningsRecord | undefined;

// ── Annotation pass and the shared mask (R15) ────────────────────────────────────────────
export interface MaskHole { id: string; pageNumber: number; rects: NormalizedRect[]; order: number; color?: AnnotationColor }
export interface PassStop extends MaskHole { annotationId: string; color: AnnotationColor; comment?: string }
/** Plan §3.2, returning `PassStop[]` in reading order. */
export type PlanAnnotationPass = (input: {
  annotations: readonly { id: string; pageNumber: number; rects: NormalizedRect[]; color: AnnotationColor; kind: string; comment?: string }[];
  colors?: readonly AnnotationColor[];   // filter; undefined = all
  columnsOf: (page: number) => readonly { left: number; right: number }[] | undefined;
}) => PassStop[];

// ── Placeholders (R22) ───────────────────────────────────────────────────────────────────
export interface Placeholder { id: string; documentId: string; slot: 1 | 2 | 3; page: number; y: number; createdAt: number }
export const MAX_PLACEHOLDERS = 3;
export interface TabSessionV2 {                    // lexipdf:session-tabs
  documentIds: string[]; activeDocumentId: string | null; deskOpen: boolean;
  placeholders?: Record<string, Placeholder[]>;    // by documentId; Phase 29 adds `windows`
}

// ── Lookup history (R19, R20; plan §3.2) ─────────────────────────────────────────────────
export type LookupSource = 'dictionary' | 'online' | 'ai';
export interface LookupRecord {
  id: string;                    // 'l_' + 10 base36
  term: string;                  // normalizeVocabWord(surface) or the cleaned short phrase
  surface: string;               // as selected, NFKC, ≤ 64 chars
  documentId: string;
  documentName: string;          // for display when the document is gone
  page: number;
  rect?: NormalizedRect;
  sentence?: string;             // ≤ 240 chars
  source: LookupSource;
  count: number;                 // lookups of this term, all documents, bumped on repeat
  firstAt: number;
  lastAt: number;
}
export const LOOKUP_HISTORY_CAP = 500;
export const LOOKUP_HISTORY_DAYS = 180;
export type ShouldRecordLookup = (cleanedText: string) => boolean;   // ≤ 4 words, or one Han term ≤ 8 chars

// ── Ink ghosts (W10) ─────────────────────────────────────────────────────────────────────
export interface LeavingAnnotation { record: AnnotationRecord; at: number }          // kept 320 ms, memory only
export interface RecolouredAnnotation { id: string; previous: AnnotationColor; at: number }   // kept 320 ms

// ── Drag out (W9) ────────────────────────────────────────────────────────────────────────
export const QUOTE_MIME = 'application/x-lexipdf-quote';
export interface QuotePayload { documentId: string; page: number; rects: NormalizedRect[]; quote: string; annotationId?: string }

// ── Scrub preview (R13) ──────────────────────────────────────────────────────────────────
export const SCRUB_RENDER_PRIORITY = 110;
export interface ScrubPreview { request(page: number, band: { top: number; height: number }): Promise<ImageBitmap | undefined>; clear(): void }
```

## Sizes
| Measure | Before (`97a9b96`) | After |
| --- | --- | --- |
| First-load JS | 756,626 B over 42 files | 756,499 B over 41 files (−127 B) |
| Entry JS | 219,881 B | 219,783 B |
| Entry CSS | 131,371 B | 131,371 B |
| First-load guard (`tests/phase6Pwa.test.ts`) | 756,736 B | 758,784 B (`1c1c3c3`, its own commit, comment names brief §4.3) |

The new storage code is in lazy chunks: `syncMerge` 3,620 → 4,313 B (1,512 → 1,836 B gzip) and `types` (sync and
backup) 12,247 → 16,266 B (4,436 → 5,921 B gzip). First-load fell because Rollup folded the 587 B `tombstones`
chunk into the preloaded `db` chunk (66,683 → 67,244 B), dropping one preload. No new chunk. CORE_ASSETS unchanged:
yes (`phase6Pwa` passes).

## Performance
Not applicable. Lookup writes are coalesced to one per 2 s (tested).

## Layout shift
Not applicable: nothing visible changes.

## Tests
- `tests/phase28Contracts.test.ts` (7): the constants (`SCRUB_RENDER_PRIORITY` above `PEEK_RENDER_PRIORITY`), the
  `CommandError` codes, and type-level checks of every seam with `expectTypeOf`. They run under `npx tsc --noEmit`;
  checked that a wrong type fails it.
- `tests/phase28Storage.test.ts` (13), written before `syncMerge.ts` and `backup.ts` changed:
  - meanings: sanitizing, merging by time (equal keeps `a`), storage and subscribers, travelling as
    `data.colorMeanings` and never inside reader preferences, **the mixed-version round trip** (a v0.15 peer drops
    the field and changes a preference; the next v0.16 sync restores the names, keeps the peer's preference, and a
    second v0.16 device picks them up), newer and older remotes, and the backup round trip in merge and replace;
  - lookups: `shouldRecordLookup`, repeats by term, the 500 and 180-day caps on every write, **at most one write per
    2 s** (fake clock), another tab's records kept but not ones this tab removed;
  - backups: lookups only with *Include reading statistics*, never in sync, restored by merge or replace, invalid
    records dropped.
- Mutation checks: dropping `colorMeanings` from the sync merge fails 3 tests; merging it by export time instead of
  its own fails 1.
- WP0's `phase28Guards.test.ts` (not on this branch yet) run from a temporary copy: the three new source files pass
  (no AI marks, sound, speech or HTML strings). Copy deleted.
- Older tests edited: `tests/phase6Pwa.test.ts`, the guard line only (brief §4.3).
- Three full runs green: yes.

## Test runs
| Run | Result | Known load-sensitive failures (§5.4) | Each passed alone |
| --- | --- | --- | --- |
| Baseline (`97a9b96`, WP0's notes) | 194 files, 2,329 passed | none | — |
| 1 | 196 files, 2,349 passed (16.8 s) | none | — |
| 2 | 196 files, 2,349 passed (15.5 s) | none | — |
| 3 | 196 files, 2,349 passed (15.2 s) | none | — |

## Temporary edits for evidence
- `tests/zzGuardsFromWp0.test.ts`: a copy of WP0's guard test, run once. Deleted; never committed.
- `src/core/storage/syncMerge.ts` mutated twice for the mutation checks, then restored from a copy. The diff shows
  only the intended change.

## Evidence index
None in part 1 (nothing visible). Part 4 adds `palette-commands--paper--en.png`, `palette-commands--dark--zh.png`
and `reading-aids--paper--en.png`.
