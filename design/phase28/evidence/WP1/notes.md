# WP1 · Contracts, storage, commands and shell seams
`phase28/wp1-contracts`, cut from `phase28-craft` at `97a9b96`, with WP0 merged in at `70eb473`. Built in four
parts: (1) frozen contracts, the raised first-load guard, colour meanings (synced) and lookup history
(device-local, backups only); (2) the placeholder, second-pass and ink-ghost stores and tab session v2; (3) the
command registry, palette rows, the new keys and page labels; (4) the shell seams, stub mounts, gated menu rows
and dev hook. Every command is still a stub: a reader of this branch sees only the new palette rows.

| Commit | Part |
| --- | --- |
| `a3cd80f` | Contracts (`src/core/phase28Contracts.ts`) |
| `1c1c3c3` | First-load guard 756,736 → 758,784 B |
| `1dbedfa`, `7c2adb7` | Colour meanings and lookup history; short mixed-script lookups |
| `ca91edb` | Part 1 notes |
| `04c3de4`, `9c2cdb3` | Placeholder, pass and ghost stores; ghost rules moved out of the entry |
| `cc2ba62` | Registry, catalogue, palette rows, keys, `pageLabels.ts` |
| `56c0758`, `a39ca68` | Seams, stubs, gated menus, dev hook; Second pass as a switch, skim/pass via a subscription |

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
| `ShouldRecordLookup`: one Han term ≤ 8 chars | Mixed scripts allowed (`7c2adb7`): ≤ 64 characters, ≤ 4 words, ≤ 8 Han characters, no sentence break inside | Owner's decision 2026-12-21: `GPU 加速` and `Transformer 模型` are recorded; passages are not |
| Placeholders persist in the tab session | `placeholdersView` writes `placeholders` into `lexipdf:session-tabs` itself; `useReaderStore` keeps the field (filtered to open documents) when it rewrites the session, and fires `lexipdf:tabs-changed` with the open document ids | The reader store stays the only owner of tabs without importing the placeholder store into the entry; closing a tab forgets its placeholders |
| R16: skim and second pass exclude each other | `skimView` exports `subscribeSkim`; `passView` ends the pass when skim starts, and `startPass` calls `endSkim()` | The entry never imports the pass store. A listener set in `skimView` (`onSkimStart`, tried first) cost 62 B of first-load once the pass store became reachable |
| Ink ghosts (W10) in `useAnnotationStore` | The diff rules live in `src/store/annotationGhosts.ts`, loaded on `openDocument` and handed the store's state; `useAnnotationStore` only records `leavingAnnotations` / `recolouredAnnotations` | Kept 1.1 kB out of the entry. The first change after opening a document may reach the ghosts a microtask late; a change made after switching documents is dropped |
| Commands: the 16 planned names | Adds `grow_selection` and `shrink_selection` (not in the palette) | R9's Alt + Shift + → / ← run through the registry like every other new key |
| Stub modules per work order | Adds `commands/preview.ts` (WP6) and `commands/meanings.ts` (WP8) | `page_preview`, `edit_meanings` and `get_color_meanings` had no module to live in |
| Keys map to commands | `keyCommands` carries args: `start_second_pass {toggle: true}`, `drop_placeholder {toggle: true}`, `go_to_placeholder 'next' / 'previous'` | Shift + H and M toggle; the palette rows start/drop. WP5 and WP9 implement both forms |
| Menus show Placeholders and Second pass | The rows render from a lazy `CommandMenuRows.tsx` (icons in `commandIcons.ts`) and only for commands listed in `menuCommands`, which is empty | Stubs render nothing (prompt), so every existing menu test passes unedited. **WP5 and WP9 add their names to `menuCommands`** and update the row counts in `phase19Menu`, `phase21AidPreview` and `phase24ShellWiring` |
| Second pass row | A switch (`role="switch"`, `aria-checked`), like Skim beside it; the More-menu preview shows a margin-bracket stand-in from `AidPreview.tsx` | WP9 replaces the stand-in with its drawing |
| Popover stubs | `SelectionUnitLabel` in the popover's leading slot, `LookupTimesLine` after the translation card, `ColorHintLine` after the hint paragraph | Where each line reads naturally; each has its own empty stylesheet (R30) |
| `MarginMap` | Gains `currentMatch?: number` (passed by `PdfViewer`), unused | R12's seam for WP6 |
| Tests | New `tests/phase28Stores.test.tsx`, `phase28Keys.test.tsx`, `phase28Commands.test.tsx` | One file per part, all under the Phase 28 prefix |

## Approvals
| Asked | Answered by | Answer |
| --- | --- | --- |
| Split WP1 into four parts, reporting after each | Owner's standing instruction; on 2026-12-21: "complete them together" | Parts 2–4 done in one go |
| `LocationContext` as written | Owner, 2026-12-21 | Approved |
| `PlanAnnotationPass` input `comment?` | Owner, 2026-12-21 | Approved |
| WP0 merge order (WP0 → `phase28-craft` → this branch) | Owner, 2026-12-21 | Approved; merged at `70eb473` |
| Mixed-script lookups | Owner, 2026-12-21 | Record short ones (`GPU 加速`, `Transformer 模型`) with length limits |

## Open questions
1. **First-load headroom.** WP1 ends at 758,737 B against the 758,784 B guard: 47 B left. Brief §4.3 sized the
   raise for WP1 *and* WP2's tooltip host, which must be in the entry (it serves every `data-tip`). Either raise the
   guard again in WP2 by the host's measured size, or find that much elsewhere in the entry first.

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
| Measure | Before (`97a9b96`) | After part 1 | After WP1 (`a39ca68`) |
| --- | --- | --- | --- |
| First-load JS | 756,626 B, 42 files | 756,499 B, 41 files | **758,737 B, 41 files** (+2,111 B) |
| Entry JS | 219,881 B | 219,783 B | 221,779 B |
| Entry CSS | 131,371 B | 131,371 B | 131,371 B (cap 132,960 B) |
| First-load guard | 756,736 B | 758,784 B | 758,784 B (47 B left) |

Where WP1's first-load bytes went: the session field and `tabs-changed` event in `useReaderStore` (~220 B), the
ghost state and hand-off in `useAnnotationStore` (~300 B), the new keys in `shortcuts.ts` (~540 B), registry
dispatch in `useReaderShortcuts` (~430 B), the palette rows, the menu seams in `TopBar`, the stub mounts and
`subscribeSkim`.

Lazy chunks, none preloaded or in `sw.js`'s core list (checked `dist/index.html`): command `catalogue` 4,557 B
(1,271 B gzip), `CommandMenuRows` 2,458 B (1,283 B gzip, with the pass store), `commandIcons` 4,244 B (1,970 B gzip,
with the placeholder store), `annotationGhosts` 1,038 B (534 B gzip), and eight stub modules of 83–197 B. A lazy
chunk must never import `TopBar.tsx`: doing so (tried once) re-split the entry into 67 files and 767,715 B, so
`CommandMenuRows` takes `ActionRow` as a prop.

## Performance
Not applicable. Lookup writes are coalesced to one per 2 s (tested).

## Layout shift
None: the stubs render nothing, and the menu rows stay hidden until their commands land.
`reading-aids--stub--paper--en.png` shows the Reading aids submenu exactly as on `phase28-craft`.

## Tests
Part 1 (`tests/phase28Contracts.test.ts`, 7; `tests/phase28Storage.test.ts`, 13), as recorded at `ca91edb`, plus the
mixed-script cases (`GPU 加速`, `Transformer 模型`, `BERT模型`, `大语言模型 LLM` in; `GPU 加速 了 模型 训练`,
`Transformer 模型在自然语言处理`, a 10-Han term, a sentence break, 65 characters out).

- `tests/phase28Stores.test.tsx` (8): placeholder sanitizing; drop, lift, clear and restore (one notification
  each); session persistence and forgetting closed documents; tab session v2 through `ReaderProvider` (reload,
  close tab, a v0.15 session, a broken field); skim and pass excluding each other; pass colours; ghosts for 320 ms
  (never stored, undo of a create, a sync tombstone and a recolour through reload); the 200-rect cap.
- `tests/phase28Keys.test.tsx` (8): `'` / Shift + `'` by `code` (US and German layouts), M, Shift + H, Alt + Shift +
  → / ← only inside a text layer, never in an editable field or a dialog, and dispatch through the registry with
  each key's args and context.
- `tests/phase28Commands.test.tsx` (9): the registry (every planned name once, duplicates throw, unknown names
  rejected, a stub's `CommandError` swallowed quietly), palette descriptors with their copy, shortcuts and icons, the
  desk rows (only document-free commands run), stubs quiet from the palette, no
  translation or AI import under `src/core/commands`, the placeholder palette rows, **the gated menu seams** (nothing
  while `menuCommands` is empty; with it filled: the Placeholders submenu, disabled rows with their hint, the
  Second pass switch with its description, running a row is quiet), and the stub components rendering nothing,
  each importing its own empty stylesheet.
- Older tests edited: none in parts 2–4. Every shortcut, palette and menu test passes unedited.
- WP0's guards (`phase28Guards`, the `title=` ratchet at 48) and `phase6Pwa` pass in every full run.

## Test runs
| Run | Result | Known load-sensitive failures (§5.4) |
| --- | --- | --- |
| Part 1, ×3 | 196 files, 2,349 passed | none |
| `56c0758`, ×3 (before the last fix) | 202 files, 2,796 passed, 24 skipped | none |
| `a39ca68` run 1 (15.5 s) | 202 files, 2,796 passed, 24 skipped | none |
| `a39ca68` run 2 (15.5 s) | same | none |
| `a39ca68` run 3 (slow) | 4 failed | `phase19Labels`; **also** `phase11Delights`, `phase20`, `phase21AidPreview` (timeouts) | yes, all four, 3 times |
| `a39ca68` runs 4–5 (15.5 s) | 2,796 passed | none |
| `a39ca68` run 6 (26.5 s) | 5 failed | `phase19Labels`; **also** `phase11Delights`, `phase21AidPreview`, `phase22VocabList`, `phase24ShellWiring` (timeouts, a palette not found in time) | yes |

**The slow mode is not WP1's.** Every full run on this machine lands at either ~15 s (green) or ~26 s (App-level
tests time out at 5 s or miss a 1 s `waitFor`). To check, I alternated full runs of `phase28-craft` at `da91dd0`
(WP0, no WP1) and this branch, four each:

| Pair | `phase28-craft` | `phase28/wp1-contracts` |
| --- | --- | --- |
| 1 | 2,714 passed, 14.8 s | 2,796 passed, 15.5 s |
| 2 | **6 failed, 26.5 s**: `phase11Delights`, `phase19Labels`, `phase20`, `phase21AidPreview`, `phase5Ui` | 2,796 passed, 15.5 s |
| 3 | 2,714 passed, 15.1 s | **10 failed, 26.4 s**: `historyUndo`, `phase10ShareAndUi`, `phase11Delights`, `phase12LampAndRuler`, `phase15ColumnViewIntegration`, `phase17BufferBar`, `phase19Menu`, `phase3Interaction`, `phase6Tabs` |
| 4 | 2,714 passed, 15.2 s | **1 failed, 26.0 s**: `phase24MarginViewer` |

The base branch fails the same files the same way in its slow runs, and a fast run's duration is unchanged by WP1
(15.5 s against part 1's 15.2–16.8 s). By §5.4's letter the slow runs are not green, since they fail files outside
the four listed; I'm reporting them rather than counting them. The brief's list predates `b5252e3`/`b34665e`, which
fixed those four for the *fast* mode only.

## Temporary edits for evidence
- Part 1: a copy of WP0's guard test and two mutations of `syncMerge.ts`, all removed (see `ca91edb`).
- Screenshots: the test paper (`design/phase28/tools/make-paper.mjs`) was copied into an untracked
  `.evidence-tmp/` folder for the dev server to serve, then deleted. Never committed.
- `placeholders-menu--paper--en.png` and `reading-aids--paper--en.png` add every menu command to `menuCommands` in
  the running page only, to show what WP5 and WP9 switch on. No source change.

## Evidence index
Captured from `npm run dev` on this branch, fresh Firefox profile, 1440 × 900 at 1×, headless over WebDriver BiDi.

| File | Shows |
| --- | --- |
| `palette-commands--paper--en.png` | Palette searching "placeholder" with one placeholder dropped on page 7: Drop (M), Go to placeholder 1 (Page 7), Clear |
| `palette-commands--dark--zh.png` | Dark, Chinese, no placeholders: 清除夹页条 and 下一个夹页条 greyed with their hint |
| `reading-aids--stub--paper--en.png` | Reading aids as this branch ships it: unchanged |
| `reading-aids--paper--en.png` | Reading aids once WP9 lets Second pass in: the switch, Shift + H, its description and the stand-in drawing |
| `placeholders-menu--paper--en.png` | The Placeholders submenu once WP5 lets it in (one placeholder dropped) |

The More menu's frosted panel lets the inspector show through behind it; that is the existing panel style
(`backdrop-filter`, 82 % surface), the same on `phase28-craft`.
